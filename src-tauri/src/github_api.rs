//! What GitHub is asked, and what its answers mean. The lists come from one GraphQL query, the runs of Actions from its
//! REST API, which has no other way to them; see docs/tabs/github.md.

use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::win32::{self, Answer, Request};
use crate::{calendar, web};

const API: &str = "https://api.github.com";
/// The island as an OAuth app. Not a secret: signing in with a code needs none.
const CLIENT: &str = "Ov23lixlhDT1M4ZK5srV";
const SCOPE: &str = "repo";
/// A log may be large.
const LOG_TIME: Duration = Duration::from_secs(60);
/// The lines shown of a log.
const LOG_LINES: usize = 60;
/// The pages of a hundred repos that are read.
const REPO_PAGES: usize = 5;
/// The issues asked for in all, of the chosen repos together.
const ISSUES: usize = 300;
/// The same for the pull requests. Each costs more, because its tests and approvals are read, too.
const PULLS: usize = 100;
/// The runs read of each repo.
const RUNS: usize = 10;

/// Why something was not done.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Fail {
    /// The token does not count any more.
    Ended,
    /// The token does not allow it, or the repo does not.
    Refused,
    /// The organisation has not approved the island.
    Unapproved,
    Missing,
    /// It is no longer as it was: a pull request has new commits, or cannot be merged.
    Changed,
    /// Asked too often, or GitHub is not well.
    Service,
    /// No answer came.
    Offline,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Failed {
    pub why: Fail,
    /// How many seconds GitHub asks to be left alone.
    pub wait: Option<u64>,
}

impl From<Fail> for Failed {
    fn from(why: Fail) -> Self {
        Self { why, wait: None }
    }
}

type Got<T> = Result<T, Failed>;

/// The tests of a commit, without those that were skipped.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Checks {
    passed: u32,
    broken: u32,
    running: u32,
}

/// The same as in src/github/state.ts, like everything below. Times are in milliseconds since the Unix epoch.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Pull {
    pub repo: String,
    pub number: u64,
    pub title: String,
    pub author: String,
    pub created: u64,
    pub updated: u64,
    pub merged: Option<u64>,
    pub draft: bool,
    /// The branch, the one it goes into, and its last commit.
    pub branch: String,
    base: String,
    pub head: String,
    /// The branch is in another repo, so it is not deleted from here.
    pub foreign: bool,
    files: u32,
    added: u32,
    removed: u32,
    checks: Checks,
    approvals: u32,
    /// The repo asks for an approval that is not there, or someone wants changes.
    unapproved: bool,
    /// `None`: GitHub is still finding out.
    conflicts: Option<bool>,
    /// The user may merge it now.
    pub ready: bool,
    /// The ways the repo allows.
    ways: Vec<&'static str>,
}

/// Which issues are listed.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Scope {
    /// Assigned to the user or opened by them.
    #[default]
    Own,
    /// Those that nobody is assigned to, too.
    Free,
    All,
}

/// Which pull requests are listed.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PullScope {
    /// Opened by the user.
    #[default]
    Own,
    /// Those they are assigned to, are asked to review or have reviewed, too.
    Related,
    All,
}

/// What is asked of the chosen repos besides what is the user's own.
#[derive(Clone, Copy, Debug, Default)]
pub struct More {
    pub scope: Scope,
    pub pulls: PullScope,
    /// The issues that were just opened.
    pub newest: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Issue {
    pub repo: String,
    pub number: u64,
    pub title: String,
    pub author: String,
    pub created: u64,
    pub updated: u64,
    pub label: Option<String>,
    /// The first it is assigned to.
    pub assignee: Option<String>,
    /// Assigned to the user.
    pub mine: bool,
    /// Assigned to the user or opened by them: theirs to close.
    pub own: bool,
    /// Assigned, and not marked as read.
    pub waits: bool,
}

/// A text that names the user.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Mention {
    /// GitHub's own, of the comment, the issue or the pull request.
    pub id: String,
    pub repo: String,
    pub number: u64,
    pub title: String,
    pub who: String,
    pub at: u64,
    text: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum State {
    Running,
    Passed,
    Broken,
    /// Cancelled or skipped.
    Other,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Run {
    pub id: u64,
    /// Counts up each time it is run again.
    pub attempt: u64,
    pub repo: String,
    pub name: String,
    pub branch: String,
    /// The first letters of the commit's number, and what it says.
    pub commit: String,
    pub title: String,
    pub state: State,
    pub started: u64,
    /// How long it took, in milliseconds, once it is over; GitHub does not always know.
    pub took: Option<u64>,
    /// Who started it, by a push or by hand.
    pub who: String,
    /// That is the user.
    pub own: bool,
    /// The user ran it the last time, whoever started it.
    #[serde(skip)]
    pub again: bool,
    /// The step that broke.
    pub step: Option<String>,
    /// It broke, nothing after it passed, and it is not marked as read.
    pub waits: bool,
    #[serde(skip)]
    pub workflow: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Repo {
    /// "owner/name".
    pub name: String,
    pub organisation: bool,
    /// The branch the others go into.
    #[serde(skip)]
    pub main: Option<String>,
    /// Its lists are shown and its events told.
    pub chosen: bool,
    /// It belongs to an organisation that has not approved the island.
    pub unapproved: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Step {
    name: String,
    state: State,
    took: Option<u64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Line {
    text: String,
    error: bool,
}

/// The job of a run that broke.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Broken {
    steps: Vec<Step>,
    /// The end of what the broken step wrote; empty when GitHub does not keep it any more.
    lines: Vec<Line>,
}

/// Everything the lists are made of.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Lists {
    pub login: String,
    pub reviews: Vec<Pull>,
    pub pulls: Vec<Pull>,
    pub issues: Vec<Issue>,
    /// The other open issues of the chosen repos, as far as the scope asks for them.
    pub others: Vec<Issue>,
    /// The open pull requests of others that concern the user, as far as the scope asks for them.
    pub related: Vec<Pull>,
    /// The other open pull requests of the chosen repos, when they are asked for.
    pub other_pulls: Vec<Pull>,
    pub mentions: Vec<Mention>,
    /// Newly opened in the chosen repos, when they are asked for.
    pub opened: Vec<Issue>,
}

/// The code the user types on GitHub's page.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Code {
    pub user: String,
    pub device: String,
    pub address: String,
    /// In seconds: between two questions, and until it no longer counts.
    pub every: u64,
    pub lasts: u64,
}

/// What GitHub says while the user is on its page.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Said {
    Token(String),
    Wait,
    Slower,
    Denied,
    Expired,
}

// --- Asking --------------------------------------------------------------------------------

/// "owner/name", with nothing in it that would change an address.
pub fn is_repo(name: &str) -> bool {
    let is_part = |part: &str| {
        !part.is_empty() && part != "." && part != ".." && part.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
    };
    name.split_once('/').is_some_and(|(owner, name)| is_part(owner) && is_part(name))
}

/// Whether it can be a token at all: nothing in it ends the header it goes into.
pub fn is_token(text: &str) -> bool {
    (20..=1000).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-' | b'.'))
}

fn fail_of(answer: &Answer) -> Failed {
    let text = String::from_utf8_lossy(&answer.body);
    let why = match answer.status {
        401 => Fail::Ended,
        429 => Fail::Service,
        403 if answer.retry_after.is_some() || text.contains("rate limit") => Fail::Service,
        403 if is_unapproved(&text) => Fail::Unapproved,
        403 => Fail::Refused,
        404 | 410 | 301 => Fail::Missing,
        405 | 409 => Fail::Changed,
        422 => Fail::Refused,
        _ => Fail::Service,
    };
    Failed { why, wait: answer.retry_after }
}

fn is_unapproved(text: &str) -> bool {
    text.contains("OAuth App access restrictions") || text.contains("SAML")
}

/// Asks GitHub with the user's token.
#[derive(Clone)]
pub struct Api {
    token: String,
}

impl Api {
    pub fn new(token: String) -> Self {
        Self { token }
    }

