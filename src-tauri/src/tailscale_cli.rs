//! Asking the Tailscale app's own program, and reading what it says. `tailscale.rs` decides what is asked and when.
//! See docs/tabs/tailscale.md#data.

use std::ffi::OsStr;
use std::io::{self, BufReader, Read};
use std::net::IpAddr;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;

use crate::git::NO_WINDOW;
use crate::github_api::time_of;
use crate::win32::Job;

/// How often a program with a limit is looked at.
const LOOK_EVERY: Duration = Duration::from_millis(20);
/// Bytes of what a program writes that are kept; the rest is read and dropped.
const LONGEST: usize = 16 * 1024 * 1024;
/// The server of Tailscale itself. Others, such as Headscale, have no Serve and Funnel.
const OWN_SERVER: &str = "tailscale.com";

// --- What it says ------------------------------------------------------------------------

/// How a device is reached.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Way {
    Direct,
    Relay,
}

/// A device of the tailnet.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Device {
    pub id: String,
    /// The first part of its MagicDNS name: two devices can have the same host name.
    pub name: String,
    /// The whole MagicDNS name, without the dot at its end.
    pub address: String,
    pub ip: String,
    pub system: String,
    pub user: u64,
    /// Whose it is: an account, or the tags of a device that belongs to nobody.
    pub owner: String,
    pub tagged: bool,
    pub online: bool,
    /// `None` until something was sent to it.
    pub way: Option<Way>,
    /// When it was last there, and when its key ends, in milliseconds since the Unix epoch.
    pub seen: Option<u64>,
    pub expires: Option<u64>,
    /// Traffic can go out through it, and does.
    pub is_exit: bool,
    pub is_used: bool,
    /// Of an exit node, if it says so.
    pub country: Option<String>,
    /// Taildrop can send to it, now or once it is online.
    pub takes_files: bool,
}

/// Whether the Tailscale app is ready.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Phase {
    /// Not read yet.
    #[default]
    Unknown,
    Missing,
    /// It is installed, but its service does not answer.
    Closed,
    SignedOut,
    /// An admin has to let this device in.
    Unapproved,
    Stopped,
    Starting,
    Running,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Status {
    pub phase: Phase,
    /// The name of the tailnet, and what its MagicDNS names end with.
    pub tailnet: String,
    pub domain: String,
    /// The names of the devices can be used as addresses.
    pub names: bool,
    pub own: Option<Device>,
    pub devices: Vec<Device>,
    /// Whether the exit node in use answers; `None` without one.
    pub exit_answers: Option<bool>,
}

fn text(value: &Value) -> String {
    value.as_str().unwrap_or_default().into()
}

fn is_ip4(ip: &str) -> bool {
    ip.parse::<IpAddr>().is_ok_and(|ip| ip.is_ipv4())
}

fn parse_device(value: &Value, users: &Value) -> Option<Device> {
    let ips = value["TailscaleIPs"].as_array()?.iter().filter_map(Value::as_str).collect::<Vec<_>>();
    let ip = ips.iter().find(|ip| is_ip4(ip)).or(ips.first()).filter(|ip| ip.parse::<IpAddr>().is_ok())?;
    let address = text(&value["DNSName"]).trim_end_matches('.').to_string();
    let first = address.split('.').next().filter(|name| !name.is_empty());
    let user = value["UserID"].as_u64().unwrap_or_default();
    let tags = value["Tags"].as_array().into_iter().flatten().filter_map(Value::as_str).collect::<Vec<_>>();
    let says = |name: &str| value[name].as_bool() == Some(true);
    let online = says("Online");
    let has = |name: &str| value[name].as_str().is_some_and(|there| !there.is_empty());
    let way = match online {
        true if has("CurAddr") => Some(Way::Direct),
        true if says("Active") && (has("PeerRelay") || has("Relay")) => Some(Way::Relay),
        _ => None,
    };
    let (country, city) = (text(&value["Location"]["Country"]), text(&value["Location"]["City"]));
    Some(Device {
        id: text(&value["ID"]),
        name: first.map_or_else(|| text(&value["HostName"]), Into::into),
        ip: (*ip).into(),
        system: text(&value["OS"]),
        user,
        owner: if tags.is_empty() { text(&users[user.to_string()]["LoginName"]) } else { tags.join(", ") },
        tagged: !tags.is_empty(),
        online,
        way,
        seen: value["LastSeen"].as_str().and_then(time_of),
        expires: value["KeyExpiry"].as_str().and_then(time_of),
        is_exit: says("ExitNodeOption"),
        is_used: says("ExitNode"),
        country: (!country.is_empty()).then(|| if city.is_empty() { country.clone() } else { format!("{city}, {country}") }),
        // 1: available. 5: it is offline.
        takes_files: matches!(value["TaildropTarget"].as_u64(), Some(1 | 5)),
        address,
    })
}

