//! What the sessions of Claude Code on this computer do and ask for, as their hooks tell it (`hook.rs`). Kept here and not by
//! the tab, because a session waits for its answer while the island is closed.
//!
//! The island answers for one time only, and never says more than allow or deny. The terminal asks at the same time, and
//! whoever answers first counts. See docs/tabs/claude-code.md.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager};

use crate::claude_history::{self, Archive, History, Past};
use crate::claude_sessions::{self, Item, News, Session, Sessions};
use crate::claude_setup::{Place, Setup};
use crate::claude_start::{self, With};
use crate::hook::Kind;
use crate::win32::{self, Caller};
use crate::{Island, in_front};
use crate::{files, hook, old_name, trace, tray};

/// Letters; a longer text is cut, and can then not be allowed here.
const LONGEST_TEXT: usize = 50_000;
/// How often a waiting request looks whether it has an answer, here or in the terminal.
const LOOK_EVERY: Duration = Duration::from_millis(100);
/// So many looks in a row the session must be past its question: between two questions it is for a moment, too.
const LOOKS_PAST: u8 = 3;
/// So many sessions are kept for how full their context is.
const MOST_CONTEXTS: usize = 8;
/// How often the sessions' own files are read: with sessions open, and without.
const SESSIONS_EVERY: Duration = Duration::from_secs(2);
const NO_SESSIONS_EVERY: Duration = Duration::from_secs(10);
/// How often the copies of the pinned sessions are renewed, besides when one is pinned and when the app starts.
const COPIES_EVERY: Duration = Duration::from_secs(60 * 60);
/// How long a deleted session can come back.
const UNDO: Duration = Duration::from_secs(5);
/// In percent.
const FULL: f64 = 100.0;
/// Claude reads it.
const DENIED: &str = "The user denied this in Knoll.";

/// What a hook is given; what the island does not read is left out.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
pub struct Told {
    pub hook_event_name: String,
    pub session_id: String,
    /// Of a subagent; the session itself has none.
    pub agent_id: Option<String>,
    pub agent_type: String,
    pub transcript_path: PathBuf,
    pub cwd: PathBuf,
    pub model: Value,
    pub tool_name: String,
    pub tool_input: Value,
    pub tool_response: Value,
    pub last_assistant_message: Option<String>,
    pub background_tasks: Option<Vec<Value>>,
}

/// The same as in src/claude/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct Ask {
    project: String,
    folder: String,
    tool: String,
    file: Option<String>,
    text: String,
    whole: bool,
}

/// The same as in src/claude/state.ts.
#[derive(Clone, Debug, Serialize)]
struct Request {
    id: u32,
    #[serde(flatten)]
    ask: Ask,
    /// In milliseconds since the Unix epoch.
    at: u64,
    session: String,
    #[serde(skip)]
    agent: Option<String>,
    #[serde(skip)]
    input: Value,
    /// `None` until the session was seen waiting; then how many looks it no longer was.
    #[serde(skip)]
    past: Option<u8>,
}

/// The tab's settings.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Choices {
    /// Permissions can be given from the island.
    permissions: bool,
    /// The island tells when a session is done.
    done: bool,
    /// But not while its window is in front, and so for everything a session tells.
    behind: bool,
    /// With a sound, and so for what a session asks.
    sound: bool,
    /// The island tells when a limit that was reached is over.
    renewed: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Self { permissions: true, done: true, behind: true, sound: false, renewed: true }
    }
}

/// What the status line is given; what the island does not read is left out.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
struct Status {
    session_id: String,
    cwd: PathBuf,
    workspace: Workspace,
    model: Model,
    context_window: ContextWindow,
    rate_limits: Option<Limits>,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
struct Workspace {
    project_dir: PathBuf,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
struct Model {
    display_name: String,
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default)]
struct ContextWindow {
    used_percentage: Option<f64>,
}

/// Claude Code tells them only to subscribers, after the first answer of a session.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Limits {
    five_hour: Option<Limit>,
    seven_day: Option<Limit>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Limit {
    used_percentage: f64,
    /// In seconds since the Unix epoch.
    resets_at: Option<f64>,
}

/// How full the context of a session is.
#[derive(Clone, Debug, PartialEq, Serialize)]
struct Context {
    session: String,
    project: String,
    percent: f64,
}

/// Sent to the web side as `island://claude`; the same as in src/claude/state.ts.
#[derive(Clone, Debug, Default, Serialize)]
pub struct Shown {
    requests: Vec<Request>,
    sessions: Vec<Session>,
    /// What runs behind them.
    items: Vec<Item>,
    contexts: Vec<Context>,
    limits: Limits,
    setup: Setup,
    /// All hooks are turned off in the settings of Claude Code.
    off: bool,
    /// The last change of its settings did not succeed.
    failed: bool,
    choices: Choices,
}

/// What the user does in the tab and on a capsule.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    Answer { id: u32, allow: bool },
    /// The settings of Claude Code are read again.
    Look,
    /// The island is added to them.
    SetUp,
    TakeOut,
    Choose { choices: Choices },
    /// The window of the session comes forward.
    Go { session: String },
    /// A session of the history goes on.
    Resume { id: String },
    /// The command for that is put on the clipboard.
    Copy { id: String },
    Pin { id: String, pinned: bool },
    /// After the time for an undo it goes to the Recycle Bin.
    Delete { id: String },
    Undo,
    /// A new session; the message may be empty.
    Start { folder: PathBuf, place: claude_sessions::Place, message: String },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Answer {
    Allow,
    Deny,
    /// It was answered in the terminal, or the session has gone on without one.
    Elsewhere,
}

/// Sent to the web side as `island://event`; the same as in src/events/catalogue.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
#[allow(clippy::enum_variant_names, reason = "the names are those of the web side")]
enum Event {
    ClaudePermission {
        request: u32,
        #[serde(flatten)]
        ask: Ask,
    },
    ClaudeAsks { session: String, project: String, about: About },
    ClaudeDone { session: String, project: String, files: usize },
    /// Something in the background broke.
    ClaudeStopped { item: String, project: String, name: String, code: Option<i32> },
    /// `resets`: in seconds since the Unix epoch.
    ClaudeFull { resets: Option<f64> },
    ClaudeRenewed,
}

/// What a session waits for that the island does not answer.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum About {
    Question,
    Plan,
    /// The user does not want to give permissions here.
    Permission,
}