    fn send(&self, method: &str, path: &str, body: Option<&Value>, etag: Option<&str>) -> Got<Answer> {
        let mut headers = vec![
            format!("Authorization: Bearer {}", self.token),
            "Accept: application/vnd.github+json".into(),
            "X-GitHub-Api-Version: 2022-11-28".into(),
            // GitHub answers nobody without a name.
            "User-Agent: Knoll".into(),
        ];
        headers.extend(etag.map(|etag| format!("If-None-Match: {etag}")));
        let body = body.map(Value::to_string).unwrap_or_default();
        let answer = win32::request(Request { method, address: &format!("{API}{path}"), headers: &headers, body: body.as_bytes(), stay: true });
        let answer = answer.map_err(|_| Fail::Offline)?;
        if matches!(answer.status, 200..=299 | 302 | 304) { Ok(answer) } else { Err(fail_of(&answer)) }
    }

    fn read(&self, path: &str) -> Got<Value> {
        parse(&self.send("GET", path, None, None)?.body)
    }

    /// Part of the answer may be missing: what the token does not reach is `null` in it.
    fn query(&self, query: &str, variables: &Value) -> Got<Value> {
        let answer = parse(&self.send("POST", "/graphql", Some(&json!({ "query": query, "variables": variables })), None)?.body)?;
        if answer["data"].is_object() {
            return Ok(answer);
        }
        let kind = answer["errors"][0]["type"].as_str().unwrap_or_default();
        Err(if matches!(kind, "FORBIDDEN" | "INSUFFICIENT_SCOPES") { Fail::Refused } else { Fail::Service }.into())
    }

    pub fn login(&self) -> Got<String> {
        self.read("/user")?["login"].as_str().map(String::from).ok_or(Fail::Service.into())
    }

    pub fn lists(&self, login: &str, chosen: &[String], more: More) -> Got<Lists> {
        let answer = self.query(&lists_query(chosen, more), &Value::Null)?;
        Ok(parse_lists(&answer["data"], login))
    }

    /// All repos the user can work with, the last changed first.
    pub fn repos(&self) -> Got<Vec<Repo>> {
        let (mut repos, mut after) = (Vec::new(), Value::Null);
        for _ in 0..REPO_PAGES {
            let answer = self.query(REPOS, &json!({ "after": after }))?;
            let page = &answer["data"]["viewer"]["repositories"];
            repos.extend(list(page).filter_map(parse_repo));
            if page["pageInfo"]["hasNextPage"] != true {
                break;
            }
            after = page["pageInfo"]["endCursor"].clone();
        }
        Ok(repos)
    }

    /// The last runs of a repo, with the mark of this answer. `None`: nothing has changed since the one with `etag`. `own`: only
    /// those the user started.
    pub fn runs(&self, repo: &str, etag: Option<&str>, login: &str, own: bool) -> Got<Option<(Vec<Run>, Option<String>)>> {
        let actor = if own { format!("&actor={}", web::escape(login)) } else { String::new() };
        let answer = self.send("GET", &format!("/repos/{repo}/actions/runs?per_page={RUNS}{actor}"), None, etag)?;
        if answer.status == 304 {
            return Ok(None);
        }
        let runs = parse(&answer.body)?["workflow_runs"].as_array().into_iter().flatten().filter_map(|run| parse_run(run, repo, login)).collect();
        Ok(Some((runs, answer.etag)))
    }

    /// The first broken job of a run: its number, when its broken step began and ended, and all its steps.
    fn broken_job(&self, repo: &str, run: u64) -> Got<Option<Job>> {
        let jobs = self.read(&format!("/repos/{repo}/actions/runs/{run}/jobs?per_page=100"))?;
        Ok(jobs["jobs"].as_array().into_iter().flatten().find_map(parse_job))
    }

    /// The step a run broke in.
    pub fn broken_step(&self, repo: &str, run: u64) -> Got<Option<String>> {
        Ok(self.broken_job(repo, run)?.and_then(|job| job.step().map(|step| step.name.clone())))
    }

    pub fn broken(&self, repo: &str, run: u64) -> Got<Broken> {
        let job = self.broken_job(repo, run)?.ok_or(Fail::Missing)?;
        let lines = match self.log(repo, job.id) {
            Ok(log) => last_lines(&log, job.time),
            // Kept for a few months only.
            Err(Failed { why: Fail::Missing, .. }) => Vec::new(),
            Err(failed) => return Err(failed),
        };
        Ok(Broken { steps: job.steps, lines })
    }

    fn log(&self, repo: &str, job: u64) -> Got<String> {
        let answer = self.send("GET", &format!("/repos/{repo}/actions/jobs/{job}/logs"), None, None)?;
        // On another service, which has no business with the token.
        let address = answer.location.ok_or(Fail::Service)?;
        let log = win32::request_within(LOG_TIME, Request { method: "GET", address: &address, ..Request::default() }).map_err(|_| Fail::Offline)?;
        match log.status {
            200 => Ok(String::from_utf8_lossy(&log.body).into_owned()),
            404 | 410 => Err(Fail::Missing.into()),
            _ => Err(Fail::Service.into()),
        }
    }

    pub fn labels(&self, repo: &str) -> Got<Vec<String>> {
        let labels = self.read(&format!("/repos/{repo}/labels?per_page=100"))?;
        Ok(labels.as_array().into_iter().flatten().filter_map(|label| text(&label["name"])).collect())
    }

