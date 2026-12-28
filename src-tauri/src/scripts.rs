//! The commands in the `package.json` files of a repo, and the ones the island runs.
//!
//! `repos.rs` holds the running ones; see docs/tabs/github.md#the-computer.

use std::collections::VecDeque;
use std::io::{BufReader, Read};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::{fs, thread};

use serde::Serialize;
use serde_json::Value;

use crate::git::{Failed, Got, NO_WINDOW, Why};
use crate::win32::Job;

/// So many folders under the root of a repo are looked in for a `package.json`.
const DEEP: usize = 2;
const LARGEST: u64 = 1024 * 1024;
/// So much of what a command writes is kept: lines, and letters in one of them.
const LINES: usize = 200;
const LETTERS: usize = 400;

/// A command of a `package.json`; the same as in src/repos/state.ts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Script {
    /// The folder in the repo, such as "apps/web"; empty for its root.
    pub folder: String,
    pub name: String,
    /// What it does.
    pub text: String,
    /// What runs it: `npm`, `pnpm`, `yarn` or `bun`.
    pub with: &'static str,
}

/// Folders that are not the user's own work, or are hidden.
pub fn is_passed_over(name: &str) -> bool {
    name.starts_with('.') || name == "node_modules"
}

/// The names of the folders in a folder, in their order. Links to elsewhere are left out.
pub fn folders_in(folder: &Path) -> Vec<String> {
    let Ok(entries) = fs::read_dir(folder) else { return Vec::new() };
    let is_folder = |entry: &fs::DirEntry| entry.file_type().is_ok_and(|kind| kind.is_dir());
    let mut names = entries.flatten().filter(is_folder).filter_map(|entry| entry.file_name().into_string().ok()).filter(|name| !is_passed_over(name)).collect::<Vec<_>>();
    names.sort_by_key(|name| name.to_lowercase());
    names
}

/// What the folder says it is run with.
fn runner_in(folder: &Path, package: &Value) -> Option<&'static str> {
    let named = package["packageManager"].as_str().and_then(|name| ["pnpm", "yarn", "bun", "npm"].into_iter().find(|one| name.starts_with(&format!("{one}@"))));
    let files = [("pnpm-lock.yaml", "pnpm"), ("yarn.lock", "yarn"), ("bun.lock", "bun"), ("bun.lockb", "bun"), ("package-lock.json", "npm")];
    named.or_else(|| files.into_iter().find(|(file, _)| folder.join(file).is_file()).map(|(_, with)| with))
}

/// All commands of a repo: those of its root first.
pub fn read(repo: &Path) -> Vec<Script> {
    let mut all = Vec::new();
    read_in(repo, "", DEEP, "npm", &mut all);
    all
}

fn read_in(folder: &Path, name: &str, deep: usize, with: &'static str, all: &mut Vec<Script>) {
    let file = folder.join("package.json");
    let is_small = fs::metadata(&file).is_ok_and(|about| about.is_file() && about.len() <= LARGEST);
    let text = if is_small { fs::read_to_string(&file).unwrap_or_default() } else { String::new() };
    let package = serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')).unwrap_or_default();
    // A folder of a repo is run with what its root is, unless it says otherwise.
    let with = runner_in(folder, &package).unwrap_or(with);
    // A name like "--prefix" would be taken for an option.
    let scripts = package["scripts"].as_object().into_iter().flatten().filter(|(script, _)| !script.starts_with('-'));
    all.extend(scripts.filter_map(|(script, text)| Some(Script { folder: name.into(), name: script.clone(), text: text.as_str()?.into(), with })));
    if deep == 0 {
        return;
    }
    for inner in folders_in(folder) {
        // Another repo in this one has a card of its own.
        let path = folder.join(&inner);
        if !path.join(".git").exists() {
            let name = if name.is_empty() { inner } else { format!("{name}/{inner}") };
            read_in(&path, &name, deep - 1, with, all);
        }
    }
}

