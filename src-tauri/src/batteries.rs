//! The batteries the home page shows: the computer's, and those of the Bluetooth devices that are connected.
//! `win32.rs` reads them; `devices_in` decides which entries of Windows make one device.
//!
//! Windows tells of the computer's own battery. The devices are read when the home page asks, which it does only
//! while it can be seen.

use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::signals::Battery;
use crate::win32;

/// The service through which a headset takes calls; its entry carries the headset's charge.
const HANDS_FREE: &str = "{0000111E-";
/// How the id of a device's own entry goes on after its first part.
const ITSELF: &str = "\\DEV_";

/// What Windows keeps for one device, or for one service of it.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Entry {
    pub id: String,
    /// The same for every entry of one device; empty when Windows does not say.
    pub container: String,
    pub name: String,
    /// Such as "Input.Mouse".
    pub category: String,
    /// Kept by Windows after the device is gone.
    pub percent: Option<u8>,
    pub connected: bool,
}

/// In the order they are shown.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Headphones,
    Mouse,
    Other,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Device {
    pub kind: Kind,
    pub name: String,
    pub percent: u8,
}

/// The same as in src/batteries/state.ts.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Batteries {
    /// `None` on a computer without one.
    pub computer: Option<Battery>,
    pub devices: Vec<Device>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    Read,
}

/// The devices that are connected and whose charge is known.
pub fn devices_in(entries: &[Entry]) -> Vec<Device> {
    let key = |entry: &Entry| if entry.container.is_empty() { entry.id.clone() } else { entry.container.clone() };
    let mut keys: Vec<String> = entries.iter().map(key).collect();
    keys.sort();
    keys.dedup();
    let mut devices: Vec<Device> = keys
        .iter()
        .filter_map(|wanted| {
            let own: Vec<&Entry> = entries.iter().filter(|entry| key(entry) == *wanted).collect();
            if !own.iter().any(|entry| entry.connected) {
                return None;
            }
            let percent = own.iter().find_map(|entry| entry.percent)?.min(100);
            // Windows writes them in capitals or not.
            let has = |entry: &Entry, part: &str| entry.id.to_uppercase().contains(part);
            let is = |part: &str| own.iter().any(|entry| entry.category.contains(part));
            let kind = if is("Mouse") {
                Kind::Mouse
            } else if is("Headphone") || is("Headset") || own.iter().any(|entry| has(entry, HANDS_FREE)) {
                Kind::Headphones
            } else {
                Kind::Other
            };
            // The device's own entry has its plain name; those of its services add to it.
            let named = own.iter().find(|entry| has(entry, ITSELF)).or(own.first())?;
            Some(Device { kind, name: named.name.clone(), percent })
        })
        .collect();
    devices.sort_by(|a, b| (a.kind, &a.name).cmp(&(b.kind, &b.name)));
    devices
}

pub struct Keeper {
    batteries: Mutex<Batteries>,
}

impl Keeper {
    pub fn new() -> Self {
        Self { batteries: Mutex::new(Batteries { computer: win32::battery(), devices: Vec::new() }) }
    }

    pub fn batteries(&self) -> Batteries {
        self.batteries.lock().unwrap().clone()
    }

    fn change(&self, app: &AppHandle, change: impl FnOnce(&mut Batteries)) {
        let mut batteries = self.batteries.lock().unwrap();
        let before = batteries.clone();
        change(&mut batteries);
        if *batteries != before {
            let _ = app.emit("island://batteries", &*batteries);
        }
    }

    /// Windows told of the computer's battery.
    pub fn computer(&self, app: &AppHandle, battery: Option<Battery>) {
        self.change(app, |batteries| batteries.computer = battery);
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        match action {
            Action::Read => {
                let devices = devices_in(&win32::bluetooth_entries());
                self.change(app, |batteries| batteries.devices = devices);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, container: &str, name: &str) -> Entry {
        Entry { id: id.into(), container: container.into(), name: name.into(), ..Entry::default() }
    }

    /// A headset as Windows keeps it: the connection on its own entry, the charge on that of a service.
    fn headset(connected: bool) -> Vec<Entry> {
        vec![
            Entry { percent: Some(60), ..entry("BTHENUM\\{0000111e-0000-1000-8000-00805F9B34FB}\\1", "a", "Buds Hands-Free AG") },
            Entry { connected, ..entry("BTHENUM\\Dev_01\\1", "a", "Buds") },
        ]
    }

    fn mouse(connected: bool) -> Entry {
        Entry { percent: Some(18), connected, category: "Input.Mouse".into(), ..entry("BTHLE\\DEV_02\\1", "", "Mouse") }
    }

    #[test]
    fn the_entries_of_one_device_are_put_together() {
        assert_eq!(devices_in(&headset(true)), [Device { kind: Kind::Headphones, name: "Buds".into(), percent: 60 }]);
    }

    #[test]
    fn an_old_charge_of_a_device_that_is_gone_is_not_shown() {
        assert_eq!(devices_in(&headset(false)), []);
        assert_eq!(devices_in(&[mouse(false)]), []);
    }

    #[test]
    fn a_device_that_tells_no_charge_is_left_out() {
        assert_eq!(devices_in(&[Entry { percent: None, ..mouse(true) }]), []);
    }

    #[test]
    fn devices_without_a_container_stay_apart_and_headphones_come_first() {
        let pen = Entry { percent: Some(5), connected: true, ..entry("BTHLE\\DEV_03\\1", "", "Pen") };
        let mut all = vec![pen, mouse(true)];
        all.extend(headset(true));
        let kinds: Vec<Kind> = devices_in(&all).iter().map(|device| device.kind).collect();
        assert_eq!(kinds, [Kind::Headphones, Kind::Mouse, Kind::Other]);
    }

    #[test]
    fn the_json_is_as_the_web_side_expects() {
        let batteries = Batteries { computer: Some(Battery { percent: 87, plugged_in: true }), devices: devices_in(&headset(true)) };
        assert_eq!(
            serde_json::to_string(&batteries).unwrap(),
            r#"{"computer":{"percent":87,"pluggedIn":true},"devices":[{"kind":"headphones","name":"Buds","percent":60}]}"#
        );
        assert_eq!(serde_json::from_str::<Action>(r#"{"do":"read"}"#).unwrap(), Action::Read);
    }

    /// Reads the real devices, by hand: `cargo test --lib the_real_devices -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn the_real_devices() {
        let start = std::time::Instant::now();
        let entries = win32::bluetooth_entries();
        println!("{} entries in {:?}", entries.len(), start.elapsed());
        for e in entries.iter().filter(|e| e.percent.is_some() || e.connected) {
            println!("{} percent={:?} connected={} category={}", e.name, e.percent, e.connected, e.category);
        }
        println!("{:#?}", devices_in(&entries));
    }
}