/// What `status --json` says.
pub fn parse_status(said: &str) -> Option<Status> {
    let all: Value = serde_json::from_str(said).ok()?;
    let phase = match all["BackendState"].as_str()? {
        "Running" => Phase::Running,
        "Starting" => Phase::Starting,
        "NeedsLogin" => Phase::SignedOut,
        "NeedsMachineAuth" => Phase::Unapproved,
        "NoState" => Phase::Unknown,
        _ => Phase::Stopped,
    };
    let users = &all["User"];
    let peers = all["Peer"].as_object().into_iter().flatten();
    let mut devices = peers.filter_map(|(_, peer)| parse_device(peer, users)).collect::<Vec<_>>();
    devices.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.id.cmp(&b.id)));
    let tailnet = &all["CurrentTailnet"];
    let domain = [&tailnet["MagicDNSSuffix"], &all["MagicDNSSuffix"]].into_iter().map(text).find(|name| !name.is_empty()).unwrap_or_default();
    Some(Status {
        phase,
        tailnet: text(&tailnet["Name"]),
        domain: domain.trim_matches('.').into(),
        names: tailnet["MagicDNSEnabled"].as_bool() == Some(true),
        own: parse_device(&all["Self"], users),
        devices,
        exit_answers: all["ExitNodeStatus"]["Online"].as_bool(),
    })
}

/// What `debug prefs` says of the user's choices.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Prefs {
    /// The user wants to be connected.
    pub wanted: bool,
    /// The device chosen as the exit node, also while not connected.
    pub exit: Option<String>,
    pub lan: bool,
    /// The server is Tailscale's own.
    pub own_server: bool,
}

pub fn parse_prefs(said: &str) -> Option<Prefs> {
    let all: Value = serde_json::from_str(said).ok()?;
    let server = text(&all["ControlURL"]);
    let host = server.split("://").nth(1).unwrap_or(&server).split(['/', ':']).next().unwrap_or_default().to_string();
    Some(Prefs {
        wanted: all["WantRunning"].as_bool()?,
        exit: Some(text(&all["ExitNodeID"])).filter(|id| !id.is_empty()),
        lan: all["ExitNodeAllowLANAccess"].as_bool().unwrap_or_default(),
        own_server: host.is_empty() || host == OWN_SERVER || host.ends_with(&format!(".{OWN_SERVER}")),
    })
}

/// An account this computer is signed in to.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Account {
    pub id: String,
    pub name: String,
    pub tailnet: String,
    pub account: String,
    pub current: bool,
}

/// What `switch --list --json` says.
pub fn parse_accounts(said: &str) -> Vec<Account> {
    let all: Value = serde_json::from_str(said).unwrap_or_default();
    let one = |value: &Value| {
        let account = Account {
            id: text(&value["id"]),
            name: text(&value["nickname"]),
            tailnet: text(&value["tailnet"]),
            account: text(&value["account"]),
            current: value["selected"].as_bool() == Some(true),
        };
        (!account.id.is_empty()).then_some(account)
    };
    all.as_array().into_iter().flatten().filter_map(one).collect()
}

/// A port of this computer that others reach.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Share {
    /// On this computer.
    pub port: u16,
    /// Where others find it.
    pub outside: u16,
    pub address: String,
    /// Everyone on the internet, and not only the tailnet.
    pub funnel: bool,
}

/// What `serve status --json` says. Only whole ports are listed: what was set up by hand in another way is left alone.
pub fn parse_shares(said: &str) -> Vec<Share> {
    let all: Value = serde_json::from_str(said).unwrap_or_default();
    let one = |(place, web): (&String, &Value)| {
        let (host, outside) = place.rsplit_once(':')?;
        let outside = outside.parse().ok()?;
        let target = web["Handlers"]["/"]["Proxy"].as_str()?;
        let port = target.trim_end_matches('/').rsplit(':').next()?.parse().ok()?;
        let address = if outside == 443 { format!("https://{host}") } else { format!("https://{host}:{outside}") };
        Some(Share { port, outside, address, funnel: all["AllowFunnel"][place].as_bool() == Some(true) })
    };
    let mut shares = all["Web"].as_object().into_iter().flatten().filter_map(one).collect::<Vec<_>>();
    shares.sort_by_key(|share| (share.port, share.outside));
    shares
}

