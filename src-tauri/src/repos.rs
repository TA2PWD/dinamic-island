//! The repos on the computer: the folders they are looked for in, how each stands, what is cloned, and the commands that run.
//!
//! `git.rs` asks `git`, `scripts.rs` reads and runs the commands; see docs/tabs/github.md#the-computer.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{fs, io, thread};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::git::{self, Branch, Change, Failed, Got, Why};
use crate::scripts::{self, Output, Script};
use crate::win32::Job;
use crate::{claude_start, files, github_api, trace, win32};

const FILE: &str = "repos.json";
/// So many folders under a repo folder are looked in, and so many of them at the most.
const DEEP: usize = 3;
const MOST_FOLDERS: usize = 4000;
/// So many repos are asked how they stand at the same time.
const AT_ONCE: usize = 4;
/// GitHub is asked for new commits of a repo on the screen at most this often.
const FETCH_EVERY: Duration = Duration::from_secs(5 * 60);
/// The page `git` is loaded from.
const GIT_PAGE: &str = "https://git-scm.com/download/win";

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |time| time.as_millis() as u64)
}

/// Kept in the file.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
struct Kept {
    folders: Vec<PathBuf>,
    /// The repos that are not among the user's on GitHub are shown, too.
    others: bool,
}

/// A folder that repos are looked for in.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Folder {
    path: PathBuf,
    repos: usize,
}

/// A repo on the computer.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
struct Local {
    path: PathBuf,
    name: String,
    /// "owner/name" on GitHub.
    github: Option<String>,
    /// `None`: a commit is checked out, and no branch.
    branch: Option<String>,
    /// The branch is on the other side, too.
    sent: bool,
    ahead: u32,
    behind: u32,
    changes: usize,
}

impl Local {
    fn take(&mut self, status: &git::Status, unsent: u32) {
        self.branch.clone_from(&status.branch);
        self.sent = status.upstream.is_some();
        (self.ahead, self.behind) = (if self.sent { status.ahead } else { unsent }, status.behind);
        self.changes = status.changes.len();
    }
}

/// A repo that is being cloned, or could not be.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Cloning {
    repo: String,
    percent: u8,
    failed: Option<Failed>,
    /// Where it goes, for trying again.
    into: PathBuf,
}

/// A command the island has started, and how it ended.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Running {
    id: u32,
    path: PathBuf,
    /// The repo's name.
    project: String,
    folder: String,
    name: String,
    with: &'static str,
    started: u64,
    port: Option<u16>,
    ended: Option<Ended>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
struct Ended {
    at: u64,
    code: Option<i32>,
}

/// Sent to the web side as `island://repos`; the same as in src/repos/state.ts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Shown {
    /// The computer was looked through at least once.
    ready: bool,
    /// `git` was found.
    git: bool,
    folders: Vec<Folder>,
    others: bool,
    repos: Vec<Local>,
    clones: Vec<Cloning>,
    commands: Vec<Running>,
}

/// What the screen of one repo shows.
#[derive(Clone, Debug, Serialize)]
pub struct Detail {
    changes: Vec<Change>,
    branches: Vec<Branch>,
    scripts: Vec<Script>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum With {
    Code,
    Folder,
    Terminal,
}

/// What the user does.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    /// The repos are on the screen.
    Look,
    /// These repos are on the screen: what is new on GitHub is asked for, if it was not just now.
    Fetch { paths: Vec<PathBuf> },
    AddFolder,
    RemoveFolder { path: PathBuf },
    Others { on: bool },
    /// Clones a repo of GitHub into one of the folders.
    Clone { repo: String, into: PathBuf },
    StopClone { repo: String },
    Open { path: PathBuf, with: With },
    /// Ends a command and everything it started.
    Stop { id: u32 },
    /// Opens the page a running command serves.
    Browse { id: u32 },
    GetGit,
}

