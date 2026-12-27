//! Which sessions of Claude Code are open, what each is doing, and what runs behind them. Three things tell of it, and none of them alone:
//! the hooks, as things happen; the sessions' own files, which know of those opened before the island; and the records, where the end of a
//! background command is written. See docs/tabs/claude-code.md#the-open-sessions.

use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::claude::{Told, project_of, visible};

/// The last tools of a session that are kept.
const MOST_TOOLS: usize = 4;
const MOST_FILES: usize = 50;
/// So many things behind the sessions are kept, those that have ended too.
const MOST_ITEMS: usize = 20;
/// A session whose own file does not come within this time has none, though others do: nobody sits at it, or it has ended.
const FILE_COMES: u64 = 10_000;
/// Letters of a command or a file, and of the last message.
const LONGEST_LINE: usize = 200;
const LONGEST_MESSAGE: usize = 1_000;
/// Bytes read at the end of what a command wrote.
const OUTPUT_END: u64 = 16 * 1024;
/// Bytes read of a record at once. What is longer is not a notice.
const RECORD_STEP: u64 = 32 * 1024 * 1024;

/// In the order they are listed; the same as in src/claude/state.ts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum State {
    Waiting,
    Running,
    /// A turn has ended since the island knows the session.
    Done,
    Idle,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Place {
    #[default]
    Terminal,
    /// The extension of VS Code.
    Editor,
}

impl Place {
    /// `None` for one that nobody sits at, such as a script.
    pub fn of(entrypoint: &str) -> Option<Self> {
        match entrypoint {
            "cli" => Some(Self::Terminal),
            "claude-vscode" => Some(Self::Editor),
            _ => None,
        }
    }
}

/// A tool and what it was used on.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Used {
    tool: String,
    target: String,
}

/// The same as in src/claude/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Session {
    pub id: String,
    pub project: String,
    folder: String,
    pub place: Place,
    pub state: State,
    /// When it came into this state, in milliseconds since the Unix epoch.
    since: u64,
    model: Option<String>,
    /// Subagents that are running.
    agents: usize,
    /// The last one first.
    tools: Vec<Used>,
    /// What it said last, once a turn has ended.
    message: Option<String>,
    /// What it changed in this turn.
    pub files: Vec<String>,
    #[serde(skip)]
    pub process: Option<u32>,
    /// Its own file was seen: without it, the session has ended.
    #[serde(skip)]
    by_file: bool,
    /// When a hook last told of its state; an older state in its file is no news.
    #[serde(skip)]
    told: u64,
    /// When a hook last told of anything.
    #[serde(skip)]
    heard: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    Agent,
    Command,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum End {
    Running,
    Done,
    Failed,
    /// The user or Claude stopped it.
    Stopped,
}

/// A subagent or a command in the background; the same as in src/claude/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Item {
    pub id: String,
    pub project: String,
    kind: Kind,
    pub name: String,
    pub state: End,
    pub code: Option<i32>,
    /// Where a server it started can be reached on this computer.
    port: Option<u16>,
    /// The files a subagent has read.
    read: u32,
    since: u64,
    /// There is something to show of what it wrote.
    output: bool,
    #[serde(skip)]
    session: String,
    #[serde(skip)]
    file: Option<PathBuf>,
}

/// What a session's own file says, `~/.claude/sessions/<process>.json`. Not a documented place.
#[derive(Clone, Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Open {
    pid: u32,
    session_id: String,
    cwd: PathBuf,
    kind: Option<String>,
    entrypoint: String,
    status: String,
    status_updated_at: u64,
    /// When the process started, in Windows' own count.
    proc_start: String,
}

/// Something that is worth a capsule.
#[derive(Clone, Debug, PartialEq)]
pub enum News {
    /// A session has ended its turn; its name.
    Done(String),
    /// Something in the background broke; its name.
    Broke(String),
}

