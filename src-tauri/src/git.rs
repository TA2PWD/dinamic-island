//! The repos on the computer, read and changed with the `git` command-line tool. Every function waits until `git` is done.
//!
//! `repos.rs` keeps what is found here; see docs/tabs/github.md#the-computer.

use std::collections::{HashMap, HashSet};
use std::ffi::OsString;
use std::fs;
use std::io::{Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::win32::Job;

pub const NO_WINDOW: u32 = 0x0800_0000;
/// `git` is ended when it takes longer: a hook of the repo or a sign-in may never answer.
const LONGEST: Duration = Duration::from_secs(5 * 60);
/// As long as that for asking what is new, which nobody waits for.
pub const LONGEST_FETCH: Duration = Duration::from_secs(20);
/// The lines of new files are counted in so many files, and in none larger than this.
const COUNTED: usize = 200;
const COUNTED_SIZE: u64 = 1024 * 1024;
/// The longest that is shown of what `git` said, in letters.
const SAID: usize = 160;
/// What the island sets aside carries this and the branch it belongs to.
const MARK: &str = "Knoll: ";
/// What was set aside before the app was renamed.
const OLD_MARK: &str = "Dinamic Island: ";

/// Why something was not done; the same as in src/repos/state.ts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Why {
    NoGit,
    Offline,
    /// GitHub does not let the user, or `git` is not signed in.
    Refused,
    /// Both sides have commits the other one lacks.
    Diverged,
    /// A pull would write over changes that are not committed.
    Overwrites,
    /// `git` does not know whose commits these are.
    Nameless,
    BadName,
    /// A branch, or a folder, of this name is there already.
    Exists,
    /// The changes set aside do not fit on the branch any more. They are still in the stash.
    Kept,
    /// No branch is checked out, or the repo has no other side.
    Nowhere,
    /// The repo is not where it was.
    Gone,
    /// Something else is being done in the repo.
    Busy,
    /// The program that runs the commands, such as `npm`, was not found.
    NoRunner,
    Stopped,
    /// `said` tells more.
    Other,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Failed {
    pub why: Why,
    /// What `git` said.
    pub said: Option<String>,
}

impl From<Why> for Failed {
    fn from(why: Why) -> Self {
        Self { why, said: None }
    }
}

pub type Got<T> = Result<T, Failed>;

/// A changed file.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Change {
    pub path: String,
    /// `None`: not a text, or too large to count.
    pub added: Option<u32>,
    pub removed: Option<u32>,
    pub new: bool,
    /// `git` does not follow it yet.
    #[serde(skip)]
    untracked: bool,
}

/// How a repo stands.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Status {
    /// `None`: a commit is checked out, and no branch.
    pub branch: Option<String>,
    /// The branch on the other side, such as "origin/main".
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub changes: Vec<Change>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Branch {
    pub name: String,
    /// Its last commit, in milliseconds since the Unix epoch.
    pub at: u64,
    pub current: bool,
}

// --- What git says -----------------------------------------------------------------------

/// The answer to `git status --porcelain=v2 --branch -z --no-renames`.
fn parse_status(text: &str) -> Status {
    let mut status = Status::default();
    for part in text.split('\0') {
        let change = |path: Option<&str>, new: bool, untracked: bool| path.map(|path| Change { path: path.into(), new, untracked, ..Change::default() });
        let (kind, rest) = part.split_once(' ').unwrap_or((part, ""));
        match kind {
            "#" => {
                let (name, value) = rest.split_once(' ').unwrap_or((rest, ""));
                match name {
                    "branch.head" => status.branch = Some(value.to_string()).filter(|head| head != "(detached)"),
                    "branch.upstream" => status.upstream = Some(value.into()),
                    "branch.ab" => {
                        let mut counts = value.split(' ').map(|count| count.trim_start_matches(['+', '-']).parse().unwrap_or(0));
                        (status.ahead, status.behind) = (counts.next().unwrap_or(0), counts.next().unwrap_or(0));
                    }
                    _ => {}
                }
            }
            // The path is the last of a fixed number of fields, and may hold spaces.
            "1" => status.changes.extend(change(rest.splitn(8, ' ').nth(7), rest.starts_with('A'), false)),
            "u" => status.changes.extend(change(rest.splitn(10, ' ').nth(9), false, false)),
            "?" => status.changes.extend(change(Some(rest), true, true)),
            _ => {}
        }
    }
    status
}

/// Added and removed; `None` for what is not a text.
type Lines = (Option<u32>, Option<u32>);