    pub fn comment(&self, repo: &str, number: u64, text: &str) -> Got<()> {
        self.send("POST", &format!("/repos/{repo}/issues/{number}/comments"), Some(&json!({ "body": text })), None).map(drop)
    }

    pub fn close(&self, repo: &str, number: u64) -> Got<()> {
        let closed = json!({ "state": "closed", "state_reason": "completed" });
        self.send("PATCH", &format!("/repos/{repo}/issues/{number}"), Some(&closed), None).map(drop)
    }

    pub fn open_issue(&self, repo: &str, title: &str, text: &str, labels: &[String], assignee: Option<&str>) -> Got<()> {
        let issue = json!({ "title": title, "body": text, "labels": labels, "assignees": assignee.into_iter().collect::<Vec<_>>() });
        self.send("POST", &format!("/repos/{repo}/issues"), Some(&issue), None).map(drop)
    }

    /// Assigns an issue to the user, if nobody has taken it meanwhile.
    pub fn take(&self, repo: &str, number: u64, login: &str) -> Got<()> {
        let path = format!("/repos/{repo}/issues/{number}");
        let taken_by = |issue: &Value| {
            let all = issue["assignees"].as_array().into_iter().flatten();
            all.filter_map(|who| text(&who["login"])).collect::<Vec<_>>()
        };
        let before = taken_by(&self.read(&path)?);
        if !before.is_empty() {
            return if has(&before, login) { Ok(()) } else { Err(Fail::Changed.into()) };
        }
        let answer = self.send("POST", &format!("{path}/assignees"), Some(&json!({ "assignees": [login] })), None)?;
        // GitHub leaves out, without an error, whom it does not allow.
        if has(&taken_by(&parse(&answer.body)?), login) { Ok(()) } else { Err(Fail::Refused.into()) }
    }

    /// Only if `head` is still the last commit of it: nothing is merged that the user has not seen the tests of.
    pub fn merge(&self, repo: &str, number: u64, head: &str, way: &str) -> Got<()> {
        self.send("PUT", &format!("/repos/{repo}/pulls/{number}/merge"), Some(&json!({ "sha": head, "merge_method": way })), None).map(drop)
    }

    pub fn delete_branch(&self, repo: &str, branch: &str) -> Got<()> {
        let branch = branch.split('/').map(web::escape).collect::<Vec<_>>().join("/");
        self.send("DELETE", &format!("/repos/{repo}/git/refs/heads/{branch}"), None, None).map(drop)
    }

    pub fn rerun(&self, repo: &str, run: u64, only_broken: bool) -> Got<()> {
        let what = if only_broken { "rerun-failed-jobs" } else { "rerun" };
        self.send("POST", &format!("/repos/{repo}/actions/runs/{run}/{what}"), None, None).map(drop)
    }
}

fn ask_sign_in(address: &str, values: &[(&str, &str)]) -> Got<Value> {
    let headers =
        ["Accept: application/json".to_string(), "Content-Type: application/x-www-form-urlencoded".into(), "User-Agent: Knoll".into()];
    let answer = win32::request(Request { method: "POST", address, headers: &headers, body: web::form(values).as_bytes(), stay: true });
    let answer = answer.map_err(|_| Fail::Offline)?;
    if answer.status == 200 { parse(&answer.body) } else { Err(Fail::Service.into()) }
}

/// Begins a sign-in: the code for the user to type on GitHub's page.
pub fn code() -> Got<Code> {
    let answer = ask_sign_in("https://github.com/login/device/code", &[("client_id", CLIENT), ("scope", SCOPE)])?;
    parse_code(&answer).ok_or(Fail::Service.into())
}

/// Whether the user has typed it.
pub fn ask_token(device: &str) -> Got<Said> {
    let kind = "urn:ietf:params:oauth:grant-type:device_code";
    let values = [("client_id", CLIENT), ("device_code", device), ("grant_type", kind)];
    parse_said(&ask_sign_in("https://github.com/login/oauth/access_token", &values)?).ok_or(Fail::Service.into())
}

// --- Reading the answers -------------------------------------------------------------------

const REPOS: &str = "query($after: String) { viewer { repositories(first: 100, after: $after,
  affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER], ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER],
  orderBy: { field: PUSHED_AT, direction: DESC }) {
    pageInfo { hasNextPage endCursor }
    nodes { nameWithOwner isArchived owner { __typename } defaultBranchRef { name } }
} } }";

const LISTS: &str = r#"
  viewer { login }
  review: search(type: ISSUE, first: 30, query: "is:open is:pr review-requested:@me sort:updated-desc") { nodes { ...pull } }
  open: search(type: ISSUE, first: 30, query: "is:open is:pr author:@me sort:updated-desc") { nodes { ...pull } }
  merged: search(type: ISSUE, first: 10, query: "is:merged is:pr author:@me sort:updated-desc") { nodes { ...pull } }
  assigned: search(type: ISSUE, first: 50, query: "is:open is:issue assignee:@me sort:updated-desc") { nodes { ...issue } }
  written: search(type: ISSUE, first: 50, query: "is:open is:issue author:@me sort:updated-desc") { nodes { ...issue } }
  mentions: search(type: ISSUE, first: 20, query: "is:open mentions:@me sort:updated-desc") { nodes {
    ... on Issue { id number title createdAt bodyText author { login } repository { nameWithOwner } comments(last: 20) { nodes { ...said } } }
    ... on PullRequest { id number title createdAt bodyText author { login } repository { nameWithOwner } comments(last: 20) { nodes { ...said } } }
  } }
"#;

/// The pull requests that concern the user, besides their own and those of `LISTS` they are asked to review.
const RELATED: &str = r#"
  involved: search(type: ISSUE, first: 30, query: "is:open is:pr assignee:@me -author:@me sort:updated-desc") { nodes { ...pull } }
  reviewed: search(type: ISSUE, first: 30, query: "is:open is:pr reviewed-by:@me -author:@me sort:updated-desc") { nodes { ...pull } }
"#;

const FRAGMENTS: &str = "
fragment said on IssueComment { id bodyText createdAt author { login } }
fragment issue on Issue { number title state createdAt updatedAt author { login } repository { nameWithOwner } labels(first: 1) { nodes { name } } assignees(first: 10) { nodes { login } } }
fragment pull on PullRequest {
  number title state isDraft createdAt updatedAt mergedAt author { login }
  headRefName baseRefName headRefOid isCrossRepository additions deletions changedFiles
  mergeable mergeStateStatus reviewDecision
  latestOpinionatedReviews(first: 20) { nodes { state } }
  repository { nameWithOwner viewerPermission mergeCommitAllowed squashMergeAllowed rebaseMergeAllowed }
  commits(last: 1) { nodes { commit { statusCheckRollup { contexts {
    checkRunCountsByState { state count } statusContextCountsByState { state count }
  } } } } }
}";

