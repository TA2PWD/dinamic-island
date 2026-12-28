//! What stops, or is no longer told, when the app closes: the tray's menu names it and asks first. Nothing else is asked
//! about, so that Quit goes on closing at once. See docs/systems/tray.md.

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::timers::Timer;
use crate::tray::Action;
use crate::{claude, repos, timers};

/// The same as `Loss` in src/menu/losses.ts. Each kind is one line in the menu, however many there are of it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Loss {
    /// They go on counting, but nobody tells when they end.
    Timers { timers: Vec<Timer> },
    Commands { commands: Vec<String> },
    Clones { repos: Vec<String> },
    /// Claude Code asks them in the terminal instead.
    Permissions { count: usize },
}

/// What is going on now.
struct Now {
    timers: Vec<Timer>,
    commands: Vec<String>,
    clones: Vec<String>,
    permissions: usize,
}

impl Now {
    /// `back`: the app is there again at once, so only what ends with it is lost.
    fn lost(self, back: bool) -> Vec<Loss> {
        let mut losses = Vec::new();
        if !back && !self.timers.is_empty() {
            losses.push(Loss::Timers { timers: self.timers });
        }
        if !self.commands.is_empty() {
            losses.push(Loss::Commands { commands: self.commands });
        }
        if !self.clones.is_empty() {
            losses.push(Loss::Clones { repos: self.clones });
        }
        if !back && self.permissions > 0 {
            losses.push(Loss::Permissions { count: self.permissions });
        }
        losses
    }
}

/// What this row of the menu would cost now. Nothing for a row that does not close the app.
pub fn of(app: &AppHandle, action: Action) -> Vec<Loss> {
    let back = match action {
        Action::Quit => false,
        Action::Restart => true,
        _ => return Vec::new(),
    };
    let (commands, clones) = app.state::<repos::Keeper>().going_on();
    let now = Now {
        timers: app.state::<timers::Keeper>().timers().running(),
        commands,
        clones,
        permissions: app.state::<claude::Keeper>().waiting(),
    };
    now.lost(back)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn all() -> Now {
        Now { timers: timers::one_running(), commands: vec!["npm run dev".into()], clones: vec!["deniz/site".into()], permissions: 2 }
    }

    #[test]
    fn quitting_asks_about_all_of_it() {
        let losses = all().lost(false);
        assert_eq!(losses.len(), 4);
        assert_eq!(losses[3], Loss::Permissions { count: 2 });
    }

    #[test]
    fn restarting_asks_only_about_what_ends_with_the_app() {
        let expected = [Loss::Commands { commands: vec!["npm run dev".into()] }, Loss::Clones { repos: vec!["deniz/site".into()] }];
        assert_eq!(all().lost(true), expected);
        assert_eq!(Now { commands: Vec::new(), clones: Vec::new(), ..all() }.lost(true), []);
    }

    #[test]
    fn nothing_is_asked_when_nothing_is_lost() {
        assert_eq!(Now { timers: Vec::new(), commands: Vec::new(), clones: Vec::new(), permissions: 0 }.lost(false), []);
    }

    #[test]
    fn as_the_web_side_reads_it() {
        let json = serde_json::to_value(all().lost(false)).unwrap();
        assert_eq!(json[0]["kind"], "timers");
        assert_eq!(json[0]["timers"][0]["run"]["state"], "running");
        assert_eq!(json[1], serde_json::json!({ "kind": "commands", "commands": ["npm run dev"] }));
        assert_eq!(json[2], serde_json::json!({ "kind": "clones", "repos": ["deniz/site"] }));
        assert_eq!(json[3], serde_json::json!({ "kind": "permissions", "count": 2 }));
    }
}
