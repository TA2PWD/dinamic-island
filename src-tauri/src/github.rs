//! The user's work on GitHub: the account, the chosen repos, their lists, and what is worth telling. Read here and not by
//! the tab, because the island tells of it while it is closed.
//!
//! `github_api.rs` asks GitHub and reads its answers; see docs/tabs/github.md.

use std::collections::HashMap;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::github_api::{self as api, Api, Broken, Fail, Failed, Issue, Lists, Mention, More, Pull, PullScope, Repo, Run, Said, Scope, State};
use crate::in_front::{self, Front};
use crate::{files, old_name, trace, win32};

const FILE: &str = "github.json";
const SECRET: &str = "Knoll/GitHub";
const NO_WINDOW: u32 = 0x0800_0000;

/// How often the lists are read, and the runs of a repo in which one is going.
const EVERY: Duration = Duration::from_secs(60);
const EVERY_RUNNING: Duration = Duration::from_secs(10);
/// How often the repos are read, and `gh` is asked whether it is still signed in.
const EVERY_REPOS: Duration = Duration::from_secs(10 * 60);
/// The lists are read anew when the tab opens, unless they are younger than this.
const YOUNG: Duration = Duration::from_secs(15);
const LONGEST_REST: Duration = Duration::from_secs(15 * 60);
/// How long closing an issue can be undone.
const UNDO: Duration = Duration::from_secs(5);
/// How long a closed issue is kept out of the lists, which may have been read before it was closed.
const GONE: Duration = Duration::from_secs(2 * 60);

const MINUTE_MS: u64 = 60_000;
const DAY_MS: u64 = 24 * 60 * MINUTE_MS;
/// Older things are not told, as after a holiday.
const TELL: u64 = DAY_MS;
/// A run that passed is only worth telling at once.
const TELL_PASSED: u64 = 10 * MINUTE_MS;
/// How long a broken run waits for the user, and a merged pull request stays in the list.
const WAITS: u64 = 7 * DAY_MS;
const MERGED: u64 = 14 * DAY_MS;

/// So many repos are chosen at first: the ones changed last.
const CHOSEN: usize = 5;
/// The runs shown.
const RUNS: usize = 40;
/// The broken steps asked for in one reading.
const STEPS: usize = 5;
/// Kept in the file: what was marked as read, and what was told.
const MOST_READ: usize = 500;
const MOST_TOLD: usize = 2000;

/// How the user is signed in.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Way {
    /// With the token of the `gh` command-line tool, which keeps it.
    Gh,
    Browser,
    Token,
}

/// Why signing in did not work.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Problem {
    Denied,
    /// The code was not typed in time.
    Expired,
    /// GitHub does not know the token.
    Refused,
    Offline,
    Service,
}

impl From<Failed> for Problem {
    fn from(failed: Failed) -> Self {
        match failed.why {
            Fail::Ended | Fail::Refused | Fail::Unapproved => Self::Refused,
            Fail::Offline => Self::Offline,
            Fail::Missing | Fail::Changed | Fail::Service => Self::Service,
        }
    }
}

/// Kept in the file. No secret is in it, and nothing of the lists.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    way: Option<Way>,
    login: String,
    /// `None` until the first ones are chosen for the user.
    chosen: Option<Vec<String>>,
    /// Since when all new issues are told, in milliseconds since the Unix epoch.
    all_issues: Option<u64>,
    /// Which issues are listed.
    scope: Scope,
    /// Which pull requests are listed.
    pull_scope: PullScope,
    /// What the files had before `pull_scope`; only read.
    #[serde(skip_serializing)]
    all_pulls: bool,
    /// Only the runs that the user started are listed and told.
    own_runs: bool,
    read: Vec<String>,
    told: Vec<String>,
    /// The repos that were read before: what a newly chosen one already has is not news.
    known: Vec<String>,
}

/// The code to type on GitHub's page, which the user is on.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Waiting {
    code: String,
    #[serde(skip)]
    address: String,
}

/// An issue that is closed on GitHub in a moment, unless the user changes their mind.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Closing {
    repo: String,
    number: u64,
    turn: u32,
}

/// Sent to the web side as `island://github`; the same as in src/github/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Shown {
    way: Option<Way>,
    login: String,
    /// The account `gh` is signed in to, while the user has yet to sign in.
    gh: Option<String>,
    waiting: Option<Waiting>,
    /// Signing in did not work.
    problem: Option<Problem>,
    /// The lists were read at least once.
    ready: bool,
    /// The last reading did not work, or the last thing the user did.
    trouble: Option<Fail>,
    failed: Option<Fail>,
    /// The token does not reach the runs.
    no_runs: bool,
    all_issues: bool,
    scope: Scope,
    pull_scope: PullScope,
    own_runs: bool,
    /// An issue was just closed, and can be opened again.
    closing: bool,
    repos: Vec<Repo>,
    reviews: Vec<Pull>,
    pulls: Vec<Pull>,
    issues: Vec<Issue>,
    mentions: Vec<Mention>,
    runs: Vec<Run>,
}

/// What the user does.
#[derive(Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    /// The tab was opened.
    Look,
    UseGh,
    /// Begins a sign-in in the browser.
    GetCode,
    /// Copies the code and opens the page it is typed on.
    OpenPage,
    Cancel,
    Disconnect,
    AllIssues {
        on: bool,
    },
    /// Which issues are listed.
    Issues {
        scope: Scope,
    },
    /// Which pull requests are listed.
    Pulls {
        scope: PullScope,
    },
    /// Whether only the runs that the user started are listed and told.
    OwnRuns {
        on: bool,
    },
    Choose {
        repo: String,
        on: bool,
    },
    /// Marks as read, by the name `key_of_*` gives it.
    Read {
        key: String,
    },
    Close {
        repo: String,
        number: u64,
    },
    Undo,
    /// A page of GitHub.
    Open {
        address: String,
    },
}

/// Something sent to GitHub, whose answer the user waits for.
#[derive(Clone, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Ask {
    /// `mention`: the one it answers.
    Comment { repo: String, number: u64, text: String, mention: Option<String> },
    Issue { repo: String, title: String, text: String, labels: Vec<String>, mine: bool },
    /// Assigns an issue to the user.
    Take { repo: String, number: u64 },
    Merge { repo: String, number: u64, head: String, way: String, delete: bool },
    Rerun { repo: String, run: u64, broken: bool },
}

/// Told by the closed island; the same as in src/events/catalogue.ts. `thing`: what it is about, for telling two apart.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
#[expect(clippy::enum_variant_names, reason = "these are the names of the events")]
enum Event {
    GithubPassed {
        thing: String,
        name: String,
        repo: String,
        took: u64,
        #[serde(skip)]
        commit: String,
    },
    GithubBroken {
        thing: String,
        run: u64,
        name: String,
        repo: String,
        branch: String,
        #[serde(skip)]
        commit: String,
    },
    GithubReview { thing: String, repo: String, number: u64, title: String },
    GithubMention { thing: String, repo: String, number: u64, who: String },
    GithubIssue { thing: String, repo: String, number: u64, title: String, mine: bool },
    GithubMerged { thing: String, repo: String, number: u64, title: String },
}

impl Event {
    /// Whether its page is on show. GitHub ends the title of a run with "deniz/web@f93b589", and that of a pull request or
    /// an issue with "#12 · deniz/web".
    fn is_watched(&self, front: &Front) -> bool {
        match self {
            Self::GithubPassed { repo, commit, .. } | Self::GithubBroken { repo, commit, .. } => front.names(&format!("{repo}@{commit}")),
            Self::GithubReview { repo, number, .. }
            | Self::GithubMention { repo, number, .. }
            | Self::GithubIssue { repo, number, .. }
            | Self::GithubMerged { repo, number, .. } => front.names(&format!("#{number} · {repo}")),
        }
    }
}