/// The answer to `git diff --numstat -z --no-renames`: the lines added and removed, by the file.
fn parse_lines(text: &str) -> HashMap<&str, Lines> {
    fn one(part: &str) -> Option<(&str, Lines)> {
        let mut fields = part.splitn(3, '\t');
        let (added, removed, path) = (fields.next()?, fields.next()?, fields.next()?);
        Some((path, (added.parse().ok(), removed.parse().ok())))
    }
    text.split('\0').filter_map(one).collect()
}

fn parse_branches(text: &str) -> Vec<Branch> {
    let one = |line: &str| {
        let mut fields = line.split('\0');
        let (current, at, name) = (fields.next()? == "*", fields.next()?.parse::<u64>().ok()?, fields.next()?);
        Some(Branch { name: name.into(), at: at * 1000, current })
    };
    text.lines().filter_map(one).collect()
}

/// "owner/name" when the address is one of GitHub, in any of the ways `git` writes it.
fn repo_of(address: &str) -> Option<String> {
    let rest = address.trim().trim_end_matches('/');
    let rest = rest.strip_suffix(".git").unwrap_or(rest);
    let rest = rest.split_once("://").map_or(rest, |(_, rest)| rest);
    // A name to sign in with may stand before the host.
    let start = rest.find("github.com")?;
    if start != 0 && !rest[..start].ends_with('@') {
        return None;
    }
    let path = rest[start + "github.com".len()..].strip_prefix(['/', ':'])?;
    let mut parts = path.split('/');
    let (owner, name) = (parts.next()?, parts.next()?);
    (parts.next().is_none() && !owner.is_empty() && !name.is_empty()).then(|| format!("{owner}/{name}"))
}

/// How far a clone is, in percent, from one of the lines it writes.
fn percent_of(line: &str) -> Option<u8> {
    let rest = line.trim_start().strip_prefix("Receiving objects:")?;
    rest.split_once('%')?.0.trim().parse().ok()
}

fn failed(said: &str) -> Failed {
    let low = said.to_lowercase();
    let has = |parts: &[&str]| parts.iter().any(|part| low.contains(part));
    let why = if has(&["could not resolve host", "failed to connect", "could not connect", "timed out", "network is unreachable", "connection was reset"]) {
        Why::Offline
    } else if has(&["non-fast-forward", "fetch first", "not possible to fast-forward", "divergent branches", "diverging branches"]) {
        Why::Diverged
    } else if has(&["would be overwritten"]) {
        Why::Overwrites
    } else if has(&["please tell me who you are", "unable to auto-detect email", "empty ident name"]) {
        Why::Nameless
    } else if has(&["authentication failed", "permission denied", "returned error: 403", "could not read username", "repository not found", "terminal prompts disabled"]) {
        Why::Refused
    } else if has(&["already exists"]) {
        Why::Exists
    } else {
        Why::Other
    };
    let lines = || said.lines().map(str::trim).filter(|line| !line.is_empty());
    let telling = lines().find_map(|line| line.strip_prefix("fatal: ").or_else(|| line.strip_prefix("error: "))).or_else(|| lines().next_back());
    Failed { why, said: telling.filter(|_| why == Why::Other).map(|line| line.chars().take(SAID).collect()) }
}

// --- Asking git --------------------------------------------------------------------------

fn program() -> OsString {
    // One that was installed while the island runs is not in its `PATH` yet.
    let place = std::env::var_os("ProgramFiles").map(|place| PathBuf::from(place).join(r"Git\cmd\git.exe"));
    let in_path = std::env::var_os("PATH").is_some_and(|all| std::env::split_paths(&all).any(|dir| dir.join("git.exe").is_file()));
    place.filter(|place| !in_path && place.is_file()).map_or("git".into(), Into::into)
}

/// `git` in a folder, without a window and without questions in a terminal nobody sees.
fn git(folder: &Path, args: &[&str]) -> Command {
    let mut command = Command::new(program());
    command.args(["-c", "color.ui=false", "-c", "core.quotepath=false"]).args(args).current_dir(folder);
    command.env("LC_ALL", "C").env("GIT_TERMINAL_PROMPT", "0").creation_flags(NO_WINDOW);
    for name in ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "CLAUDECODE"] {
        command.env_remove(name);
    }
    command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    command
}