/// How many issues are asked for of each repo: fewer when many are chosen, because GitHub counts them all.
fn issues_each(repos: usize) -> usize {
    (ISSUES / repos.max(1)).clamp(10, 50)
}

fn pulls_each(repos: usize) -> usize {
    (PULLS / repos.max(1)).clamp(5, 30)
}

/// The query of the lists, with what is asked of the chosen repos.
fn lists_query(chosen: &[String], More { scope, pulls, newest }: More) -> String {
    let filter = match scope {
        Scope::Own => None,
        Scope::Free => Some("filterBy: { assignee: null }, "),
        Scope::All => Some(""),
    };
    let (each, pulls_each) = (issues_each(chosen.len()), pulls_each(chosen.len()));
    let mut more = String::from(if pulls == PullScope::Own { "" } else { RELATED });
    for (i, repo) in chosen.iter().filter(|repo| is_repo(repo)).enumerate() {
        let Some((owner, name)) = repo.split_once('/') else { continue };
        let mut ask = |alias: &str, what: String| {
            more += &format!("  {alias}{i}: repository(owner: \"{owner}\", name: \"{name}\") {{ {what} }}\n");
        };
        if let Some(filter) = filter {
            ask("other", format!("issues(first: {each}, states: OPEN, {filter}orderBy: {{ field: UPDATED_AT, direction: DESC }}) {{ nodes {{ ...issue }} }}"));
        }
        if newest {
            ask("new", "issues(first: 5, states: OPEN, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ...issue } }".into());
        }
        if pulls == PullScope::All {
            ask("pulls", format!("pullRequests(first: {pulls_each}, states: OPEN, orderBy: {{ field: UPDATED_AT, direction: DESC }}) {{ nodes {{ ...pull }} }}"));
        }
    }
    format!("query {{{LISTS}{more}}}{FRAGMENTS}")
}

fn parse(body: &[u8]) -> Got<Value> {
    serde_json::from_slice(body).map_err(|_| Fail::Service.into())
}

fn list(value: &Value) -> impl Iterator<Item = &Value> {
    value["nodes"].as_array().into_iter().flatten().filter(|node| node.is_object())
}

fn text(value: &Value) -> Option<String> {
    value.as_str().map(String::from)
}

/// "2026-12-20T18:48:46Z", in milliseconds since the Unix epoch. The part of a second is left out.
fn time(value: &Value) -> Option<u64> {
    time_of(value.as_str()?)
}

pub fn time_of(text: &str) -> Option<u64> {
    let number = |from: usize, to: usize| text.get(from..to)?.parse::<i64>().ok();
    if !text.ends_with('Z') || text.as_bytes().get(10) != Some(&b'T') {
        return None;
    }
    let days = calendar::days_to(number(0, 4)?, number(5, 7)?, number(8, 10)?);
    let seconds = days * 86_400 + number(11, 13)? * 3600 + number(14, 16)? * 60 + number(17, 19)?;
    u64::try_from(seconds * 1000).ok()
}

/// Whoever wrote it may have closed their account.
fn author(value: &Value) -> String {
    text(&value["author"]["login"]).unwrap_or_else(|| "ghost".into())
}

fn parse_lists(data: &Value, login: &str) -> Lists {
    let pulls = |name: &str| list(&data[name]).filter_map(parse_pull).collect::<Vec<_>>();
    // One found in both lists is in the first.
    let mut issues: Vec<Issue> = Vec::new();
    for issue in ["assigned", "written"].into_iter().flat_map(|name| list(&data[name])).filter_map(|issue| parse_issue(issue, login)) {
        if !issues.iter().any(|other| other.is(&issue.repo, issue.number)) {
            issues.push(issue);
        }
    }
    let nodes = |start: &'static str, what: &'static str| {
        let repos = data.as_object().into_iter().flatten().filter(move |(name, _)| name.starts_with(start));
        repos.flat_map(move |(_, repo)| list(&repo[what]))
    };
    let of_repos = |start: &'static str| nodes(start, "issues").filter_map(|issue| parse_issue(issue, login));
    let others = of_repos("other").filter(|issue| !issues.iter().any(|own| own.is(&issue.repo, issue.number))).collect();
    // It may have been merged or closed since the search last looked.
    let mut own = pulls("open");
    own.extend(pulls("merged"));
    let has = |list: &[Pull], pull: &Pull| list.iter().any(|other| (&other.repo, other.number) == (&pull.repo, pull.number));
    let mut related: Vec<Pull> = Vec::new();
    for pull in ["review", "involved", "reviewed"].into_iter().flat_map(pulls) {
        if pull.merged.is_none() && !has(&own, &pull) && !has(&related, &pull) {
            related.push(pull);
        }
    }
    let other_pulls = nodes("pulls", "pullRequests").filter_map(parse_pull).filter(|pull| !has(&own, pull) && !has(&related, pull)).collect();
    Lists {
        login: text(&data["viewer"]["login"]).unwrap_or_else(|| login.into()),
        reviews: pulls("review").into_iter().filter(|pull| pull.merged.is_none()).collect(),
        pulls: own,
        related,
        other_pulls,
        others,
        issues,
        mentions: list(&data["mentions"]).filter_map(|thread| parse_mention(thread, login)).collect(),
        // Those assigned to the user are told as such, from the first list.
        opened: of_repos("new").map(|issue| Issue { mine: false, waits: false, ..issue }).collect(),
    }
}

fn parse_checks(rollup: &Value) -> Checks {
    let mut checks = Checks::default();
    let contexts = &rollup["contexts"];
    let counts = ["checkRunCountsByState", "statusContextCountsByState"].into_iter().filter_map(|name| contexts[name].as_array()).flatten();
    for one in counts {
        let count = one["count"].as_u64().unwrap_or(0) as u32;
        match one["state"].as_str().unwrap_or_default() {
            "SUCCESS" => checks.passed += count,
            "FAILURE" | "ERROR" | "TIMED_OUT" | "STARTUP_FAILURE" | "CANCELLED" | "ACTION_REQUIRED" => checks.broken += count,
            "IN_PROGRESS" | "PENDING" | "QUEUED" | "WAITING" | "EXPECTED" => checks.running += count,
            _ => {}
        }
    }
    checks
}