impl About {
    fn of(tool: &str, choices: &Choices) -> Option<Self> {
        match tool {
            "AskUserQuestion" => Some(Self::Question),
            "ExitPlanMode" => Some(Self::Plan),
            _ => (!choices.permissions).then_some(Self::Permission),
        }
    }
}

// --- The rules ---------------------------------------------------------------------------

/// Letters that are not seen, or change how others are shown, are written out: nothing in a command stays hidden.
pub fn visible(text: &str) -> String {
    let is_hidden = |letter: char| match letter {
        '\n' | '\t' => false,
        '\u{ad}' | '\u{61c}' | '\u{115f}' | '\u{1160}' | '\u{180e}' | '\u{3164}' | '\u{feff}' | '\u{ffa0}' => true,
        '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{e0000}'..='\u{e0fff}' => true,
        _ => letter.is_control(),
    };
    text.replace("\r\n", "\n").chars().fold(String::with_capacity(text.len()), |mut all, letter| {
        if is_hidden(letter) { all.extend(letter.escape_unicode()) } else { all.push(letter) }
        all
    })
}

fn all_of(input: &Value) -> String {
    serde_json::to_string_pretty(input).unwrap_or_default()
}

/// The file a tool changes, and what it is asked to do. What is not known here is shown as it was given.
fn read_input(tool: &str, input: &Value) -> (Option<String>, String) {
    let text = |name: &str| input.get(name).and_then(Value::as_str);
    let only = |names: &[&str]| input.as_object().is_some_and(|all| all.keys().all(|name| names.contains(&name.as_str())));
    let read = match tool {
        // Anything else it is given may matter, such as running outside the sandbox.
        "Bash" | "PowerShell" if only(&["command", "description", "timeout"]) => text("command").map(|command| (None, command.into())),
        "Write" if only(&["file_path", "content"]) => text("file_path").zip(text("content")).map(|(file, content)| (Some(file), content.into())),
        "Edit" if only(&["file_path", "old_string", "new_string", "replace_all"]) => {
            let edit = text("file_path").zip(text("old_string")).zip(text("new_string"));
            edit.map(|((file, old), new)| {
                let marked = |mark: &str, text: &str| text.lines().map(|line| format!("{mark} {line}\n")).collect::<String>();
                let all = if input.get("replace_all") == Some(&Value::Bool(true)) { "replace_all: true\n" } else { "" };
                (Some(file), format!("{all}{}{}", marked("-", old), marked("+", new)).trim_end().to_string())
            })
        }
        _ => None,
    };
    let (file, text) = read.unwrap_or_else(|| (None, all_of(input)));
    (file.map(visible), visible(&text))
}

pub fn project_of(folder: &Path) -> String {
    visible(&folder.file_name().unwrap_or(folder.as_os_str()).to_string_lossy())
}

impl Ask {
    fn of(told: &Told) -> Self {
        let (file, text) = read_input(&told.tool_name, &told.tool_input);
        let cut = text.char_indices().nth(LONGEST_TEXT).map(|(at, _)| at);
        Self {
            project: project_of(&told.cwd),
            folder: visible(&told.cwd.to_string_lossy()),
            tool: visible(&told.tool_name),
            file,
            whole: cut.is_none(),
            text: cut.map_or(text.clone(), |at| text[..at].into()),
        }
    }
}

#[derive(Debug, Default)]
struct All {
    /// The oldest first.
    requests: Vec<Request>,
    /// Those answered whose hooks have not taken the answer yet.
    answers: HashMap<u32, Answer>,
    last_id: u32,
    sessions: Sessions,
    /// The one that was told of last first.
    contexts: Vec<Context>,
    limits: Limits,
    /// A limit is reached, and when that is over.
    full: Option<Option<f64>>,
    setup: Setup,
    off: bool,
    failed: bool,
    choices: Choices,
}