pub enum Wake {
    /// The web side listens.
    Announce,
    Network,
    Resume,
    /// The tab was opened.
    Look,
    /// The user has changed what there is to read.
    Changed,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_millis() as u64)
}

// --- The rules ---------------------------------------------------------------------------

fn key_of_pull(kind: &str, pull: &Pull) -> String {
    format!("{kind}:{}#{}", pull.repo, pull.number)
}

fn key_of_issue(kind: &str, issue: &Issue) -> String {
    format!("{kind}:{}#{}", issue.repo, issue.number)
}

fn key_of_mention(mention: &Mention) -> String {
    format!("mention:{}", mention.id)
}

fn key_of_run(run: &Run) -> String {
    format!("run:{}/{}", run.id, run.attempt)
}

/// Whether the island may open it: nothing but a page of GitHub.
fn is_page(address: &str) -> bool {
    let is_plain = |b: u8| b.is_ascii_alphanumeric() || b"-._~:/?#=&%+".contains(&b);
    address.starts_with("https://github.com/") && address.bytes().all(is_plain)
}

/// The runs of a repo and the mark of the answer they came in.
#[derive(Clone, Debug, Default)]
struct Runs {
    etag: Option<String>,
    runs: Vec<Run>,
}

#[derive(Default)]
struct All {
    kept: Kept,
    gh: Option<String>,
    waiting: Option<Waiting>,
    problem: Option<Problem>,
    ready: bool,
    trouble: Option<Fail>,
    failed: Option<Fail>,
    no_runs: bool,
    closing: Option<Closing>,
    gone: Vec<(String, u64, Instant)>,
    repos: Vec<Repo>,
    lists: Lists,
    runs: HashMap<String, Runs>,
    /// Those the user started, while only these are listed: many others may have run since.
    own_runs: HashMap<String, Runs>,
    /// The steps that broke, by the run's key.
    steps: HashMap<String, Option<String>>,
    /// The repos chosen since the last full reading began, which it therefore leaves out.
    unread: Vec<String>,
}

impl All {
    fn chosen(&self) -> &[String] {
        self.kept.chosen.as_deref().unwrap_or_default()
    }

    fn is_chosen(&self, repo: &str) -> bool {
        self.chosen().iter().any(|chosen| chosen == repo)
    }

    fn is_read(&self, key: &str) -> bool {
        self.kept.read.iter().any(|read| read == key)
    }

    /// Every run that is known of a repo, the newest first as GitHub gives them.
    fn runs_of(&self, repo: &str) -> Vec<&Run> {
        let [known, own] = [&self.runs, &self.own_runs].map(|all| all.get(repo).map(|runs| runs.runs.as_slice()).unwrap_or_default());
        let mut all = known.iter().collect::<Vec<_>>();
        let older = own.iter().filter(|own| !known.iter().any(|run| run.id == own.id)).collect::<Vec<_>>();
        if !older.is_empty() {
            all.extend(older);
            all.sort_by_key(|run| std::cmp::Reverse(run.id));
        }
        all
    }

    /// Whether a run is listed, and with that told, leaves a trace in the notch and waits for the user.
    fn is_listed(&self, run: &Run) -> bool {
        run.own || !self.kept.own_runs
    }

    /// The runs of the chosen repos that are listed.
    fn all_runs(&self, now: u64) -> Vec<Run> {
        let mut all = self.every_run(now);
        all.retain(|run| self.is_listed(run));
        all.truncate(RUNS);
        all
    }

    /// All runs of the chosen repos, those that are going first and then the newest.
    fn every_run(&self, now: u64) -> Vec<Run> {
        let mut all = Vec::new();
        for repo in self.chosen() {
            let runs = self.runs_of(repo);
            let main = self.repos.iter().find(|one| one.name == *repo).and_then(|one| one.main.as_deref());
            for (i, run) in runs.iter().copied().enumerate() {
                let newer = |other: &&&Run| other.workflow == run.workflow && other.branch == run.branch && other.state != State::Other;
                let is_last = !runs[..i].iter().any(|other| newer(&other));
                let concerns = run.own || run.again || Some(run.branch.as_str()) == main;
                let key = key_of_run(run);
                all.push(Run {
                    waits: run.state == State::Broken && is_last && concerns && now.saturating_sub(run.started) < WAITS && !self.is_read(&key),
                    step: self.steps.get(&key).cloned().flatten(),
                    ..run.clone()
                });
            }
        }
        all.sort_by_key(|run| (run.state != State::Running, std::cmp::Reverse(run.started)));
        all
    }

    fn shown(&self, now: u64) -> Shown {
        let is_gone = |issue: &Issue| {
            let same = |repo: &str, number: u64| issue.repo == repo && issue.number == number;
            self.closing.as_ref().is_some_and(|closing| same(&closing.repo, closing.number))
                || self.gone.iter().any(|(repo, number, at)| same(repo, *number) && at.elapsed() < GONE)
        };
        let issue = |issue: &Issue| Issue { waits: issue.mine && !self.is_read(&key_of_issue("issue", issue)), ..issue.clone() };
        let lists = &self.lists;
        // The lists may still be those of the choice before.
        let is_listed = |issue: &&Issue| match self.kept.scope {
            Scope::Own => issue.own,
            Scope::Free => issue.own || issue.assignee.is_none(),
            Scope::All => true,
        };
        let mut issues = lists.issues.iter().chain(lists.others.iter().filter(is_listed)).filter(|issue| self.is_chosen(&issue.repo) && !is_gone(issue)).map(issue).collect::<Vec<_>>();
        issues.sort_by_key(|issue| std::cmp::Reverse(issue.updated));
        let related = lists.related.iter().filter(|_| self.kept.pull_scope != PullScope::Own);
        let others = lists.other_pulls.iter().filter(|_| self.kept.pull_scope == PullScope::All);
        let is_listed = |pull: &&Pull| self.is_chosen(&pull.repo) && pull.merged.is_none_or(|at| now.saturating_sub(at) < MERGED);
        let mut pulls = lists.pulls.iter().chain(related).chain(others).filter(is_listed).cloned().collect::<Vec<_>>();
        pulls.sort_by_key(|pull| (pull.merged.is_some(), std::cmp::Reverse(pull.merged.unwrap_or(pull.updated))));
        Shown {
            way: self.kept.way,
            login: self.kept.login.clone(),
            gh: self.gh.clone(),
            waiting: self.waiting.clone(),
            problem: self.problem,
            ready: self.ready,
            trouble: self.trouble,
            failed: self.failed,
            no_runs: self.no_runs,
            all_issues: self.kept.all_issues.is_some(),
            scope: self.kept.scope,
            pull_scope: self.kept.pull_scope,
            own_runs: self.kept.own_runs,
            closing: self.closing.is_some(),
            repos: self.repos.iter().map(|repo| Repo { chosen: self.is_chosen(&repo.name), ..repo.clone() }).collect(),
            reviews: lists.reviews.iter().filter(|pull| self.is_chosen(&pull.repo) && !self.is_read(&key_of_pull("review", pull))).cloned().collect(),
            pulls,
            issues,
            mentions: lists.mentions.iter().filter(|one| self.is_chosen(&one.repo) && !self.is_read(&key_of_mention(one))).cloned().collect(),
            runs: self.all_runs(now),
        }
    }

    /// The account has another name than the one before: nothing of that one stays.
    fn sign_in(&mut self, way: Way, login: String) {
        if login != self.kept.login {
            *self = Self::default();
        }
        (self.kept.way, self.kept.login) = (Some(way), login);
        (self.gh, self.waiting, self.problem, self.trouble, self.failed) = (None, None, None, None, None);
    }

