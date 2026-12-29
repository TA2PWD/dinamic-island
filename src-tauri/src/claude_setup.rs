//! Adding the island to the settings of Claude Code, `~/.claude/settings.json`, and taking it out again.
//!
//! The file is the user's. It is copied beside itself before each change, only the island's own entries are touched, and one that
//! cannot be read is left alone. See docs/tabs/claude-code.md#setup-and-undo.

use std::path::{Path, PathBuf};
use std::{fs, io};

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::{files, hook};

const FILE: &str = "settings.json";
const BACKUP: &str = "settings.json.island-backup";

/// The hooks the island is told by. All of them are in older versions of Claude Code, too: those warn of a name they do not know.
const EVENTS: [&str; 10] = [
    "SessionStart",
    "SessionEnd",
    "UserPromptSubmit",
    "PreToolUse",
    "PostToolUse",
    "PermissionRequest",
    "Notification",
    "Stop",
    "SubagentStart",
    "SubagentStop",
];
/// In seconds. A request waits as long as the user lets it; the others only hand something on.
const LONG: u32 = 24 * 60 * 60;
const SHORT: u32 = 5;

/// The same as in src/claude/state.ts.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Setup {
    /// There is no Claude Code on this computer.
    #[default]
    Absent,
    /// The island is not in its settings.
    None,
    Ready,
    /// It is, but not as this app would add it: the app has moved, or is a newer one.
    Old,
    /// The settings cannot be read.
    Unreadable,
}

/// What runs the status line: Git Bash if it is there, else PowerShell.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Shell {
    Bash,
    PowerShell,
}

// --- The rules ---------------------------------------------------------------------------

fn is_ours(entry: &Value) -> bool {
    entry["args"].as_array().is_some_and(|all| all.iter().any(|one| one == hook::ARGUMENT))
}

/// In quotes, so that a space in it stays part of it.
fn quoted(exe: &str, shell: Shell) -> String {
    match shell {
        // Backslashes would be taken for something else.
        Shell::Bash => format!("'{}'", exe.replace('\\', "/").replace('\'', r"'\''")),
        Shell::PowerShell => format!("& '{}'", exe.replace('\'', "''")),
    }
}

const BEFORE: &str = " | (\n";
const AFTER: &str = "\n)";

/// The status line the user had, out of one of the island's; `None` for one that is not the island's.
fn status_before(command: &str) -> Option<Option<&str>> {
    let (_, rest) = command.split_once(hook::STATUS)?;
    if rest.is_empty() {
        return Some(None);
    }
    Some(Some(rest.strip_prefix(hook::PASS_ON)?.strip_prefix(BEFORE)?.strip_suffix(AFTER)?))
}

fn status_with(exe: &str, shell: Shell, before: Option<&str>) -> Option<String> {
    let ours = format!("{} {}", quoted(exe, shell), hook::STATUS);
    match (before, shell) {
        (None, _) => Some(ours),
        // It gets what it always got, and its words are shown.
        (Some(before), Shell::Bash) => Some(format!("{ours}{}{BEFORE}{before}{AFTER}", hook::PASS_ON)),
        // It would not get that here, so the user's own stays as it is.
        (Some(_), Shell::PowerShell) => None,
    }
}

/// Takes the island's entries out; `false` for settings of a shape that Claude Code does not have.
fn take_out(settings: &mut Map<String, Value>) -> bool {
    let mut is_empty = false;
    match settings.get_mut("hooks") {
        None => {}
        Some(Value::Object(hooks)) => {
            let before = hooks.len();
            for groups in hooks.values_mut() {
                let Some(groups) = groups.as_array_mut() else { return false };
                groups.retain_mut(|group| {
                    let Some(entries) = group.get_mut("hooks").and_then(Value::as_array_mut) else { return true };
                    let all = entries.len();
                    entries.retain(|entry| !is_ours(entry));
                    // One the user left empty stays.
                    !entries.is_empty() || all == 0
                });
            }
            hooks.retain(|name, groups| !EVENTS.contains(&name.as_str()) || groups.as_array().is_none_or(|groups| !groups.is_empty()));
            is_empty = hooks.is_empty() && before > 0;
        }
        Some(_) => return false,
    }
    if is_empty {
        settings.shift_remove("hooks");
    }
    let before = settings.get("statusLine").and_then(|line| line["command"].as_str()).and_then(status_before).map(|before| before.map(String::from));
    match before {
        Some(Some(before)) => settings["statusLine"]["command"] = before.into(),
        Some(None) => {
            settings.shift_remove("statusLine");
        }
        None => {}
    }
    true
}