/// How a background command ended, as the record tells it.
#[derive(Debug, PartialEq)]
struct Notice {
    id: String,
    state: End,
    code: Option<i32>,
}

// --- Reading ------------------------------------------------------------------------------

fn short(text: &str, most: usize) -> String {
    match text.char_indices().nth(most) {
        Some((at, _)) => format!("{}…", visible(&text[..at])),
        None => visible(text),
    }
}

fn first_line(text: &str) -> &str {
    text.lines().map(str::trim).find(|line| !line.is_empty()).unwrap_or_default()
}

/// Seen from the folder of the session, when it is in there.
fn seen_from(folder: &Path, file: &str) -> String {
    let inside = Path::new(file).strip_prefix(folder).ok().and_then(Path::to_str);
    short(&inside.unwrap_or(file).replace('\\', "/"), LONGEST_LINE)
}

fn target_of(input: &Value, folder: &Path) -> String {
    let text = |name: &str| input.get(name).and_then(Value::as_str);
    if let Some(file) = text("file_path").or_else(|| text("notebook_path")) {
        return seen_from(folder, file);
    }
    let told = ["command", "pattern", "query", "url", "description", "skill", "path"].into_iter().find_map(text);
    short(first_line(told.unwrap_or_default()), LONGEST_LINE)
}

/// "claude-opus-5-6" as "Opus 5.6"; the status line, when there is one, knows it better.
fn model_name(id: &str) -> Option<String> {
    let rest = id.strip_prefix("claude-")?;
    let parts: Vec<_> = rest.split('-').take_while(|part| part.len() < 6 || part.parse::<u32>().is_err()).collect();
    let (name, version) = parts.split_first()?;
    let mut letters = name.chars();
    let name = format!("{}{}", letters.next()?.to_uppercase(), letters.as_str());
    Some(if version.is_empty() { name } else { format!("{name} {}", version.join(".")) })
}

/// Colours and other orders to a terminal are left out, and of a line that was written over only the last is kept.
pub fn plain(text: &str) -> String {
    let mut all = String::with_capacity(text.len());
    let mut letters = text.chars().peekable();
    while let Some(letter) = letters.next() {
        if letter != '\u{1b}' {
            all.push(letter);
            continue;
        }
        match letters.next() {
            Some('[') => while letters.next().is_some_and(|letter| !('@'..='~').contains(&letter)) {},
            Some(']') => {
                while let Some(letter) = letters.next() {
                    if letter == '\u{7}' || (letter == '\u{1b}' && letters.next_if_eq(&'\\').is_some()) {
                        break;
                    }
                }
            }
            _ => {}
        }
    }
    let lines = all.split('\n').map(|line| line.trim_end_matches('\r').rsplit('\r').next().unwrap_or_default());
    visible(&lines.collect::<Vec<_>>().join("\n"))
}

fn port_in(text: &str) -> Option<u16> {
    let places = ["localhost:", "127.0.0.1:", "0.0.0.0:", "[::1]:"];
    let after = places.iter().filter_map(|place| text.find(place).map(|at| (at, &text[at + place.len()..]))).min_by_key(|(at, _)| *at)?.1;
    let digits = after.find(|letter: char| !letter.is_ascii_digit()).map_or(after, |end| &after[..end]);
    digits.parse().ok().filter(|port| *port > 0)
}

fn between<'a>(text: &'a str, name: &str) -> Option<&'a str> {
    let (_, rest) = text.split_once(&format!("<{name}>"))?;
    Some(rest.split_once(&format!("</{name}>"))?.0.trim())
}

/// Claude is told of the end of a background command in words, and those are in the record.
fn notices_in(text: &str) -> Vec<Notice> {
    let one = |text: &str| {
        let state = match between(text, "status")? {
            "completed" => End::Done,
            "failed" => End::Failed,
            "killed" | "stopped" => End::Stopped,
            _ => return None,
        };
        let code = between(text, "summary").and_then(|summary| summary.rsplit_once("exit code ")).and_then(|(_, code)| {
            let end = code.find(|letter: char| !letter.is_ascii_digit() && letter != '-').unwrap_or(code.len());
            code[..end].parse().ok()
        });
        Some(Notice { id: between(text, "task-id")?.into(), state, code })
    };
    text.split("<task-notification>").skip(1).filter_map(one).collect()
}