    /// Takes up a new list of the repos; the first time, the ones changed last are chosen.
    fn take_repos(&mut self, repos: Vec<Repo>) {
        let was = std::mem::replace(&mut self.repos, repos);
        for repo in &mut self.repos {
            repo.unapproved = was.iter().any(|old| old.name == repo.name && old.unapproved);
        }
        let first = || self.repos.iter().take(CHOSEN).map(|repo| repo.name.clone()).collect();
        if self.kept.chosen.is_none() {
            self.kept.chosen = Some(first());
        }
    }

    fn choose(&mut self, repo: String, on: bool) {
        let chosen = self.kept.chosen.get_or_insert_default();
        chosen.retain(|other| *other != repo);
        if on {
            self.unread.push(repo.clone());
            chosen.push(repo);
        } else {
            self.runs.remove(&repo);
            self.own_runs.remove(&repo);
            self.kept.known.retain(|other| *other != repo);
        }
    }

    /// What is new since the last time. `full`: everything was read, and not only the runs that are going.
    fn tell(&mut self, now: u64, full: bool) -> Vec<Event> {
        let login = self.kept.login.clone();
        let is_own = |who: &str| who.eq_ignore_ascii_case(&login);
        let is_fresh = |at: u64, within: u64| now.saturating_sub(at) < within;
        // Each with its repo and what to tell, if it is to be told at all.
        let mut all: Vec<(String, String, Option<Event>)> = Vec::new();
        for run in self.every_run(now) {
            let thing = key_of_run(&run);
            let is_listed = self.is_listed(&run);
            let event = match run.state {
                State::Running | State::Other => continue,
                State::Passed => {
                    let took = run.took.filter(|took| (run.own || run.again) && is_fresh(run.started + took, TELL_PASSED));
                    took.map(|took| Event::GithubPassed { thing: thing.clone(), name: run.name, repo: run.repo.clone(), took, commit: run.commit })
                }
                State::Broken => is_fresh(run.started, TELL).then(|| Event::GithubBroken {
                    thing: thing.clone(),
                    run: run.id,
                    name: run.name,
                    repo: run.repo.clone(),
                    branch: run.branch,
                    commit: run.commit,
                }),
            };
            // One that is not listed counts as told, so that it is no news once all are listed again.
            all.push((thing, run.repo, event.filter(|_| is_listed)));
        }
        for pull in &self.lists.reviews {
            let (thing, repo) = (key_of_pull("review", pull), pull.repo.clone());
            let event = Event::GithubReview { thing: thing.clone(), repo: repo.clone(), number: pull.number, title: pull.title.clone() };
            all.push((thing, repo, is_fresh(pull.updated, TELL).then_some(event)));
        }
        for mention in &self.lists.mentions {
            let (thing, repo) = (key_of_mention(mention), mention.repo.clone());
            let event = Event::GithubMention { thing: thing.clone(), repo: repo.clone(), number: mention.number, who: mention.who.clone() };
            all.push((thing, repo, is_fresh(mention.at, TELL).then_some(event)));
        }
        let assigned = self.lists.issues.iter().filter(|issue| issue.mine);
        let opened = self.lists.opened.iter().filter(|issue| self.kept.all_issues.is_some_and(|since| issue.created >= since));
        for issue in assigned.chain(opened) {
            let (thing, repo) = (key_of_issue(if issue.mine { "issue" } else { "opened" }, issue), issue.repo.clone());
            let event = Event::GithubIssue { thing: thing.clone(), repo: repo.clone(), number: issue.number, title: issue.title.clone(), mine: issue.mine };
            // One that was just assigned to the user is told once.
            let twice = !issue.mine && self.lists.issues.iter().any(|other| other.mine && (&other.repo, other.number) == (&issue.repo, issue.number));
            all.push((thing, repo, (!is_own(&issue.author) && !twice && is_fresh(issue.updated, TELL)).then_some(event)));
        }
        for pull in &self.lists.pulls {
            let Some(merged) = pull.merged else { continue };
            let (thing, repo) = (key_of_pull("merged", pull), pull.repo.clone());
            let event = Event::GithubMerged { thing: thing.clone(), repo: repo.clone(), number: pull.number, title: pull.title.clone() };
            all.push((thing, repo, is_fresh(merged, TELL).then_some(event)));
        }

        let mut events = Vec::new();
        for (thing, repo, event) in all {
            let is_known = self.kept.known.contains(&repo);
            if !self.is_chosen(&repo) || self.kept.told.contains(&thing) || !(is_known || full) {
                continue;
            }
            self.kept.told.push(thing);
            events.extend(event.filter(|_| is_known));
        }
        let too_many = self.kept.told.len().saturating_sub(MOST_TOLD);
        self.kept.told.drain(..too_many);
        if full {
            self.kept.known = self.chosen().iter().filter(|repo| !self.unread.contains(repo)).cloned().collect();
            self.forget_read();
        }
        events
    }

    /// The user has taken an issue: it is theirs before GitHub is read again, and no news.
    fn take(&mut self, repo: &str, number: u64) {
        // One that the user opened is among their own already.
        let lists = [&mut self.lists.others, &mut self.lists.issues];
        let Some(issue) = lists.into_iter().find_map(|list| list.iter().position(|issue| issue.is(repo, number)).map(|at| list.remove(at))) else { return };
        let issue = Issue { assignee: Some(self.kept.login.clone()), mine: true, own: true, waits: true, ..issue };
        self.kept.told.push(key_of_issue("issue", &issue));
        self.lists.issues.push(issue);
    }

    /// The user has merged a pull request: it shows as merged before GitHub is read again, and is no news. Gives its branch, if it is in the same repo.
    fn merge(&mut self, repo: &str, number: u64) -> Option<String> {
        let pull = self.lists.pulls.iter_mut().chain(&mut self.lists.related).chain(&mut self.lists.other_pulls).find(|pull| pull.repo == repo && pull.number == number)?;
        (pull.merged, pull.ready) = (Some(now()), false);
        self.kept.told.push(key_of_pull("merged", pull));
        (!pull.foreign).then(|| pull.branch.clone())
    }

    /// A review that was given or an issue that was taken away can come again, and is then not read any more.
    fn forget_read(&mut self) {
        let reviews = self.lists.reviews.iter().map(|pull| key_of_pull("review", pull));
        let there = reviews.chain(self.lists.issues.iter().filter(|issue| issue.mine).map(|issue| key_of_issue("issue", issue))).collect::<Vec<_>>();
        let can_come_again = |key: &str| key.starts_with("review:") || key.starts_with("issue:");
        self.kept.read.retain(|key| !can_come_again(key) || there.contains(key));
        self.kept.told.retain(|key| !can_come_again(key) || there.contains(key));
    }

    fn is_running(&self) -> bool {
        !self.running_repos().is_empty()
    }

    fn running_repos(&self) -> Vec<String> {
        let is_going = |repo: &&String| self.runs_of(repo).into_iter().any(|run| run.state == State::Running && self.is_listed(run));
        self.chosen().iter().filter(is_going).cloned().collect()
    }
}

/// The rest before the next reading, after this many failed ones; `age`: since the last full one.
fn rest(signed_in: bool, running: bool, failed: u32, age: Duration) -> Duration {
    if !signed_in {
        return LONGEST_REST;
    }
    if failed > 0 {
        return (EVERY * (1 << (failed - 1).min(4))).min(LONGEST_REST);
    }
    let next = EVERY.saturating_sub(age);
    if running { next.min(EVERY_RUNNING) } else { next }
}