fn put_in(settings: &mut Map<String, Value>, exe: &str, shell: Shell) -> bool {
    let hooks = settings.entry("hooks").or_insert_with(|| json!({}));
    let Some(hooks) = hooks.as_object_mut() else { return false };
    for event in EVENTS {
        let timeout = if event == "PermissionRequest" { LONG } else { SHORT };
        let ours = json!({ "hooks": [{ "type": "command", "command": exe, "args": [hook::ARGUMENT], "timeout": timeout }] });
        let Some(groups) = hooks.entry(event).or_insert_with(|| json!([])).as_array_mut() else { return false };
        groups.push(ours);
    }
    match settings.get_mut("statusLine") {
        None => {
            if let Some(command) = status_with(exe, shell, None) {
                settings.insert("statusLine".into(), json!({ "type": "command", "command": command }));
            }
        }
        Some(line) => {
            if let Some(command) = line["command"].as_str().and_then(|before| status_with(exe, shell, Some(before))) {
                line["command"] = command.into();
            }
        }
    }
    true
}

/// The entries of the island in no order: the user may have added others after them.
fn entries(settings: &Map<String, Value>) -> Vec<String> {
    let hooks = settings.get("hooks").and_then(Value::as_object).into_iter().flatten();
    let ours = hooks.flat_map(|(event, groups)| {
        let groups = groups.as_array().into_iter().flatten().filter_map(|group| group["hooks"].as_array()).flatten();
        groups.filter(|entry| is_ours(entry)).map(move |entry| format!("{event} {entry}"))
    });
    let line = settings.get("statusLine").and_then(|line| line["command"].as_str()).filter(|line| status_before(line).is_some());
    let mut all: Vec<_> = ours.chain(line.map(String::from)).collect();
    all.sort();
    all
}

/// Whether the entries name another program of the island, such as the one of its old name.
fn names(settings: &Map<String, Value>, program: &str) -> bool {
    entries(settings).iter().any(|entry| entry.contains(program))
}

fn renewed(settings: &Map<String, Value>, exe: &str, shell: Shell) -> Option<Map<String, Value>> {
    let mut new = settings.clone();
    (take_out(&mut new) && put_in(&mut new, exe, shell)).then_some(new)
}

fn look(settings: &Map<String, Value>, exe: &str, shell: Shell) -> Setup {
    let Some(wanted) = renewed(settings, exe, shell) else { return Setup::Unreadable };
    let now = entries(settings);
    if now.is_empty() {
        Setup::None
    } else if now == entries(&wanted) {
        Setup::Ready
    } else {
        Setup::Old
    }
}

// --- The file ----------------------------------------------------------------------------

fn folder() -> Option<PathBuf> {
    let own = std::env::var_os("CLAUDE_CONFIG_DIR").filter(|own| !own.is_empty()).map(PathBuf::from);
    own.or_else(|| Some(PathBuf::from(std::env::var_os("USERPROFILE")?).join(".claude")))
}

fn shell() -> Shell {
    let is_there = |path: PathBuf| path.is_file();
    let own = std::env::var_os("CLAUDE_CODE_GIT_BASH_PATH").is_some_and(|own| is_there(own.into()));
    let places = ["ProgramFiles", "ProgramFiles(x86)", "LocalAppData"].into_iter().filter_map(std::env::var_os);
    let usual = places.map(PathBuf::from).any(|place| is_there(place.join(r"Git\bin\bash.exe")) || is_there(place.join(r"Programs\Git\bin\bash.exe")));
    // Git elsewhere is found by its own program, in `cmd` beside `bin`.
    let path = std::env::var_os("PATH").unwrap_or_default();
    let on_path = || std::env::split_paths(&path).any(|dir| is_there(dir.join("git.exe")) && dir.parent().is_some_and(|git| is_there(git.join(r"bin\bash.exe"))));
    if own || usual || on_path() { Shell::Bash } else { Shell::PowerShell }
}

/// Nothing yet is the same as empty; what is not an object is `None`.
fn read(folder: &Path) -> io::Result<Option<Map<String, Value>>> {
    let text = match fs::read_to_string(folder.join(FILE)) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Some(Map::new())),
        text => text?,
    };
    let text = text.trim_start_matches('\u{feff}');
    Ok(if text.trim().is_empty() { Some(Map::new()) } else { serde_json::from_str(text).ok() })
}

