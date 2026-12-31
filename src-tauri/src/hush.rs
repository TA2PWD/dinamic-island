//! Windows' own do-not-disturb, which the island turns on for a focus round: what is written when, without asking
//! Windows itself. See docs/tabs/timer.md.

/// What Windows calls do-not-disturb when it is off, and when the user turns it on by hand.
const OFF: &str = "Microsoft.QuietHoursProfile.Unrestricted";
const ON: &str = "Microsoft.QuietHoursProfile.PriorityOnly";

/// Windows did not take part: its do-not-disturb is not documented, so another version may not know it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Refused;

/// Turns do-not-disturb on or off, and tells whether it is on because of the island. `ours`: it already is. One that the
/// user turned on is left alone, and so is what they chose since the island turned it on.
pub fn turn(on: bool, ours: bool, read: impl FnOnce() -> Option<String>, write: impl FnOnce(&str) -> bool) -> Result<bool, Refused> {
    if on == ours {
        return Ok(ours);
    }
    let now = read().ok_or(Refused)?;
    let (from, to) = if on { (OFF, ON) } else { (ON, OFF) };
    if now != from {
        return Ok(false);
    }
    if write(to) { Ok(on) } else { Err(Refused) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// What `turn` tells, and what Windows is set to after it.
    fn turned(on: bool, ours: bool, now: &str) -> (Result<bool, Refused>, String) {
        let profile = RefCell::new(now.to_string());
        let told = turn(on, ours, || Some(profile.borrow().clone()), |to| {
            *profile.borrow_mut() = to.into();
            true
        });
        (told, profile.into_inner())
    }

    #[test]
    fn it_is_turned_on_and_off_again() {
        assert_eq!(turned(true, false, OFF), (Ok(true), ON.into()));
        assert_eq!(turned(false, true, ON), (Ok(false), OFF.into()));
    }

    #[test]
    fn what_the_user_turned_on_stays_on() {
        assert_eq!(turned(true, false, ON), (Ok(false), ON.into()));
        assert_eq!(turned(false, false, ON), (Ok(false), ON.into()));
    }

    #[test]
    fn what_the_user_chose_meanwhile_stays() {
        let alarms = "Microsoft.QuietHoursProfile.AlarmsOnly";
        assert_eq!(turned(false, true, alarms), (Ok(false), alarms.into()));
        assert_eq!(turned(false, true, OFF), (Ok(false), OFF.into()));
        assert_eq!(turned(true, true, OFF), (Ok(true), OFF.into()), "turned off by hand during the round");
    }

    #[test]
    fn a_windows_that_does_not_know_it() {
        assert_eq!(turn(true, false, || None, |_| true), Err(Refused));
        assert_eq!(turn(true, false, || Some(OFF.into()), |_| false), Err(Refused));
    }
}