fn start(mut command: Command, folder: &Path) -> Got<(Child, Arc<Job>)> {
    if !folder.is_dir() {
        return Err(Why::Gone.into());
    }
    let other = |error: std::io::Error| Failed { why: Why::Other, said: Some(error.to_string()) };
    let job = Job::new(false).map_err(other)?;
    let child = command.spawn().map_err(|error| if error.kind() == std::io::ErrorKind::NotFound { Why::NoGit.into() } else { other(error) })?;
    let _ = job.take(&child);
    Ok((child, Arc::new(job)))
}

/// Gives what `git` wrote. `input`: what it reads.
fn ask_with(folder: &Path, args: &[&str], input: Option<&[u8]>) -> Got<String> {
    let mut command = git(folder, args);
    if input.is_some() {
        command.stdin(Stdio::piped());
    }
    let (mut child, job) = start(command, folder)?;
    let (done, waited) = mpsc::channel::<()>();
    let watch = thread::spawn(move || {
        if waited.recv_timeout(LONGEST) == Err(mpsc::RecvTimeoutError::Timeout) {
            job.end();
        }
    });
    if let (Some(input), Some(mut to)) = (input, child.stdin.take()) {
        // It may have ended before it read everything; its own answer says why.
        let _ = to.write_all(input);
    }
    let answer = child.wait_with_output();
    drop(done);
    let _ = watch.join();
    let answer = answer.map_err(|error| Failed { why: Why::Other, said: Some(error.to_string()) })?;
    if answer.status.success() {
        return Ok(String::from_utf8_lossy(&answer.stdout).into_owned());
    }
    // Some of it, such as what a hook of the repo writes, is on the other side.
    let said = [answer.stderr, answer.stdout].map(|bytes| String::from_utf8_lossy(&bytes).into_owned());
    Err(failed(&said.join("\n")))
}

fn ask(folder: &Path, args: &[&str]) -> Got<String> {
    ask_with(folder, args, None)
}

/// Reads without holding up a `git` the user runs, and without a program that a repo names for being asked.
fn look(folder: &Path, args: &[&str]) -> Got<String> {
    ask(folder, &[&["--no-optional-locks", "-c", "core.fsmonitor=false"], args].concat())
}

pub fn is_there() -> bool {
    look(&std::env::temp_dir(), &["--version"]).is_ok()
}

/// "owner/name" on GitHub, if that is where the repo comes from.
pub fn github_of(folder: &Path) -> Option<String> {
    repo_of(&look(folder, &["config", "--get", "remote.origin.url"]).ok()?)
}

/// How the repo stands, without the lines of its changes.
pub fn status(folder: &Path) -> Got<Status> {
    look(folder, &["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all", "--no-renames"]).map(|text| parse_status(&text))
}

/// As `status`, with the lines added and removed.
pub fn changes(folder: &Path) -> Got<Status> {
    let mut status = status(folder)?;
    // Without a commit there is nothing to compare with.
    let text = look(folder, &["diff", "HEAD", "--numstat", "-z", "--no-renames", "--no-ext-diff", "--no-textconv"]).unwrap_or_default();
    let lines = parse_lines(&text);
    let mut left = COUNTED;
    for change in &mut status.changes {
        if let Some((added, removed)) = lines.get(change.path.as_str()) {
            (change.added, change.removed) = (*added, *removed);
        } else if change.new && left > 0 {
            left -= 1;
            change.added = lines_in(&folder.join(&change.path));
        }
    }
    Ok(status)
}

fn lines_in(file: &Path) -> Option<u32> {
    let about = fs::symlink_metadata(file).ok().filter(|about| about.is_file() && about.len() <= COUNTED_SIZE)?;
    let mut bytes = Vec::with_capacity(about.len() as usize);
    fs::File::open(file).ok()?.take(COUNTED_SIZE).read_to_end(&mut bytes).ok()?;
    if bytes.contains(&0) {
        return None;
    }
    let ends = bytes.iter().filter(|byte| **byte == b'\n').count();
    Some((ends + usize::from(bytes.last().is_some_and(|last| *last != b'\n'))) as u32)
}

/// The commits that are on no other side; for a branch that has none.
pub fn unsent(folder: &Path) -> u32 {
    look(folder, &["rev-list", "--count", "HEAD", "--not", "--remotes"]).ok().and_then(|count| count.trim().parse().ok()).unwrap_or(0)
}

/// The branches on the computer, the one that was worked on last first.
pub fn branches(folder: &Path) -> Got<Vec<Branch>> {
    let form = "--format=%(HEAD)%00%(committerdate:unix)%00%(refname:short)";
    look(folder, &["for-each-ref", "refs/heads", "--sort=-committerdate", form]).map(|text| parse_branches(&text))
}