/// Something done in a repo, whose answer the user waits for.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Ask {
    Pull,
    Push,
    Commit { message: String, files: Vec<String> },
    Switch { to: String },
    Branch { name: String },
    /// Runs a command of a `package.json`.
    Start { folder: String, name: String },
}

/// Told by the closed island; the same as in src/events/catalogue.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum Event {
    /// A command ended by an error.
    GithubCommand { command: u32, name: String, project: String, code: Option<i32> },
}

// --- The rules ---------------------------------------------------------------------------

/// The repos in a folder and the folders under it. One that is inside another is not looked for.
fn repos_in(folder: &Path) -> Vec<PathBuf> {
    fn go(folder: &Path, deep: usize, left: &mut usize, found: &mut Vec<PathBuf>) {
        if folder.join(".git").exists() {
            found.push(folder.into());
            return;
        }
        if deep == 0 {
            return;
        }
        for name in scripts::folders_in(folder) {
            if *left == 0 {
                return;
            }
            *left -= 1;
            go(&folder.join(name), deep - 1, left, found);
        }
    }
    let mut found = Vec::new();
    go(folder, DEEP, &mut MOST_FOLDERS.clone(), &mut found);
    found
}

fn name_of(path: &Path) -> String {
    path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned()
}

#[derive(Default)]
struct All {
    kept: Kept,
    ready: bool,
    git: bool,
    repos: Vec<Local>,
    clones: Vec<(Cloning, Option<Arc<Job>>)>,
    commands: Vec<Command>,
}

struct Command {
    shown: Running,
    output: Arc<Mutex<Output>>,
    job: Arc<Job>,
    /// The user ended it, so its end is no news.
    stopped: bool,
}

impl All {
    fn shown(&self) -> Shown {
        let count = |folder: &PathBuf| self.repos.iter().filter(|repo| repo.path.starts_with(folder)).count();
        Shown {
            ready: self.ready,
            git: self.git,
            folders: self.kept.folders.iter().map(|path| Folder { path: path.clone(), repos: count(path) }).collect(),
            others: self.kept.others,
            repos: self.repos.clone(),
            clones: self.clones.iter().map(|(clone, _)| clone.clone()).collect(),
            commands: self.commands.iter().map(|command| command.shown.clone()).collect(),
        }
    }

    /// Only what was found in the user's own folders is touched.
    fn is_known(&self, path: &Path) -> bool {
        self.repos.iter().any(|repo| repo.path == path)
    }

    fn going_on(&self) -> (Vec<String>, Vec<String>) {
        let commands = self.commands.iter().map(|command| &command.shown).filter(|shown| shown.ended.is_none());
        let clones = self.clones.iter().filter(|(clone, _)| clone.failed.is_none());
        (commands.map(|shown| format!("{} run {}", shown.with, shown.name)).collect(), clones.map(|(clone, _)| clone.repo.clone()).collect())
    }

    fn cloning(&mut self, repo: &str) -> Option<&mut Cloning> {
        self.clones.iter_mut().map(|(clone, _)| clone).find(|clone| clone.repo == repo)
    }

    fn command(&mut self, id: u32) -> Option<&mut Command> {
        self.commands.iter_mut().find(|command| command.shown.id == id)
    }

    /// A command has ended. What the user stopped leaves nothing behind; an error is told.
    fn ended(&mut self, id: u32, code: Option<i32>, at: u64) -> Option<Event> {
        let command = self.command(id)?;
        command.shown.port = None;
        command.shown.ended = Some(Ended { at, code });
        let shown = command.shown.clone();
        if command.stopped {
            self.commands.retain(|command| command.shown.id != id);
            return None;
        }
        (code != Some(0)).then(|| Event::GithubCommand { command: id, name: format!("{} run {}", shown.with, shown.name), project: shown.project, code })
    }
}

fn load(folder: &Path) -> Kept {
    let path = folder.join(FILE);
    let Ok(text) = fs::read_to_string(&path) else { return Kept::default() };
    serde_json::from_str(&text).unwrap_or_else(|error| {
        eprintln!("the file of the repo folders could not be read: {error}");
        let _ = fs::rename(&path, folder.join("repos.broken.json"));
        Kept::default()
    })
}

