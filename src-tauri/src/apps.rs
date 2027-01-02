//! Which apps run and what each of them takes: the processes Windows lists, put together the way a person sees them.
//!
//! `system.rs` asks for them; see docs/tabs/system.md#apps.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::time::Instant;

use serde::Serialize;

use crate::win32::{self, AppWindow, Process};

/// Between 1601, where Windows begins to count, and 1970, in milliseconds.
const WINDOWS_ERA: u64 = 11_644_473_600_000;
/// Windows gives ports from here on to whoever asks for any. What listens at one of them is no server someone started.
const FIRST_PASSING_PORT: u16 = 49_152;
/// Draws the pages of other apps, and belongs to the one that started it.
const WEBVIEW: &str = "msedgewebview2.exe";
const BROWSERS: [&str; 9] = ["chrome", "msedge", "firefox", "brave", "opera", "vivaldi", "arc", "zen", "chromium"];
const EDITORS: [&str; 14] = [
    "code", "cursor", "windsurf", "devenv", "idea64", "webstorm64", "rider64", "pycharm64", "phpstorm64", "clion64", "studio64", "sublime_text", "notepad++", "zed",
];
/// They run the programs of others, so each server among them is a row of its own.
const RUNNERS: [&str; 11] = ["node", "bun", "deno", "python", "pythonw", "java", "javaw", "php", "ruby", "dotnet", "py"];
/// What a server is known by, after the package its program comes from.
const SERVERS: [(&str, &str); 13] = [
    ("@expo", "Metro"),
    ("expo", "Metro"),
    ("metro", "Metro"),
    ("react-native", "Metro"),
    ("@react-native-community", "Metro"),
    ("vite", "Vite"),
    ("next", "Next.js"),
    ("nuxt", "Nuxt"),
    ("@angular", "Angular"),
    ("astro", "Astro"),
    ("webpack", "webpack"),
    ("webpack-cli", "webpack"),
    ("webpack-dev-server", "webpack"),
];
/// Where packages lie that belong to no project.
const NO_PROJECT: [&str; 3] = ["npm", "nodejs", "global"];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    Browser,
    Editor,
    Other,
}

/// One row of the list; the same as in src/system/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct App {
    pub id: String,
    pub name: String,
    pub kind: Kind,
    /// What the server is, such as "Vite".
    pub tag: Option<String>,
    pub project: Option<String>,
    pub port: Option<u16>,
    /// It has a window.
    pub seen: bool,
    /// It belongs to Windows.
    pub own: bool,
    /// The island may close it.
    pub closable: bool,
    pub processes: usize,
    /// In bytes, as the next ones.
    pub memory: u64,
    pub largest: u64,
    /// Read and written in a second.
    pub moving: u64,
    /// In percent of the whole computer.
    pub processor: f64,
    pub graphics: f64,
    /// In milliseconds since the Unix epoch.
    pub started: u64,
    pub path: Option<PathBuf>,
    /// One of its windows does not answer.
    #[serde(skip)]
    pub hung: bool,
    #[serde(skip)]
    pub windows: Vec<isize>,
    /// Its processes, each with when it started.
    #[serde(skip)]
    pub ids: Vec<(u32, u64)>,
}

/// What does not change while a process runs.
#[derive(Clone, Debug, Default)]
struct Program {
    path: Option<String>,
    /// What it calls itself.
    name: Option<String>,
    /// Only asked for where it tells which project it is.
    line: Option<String>,
    endable: bool,
}

/// A process with what it takes now.
struct One {
    process: Process,
    program: Program,
    processor: f64,
    moving: u64,
}

fn stem(file: &str) -> &str {
    file.rsplit('\\').next().and_then(|name| name.get(..name.len().checked_sub(4)?).filter(|_| name.to_lowercase().ends_with(".exe"))).unwrap_or(file)
}

fn is_runner(file: &str) -> bool {
    RUNNERS.contains(&stem(file).to_lowercase().as_str())
}

/// The arguments of a command line, without their quotes.
fn arguments(line: &str) -> Vec<String> {
    let (mut all, mut one, mut quoted) = (Vec::new(), String::new(), false);
    for letter in line.chars() {
        match letter {
            '"' => quoted = !quoted,
            ' ' if !quoted => all.extend(Some(std::mem::take(&mut one)).filter(|one| !one.is_empty())),
            _ => one.push(letter),
        }
    }
    all.extend(Some(one).filter(|one| !one.is_empty()));
    all
}