impl All {
    fn shown(&self) -> Shown {
        Shown {
            requests: self.requests.clone(),
            sessions: self.sessions.shown(),
            items: self.sessions.items(),
            contexts: self.contexts.clone(),
            limits: self.limits.clone(),
            setup: self.setup,
            off: self.off,
            failed: self.failed,
            choices: self.choices.clone(),
        }
    }

    /// The status line of a session. `false` when nothing changed.
    fn hear(&mut self, status: Status) -> bool {
        let before = (self.contexts.clone(), self.limits.clone());
        let named = self.sessions.name_model(&status.session_id, &status.model.display_name);
        if let Some(percent) = status.context_window.used_percentage {
            let folder = if status.workspace.project_dir.as_os_str().is_empty() { &status.cwd } else { &status.workspace.project_dir };
            let context = Context { session: status.session_id, project: project_of(folder), percent };
            // Each keeps its place, so that they do not jump about.
            match self.contexts.iter_mut().find(|one| one.session == context.session) {
                Some(one) => *one = context,
                None => self.contexts.insert(0, context),
            }
            self.contexts.truncate(MOST_CONTEXTS);
        }
        if let Some(limits) = status.rate_limits {
            // Each may be left out by itself.
            self.limits.five_hour = limits.five_hour.or(self.limits.five_hour.take());
            self.limits.seven_day = limits.seven_day.or(self.limits.seven_day.take());
        }
        named || before != (self.contexts.clone(), self.limits.clone())
    }

    /// Tells once that a limit is reached, and once that it is over. `now`: in seconds since the Unix epoch.
    fn watch_limits(&mut self, now: f64) -> Option<Event> {
        if let Some(resets) = self.full {
            if resets.is_none_or(|at| at > now) {
                return None;
            }
            self.full = None;
            return self.choices.renewed.then_some(Event::ClaudeRenewed);
        }
        let limits = [&self.limits.five_hour, &self.limits.seven_day].into_iter().flatten();
        let reached = limits.filter(|limit| limit.used_percentage >= FULL && limit.resets_at.is_none_or(|at| at > now));
        // With both reached, it goes on only after the later one.
        let resets = reached.map(|limit| limit.resets_at).max_by(|a, b| a.unwrap_or(0.0).total_cmp(&b.unwrap_or(0.0)))?;
        self.full = Some(resets);
        Some(Event::ClaudeFull { resets })
    }

    fn ask(&mut self, told: &Told, at: u64) -> &Request {
        self.last_id += 1;
        self.requests.push(Request {
            id: self.last_id,
            ask: Ask::of(told),
            at,
            session: told.session_id.clone(),
            agent: told.agent_id.clone(),
            input: told.tool_input.clone(),
            past: None,
        });
        &self.requests[self.requests.len() - 1]
    }

    /// `false` when there was nothing to answer.
    fn answer(&mut self, answer: Answer, is: impl Fn(&Request) -> bool) -> bool {
        let answered: Vec<_> = self.requests.extract_if(.., |request| is(request)).collect();
        self.answers.extend(answered.iter().map(|request| (request.id, answer)));
        !answered.is_empty()
    }

    /// The user's. One that was not shown whole is not allowed.
    fn decide(&mut self, id: u32, allow: bool) -> bool {
        let answer = if allow { Answer::Allow } else { Answer::Deny };
        self.answer(answer, |request| request.id == id && (!allow || request.ask.whole))
    }

    /// A session goes on: what it no longer waits for has been answered there. `false` when nothing changed.
    fn go_on(&mut self, told: &Told) -> bool {
        let same_agent = |request: &Request| request.agent == told.agent_id;
        let is_over = |request: &Request| match told.hook_event_name.as_str() {
            // Another tool of the same session may run while this one waits.
            "PostToolUse" | "PostToolUseFailure" => same_agent(request) && request.ask.tool == told.tool_name && request.input == told.tool_input,
            "Stop" | "StopFailure" | "SubagentStop" | "UserPromptSubmit" => same_agent(request),
            "Interrupt" | "SessionEnd" => true,
            _ => false,
        };
        let ends = told.hook_event_name == "SessionEnd" && self.contexts.extract_if(.., |context| context.session == told.session_id).count() > 0;
        self.answer(Answer::Elsewhere, |request| request.session == told.session_id && is_over(request)) || ends
    }

    /// What the session's own file says: whether it waits for the user. `false` when nothing changed.
    fn look(&mut self, id: u32, waits: Option<bool>) -> bool {
        let Some(request) = self.requests.iter_mut().find(|request| request.id == id) else { return false };
        request.past = match (waits, request.past) {
            (Some(true), _) => Some(0),
            (Some(false), Some(looks)) => Some(looks + 1),
            (_, past) => past,
        };
        request.past == Some(LOOKS_PAST) && self.answer(Answer::Elsewhere, |request| request.id == id)
    }
}

/// What the hook tells Claude Code; nothing leaves the question to the terminal.
fn reply(answer: Answer) -> String {
    let decision = match answer {
        Answer::Allow => json!({ "behavior": "allow" }),
        Answer::Deny => json!({ "behavior": "deny", "message": DENIED }),
        Answer::Elsewhere => return String::new(),
    };
    json!({ "hookSpecificOutput": { "hookEventName": "PermissionRequest", "decision": decision } }).to_string()
}