/// The text without the codes that colour it in a terminal.
fn plain(line: &str) -> String {
    let mut text = String::new();
    let mut letters = line.chars().peekable();
    while let Some(letter) = letters.next() {
        if letter != '\u{1b}' {
            if letter == '\t' || !letter.is_control() {
                text.push(letter);
            }
            continue;
        }
        match letters.next() {
            Some('[') => while letters.next().is_some_and(|letter| !('@'..='~').contains(&letter)) {},
            // A title or a link, up to a bell or the end of the code.
            Some(']') => while letters.next().is_some_and(|letter| letter != '\u{7}' && letter != '\u{1b}') {},
            _ => {}
        }
    }
    text.chars().take(LETTERS).collect()
}

/// The port in an address of this computer, as a server writes it once it listens.
fn port_in(line: &str) -> Option<u16> {
    let hosts = ["://localhost:", "://127.0.0.1:", "://0.0.0.0:", "://[::1]:", "://[::]:"];
    let rest = hosts.iter().find_map(|host| line.split_once(host))?.1;
    let digits = rest.find(|letter: char| !letter.is_ascii_digit()).unwrap_or(rest.len());
    rest[..digits].parse().ok().filter(|port| *port != 0)
}

/// What a command has written, and the port it listens on.
#[derive(Default)]
pub struct Output {
    lines: VecDeque<String>,
    port: Option<u16>,
}

impl Output {
    fn take(&mut self, line: &str) {
        let line = plain(line);
        self.port = self.port.or_else(|| port_in(&line));
        if self.lines.len() == LINES {
            self.lines.pop_front();
        }
        self.lines.push_back(line);
    }

    pub fn port(&self) -> Option<u16> {
        self.port
    }

    pub fn lines(&self) -> Vec<String> {
        self.lines.iter().cloned().collect()
    }
}

/// The program by its full path, so that one of the same name in the repo is not started.
fn find(name: &str) -> Option<PathBuf> {
    let dirs = std::env::var_os("PATH")?;
    std::env::split_paths(&dirs).filter(|dir| dir.is_absolute()).flat_map(|dir| ["exe", "cmd"].map(|ending| dir.join(format!("{name}.{ending}")))).find(|path| path.is_file())
}

/// A command the island has started, with everything it starts itself.
pub struct Started {
    child: Child,
    pub job: Arc<Job>,
    pub output: Arc<Mutex<Output>>,
}

pub fn start(repo: &Path, script: &Script) -> Got<Started> {
    let folder = repo.join(&script.folder);
    if !folder.is_dir() {
        return Err(Why::Gone.into());
    }
    let program = find(script.with).ok_or(Why::NoRunner)?;
    let other = |error: std::io::Error| Failed { why: Why::Other, said: Some(error.to_string()) };
    let job = Job::new(true).map_err(other)?;
    let mut command = Command::new(program);
    command.args(["run", &script.name]).current_dir(folder).env_remove("CLAUDECODE").creation_flags(NO_WINDOW);
    let child = command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(other)?;
    if let Err(error) = job.take(&child) {
        // It would go on after the island.
        let mut child = child;
        let _ = child.kill();
        return Err(other(error));
    }
    Ok(Started { child, job: Arc::new(job), output: Arc::default() })
}

