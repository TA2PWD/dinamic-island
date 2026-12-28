//! Opening Claude Code: a new session or an old one, in the terminal or in VS Code. See docs/tabs/claude-code.md#starting-a-session.

use std::io;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::thread;
use std::time::Duration;

use crate::claude_sessions::Place;
use crate::{web, win32};

/// Letters; Windows takes no longer command, and this one is written longer than it is.
const LONGEST_MESSAGE: usize = 8_000;
/// How long VS Code may take to open a folder.
const EDITOR_LOOKS: u32 = 80;
const LOOK_EVERY: Duration = Duration::from_millis(250);
/// Windows opens a console of its own for the program.
const NEW_CONSOLE: u32 = 0x10;
/// The programs whose windows a session in an editor can be in.
const EDITORS: [&str; 5] = ["code.exe", "code - insiders.exe", "vscodium.exe", "cursor.exe", "windsurf.exe"];

/// What Claude Code is opened with.
#[derive(Clone, Debug, PartialEq)]
pub enum With {
    Nothing,
    Message(String),
    /// The session goes on.
    Session(String),
}

// --- The rules ----------------------------------------------------------------------------

/// A text as PowerShell takes it word for word. It counts the curved quotes as quotes, too.
fn literal(text: &str) -> String {
    let doubled = text.chars().flat_map(|letter| std::iter::repeat_n(letter, if "'‘’‚‛".contains(letter) { 2 } else { 1 }));
    format!("'{}'", doubled.collect::<String>())
}

/// PowerShell 5 leaves the quotes in what it hands to a program as they are, and the program would drop them.
fn argument(text: &str) -> String {
    let mut all = String::new();
    // An option begins with a dash, and a message does not.
    if text.starts_with('-') {
        all.push(' ');
    }
    let mut slashes = 0;
    for letter in text.chars() {
        if letter == '"' {
            all.push_str(&"\\".repeat(slashes + 1));
        }
        slashes = if letter == '\\' { slashes + 1 } else { 0 };
        all.push(letter);
    }
    if slashes > 0 {
        all.push(' ');
    }
    literal(&all)
}

fn command(with: &With) -> String {
    match with {
        With::Nothing => "claude".into(),
        With::Message(message) => format!("claude {}", argument(message)),
        With::Session(id) => format!("claude --resume {}", literal(id)),
    }
}

/// So that nothing in it means anything to the programs it goes through on its way.
fn encoded(command: &str) -> String {
    let bytes: Vec<u8> = command.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let text = web::base64url(&bytes).replace('-', "+").replace('_', "/");
    format!("{text}{}", "=".repeat((4 - text.len() % 4) % 4))
}

/// For pasting into any shell, on two lines: they do not agree on what stands between two commands.
pub fn to_paste(folder: &str, id: &str) -> String {
    // Inside double quotes these mean something to one shell or another.
    let folder = if folder.contains(['$', '`', '%', '!']) { literal(folder) } else { format!("\"{folder}\"") };
    format!("cd {folder}\nclaude --resume {id}")
}

fn address(with: &With) -> String {
    let asked = match with {
        With::Nothing => String::new(),
        With::Message(message) => format!("?prompt={}", web::escape(message)),
        With::Session(id) => format!("?session={}", web::escape(id)),
    };
    format!("vscode://anthropic.claude-code/open{asked}")
}

/// The window that has the project open. VS Code writes its name between dashes: "mod.rs - ssh-control - Visual Studio Code".
fn window_for(windows: &[(isize, String)], project: &str) -> Option<isize> {
    let named = windows.iter().find(|(_, title)| title.split(" - ").any(|part| part.trim() == project));
    named.or_else(|| windows.iter().find(|(_, title)| title.contains(project))).map(|(window, _)| *window)
}

// --- The programs -------------------------------------------------------------------------

/// The window of an editor that has the project open.
pub fn editor_with(project: &str) -> Option<isize> {
    window_for(&win32::windows_of(&EDITORS), project)
}

/// A terminal in the folder, with nothing running in it.
pub fn open_terminal(folder: &Path) -> io::Result<()> {
    terminal_with(folder, &["-NoExit"])
}

/// The folder in VS Code.
pub fn open_code(folder: &Path) -> io::Result<()> {
    let code = win32::program_for("vscode").ok_or(io::ErrorKind::NotFound)?;
    Command::new(code).arg(folder).current_dir(folder).env_remove("CLAUDECODE").spawn().map(drop)
}