/// One line of a record. Only what waits to be told to Claude counts, not what a tool may have read elsewhere.
fn notices_of(line: &str) -> Vec<Notice> {
    if !line.contains("<task-notification>") {
        return Vec::new();
    }
    let Ok(row) = serde_json::from_str::<Value>(line) else { return Vec::new() };
    if row["type"] != "queue-operation" { Vec::new() } else { row["content"].as_str().map(notices_in).unwrap_or_default() }
}

fn end_of(file: &Path, most: u64) -> Option<String> {
    let mut file = File::open(file).ok()?;
    let from = file.metadata().ok()?.len().saturating_sub(most);
    file.seek(SeekFrom::Start(from)).ok()?;
    let mut bytes = Vec::new();
    file.take(most).read_to_end(&mut bytes).ok()?;
    let text = String::from_utf8_lossy(&bytes).into_owned();
    // The first line is most likely only half there.
    Some(if from > 0 { text.split_once('\n').map_or(text.clone(), |(_, rest)| rest.into()) } else { text })
}

/// The whole lines added since `from`, and where to go on from.
fn added_since(file: &Path, from: u64) -> Option<(String, u64)> {
    let mut file = File::open(file).ok()?;
    file.seek(SeekFrom::Start(from)).ok()?;
    let mut bytes = Vec::new();
    file.take(RECORD_STEP).read_to_end(&mut bytes).ok()?;
    let end = match bytes.iter().rposition(|byte| *byte == b'\n') {
        Some(at) => at + 1,
        None if bytes.len() as u64 == RECORD_STEP => bytes.len(),
        None => 0,
    };
    Some((String::from_utf8_lossy(&bytes[..end]).into_owned(), from + end as u64))
}

/// The files of all open sessions; `None` when there is no such folder. `runs` tells whether a process is still the one that started then.
pub fn read_open(folder: &Path, runs: impl Fn(u32, &str) -> bool) -> Option<Vec<Open>> {
    let files = fs::read_dir(folder).ok()?.flatten().map(|file| file.path());
    let files = files.filter(|file| file.extension().is_some_and(|ending| ending == "json"));
    let open = files.filter_map(|file| serde_json::from_slice::<Open>(&fs::read(file).ok()?).ok());
    Some(open.filter(|one| !one.session_id.is_empty() && runs(one.pid, &one.proc_start)).collect())
}

// --- The rules ----------------------------------------------------------------------------

#[derive(Debug, Default)]
pub struct Sessions {
    all: Vec<Session>,
    /// The newest first.
    items: Vec<Item>,
    /// How far the records of sessions with a running command were read.
    records: HashMap<String, (PathBuf, u64)>,
    /// Those that nobody sits at.
    others: HashSet<String>,
}

impl Sessions {
    pub fn shown(&self) -> Vec<Session> {
        let running = |id: &str| self.items.iter().filter(|item| item.session == id && item.kind == Kind::Agent && item.state == End::Running).count();
        let mut all: Vec<_> = self.all.iter().map(|one| Session { agents: running(&one.id), ..one.clone() }).collect();
        all.sort_by_key(|one| (one.state, std::cmp::Reverse(one.since)));
        all
    }

    pub fn items(&self) -> Vec<Item> {
        self.items.clone()
    }

    pub fn find(&self, id: &str) -> Option<&Session> {
        self.all.iter().find(|one| one.id == id)
    }

    pub fn item(&self, id: &str) -> Option<&Item> {
        self.items.iter().find(|item| item.id == id)
    }

    pub fn ids(&self) -> Vec<String> {
        self.all.iter().map(|one| one.id.clone()).collect()
    }