// --- The keeper --------------------------------------------------------------------------

/// When the settings of a repo were last changed, and where they say it comes from.
type Origin = (Option<SystemTime>, Option<String>);

pub struct Keeper {
    all: Mutex<All>,
    hands: Mutex<Hands>,
    /// GitHub has answered for a repo.
    fetched: Condvar,
    reading: AtomicBool,
    /// It was asked for again while it was going on.
    again: AtomicBool,
    next: AtomicU32,
    origins: Mutex<HashMap<PathBuf, Origin>>,
    folder: PathBuf,
}

/// The repos something is being done in.
#[derive(Default)]
struct Hands {
    /// By the user.
    busy: Vec<PathBuf>,
    /// By the island itself: it asks GitHub what is new.
    fetching: Vec<PathBuf>,
    /// When it last asked.
    asked: HashMap<PathBuf, Instant>,
}

impl Hands {
    /// Whether GitHub is to be asked now; then it counts as being asked. Nothing the user does is disturbed.
    fn begin_fetch(&mut self, path: &Path, now: Instant) -> bool {
        let is_new = self.asked.get(path).is_some_and(|at| now.duration_since(*at) < FETCH_EVERY);
        if is_new || self.busy.iter().chain(&self.fetching).any(|one| one == path) {
            return false;
        }
        self.asked.insert(path.into(), now);
        self.fetching.push(path.into());
        true
    }
}

/// Something is done in a repo for as long as this lives.
struct Turn<'a> {
    keeper: &'a Keeper,
    path: PathBuf,
}

impl Drop for Turn<'_> {
    fn drop(&mut self) {
        self.keeper.hands.lock().unwrap().busy.retain(|path| *path != self.path);
    }
}

impl Keeper {
    pub fn new(folder: PathBuf) -> Self {
        Self {
            all: Mutex::new(All { kept: load(&folder), git: true, ..All::default() }),
            hands: Mutex::default(),
            fetched: Condvar::new(),
            reading: AtomicBool::new(false),
            again: AtomicBool::new(false),
            next: AtomicU32::new(1),
            origins: Mutex::default(),
            folder,
        }
    }

    pub fn shown(&self) -> Shown {
        self.all.lock().unwrap().shown()
    }

    /// The folders the user keeps repos in.
    pub fn folders(&self) -> Vec<PathBuf> {
        self.all.lock().unwrap().kept.folders.clone()
    }

    /// What ends with the app: the commands that run, as they are typed, and the repos being cloned.
    pub fn going_on(&self) -> (Vec<String>, Vec<String>) {
        self.all.lock().unwrap().going_on()
    }