// --- Changing a repo ---------------------------------------------------------------------

/// Whether the settings of a repo itself name a program that `git` would run to reach the other side.
fn names_a_program(settings: &str) -> bool {
    let is_one = |name: &str| {
        let ends = |end: &str| name.starts_with("remote.") && name.ends_with(end);
        ["core.sshcommand", "core.gitproxy", "include.path"].contains(&name)
            || ["credential.", "protocol.", "includeif.", "url.", "filter."].iter().any(|start| name.starts_with(start))
            || ends(".uploadpack")
            || ends(".vcs")
    };
    settings.lines().any(|name| is_one(&name.trim().to_ascii_lowercase()))
}

/// Whether the island may ask the other side of a repo by itself: only the user starts what a repo wants to have run.
pub fn may_be_asked(folder: &Path) -> bool {
    look(folder, &["config", "--local", "--no-includes", "--name-only", "--list"]).is_ok_and(|settings| !names_a_program(&settings))
}

/// Asks the other side what is new; no file of the user changes. Never opens a window to sign in, and runs no hook.
pub fn fetch(folder: &Path) -> Got<()> {
    let mut command = git(folder, &["-c", "core.hooksPath=/dev/null", "fetch", "--quiet", "--no-tags", "--no-recurse-submodules"]);
    command.env("GCM_INTERACTIVE", "never").stdout(Stdio::null()).stderr(Stdio::null());
    let (mut child, job) = start(command, folder)?;
    let begun = Instant::now();
    let done = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) if begun.elapsed() < LONGEST_FETCH => thread::sleep(Duration::from_millis(50)),
            _ => {
                job.end();
                let _ = child.wait();
                break false;
            }
        }
    };
    if done { Ok(()) } else { Err(Why::Offline.into()) }
}

/// Never joins two sides by itself.
pub fn pull(folder: &Path) -> Got<()> {
    if status(folder)?.upstream.is_none() {
        return Err(Why::Nowhere.into());
    }
    ask(folder, &["pull", "--ff-only", "--no-rebase"]).map(drop)
}

/// Sends the branch under its own name, and makes it there when it is new. Never by force.
pub fn push(folder: &Path) -> Got<()> {
    let branch = status(folder)?.branch.ok_or(Why::Nowhere)?;
    let own = format!("refs/heads/{branch}");
    let place = look(folder, &["for-each-ref", "--format=%(upstream:remotename)%00%(upstream:remoteref)%00%(upstream:track)", &own])?;
    let place = place.trim_end_matches(['\r', '\n']).split('\0').collect::<Vec<_>>();
    let to = format!("HEAD:{own}");
    match place[..] {
        // One that follows a branch of another name, as when it was made from "origin/main", must not end up in that one.
        [remote, there, track] if !remote.is_empty() && there == own && track != "[gone]" => ask(folder, &["push", remote, &to]).map(drop),
        _ => {
            let remotes = look(folder, &["remote"])?;
            let remote = remotes.lines().find(|name| *name == "origin").or(remotes.lines().next()).ok_or(Why::Nowhere)?;
            ask(folder, &["push", "--set-upstream", remote, &to]).map(drop)
        }
    }
}

/// Commits these files, whole, and leaves everything else as it is.
pub fn commit(folder: &Path, message: &str, files: &[String]) -> Got<()> {
    let list = |files: &[&str]| files.join("\0").into_bytes();
    let from_input = ["--pathspec-from-file=-", "--pathspec-file-nul"];
    let new = status(folder)?.changes.into_iter().filter(|change| change.untracked && files.contains(&change.path)).map(|change| change.path);
    let new = new.collect::<Vec<_>>();
    let new = list(&new.iter().map(String::as_str).collect::<Vec<_>>());
    if !new.is_empty() {
        ask_with(folder, &[&["--literal-pathspecs", "add", "--intent-to-add"], &from_input[..]].concat(), Some(&new))?;
    }
    let all = list(&files.iter().map(String::as_str).collect::<Vec<_>>());
    let done = ask_with(folder, &[&["--literal-pathspecs", "commit", "--only", "-m", message], &from_input[..]].concat(), Some(&all));
    if done.is_err() && !new.is_empty() {
        let _ = ask_with(folder, &[&["--literal-pathspecs", "reset", "--quiet"], &from_input[..]].concat(), Some(&new));
    }
    done.map(drop)
}