    /// A subagent of it still works, so it goes on by itself.
    pub fn goes_on(&self, id: &str) -> bool {
        self.items.iter().any(|item| item.session == id && item.kind == Kind::Agent && item.state == End::Running)
    }

    /// What the status line calls the model.
    pub fn name_model(&mut self, id: &str, name: &str) -> bool {
        let Some(one) = self.all.iter_mut().find(|one| one.id == id) else { return false };
        let name = short(name, LONGEST_LINE);
        let is_new = !name.is_empty() && one.model.as_deref() != Some(&name);
        if is_new {
            one.model = Some(name);
        }
        is_new
    }

    /// Its own file was seen, or it is known to be none of the user's.
    pub fn is_settled(&self, id: &str) -> bool {
        self.others.contains(id) || self.find(id).is_some_and(|one| one.by_file)
    }

    fn know(&mut self, id: &str, folder: &Path, now: u64) -> &mut Session {
        let at = self.all.iter().position(|one| one.id == id).unwrap_or_else(|| {
            self.all.push(Session {
                id: id.into(),
                project: project_of(folder),
                folder: visible(&folder.to_string_lossy()),
                place: Place::default(),
                state: State::Idle,
                since: now,
                model: None,
                agents: 0,
                tools: Vec::new(),
                message: None,
                files: Vec::new(),
                process: None,
                by_file: false,
                told: 0,
                heard: 0,
            });
            self.all.len() - 1
        });
        &mut self.all[at]
    }

    fn forget(&mut self, id: &str) {
        self.all.retain(|one| one.id != id);
        self.records.remove(id);
        // What ran behind it has ended with it.
        self.items.retain(|item| item.session != id || item.state != End::Running);
    }

    /// The sessions' own files, all of them. `false` when nothing changed.
    pub fn read(&mut self, open: Vec<Open>, now: u64) -> bool {
        let before = self.all.clone();
        self.others.retain(|id| open.iter().any(|one| &one.session_id == id));
        for one in &open {
            let place = Place::of(&one.entrypoint).filter(|_| one.kind.as_deref().is_none_or(|kind| kind == "interactive"));
            let Some(place) = place else {
                self.forget(&one.session_id);
                self.others.insert(one.session_id.clone());
                continue;
            };
            let at = if one.status_updated_at > 0 { one.status_updated_at } else { now };
            let session = self.know(&one.session_id, &one.cwd, at);
            (session.place, session.process, session.by_file) = (place, Some(one.pid), true);
            let state = match one.status.as_str() {
                "waiting" => State::Waiting,
                "busy" => State::Running,
                // What was not seen to run may have ended long ago.
                "idle" if session.state == State::Idle => State::Idle,
                "idle" => State::Done,
                _ => continue,
            };
            if state != session.state && at >= session.told {
                (session.state, session.since) = (state, at);
            }
        }
        let has_ended = |one: &&Session| (one.by_file || now.saturating_sub(one.heard) > FILE_COMES) && !open.iter().any(|file| file.session_id == one.id);
        let gone: Vec<_> = self.all.iter().filter(has_ended).map(|one| one.id.clone()).collect();
        for id in gone {
            self.forget(&id);
        }
        before != self.all
    }