fn load(folder: &Path) -> Kept {
    let path = folder.join(FILE);
    let Ok(text) = fs::read_to_string(&path) else { return Kept::default() };
    parse_kept(&text).unwrap_or_else(|error| {
        eprintln!("the GitHub file could not be read: {error}");
        let _ = fs::rename(&path, folder.join("github.broken.json"));
        Kept::default()
    })
}

fn parse_kept(text: &str) -> serde_json::Result<Kept> {
    let mut kept: Kept = serde_json::from_str(text)?;
    if std::mem::take(&mut kept.all_pulls) {
        kept.pull_scope = PullScope::All;
    }
    Ok(kept)
}

/// The token of the account `gh` is signed in to. Without `gh`, or signed out of it, there is none.
fn gh_token() -> Option<String> {
    let answer = Command::new("gh")
        .args(["auth", "token", "--hostname", "github.com"])
        .stdin(Stdio::null())
        .creation_flags(NO_WINDOW)
        .output()
        .ok()
        .filter(|answer| answer.status.success())?;
    String::from_utf8(answer.stdout).ok().map(|token| token.trim().to_string()).filter(|token| api::is_token(token))
}

// --- The keeper --------------------------------------------------------------------------

/// What the thread that reads remembers between two readings.
#[derive(Default)]
struct Pace {
    /// The last time everything was read, and the repos.
    read: Option<Instant>,
    repos: Option<Instant>,
    failed: u32,
    /// GitHub asks to be left alone until then.
    until: Option<Instant>,
}

