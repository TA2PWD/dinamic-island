//! What Claude Code runs at each of its hooks and for its status line: this app once more, only to hand what happened to the island that is running,
//! and its answer back. Without the island it says nothing, and Claude Code goes on as if there were no hook.

use std::fs::{File, OpenOptions};
use std::io::{self, Read, Write};
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::thread;
use std::time::Duration;

use crate::win32;

/// Starts the app as a hook.
pub const ARGUMENT: &str = "--claude-hook";
/// Starts it as the status line, which alone is told how much of the usage limit is used.
pub const STATUS: &str = "--claude-status";
/// Starts it only to find the window of a session: `win32::console_window` says why. The number of its process comes after it.
pub const WINDOW: &str = "--claude-window";
/// After `STATUS`: what it was given goes on to the status line of the user. With the space before it.
pub const PASS_ON: &str = " --pass-on";
/// More than this is not a hook of Claude Code.
const LARGEST: u32 = 64 * 1024 * 1024;

/// Windows' "all pipe instances are busy": the island is there, and has just taken another one.
const BUSY: i32 = 231;
const TRIES: u32 = 50;
const TRY_EVERY: Duration = Duration::from_millis(10);
/// The island may know who calls, but not act as them.
const IDENTIFICATION: u32 = 0x0001_0000;
/// Windows opens no console for the program.
const NO_WINDOW: u32 = 0x0800_0000;

/// The pipe of this user's island.
pub fn pipe() -> String {
    format!(r"\\.\pipe\dinamic-island-claude-{}", std::env::var("USERNAME").unwrap_or_default())
}

fn open(pipe: &str) -> Option<File> {
    for _ in 0..TRIES {
        match OpenOptions::new().read(true).write(true).security_qos_flags(IDENTIFICATION).open(pipe) {
            Err(error) if error.raw_os_error() == Some(BUSY) => thread::sleep(TRY_EVERY),
            opened => return opened.ok(),
        }
    }
    None
}

/// What the island is told.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Hook = 1,
    Status = 2,
}

/// The kind and the length go before what is said, as the pipe stays open for the answer.
fn say(to: &mut impl Write, kind: Kind, what: &[u8]) -> io::Result<()> {
    let length = u32::try_from(what.len()).map_err(io::Error::other)?;
    to.write_all(&[kind as u8])?;
    to.write_all(&length.to_le_bytes())?;
    to.write_all(what)
}

/// What `say` said, on the other side.
pub fn hear(from: &mut impl Read) -> io::Result<(Kind, Vec<u8>)> {
    let mut kind = [0];
    from.read_exact(&mut kind)?;
    let kind = match kind[0] {
        1 => Kind::Hook,
        2 => Kind::Status,
        _ => return Err(io::ErrorKind::InvalidData.into()),
    };
    let mut length = [0; 4];
    from.read_exact(&mut length)?;
    let length = u32::from_le_bytes(length);
    if length > LARGEST {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut what = Vec::new();
    from.take(length.into()).read_to_end(&mut what)?;
    if what.len() < length as usize { Err(io::ErrorKind::UnexpectedEof.into()) } else { Ok((kind, what)) }
}

/// Tells the island, and waits for what it says until it closes the pipe.
fn ask(pipe: &str, kind: Kind, what: &[u8]) -> Option<Vec<u8>> {
    let mut island = open(pipe)?;
    say(&mut island, kind, what).ok()?;
    let mut answer = Vec::new();
    island.read_to_end(&mut answer).ok()?;
    Some(answer)
}

/// The window that shows a session in the terminal.
pub fn window_of(process: u32) -> Option<isize> {
    let asked = Command::new(std::env::current_exe().ok()?).arg(WINDOW).arg(process.to_string()).creation_flags(NO_WINDOW).output().ok()?;
    String::from_utf8(asked.stdout).ok()?.parse().ok()
}

/// `false` when the app was not started for this.
pub fn run() -> bool {
    let mut arguments = std::env::args_os().skip(1);
    let kind = match arguments.next() {
        Some(argument) if argument == ARGUMENT => Kind::Hook,
        Some(argument) if argument == STATUS => Kind::Status,
        Some(argument) if argument == WINDOW => {
            let process = arguments.next().and_then(|process| process.to_str()?.parse().ok());
            if let Some(window) = process.and_then(win32::console_window) {
                let _ = write!(io::stdout(), "{window}");
            }
            return true;
        }
        _ => return false,
    };
    let mut what = Vec::new();
    if io::stdin().read_to_end(&mut what).is_err() {
        return true;
    }
    // Nobody is left to tell when it fails.
    let print = |what: &[u8]| io::stdout().write_all(what).and_then(|()| io::stdout().flush());
    if arguments.next().is_some_and(|argument| argument == PASS_ON.trim_start()) {
        let _ = print(&what);
    }
    if let Some(answer) = ask(&pipe(), kind, &what) {
        let _ = print(&answer);
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    fn name(of: &str) -> String {
        format!(r"\\.\pipe\dinamic-island-test-{}-{of}", std::process::id())
    }

    #[test]
    fn what_is_said_is_heard_whole_or_not_at_all() {
        let mut said = Vec::new();
        say(&mut said, Kind::Status, b"hello").unwrap();
        assert_eq!(hear(&mut &said[..]).unwrap(), (Kind::Status, b"hello".to_vec()));
        assert!(hear(&mut &said[..said.len() - 1]).is_err());
        assert!(hear(&mut &[1, 255, 255, 255, 255][..]).is_err() && hear(&mut &[9, 0, 0, 0, 0][..]).is_err());
    }

    #[test]
    fn without_the_island_there_is_no_answer() {
        assert_eq!(ask(&name("nobody"), Kind::Hook, b"hello"), None);
    }

    #[test]
    fn the_island_answers_several_at_once() {
        let pipe = name("several");
        let serving = pipe.clone();
        thread::spawn(move || {
            win32::serve_pipe(&serving, |mut caller| {
                thread::spawn(move || {
                    let (_, mut what) = hear(&mut caller).unwrap();
                    what.reverse();
                    caller.answer(&what);
                });
            })
        });
        while open(&pipe).is_none() {
            thread::sleep(TRY_EVERY);
        }
        // Larger than what a pipe holds at once.
        let asking = (0..8u8).map(|n| {
            let pipe = pipe.clone();
            thread::spawn(move || {
                let what = [vec![n], vec![7; 200_000]].concat();
                let answer = ask(&pipe, Kind::Hook, &what).unwrap();
                assert_eq!((answer.len(), answer.last()), (what.len(), Some(&n)));
            })
        });
        for one in asking.collect::<Vec<_>>() {
            one.join().unwrap();
        }
    }

    #[test]
    fn the_island_knows_when_the_hook_is_gone() {
        let pipe = name("gone");
        let serving = pipe.clone();
        let (told, tells) = mpsc::channel();
        thread::spawn(move || {
            win32::serve_pipe(&serving, |mut caller| {
                if hear(&mut caller).is_ok() {
                    let there = !caller.has_left();
                    while !caller.has_left() {
                        thread::sleep(TRY_EVERY);
                    }
                    told.send(there).unwrap();
                }
            })
        });
        let mut island = loop {
            if let Some(island) = open(&pipe) {
                break island;
            }
            thread::sleep(TRY_EVERY);
        };
        say(&mut island, Kind::Hook, b"hello").unwrap();
        thread::sleep(Duration::from_millis(100));
        drop(island);
        assert!(tells.recv_timeout(Duration::from_secs(5)).unwrap());
    }
}