    /// One hook. `true` when something changed.
    pub fn hear(&mut self, told: &Told, now: u64) -> (bool, Option<News>) {
        let event = told.hook_event_name.as_str();
        if told.session_id.is_empty() || self.others.contains(&told.session_id) {
            return (false, None);
        }
        if event == "SessionEnd" {
            let known = self.find(&told.session_id).is_some();
            self.forget(&told.session_id);
            return (known, None);
        }
        let of_agent = told.agent_id.is_some();
        let session = self.know(&told.session_id, &told.cwd, now);
        session.heard = now;
        if let Some(name) = told.model.as_str().and_then(model_name).filter(|_| session.model.is_none() && !of_agent) {
            session.model = Some(name);
        }
        let mut turn = |state: State| {
            if session.state != state {
                (session.state, session.since) = (state, now);
            }
            session.told = now;
        };
        let mut news = None;
        match event {
            "UserPromptSubmit" => {
                turn(State::Running);
                session.since = now;
                session.message = None;
                session.files.clear();
            }
            "PermissionRequest" if !of_agent => turn(State::Waiting),
            "PreToolUse" if !of_agent => {
                turn(State::Running);
                session.tools.insert(0, Used { tool: short(&told.tool_name, LONGEST_LINE), target: target_of(&told.tool_input, &told.cwd) });
                session.tools.truncate(MOST_TOOLS);
            }
            "Stop" if !of_agent => {
                turn(State::Done);
                session.since = now;
                session.message = told.last_assistant_message.as_deref().map(|message| short(message.trim(), LONGEST_MESSAGE)).filter(|message| !message.is_empty());
                news = Some(News::Done(told.session_id.clone()));
            }
            "PostToolUse" => {
                if !of_agent {
                    turn(State::Running);
                }
                if matches!(told.tool_name.as_str(), "Edit" | "Write" | "NotebookEdit") {
                    let file = target_of(&told.tool_input, &told.cwd);
                    if !session.files.contains(&file) && session.files.len() < MOST_FILES {
                        session.files.push(file);
                    }
                }
            }
            _ => {}
        }
        self.hear_behind(told, now);
        (true, news)
    }

    /// The same hook, for what runs behind the session.
    fn hear_behind(&mut self, told: &Told, now: u64) {
        let agent = told.agent_id.as_deref();
        match (told.hook_event_name.as_str(), agent) {
            ("SubagentStart", Some(id)) => self.start(told, id, Kind::Agent, short(&told.agent_type, LONGEST_LINE), None, now),
            ("SubagentStop", Some(id)) => {
                if let Some(item) = self.items.iter_mut().find(|item| item.id == id && item.state == End::Running) {
                    (item.state, item.since) = (End::Done, now);
                }
            }
            ("PostToolUse", _) => {
                if let Some(item) = agent.filter(|_| told.tool_name == "Read").and_then(|id| self.items.iter_mut().find(|item| item.id == id)) {
                    item.read += 1;
                }
                // Not documented; without it the command is not listed.
                let Some(id) = told.tool_response["backgroundTaskId"].as_str() else { return };
                let file = told.tool_response["backgroundOutputPath"].as_str().map(PathBuf::from);
                let name = short(first_line(told.tool_input["command"].as_str().unwrap_or_default()), LONGEST_LINE);
                self.start(told, id, Kind::Command, name, file, now);
                let length = fs::metadata(&told.transcript_path).map_or(0, |file| file.len());
                self.records.entry(told.session_id.clone()).or_insert_with(|| (told.transcript_path.clone(), length));
            }
            ("Stop", None) => {
                // How it ended is in the record; a command that is not even there any more has ended somehow.
                let Some(still) = &told.background_tasks else { return };
                let is_there = |id: &str| still.iter().any(|task| task["id"] == id);
                let gone = |item: &&mut Item| item.session == told.session_id && item.kind == Kind::Command && item.state == End::Running && !is_there(&item.id);
                for item in self.items.iter_mut().filter(gone) {
                    (item.state, item.since) = (End::Done, now);
                }
            }
            _ => {}
        }
    }

    fn start(&mut self, told: &Told, id: &str, kind: Kind, name: String, file: Option<PathBuf>, now: u64) {
        // A subagent that is sent on starts once more.
        self.items.retain(|item| item.id != id);
        // The session may have gone to another folder meanwhile.
        let project = self.find(&told.session_id).map_or_else(|| project_of(&told.cwd), |one| one.project.clone());
        let output = file.is_some();
        let session = told.session_id.clone();
        self.items.insert(0, Item { id: id.into(), project, kind, name, state: End::Running, code: None, port: None, read: 0, since: now, output, session, file });
        // Those that have ended go first.
        while self.items.len() > MOST_ITEMS {
            let last = self.items.iter().rposition(|item| item.state != End::Running).unwrap_or(self.items.len() - 1);
            self.items.remove(last);
        }
    }