pub struct Keeper {
    all: Mutex<All>,
    /// With the time it was asked for. Never sent to the web side and never written down.
    token: Mutex<Option<(String, Instant)>>,
    /// Counts the sign-ins and the closed issues: one that is no longer the last has been cancelled.
    turn: AtomicU32,
    folder: PathBuf,
    wake: Sender<Wake>,
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<Wake>) -> Self {
        let all = All { kept: load(&folder), ..All::default() };
        Self { all: Mutex::new(all), token: Mutex::default(), turn: AtomicU32::new(0), folder, wake }
    }

    pub fn shown(&self) -> Shown {
        self.all.lock().unwrap().shown(now())
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once the thread of GitHub has ended, and then the app is ending too.
        let _ = self.wake.send(wake);
    }

    /// Changes what is known, keeps it in the file and tells the web side.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all.lock().unwrap();
        let at = now();
        let (kept, shown) = (all.kept.clone(), all.shown(at));
        let result = change(&mut all);
        if all.kept != kept {
            let written = serde_json::to_string(&all.kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the GitHub file could not be written: {error}");
            }
        }
        let after = all.shown(at);
        if after != shown {
            let _ = app.emit("island://github", &after);
        }
        result
    }

    fn next_turn(&self) -> u32 {
        self.turn.fetch_add(1, Ordering::Relaxed) + 1
    }

    /// GitHub, with the token of the account.
    fn api(&self) -> Result<Api, Failed> {
        let way = self.all.lock().unwrap().kept.way.ok_or(Fail::Ended)?;
        let mut token = self.token.lock().unwrap();
        // Signing out of `gh` signs the island out.
        let is_old = |at: &Instant| way == Way::Gh && at.elapsed() > EVERY_REPOS;
        if token.as_ref().is_none_or(|(_, at)| is_old(at)) {
            let found = if way == Way::Gh { gh_token() } else { win32::secret(SECRET) };
            *token = found.map(|token| (token, Instant::now()));
        }
        token.as_ref().map(|(token, _)| Api::new(token.clone())).ok_or(Fail::Ended.into())
    }

    /// Signs in with a token that GitHub knows; no other is kept.
    fn sign_in(&self, app: &AppHandle, way: Way, token: String) -> Result<(), Problem> {
        let login = Api::new(token.clone()).login()?;
        if way != Way::Gh {
            win32::keep_secret(SECRET, &token).map_err(|error| {
                eprintln!("the GitHub token could not be kept: {error}");
                Problem::Service
            })?;
        } else if let Err(error) = old_name::forget_secret(SECRET) {
            eprintln!("the older GitHub token could not be removed: {error}");
        }
        *self.token.lock().unwrap() = Some((token, Instant::now()));
        self.change(app, |all| all.sign_in(way, login));
        self.wake(Wake::Changed);
        Ok(())
    }

    /// A pasted token. The answer says why it does not work.
    pub fn use_token(&self, app: &AppHandle, token: &str) -> Result<(), Problem> {
        let token = token.trim();
        if !api::is_token(token) {
            return Err(Problem::Refused);
        }
        self.next_turn();
        self.sign_in(app, Way::Token, token.into())
    }

    /// Waits until the user has typed the code on GitHub's page.
    fn sign_in_by_code(&self, app: &AppHandle) -> Result<(), Problem> {
        let turn = self.next_turn();
        self.change(app, |all| (all.waiting, all.problem) = (None, None));
        let code = api::code()?;
        let is_last = || self.turn.load(Ordering::Relaxed) == turn;
        if !is_last() {
            return Ok(());
        }
        self.change(app, |all| all.waiting = Some(Waiting { code: code.user, address: code.address }));
        let end = Instant::now() + Duration::from_secs(code.lasts);
        let mut every = code.every;
        while Instant::now() < end {
            thread::sleep(Duration::from_secs(every));
            if !is_last() {
                return Ok(());
            }
            match api::ask_token(&code.device) {
                // It may be back at the next question.
                Ok(Said::Wait) | Err(Failed { why: Fail::Offline, .. }) => {}
                Ok(Said::Slower) => every += 5,
                Ok(Said::Denied) => return Err(Problem::Denied),
                Ok(Said::Expired) => return Err(Problem::Expired),
                Ok(Said::Token(token)) => return if is_last() { self.sign_in(app, Way::Browser, token) } else { Ok(()) },
                Err(failed) => return Err(failed.into()),
            }
        }
        Err(Problem::Expired)
    }

    /// Looks whether `gh` could be used.
    fn look_for_gh(&self, app: &AppHandle) {
        let login = gh_token().and_then(|token| Api::new(token).login().ok());
        self.change(app, |all| all.gh = login.filter(|_| all.kept.way.is_none() || all.trouble == Some(Fail::Ended)));
    }

    fn disconnect(&self, app: &AppHandle) {
        self.next_turn();
        *self.token.lock().unwrap() = None;
        if let Err(error) = old_name::forget_secret(SECRET) {
            // It stays connected, so that the user sees that the token is still there.
            eprintln!("the GitHub token could not be removed: {error}");
            self.change(app, |all| all.failed = Some(Fail::Service));
            return;
        }
        self.change(app, |all| *all = All::default());
        self.look_for_gh(app);
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        if !matches!(action, Action::Look) {
            self.change(app, |all| all.failed = None);
        }
        match action {
            Action::Look => {
                let signed_out = self.change(app, |all| all.kept.way.is_none() || all.trouble == Some(Fail::Ended));
                if signed_out { self.look_for_gh(app) } else { self.wake(Wake::Look) }
            }
            Action::UseGh => {
                self.next_turn();
                let done = gh_token().ok_or(Problem::Refused).and_then(|token| self.sign_in(app, Way::Gh, token));
                self.change(app, |all| all.problem = done.err());
            }
            Action::GetCode => {
                let app = app.clone();
                thread::spawn(move || {
                    let keeper = app.state::<Keeper>();
                    if let Err(problem) = keeper.sign_in_by_code(&app) {
                        keeper.change(&app, |all| (all.waiting, all.problem) = (None, Some(problem)));
                    }
                });
            }
            Action::OpenPage => {
                let waiting = self.all.lock().unwrap().waiting.clone();
                if let Some(Waiting { code, address }) = waiting {
                    if let Err(error) = win32::copy(&code) {
                        eprintln!("the code could not be copied: {error}");
                    }
                    win32::open_address(&address);
                }
            }
            Action::Cancel => {
                self.next_turn();
                self.change(app, |all| (all.waiting, all.problem) = (None, None));
            }
            Action::Disconnect => self.disconnect(app),
            Action::AllIssues { on } => {
                self.change(app, |all| all.kept.all_issues = on.then(now));
            }
            Action::Issues { scope } => {
                self.change(app, |all| all.kept.scope = scope);
                self.wake(Wake::Changed);
            }
            Action::Pulls { scope } => {
                self.change(app, |all| all.kept.pull_scope = scope);
                self.wake(Wake::Changed);
            }
            Action::OwnRuns { on } => {
                self.change(app, |all| {
                    all.kept.own_runs = on;
                    all.own_runs.clear();
                });
                self.wake(Wake::Changed);
            }
            Action::Choose { repo, on } => {
                if api::is_repo(&repo) {
                    self.change(app, |all| all.choose(repo, on));
                    self.wake(Wake::Changed);
                }
            }
            Action::Read { key } => self.mark_read(app, key),
            Action::Close { repo, number } => self.close(app, repo, number),
            Action::Undo => {
                self.change(app, |all| all.closing = None);
            }
            Action::Open { address } => {
                if is_page(&address) {
                    win32::open_address(&address);
                }
            }
        }
    }

    fn mark_read(&self, app: &AppHandle, key: String) {
        self.change(app, |all| {
            if !all.is_read(&key) {
                all.kept.read.push(key);
            }
            let too_many = all.kept.read.len().saturating_sub(MOST_READ);
            all.kept.read.drain(..too_many);
        });
    }

    /// Closes an issue in a moment. One that was closed just before it is closed for good now.
    fn close(&self, app: &AppHandle, repo: String, number: u64) {
        if !api::is_repo(&repo) {
            return;
        }
        let turn = self.next_turn_of_closing(app, Closing { repo, number, turn: 0 });
        let app = app.clone();
        thread::spawn(move || {
            thread::sleep(UNDO);
            let keeper = app.state::<Keeper>();
            let closing = keeper.change(&app, |all| all.closing.take_if(|closing| closing.turn == turn).inspect(|closing| all.gone.push((closing.repo.clone(), closing.number, Instant::now()))));
            if let Some(closing) = closing {
                keeper.close_now(&app, &closing);
            }
        });
    }

    fn next_turn_of_closing(&self, app: &AppHandle, closing: Closing) -> u32 {
        static TURN: AtomicU32 = AtomicU32::new(0);
        let turn = TURN.fetch_add(1, Ordering::Relaxed) + 1;
        let before = self.change(app, |all| {
            let before = all.closing.replace(Closing { turn, ..closing });
            all.gone.retain(|(_, _, at)| at.elapsed() < GONE);
            all.gone.extend(before.iter().map(|closing| (closing.repo.clone(), closing.number, Instant::now())));
            before
        });
        if let Some(before) = before {
            let app = app.clone();
            thread::spawn(move || app.state::<Keeper>().close_now(&app, &before));
        }
        turn
    }

    fn close_now(&self, app: &AppHandle, closing: &Closing) {
        let done = self.api().and_then(|api| api.close(&closing.repo, closing.number));
        self.change(app, |all| match done {
            Ok(()) => {
                all.lists.issues.retain(|issue| !issue.is(&closing.repo, closing.number));
                all.lists.others.retain(|issue| !issue.is(&closing.repo, closing.number));
            }
            Err(failed) => {
                all.gone.retain(|(repo, number, _)| (repo, *number) != (&closing.repo, closing.number));
                all.failed = Some(failed.why);
            }
        });
    }

    /// Sends something to GitHub. The answer says why it did not work.
    pub fn send(&self, app: &AppHandle, ask: Ask) -> Result<(), Fail> {
        let (Ask::Comment { repo, .. } | Ask::Issue { repo, .. } | Ask::Take { repo, .. } | Ask::Merge { repo, .. } | Ask::Rerun { repo, .. }) = &ask;
        if !api::is_repo(repo) {
            return Err(Fail::Missing);
        }
        let api = self.api().map_err(|failed| failed.why)?;
        let done = match ask {
            Ask::Comment { repo, number, text, mention } => api.comment(&repo, number, &text).map(|()| {
                if let Some(id) = mention {
                    self.mark_read(app, format!("mention:{id}"));
                }
            }),
            Ask::Issue { repo, title, text, labels, mine } => {
                let login = self.all.lock().unwrap().kept.login.clone();
                api.open_issue(&repo, &title, &text, &labels, mine.then_some(login.as_str())).map(|()| self.wake(Wake::Changed))
            }
            Ask::Take { repo, number } => {
                let login = self.all.lock().unwrap().kept.login.clone();
                // Asked for from a row, which has no place of its own to say so.
                let done = api.take(&repo, number, &login);
                self.change(app, |all| match &done {
                    Ok(()) => all.take(&repo, number),
                    Err(failed) => all.failed = Some(failed.why),
                });
                done
            }
            Ask::Merge { repo, number, head, way, delete } => api.merge(&repo, number, &head, &way).map(|()| {
                let branch = self.change(app, |all| all.merge(&repo, number)).filter(|_| delete);
                // GitHub may have deleted it by itself, as some repos ask.
                if let Some(Err(failed)) = branch.map(|branch| api.delete_branch(&repo, &branch)) {
                    eprintln!("the branch could not be deleted: {:?}", failed.why);
                }
            }),
            Ask::Rerun { repo, run, broken } => api.rerun(&repo, run, broken).map(|()| {
                // GitHub takes a moment to say so itself.
                self.change(app, |all| {
                    let lists = [all.runs.get_mut(&repo), all.own_runs.get_mut(&repo)];
                    for one in lists.into_iter().flatten().flat_map(|runs| &mut runs.runs).filter(|one| one.id == run) {
                        (one.state, one.started, one.took, one.again) = (State::Running, now(), None, true);
                    }
                });
                self.wake(Wake::Look);
            })
            // Asked for from a row or a capsule, which have no place of their own to say so.
            .inspect_err(|failed| self.change(app, |all| all.failed = Some(failed.why))),
        };
        done.map_err(|failed| failed.why)
    }

    pub fn broken(&self, repo: &str, run: u64) -> Result<Broken, Fail> {
        if !api::is_repo(repo) {
            return Err(Fail::Missing);
        }
        self.api().and_then(|api| api.broken(repo, run)).map_err(|failed| failed.why)
    }

    pub fn labels(&self, repo: &str) -> Vec<String> {
        if !api::is_repo(repo) {
            return Vec::new();
        }
        self.api().and_then(|api| api.labels(repo)).unwrap_or_default()
    }

    /// Reads the runs of these repos.
    fn read_runs(&self, app: &AppHandle, api: &Api, repos: &[String]) -> Result<(), Failed> {
        let only_own = self.all.lock().unwrap().kept.own_runs;
        let kinds: &[bool] = if only_own { &[false, true] } else { &[false] };
        for (repo, own) in repos.iter().flat_map(|repo| kinds.iter().map(move |own| (repo, *own))) {
            let (login, etag) = {
                let all = self.all.lock().unwrap();
                let runs = if own { &all.own_runs } else { &all.runs };
                (all.kept.login.clone(), runs.get(repo).and_then(|runs| runs.etag.clone()))
            };
            match api.runs(repo, etag.as_deref(), &login, own) {
                Ok(answer) => self.change(app, |all| {
                    all.no_runs = false;
                    if let Some(repo) = all.repos.iter_mut().find(|one| one.name == *repo) {
                        repo.unapproved = false;
                    }
                    // It may no longer be chosen, or all runs may be listed again.
                    if let Some((runs, etag)) = answer.filter(|_| all.is_chosen(repo) && (all.kept.own_runs || !own)) {
                        let list = if own { &mut all.own_runs } else { &mut all.runs };
                        list.insert(repo.clone(), Runs { etag, runs });
                    }
                }),
                Err(Failed { why: Fail::Refused, .. }) => self.change(app, |all| all.no_runs = true),
                Err(Failed { why: Fail::Unapproved, .. }) => self.change(app, |all| {
                    if let Some(repo) = all.repos.iter_mut().find(|one| one.name == *repo) {
                        repo.unapproved = true;
                    }
                }),
                Err(Failed { why: Fail::Missing, .. }) => {}
                Err(failed) => return Err(failed),
            }
        }
        // In which step the ones that wait for the user broke.
        let waiting = {
            let all = self.all.lock().unwrap();
            let broken = all.all_runs(now()).into_iter().filter(|run| run.waits && !all.steps.contains_key(&key_of_run(run)));
            broken.take(STEPS).collect::<Vec<_>>()
        };
        for run in waiting {
            // Without an answer it is asked for again the next time.
            if let Ok(step) = api.broken_step(&run.repo, run.id) {
                self.change(app, |all| all.steps.insert(key_of_run(&run), step));
            }
        }
        Ok(())
    }

    fn read_all(&self, app: &AppHandle, api: &Api, pace: &mut Pace) -> Result<(), Failed> {
        let login = self.all.lock().unwrap().kept.login.clone();
        if pace.repos.is_none_or(|at| at.elapsed() >= EVERY_REPOS) || self.all.lock().unwrap().repos.is_empty() {
            let repos = api.repos()?;
            self.change(app, |all| {
                // Signed out, or in to another account, while it was asked for.
                if all.kept.way.is_some() && all.kept.login == login {
                    all.take_repos(repos);
                }
            });
            pace.repos = Some(Instant::now());
        }
        let (chosen, more) = {
            let mut all = self.all.lock().unwrap();
            all.unread.clear();
            (all.chosen().to_vec(), More { scope: all.kept.scope, pulls: all.kept.pull_scope, newest: all.kept.all_issues.is_some() })
        };
        let lists = api.lists(&login, &chosen, more)?;
        self.change(app, |all| {
            if all.kept.way.is_some() && all.kept.login == lists.login {
                (all.lists, all.ready) = (lists, true);
            }
        });
        self.read_runs(app, api, &chosen)
    }

    /// Reads everything, or only the runs of the repos in which one is going, and tells what is new.
    fn read(&self, app: &AppHandle, full: bool, pace: &mut Pace) {
        let once = |pace: &mut Pace| {
            let api = self.api()?;
            if full {
                return self.read_all(app, &api, pace);
            }
            let running = self.all.lock().unwrap().running_repos();
            self.read_runs(app, &api, &running)
        };
        let mut done = once(pace);
        // `gh` may have a new token by now.
        if matches!(done, Err(Failed { why: Fail::Ended, .. })) && self.token.lock().unwrap().take().is_some() {
            done = once(pace);
        }
        trace::mark("github", format_args!("{full} {done:?}"));
        match &done {
            Ok(()) => {
                pace.failed = 0;
                if full {
                    pace.read = Some(Instant::now());
                }
            }
            Err(failed) => {
                pace.failed += 1;
                pace.until = failed.wait.map(|seconds| Instant::now() + Duration::from_secs(seconds));
            }
        }
        let events = self.change(app, |all| {
            // Signed out meanwhile.
            if all.kept.way.is_none() {
                return Vec::new();
            }
            all.trouble = done.as_ref().err().map(|failed| failed.why);
            if done.is_ok() { all.tell(now(), full) } else { Vec::new() }
        });
        for event in events {
            let told = event.clone();
            in_front::keeper(app).tell(app, &told, move |front| event.is_watched(front));
        }
    }
}