    /// Changes what is known, keeps it in the file and tells the web side.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> T) -> T {
        let mut all = self.all.lock().unwrap();
        let (kept, shown) = (all.kept.clone(), all.shown());
        let result = change(&mut all);
        if all.kept != kept {
            let written = serde_json::to_string(&all.kept).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the file of the repo folders could not be written: {error}");
            }
        }
        let after = all.shown();
        if after != shown {
            let _ = app.emit("island://repos", &after);
        }
        result
    }

    fn turn(&self, path: &Path) -> Got<Turn<'_>> {
        // Two of `git` at once would be in each other's way, and what the island does by itself is over in a moment.
        let is_fetching = |hands: &mut Hands| hands.fetching.iter().any(|one| one == path);
        let (mut hands, _) = self.fetched.wait_timeout_while(self.hands.lock().unwrap(), git::LONGEST_FETCH, is_fetching).unwrap();
        if hands.busy.iter().chain(&hands.fetching).any(|one| one == path) {
            return Err(Why::Busy.into());
        }
        hands.busy.push(path.into());
        Ok(Turn { keeper: self, path: path.into() })
    }

    fn origin(&self, path: &Path) -> Option<String> {
        let changed = fs::metadata(path.join(".git").join("config")).and_then(|about| about.modified()).ok();
        if let Some((at, origin)) = self.origins.lock().unwrap().get(path)
            && changed.is_some()
            && *at == changed
        {
            return origin.clone();
        }
        let origin = git::github_of(path);
        self.origins.lock().unwrap().insert(path.into(), (changed, origin.clone()));
        origin
    }

    /// How a repo stands now; `None` when `git` cannot read it.
    fn read_one(&self, path: &Path) -> Option<Local> {
        let status = git::status(path).ok()?;
        let unsent = if status.upstream.is_none() { git::unsent(path) } else { 0 };
        let mut local = Local { path: path.into(), name: name_of(path), github: self.origin(path), ..Local::default() };
        local.take(&status, unsent);
        Some(local)
    }

    /// Looks through the folders and asks every repo how it stands. One reading at a time.
    fn read(&self, app: &AppHandle) {
        self.again.store(true, Ordering::SeqCst);
        while self.again.load(Ordering::SeqCst) && !self.reading.swap(true, Ordering::SeqCst) {
            self.again.store(false, Ordering::SeqCst);
            self.read_now(app);
            self.reading.store(false, Ordering::SeqCst);
        }
    }

    fn read_now(&self, app: &AppHandle) {
        let begun = trace::now_us();
        if !git::is_there() {
            self.change(app, |all| (all.git, all.ready, all.repos) = (false, true, Vec::new()));
            return;
        }
        let folders = self.all.lock().unwrap().kept.folders.clone();
        let mut paths = folders.iter().flat_map(|folder| repos_in(folder)).collect::<Vec<_>>();
        // One folder may lie in another.
        let mut seen = std::collections::HashSet::new();
        paths.retain(|path| seen.insert(path.clone()));
        let next = AtomicU32::new(0);
        let found = Mutex::new(Vec::new());
        thread::scope(|scope| {
            for _ in 0..AT_ONCE.min(paths.len()) {
                scope.spawn(|| {
                    while let Some(path) = paths.get(next.fetch_add(1, Ordering::Relaxed) as usize) {
                        if let Some(local) = self.read_one(path) {
                            found.lock().unwrap().push(local);
                        }
                    }
                });
            }
        });
        let mut found = found.into_inner().unwrap();
        found.sort_by_key(|local| paths.iter().position(|path| *path == local.path));
        trace::mark("repos", format_args!("{} in {} ms", found.len(), (trace::now_us() - begun) / 1000));
        self.change(app, |all| {
            // A folder may have been taken off the list meanwhile.
            found.retain(|local| all.kept.folders.iter().any(|folder| local.path.starts_with(folder)));
            (all.git, all.ready, all.repos) = (true, true, found);
        });
    }

    /// Asks one repo again, after something was done in it.
    fn refresh(&self, app: &AppHandle, path: &Path) {
        if let Some(local) = self.read_one(path) {
            self.change(app, |all| {
                if let Some(old) = all.repos.iter_mut().find(|old| old.path == path) {
                    *old = local;
                }
            });
        }
    }

    /// Asks GitHub what is new in these repos, those that are due.
    fn fetch(&self, app: &AppHandle, paths: &[PathBuf]) {
        let due = {
            let all = self.all.lock().unwrap();
            // A branch that is only on the computer has nothing to be behind of.
            let is_sent = |path: &&PathBuf| all.repos.iter().any(|repo| repo.path == **path && repo.sent);
            let sent = paths.iter().filter(is_sent).cloned().collect::<Vec<_>>();
            drop(all);
            let mut hands = self.hands.lock().unwrap();
            sent.into_iter().filter(|path| hands.begin_fetch(path, Instant::now())).collect::<Vec<_>>()
        };
        let next = AtomicU32::new(0);
        thread::scope(|scope| {
            for _ in 0..AT_ONCE.min(due.len()) {
                scope.spawn(|| {
                    while let Some(path) = due.get(next.fetch_add(1, Ordering::Relaxed) as usize) {
                        let done = git::may_be_asked(path) && git::fetch(path).is_ok();
                        self.hands.lock().unwrap().fetching.retain(|one| one != path);
                        self.fetched.notify_all();
                        if done {
                            self.refresh(app, path);
                        }
                    }
                });
            }
        });
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        match action {
            Action::Fetch { paths } => {
                let app = app.clone();
                thread::spawn(move || app.state::<Keeper>().fetch(&app, &paths));
            }
            Action::Look => {
                // What the user does next does not wait for it.
                let app = app.clone();
                thread::spawn(move || app.state::<Keeper>().read(&app));
            }
            Action::AddFolder => {
                // It stays open for as long as the user likes, and nothing else waits for it.
                let app = app.clone();
                thread::spawn(move || {
                    let keeper = app.state::<Keeper>();
                    let Some(folder) = win32::pick_one(true, std::env::var_os("USERPROFILE").map(PathBuf::from)) else { return };
                    keeper.change(&app, |all| {
                        if !all.kept.folders.contains(&folder) {
                            all.kept.folders.push(folder);
                            all.ready = false;
                        }
                    });
                    keeper.read(&app);
                });
            }
            Action::RemoveFolder { path } => {
                self.change(app, |all| {
                    all.kept.folders.retain(|folder| *folder != path);
                    let folders = all.kept.folders.clone();
                    all.repos.retain(|repo| folders.iter().any(|folder| repo.path.starts_with(folder)));
                });
            }
            Action::Others { on } => self.change(app, |all| all.kept.others = on),
            Action::Clone { repo, into } => self.clone(app, repo, into),
            Action::StopClone { repo } => {
                let mut all = self.all.lock().unwrap();
                if let Some((clone, job)) = all.clones.iter_mut().find(|(clone, _)| clone.repo == repo) {
                    clone.failed = Some(Why::Stopped.into());
                    if let Some(job) = job {
                        job.end();
                    }
                }
            }
            Action::Open { path, with } => {
                if self.all.lock().unwrap().is_known(&path) {
                    open(&path, with);
                }
            }
            Action::Stop { id } => {
                if let Some(command) = self.all.lock().unwrap().command(id) {
                    command.stopped = true;
                    command.job.end();
                }
            }
            Action::Browse { id } => {
                let port = self.all.lock().unwrap().command(id).and_then(|command| command.shown.port);
                if let Some(port) = port {
                    win32::open_address(&format!("http://localhost:{port}"));
                }
            }
            Action::GetGit => win32::open_address(GIT_PAGE),
        }
    }

    fn clone(&self, app: &AppHandle, repo: String, into: PathBuf) {
        if !github_api::is_repo(&repo) {
            return;
        }
        let begins = self.change(app, |all| {
            let is_going = all.cloning(&repo).is_some_and(|clone| clone.failed.is_none());
            if is_going || !all.kept.folders.contains(&into) {
                return false;
            }
            all.clones.retain(|(clone, _)| clone.repo != repo);
            all.clones.push((Cloning { repo: repo.clone(), percent: 0, failed: None, into: into.clone() }, None));
            true
        });
        if !begins {
            return;
        }
        let app = app.clone();
        thread::spawn(move || {
            let keeper = app.state::<Keeper>();
            let done = git::clone(&repo, &into).and_then(|clone| {
                // It may have been stopped before it began.
                let stopped = keeper.change(&app, |all| {
                    let one = all.clones.iter_mut().find(|(one, _)| one.repo == repo)?;
                    one.1 = Some(clone.job());
                    one.0.failed.clone()
                });
                if stopped.is_some() {
                    clone.job().end();
                }
                clone.follow(|percent| keeper.change(&app, |all| all.cloning(&repo).into_iter().for_each(|clone| clone.percent = percent)))
            });
            let is_done = keeper.change(&app, |all| {
                let stopped = all.cloning(&repo).is_some_and(|clone| clone.failed.as_ref().is_some_and(|failed| failed.why == Why::Stopped));
                match done {
                    Err(failed) if !stopped => {
                        if let Some(clone) = all.cloning(&repo) {
                            clone.failed = Some(failed);
                        }
                        false
                    }
                    Err(_) => {
                        all.clones.retain(|(clone, _)| clone.repo != repo);
                        false
                    }
                    Ok(_) => true,
                }
            });
            if is_done {
                // The card goes from being cloned to being there, without a moment of neither.
                keeper.read(&app);
                keeper.change(&app, |all| all.clones.retain(|(clone, _)| clone.repo != repo));
            }
        });
    }

    /// Does something in a repo. The answer says why it did not work.
    pub fn ask(&self, app: &AppHandle, path: &Path, ask: Ask) -> Got<()> {
        if !self.all.lock().unwrap().is_known(path) {
            return Err(Why::Gone.into());
        }
        if let Ask::Start { folder, name } = &ask {
            return self.start(app, path, folder, name);
        }
        let done = {
            let _turn = self.turn(path)?;
            match ask {
                Ask::Pull => git::pull(path),
                Ask::Push => git::push(path),
                Ask::Commit { message, files } => git::commit(path, &message, &files),
                Ask::Switch { to } => git::switch(path, &to),
                Ask::Branch { name } => git::new_branch(path, &name),
                Ask::Start { .. } => Ok(()),
            }
        };
        if done.as_ref().is_err_and(|failed| matches!(failed.why, Why::Diverged)) {
            // So that the screen can say how many there are.
            let _ = git::fetch(path);
        }
        self.refresh(app, path);
        done
    }

    fn start(&self, app: &AppHandle, path: &Path, folder: &str, name: &str) -> Got<()> {
        // Only what stands in the file now is run.
        let script = scripts::read(path).into_iter().find(|script| script.folder == folder && script.name == name).ok_or(Why::Gone)?;
        let is_it = |shown: &Running| shown.path == path && shown.folder == folder && shown.name == name;
        let mut all = self.all.lock().unwrap();
        if all.commands.iter().any(|command| is_it(&command.shown) && command.shown.ended.is_none()) {
            return Ok(());
        }
        let started = scripts::start(path, &script)?;
        // Run again, it is still the same one for the screen and for what was told about it.
        let old = all.commands.iter().find(|command| is_it(&command.shown)).map(|command| command.shown.id);
        let id = old.unwrap_or_else(|| self.next.fetch_add(1, Ordering::Relaxed));
        let shown = Running {
            id,
            path: path.into(),
            project: name_of(path),
            folder: folder.into(),
            name: name.into(),
            with: script.with,
            started: now(),
            port: None,
            ended: None,
        };
        all.commands.retain(|command| !is_it(&command.shown));
        all.commands.push(Command { shown, output: started.output.clone(), job: started.job.clone(), stopped: false });
        let _ = app.emit("island://repos", &all.shown());
        drop(all);
        let app = app.clone();
        thread::spawn(move || {
            let keeper = app.state::<Keeper>();
            let output = started.output.clone();
            let code = started.follow(|| {
                let port = output.lock().unwrap().port();
                keeper.change(&app, |all| all.command(id).into_iter().for_each(|command| command.shown.port = port));
            });
            if let Some(event) = keeper.change(&app, |all| all.ended(id, code, now())) {
                let _ = app.emit("island://event", event);
            }
        });
        Ok(())
    }

    /// The last lines a command has written; `None` when it is not known any more.
    pub fn output(&self, id: u32) -> Option<Vec<String>> {
        let output = self.all.lock().unwrap().command(id)?.output.clone();
        let lines = output.lock().unwrap().lines();
        Some(lines)
    }

    /// The changed files, branches and commands of a repo. How it stands is brought up to date on the way.
    pub fn detail(&self, app: &AppHandle, path: &Path) -> Got<Detail> {
        if !self.all.lock().unwrap().is_known(path) {
            return Err(Why::Gone.into());
        }
        let status = git::changes(path)?;
        let unsent = if status.upstream.is_none() { git::unsent(path) } else { 0 };
        self.change(app, |all| all.repos.iter_mut().find(|local| local.path == path).into_iter().for_each(|local| local.take(&status, unsent)));
        Ok(Detail { changes: status.changes, branches: git::branches(path)?, scripts: scripts::read(path) })
    }
}