/// How a ping went: the way of the last answer, and the milliseconds it took.
pub fn parse_ping(said: &str) -> Option<(Way, u32)> {
    let line = said.lines().rfind(|line| line.starts_with("pong from"))?;
    let (way, time) = line.rsplit_once(" via ")?.1.rsplit_once(" in ")?;
    let time = time.trim();
    // "1.234s", "12ms" or "1m2s", of which the last has no use here.
    let took = match time.strip_suffix("ms") {
        Some(time) => time.parse::<f64>().ok()?,
        None => time.strip_suffix('s')?.parse::<f64>().ok()? * 1000.0,
    };
    let is_relay = way.starts_with("DERP") || way.starts_with("peer-relay");
    Some((if is_relay { Way::Relay } else { Way::Direct }, took.round() as u32))
}

/// A file on its way here, as `debug watch-ipn` tells of it.
#[derive(Clone, Debug, PartialEq)]
pub struct Incoming {
    pub name: String,
    pub started: String,
    pub bytes: u64,
    pub done: bool,
    /// Where it went, if the service itself has put it there.
    pub path: Option<PathBuf>,
}

pub fn parse_incoming(files: &[Value]) -> Vec<Incoming> {
    let one = |value: &Value| Incoming {
        name: text(&value["Name"]),
        started: text(&value["Started"]),
        bytes: value["DeclaredSize"].as_u64().or(value["Received"].as_u64()).unwrap_or_default(),
        done: value["Done"].as_bool() == Some(true),
        path: value["FinalPath"].as_str().filter(|path| !path.is_empty()).map(Into::into),
    };
    files.iter().map(one).filter(|file| !file.name.is_empty()).collect()
}

/// The page where the user signs in or allows something. Only a page of its own: a line may name others.
pub fn page_in(line: &str) -> Option<&str> {
    let word = line.split_whitespace().find(|word| word.starts_with("https://") || word.starts_with("http://"))?;
    Some(word.trim_end_matches(['.', ',', ')'])).filter(|page| crate::clipboard::is_link(page))
}

/// How much of a file was sent: "rapor.pdf   54.3%   12.1MB   3.2MB/s".
pub fn percent_in(line: &str) -> Option<u8> {
    let (before, _) = line.rsplit_once('%')?;
    let from = before.rfind(|letter: char| !letter.is_ascii_digit() && letter != '.').map_or(0, |at| at + 1);
    before.get(from..)?.parse::<f64>().ok().filter(|part| (0.0..=100.0).contains(part)).map(|part| part as u8)
}

/// `up` refuses to change one choice and leave others out, and writes the line that it wants: its arguments.
pub fn wanted_line(said: &str) -> Option<Vec<String>> {
    let line = said.lines().map(str::trim).find(|line| line.starts_with("tailscale up ") || line.starts_with("tailscale.exe up "))?;
    let arguments = line.split_whitespace().skip(1).map(|one| one.trim_matches('"').to_string()).collect::<Vec<_>>();
    // Only options: nothing else belongs there.
    arguments[1..].iter().all(|one| one.starts_with("--")).then_some(arguments)
}

/// The line that says why it did not work.
pub fn reason_in(said: &str) -> String {
    let lines = said.lines().map(str::trim).filter(|line| !line.is_empty() && !line.starts_with('#'));
    let line = lines.into_iter().next().unwrap_or_default();
    line.chars().take(200).collect()
}

// --- Asking it ---------------------------------------------------------------------------

/// Where the program is. The path of Windows comes second: an app that was open during the installation does not know it.
pub fn find() -> Option<PathBuf> {
    let usual = ["ProgramFiles", "ProgramW6432"].into_iter().filter_map(std::env::var_os).map(|place| PathBuf::from(place).join("Tailscale"));
    let path = std::env::var_os("PATH").unwrap_or_default();
    let all = usual.chain(std::env::split_paths(&path).filter(|folder| folder.is_absolute())).collect::<Vec<_>>();
    all.into_iter().map(|folder| folder.join("tailscale.exe")).find(|file| file.is_file())
}