// --- The sessions' own files -------------------------------------------------------------

/// `~/.claude/sessions/<process>.json`. Not a documented place: without the file or the state in it, only the hooks tell.
#[derive(Deserialize)]
struct SessionFile {
    #[serde(rename = "sessionId")]
    session: String,
    status: Option<String>,
}

fn read_session(file: &Path) -> Option<SessionFile> {
    serde_json::from_slice(&fs::read(file).ok()?).ok()
}

/// The folder of Claude Code is above the record of the session: `<folder>/projects/<project>/<session>.jsonl`.
fn file_of(told: &Told) -> Option<PathBuf> {
    let folder = told.transcript_path.ancestors().nth(3)?.join("sessions");
    let files = fs::read_dir(folder).ok()?.flatten().map(|file| file.path());
    files.filter(|file| file.extension().is_some_and(|ending| ending == "json")).find(|file| read_session(file).is_some_and(|it| it.session == told.session_id))
}

fn waits(file: &Path, session: &str) -> Option<bool> {
    let read = read_session(file).filter(|it| it.session == session)?;
    read.status.map(|status| status == "waiting")
}

// --- The running app ---------------------------------------------------------------------

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

const FILE: &str = "claude.json";

/// The sessions, as the running app knows them.
pub struct Keeper {
    all: Mutex<All>,
    /// Locked before `all`, never after it.
    archive: Mutex<Archive>,
    /// Held while the pinned sessions are copied.
    copying: Mutex<()>,
    folder: PathBuf,
    place: Place,
}

impl Keeper {
    pub fn new(folder: PathBuf) -> Self {
        let place = Place::find();
        if tray::is_installed() && let Err(error) = place.renew_from(old_name::PROGRAM) {
            eprintln!("Claude Code still tells the old app: {error}");
        }
        let (setup, off) = place.look();
        let choices = fs::read(folder.join(FILE)).ok().and_then(|text| serde_json::from_slice(&text).ok()).unwrap_or_default();
        let projects = place.folder().map(|folder| folder.join("projects")).unwrap_or_default();
        let archive = Mutex::new(Archive::new(folder.clone(), projects));
        Self { all: Mutex::new(All { setup, off, choices, ..All::default() }), archive, copying: Mutex::default(), folder, place }
    }