/// Makes a branch out of the one that is checked out. The changes come along.
pub fn new_branch(folder: &Path, name: &str) -> Got<()> {
    if name.starts_with('-') || look(folder, &["check-ref-format", "--branch", name]).is_err() {
        return Err(Why::BadName.into());
    }
    ask(folder, &["switch", "--create", name]).map(drop)
}

/// Goes to another branch. What is not committed is set aside for the branch it is left on, and what was set aside for the new one comes back.
/// `Why::Kept` says that it is on the new branch, but that this did not fit.
pub fn switch(folder: &Path, to: &str) -> Got<()> {
    if !branches(folder)?.iter().any(|branch| branch.name == to) {
        return Err(Why::Gone.into());
    }
    let status = status(folder)?;
    let last = || look(folder, &["rev-parse", "--quiet", "--verify", "refs/stash"]).unwrap_or_default();
    let before = last();
    if !status.changes.is_empty() {
        let from = status.branch.as_deref().ok_or(Why::Nowhere)?;
        ask(folder, &["stash", "push", "--include-untracked", "--message", &format!("{MARK}{from}")])?;
    }
    if let Err(failed) = ask(folder, &["switch", "--no-guess", to]) {
        if last() != before {
            ask(folder, &["stash", "pop", "--index"]).map_err(|_| Why::Kept)?;
        }
        return Err(failed);
    }
    bring_back(folder, to)
}

/// Puts back what was set aside for this branch, but only where that is sure to work: half of it with marks in the files would be worse.
fn bring_back(folder: &Path, branch: &str) -> Got<()> {
    let list = look(folder, &["stash", "list", "--format=%gs"])?;
    let wanted = [MARK, OLD_MARK].map(|mark| format!("On {branch}: {mark}{branch}"));
    let Some(at) = list.lines().position(|about| wanted.iter().any(|one| one == about)) else { return Ok(()) };
    let stash = &format!("stash@{{{at}}}");
    let names = |args: &[&str]| look(folder, args).map(|text| text.split('\0').filter(|name| !name.is_empty()).map(String::from).collect::<HashSet<_>>());
    let (base, new) = (format!("{stash}^1"), format!("{stash}^3"));
    let changed = names(&["diff", "--name-only", "--no-renames", "-z", &base, stash])?;
    // Without new files there is no third part.
    let added = names(&["ls-tree", "-r", "--name-only", "-z", &new]).unwrap_or_default();
    let meanwhile = names(&["diff", "--name-only", "--no-renames", "-z", &base, "HEAD"])?;
    if changed.iter().any(|name| meanwhile.contains(name)) || added.iter().any(|name| folder.join(name).exists()) {
        return Err(Why::Kept.into());
    }
    ask(folder, &["stash", "pop", stash]).map(drop).map_err(|_| Why::Kept.into())
}

/// A clone that is going on.
pub struct Clone {
    child: Child,
    job: Arc<Job>,
    into: PathBuf,
}

/// Begins to clone a repo of GitHub into a new folder of `parent`, named after the repo.
pub fn clone(repo: &str, parent: &Path) -> Got<Clone> {
    let name = repo.split('/').nth(1).ok_or(Why::Gone)?;
    let into = parent.join(name);
    if into.exists() {
        return Err(Why::Exists.into());
    }
    let mut command = git(parent, &["clone", "--progress", "--", &format!("https://github.com/{repo}.git"), name]);
    command.stdout(Stdio::null());
    let (child, job) = start(command, parent)?;
    Ok(Clone { child, job, into })
}

impl Clone {
    pub fn job(&self) -> Arc<Job> {
        self.job.clone()
    }