/// The project a command line is about, and what kind of server it starts.
fn project_of(line: &str) -> (Option<String>, Option<String>) {
    for argument in arguments(line).iter().skip(1) {
        let path = argument.replace('/', "\\");
        let parts = path.split('\\').filter(|part| !part.is_empty()).collect::<Vec<_>>();
        if let Some(at) = parts.iter().position(|part| *part == "node_modules") {
            let project = at.checked_sub(1).map(|at| parts[at]).filter(|name| !NO_PROJECT.contains(name) && !name.ends_with(':'));
            let package = parts[at + 1..].iter().find(|part| ![".bin", "..", "."].contains(*part));
            let tag = SERVERS.iter().find(|(name, _)| package == Some(name)).map(|(_, tag)| (*tag).into());
            return (project.map(Into::into), tag);
        }
        let is_script = [".js", ".mjs", ".cjs", ".ts", ".py", ".rb", ".php", ".jar", ".dll"].iter().any(|ending| path.ends_with(ending));
        if is_script && Path::new(&path).is_absolute() {
            return (parts.iter().rev().nth(1).filter(|name| !name.ends_with(':')).map(|name| (*name).into()), None);
        }
    }
    (None, None)
}

/// Whether a program is a part of Windows. `folder`: where Windows is, in small letters.
fn is_own(path: Option<&str>, folder: &str) -> bool {
    let Some(path) = path.map(str::to_lowercase) else { return true };
    path.strip_prefix(folder).is_some_and(|rest| rest.starts_with('\\')) || path.contains(r"\programdata\microsoft\windows defender\")
}

/// The process whose app this one belongs to: itself, unless it draws the page of another.
fn main_of(id: u32, by_id: &HashMap<u32, &One>) -> u32 {
    let mut at = id;
    // Never more steps than there are processes.
    for _ in 0..by_id.len() {
        let Some(one) = by_id.get(&at).filter(|one| one.process.name.to_lowercase() == WEBVIEW) else { return at };
        // The number of one that has ended may belong to a later one by now.
        let Some(parent) = by_id.get(&one.process.parent).filter(|parent| parent.process.started <= one.process.started) else { return at };
        at = parent.process.id;
    }
    at
}

/// Puts the processes together. `island`: its own process, which is not closed from here.
fn group(all: &[One], windows: &[AppWindow], ports: &[(u32, u16)], graphics: &HashMap<u32, f64>, folder: &str, island: u32) -> Vec<App> {
    let by_id = all.iter().map(|one| (one.process.id, one)).collect::<HashMap<_, _>>();
    let mut served = HashMap::<u32, u16>::new();
    for (id, port) in ports.iter().filter(|(_, port)| *port < FIRST_PASSING_PORT) {
        served.entry(*id).and_modify(|first| *first = (*first).min(*port)).or_insert(*port);
    }
    let mut order = Vec::<String>::new();
    let mut members = HashMap::<String, Vec<&One>>::new();
    for one in all {
        let main = by_id[&main_of(one.process.id, &by_id)];
        let mut id = main.program.path.as_ref().unwrap_or(&main.process.name).to_lowercase();
        if is_runner(&main.process.name) && served.contains_key(&main.process.id) {
            id = format!("{id}|{}", main.process.id);
        }
        members.entry(id.clone()).or_insert_with(|| (order.push(id), Vec::new()).1).push(one);
    }
    let app_of = |id: String| {
        let ones = &members[&id];
        // A page of the app has another file than the app.
        let main = ones.iter().find(|one| main_of(one.process.id, &by_id) == one.process.id).unwrap_or(&ones[0]);
        let has = |window: &&AppWindow| ones.iter().any(|one| one.process.id == window.process);
        let mine = windows.iter().filter(has).collect::<Vec<_>>();
        let shows = |one: &&&One| mine.iter().any(|window| window.process == one.process.id);
        let own = is_own(main.program.path.as_deref(), folder);
        let endable = if mine.is_empty() { ones.iter().any(|one| one.program.endable) } else { ones.iter().filter(shows).all(|one| one.program.endable) };
        let file = stem(&main.process.name);
        let small = file.to_lowercase();
        let runs = is_runner(&main.process.name);
        let port = ones.iter().filter_map(|one| served.get(&one.process.id)).min().copied().filter(|_| !own);
        let (project, tag) = main.program.line.as_deref().filter(|_| port.is_some()).map(project_of).unwrap_or_default();
        let started = ones.iter().filter(shows).map(|one| one.process.started).min().or_else(|| ones.iter().map(|one| one.process.started).min());
        App {
            name: main.program.name.clone().filter(|_| !runs && !own).unwrap_or_else(|| file.into()),
            kind: if BROWSERS.contains(&small.as_str()) { Kind::Browser } else if EDITORS.contains(&small.as_str()) { Kind::Editor } else { Kind::Other },
            tag,
            project,
            port,
            seen: !mine.is_empty(),
            own,
            closable: !own && endable && !ones.iter().any(|one| one.process.id == island),
            processes: ones.len(),
            memory: ones.iter().map(|one| one.process.memory).sum(),
            largest: ones.iter().map(|one| one.process.memory).max().unwrap_or(0),
            moving: ones.iter().map(|one| one.moving).sum(),
            processor: ones.iter().map(|one| one.processor).sum::<f64>().min(100.0),
            graphics: ones.iter().filter_map(|one| graphics.get(&one.process.id)).fold(0.0, |all, one| all + one).min(100.0),
            started: (started.unwrap_or(0) / 10_000).saturating_sub(WINDOWS_ERA),
            path: main.program.path.as_ref().map(PathBuf::from),
            hung: mine.iter().any(|window| window.hung),
            windows: mine.iter().map(|window| window.id).collect(),
            ids: ones.iter().map(|one| (one.process.id, one.process.started)).collect(),
            id,
        }
    };
    order.into_iter().map(app_of).collect()
}

/// A server someone started for a project, by the port it listens at.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Server {
    pub port: u16,
    /// What it is, such as "Vite", or the program that runs it.
    pub name: String,
    pub project: Option<String>,
}