    fn all(&self) -> MutexGuard<'_, All> {
        self.all.lock().unwrap()
    }

    pub fn shown(&self) -> Shown {
        self.all().shown()
    }

    /// How many permissions wait for the user.
    pub fn waiting(&self) -> usize {
        self.all().requests.len()
    }

    /// Tells the web side when `change` says that something is different.
    fn change(&self, app: &AppHandle, change: impl FnOnce(&mut All) -> bool) {
        let mut all = self.all();
        if change(&mut all) {
            let _ = app.emit("island://claude", all.shown());
        }
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        let done = match action {
            Action::Answer { id, allow } => return self.change(app, |all| all.decide(id, allow)),
            Action::Choose { choices } => {
                if let Err(error) = serde_json::to_vec(&choices).map_err(Into::into).and_then(|text| files::replace(&self.folder, FILE, &text)) {
                    eprintln!("the choices of the Claude Code tab could not be written: {error}");
                }
                return self.change(app, |all| {
                    all.choices = choices;
                    true
                });
            }
            Action::Go { session } => {
                if let Some(window) = self.window_of(&session) {
                    win32::bring_forward(window);
                }
                return;
            }
            Action::Resume { id } => {
                let Some(past) = self.past_of(&id) else { return };
                return start(Path::new(&past.folder), past.place, &With::Session(past.id));
            }
            Action::Copy { id } => {
                if let Some(past) = self.past_of(&id) {
                    let _ = win32::copy(&claude_start::to_paste(&past.folder, &past.id));
                }
                return;
            }
            Action::Pin { id, pinned } => {
                self.change_history(app, |archive| log(archive.pin(&id, pinned)));
                if pinned {
                    // A long session takes a moment, and what the user does next must not wait for it.
                    let app = app.clone();
                    thread::spawn(move || app.state::<Self>().keep_copies());
                }
                return;
            }
            Action::Delete { id } => return self.delete(app, &id),
            Action::Undo => return self.change_history(app, Archive::undo),
            Action::Start { folder, place, message } => {
                let message = message.trim();
                let with = if message.is_empty() { With::Nothing } else { With::Message(message.into()) };
                return start(&folder, place, &with);
            }
            Action::Look => Ok(()),
            Action::SetUp => self.place.add(),
            Action::TakeOut => self.place.remove(),
        };
        if let Err(error) = &done {
            eprintln!("the settings of Claude Code could not be changed: {error}");
        }
        let (setup, off) = self.place.look();
        self.change(app, |all| {
            let now = (setup, off, done.is_err());
            let before = (all.setup, all.off, all.failed);
            (all.setup, all.off, all.failed) = now;
            now != before
        });
    }

    fn archive(&self) -> MutexGuard<'_, Archive> {
        self.archive.lock().unwrap()
    }

    /// One that is about to go on: its record is there when this returns.
    fn past_of(&self, id: &str) -> Option<Past> {
        let archive = self.archive();
        log(archive.put_back(id));
        archive.find(id).cloned()
    }

    /// The recent sessions that are not open. Reads files.
    pub fn read_history(&self) -> History {
        let mut archive = self.archive();
        archive.read(&self.all().sessions.ids());
        archive.shown()
    }

    fn change_history(&self, app: &AppHandle, change: impl FnOnce(&mut Archive)) {
        let mut archive = self.archive();
        change(&mut archive);
        archive.read(&self.all().sessions.ids());
        let _ = app.emit("island://claude-history", archive.shown());
    }

    fn delete(&self, app: &AppHandle, id: &str) {
        let (mut before, mut deletion) = (None, None);
        self.change_history(app, |archive| {
            before = archive.leave(None);
            deletion = archive.delete(id);
        });
        if deletion.is_some() {
            let app = app.clone();
            thread::spawn(move || {
                thread::sleep(UNDO);
                let keeper = app.state::<Self>();
                let mut leaving = None;
                keeper.change_history(&app, |archive| leaving = archive.leave(deletion));
                if let Some(past) = leaving {
                    keeper.recycle(&app, &past);
                }
            });
        }
        if let Some(past) = before {
            self.recycle(app, &past);
        }
    }

    fn recycle(&self, app: &AppHandle, past: &Past) {
        // It may have been opened in a terminal meanwhile.
        let is_open = self.all().sessions.find(&past.id).is_some();
        log(self.archive().put_back(&past.id));
        let gone = !is_open && win32::recycle(&past.files()).map_err(|error| eprintln!("a session could not be deleted: {error}")).is_ok();
        self.change_history(app, |archive| log(archive.has_left(&past.id, gone)));
    }

    /// Copies what is new in the pinned sessions, which can take a while.
    fn keep_copies(&self) {
        let _copying = self.copying.lock().unwrap();
        let copies = self.archive().copies();
        for (id, record, copy) in copies {
            log(claude_history::keep_copy(&record, &copy));
            // Held until the copy is gone, so that it is not pinned again meanwhile.
            let archive = self.archive();
            if !archive.is_pinned(&id) {
                let _ = fs::remove_file(copy);
            }
        }
    }

    /// The end of what a background command wrote. Reads a file.
    pub fn read_output(&self, item: &str) -> Option<String> {
        let file = self.all().sessions.output_of(item)?;
        claude_sessions::read_output(&file)
    }

    /// The terminal or the editor a session is in. Slow: it starts a program.
    fn window_of(&self, session: &str) -> Option<isize> {
        let session = self.all().sessions.find(session).cloned()?;
        let terminal = session.process.filter(|_| session.place == claude_sessions::Place::Terminal).and_then(hook::window_of);
        // The terminal inside an editor has no window of its own.
        terminal.or_else(|| claude_start::editor_with(&session.project))
    }

    /// With the sound on, and only for an event that the user has not turned off.
    fn ring(&self, app: &AppHandle, kind: &str) {
        if self.all().choices.sound && app.state::<Island>().settings.lock().unwrap().shows(kind) {
            win32::play(include_bytes!("../sounds/claude.wav"));
        }
    }

    /// The window in which the user sees by themselves what the session tells; `None` when they want to be told anyway. Slow,
    /// as `window_of`.
    fn own_window(&self, session: &str) -> Option<isize> {
        let Choices { behind, .. } = self.all().choices;
        if behind { self.window_of(session) } else { None }
    }

    /// Reads the sessions' own files, and looks what has become of the background commands and of a limit.
    fn read_sessions(&self, app: &AppHandle) {
        let runs = |process: u32, started: &str| win32::started(process).is_some_and(|at| started.parse().map_or(true, |own: u64| own == at));
        let open = self.place.folder().and_then(|folder| claude_sessions::read_open(&folder.join("sessions"), runs));
        let (mut broke, mut limit) = (Vec::new(), None);
        self.change(app, |all| {
            let known = all.sessions.ids();
            let read = open.is_some_and(|open| all.sessions.read(open, now()));
            let left = all.sessions.ids();
            all.contexts.retain(|context| left.contains(&context.session) || !known.contains(&context.session));
            let (behind, news) = if all.sessions.has_command() { all.sessions.look_behind(now()) } else { (false, Vec::new()) };
            broke = news;
            limit = all.watch_limits(now() as f64 / 1000.0);
            read || behind
        });
        for news in broke {
            self.tell(app, &news);
        }
        if let Some(event) = limit {
            let _ = app.emit("island://event", event);
        }
    }

    fn tell(&self, app: &AppHandle, news: &News) {
        let told = {
            let all = self.all();
            match news {
                News::Done(id) => {
                    // A subagent that still works sends it on by itself.
                    let session = all.sessions.find(id).filter(|_| all.choices.done && !all.sessions.goes_on(id));
                    session.map(|one| (id.clone(), Event::ClaudeDone { session: id.clone(), project: one.project.clone(), files: one.files.len() }))
                }
                News::Broke(id) => all.sessions.item(id).map(|item| {
                    let event = Event::ClaudeStopped { item: id.clone(), project: item.project.clone(), name: item.name.clone(), code: item.code };
                    (item.session.clone(), event)
                }),
            }
        };
        let Some((session, event)) = told else { return };
        let window = self.own_window(&session);
        let is_told = in_front::keeper(app).tell(app, &event, move |front| window == Some(front.window));
        if is_told && matches!(event, Event::ClaudeDone { .. }) {
            self.ring(app, "claude-done");
        }
    }

    /// One hook of a session. Ends when it has its answer.
    fn take(&self, app: &AppHandle, mut caller: Caller) {
        let Ok((kind, what)) = hook::hear(&mut caller) else { return };
        if kind == Kind::Status {
            drop(caller);
            if let Ok(status) = serde_json::from_slice(&what) {
                let mut limit = None;
                self.change(app, |all| {
                    let is_new = all.hear(status);
                    limit = all.watch_limits(now() as f64 / 1000.0);
                    is_new
                });
                if let Some(event) = limit {
                    let _ = app.emit("island://event", event);
                }
            }
            return;
        }
        let Ok(told) = serde_json::from_slice::<Told>(&what) else { return };
        trace::mark("claude", &told.hook_event_name);
        let (mut news, mut is_settled) = (None, true);
        self.change(app, |all| {
            let (is_new, of) = all.sessions.hear(&told, now());
            news = of;
            is_settled = all.sessions.is_settled(&told.session_id);
            all.go_on(&told) || is_new
        });
        if told.hook_event_name != "PermissionRequest" {
            // The session does not wait for what comes now.
            drop(caller);
            if !is_settled {
                self.read_sessions(app);
            }
            if let Some(news) = news {
                self.tell(app, &news);
            }
            return;
        }
        let about = About::of(&told.tool_name, &self.all().choices);
        if let Some(about) = about {
            // Nothing is answered here, and looking for the window takes a moment.
            drop(caller);
            let event = Event::ClaudeAsks { session: told.session_id.clone(), project: project_of(&told.cwd), about };
            let window = self.own_window(&told.session_id);
            if in_front::keeper(app).tell(app, &event, move |front| window == Some(front.window)) {
                self.ring(app, "claude-asks");
            }
            return;
        }
        let mut asked = None;
        self.change(app, |all| {
            let request = all.ask(&told, now());
            asked = Some((request.id, request.ask.clone()));
            true
        });
        let Some((id, ask)) = asked else { return };
        // The session goes on waiting, so it is told whenever the user is not at its window.
        let window = self.own_window(&told.session_id);
        let (event, number) = (Event::ClaudePermission { request: id, ask }, in_front::keeper(app).number());
        let (mut is_told, mut has_rung) = (false, false);
        let mut file = None;
        let answer = loop {
            if let Some(answer) = self.all().answers.remove(&id) {
                break answer;
            }
            if caller.has_left() {
                self.change(app, |all| all.answer(Answer::Elsewhere, |request| request.id == id));
                continue;
            }
            file = file.or_else(|| file_of(&told));
            let waits = file.as_deref().and_then(|file| waits(file, &told.session_id));
            self.change(app, |all| all.look(id, waits));
            let is_away = is_away(window, win32::focused_elsewhere(), is_told);
            if is_away && !is_told {
                // After the request itself: an event without one counts as answered.
                in_front::send(app, &event, number);
                if !std::mem::replace(&mut has_rung, true) {
                    self.ring(app, "claude-permission");
                }
            } else if is_told && !is_away {
                in_front::take_back(app, number);
            }
            is_told = is_away;
            thread::sleep(LOOK_EVERY);
        };
        caller.answer(reply(answer).as_bytes());
    }
}