impl Started {
    /// Reads what it writes until it has ended, and gives the code it ended with. `heard`: it listens on a port now.
    pub fn follow(mut self, heard: impl Fn() + Sync) -> Option<i32> {
        let read = |from: &mut dyn Read| {
            let mut line = Vec::new();
            let take = |line: &mut Vec<u8>| {
                let mut output = self.output.lock().unwrap();
                let had = output.port.is_some();
                output.take(&String::from_utf8_lossy(line));
                let has = output.port.is_some();
                drop(output);
                line.clear();
                if has && !had {
                    heard();
                }
            };
            for byte in BufReader::new(from).bytes().map_while(Result::ok) {
                match byte {
                    b'\n' => take(&mut line),
                    // One without an end is cut.
                    _ if line.len() > LETTERS * 8 => {}
                    _ => line.push(byte),
                }
            }
            if !line.is_empty() {
                take(&mut line);
            }
        };
        let (out, err) = (self.child.stdout.take(), self.child.stderr.take());
        thread::scope(|scope| {
            scope.spawn(|| out.map(|mut out| read(&mut out)));
            scope.spawn(|| err.map(|mut err| read(&mut err)));
        });
        self.child.wait().ok().and_then(|status| status.code())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn place(name: &str) -> PathBuf {
        let place = std::env::temp_dir().join(format!("dinamic-island-scripts-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&place);
        fs::create_dir_all(&place).unwrap();
        place
    }

    fn write(place: &Path, file: &str, text: &str) {
        let file = place.join(file);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    #[test]
    fn the_commands_of_a_repo() {
        let place = place("read");
        write(&place, "package.json", r#"{ "scripts": { "dev": "vite", "build": "tsc && vite build", "--prefix": "x", "wrong": 1 } }"#);
        write(&place, "pnpm-lock.yaml", "");
        write(&place, "apps/web/package.json", r#"{ "scripts": { "dev": "next" } }"#);
        write(&place, "api/package.json", r#"{ "packageManager": "yarn@4.1.0", "scripts": { "test": "jest" } }"#);
        write(&place, "node_modules/x/package.json", r#"{ "scripts": { "no": "x" } }"#);
        write(&place, "a/b/c/package.json", r#"{ "scripts": { "deep": "x" } }"#);
        write(&place, "broken/package.json", "{");
        let found = read(&place);
        let all = found.iter().map(|one| (one.folder.as_str(), one.name.as_str(), one.with)).collect::<Vec<_>>();
        assert_eq!(all, [("", "dev", "pnpm"), ("", "build", "pnpm"), ("api", "test", "yarn"), ("apps/web", "dev", "pnpm")]);
        assert_eq!(found[1].text, "tsc && vite build");
        let _ = fs::remove_dir_all(place);
    }

    #[test]
    fn what_a_command_writes() {
        assert_eq!(plain("\u{1b}[32mVITE\u{1b}[39m v8  ready\u{1b}]0;title\u{7}!\r"), "VITE v8  ready!");
        assert_eq!(port_in("  Local:   http://localhost:5173/"), Some(5173));
        assert_eq!((port_in("http://127.0.0.1:80"), port_in("https://ornek.com:443/"), port_in("http://localhost/")), (Some(80), None, None));
        let mut output = Output::default();
        for i in 0..LINES + 5 {
            output.take(&format!("{i} http://localhost:{}", 3000 + i));
        }
        assert_eq!((output.lines().len(), output.lines()[0].as_str(), output.port()), (LINES, "5 http://localhost:3005", Some(3000)));
    }

    #[test]
    fn a_command_runs_and_ends() {
        if find("npm").is_none() {
            eprintln!("skipped: there is no npm on this computer");
            return;
        }
        let place = place("run");
        write(&place, "package.json", r#"{ "scripts": { "fall": "node -e \"console.log('http://localhost:4321'); process.exit(3)\"", "stay": "node -e \"setInterval(() => {}, 1000)\"" } }"#);
        let scripts = read(&place);
        let started = start(&place, &scripts[0]).unwrap();
        let output = started.output.clone();
        let heard = Mutex::new(0);
        assert_eq!(started.follow(|| *heard.lock().unwrap() += 1), Some(3));
        assert_eq!((output.lock().unwrap().port(), *heard.lock().unwrap()), (Some(4321), 1));

        // Ending the job ends the program that `npm` started, too; else its output would stay open.
        let started = start(&place, &scripts[1]).unwrap();
        let job = started.job.clone();
        thread::spawn(move || {
            thread::sleep(std::time::Duration::from_secs(2));
            job.end();
        });
        assert_eq!(started.follow(|| {}), Some(1));
        let _ = fs::remove_dir_all(place);
    }
}