pub fn parse_pull(pull: &Value) -> Option<Pull> {
    let merged = time(&pull["mergedAt"]);
    if merged.is_none() && pull["state"] != "OPEN" {
        return None;
    }
    let repo = &pull["repository"];
    let ways = [("squash", "squashMergeAllowed"), ("merge", "mergeCommitAllowed"), ("rebase", "rebaseMergeAllowed")];
    let ways = ways.into_iter().filter(|(_, allowed)| repo[*allowed] == true).map(|(way, _)| way).collect::<Vec<_>>();
    let draft = pull["isDraft"] == true;
    let writes = matches!(repo["viewerPermission"].as_str(), Some("ADMIN" | "MAINTAIN" | "WRITE"));
    let decision = pull["reviewDecision"].as_str().unwrap_or_default();
    let count = |name: &str| pull[name].as_u64().unwrap_or(0) as u32;
    Some(Pull {
        repo: text(&repo["nameWithOwner"])?,
        number: pull["number"].as_u64()?,
        title: text(&pull["title"])?,
        author: author(pull),
        created: time(&pull["createdAt"])?,
        updated: time(&pull["updatedAt"])?,
        merged,
        draft,
        branch: text(&pull["headRefName"])?,
        base: text(&pull["baseRefName"])?,
        head: text(&pull["headRefOid"])?,
        foreign: pull["isCrossRepository"] == true,
        files: count("changedFiles"),
        added: count("additions"),
        removed: count("deletions"),
        checks: parse_checks(&pull["commits"]["nodes"][0]["commit"]["statusCheckRollup"]),
        approvals: list(&pull["latestOpinionatedReviews"]).filter(|review| review["state"] == "APPROVED").count() as u32,
        unapproved: matches!(decision, "REVIEW_REQUIRED" | "CHANGES_REQUESTED"),
        conflicts: match pull["mergeable"].as_str() {
            Some("CONFLICTING") => Some(true),
            Some("MERGEABLE") => Some(false),
            _ => None,
        },
        // Clean: the tests it needs have passed and the approvals are there.
        ready: merged.is_none() && !draft && writes && !ways.is_empty() && matches!(pull["mergeStateStatus"].as_str(), Some("CLEAN" | "HAS_HOOKS")),
        ways,
    })
}

fn has(names: &[String], login: &str) -> bool {
    names.iter().any(|name| name.eq_ignore_ascii_case(login))
}

impl Issue {
    pub fn is(&self, repo: &str, number: u64) -> bool {
        self.repo == repo && self.number == number
    }
}

pub fn parse_issue(issue: &Value, login: &str) -> Option<Issue> {
    if issue["state"] != "OPEN" {
        return None;
    }
    let assignees = list(&issue["assignees"]).filter_map(|who| text(&who["login"])).collect::<Vec<_>>();
    let mine = has(&assignees, login);
    Some(Issue {
        own: mine || author(issue).eq_ignore_ascii_case(login),
        assignee: assignees.into_iter().next(),
        repo: text(&issue["repository"]["nameWithOwner"])?,
        number: issue["number"].as_u64()?,
        title: text(&issue["title"])?,
        author: author(issue),
        created: time(&issue["createdAt"])?,
        updated: time(&issue["updatedAt"])?,
        label: list(&issue["labels"]).next().and_then(|label| text(&label["name"])),
        mine,
        waits: mine,
    })
}

/// Whether "@login" is in the text, and not only the beginning of a longer name.
fn names(text: &str, login: &str) -> bool {
    let (text, name) = (text.to_ascii_lowercase(), format!("@{}", login.to_ascii_lowercase()));
    let goes_on = |c: char| c.is_ascii_alphanumeric() || c == '-';
    !login.is_empty() && text.match_indices(&name).any(|(at, _)| !text[at + name.len()..].starts_with(goes_on))
}

/// The last text of an issue or a pull request that names the user, if it is not the user's own.
fn parse_mention(thread: &Value, login: &str) -> Option<Mention> {
    let said = list(&thread["comments"]).collect::<Vec<_>>();
    let is_mention = |one: &&Value| one["bodyText"].as_str().is_some_and(|text| names(text, login)) && !author(one).eq_ignore_ascii_case(login);
    let last = said.into_iter().rev().chain([thread]).find(is_mention)?;
    Some(Mention {
        id: text(&last["id"])?,
        repo: text(&thread["repository"]["nameWithOwner"])?,
        number: thread["number"].as_u64()?,
        title: text(&thread["title"])?,
        who: author(last),
        at: time(&last["createdAt"])?,
        text: text(&last["bodyText"])?.chars().take(600).collect(),
    })
}

pub fn parse_repo(repo: &Value) -> Option<Repo> {
    let name = text(&repo["nameWithOwner"]).filter(|name| is_repo(name) && repo["isArchived"] != true)?;
    let main = text(&repo["defaultBranchRef"]["name"]);
    Some(Repo { name, organisation: repo["owner"]["__typename"] == "Organization", main, chosen: false, unapproved: false })
}

fn state_of(value: &Value) -> State {
    match (value["status"].as_str(), value["conclusion"].as_str()) {
        (Some("completed"), Some("success")) => State::Passed,
        (Some("completed"), Some("failure" | "timed_out" | "startup_failure")) => State::Broken,
        (Some("completed"), _) => State::Other,
        _ => State::Running,
    }
}

pub fn parse_run(run: &Value, repo: &str, login: &str) -> Option<Run> {
    /// GitHub touches old runs again long after they are over; no run takes this long.
    const LONGEST: u64 = 6 * 3_600_000;
    let state = state_of(run);
    let started = time(&run["run_started_at"]).or_else(|| time(&run["created_at"]))?;
    let who = |kind: &str| text(&run[kind]["login"]);
    let is_user = |name: &String| name.eq_ignore_ascii_case(login);
    let took = time(&run["updated_at"]).and_then(|end| end.checked_sub(started)).filter(|took| state != State::Running && *took <= LONGEST);
    Some(Run {
        id: run["id"].as_u64()?,
        attempt: run["run_attempt"].as_u64().unwrap_or(1),
        repo: repo.into(),
        name: text(&run["name"])?,
        branch: text(&run["head_branch"]).unwrap_or_default(),
        commit: run["head_sha"].as_str().unwrap_or_default().chars().take(7).collect(),
        title: text(&run["display_title"]).unwrap_or_default(),
        state,
        started,
        took,
        own: who("actor").is_some_and(|name| is_user(&name)),
        again: who("triggering_actor").is_some_and(|name| is_user(&name)),
        // Whoever it was may have closed their account.
        who: who("actor").unwrap_or_else(|| "ghost".into()),
        step: None,
        waits: false,
        workflow: run["workflow_id"].as_u64().unwrap_or(0),
    })
}

struct Job {
    id: u64,
    steps: Vec<Step>,
    /// When its broken step began and ended.
    time: Option<(u64, u64)>,
}

impl Job {
    fn step(&self) -> Option<&Step> {
        self.steps.iter().find(|step| step.state == State::Broken)
    }
}