fn open(path: &Path, with: With) {
    let done = match with {
        With::Code => claude_start::open_code(path),
        With::Terminal => claude_start::open_terminal(path),
        With::Folder => {
            win32::open_file(path);
            Ok(())
        }
    };
    if let Err(error) = done {
        eprintln!("the repo could not be opened: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repos_are_found_in_folders() {
        let place = std::env::temp_dir().join(format!("dinamic-island-repos-{}", std::process::id()));
        let _ = fs::remove_dir_all(&place);
        for folder in ["b/.git", "a/.git", "a/inner/.git", "is/api/.git", "node_modules/x/.git", ".gizli/y/.git", "1/2/3/.git", "1/2/3/4/.git", "x/2/3/4/.git"] {
            fs::create_dir_all(place.join(folder)).unwrap();
        }
        let found = repos_in(&place).into_iter().map(|path| path.strip_prefix(&place).unwrap().to_string_lossy().replace('\\', "/")).collect::<Vec<_>>();
        assert_eq!(found, ["1/2/3", "a", "b", "is/api"]);
        assert_eq!(repos_in(&place.join("a")), [place.join("a")]);
        assert!(repos_in(&place.join("yok")).is_empty());
        let _ = fs::remove_dir_all(place);
    }

    fn command(id: u32, stopped: bool) -> Command {
        let shown = Running { id, path: r"C:\web".into(), project: "web".into(), folder: String::new(), name: "dev".into(), with: "npm", started: 1, port: Some(5173), ended: None };
        Command { shown, output: Arc::default(), job: Arc::new(Job::new(true).unwrap()), stopped }
    }

    #[test]
    fn only_an_error_is_told() {
        let mut all = All { commands: vec![command(1, false), command(2, false), command(3, true)], ..All::default() };
        assert_eq!(all.ended(1, Some(1), 9), Some(Event::GithubCommand { command: 1, name: "npm run dev".into(), project: "web".into(), code: Some(1) }));
        assert_eq!((all.ended(2, Some(0), 9), all.ended(3, Some(1), 9), all.ended(4, Some(1), 9)), (None, None, None));
        let left = all.shown().commands;
        assert_eq!(left.iter().map(|one| (one.id, one.port, one.ended.clone().unwrap().code)).collect::<Vec<_>>(), [(1, None, Some(1)), (2, None, Some(0))]);
    }

    #[test]
    fn github_is_asked_now_and_then() {
        let (path, begun) = (Path::new(r"C:\web"), Instant::now());
        let mut hands = Hands { busy: vec![path.into()], ..Hands::default() };
        assert!(!hands.begin_fetch(path, begun));
        hands.busy.clear();
        assert!(hands.begin_fetch(path, begun));
        // Still going on, however long it takes.
        assert!(!hands.begin_fetch(path, begun + FETCH_EVERY));
        hands.fetching.clear();
        assert!(!hands.begin_fetch(path, begun + FETCH_EVERY / 2));
        assert!(hands.begin_fetch(path, begun + FETCH_EVERY));
        assert!(hands.begin_fetch(Path::new(r"C:\api"), begun));
    }

    #[test]
    fn a_branch_without_another_side() {
        let mut local = Local::default();
        local.take(&git::Status { branch: Some("raf".into()), ..git::Status::default() }, 3);
        assert_eq!((local.sent, local.ahead, local.behind), (false, 3, 0));
    }
}