    /// Tells how far it is, in percent, until it is done. What a stopped or failed one leaves behind is removed.
    pub fn follow(mut self, tell: impl Fn(u8)) -> Got<PathBuf> {
        let mut said = String::new();
        if let Some(from) = self.child.stderr.take() {
            let mut line = Vec::new();
            for byte in std::io::BufReader::new(from).bytes().map_while(Result::ok) {
                // It writes over the same line again and again.
                if byte != b'\r' && byte != b'\n' {
                    line.push(byte);
                    continue;
                }
                let text = String::from_utf8_lossy(&line).into_owned();
                match percent_of(&text) {
                    Some(percent) => tell(percent),
                    None => said.extend([text.as_str(), "\n"]),
                }
                line.clear();
            }
        }
        if self.child.wait().is_ok_and(|status| status.success()) {
            return Ok(self.into);
        }
        // The folder was not there before, so everything in it is from the clone.
        if self.into.exists()
            && let Err(error) = fs::remove_dir_all(&self.into)
        {
            eprintln!("what a clone left behind could not be removed: {error}");
        }
        Err(failed(&said))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_status() {
        let text = "# branch.oid 1234\0# branch.head main\0# branch.upstream origin/main\0# branch.ab +2 -4\0\
            1 .M N... 100644 100644 100644 aa bb src/App one.tsx\0\
            1 A. N... 000000 100644 100644 00 bb b.rs\0\
            u UU N... 100644 100644 100644 100644 aa bb cc c.rs\0\
            ? yeni dosya.txt\0";
        let status = parse_status(text);
        assert_eq!((status.branch.as_deref(), status.upstream.as_deref()), (Some("main"), Some("origin/main")));
        assert_eq!((status.ahead, status.behind), (2, 4));
        let files = status.changes.iter().map(|change| (change.path.as_str(), change.new)).collect::<Vec<_>>();
        assert_eq!(files, [("src/App one.tsx", false), ("b.rs", true), ("c.rs", false), ("yeni dosya.txt", true)]);
        assert_eq!(parse_status("# branch.head (detached)\0"), Status::default());
    }

    #[test]
    fn the_lines_of_a_change() {
        let lines = parse_lines("24\t6\tsrc/App.tsx\0-\t-\ta b.png\0");
        assert_eq!((lines["src/App.tsx"], lines["a b.png"]), ((Some(24), Some(6)), (None, None)));
    }

    #[test]
    fn where_a_repo_comes_from() {
        let same = ["https://github.com/deniz/api.git", "https://deniz@github.com/deniz/api", "git@github.com:deniz/api.git", "ssh://git@github.com/deniz/api.git/\n"];
        for address in same {
            assert_eq!(repo_of(address).as_deref(), Some("deniz/api"), "{address}");
        }
        for address in ["https://gitlab.com/deniz/api.git", "https://ornek.com/github.com/deniz/api", "https://github.com/deniz", r"C:\api", "https://notgithub.com/deniz/api"] {
            assert_eq!(repo_of(address), None, "{address}");
        }
    }

    #[test]
    fn how_far_a_clone_is() {
        assert_eq!(percent_of("Receiving objects:  42% (42/100), 1.2 MiB | 3 MiB/s"), Some(42));
        assert_eq!((percent_of("Receiving objects: 100% (9/9), done."), percent_of("Resolving deltas:  10% (1/10)")), (Some(100), None));
    }

    #[test]
    fn why_it_did_not_work() {
        let why = |said: &str| failed(said).why;
        assert_eq!(why("fatal: unable to access 'https://github.com/a/b.git/': Could not resolve host: github.com"), Why::Offline);
        assert_eq!(why("fatal: unable to access 'https://github.com/a/b.git/': The requested URL returned error: 403"), Why::Refused);
        assert_eq!(why("fatal: Not possible to fast-forward, aborting."), Why::Diverged);
        assert_eq!(why(" ! [rejected]        HEAD -> main (fetch first)"), Why::Diverged);
        assert_eq!(why("error: Your local changes to the following files would be overwritten by merge:"), Why::Overwrites);
        assert_eq!(failed("ipucu\nerror: bir sey oldu\nson"), Failed { why: Why::Other, said: Some("bir sey oldu".into()) });
        assert_eq!(failed("biome: 3 hata\n").said.as_deref(), Some("biome: 3 hata"));
    }

    /// Two repos and what stands between them, as on GitHub: "ours" and "theirs" are clones of "side.git".
    struct Place(PathBuf);

    impl Place {
        fn new(name: &str) -> Option<Self> {
            if !is_there() {
                eprintln!("skipped: there is no git on this computer");
                return None;
            }
            let place = Self(std::env::temp_dir().join(format!("knoll-git-{name}-{}", std::process::id())));
            let _ = fs::remove_dir_all(&place.0);
            fs::create_dir_all(&place.0).unwrap();
            ask(&place.0, &["init", "--quiet", "--bare", "--initial-branch=main", "side.git"]).unwrap();
            for name in ["ours", "theirs"] {
                ask(&place.0, &["clone", "--quiet", "side.git", name]).unwrap();
                for (key, value) in [("user.name", "deniz"), ("user.email", "deniz@ornek.com"), ("commit.gpgsign", "false"), ("core.autocrlf", "false")] {
                    ask(&place.0.join(name), &["config", key, value]).unwrap();
                }
            }
            place.write("ours", "a.txt", "bir\niki\n");
            commit(&place.at("ours"), "ilk", &["a.txt".into()]).unwrap();
            push(&place.at("ours")).unwrap();
            pull_first(&place.at("theirs"));
            Some(place)
        }

        fn at(&self, repo: &str) -> PathBuf {
            self.0.join(repo)
        }

        fn write(&self, repo: &str, file: &str, text: &str) {
            fs::write(self.at(repo).join(file), text).unwrap();
        }

        fn read(&self, repo: &str, file: &str) -> Option<String> {
            fs::read_to_string(self.at(repo).join(file)).ok()
        }
    }

    impl Drop for Place {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// It was cloned while the other side was empty.
    fn pull_first(folder: &Path) {
        ask(folder, &["fetch", "--quiet"]).unwrap();
        ask(folder, &["switch", "--quiet", "--force-create", "main", "origin/main"]).unwrap();
    }

    fn why<T: std::fmt::Debug>(got: Got<T>) -> Why {
        got.unwrap_err().why
    }

    #[test]
    fn a_commit_takes_only_the_ticked_files() {
        let Some(place) = Place::new("commit") else { return };
        let ours = place.at("ours");
        place.write("ours", "a.txt", "bir\nüç\ndört\n");
        place.write("ours", "yeni [1].txt", "x\ny");
        place.write("ours", "kalsın.txt", "z\n");
        let status = changes(&ours).unwrap();
        let of = |name: &str| status.changes.iter().find(|change| change.path == name).unwrap().clone();
        assert_eq!((of("a.txt").added, of("a.txt").removed, of("a.txt").new), (Some(2), Some(1), false));
        assert_eq!((of("yeni [1].txt").added, of("yeni [1].txt").new), (Some(2), true));

        commit(&ours, "# iki dosya", &["a.txt".into(), "yeni [1].txt".into()]).unwrap();
        let left = super::status(&ours).unwrap();
        assert_eq!(left.changes.iter().map(|change| change.path.as_str()).collect::<Vec<_>>(), ["kalsın.txt"]);
        assert_eq!((left.ahead, left.behind), (1, 0));

        // A removed file, also one that `git` was told of.
        ask(&ours, &["rm", "--quiet", "yeni [1].txt"]).unwrap();
        fs::remove_file(ours.join("a.txt")).unwrap();
        commit(&ours, "silindi", &["a.txt".into(), "yeni [1].txt".into()]).unwrap();
        assert_eq!(super::status(&ours).unwrap().changes.len(), 1);
    }

    #[test]
    fn a_commit_that_a_hook_refuses_changes_nothing() {
        let Some(place) = Place::new("hook") else { return };
        let ours = place.at("ours");
        fs::write(ours.join(".git/hooks/pre-commit"), "#!/bin/sh\necho 'olmaz' >&2\nexit 1\n").unwrap();
        place.write("ours", "yeni.txt", "x\n");
        let before = super::status(&ours).unwrap();
        assert_eq!(commit(&ours, "x", &["yeni.txt".into()]), Err(Failed { why: Why::Other, said: Some("olmaz".into()) }));
        assert_eq!(super::status(&ours).unwrap(), before);
    }

    #[test]
    fn sending_and_getting() {
        let Some(place) = Place::new("push") else { return };
        let (ours, theirs) = (place.at("ours"), place.at("theirs"));
        place.write("theirs", "b.txt", "onlar\n");
        commit(&theirs, "onlardan", &["b.txt".into()]).unwrap();
        push(&theirs).unwrap();
        fetch(&ours).unwrap();
        assert_eq!(super::status(&ours).unwrap().behind, 1);

        // Both sides have something new: neither way works, and nothing is forced.
        place.write("ours", "a.txt", "biz\n");
        commit(&ours, "bizden", &["a.txt".into()]).unwrap();
        assert_eq!((why(push(&ours)), why(pull(&ours))), (Why::Diverged, Why::Diverged));

        ask(&ours, &["reset", "--quiet", "--hard", "HEAD~1"]).unwrap();
        place.write("ours", "b.txt", "benim\n");
        assert_eq!((why(pull(&ours)), place.read("ours", "b.txt").as_deref()), (Why::Overwrites, Some("benim\n")));
        fs::remove_file(ours.join("b.txt")).unwrap();
        pull(&ours).unwrap();
        assert_eq!(place.read("ours", "b.txt").as_deref(), Some("onlar\n"));
    }

    #[test]
    fn a_new_branch_goes_out_under_its_own_name() {
        let Some(place) = Place::new("branch") else { return };
        let ours = place.at("ours");
        assert_eq!((why(new_branch(&ours, "iki kelime")), why(new_branch(&ours, "-x")), why(new_branch(&ours, "main"))), (Why::BadName, Why::BadName, Why::Exists));
        // As made from "origin/main", which it then follows.
        ask(&ours, &["switch", "--quiet", "--create", "ozellik/raf", "--track", "origin/main"]).unwrap();
        place.write("ours", "a.txt", "raf\n");
        commit(&ours, "raf", &["a.txt".into()]).unwrap();
        push(&ours).unwrap();
        let there = look(&place.at("side.git"), &["log", "--format=%s", "main"]).unwrap();
        assert_eq!(there.trim(), "ilk");
        assert_eq!(super::status(&ours).unwrap().upstream.as_deref(), Some("origin/ozellik/raf"));

        new_branch(&ours, "yerel").unwrap();
        assert_eq!((why(pull(&ours)), unsent(&ours)), (Why::Nowhere, 0));
        let names = branches(&ours).unwrap();
        assert_eq!(names.iter().filter(|branch| branch.current).map(|branch| branch.name.as_str()).collect::<Vec<_>>(), ["yerel"]);
        assert_eq!(names.len(), 3);
    }

    #[test]
    fn what_is_set_aside_comes_back() {
        let Some(place) = Place::new("switch") else { return };
        let ours = place.at("ours");
        ask(&ours, &["branch", "diger"]).unwrap();
        place.write("ours", "a.txt", "yarım\n");
        place.write("ours", "yeni.txt", "x\n");
        switch(&ours, "diger").unwrap();
        assert_eq!((place.read("ours", "a.txt").as_deref(), place.read("ours", "yeni.txt")), (Some("bir\niki\n"), None));
        switch(&ours, "main").unwrap();
        assert_eq!((place.read("ours", "a.txt").as_deref(), place.read("ours", "yeni.txt").as_deref()), (Some("yarım\n"), Some("x\n")));
        assert_eq!(look(&ours, &["stash", "list"]).unwrap(), "");
        assert_eq!(why(switch(&ours, "yok")), Why::Gone);
    }

    #[test]
    fn what_was_set_aside_before_the_new_name_comes_back() {
        let Some(place) = Place::new("old-name") else { return };
        let ours = place.at("ours");
        ask(&ours, &["branch", "diger"]).unwrap();
        place.write("ours", "a.txt", "yarım\n");
        ask(&ours, &["stash", "push", "--message", &format!("{OLD_MARK}main")]).unwrap();
        ask(&ours, &["switch", "diger"]).unwrap();
        switch(&ours, "main").unwrap();
        assert_eq!(place.read("ours", "a.txt").as_deref(), Some("yarım\n"));
    }

    #[test]
    fn what_does_not_fit_any_more_stays_set_aside() {
        let Some(place) = Place::new("kept") else { return };
        let ours = place.at("ours");
        ask(&ours, &["branch", "diger"]).unwrap();
        place.write("ours", "a.txt", "yarım\n");
        switch(&ours, "diger").unwrap();
        // The branch goes on meanwhile, in the same file.
        ask(&ours, &["switch", "--quiet", "main"]).unwrap();
        place.write("ours", "a.txt", "başka\n");
        commit(&ours, "başka", &["a.txt".into()]).unwrap();
        ask(&ours, &["switch", "--quiet", "diger"]).unwrap();
        assert_eq!(why(switch(&ours, "main")), Why::Kept);
        assert_eq!(place.read("ours", "a.txt").as_deref(), Some("başka\n"));
        assert_eq!(super::status(&ours).unwrap().changes, []);
        assert_eq!(look(&ours, &["stash", "list"]).unwrap().lines().count(), 1);
    }

    #[test]
    fn a_repo_that_wants_a_program_run_is_not_asked() {
        assert!(!names_a_program("core.bare\nremote.origin.url\nremote.origin.fetch\nbranch.main.merge\nuser.name"));
        for name in ["core.sshCommand", "credential.helper", "remote.origin.uploadpack", "protocol.ext.allow", "include.path"] {
            assert!(names_a_program(&format!("core.bare\n{name}\n")), "{name}");
        }
    }
}