fn terminal(folder: &Path, with: &With) -> io::Result<()> {
    terminal_with(folder, &["-NoExit", "-EncodedCommand", &encoded(&command(with))])
}

/// By their full path: a program of the same name in the folder is not started.
fn terminal_with(folder: &Path, args: &[&str]) -> io::Result<()> {
    let place = |name: &str, rest: &str| std::env::var_os(name).map(|place| PathBuf::from(place).join(rest));
    let shell = place("SystemRoot", r"System32\WindowsPowerShell\v1.0\powershell.exe").ok_or(io::ErrorKind::NotFound)?;
    let run = |start: &mut Command| {
        // A session that is started out of another one, as when the island itself was, refuses to run.
        start.args(args).current_dir(folder).env_remove("CLAUDECODE").spawn().map(drop)
    };
    let tab = place("LOCALAPPDATA", r"Microsoft\WindowsApps\wt.exe").map(|wt| run(Command::new(wt).args(["-d", "."]).arg(&shell)));
    match tab {
        Some(Ok(())) => Ok(()),
        // Without Windows Terminal, in a window of its own.
        _ => run(Command::new(&shell).creation_flags(NEW_CONSOLE)),
    }
}

fn editor(folder: &Path, with: &With) -> io::Result<()> {
    open_code(folder)?;
    // The address goes to the window that was used last, so the folder has to be there first.
    let project = folder.file_name().unwrap_or(folder.as_os_str()).to_string_lossy();
    for _ in 0..EDITOR_LOOKS {
        if editor_with(&project).is_some_and(|window| window == win32::focused_window()) {
            break;
        }
        thread::sleep(LOOK_EVERY);
    }
    win32::open_address(&address(with));
    Ok(())
}

/// Returns once it is open, or could not be.
pub fn open(folder: &Path, place: Place, with: &With) -> io::Result<()> {
    if !folder.is_absolute() || !folder.is_dir() {
        return Err(io::ErrorKind::NotFound.into());
    }
    if matches!(with, With::Message(message) if message.chars().count() > LONGEST_MESSAGE) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    match place {
        Place::Terminal => terminal(folder, with),
        Place::Editor => editor(folder, with),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_message_stays_one_message() {
        let message = |text: &str| command(&With::Message(text.into()));
        assert_eq!(message("it's; $(calc) `x`"), "claude 'it''s; $(calc) `x`'");
        assert_eq!(message("a’; calc; ‘"), "claude 'a’’; calc; ‘‘'");
        assert_eq!(message(r#"say "hi\" now"#), r#"claude 'say \"hi\\\" now'"#);
        assert_eq!((message("--help"), message(r"C:\")), ("claude ' --help'".into(), r"claude 'C:\ '".into()));
        assert_eq!(command(&With::Nothing), "claude");
    }

    #[test]
    fn a_command_as_powershell_reads_it() {
        assert_eq!(encoded("dir"), "ZABpAHIA");
        assert_eq!(encoded("a"), "YQA=");
    }

    #[test]
    fn what_is_put_on_the_clipboard() {
        assert_eq!(to_paste(r"C:\my x", "a-1"), "cd \"C:\\my x\"\nclaude --resume a-1");
        assert!(to_paste(r"C:\$(calc)", "a").starts_with(r"cd 'C:\$(calc)'"));
    }

    #[test]
    fn what_the_editor_is_asked() {
        assert_eq!(address(&With::Nothing), "vscode://anthropic.claude-code/open");
        assert_eq!(address(&With::Message("a & b".into())), format!("vscode://anthropic.claude-code/open?prompt={}", web::escape("a & b")));
    }

    #[test]
    fn the_window_with_the_project() {
        let windows = [(1, "notes - ssh-control-old - Visual Studio Code".to_string()), (2, "mod.rs - ssh-control - Visual Studio Code".to_string())];
        assert_eq!((window_for(&windows, "ssh-control"), window_for(&windows, "old"), window_for(&windows, "none")), (Some(2), Some(1), None));
    }

    #[test]
    fn only_a_folder_that_is_there_is_opened() {
        assert!(open(Path::new("."), Place::Terminal, &With::Nothing).is_err());
        assert!(open(Path::new(r"C:\is\not\there"), Place::Terminal, &With::Nothing).is_err());
    }
}
