//! What the computer itself has to tell: the battery, the connection and the lock
//! keys. `win32.rs` reads them; `events` decides what is worth telling.
//!
//! Windows tells when the battery or the connection changes. The lock keys it tells to nobody but the
//! window being typed in, so those are looked at.

use std::sync::mpsc::{Receiver, Sender};
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::{batteries, trace, win32};

const KEYS_EVERY: Duration = Duration::from_millis(100);
/// At or below this charge the battery is critical. The same as `CRITICAL_BATTERY` in
/// src/events/catalogue.ts.
pub const CRITICAL_BATTERY: u8 = 10;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Battery {
    pub percent: u8,
    pub plugged_in: bool,
}

impl Battery {
    /// 0: fine, 1: low, 2: critical.
    fn alarm(&self) -> u8 {
        match self.percent {
            _ if self.plugged_in => 0,
            0..=CRITICAL_BATTERY => 2,
            p if p <= 20 => 1,
            _ => 0,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Signals {
    /// `None` on a computer without one.
    pub battery: Option<Battery>,
    pub online: bool,
    pub caps_lock: bool,
    pub num_lock: bool,
}

/// What wakes the signals thread.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum News {
    /// The web side has begun to listen: everything is read, and what is wrong already is told.
    Announce,
    /// The charge has changed, or the charger was plugged in or out.
    Power,
    Network,
    /// Caps Lock and Num Lock.
    Keys(bool, bool),
}

/// Sent to the web side as `island://event`; see `Incoming` in src/events/catalogue.ts.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Event {
    Offline,
    Online,
    BatteryLow {
        percent: u8,
    },
    /// The charge while it is critical; only the number in the notch changes.
    BatteryLevel {
        percent: u8,
    },
    Charging {
        percent: u8,
    },
    CapsLock {
        on: bool,
    },
    NumLock {
        on: bool,
    },
}

/// `before` is `None` at the start: then only what is wrong is told.
pub fn events(before: Option<Signals>, now: Signals) -> Vec<Event> {
    let mut found = Vec::new();
    if before.is_none_or(|b| b.online) && !now.online {
        found.push(Event::Offline);
    }
    if before.is_some_and(|b| !b.online) && now.online {
        found.push(Event::Online);
    }
    if let Some(battery) = now.battery {
        let old = before.and_then(|b| b.battery);
        if old.is_some_and(|b| !b.plugged_in) && battery.plugged_in {
            found.push(Event::Charging { percent: battery.percent });
        }
        if battery.alarm() > old.map_or(0, |b| b.alarm()) {
            found.push(Event::BatteryLow { percent: battery.percent });
        } else if battery.alarm() == 2 && old != Some(battery) {
            found.push(Event::BatteryLevel { percent: battery.percent });
        }
    }
    if let Some(b) = before {
        if b.caps_lock != now.caps_lock {
            found.push(Event::CapsLock { on: now.caps_lock });
        }
        if b.num_lock != now.num_lock {
            found.push(Event::NumLock { on: now.num_lock });
        }
    }
    found
}

/// Looks at the lock keys and tells when one changed, until nobody listens.
fn follow_keys(news: Sender<News>) {
    let mut before = win32::lock_keys();
    loop {
        thread::sleep(KEYS_EVERY);
        let now = win32::lock_keys();
        if now != before && news.send(News::Keys(now.0, now.1)).is_err() {
            return;
        }
        before = now;
    }
}

/// Tells the web side what happens to the computer, until the app ends. Rests until there is news.
pub fn follow(app: AppHandle, news: Sender<News>, arriving: Receiver<News>) {
    let network = win32::Network::new({
        let news = news.clone();
        move || {
            let _ = news.send(News::Network);
        }
    });
    win32::follow_power({
        let news = news.clone();
        move || {
            let _ = news.send(News::Power);
        }
    });
    thread::spawn(move || follow_keys(news));
    let read = || {
        let (caps_lock, num_lock) = win32::lock_keys();
        Signals { battery: win32::battery(), online: network.online(), caps_lock, num_lock }
    };
    // Nothing is told until the web side listens; it is read again then.
    let mut before: Option<Signals> = None;
    for news in arriving {
        let (old, now) = match (news, before) {
            (News::Announce, _) => (None, read()),
            (_, None) => continue,
            // A reading that fails now and then does not count as a battery taken out.
            (News::Power, Some(old)) => (Some(old), Signals { battery: win32::battery().or(old.battery), ..old }),
            (News::Network, Some(old)) => (Some(old), Signals { online: network.online(), ..old }),
            (News::Keys(caps_lock, num_lock), Some(old)) => (Some(old), Signals { caps_lock, num_lock, ..old }),
        };
        trace::mark("news", format_args!("{news:?} {now:?}"));
        app.state::<batteries::Keeper>().computer(&app, now.battery);
        for event in events(old, now) {
            let _ = app.emit("island://event", event);
            trace::mark("event", format_args!("{event:?}"));
        }
        before = Some(now);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const FINE: Signals =
        Signals { battery: Some(Battery { percent: 80, plugged_in: false }), online: true, caps_lock: false, num_lock: true };

    fn charge(percent: u8, plugged_in: bool) -> Signals {
        Signals { battery: Some(Battery { percent, plugged_in }), ..FINE }
    }

    #[test]
    fn at_the_start_only_trouble_is_told() {
        assert_eq!(events(None, Signals { caps_lock: true, ..FINE }), []);
        assert_eq!(events(None, charge(50, true)), []);
        assert_eq!(events(None, Signals { online: false, ..charge(9, false) }), [Event::Offline, Event::BatteryLow { percent: 9 }]);
    }

    #[test]
    fn the_battery_is_told_at_twenty_and_ten_only() {
        assert_eq!(events(Some(charge(21, false)), charge(20, false)), [Event::BatteryLow { percent: 20 }]);
        assert_eq!(events(Some(charge(20, false)), charge(19, false)), []);
        assert_eq!(events(Some(charge(11, false)), charge(10, false)), [Event::BatteryLow { percent: 10 }]);
        assert_eq!(events(Some(charge(10, false)), charge(9, false)), [Event::BatteryLevel { percent: 9 }]);
        assert_eq!(events(Some(charge(21, true)), charge(20, true)), []);
    }

    #[test]
    fn plugging_in_and_out() {
        assert_eq!(events(Some(charge(15, false)), charge(15, true)), [Event::Charging { percent: 15 }]);
        assert_eq!(events(Some(charge(15, true)), charge(15, false)), [Event::BatteryLow { percent: 15 }]);
        assert_eq!(events(Some(charge(80, true)), charge(80, false)), []);
    }

    #[test]
    fn a_computer_without_a_battery_never_tells_of_one() {
        let desktop = Signals { battery: None, ..FINE };
        assert_eq!(events(Some(desktop), desktop), []);
    }

    #[test]
    fn the_connection_and_the_lock_keys() {
        let off = Signals { online: false, ..FINE };
        assert_eq!(events(Some(FINE), off), [Event::Offline]);
        assert_eq!(events(Some(off), off), []);
        assert_eq!(events(Some(off), FINE), [Event::Online]);
        assert_eq!(events(Some(FINE), Signals { caps_lock: true, ..FINE }), [Event::CapsLock { on: true }]);
        assert_eq!(events(Some(FINE), Signals { num_lock: false, ..FINE }), [Event::NumLock { on: false }]);
    }

    #[test]
    fn events_are_named_as_the_web_side_expects() {
        let json = serde_json::to_string(&Event::BatteryLow { percent: 9 }).unwrap();
        assert_eq!(json, r#"{"kind":"battery-low","percent":9}"#);
        assert_eq!(serde_json::to_string(&Event::Offline).unwrap(), r#"{"kind":"offline"}"#);
    }
}