/// Whether the user is not at the window of a session; `own` is `None` when they want to be told anyway. While typing goes to
/// the island or to no window, it stays as it `was`.
fn is_away(own: Option<isize>, focused: Option<isize>, was: bool) -> bool {
    own.is_none() || focused.map_or(was, |focused| own != Some(focused))
}

fn log(done: std::io::Result<()>) {
    if let Err(error) = done {
        eprintln!("the history of Claude Code: {error}");
    }
}

fn start(folder: &Path, place: claude_sessions::Place, with: &With) {
    if let Err(error) = claude_start::open(folder, place, with) {
        eprintln!("Claude Code could not be opened: {error}");
    }
}

/// Follows the sessions' own files until the app ends.
pub fn watch(app: &AppHandle) {
    let keeper = app.state::<Keeper>();
    let mut copied: Option<Instant> = None;
    loop {
        keeper.read_sessions(app);
        if copied.is_none_or(|at| at.elapsed() > COPIES_EVERY) {
            copied = Some(Instant::now());
            let app = app.clone();
            thread::spawn(move || app.state::<Keeper>().keep_copies());
        }
        thread::sleep(if keeper.all().sessions.ids().is_empty() { NO_SESSIONS_EVERY } else { SESSIONS_EVERY });
    }
}

/// Listens to the hooks until the app ends.
pub fn follow(app: &AppHandle) {
    let served = win32::serve_pipe(&hook::pipe(), |caller| {
        let app = app.clone();
        thread::spawn(move || app.state::<Keeper>().take(&app, caller));
    });
    if let Err(error) = served {
        eprintln!("Claude Code cannot reach the island: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn told(event: &str, session: &str, command: &str) -> Told {
        Told {
            hook_event_name: event.into(),
            session_id: session.into(),
            cwd: r"C:\Users\deniz\Github\ssh-control".into(),
            tool_name: "Bash".into(),
            tool_input: json!({ "command": command }),
            ..Told::default()
        }
    }

    fn with(asked: &[Told]) -> All {
        let mut all = All::default();
        for told in asked {
            all.ask(told, 0);
        }
        all
    }

    fn ids(all: &All) -> Vec<u32> {
        all.requests.iter().map(|request| request.id).collect()
    }

    #[test]
    fn a_permission_is_told_while_the_user_is_not_at_its_window() {
        assert!(!is_away(Some(1), Some(1), false));
        assert!(is_away(Some(1), Some(2), false));
        // The island itself was opened over the session's window, or over another.
        assert!(!is_away(Some(1), None, false));
        assert!(is_away(Some(1), None, true));
        assert!(is_away(None, Some(1), false));
    }

    #[test]
    fn what_is_read_of_a_hook() {
        let text = r#"{"session_id":"a","transcript_path":"C:\\c\\projects\\p\\a.jsonl","cwd":"C:\\Github\\ssh-control","hook_event_name":"PermissionRequest","tool_name":"Bash","tool_input":{"command":"ls"},"new":1}"#;
        let ask = Ask::of(&serde_json::from_str(text).unwrap());
        assert_eq!((ask.project.as_str(), ask.folder.as_str(), ask.text.as_str(), ask.whole), ("ssh-control", r"C:\Github\ssh-control", "ls", true));
    }

    #[test]
    fn a_command_is_shown_alone_only_when_nothing_else_is_asked() {
        let read = |input: Value| read_input("Bash", &input).1;
        assert_eq!(read(json!({ "command": "ls", "description": "List" })), "ls");
        assert!(read(json!({ "command": "ls", "dangerouslyDisableSandbox": true })).contains("dangerouslyDisableSandbox"));
        assert!(read(json!({ "command": 5 })).contains('5'));
    }

    #[test]
    fn a_change_of_a_file_is_shown_line_by_line() {
        let (file, text) = read_input("Edit", &json!({ "file_path": "a.rs", "old_string": "one\ntwo", "new_string": "three", "replace_all": false }));
        assert_eq!((file.as_deref(), text.as_str()), (Some("a.rs"), "- one\n- two\n+ three"));
        assert!(read_input("Edit", &json!({ "file_path": "a.rs", "old_string": "a", "new_string": "b", "replace_all": true })).1.starts_with("replace_all: true"));
        assert_eq!(read_input("Write", &json!({ "file_path": "a.rs", "content": "x" })), (Some("a.rs".into()), "x".into()));
        assert!(read_input("mcp__mail__send", &json!({ "to": "deniz@ornek.com" })).1.contains("deniz@ornek.com"));
    }

    #[test]
    fn nothing_in_a_command_stays_hidden() {
        assert_eq!(visible("a\u{202e}b\u{200b}\r\nc\rd\te\u{1b}ş"), "a\\u{202e}b\\u{200b}\nc\\u{d}d\te\\u{1b}ş");
    }

    #[test]
    fn a_text_that_was_cut_can_only_be_denied() {
        let mut all = with(&[told("PermissionRequest", "a", &"x".repeat(LONGEST_TEXT + 1))]);
        assert_eq!((all.requests[0].ask.whole, all.requests[0].ask.text.len()), (false, LONGEST_TEXT));
        assert!(!all.decide(1, true));
        assert!(all.decide(1, false));
        assert_eq!(all.answers[&1], Answer::Deny);
    }

    #[test]
    fn an_answer_is_for_one_request_and_one_time() {
        let mut all = with(&[told("PermissionRequest", "a", "ls"), told("PermissionRequest", "a", "ls")]);
        assert!(all.decide(1, true));
        assert!(!all.decide(1, false));
        assert_eq!((ids(&all), all.answers.len(), all.answers[&1]), (vec![2], 1, Answer::Allow));
    }

    #[test]
    fn what_the_hook_says() {
        let decision = |answer| serde_json::from_str::<Value>(&reply(answer)).unwrap()["hookSpecificOutput"]["decision"].clone();
        assert_eq!(decision(Answer::Allow), json!({ "behavior": "allow" }));
        assert_eq!(decision(Answer::Deny)["behavior"], "deny");
        assert_eq!(reply(Answer::Elsewhere), "");
    }

    #[test]
    fn a_request_goes_when_its_session_goes_on() {
        let subagent = Told { agent_id: Some("x".into()), ..told("PermissionRequest", "a", "sub") };
        let start = || with(&[told("PermissionRequest", "a", "ls"), subagent.clone(), told("PermissionRequest", "b", "ls")]);
        let after = |told: &Told| {
            let mut all = start();
            all.go_on(told);
            ids(&all)
        };
        assert_eq!(after(&told("PostToolUse", "a", "ls")), [2, 3]);
        assert_eq!(after(&told("PostToolUse", "a", "other")), [1, 2, 3]);
        assert_eq!(after(&told("PreToolUse", "a", "ls")), [1, 2, 3]);
        assert_eq!(after(&told("Stop", "a", "")), [2, 3]);
        assert_eq!(after(&Told { hook_event_name: "SubagentStop".into(), ..subagent.clone() }), [1, 3]);
        assert_eq!(after(&told("Interrupt", "a", "")), [3]);
        assert_eq!(after(&told("SessionEnd", "b", "")), [1, 2]);
    }

    #[test]
    fn a_request_goes_once_the_session_no_longer_waits() {
        let mut all = with(&[told("PermissionRequest", "a", "ls")]);
        // Not seen waiting yet, or not told at all.
        for waits in [Some(false), None, Some(false), Some(false), Some(false), Some(true), Some(false), Some(false), Some(true), Some(false), None, Some(false)] {
            assert!(!all.look(1, waits));
        }
        assert!(all.look(1, Some(false)));
        assert_eq!((ids(&all), all.answers[&1]), (vec![], Answer::Elsewhere));
    }

    #[test]
    fn the_status_line_tells_the_limits_and_the_contexts() {
        let read = |text: &str| serde_json::from_str::<Status>(text).unwrap();
        let mut all = All::default();
        let first = r#"{"session_id":"a","cwd":"C:\\x\\sub","workspace":{"project_dir":"C:\\x"},"context_window":{"used_percentage":18},
            "rate_limits":{"five_hour":{"used_percentage":23.5,"resets_at":1798156800},"seven_day":{"used_percentage":58,"resets_at":1798534800}}}"#;
        assert!(all.hear(read(first)) && !all.hear(read(first)));
        // Early in a session there is nothing to tell, and that changes nothing.
        assert!(!all.hear(read(r#"{"session_id":"b","cwd":"C:\\y","context_window":{"used_percentage":null}}"#)));
        assert!(all.hear(read(r#"{"session_id":"b","cwd":"C:\\y","context_window":{"used_percentage":5},"rate_limits":{"five_hour":{"used_percentage":24}}}"#)));
        assert_eq!(all.contexts.iter().map(|one| (one.project.as_str(), one.percent)).collect::<Vec<_>>(), [("y", 5.0), ("x", 18.0)]);
        let limits = &all.limits;
        assert_eq!((limits.five_hour.clone().unwrap().used_percentage, limits.seven_day.clone().unwrap().used_percentage), (24.0, 58.0));
        assert!(all.go_on(&told("SessionEnd", "b", "")) && !all.go_on(&told("SessionEnd", "b", "")));
        assert_eq!(all.contexts.len(), 1);
    }

    #[test]
    fn a_limit_that_is_reached_is_told_once_and_so_is_its_end() {
        let limit = |used_percentage: f64, at: f64| Some(Limit { used_percentage, resets_at: Some(at) });
        let mut all = All { limits: Limits { five_hour: limit(99.0, 50.0), seven_day: limit(100.0, 5.0) }, ..All::default() };
        assert_eq!(all.watch_limits(10.0), None);
        all.limits.five_hour = limit(100.0, 50.0);
        assert_eq!((all.watch_limits(10.0), all.watch_limits(11.0)), (Some(Event::ClaudeFull { resets: Some(50.0) }), None));
        // A session that knows less than another changes nothing.
        all.limits.five_hour = limit(98.0, 50.0);
        assert_eq!(all.watch_limits(12.0), None);
        assert_eq!((all.watch_limits(50.0), all.watch_limits(51.0)), (Some(Event::ClaudeRenewed), None));
        let (now, week) = (limit(100.0, 90.0), limit(100.0, 700.0));
        all = All { limits: Limits { five_hour: now, seven_day: week }, choices: Choices { renewed: false, ..Choices::default() }, ..All::default() };
        assert_eq!((all.watch_limits(60.0), all.watch_limits(700.0)), (Some(Event::ClaudeFull { resets: Some(700.0) }), None));
    }

    #[test]
    fn what_the_island_does_not_answer() {
        let on = Choices::default();
        assert_eq!((About::of("Bash", &on), About::of("ExitPlanMode", &on)), (None, Some(About::Plan)));
        assert_eq!(About::of("Bash", &Choices { permissions: false, ..Choices::default() }), Some(About::Permission));
    }

    #[test]
    fn the_state_of_a_session_is_found_by_its_name() {
        let folder = std::env::temp_dir().join(format!("knoll-{}-claude", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(folder.join("sessions")).unwrap();
        fs::write(folder.join("sessions/1.json"), r#"{"sessionId":"b","status":"busy"}"#).unwrap();
        fs::write(folder.join("sessions/2.json"), r#"{"sessionId":"a","status":"waiting"}"#).unwrap();
        fs::write(folder.join("sessions/2.key"), "secret").unwrap();
        fs::write(folder.join("sessions/3.json"), "{ half").unwrap();
        let of = |session: &str| {
            let told = Told { transcript_path: folder.join("projects/p/a.jsonl"), ..told("", session, "") };
            file_of(&told).and_then(|file| waits(&file, session))
        };
        assert_eq!((of("a"), of("b"), of("c")), (Some(true), Some(false), None));
        fs::remove_dir_all(&folder).unwrap();
    }
}