/// What it wrote, and whether it was content.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Answer {
    pub done: bool,
    pub out: String,
    pub error: String,
}

impl Answer {
    pub fn told(self) -> Result<String, String> {
        if self.done { Ok(self.out) } else { Err(reason_in(if self.error.trim().is_empty() { &self.out } else { &self.error })) }
    }
}

/// The program while it runs. It ends with the island.
pub struct Asked {
    child: Child,
    pub job: Arc<Job>,
}

impl Asked {
    pub fn new<Part: AsRef<OsStr>>(program: &Path, arguments: &[Part]) -> io::Result<Self> {
        let job = Job::new(true)?;
        let mut command = Command::new(program);
        command.args(arguments).creation_flags(NO_WINDOW).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        let mut child = command.spawn()?;
        if let Err(error) = job.take(&child) {
            // It would go on after the island.
            let _ = child.kill();
            return Err(error);
        }
        Ok(Self { child, job: Arc::new(job) })
    }

    /// For a program that goes on and on.
    pub fn output(&mut self) -> Option<impl Read + use<>> {
        self.child.stdout.take()
    }

    /// Waits until it has ended, for `limit` at most. `heard` gets each line as it comes.
    pub fn answer(mut self, limit: Duration, heard: impl Fn(&str) + Sync) -> Answer {
        let all = [Mutex::new(Vec::<u8>::new()), Mutex::new(Vec::new())];
        let read = |from: &mut dyn Read, all: &Mutex<Vec<u8>>| {
            let mut line = Vec::new();
            for byte in BufReader::new(from).bytes().map_while(Result::ok) {
                let mut all = all.lock().unwrap();
                if all.len() < LONGEST {
                    all.push(byte);
                }
                drop(all);
                // What tells how far it is writes over its own line.
                if matches!(byte, b'\n' | b'\r') {
                    heard(&String::from_utf8_lossy(&std::mem::take(&mut line)));
                } else if line.len() < 4096 {
                    line.push(byte);
                }
            }
            heard(&String::from_utf8_lossy(&line));
        };
        let (out, error) = (self.child.stdout.take(), self.child.stderr.take());
        let end = Instant::now() + limit;
        let status = thread::scope(|scope| {
            scope.spawn(|| out.map(|mut out| read(&mut out, &all[0])));
            scope.spawn(|| error.map(|mut error| read(&mut error, &all[1])));
            loop {
                match self.child.try_wait() {
                    Ok(None) if Instant::now() < end => thread::sleep(LOOK_EVERY),
                    Ok(Some(status)) => break Some(status),
                    _ => {
                        self.job.end();
                        break None;
                    }
                }
            }
        });
        let [out, error] = all.map(|all| String::from_utf8_lossy(&all.into_inner().unwrap()).into_owned());
        Answer { done: status.is_some_and(|status| status.success()), out, error }
    }
}