fn servers_of(apps: Vec<App>) -> Vec<Server> {
    // Only those have a row of their own by their process.
    let mut servers = apps.into_iter().filter(|app| app.id.contains('|')).filter_map(|app| Some(Server { port: app.port?, name: app.tag.unwrap_or(app.name), project: app.project })).collect::<Vec<_>>();
    servers.sort_by_key(|server| server.port);
    servers.dedup_by_key(|server| server.port);
    servers
}

/// The servers that run now.
pub fn servers() -> Vec<Server> {
    servers_of(Reader::new().read(&HashMap::new()))
}

/// Reads the apps again and again, and remembers what it need not ask twice.
pub struct Reader {
    programs: HashMap<(u32, u64), Program>,
    /// What each process had done at the last reading, and when that was.
    before: HashMap<(u32, u64), (u64, u64)>,
    at: Instant,
    /// Where Windows is, in small letters.
    folder: String,
}

impl Reader {
    pub fn new() -> Self {
        let folder = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into()).to_lowercase();
        Self { programs: HashMap::new(), before: HashMap::new(), at: Instant::now(), folder }
    }

    /// The first reading tells nothing of the processor and the disk: they are compared with the reading before.
    pub fn read(&mut self, graphics: &HashMap<u32, f64>) -> Vec<App> {
        let processes = win32::processes();
        let now = Instant::now();
        let seconds = now.duration_since(self.at).as_secs_f64().max(0.001);
        self.at = now;
        self.know(&processes);
        let processors = std::thread::available_parallelism().map_or(1, usize::from) as f64;
        let before = std::mem::take(&mut self.before);
        let ones = processes.into_iter().map(|process| {
            let key = (process.id, process.started);
            let (worked, moved) = before.get(&key).map_or((0, 0), |(worked, moved)| (process.worked.saturating_sub(*worked), process.moved.saturating_sub(*moved)));
            self.before.insert(key, (process.worked, process.moved));
            One {
                processor: worked as f64 / 10_000_000.0 / seconds / processors * 100.0,
                moving: (moved as f64 / seconds) as u64,
                program: self.programs.get(&key).cloned().unwrap_or_default(),
                process,
            }
        });
        let ones = ones.collect::<Vec<_>>();
        group(&ones, &win32::app_windows(), &win32::listeners(), graphics, &self.folder, std::process::id())
    }

    fn know(&mut self, processes: &[Process]) {
        let there = processes.iter().map(|process| (process.id, process.started)).collect::<HashSet<_>>();
        self.programs.retain(|key, _| there.contains(key));
        let new = processes.iter().filter(|process| !self.programs.contains_key(&(process.id, process.started))).collect::<Vec<_>>();
        let paths = win32::program_paths(&new.iter().map(|process| process.id).collect::<Vec<_>>());
        // Many processes are of one file.
        let mut names = HashMap::<String, Option<String>>::new();
        for (process, path) in new.into_iter().zip(paths) {
            let name = path.as_ref().and_then(|path| names.entry(path.clone()).or_insert_with(|| win32::description(path)).clone());
            let line = is_runner(&process.name).then(|| win32::command_line(process.id)).flatten();
            self.programs.insert((process.id, process.started), Program { path, name, line, endable: win32::can_end(process.id) });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MB: u64 = 1024 * 1024;

    fn one(id: u32, parent: u32, path: &str, name: &str, memory: u64) -> One {
        let file = path.rsplit('\\').next().unwrap();
        One {
            process: Process { id, parent, name: file.into(), started: u64::from(id), memory: memory * MB, ..Process::default() },
            program: Program { path: path.contains('\\').then(|| path.into()), name: Some(name.into()), line: None, endable: true },
            processor: 1.0,
            moving: 0,
        }
    }

    fn put(all: &[One], windows: &[AppWindow], ports: &[(u32, u16)]) -> Vec<App> {
        group(all, windows, ports, &HashMap::new(), r"c:\windows", 1)
    }

    const CHROME: &str = r"C:\Program Files\Google\Chrome\chrome.exe";
    const NODE: &str = r"C:\Program Files\nodejs\node.exe";

    #[test]
    fn the_processes_of_one_program_are_one_app() {
        let all = [one(10, 2, CHROME, "Google Chrome", 100), one(11, 10, CHROME, "Google Chrome", 300)];
        let apps = put(&all, &[AppWindow { id: 5, process: 10, hung: true }], &[]);
        assert_eq!(apps.len(), 1);
        let app = &apps[0];
        assert_eq!((app.name.as_str(), app.kind, app.processes), ("Google Chrome", Kind::Browser, 2));
        assert_eq!((app.memory, app.largest, app.processor), (400 * MB, 300 * MB, 2.0));
        assert_eq!((app.seen, app.hung, app.closable, &app.windows), (true, true, true, &vec![5]));
        assert_eq!(app.ids, [(10, 10), (11, 11)]);
    }

    #[test]
    fn a_page_belongs_to_the_app_that_shows_it() {
        let webview = r"C:\Program Files (x86)\Microsoft\EdgeWebView\msedgewebview2.exe";
        let all = [
            one(30, 20, webview, "WebView2", 50),
            one(31, 30, webview, "WebView2", 60),
            one(20, 2, r"C:\Apps\mail.exe", "Mail", 10),
            // The number of its parent belongs to a later process by now.
            one(40, 50, webview, "WebView2", 5),
            one(50, 2, r"C:\Apps\late.exe", "Late", 1),
        ];
        let apps = put(&all, &[], &[]);
        let mail = apps.iter().find(|app| app.name == "Mail").unwrap();
        assert_eq!((mail.processes, mail.memory), (3, 120 * MB));
        assert_eq!(apps.iter().find(|app| app.name == "WebView2").unwrap().processes, 1);
        assert_eq!(apps.iter().find(|app| app.name == "Late").unwrap().processes, 1);
    }

    #[test]
    fn a_server_is_a_row_of_its_own_with_its_project() {
        let mut metro = one(10, 2, NODE, "Node.js JavaScript Runtime", 100);
        metro.program.line = Some(r#""C:\Program Files\nodejs\node.exe" "C:\work\eas-app\node_modules\.bin\\..\expo\bin\cli" start"#.into());
        let all = [metro, one(11, 2, NODE, "Node.js JavaScript Runtime", 20), one(12, 2, NODE, "Node.js JavaScript Runtime", 30)];
        let apps = put(&all, &[], &[(10, 8082), (10, 8081), (12, 50_000)]);
        assert_eq!(apps.len(), 2);
        assert_eq!((apps[0].name.as_str(), apps[0].tag.as_deref(), apps[0].project.as_deref(), apps[0].port), ("node", Some("Metro"), Some("eas-app"), Some(8081)));
        // A port that Windows gave away by itself is nothing to tell.
        assert_eq!((apps[1].name.as_str(), apps[1].port, apps[1].processes), ("node", None, 2));
    }

    #[test]
    fn the_servers_are_listed_by_their_ports() {
        let server = |id: u32, project: &str| {
            let mut server = one(id, 2, NODE, "Node.js JavaScript Runtime", 20);
            server.program.line = Some(format!(r"node.exe C:\work\{project}\node_modules\vite\bin\vite.js"));
            server
        };
        let all = [server(10, "site"), server(11, "shop"), one(12, 2, CHROME, "Google Chrome", 100)];
        let servers = servers_of(put(&all, &[], &[(10, 5174), (11, 3000), (12, 9222)]));
        // A program that is no server is not offered, though it listens too.
        assert_eq!(servers.iter().map(|server| (server.port, server.name.as_str(), server.project.as_deref())).collect::<Vec<_>>(), [
            (3000, "Vite", Some("shop")),
            (5174, "Vite", Some("site")),
        ]);
    }

    #[test]
    fn what_belongs_to_windows_and_the_island_itself_stay() {
        let all = [
            one(1, 0, r"C:\Apps\knoll.exe", "Knoll", 1),
            one(4, 0, "System", "", 1),
            one(5, 4, r"C:\Windows\System32\svchost.exe", "Host Process", 1),
            one(6, 4, r"C:\ProgramData\Microsoft\Windows Defender\Platform\4\MsMpEng.exe", "Antimalware Service", 1),
            one(7, 4, r"C:\WindowsTools\tool.exe", "Tool", 1),
        ];
        let apps = put(&all, &[], &[(5, 135)]);
        assert_eq!(apps.iter().map(|app| (app.name.as_str(), app.own, app.closable)).collect::<Vec<_>>(), [
            ("Knoll", false, false),
            ("System", true, false),
            ("svchost", true, false),
            ("MsMpEng", true, false),
            ("Tool", false, true),
        ]);
        assert_eq!(apps[2].port, None);
    }

    #[test]
    fn an_app_of_an_administrator_cannot_be_closed() {
        let mut above = one(10, 2, r"C:\Apps\admin.exe", "Admin", 1);
        above.program.endable = false;
        assert!(!put(&[above], &[AppWindow { id: 5, process: 10, hung: false }], &[])[0].closable);
    }

    #[test]
    fn a_command_line_names_its_project() {
        let of = |line: &str| project_of(&format!("node.exe {line}"));
        let is = |project: Option<&str>, tag: Option<&str>| (project.map(String::from), tag.map(String::from));
        assert_eq!(of(r"C:\work\site\node_modules\vite\bin\vite.js --host"), is(Some("site"), Some("Vite")));
        assert_eq!(of("C:/work/shop/node_modules/next/dist/server/lib/start-server.js"), is(Some("shop"), Some("Next.js")));
        assert_eq!(of(r"C:\Users\deniz\AppData\Roaming\npm\node_modules\serve\build\main.js"), is(None, None));
        assert_eq!(of(r#""C:\my work\api\server.js""#), is(Some("api"), None));
        assert_eq!(of("server.js"), is(None, None));
        assert_eq!(of(r"C:\server.js"), is(None, None));
    }

    /// Reads this computer, so it only says what is true of every one.
    #[test]
    fn the_apps_of_this_computer_can_be_read() {
        let mut reader = Reader::new();
        reader.read(&HashMap::new());
        let apps = reader.read(&HashMap::new());
        let me = apps.iter().find(|app| app.ids.iter().any(|(id, _)| *id == std::process::id())).unwrap();
        assert!(me.memory > 0 && me.path.as_ref().is_some_and(|path| path.is_file()) && !me.closable);
        assert!(me.started > 1_700_000_000_000);
        assert!(apps.iter().any(|app| app.own && !app.closable));
    }
}