/// Only of a job that broke.
fn parse_job(job: &Value) -> Option<Job> {
    if state_of(job) != State::Broken {
        return None;
    }
    let steps = job["steps"].as_array().map(Vec::as_slice).unwrap_or_default();
    let times = |step: &Value| Some((time(&step["started_at"])?, time(&step["completed_at"])?));
    let parsed = steps.iter().filter_map(|step| {
        let state = state_of(step);
        let took = times(step).filter(|_| state != State::Other).map(|(start, end)| end.saturating_sub(start));
        Some(Step { name: text(&step["name"])?, state, took })
    });
    let broken = steps.iter().find(|step| state_of(step) == State::Broken);
    Some(Job { id: job["id"].as_u64()?, steps: parsed.collect(), time: broken.and_then(times) })
}

/// A line without the colours of a terminal.
fn without_colours(line: &str) -> String {
    let (mut text, mut rest) = (String::new(), line.chars());
    while let Some(c) = rest.next() {
        if c != '\u{1b}' {
            text.extend((c == '\t' || !c.is_control()).then_some(c));
        } else if rest.next() == Some('[') {
            // Up to its last letter.
            rest.by_ref().find(|c| ('@'..='~').contains(c));
        }
    }
    text
}

/// The end of what the broken step wrote. A log is of a whole job: its steps are told apart by the time of each line.
fn last_lines(log: &str, step: Option<(u64, u64)>) -> Vec<Line> {
    let mut lines = Vec::new();
    for line in log.trim_start_matches('\u{feff}').lines() {
        // A line may have been cut into more, which have no time of their own.
        let (at, text) = match line.split_once(' ').and_then(|(at, text)| Some((time_of(at)?, text))) {
            Some((at, text)) => (Some(at), text),
            None => (None, line),
        };
        // The times of the steps are in whole seconds.
        if let (Some(at), Some((start, end))) = (at, step)
            && !(start..=end).contains(&at)
        {
            continue;
        }
        let text = without_colours(text);
        if text.starts_with("##[endgroup]") {
            continue;
        }
        let error = text.starts_with("##[error]");
        let text = ["##[error]", "##[group]", "##[warning]", "##[command]"].iter().find_map(|mark| text.strip_prefix(mark)).unwrap_or(&text);
        lines.push(Line { text: text.trim_end().into(), error });
    }
    // After the error comes only what cleans up.
    if let Some(last) = lines.iter().rposition(|line| line.error) {
        lines.truncate(last + 1);
    }
    lines.drain(..lines.len().saturating_sub(LOG_LINES));
    lines
}

fn parse_code(answer: &Value) -> Option<Code> {
    Some(Code {
        user: text(&answer["user_code"])?,
        device: text(&answer["device_code"])?,
        address: text(&answer["verification_uri"]).filter(|address| address.starts_with("https://github.com/"))?,
        every: answer["interval"].as_u64().unwrap_or(5).max(1),
        lasts: answer["expires_in"].as_u64().unwrap_or(900),
    })
}