/// Asks for something short.
pub fn ask<Part: AsRef<OsStr>>(program: &Path, arguments: &[Part], limit: Duration) -> Result<String, String> {
    Asked::new(program, arguments).map_err(|error| error.to_string())?.answer(limit, |_| {}).told()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn peer(more: &Value) -> Value {
        let mut all = json!({ "ID": "n1", "HostName": "localhost", "DNSName": "prod-web.sirket.ts.net.", "OS": "linux", "UserID": 7,
            "TailscaleIPs": ["fd7a::1", "100.101.12.4"], "CurAddr": "", "Relay": "fra", "LastSeen": "0001-01-01T00:00:00Z", "Online": true,
            "ExitNode": false, "ExitNodeOption": false, "Active": false, "TaildropTarget": 9 });
        all.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        all
    }

    fn device(more: &Value) -> Device {
        parse_device(&peer(more), &json!({ "7": { "LoginName": "deniz@sirket.com" } })).unwrap()
    }

    #[test]
    fn a_device() {
        let plain = device(&json!({}));
        assert_eq!((plain.name.as_str(), plain.address.as_str(), plain.ip.as_str()), ("prod-web", "prod-web.sirket.ts.net", "100.101.12.4"));
        assert_eq!((plain.owner.as_str(), plain.tagged, plain.seen, plain.expires, plain.takes_files), ("deniz@sirket.com", false, None, None, false));
        let tagged = device(&json!({ "Tags": ["tag:server"], "TaildropTarget": 5, "KeyExpiry": "2026-12-20T18:48:46Z" }));
        assert_eq!((tagged.owner.as_str(), tagged.tagged, tagged.takes_files, tagged.expires), ("tag:server", true, true, Some(1_797_792_526_000)));
        assert_eq!(device(&json!({ "DNSName": "" })).name, "localhost");
        assert!(parse_device(&peer(&json!({ "TailscaleIPs": null })), &Value::Null).is_none());
    }

    #[test]
    fn the_way_to_a_device() {
        assert_eq!(device(&json!({})).way, None);
        assert_eq!(device(&json!({ "CurAddr": "1.2.3.4:41641", "Active": true })).way, Some(Way::Direct));
        assert_eq!(device(&json!({ "Active": true })).way, Some(Way::Relay));
        assert_eq!(device(&json!({ "Active": true, "Online": false })).way, None);
    }

    #[test]
    fn the_country_of_an_exit_node() {
        assert_eq!(device(&json!({ "Location": { "Country": "Germany", "City": "Frankfurt" } })).country.as_deref(), Some("Frankfurt, Germany"));
        assert_eq!(device(&json!({ "Location": { "Country": "Germany" } })).country.as_deref(), Some("Germany"));
        assert_eq!(device(&json!({})).country, None);
    }

    #[test]
    fn the_whole_status() {
        let said = json!({ "BackendState": "Running", "MagicDNSSuffix": "sirket.ts.net", "CurrentTailnet": { "Name": "sirket.com", "MagicDNSSuffix": "sirket.ts.net" },
            "Self": peer(&json!({ "DNSName": "deniz-pc.sirket.ts.net." })), "ExitNodeStatus": { "Online": false },
            "Peer": { "b": peer(&json!({})), "a": peer(&json!({ "DNSName": "a.sirket.ts.net." })) }, "User": {} });
        let status = parse_status(&said.to_string()).unwrap();
        assert_eq!((status.phase, status.tailnet.as_str(), status.domain.as_str()), (Phase::Running, "sirket.com", "sirket.ts.net"));
        assert_eq!(status.devices.iter().map(|one| one.name.as_str()).collect::<Vec<_>>(), ["a", "prod-web"]);
        assert_eq!((status.own.unwrap().name.as_str(), status.exit_answers), ("deniz-pc", Some(false)));
        let bare = parse_status(r#"{ "BackendState": "NeedsLogin", "Self": null, "Peer": null }"#).unwrap();
        assert_eq!((bare.phase, bare.own, bare.devices.len(), bare.exit_answers), (Phase::SignedOut, None, 0, None));
        assert!(parse_status("failed to connect to local Tailscale service").is_none());
    }

    #[test]
    fn the_choices_of_the_user() {
        let prefs = |server: &str| parse_prefs(&json!({ "ControlURL": server, "WantRunning": true, "ExitNodeID": "n1", "ExitNodeAllowLANAccess": true }).to_string()).unwrap();
        assert_eq!(prefs("https://controlplane.tailscale.com"), Prefs { wanted: true, exit: Some("n1".into()), lan: true, own_server: true });
        assert!(!prefs("https://headscale.ornek.com").own_server);
        assert!(!prefs("https://nottailscale.com").own_server);
        assert!(prefs("").own_server);
    }

    #[test]
    fn the_accounts() {
        let said = r#"[{ "id": "a1", "nickname": "sirket", "tailnet": "sirket.com", "account": "deniz@sirket.com", "selected": true }, { "nickname": "x" }]"#;
        let accounts = parse_accounts(said);
        assert_eq!((accounts.len(), accounts[0].account.as_str(), accounts[0].current), (1, "deniz@sirket.com", true));
        assert!(parse_accounts("not json").is_empty());
    }

    #[test]
    fn the_shared_ports() {
        let said = json!({ "TCP": { "443": { "HTTPS": true } }, "AllowFunnel": { "deniz-pc.sirket.ts.net:8443": true }, "Web": {
            "deniz-pc.sirket.ts.net:443": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:5173" } } },
            "deniz-pc.sirket.ts.net:8443": { "Handlers": { "/": { "Proxy": "http://127.0.0.1:3000/" } } },
            "deniz-pc.sirket.ts.net:9000": { "Handlers": { "/": { "Path": "C:\\web" } } } } });
        let shares = parse_shares(&said.to_string());
        assert_eq!(shares.iter().map(|one| (one.port, one.outside, one.funnel, one.address.as_str())).collect::<Vec<_>>(), [
            (3000, 8443, true, "https://deniz-pc.sirket.ts.net:8443"),
            (5173, 443, false, "https://deniz-pc.sirket.ts.net"),
        ]);
        assert!(parse_shares("{}").is_empty());
    }

    #[test]
    fn a_ping() {
        assert_eq!(parse_ping("pong from prod-web (100.101.12.4) via DERP(fra) in 32ms\npong from prod-web (100.101.12.4) via 1.2.3.4:41641 in 12ms\n"), Some((Way::Direct, 12)));
        assert_eq!(parse_ping("pong from prod-web (100.101.12.4) via DERP(fra) in 1.2s\ndirect connection not established"), Some((Way::Relay, 1200)));
        assert_eq!(parse_ping("pong from a (100.1.1.1) via peer-relay(1.2.3.4:5:vni:1) in 8ms"), Some((Way::Relay, 8)));
        assert_eq!(parse_ping("ping \"100.101.12.4\" timed out\nno reply"), None);
    }

    #[test]
    fn the_files_on_their_way() {
        let told = [json!({ "Name": "rapor.pdf", "Started": "s", "DeclaredSize": 10, "Received": 4 }), json!({ "Name": "a.zip", "Started": "t", "DeclaredSize": 5, "Done": true }), json!({})];
        let files = parse_incoming(&told);
        assert_eq!(files.iter().map(|one| (one.name.as_str(), one.bytes, one.done)).collect::<Vec<_>>(), [("rapor.pdf", 10, false), ("a.zip", 5, true)]);
    }

    #[test]
    fn what_stands_in_a_line() {
        assert_eq!(page_in("\thttps://login.tailscale.com/a/12ab"), Some("https://login.tailscale.com/a/12ab"));
        assert_eq!(page_in("To authenticate, visit:"), None);
        assert_eq!(percent_in("rapor.pdf       54.3%   12.1MB  3.2MB/s"), Some(54));
        assert_eq!((percent_in("100.0% "), percent_in("rapor.pdf"), percent_in("%")), (Some(100), None, None));
        assert_eq!(reason_in("\n# Health\n  access denied: not allowed\nmore"), "access denied: not allowed");
    }

    #[test]
    fn the_line_that_up_wants() {
        let said = "Error: changing settings via 'tailscale up' requires mentioning all\nnon-default flags. To proceed, either re-run your command with --reset or\nuse the command below:\n\n\ttailscale up --force-reauth --exit-node=100.1.1.1 --unattended\n";
        assert_eq!(wanted_line(said).unwrap(), ["up", "--force-reauth", "--exit-node=100.1.1.1", "--unattended"]);
        assert!(wanted_line("tailscale up now").is_none());
    }

    #[test]
    fn a_program_answers_or_is_ended() {
        let shell = PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join(r"System32\cmd.exe");
        let lines = Mutex::new(Vec::new());
        let answer = Asked::new(&shell, &["/c", "echo one& echo two 1>&2& exit 3"]).unwrap().answer(Duration::from_secs(20), |line| lines.lock().unwrap().push(line.trim().to_string()));
        assert_eq!((answer.done, answer.out.trim(), answer.error.trim()), (false, "one", "two"));
        assert!(lines.lock().unwrap().contains(&"two".to_string()));
        assert_eq!(answer.told(), Err("two".into()));
        let began = Instant::now();
        assert!(ask(&shell, &["/c", "ping -n 30 127.0.0.1"], Duration::from_millis(300)).is_err());
        assert!(began.elapsed() < Duration::from_secs(10));
    }

    #[test]
    #[ignore = "asks the Tailscale app of this computer; it changes nothing"]
    fn the_app_of_this_computer() {
        let program = find().unwrap();
        let limit = Duration::from_secs(10);
        let status = parse_status(&ask(&program, &["status", "--json"], limit).unwrap()).unwrap();
        println!("{:?}, {} devices, {} online, names {}", status.phase, status.devices.len(), status.devices.iter().filter(|one| one.online).count(), status.names);
        let prefs = parse_prefs(&ask(&program, &["debug", "prefs"], limit).unwrap()).unwrap();
        println!("wanted {}, exit {}, own server {}", prefs.wanted, prefs.exit.is_some(), prefs.own_server);
        println!("{} accounts", parse_accounts(&ask(&program, &["switch", "--list", "--json"], limit).unwrap()).len());
        println!("{} shares", parse_shares(&ask(&program, &["serve", "status", "--json"], limit).unwrap()).len());
    }
}