fn change(folder: &Path, change: impl FnOnce(&Map<String, Value>) -> Option<Map<String, Value>>) -> io::Result<()> {
    let unreadable = || io::Error::from(io::ErrorKind::InvalidData);
    let settings = read(folder)?.ok_or_else(unreadable)?;
    let new = change(&settings).ok_or_else(unreadable)?;
    if new == settings {
        return Ok(());
    }
    let file = folder.join(FILE);
    // It may only lead to a file elsewhere, which is then the one to replace.
    let real = if file.exists() { fs::canonicalize(&file)? } else { file.clone() };
    if real.exists() {
        fs::copy(&real, folder.join(BACKUP))?;
    }
    let (Some(dir), Some(name)) = (real.parent(), real.file_name().and_then(|name| name.to_str())) else { return Err(unreadable()) };
    files::replace(dir, name, &format!("{}\n", serde_json::to_string_pretty(&new)?))
}

/// The settings of Claude Code on this computer.
pub struct Place {
    folder: Option<PathBuf>,
    exe: String,
    shell: Shell,
}

impl Place {
    pub fn find() -> Self {
        let exe = std::env::current_exe().map(|exe| exe.to_string_lossy().into_owned()).unwrap_or_default();
        Self { folder: folder().filter(|folder| folder.is_dir()), exe, shell: shell() }
    }

    pub fn folder(&self) -> Option<&Path> {
        self.folder.as_deref()
    }

    /// How it is set up, and whether the user has turned all hooks off there.
    pub fn look(&self) -> (Setup, bool) {
        let Some(folder) = &self.folder else { return (Setup::Absent, false) };
        let Ok(Some(settings)) = read(folder) else { return (Setup::Unreadable, false) };
        (look(&settings, &self.exe, self.shell), settings.get("disableAllHooks") == Some(&Value::Bool(true)))
    }

    fn change(&self, how: impl FnOnce(&Map<String, Value>) -> Option<Map<String, Value>>) -> io::Result<()> {
        change(self.folder.as_deref().ok_or(io::ErrorKind::NotFound)?, how)
    }

    pub fn add(&self) -> io::Result<()> {
        self.change(|settings| renewed(settings, &self.exe, self.shell))
    }

    /// Has the entries of `program` tell this one instead. Without any, nothing is written.
    pub fn renew_from(&self, program: &str) -> io::Result<()> {
        let Some(folder) = &self.folder else { return Ok(()) };
        if read(folder)?.is_some_and(|settings| names(&settings, program)) { self.add() } else { Ok(()) }
    }