fn parse_said(answer: &Value) -> Option<Said> {
    if let Some(token) = text(&answer["access_token"]) {
        return Some(Said::Token(token));
    }
    match answer["error"].as_str()? {
        "authorization_pending" => Some(Said::Wait),
        "slow_down" => Some(Said::Slower),
        "expired_token" => Some(Said::Expired),
        "access_denied" => Some(Said::Denied),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(status: u32, body: &str, retry_after: Option<u64>) -> Answer {
        Answer { status, retry_after, location: None, etag: None, body: body.into() }
    }

    #[test]
    fn what_can_go_into_an_address() {
        assert!(is_repo("sirket/api") && is_repo("deniz/web-sitesi.v2"));
        assert!(!is_repo("api") && !is_repo("a/b/c") && !is_repo("a/..") && !is_repo("a/b?x=1") && !is_repo("/b"));
        assert!(is_token("ghp_0123456789abcdefghij"));
        assert!(!is_token("ghp_short") && !is_token("ghp_0123456789abcdefghij\r\nX: 1"));
    }

    #[test]
    fn why_github_said_no() {
        let why = |status, body| fail_of(&answer(status, body, None)).why;
        assert_eq!(why(401, ""), Fail::Ended);
        assert_eq!(why(403, "API rate limit exceeded"), Fail::Service);
        assert_eq!(why(403, "the organization has enabled OAuth App access restrictions"), Fail::Unapproved);
        assert_eq!(why(403, "Resource not accessible by personal access token"), Fail::Refused);
        assert_eq!(why(409, "Head branch was modified"), Fail::Changed);
        assert_eq!(fail_of(&answer(403, "", Some(60))), Failed { why: Fail::Service, wait: Some(60) });
    }

    #[test]
    fn times_are_read() {
        assert_eq!(time_of("1970-01-02T00:00:01Z"), Some(86_401_000));
        assert_eq!(time_of("2026-12-20T18:48:46Z"), Some(1_797_792_526_000));
        assert_eq!(time_of("2026-12-20T18:48:46.6505983Z"), Some(1_797_792_526_000));
        assert_eq!(time_of("Error:"), None);
        assert_eq!(time_of("2026-12-20 18:48:46Z"), None);
    }

    fn pull() -> Value {
        json!({
            "number": 42, "title": "Ada animasyonları", "state": "OPEN", "isDraft": false, "author": { "login": "deniz" },
            "createdAt": "2026-12-20T18:48:46Z", "updatedAt": "2026-12-20T18:48:46Z", "mergedAt": null,
            "headRefName": "ozellik/animasyon", "baseRefName": "main", "headRefOid": "abc", "isCrossRepository": false,
            "additions": 248, "deletions": 91, "changedFiles": 12, "mergeable": "MERGEABLE", "mergeStateStatus": "CLEAN", "reviewDecision": "APPROVED",
            "latestOpinionatedReviews": { "nodes": [{ "state": "APPROVED" }, { "state": "APPROVED" }, { "state": "DISMISSED" }] },
            "repository": { "nameWithOwner": "deniz/knoll", "viewerPermission": "ADMIN", "mergeCommitAllowed": false, "squashMergeAllowed": true, "rebaseMergeAllowed": true },
            "commits": { "nodes": [{ "commit": { "statusCheckRollup": { "contexts": {
                "checkRunCountsByState": [{ "state": "SUCCESS", "count": 4 }, { "state": "SKIPPED", "count": 2 }],
                "statusContextCountsByState": [{ "state": "SUCCESS", "count": 1 }]
            } } } }] }
        })
    }

    #[test]
    fn a_pull_request() {
        let parsed = parse_pull(&pull()).unwrap();
        assert_eq!(parsed.checks, Checks { passed: 5, broken: 0, running: 0 });
        assert_eq!((parsed.approvals, parsed.unapproved, parsed.conflicts, parsed.ready), (2, false, Some(false), true));
        assert_eq!(parsed.ways, ["squash", "rebase"]);
        let with = |name: &str, value: Value| {
            let mut pull = pull();
            pull[name] = value;
            parse_pull(&pull)
        };
        assert!(!with("isDraft", json!(true)).unwrap().ready);
        assert!(!with("mergeStateStatus", json!("BLOCKED")).unwrap().ready);
        assert_eq!(with("state", json!("CLOSED")), None);
        assert!(with("mergedAt", json!("2026-12-20T18:49:18Z")).unwrap().merged.is_some());
    }

    #[test]
    fn a_repo_that_only_can_be_read_is_not_merged_into() {
        let mut pull = pull();
        pull["repository"]["viewerPermission"] = json!("READ");
        assert!(!parse_pull(&pull).unwrap().ready);
    }

    #[test]
    fn an_issue_in_two_lists_is_there_once() {
        let issue = json!({ "number": 38, "title": "Pil yüzdesi", "state": "OPEN", "createdAt": "2026-12-20T18:48:46Z", "updatedAt": "2026-12-20T18:48:46Z",
            "author": { "login": "deniz" }, "repository": { "nameWithOwner": "deniz/knoll" }, "labels": { "nodes": [{ "name": "hata" }] }, "assignees": { "nodes": [{ "login": "ali" }, { "login": "Deniz" }] } });
        let mut other = issue.clone();
        (other["number"], other["author"]["login"], other["assignees"]) = (json!(39), json!("ali"), Value::Null);
        let data = json!({ "assigned": { "nodes": [issue] }, "written": { "nodes": [issue, null] }, "review": null, "other0": { "issues": { "nodes": [other, issue] } }, "other1": null });
        let lists = parse_lists(&data, "deniz");
        assert_eq!(lists.issues.len(), 1);
        assert_eq!((lists.others.len(), lists.others[0].number, lists.others[0].own, lists.others[0].assignee.as_deref()), (1, 39, false, None));
        assert!(lists.issues[0].mine && lists.issues[0].label.as_deref() == Some("hata"));
        assert_eq!(lists.login, "deniz");
    }

    #[test]
    fn a_pull_request_that_concerns_the_user_is_there_once() {
        let numbered = |number: u64| {
            let mut pull = pull();
            pull["number"] = json!(number);
            pull
        };
        let nodes = |numbers: &[u64]| json!({ "nodes": numbers.iter().map(|number| numbered(*number)).collect::<Vec<_>>() });
        let data = json!({ "open": nodes(&[1]), "review": nodes(&[2]), "involved": nodes(&[1, 2, 3]), "reviewed": nodes(&[3, 4]), "pulls0": { "pullRequests": nodes(&[1, 2, 4, 5]) } });
        let lists = parse_lists(&data, "deniz");
        let numbers = |pulls: &[Pull]| pulls.iter().map(|pull| pull.number).collect::<Vec<_>>();
        assert_eq!((numbers(&lists.pulls), numbers(&lists.related), numbers(&lists.other_pulls)), (vec![1], vec![2, 3, 4], vec![5]));
        assert_eq!(numbers(&lists.reviews), [2]);
    }

    #[test]
    fn the_last_text_that_names_the_user() {
        assert!(names("@Deniz bakar mısın?", "deniz"));
        assert!(!names("@denizli", "deniz") && !names("@deniz-2", "deniz") && !names("deniz", "deniz"));
        let said = |id: &str, who: &str, text: &str| json!({ "id": id, "author": { "login": who }, "bodyText": text, "createdAt": "2026-12-20T18:48:46Z" });
        let mut thread = said("t", "ali", "@deniz");
        thread["number"] = json!(112);
        thread["title"] = json!("Giriş");
        thread["repository"] = json!({ "nameWithOwner": "sirket/api" });
        thread["comments"] = json!({ "nodes": [said("1", "ali", "@deniz bakar mısın?"), said("2", "deniz", "@deniz ben"), said("3", "ali", "tamam")] });
        assert_eq!(parse_mention(&thread, "deniz").unwrap().id, "1");
        thread["comments"] = json!({ "nodes": [] });
        assert_eq!(parse_mention(&thread, "deniz").unwrap().id, "t");
        assert_eq!(parse_mention(&thread, "ali"), None);
    }

    fn run(status: &str, conclusion: Value, updated: &str) -> Run {
        let run = json!({ "id": 7, "run_attempt": 2, "name": "Build", "head_branch": "main", "display_title": "x", "status": status, "conclusion": conclusion,
            "workflow_id": 3, "run_started_at": "2026-12-20T18:48:00Z", "updated_at": updated, "actor": { "login": "Deniz" }, "triggering_actor": { "login": "ali" } });
        parse_run(&run, "sirket/api", "deniz").unwrap()
    }

    #[test]
    fn a_run() {
        let passed = run("completed", json!("success"), "2026-12-20T18:49:50Z");
        assert_eq!((passed.state, passed.took, passed.attempt), (State::Passed, Some(110_000), 2));
        // Run again by someone else, it is still the user's.
        assert_eq!((passed.own, passed.again, passed.who.as_str()), (true, false, "Deniz"));
        assert_eq!(run("completed", json!("timed_out"), "2026-12-20T18:49:50Z").state, State::Broken);
        assert_eq!(run("completed", json!("cancelled"), "2026-12-20T18:49:50Z").state, State::Other);
        let running = run("in_progress", Value::Null, "2026-12-20T18:49:50Z");
        assert_eq!((running.state, running.took), (State::Running, None));
        // Touched again days later.
        assert_eq!(run("completed", json!("success"), "2026-12-26T14:09:45Z").took, None);
    }

    #[test]
    fn the_broken_job_and_its_step() {
        let step = |name: &str, conclusion: &str, start: &str, end: &str| {
            json!({ "name": name, "status": "completed", "conclusion": conclusion, "started_at": start, "completed_at": end })
        };
        let job = json!({ "id": 5, "status": "completed", "conclusion": "failure", "steps": [
            step("Kur", "success", "2026-12-20T18:48:00Z", "2026-12-20T18:48:12Z"),
            step("Testler", "failure", "2026-12-20T18:48:12Z", "2026-12-20T18:48:43Z"),
            step("Yayınla", "skipped", "2026-12-20T18:48:43Z", "2026-12-20T18:48:43Z"),
        ] });
        let job = parse_job(&job).unwrap();
        assert_eq!(job.step().unwrap().name, "Testler");
        assert_eq!(job.steps.iter().map(|step| step.took).collect::<Vec<_>>(), [Some(12_000), Some(31_000), None]);
        let log = "\u{feff}2026-12-20T18:48:05.1Z kur\r\n2026-12-20T18:48:20.1Z ##[group]Run npm test\r\n2026-12-20T18:48:20.2Z ##[endgroup]\r\n\
                   2026-12-20T18:48:42.1Z \u{1b}[31mFAIL\u{1b}[0m a.test.ts\r\n  at a.ts:1\r\n2026-12-20T18:48:43.2Z ##[error]Process completed with exit code 1.\r\n\
                   2026-12-20T18:48:43.9Z Post job cleanup.\r\n2026-12-20T18:48:50.1Z sonra\r\n";
        let lines = last_lines(log, job.time);
        assert_eq!(lines.iter().map(|line| line.text.as_str()).collect::<Vec<_>>(), [
            "Run npm test",
            "FAIL a.test.ts",
            "  at a.ts:1",
            "Process completed with exit code 1."
        ]);
        assert!(lines[3].error && !lines[1].error);
    }

    #[test]
    fn only_the_end_of_a_long_log() {
        let log = (0..500).map(|i| format!("2026-12-20T18:48:05.1Z {i}\n")).collect::<String>();
        let lines = last_lines(&log, None);
        assert_eq!((lines.len(), lines[LOG_LINES - 1].text.as_str()), (LOG_LINES, "499"));
    }

    #[test]
    fn signing_in_with_a_code() {
        let code = json!({ "device_code": "d", "user_code": "WDJB-MJHT", "verification_uri": "https://github.com/login/device", "expires_in": 899, "interval": 5 });
        assert_eq!(parse_code(&code).unwrap().user, "WDJB-MJHT");
        let mut elsewhere = code;
        elsewhere["verification_uri"] = json!("https://ornek.com/login/device");
        assert_eq!(parse_code(&elsewhere), None);
        assert_eq!(parse_said(&json!({ "error": "slow_down" })), Some(Said::Slower));
        assert_eq!(parse_said(&json!({ "access_token": "gho_x" })), Some(Said::Token("gho_x".into())));
        assert_eq!(parse_said(&json!({ "error": "incorrect_client_credentials" })), None);
    }

    #[test]
    fn new_issues_are_asked_for_only_in_real_repos() {
        let query = lists_query(&["sirket/api".into(), "x\"/y".into()], More { newest: true, ..More::default() });
        assert!(query.contains("new0: repository(owner: \"sirket\", name: \"api\")") && !query.contains("new1"));
        assert_eq!(query.matches('{').count(), query.matches('}').count());
    }

    #[test]
    fn the_issues_of_others_are_asked_for_by_the_scope() {
        let query = |scope| lists_query(&["sirket/api".into()], More { scope, ..More::default() });
        assert!(!query(Scope::Own).contains("other0") && !query(Scope::Own).contains("new0"));
        assert!(query(Scope::Free).contains("other0") && query(Scope::Free).contains("assignee: null"));
        assert!(query(Scope::All).contains("other0") && !query(Scope::All).contains("assignee: null"));
        assert_eq!([1, 12, 100].map(issues_each), [50, 25, 10]);
    }

    #[test]
    fn the_pull_requests_of_others_are_asked_for_when_they_are_listed() {
        let query = |pulls| lists_query(&["sirket/api".into()], More { pulls, ..More::default() });
        let (own, related, all) = (query(PullScope::Own), query(PullScope::Related), query(PullScope::All));
        assert!(!own.contains("pulls0") && !own.contains("reviewed-by"));
        assert!(!related.contains("pulls0") && related.contains("reviewed-by"));
        assert!(all.contains("pulls0") && all.contains("reviewed-by") && !all.contains("other0"));
        assert_eq!(all.matches('{').count(), all.matches('}').count());
        assert_eq!([1, 12, 100].map(pulls_each), [30, 8, 5]);
    }

    #[test]
    fn a_pull_request_of_the_user_is_not_among_the_others() {
        let mut other = pull();
        (other["number"], other["author"]["login"]) = (json!(63), json!("ali"));
        let data = json!({ "open": { "nodes": [pull()] }, "pulls0": { "pullRequests": { "nodes": [other, pull()] } }, "pulls1": null });
        let lists = parse_lists(&data, "deniz");
        assert_eq!(lists.pulls.iter().map(|pull| pull.number).collect::<Vec<_>>(), [42]);
        assert_eq!(lists.other_pulls.iter().map(|pull| (pull.number, pull.author.as_str())).collect::<Vec<_>>(), [(63, "ali")]);
    }

    /// By hand: `cargo test --lib github_answers -- --ignored --nocapture`. Uses the account of `gh`, and only reads.
    #[test]
    #[ignore = "asks the real service"]
    fn github_answers() {
        let token = std::process::Command::new("gh").args(["auth", "token"]).output().unwrap().stdout;
        let api = Api::new(String::from_utf8(token).unwrap().trim().into());
        let login = api.login().unwrap();
        let repos = api.repos().unwrap();
        let chosen = repos.iter().take(12).map(|repo| repo.name.clone()).collect::<Vec<_>>();
        for (scope, pulls) in [(Scope::Own, PullScope::Own), (Scope::Own, PullScope::Related), (Scope::Own, PullScope::All), (Scope::Free, PullScope::Own), (Scope::All, PullScope::All)] {
            let more = More { scope, pulls, newest: true };
            let asked = std::time::Instant::now();
            let lists = api.lists(&login, &chosen, more).unwrap();
            let took = asked.elapsed();
            let sizes = (lists.pulls.len(), lists.related.len(), lists.other_pulls.len(), lists.issues.len(), lists.others.len(), lists.opened.len());
            let query = format!("query {{ rateLimit {{ cost }} {}", lists_query(&chosen, more).trim_start_matches("query {"));
            let cost = api.query(&query, &Value::Null).unwrap()["data"]["rateLimit"]["cost"].clone();
            println!("{} repos; {scope:?}, pulls {pulls:?}: own pulls, related, others, own issues, others, new {sizes:?}, cost {cost}, {took:?}", chosen.len());
            assert!(pulls == PullScope::All || lists.other_pulls.is_empty());
            assert!(scope != Scope::Own || lists.others.is_empty());
            assert!(scope != Scope::Free || lists.others.iter().all(|issue| issue.assignee.is_none()));
        }
        let (runs, etag) = api.runs("tauri-apps/tauri", None, &login, false).unwrap().unwrap();
        assert!(!runs.is_empty() && api.runs("tauri-apps/tauri", etag.as_deref(), &login, false).unwrap().is_none());
        // Those of one person, here of whoever started the last one.
        let (theirs, _) = api.runs("tauri-apps/tauri", None, &runs[0].who, true).unwrap().unwrap();
        assert!(!theirs.is_empty() && theirs.iter().all(|run| run.own));
        assert_eq!(Api::new("ghp_0123456789abcdefghij".into()).login().unwrap_err().why, Fail::Ended);
    }
}