    fn end(&mut self, notice: &Notice, now: u64) -> Option<News> {
        let item = self.items.iter_mut().find(|item| item.id == notice.id && item.code.is_none() && item.state != notice.state)?;
        let broke = notice.state == End::Failed;
        if item.state == End::Running || broke {
            (item.state, item.code, item.since) = (notice.state, notice.code, now);
        }
        broke.then(|| News::Broke(item.id.clone()))
    }

    /// Whether a command runs in the background, so that its end is looked for.
    pub fn has_command(&self) -> bool {
        self.items.iter().any(|item| item.kind == Kind::Command && item.state == End::Running)
    }

    /// Looks into the records and into what the running commands write.
    pub fn look_behind(&mut self, now: u64) -> (bool, Vec<News>) {
        let before = self.items.clone();
        let mut notices = Vec::new();
        for (file, from) in self.records.values_mut() {
            let Some((text, to)) = added_since(file, *from) else { continue };
            *from = to;
            notices.extend(text.lines().flat_map(notices_of));
        }
        let news = notices.iter().filter_map(|notice| self.end(notice, now)).collect();
        for item in self.items.iter_mut().filter(|item| item.state == End::Running && item.port.is_none()) {
            item.port = item.file.as_deref().and_then(|file| end_of(file, OUTPUT_END)).and_then(|text| port_in(&plain(&text)));
        }
        let items = &self.items;
        self.records.retain(|session, _| items.iter().any(|item| &item.session == session && item.kind == Kind::Command && item.state == End::Running));
        (before != self.items, news)
    }

    /// The end of what a background command wrote.
    pub fn output_of(&self, id: &str) -> Option<PathBuf> {
        self.item(id)?.file.clone()
    }
}