    pub fn remove(&self) -> io::Result<()> {
        self.change(|settings| {
            let mut new = settings.clone();
            take_out(&mut new).then_some(new)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = r"C:\Users\deniz\Knoll\knoll.exe";

    fn map(value: Value) -> Map<String, Value> {
        value.as_object().unwrap().clone()
    }

    fn added(settings: &Map<String, Value>) -> Map<String, Value> {
        renewed(settings, EXE, Shell::Bash).unwrap()
    }

    fn removed(settings: &Map<String, Value>) -> Map<String, Value> {
        let mut new = settings.clone();
        assert!(take_out(&mut new));
        new
    }

    fn with_own() -> Map<String, Value> {
        map(json!({
            "zeta": 1,
            "hooks": { "Stop": [{ "matcher": "", "hooks": [{ "type": "command", "command": "mine" }] }], "PreToolUse": [{ "matcher": "Bash", "hooks": [] }] },
            "statusLine": { "type": "command", "command": "cat; echo 'a # b'", "padding": 2 },
            "alpha": true
        }))
    }

    #[test]
    fn undoing_leaves_what_was_there_in_its_order() {
        for before in [Map::new(), with_own(), map(json!({ "model": "opus" }))] {
            let after = removed(&added(&before));
            assert_eq!(serde_json::to_string(&after).unwrap(), serde_json::to_string(&before).unwrap());
        }
    }

    #[test]
    fn what_the_user_adds_later_stays() {
        let mut settings = added(&with_own());
        settings["hooks"]["Stop"].as_array_mut().unwrap().push(json!({ "hooks": [{ "type": "command", "command": "later" }] }));
        settings["hooks"]["Stop"][1]["hooks"].as_array_mut().unwrap().push(json!({ "type": "command", "command": "beside" }));
        assert_eq!(look(&settings, EXE, Shell::Bash), Setup::Ready);
        let text = Value::from(removed(&settings)).to_string();
        assert!(text.contains("later") && text.contains("beside") && text.contains("mine") && !text.contains(hook::ARGUMENT));
    }

    #[test]
    fn it_is_known_whether_it_is_set_up() {
        assert_eq!(look(&with_own(), EXE, Shell::Bash), Setup::None);
        let settings = added(&with_own());
        assert_eq!(look(&settings, EXE, Shell::Bash), Setup::Ready);
        assert_eq!(look(&settings, r"D:\elsewhere.exe", Shell::Bash), Setup::Old);
        let mut less = settings.clone();
        less["hooks"].as_object_mut().unwrap().shift_remove("PermissionRequest");
        assert_eq!(look(&less, EXE, Shell::Bash), Setup::Old);
        assert_eq!(added(&less).get("statusLine"), settings.get("statusLine"));
        assert_eq!(entries(&added(&less)), entries(&settings));
        assert_eq!(look(&map(json!({ "hooks": [] })), EXE, Shell::Bash), Setup::Unreadable);
        assert_eq!(look(&map(json!({ "hooks": { "Stop": {} } })), EXE, Shell::Bash), Setup::Unreadable);
    }

    #[test]
    fn entries_of_the_old_name_are_made_anew() {
        const OLD: &str = r"C:\Users\deniz\Dinamic Island\dinamic-island.exe";
        let old = renewed(&with_own(), OLD, Shell::Bash).unwrap();
        assert!(names(&old, "dinamic-island.exe"));
        assert_eq!(look(&old, EXE, Shell::Bash), Setup::Old);
        let new = added(&old);
        assert_eq!(entries(&new), entries(&added(&with_own())));
        assert!(!names(&new, "dinamic-island.exe") && !names(&with_own(), "dinamic-island.exe"));
    }

    #[test]
    fn a_permission_waits_long_and_the_others_do_not() {
        let settings = added(&Map::new());
        let time = |event: &str| settings["hooks"][event][0]["hooks"][0]["timeout"].as_u64().unwrap();
        assert_eq!((time("PermissionRequest"), time("PreToolUse")), (86_400, 5));
    }

    #[test]
    fn the_status_line_of_the_user_goes_on() {
        let line = |settings: &Map<String, Value>| settings["statusLine"]["command"].as_str().unwrap().to_string();
        let settings = added(&with_own());
        assert_eq!(line(&settings), "'C:/Users/deniz/Knoll/knoll.exe' --claude-status --pass-on | (\ncat; echo 'a # b'\n)");
        assert_eq!(settings["statusLine"]["padding"], 2);
        assert_eq!(line(&added(&Map::new())), "'C:/Users/deniz/Knoll/knoll.exe' --claude-status");
        // In PowerShell the user's own one is left as it is, and so is all set up.
        let settings = renewed(&with_own(), EXE, Shell::PowerShell).unwrap();
        assert_eq!(line(&settings), "cat; echo 'a # b'");
        assert_eq!(look(&settings, EXE, Shell::PowerShell), Setup::Ready);
        assert_eq!(quoted(r"C:\d'x\a.exe", Shell::Bash), r"'C:/d'\''x/a.exe'");
        assert_eq!(quoted(r"C:\d'x\a.exe", Shell::PowerShell), r"& 'C:\d''x\a.exe'");
    }

    #[test]
    fn the_file_is_copied_first_and_a_broken_one_is_left_alone() {
        let folder = std::env::temp_dir().join(format!("knoll-{}-claude-setup", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        fs::create_dir_all(&folder).unwrap();
        let place = Place { folder: Some(folder.clone()), exe: EXE.into(), shell: Shell::Bash };
        let text = |name: &str| fs::read_to_string(folder.join(name)).unwrap();
        // Without a file there is nothing to copy.
        place.add().unwrap();
        assert_eq!((place.look().0, folder.join(BACKUP).exists()), (Setup::Ready, false));

        let before = "{\n  \"zeta\": \"ş\",\n  \"alpha\": 1\n}\n";
        fs::write(folder.join(FILE), before).unwrap();
        place.add().unwrap();
        assert_eq!((place.look(), text(BACKUP).as_str()), ((Setup::Ready, false), before));
        place.remove().unwrap();
        assert_eq!((place.look().0, text(FILE).as_str()), (Setup::None, before));

        fs::write(folder.join(FILE), "{ \"disableAllHooks\": true }").unwrap();
        assert_eq!(place.look(), (Setup::None, true));
        fs::write(folder.join(FILE), "{ oops").unwrap();
        assert!(place.add().is_err() && place.remove().is_err());
        assert_eq!((place.look().0, text(FILE).as_str()), (Setup::Unreadable, "{ oops"));
        fs::remove_dir_all(&folder).unwrap();
        assert_eq!(Place { folder: None, exe: EXE.into(), shell: Shell::Bash }.look().0, Setup::Absent);
    }
}