/// Reads GitHub once a minute, and more often while a run is going, until the app ends. Rests until the web side listens.
pub fn follow(app: &AppHandle, wakes: &Receiver<Wake>) {
    let keeper = app.state::<Keeper>();
    let wake = |wake: fn() -> Wake| {
        let sender = Mutex::new(keeper.wake.clone());
        move || {
            let _ = sender.lock().unwrap().send(wake());
        }
    };
    let network = win32::Network::new(wake(|| Wake::Network));
    win32::follow_resume(wake(|| Wake::Resume));
    let mut listening = false;
    let mut pace = Pace::default();
    loop {
        let age = |pace: &Pace| pace.read.map_or(EVERY, |at| at.elapsed());
        let left = pace.until.map(|until| until.saturating_duration_since(Instant::now()));
        let resting = {
            let all = keeper.all.lock().unwrap();
            let signed_in = all.kept.way.is_some() && all.trouble != Some(Fail::Ended);
            rest(signed_in, all.is_running(), pace.failed, age(&pace)).max(left.unwrap_or_default())
        };
        let woken = if listening { wakes.recv_timeout(resting) } else { wakes.recv().map_err(|_| RecvTimeoutError::Disconnected) };
        let full = match woken {
            Ok(Wake::Announce) => {
                listening = true;
                true
            }
            Ok(Wake::Network) if !network.online() => {
                keeper.change(app, |all| all.trouble = all.trouble.or(all.kept.way.map(|_| Fail::Offline)));
                continue;
            }
            Ok(Wake::Network) => keeper.all.lock().unwrap().trouble == Some(Fail::Offline),
            Ok(Wake::Look) => {
                if age(&pace) < YOUNG && pace.failed == 0 {
                    continue;
                }
                true
            }
            Ok(Wake::Resume | Wake::Changed) => true,
            Err(RecvTimeoutError::Timeout) => pace.failed > 0 || age(&pace) >= EVERY,
            Err(RecvTimeoutError::Disconnected) => return,
        };
        let signed_in = keeper.all.lock().unwrap().kept.way.is_some();
        if !signed_in {
            pace = Pace::default();
        }
        let left_alone = pace.until.is_some_and(|until| Instant::now() < until);
        if listening && signed_in && !left_alone {
            keeper.read(app, full, &mut pace);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 100 * DAY_MS;

    #[test]
    fn what_is_on_show_in_the_browser_is_not_told() {
        let front = |title: &str| Front { title: title.into(), ..Front::default() };
        let (thing, repo) = (String::new(), String::from("deniz/web"));
        let broken = Event::GithubBroken { thing: thing.clone(), run: 7, name: "CI".into(), repo: repo.clone(), branch: "main".into(), commit: "f93b589".into() };
        assert!(broken.is_watched(&front("fix the login · deniz/web@f93b589 - Google Chrome")));
        assert!(!broken.is_watched(&front("fix the login · deniz/web@0000000 - Google Chrome")));
        assert!(!serde_json::to_string(&broken).unwrap().contains("f93b589"));
        let review = Event::GithubReview { thing, repo, number: 12, title: "Login".into() };
        assert!(review.is_watched(&front("Login by ali · Pull Request #12 · deniz/web - Google Chrome")));
        assert!(!review.is_watched(&front("Login by ali · Pull Request #12 · deniz/web-app - Google Chrome")));
    }

    fn run(id: u64, state: State, branch: &str, own: bool) -> Run {
        serde_json::from_value::<Made>(serde_json::json!({ "id": id, "branch": branch, "own": own })).unwrap().run(state)
    }

    /// The fields the tests set; the others are plain.
    #[derive(Deserialize)]
    struct Made {
        id: u64,
        branch: String,
        own: bool,
    }

    impl Made {
        fn run(self, state: State) -> Run {
            let value = serde_json::json!({ "id": self.id, "run_attempt": 1, "name": "Build", "head_branch": self.branch, "display_title": "x", "workflow_id": 1,
                "status": if state == State::Running { "in_progress" } else { "completed" },
                "conclusion": match state { State::Passed => "success", State::Broken => "failure", _ => "cancelled" },
                "run_started_at": "1970-04-10T23:50:00Z", "updated_at": "1970-04-10T23:55:00Z",
                "actor": { "login": if self.own { "deniz" } else { "ali" } } });
            api::parse_run(&value, "sirket/api", "deniz").unwrap()
        }
    }

    fn issue(number: u64, author: &str, mine: bool) -> Issue {
        let value = serde_json::json!({ "number": number, "title": "Pil", "state": "OPEN", "createdAt": "1970-04-10T23:00:00Z", "updatedAt": "1970-04-10T23:00:00Z",
            "author": { "login": author }, "repository": { "nameWithOwner": "sirket/api" }, "assignees": { "nodes": if mine { vec![serde_json::json!({ "login": "deniz" })] } else { Vec::new() } } });
        api::parse_issue(&value, "deniz").unwrap()
    }

    fn pull(number: u64, author: &str, updated: u64) -> Pull {
        let value = serde_json::json!({ "number": number, "title": "Ada", "state": "OPEN", "author": { "login": author }, "repository": { "nameWithOwner": "sirket/api" },
            "createdAt": "1970-04-10T23:00:00Z", "updatedAt": "1970-04-10T23:00:00Z", "headRefName": "x", "baseRefName": "main", "headRefOid": "a" });
        let mut pull = api::parse_pull(&value).unwrap();
        (pull.updated, pull.ready) = (updated, true);
        pull
    }

    fn all(runs: Vec<Run>) -> All {
        let mut all = All::default();
        all.sign_in(Way::Gh, "deniz".into());
        let repo = serde_json::json!({ "nameWithOwner": "sirket/api", "owner": { "__typename": "Organization" }, "defaultBranchRef": { "name": "main" } });
        all.take_repos(vec![api::parse_repo(&repo).unwrap()]);
        all.runs.insert("sirket/api".into(), Runs { etag: None, runs });
        all
    }

    fn kinds(events: &[Event]) -> Vec<String> {
        events.iter().map(|event| serde_json::to_value(event).unwrap()["kind"].as_str().unwrap().to_string()).collect()
    }

    #[test]
    fn what_was_there_already_is_not_told() {
        let mut all = all(vec![run(1, State::Broken, "main", true)]);
        all.lists.issues = vec![issue(38, "ali", true)];
        assert!(all.tell(NOW, true).is_empty());
        all.lists.issues.push(issue(39, "ali", true));
        all.runs.get_mut("sirket/api").unwrap().runs.insert(0, run(2, State::Broken, "main", false));
        assert_eq!(kinds(&all.tell(NOW, true)), ["github-broken", "github-issue"]);
        assert!(all.tell(NOW, true).is_empty());
    }

    #[test]
    fn a_run_is_told_once_it_is_over() {
        let mut all = all(vec![run(1, State::Running, "main", true), run(2, State::Running, "x", false)]);
        assert!(all.tell(NOW, true).is_empty() && all.is_running());
        all.runs.get_mut("sirket/api").unwrap().runs = vec![run(1, State::Passed, "main", true), run(2, State::Passed, "x", false)];
        // Only what the user started, and only at once.
        assert_eq!(kinds(&all.tell(NOW, false)), ["github-passed"]);
        assert!(!all.is_running());
        all.runs.get_mut("sirket/api").unwrap().runs = vec![run(3, State::Passed, "main", true)];
        assert!(all.tell(NOW + TELL_PASSED, false).is_empty());
    }

    #[test]
    fn a_repo_that_was_just_chosen_waits_for_a_full_reading() {
        let mut all = all(vec![run(1, State::Broken, "main", true)]);
        assert!(all.tell(NOW, false).is_empty() && all.kept.told.is_empty());
        all.tell(NOW, true);
        assert_eq!((all.kept.told.len(), all.kept.known.len()), (1, 1));
        all.choose("sirket/api".into(), false);
        assert!(all.kept.known.is_empty() && all.shown(NOW).runs.is_empty());
    }

    #[test]
    fn a_repo_chosen_during_a_reading_is_not_in_it() {
        let mut all = all(Vec::new());
        all.choose("sirket/api".into(), false);
        all.choose("sirket/api".into(), true);
        // The end of a reading that began before.
        all.tell(NOW, true);
        assert!(all.kept.known.is_empty());
        // The next one has it.
        all.unread.clear();
        all.runs.insert("sirket/api".into(), Runs { etag: None, runs: vec![run(1, State::Passed, "main", true)] });
        assert!(all.tell(NOW, true).is_empty() && all.kept.known == ["sirket/api"]);
    }

    #[test]
    fn issues_of_the_user_and_all_others() {
        let mut all = all(Vec::new());
        all.tell(NOW, true);
        all.lists.issues = vec![issue(1, "deniz", true)];
        all.lists.opened = vec![issue(2, "ali", false), issue(3, "deniz", false)];
        assert!(all.tell(NOW, true).is_empty());
        all.kept.told.clear();
        all.kept.all_issues = Some(0);
        let told = all.tell(NOW, true);
        assert!(matches!(told.as_slice(), [Event::GithubIssue { number: 2, mine: false, .. }]), "{told:?}");
        // Those from before the switch was turned on are not new.
        all.kept.told.clear();
        all.kept.all_issues = Some(NOW);
        assert!(all.tell(NOW, true).is_empty());
    }

    #[test]
    fn only_the_last_broken_run_waits() {
        let waits = |runs: Vec<Run>| all(runs).all_runs(NOW).iter().filter(|run| run.waits).map(|run| run.id).collect::<Vec<_>>();
        assert_eq!(waits(vec![run(2, State::Broken, "main", false), run(1, State::Broken, "main", false)]), [2]);
        assert!(waits(vec![run(2, State::Passed, "main", true), run(1, State::Broken, "main", true)]).is_empty());
        // A cancelled one says nothing.
        assert_eq!(waits(vec![run(2, State::Other, "main", true), run(1, State::Broken, "main", true)]), [1]);
        // On someone else's branch it is theirs.
        assert!(waits(vec![run(1, State::Broken, "x", false)]).is_empty());
        assert_eq!(waits(vec![run(1, State::Broken, "x", true)]), [1]);
        assert!(all(vec![run(1, State::Broken, "main", true)]).all_runs(NOW + WAITS).iter().all(|run| !run.waits));
    }

    #[test]
    fn only_the_runs_of_the_user_when_they_ask() {
        let mut all = all(vec![run(9, State::Running, "y", false), run(8, State::Broken, "main", false), run(7, State::Broken, "x", true)]);
        all.kept.known = vec!["sirket/api".into()];
        let ids = |all: &All| all.shown(NOW).runs.iter().map(|run| run.id).collect::<Vec<_>>();
        assert_eq!((ids(&all), all.is_running()), (vec![9, 8, 7], true));
        all.kept.own_runs = true;
        // One that many others have run after, and one that is in both answers.
        all.own_runs.insert("sirket/api".into(), Runs { etag: None, runs: vec![run(7, State::Broken, "x", true), run(3, State::Broken, "main", true)] });
        assert_eq!((ids(&all), all.is_running()), (vec![7, 3], false));
        // The newer one of someone else on the same branch counts all the same.
        assert_eq!(all.shown(NOW).runs.iter().map(|run| run.waits).collect::<Vec<_>>(), [true, false]);
        let told = all.tell(NOW, true);
        assert!(matches!(told.as_slice(), [Event::GithubBroken { run: 7, .. }, Event::GithubBroken { run: 3, .. }]), "{told:?}");
        // What was left out is no news later.
        all.kept.own_runs = false;
        assert!(all.tell(NOW, true).is_empty());
    }

    #[test]
    fn the_choice_of_an_older_file_stays() {
        assert_eq!(parse_kept(r#"{"login":"deniz","all_pulls":true}"#).unwrap().pull_scope, PullScope::All);
        let kept = parse_kept(r#"{"login":"deniz","all_pulls":false,"pull_scope":"related"}"#).unwrap();
        assert_eq!(kept.pull_scope, PullScope::Related);
        assert_eq!(parse_kept(&serde_json::to_string(&kept).unwrap()).unwrap(), kept);
    }

    #[test]
    fn what_is_read_leaves_the_list_until_it_comes_again() {
        let mut all = all(vec![run(1, State::Broken, "main", true)]);
        all.lists.issues = vec![issue(38, "ali", true)];
        all.kept.read = vec!["issue:sirket/api#38".into(), "run:1/1".into()];
        let shown = all.shown(NOW);
        assert!(!shown.issues[0].waits && !shown.runs[0].waits);
        all.lists.issues.clear();
        all.tell(NOW, true);
        assert_eq!(all.kept.read, ["run:1/1"]);
    }

    #[test]
    fn a_closed_issue_is_out_of_the_list_at_once() {
        let mut all = all(Vec::new());
        all.lists.issues = vec![issue(38, "ali", true), issue(39, "ali", false)];
        all.closing = Some(Closing { repo: "sirket/api".into(), number: 38, turn: 1 });
        assert_eq!(all.shown(NOW).issues.iter().map(|issue| issue.number).collect::<Vec<_>>(), [39]);
        all.closing = None;
        assert_eq!(all.shown(NOW).issues.len(), 2);
        all.gone.push(("sirket/api".into(), 39, Instant::now()));
        assert_eq!(all.shown(NOW).issues.len(), 1);
    }

    #[test]
    fn the_issues_of_others_are_listed_as_the_user_chooses() {
        let mut all = all(Vec::new());
        all.lists.issues = vec![issue(1, "deniz", false)];
        all.lists.others = vec![issue(2, "ali", false), Issue { assignee: Some("ali".into()), ..issue(3, "ali", false) }];
        let numbers = |all: &mut All, scope: Scope| {
            all.kept.scope = scope;
            all.shown(NOW).issues.iter().map(|issue| issue.number).collect::<Vec<_>>()
        };
        assert_eq!(numbers(&mut all, Scope::Own), [1]);
        assert_eq!(numbers(&mut all, Scope::Free), [1, 2]);
        assert_eq!(numbers(&mut all, Scope::All), [1, 2, 3]);
        // They do not wait for the user, and are not told.
        assert!(all.shown(NOW).issues.iter().all(|issue| !issue.waits));
        all.tell(NOW, true);
        assert!(all.tell(NOW, true).is_empty());
    }

    #[test]
    fn an_issue_the_user_takes_is_theirs_and_no_news() {
        let mut all = all(Vec::new());
        all.tell(NOW, true);
        all.lists.others = vec![issue(2, "ali", false)];
        all.lists.issues = vec![issue(3, "deniz", false)];
        all.take("sirket/api", 2);
        all.take("sirket/api", 3);
        let shown = all.shown(NOW).issues;
        assert!(shown.len() == 2 && shown.iter().all(|issue| issue.mine && issue.own && issue.waits && issue.assignee.as_deref() == Some("deniz")));
        assert!(all.tell(NOW, true).is_empty() && all.tell(NOW, true).is_empty());
    }

    #[test]
    fn the_pull_requests_of_others_are_listed_when_the_user_asks() {
        let mut all = all(Vec::new());
        all.tell(NOW, true);
        all.lists.pulls = vec![pull(40, "deniz", NOW), pull(42, "deniz", NOW - 2)];
        all.lists.pulls[0].merged = Some(NOW);
        all.lists.related = vec![pull(63, "ali", NOW - 1)];
        all.lists.other_pulls = vec![pull(61, "ali", NOW - 3)];
        let numbers = |all: &All| all.shown(NOW).pulls.iter().map(|pull| pull.number).collect::<Vec<_>>();
        assert_eq!(numbers(&all), [42, 40]);
        all.kept.pull_scope = PullScope::Related;
        assert_eq!(numbers(&all), [63, 42, 40]);
        all.kept.pull_scope = PullScope::All;
        assert_eq!(numbers(&all), [63, 42, 61, 40]);
        // They do not wait for the user, and are not told; only the user's own that was merged is.
        assert!(all.shown(NOW).reviews.is_empty());
        assert_eq!(kinds(&all.tell(NOW, true)), ["github-merged"]);
        assert_eq!(all.merge("sirket/api", 63).as_deref(), Some("x"));
        assert!(all.shown(now()).pulls.iter().any(|pull| pull.number == 63 && pull.merged.is_some() && !pull.ready));
        assert!(all.tell(now(), true).is_empty());
    }

    #[test]
    fn a_pull_request_the_user_merges_is_no_news() {
        let mut all = all(Vec::new());
        all.tell(NOW, true);
        all.lists.pulls = vec![pull(42, "deniz", NOW)];
        assert_eq!(all.merge("sirket/api", 42).as_deref(), Some("x"));
        let shown = all.shown(now()).pulls;
        assert!(shown[0].merged.is_some() && !shown[0].ready);
        assert!(all.tell(now(), true).is_empty() && all.merge("sirket/api", 1).is_none());
    }

    #[test]
    fn another_account_begins_anew() {
        let mut all = all(Vec::new());
        all.kept.read.push("x".into());
        all.sign_in(Way::Token, "deniz".into());
        assert_eq!((all.kept.read.len(), all.kept.way), (1, Some(Way::Token)));
        all.sign_in(Way::Token, "ali".into());
        assert_eq!((all.kept.read.len(), all.kept.chosen.clone(), all.kept.login.as_str()), (0, None, "ali"));
    }

    #[test]
    fn the_rest_between_two_readings() {
        let seconds = |s| Duration::from_secs(s);
        assert_eq!(rest(true, false, 0, seconds(20)), seconds(40));
        assert_eq!(rest(true, true, 0, seconds(20)), EVERY_RUNNING);
        assert_eq!(rest(true, true, 0, seconds(55)), seconds(5));
        assert_eq!(rest(true, false, 1, seconds(20)), seconds(60));
        assert_eq!(rest(true, false, 9, seconds(20)), LONGEST_REST);
        assert_eq!(rest(false, true, 0, seconds(20)), LONGEST_REST);
    }

    #[test]
    fn only_pages_of_github_are_opened() {
        assert!(is_page("https://github.com/sirket/api/pull/42"));
        assert!(is_page("https://github.com/settings/tokens/new?scopes=repo&description=Knoll"));
        assert!(!is_page("https://github.com.ornek.com/") && !is_page("http://github.com/") && !is_page("https://github.com/ \" x"));
    }

    #[test]
    fn no_token_is_in_the_file_or_sent() {
        let all = all(Vec::new());
        let texts = [serde_json::to_string(&all.kept).unwrap(), serde_json::to_string(&all.shown(NOW)).unwrap()];
        assert!(texts.iter().all(|text| !text.contains("\"token\"") && !text.contains("secret")));
    }
}