pub fn read_output(file: &Path) -> Option<String> {
    end_of(file, OUTPUT_END).map(|text| plain(&text).trim_end().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn told(event: &str, more: Value) -> Told {
        let mut all = json!({ "hook_event_name": event, "session_id": "a", "cwd": r"C:\Users\deniz\Github\ssh-control" });
        all.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        serde_json::from_value(all).unwrap()
    }

    fn open(session: &str, status: &str, at: u64) -> Open {
        let cwd = r"C:\Users\deniz\Github\ssh-control".into();
        Open { pid: 7, session_id: session.into(), cwd, kind: Some("interactive".into()), entrypoint: "cli".into(), status: status.into(), status_updated_at: at, ..Open::default() }
    }

    fn state(all: &Sessions) -> (State, u64) {
        (all.all[0].state, all.all[0].since)
    }

    #[test]
    fn a_turn_from_its_start_to_its_end() {
        let mut all = Sessions::default();
        all.hear(&told("SessionStart", json!({ "model": "claude-opus-5-6" })), 1);
        assert_eq!((state(&all), all.all[0].model.as_deref()), ((State::Idle, 1), Some("Opus 5.6")));
        all.hear(&told("UserPromptSubmit", json!({})), 2);
        let edit = json!({ "tool_name": "Edit", "tool_input": { "file_path": r"C:\Users\deniz\Github\ssh-control\src\cli\mod.rs" } });
        for event in ["PreToolUse", "PostToolUse", "PreToolUse", "PostToolUse"] {
            all.hear(&told(event, edit.clone()), 3);
        }
        assert_eq!(state(&all), (State::Running, 2));
        let (_, news) = all.hear(&told("Stop", json!({ "last_assistant_message": " Done. " })), 4);
        let one = &all.all[0];
        assert_eq!((news, state(&all)), (Some(News::Done("a".into())), (State::Done, 4)));
        assert_eq!((one.message.as_deref(), &one.files[..], one.tools[0].target.as_str()), (Some("Done."), &["src/cli/mod.rs".to_string()][..], "src/cli/mod.rs"));
        all.hear(&told("UserPromptSubmit", json!({})), 5);
        assert!(all.all[0].files.is_empty() && all.all[0].message.is_none());
        assert!(all.hear(&told("SessionEnd", json!({})), 6).0 && all.all.is_empty());
    }

    #[test]
    fn the_files_tell_of_sessions_the_hooks_do_not() {
        let mut all = Sessions::default();
        assert!(all.read(vec![open("a", "idle", 5)], 9) && !all.read(vec![open("a", "idle", 5)], 9));
        assert_eq!(state(&all), (State::Idle, 5));
        all.read(vec![open("a", "busy", 6)], 9);
        all.read(vec![open("a", "waiting", 7)], 9);
        assert_eq!(state(&all), (State::Waiting, 7));
        all.read(vec![open("a", "idle", 8)], 9);
        assert_eq!(state(&all), (State::Done, 8));
        // A state that this app does not know changes nothing.
        all.read(vec![open("a", "new", 9)], 9);
        assert_eq!(state(&all), (State::Done, 8));
        assert!(all.read(vec![], 9) && all.all.is_empty());
        let script = Open { entrypoint: "sdk-cli".into(), ..open("b", "busy", 1) };
        assert!(!all.read(vec![script, Open { kind: Some("bg".into()), ..open("c", "busy", 1) }], 9));
        assert_eq!(all.hear(&told("Stop", json!({ "session_id": "b" })), 9), (false, None));
    }

    #[test]
    fn a_file_that_is_behind_the_hooks_is_no_news() {
        let mut all = Sessions::default();
        all.read(vec![open("a", "busy", 5)], 5);
        all.hear(&told("Stop", json!({})), 8);
        assert!(!all.read(vec![open("a", "busy", 5)], 9));
        assert_eq!(state(&all), (State::Done, 8));
        // The file of a new session comes a little after its first hook.
        all.hear(&told("Stop", json!({ "session_id": "b" })), 8);
        all.read(vec![open("a", "idle", 9)], 9);
        assert_eq!((all.all.len(), all.is_settled("a"), all.is_settled("b")), (2, true, false));
        all.read(vec![open("a", "idle", 9)], 9 + FILE_COMES);
        assert_eq!(all.ids(), ["a"]);
    }

    #[test]
    fn those_that_wait_come_first() {
        let mut all = Sessions::default();
        all.read(vec![open("idle", "idle", 9), open("old", "busy", 1), open("new", "busy", 2), open("waits", "waiting", 1)], 9);
        assert_eq!(all.shown().iter().map(|one| one.id.as_str()).collect::<Vec<_>>(), ["waits", "new", "old", "idle"]);
    }

    #[test]
    fn a_subagent_reads_and_ends() {
        let mut all = Sessions::default();
        let of = |event: &str, tool: &str| told(event, json!({ "agent_id": "x", "agent_type": "Explore", "tool_name": tool }));
        all.hear(&told("UserPromptSubmit", json!({})), 1);
        all.hear(&of("SubagentStart", ""), 2);
        for tool in ["Read", "Grep", "Read"] {
            all.hear(&of("PreToolUse", tool), 3);
            all.hear(&of("PostToolUse", tool), 3);
        }
        assert_eq!((all.items[0].name.as_str(), all.items[0].read, all.shown()[0].agents), ("Explore", 2, 1));
        assert!(all.all[0].tools.is_empty() && all.goes_on("a"));
        all.hear(&of("SubagentStop", ""), 4);
        assert_eq!((all.items[0].state, all.goes_on("a")), (End::Done, false));
    }

    #[test]
    fn a_background_command_ends_as_its_record_tells() {
        let folder = std::env::temp_dir().join(format!("dinamic-island-{}-behind", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        let (record, output) = (folder.join("a.jsonl"), folder.join("one.output"));
        let notice = |id: &str, status: &str, summary: &str| {
            let content = format!("<task-notification>\n<task-id>{id}</task-id>\n<status>{status}</status>\n<summary>{summary}</summary>\n</task-notification>");
            format!("{}\n", json!({ "type": "queue-operation", "operation": "enqueue", "content": content }))
        };
        // What was there before is not for a command that starts now.
        fs::write(&record, notice("one", "failed", "failed with exit code 9")).unwrap();
        fs::write(&output, "  \u{1b}[32m➜\u{1b}[39m http://localhost:\u{1b}[1m5173\u{1b}[22m/\r\n").unwrap();
        let mut all = Sessions::default();
        for id in ["one", "two"] {
            let response = json!({ "backgroundTaskId": id, "backgroundOutputPath": output });
            all.hear(&told("PostToolUse", json!({ "tool_name": "Bash", "tool_input": { "command": "\nnpm run dev\n" }, "tool_response": response, "transcript_path": record })), 1);
        }
        assert!(all.has_command());
        assert_eq!(all.look_behind(2), (true, vec![]));
        assert_eq!((all.items[1].name.as_str(), all.items[1].port, all.items[1].state), ("npm run dev", Some(5173), End::Running));
        let more = [fs::read_to_string(&record).unwrap(), notice("one", "failed", r#"Background command "x" failed with exit code 101"#), notice("two", "completed", "completed (exit code 0)"), "{ half".into()];
        fs::write(&record, more.concat()).unwrap();
        assert_eq!(all.look_behind(3), (true, vec![News::Broke("one".into())]));
        assert_eq!((all.items[1].state, all.items[1].code, all.items[0].state, all.items[0].code), (End::Failed, Some(101), End::Done, Some(0)));
        assert!(!all.has_command() && all.records.is_empty());
        assert_eq!(read_output(&output).as_deref(), Some("  ➜ http://localhost:5173/"));
        fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_command_that_is_no_longer_there_has_ended() {
        let mut all = Sessions::default();
        all.hear(&told("PostToolUse", json!({ "tool_input": { "command": "x" }, "tool_response": { "backgroundTaskId": "one" } })), 1);
        all.hear(&told("Stop", json!({ "background_tasks": [{ "id": "one", "status": "running" }] })), 2);
        assert!(all.has_command());
        all.hear(&told("Stop", json!({ "background_tasks": [] })), 3);
        assert!(!all.has_command());
        // The record may tell afterwards that it broke.
        assert_eq!(all.end(&Notice { id: "one".into(), state: End::Failed, code: Some(1) }, 4), Some(News::Broke("one".into())));
        assert_eq!(all.end(&Notice { id: "one".into(), state: End::Failed, code: Some(1) }, 5), None);
    }

    #[test]
    fn a_notice_that_a_tool_has_read_elsewhere_does_not_count() {
        let text = "<task-notification><task-id>one</task-id><status>failed</status></task-notification>";
        assert!(notices_of(&json!({ "type": "user", "content": text }).to_string()).is_empty());
        assert_eq!(notices_of(&json!({ "type": "queue-operation", "content": text }).to_string()).len(), 1);
    }

    #[test]
    fn what_is_read_of_texts() {
        assert_eq!(plain("a\rb\r\n\u{1b}]0;title\u{7}c\u{1b}[2K"), "b\nc");
        assert_eq!((port_in("on 127.0.0.1:8080."), port_in("localhost:"), port_in("nothing")), (Some(8080), None, None));
        assert_eq!(model_name("claude-haiku-5-5-20261001").as_deref(), Some("Haiku 5.5"));
        assert_eq!(model_name("gpt"), None);
        assert_eq!(target_of(&json!({ "file_path": r"D:\other\a.rs" }), Path::new(r"C:\x")), "D:/other/a.rs");
    }
}
