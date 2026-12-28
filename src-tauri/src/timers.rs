//! The timers, the focus session and the stopwatch. They live here and not in the tab, because nothing in
//! a tab runs while the island is closed. `Timers` holds the rules and takes the time as an argument;
//! the rest keeps it in a file, plays the sound and tells the web side.
//!
//! Times are milliseconds since the Unix epoch. What counts is when a timer ends, not how long it was
//! watched, so it goes on while the computer sleeps and while the app is closed.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, io};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::{files, trace, win32};

const MINUTE: u64 = 60_000;
/// As far as the ruler goes; the same as `LONGEST` in src/timers/state.ts.
const LONGEST: u64 = 180 * MINUTE;
/// The same as `MOST_TIMERS` and `MOST_PRESETS` in src/timers/state.ts.
const MOST_TIMERS: usize = 3;
const MOST_PRESETS: usize = 5;
const LONGEST_NAME: usize = 24;
/// Told later than this, a timer ended while the computer slept or the app was closed: no sound then.
const LATE: u64 = 10_000;
/// A wait does not count the time the computer sleeps, so the clock is looked at this often.
const LOOK_EVERY: Duration = Duration::from_secs(1);

/// The lengths are in minutes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct FocusSetup {
    focus: u64,
    short_break: u64,
    long_break: u64,
    rounds: u32,
}

impl Default for FocusSetup {
    fn default() -> Self {
        Self { focus: 25, short_break: 5, long_break: 15, rounds: 4 }
    }
}

impl FocusSetup {
    fn within_limits(self) -> Self {
        let minutes = |value: u64| value.clamp(1, LONGEST / MINUTE);
        Self {
            focus: minutes(self.focus),
            short_break: minutes(self.short_break),
            long_break: minutes(self.long_break),
            rounds: self.rounds.clamp(1, 8),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum Phase {
    Work,
    ShortBreak,
    /// After the last round; the session ends with it.
    LongBreak,
}

/// A focus session, as it was set up when it began.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Session {
    phase: Phase,
    /// From 1.
    round: u32,
    setup: FocusSetup,
}

impl Session {
    /// The length of the phase.
    fn length(&self) -> u64 {
        MINUTE
            * match self.phase {
                Phase::Work => self.setup.focus,
                Phase::ShortBreak => self.setup.short_break,
                Phase::LongBreak => self.setup.long_break,
            }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "state", rename_all = "camelCase")]
enum Run {
    Running {
        ends: u64,
    },
    Paused {
        left: u64,
    },
    /// The time is up, and nobody has answered yet.
    Over {
        at: u64,
    },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Timer {
    id: u32,
    /// From the saved duration it was started with.
    name: Option<String>,
    /// What it was set to; restarting goes back to it.
    set: u64,
    /// With the minutes added since.
    length: u64,
    run: Run,
    /// None for a plain timer.
    focus: Option<Session>,
}

impl Timer {
    fn begin(&mut self, length: u64, now: u64) {
        (self.set, self.length, self.run) = (length, length, Run::Running { ends: now + length });
    }

    fn begin_phase(&mut self, session: Session, now: u64) {
        self.focus = Some(session);
        self.begin(session.length(), now);
    }

    fn left(&self, now: u64) -> u64 {
        match self.run {
            Run::Running { ends } => ends.saturating_sub(now),
            Run::Paused { left } => left,
            Run::Over { .. } => 0,
        }
    }

    fn is_over(&self) -> bool {
        matches!(self.run, Run::Over { .. })
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Stopwatch {
    /// Since when it runs; None while it stands.
    since: Option<u64>,
    /// What it had counted before that.
    before: u64,
    /// What it showed at the end of each lap.
    laps: Vec<u64>,
}

impl Stopwatch {
    fn shows(&self, now: u64) -> u64 {
        self.before + self.since.map_or(0, |since| now.saturating_sub(since))
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Preset {
    id: u32,
    name: Option<String>,
    minutes: u64,
}

/// Everything the Timer tab keeps; the same as `Timers` in src/timers/state.ts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Timers {
    timers: Vec<Timer>,
    stopwatch: Stopwatch,
    presets: Vec<Preset>,
    focus: FocusSetup,
    sound: bool,
    next_id: u32,
}

impl Default for Timers {
    fn default() -> Self {
        Self {
            timers: Vec::new(),
            stopwatch: Stopwatch::default(),
            presets: Vec::new(),
            focus: FocusSetup::default(),
            sound: true,
            next_id: 1,
        }
    }
}

/// What the user does, in the tab or on a capsule; the same as `Action` in src/timers/state.ts.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    Start { name: Option<String>, length: u64 },
    StartFocus,
    Pause { id: u32 },
    Resume { id: u32 },
    Restart { id: u32 },
    /// Also puts away one whose time is up.
    Stop { id: u32 },
    Add { id: u32, minutes: u64 },
    TakeBreak { id: u32 },
    /// Ends a running break; the next round waits for a click.
    EndBreak { id: u32 },
    NextRound { id: u32 },
    StartStopwatch,
    PauseStopwatch,
    ResetStopwatch,
    Lap,
    SavePreset { name: Option<String>, minutes: u64 },
    DeletePreset { id: u32 },
    SetFocus { setup: FocusSetup },
    SetSound { on: bool },
}

/// Sent to the web side as `island://event`; see `IslandEvent` in src/events/catalogue.ts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Event {
    TimerSet {
        id: u32,
        timer: Timer,
    },
    /// `late`: how long ago it ended, if nobody could be told then; 0 otherwise.
    TimeUp {
        id: u32,
        timer: Timer,
        late: u64,
    },
    /// A focus round is over, and the break is asked about.
    FocusOver {
        id: u32,
        timer: Timer,
        late: u64,
    },
}

fn tidy(name: Option<String>) -> Option<String> {
    let name: String = name?.trim().chars().take(LONGEST_NAME).collect();
    (!name.is_empty()).then_some(name)
}

impl Timers {
    /// Those that tell when their time is up, if the app is there.
    pub fn running(self) -> Vec<Timer> {
        self.timers.into_iter().filter(|timer| matches!(timer.run, Run::Running { .. })).collect()
    }

    /// The first start: the saved durations of the design, named in the user's language.
    fn first(tea: String, pasta: String) -> Self {
        let mut timers = Self::default();
        for (name, minutes) in [(Some(tea), 3), (Some(pasta), 8), (None, 45), (None, 60)] {
            timers.save_preset(name, minutes);
        }
        timers
    }

    fn new_id(&mut self) -> u32 {
        self.next_id += 1;
        self.next_id - 1
    }

    fn save_preset(&mut self, name: Option<String>, minutes: u64) {
        if self.presets.len() < MOST_PRESETS {
            let id = self.new_id();
            self.presets.push(Preset { id, name: tidy(name), minutes: minutes.clamp(1, LONGEST / MINUTE) });
        }
    }

    /// Starts one more, if there is room. One whose time is up makes room for it, unless it asks about a break.
    fn start(&mut self, name: Option<String>, length: u64, focus: Option<Session>, now: u64) -> Option<Event> {
        if self.timers.len() >= MOST_TIMERS {
            let done = self.timers.iter().position(|t| t.is_over() && t.focus.is_none())?;
            self.timers.remove(done);
        }
        let id = self.new_id();
        let length = length.clamp(1000, LONGEST);
        let timer = Timer { id, name: tidy(name), set: length, length, run: Run::Running { ends: now + length }, focus };
        self.timers.push(timer.clone());
        Some(Event::TimerSet { id, timer })
    }

    /// Does what the user asked. An action that no longer fits, such as pausing a timer that has just ended,
    /// does nothing.
    fn act(&mut self, action: Action, now: u64) -> Option<Event> {
        match action {
            Action::Start { name, length } => return self.start(name, length, None, now),
            Action::StartFocus => {
                if self.timers.iter().any(|t| t.focus.is_some()) {
                    return None;
                }
                let session = Session { phase: Phase::Work, round: 1, setup: self.focus };
                return self.start(None, session.length(), Some(session), now);
            }
            Action::Stop { id } => self.timers.retain(|t| t.id != id),
            Action::Pause { id }
            | Action::Resume { id }
            | Action::Restart { id }
            | Action::Add { id, .. }
            | Action::TakeBreak { id }
            | Action::EndBreak { id }
            | Action::NextRound { id } => return self.act_on(id, action, now),
            Action::StartStopwatch => {
                self.stopwatch.since.get_or_insert(now);
            }
            Action::PauseStopwatch => {
                self.stopwatch.before = self.stopwatch.shows(now);
                self.stopwatch.since = None;
            }
            Action::ResetStopwatch => self.stopwatch = Stopwatch::default(),
            Action::Lap => {
                if self.stopwatch.since.is_some() {
                    self.stopwatch.laps.push(self.stopwatch.shows(now));
                }
            }
            Action::SavePreset { name, minutes } => self.save_preset(name, minutes),
            Action::DeletePreset { id } => self.presets.retain(|p| p.id != id),
            Action::SetFocus { setup } => self.focus = setup.within_limits(),
            Action::SetSound { on } => self.sound = on,
        }
        None
    }

    fn act_on(&mut self, id: u32, action: Action, now: u64) -> Option<Event> {
        let timer = self.timers.iter_mut().find(|t| t.id == id)?;
        let over = timer.is_over();
        match (action, timer.focus) {
            (Action::Pause { .. }, _) => {
                if let Run::Running { ends } = timer.run {
                    timer.run = Run::Paused { left: ends.saturating_sub(now) };
                }
            }
            (Action::Resume { .. }, _) => {
                if let Run::Paused { left } = timer.run {
                    timer.run = Run::Running { ends: now + left };
                }
            }
            // Again after the last break is a new session.
            (Action::Restart { .. }, Some(session)) if over && session.phase == Phase::LongBreak => {
                timer.begin_phase(Session { phase: Phase::Work, round: 1, ..session }, now);
                return Some(Event::TimerSet { id, timer: timer.clone() });
            }
            (Action::Restart { .. }, _) => timer.begin(timer.set, now),
            (Action::Add { minutes, .. }, _) => {
                let old = timer.left(now);
                let left = (old + minutes.min(LONGEST / MINUTE) * MINUTE).min(LONGEST);
                timer.length += left - old.min(left);
                timer.run = match timer.run {
                    Run::Paused { .. } => Run::Paused { left },
                    _ => Run::Running { ends: now + left },
                };
            }
            (Action::TakeBreak { .. }, Some(session)) if over && session.phase == Phase::Work => {
                let phase = if session.round < session.setup.rounds { Phase::ShortBreak } else { Phase::LongBreak };
                timer.begin_phase(Session { phase, ..session }, now);
                return Some(Event::TimerSet { id, timer: timer.clone() });
            }
            (Action::EndBreak { .. }, Some(session)) if !over => match session.phase {
                Phase::Work => {}
                Phase::ShortBreak => timer.run = Run::Over { at: now },
                Phase::LongBreak => self.timers.retain(|t| t.id != id),
            },
            // After a break, or in place of one.
            (Action::NextRound { .. }, Some(session)) if over && session.round < session.setup.rounds => {
                timer.begin_phase(Session { phase: Phase::Work, round: session.round + 1, ..session }, now);
                return Some(Event::TimerSet { id, timer: timer.clone() });
            }
            _ => {}
        }
        None
    }

    /// Ends the timers whose time is up, and tells which.
    fn advance(&mut self, now: u64) -> Vec<Event> {
        let mut found = Vec::new();
        for timer in &mut self.timers {
            let Run::Running { ends } = timer.run else { continue };
            if ends > now {
                continue;
            }
            timer.run = Run::Over { at: ends };
            let late = if now - ends > LATE { now - ends } else { 0 };
            let (id, asks) = (timer.id, timer.focus.is_some_and(|s| s.phase == Phase::Work));
            let timer = timer.clone();
            found.push(if asks { Event::FocusOver { id, timer, late } } else { Event::TimeUp { id, timer, late } });
        }
        found
    }

    /// When the next one ends.
    fn next_end(&self) -> Option<u64> {
        self.timers.iter().filter_map(|t| if let Run::Running { ends } = t.run { Some(ends) } else { None }).min()
    }
}

const FILE: &str = "timers.json";
/// A file that could not be read is moved here, not lost.
const BROKEN: &str = "timers.broken.json";

fn load(dir: &Path, first: impl FnOnce() -> Timers) -> Timers {
    let file = dir.join(FILE);
    let text = match fs::read_to_string(&file) {
        Ok(text) => text,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return first(),
        Err(_) => return Timers::default(),
    };
    match serde_json::from_str::<Timers>(&text) {
        Ok(timers) => Timers { focus: timers.focus.within_limits(), ..timers },
        Err(_) => {
            let _ = fs::rename(&file, dir.join(BROKEN));
            first()
        }
    }
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_millis() as u64)
}

/// What wakes the timers' thread.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wake {
    /// The web side has begun to listen.
    Announce,
    /// A timer was set or changed.
    Changed,
}

/// The timers of the running app.
pub struct Keeper {
    timers: Mutex<Timers>,
    folder: PathBuf,
    wake: Sender<Wake>,
}

impl Keeper {
    /// `names`: of the first two saved durations, for the first start.
    pub fn new(folder: PathBuf, wake: Sender<Wake>, names: impl FnOnce() -> (String, String)) -> Self {
        let timers = load(&folder, || {
            let (tea, pasta) = names();
            Timers::first(tea, pasta)
        });
        Self { timers: Mutex::new(timers), folder, wake }
    }

    pub fn timers(&self) -> Timers {
        self.timers.lock().unwrap().clone()
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once the timers' thread has ended, and then the app is ending too.
        let _ = self.wake.send(wake);
    }

    /// Changes the timers, keeps them in the file and tells the web side: first how they are now, then what
    /// happened. All of it before the next change, so that the web side hears of them in order.
    fn change(&self, app: &AppHandle, change: impl FnOnce(&mut Timers) -> Vec<Event>) -> Vec<Event> {
        let mut timers = self.timers.lock().unwrap();
        let before = timers.clone();
        let events = change(&mut timers);
        if *timers != before {
            let written = serde_json::to_string_pretty(&*timers).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the timers could not be written: {error}");
            }
            let _ = app.emit("island://timers", &*timers);
        }
        for event in &events {
            let _ = app.emit("island://event", event);
            trace::mark("event", format_args!("{event:?}"));
        }
        events
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        self.change(app, |timers| timers.act(action, now()).into_iter().collect());
        self.wake(Wake::Changed);
    }
}

/// Ends the timers in time, until the app ends. Rests while none runs, and until the web side listens:
/// what ended while the app was closed is told then.
pub fn follow(app: AppHandle, wakes: Receiver<Wake>) {
    let keeper = app.state::<Keeper>();
    let mut listening = false;
    loop {
        let next = if listening { keeper.timers.lock().unwrap().next_end() } else { None };
        let woken = match next {
            Some(ends) => wakes.recv_timeout(Duration::from_millis(ends.saturating_sub(now())).min(LOOK_EVERY)),
            None => wakes.recv().map_err(|_| RecvTimeoutError::Disconnected),
        };
        match woken {
            Ok(Wake::Announce) => listening = true,
            Ok(Wake::Changed) | Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
        if !listening {
            continue;
        }
        let mut sound = false;
        let events = keeper.change(&app, |timers| {
            sound = timers.sound;
            timers.advance(now())
        });
        if sound && events.iter().any(|e| matches!(e, Event::TimeUp { late: 0, .. } | Event::FocusOver { late: 0, .. })) {
            win32::play(include_bytes!("../sounds/time-up.wav"));
        }
    }
}

/// For the tests of what counts them.
#[cfg(test)]
pub fn one_running() -> Vec<Timer> {
    let mut timers = Timers::default();
    timers.act(Action::Start { name: None, length: 60_000 }, now());
    timers.running()
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_000_000_000;

    fn started(minutes: u64) -> (Timers, u32) {
        let mut timers = Timers::default();
        let Some(Event::TimerSet { id, .. }) = timers.act(Action::Start { name: None, length: minutes * MINUTE }, NOW) else {
            panic!("not started")
        };
        (timers, id)
    }

    fn focusing() -> (Timers, u32) {
        let mut timers = Timers::default();
        timers.act(Action::SetFocus { setup: FocusSetup { rounds: 2, ..FocusSetup::default() } }, NOW);
        timers.act(Action::StartFocus, NOW);
        let id = timers.timers[0].id;
        (timers, id)
    }

    fn session(timers: &Timers) -> (Phase, u32) {
        let session = timers.timers[0].focus.unwrap();
        (session.phase, session.round)
    }

    #[test]
    fn a_timer_ends_once() {
        let (mut timers, id) = started(3);
        assert_eq!(timers.next_end(), Some(NOW + 3 * MINUTE));
        assert_eq!(timers.advance(NOW + 3 * MINUTE - 1), []);
        let told = timers.advance(NOW + 3 * MINUTE + 5);
        assert!(matches!(told[..], [Event::TimeUp { id: ended, late: 0, .. }] if ended == id));
        assert_eq!(timers.timers[0].run, Run::Over { at: NOW + 3 * MINUTE });
        assert_eq!(timers.advance(NOW + 4 * MINUTE), []);
        assert_eq!(timers.next_end(), None);
    }

    #[test]
    fn one_that_ended_unseen_is_told_with_how_long_ago() {
        let (mut timers, _) = started(3);
        assert!(matches!(timers.advance(NOW + 15 * MINUTE)[..], [Event::TimeUp { late, .. }] if late == 12 * MINUTE));
    }

    #[test]
    fn a_paused_timer_keeps_its_time() {
        let (mut timers, id) = started(10);
        timers.act(Action::Pause { id }, NOW + MINUTE);
        assert_eq!(timers.advance(NOW + 60 * MINUTE), []);
        assert_eq!(timers.timers[0].run, Run::Paused { left: 9 * MINUTE });
        timers.act(Action::Add { id, minutes: 5 }, NOW + 60 * MINUTE);
        assert_eq!(timers.timers[0].run, Run::Paused { left: 14 * MINUTE });
        timers.act(Action::Resume { id }, NOW + 60 * MINUTE);
        assert_eq!(timers.next_end(), Some(NOW + 74 * MINUTE));
    }

    #[test]
    fn minutes_are_added_up_to_the_longest_time() {
        let (mut timers, id) = started(10);
        timers.act(Action::Add { id, minutes: 5 }, NOW);
        assert_eq!((timers.next_end(), timers.timers[0].length), (Some(NOW + 15 * MINUTE), 15 * MINUTE));
        timers.act(Action::Add { id, minutes: 1000 }, NOW);
        assert_eq!((timers.next_end(), timers.timers[0].length), (Some(NOW + LONGEST), LONGEST));
        timers.act(Action::Restart { id }, NOW + MINUTE);
        assert_eq!((timers.next_end(), timers.timers[0].length), (Some(NOW + 11 * MINUTE), 10 * MINUTE));
    }

    #[test]
    fn minutes_added_when_the_time_is_up_start_it_again() {
        let (mut timers, id) = started(10);
        timers.advance(NOW + 10 * MINUTE);
        timers.act(Action::Add { id, minutes: 1 }, NOW + 12 * MINUTE);
        assert_eq!(timers.next_end(), Some(NOW + 13 * MINUTE));
    }

    #[test]
    fn three_at_once_and_one_that_is_over_makes_room() {
        let (mut timers, first) = started(1);
        timers.act(Action::Start { name: Some("  ".into()), length: 5 * MINUTE }, NOW);
        timers.act(Action::Start { name: Some(" Tea ".into()), length: 5 * MINUTE }, NOW);
        assert_eq!((timers.timers[1].name.as_deref(), timers.timers[2].name.as_deref()), (None, Some("Tea")));
        assert_eq!(timers.act(Action::Start { name: None, length: MINUTE }, NOW), None);
        timers.advance(NOW + MINUTE);
        assert!(timers.act(Action::Start { name: None, length: MINUTE }, NOW + MINUTE).is_some());
        assert!(timers.timers.len() == 3 && timers.timers.iter().all(|t| t.id != first));
    }

    #[test]
    fn a_focus_session_from_the_first_round_to_the_long_break() {
        let (mut timers, id) = focusing();
        assert_eq!(timers.act(Action::StartFocus, NOW), None);
        assert!(matches!(timers.advance(NOW + 25 * MINUTE)[..], [Event::FocusOver { .. }]));

        let mut at = NOW + 30 * MINUTE;
        assert!(timers.act(Action::TakeBreak { id }, at).is_some());
        assert_eq!((session(&timers), timers.next_end()), ((Phase::ShortBreak, 1), Some(at + 5 * MINUTE)));
        at += 5 * MINUTE;
        assert!(matches!(timers.advance(at)[..], [Event::TimeUp { .. }]));
        timers.act(Action::NextRound { id }, at);
        assert_eq!((session(&timers), timers.next_end()), ((Phase::Work, 2), Some(at + 25 * MINUTE)));

        at += 25 * MINUTE;
        timers.advance(at);
        assert_eq!(timers.act(Action::NextRound { id }, at), None);
        timers.act(Action::TakeBreak { id }, at);
        assert_eq!((session(&timers), timers.next_end()), ((Phase::LongBreak, 2), Some(at + 15 * MINUTE)));

        at += 15 * MINUTE;
        timers.advance(at);
        timers.act(Action::Restart { id }, at);
        assert_eq!(session(&timers), (Phase::Work, 1));
    }

    #[test]
    fn skipping_and_ending_a_break() {
        let (mut timers, id) = focusing();
        timers.act(Action::NextRound { id }, NOW);
        timers.act(Action::TakeBreak { id }, NOW);
        assert_eq!(session(&timers), (Phase::Work, 1), "only once the round is over");
        timers.advance(NOW + 25 * MINUTE);
        timers.act(Action::TakeBreak { id }, NOW + 25 * MINUTE);
        timers.act(Action::EndBreak { id }, NOW + 26 * MINUTE);
        assert_eq!((session(&timers), timers.timers[0].is_over()), ((Phase::ShortBreak, 1), true));

        let (mut timers, id) = focusing();
        timers.advance(NOW + 25 * MINUTE);
        timers.act(Action::NextRound { id }, NOW + 25 * MINUTE);
        assert_eq!(session(&timers), (Phase::Work, 2));
        timers.advance(NOW + 50 * MINUTE);
        timers.act(Action::TakeBreak { id }, NOW + 50 * MINUTE);
        timers.act(Action::EndBreak { id }, NOW + 51 * MINUTE);
        assert!(timers.timers.is_empty(), "the session ends with the long break");
    }

    #[test]
    fn restarting_starts_only_the_round_again() {
        let (mut timers, id) = focusing();
        timers.advance(NOW + 25 * MINUTE);
        timers.act(Action::NextRound { id }, NOW + 25 * MINUTE);
        timers.act(Action::Restart { id }, NOW + 30 * MINUTE);
        assert_eq!((session(&timers), timers.next_end()), ((Phase::Work, 2), Some(NOW + 55 * MINUTE)));
    }

    #[test]
    fn the_stopwatch() {
        let mut timers = Timers::default();
        timers.act(Action::Lap, NOW);
        timers.act(Action::StartStopwatch, NOW);
        timers.act(Action::StartStopwatch, NOW + 1000);
        timers.act(Action::Lap, NOW + 5000);
        timers.act(Action::PauseStopwatch, NOW + 7000);
        timers.act(Action::Lap, NOW + 8000);
        assert_eq!(timers.stopwatch, Stopwatch { since: None, before: 7000, laps: vec![5000] });
        timers.act(Action::StartStopwatch, NOW + 20_000);
        assert_eq!(timers.stopwatch.shows(NOW + 21_000), 8000);
        timers.act(Action::ResetStopwatch, NOW);
        assert_eq!(timers.stopwatch, Stopwatch::default());
    }

    #[test]
    fn saved_durations() {
        let mut timers = Timers::first("Tea".into(), "Pasta".into());
        assert_eq!(timers.presets.iter().map(|p| p.minutes).collect::<Vec<_>>(), [3, 8, 45, 60]);
        timers.act(Action::SavePreset { name: Some("Deep work".into()), minutes: 500 }, NOW);
        timers.act(Action::SavePreset { name: None, minutes: 5 }, NOW);
        assert_eq!((timers.presets.len(), timers.presets[4].minutes), (5, 180));
        timers.act(Action::DeletePreset { id: timers.presets[0].id }, NOW);
        assert_eq!(timers.presets[0].name.as_deref(), Some("Pasta"));
    }

    #[test]
    fn what_is_kept_is_read_and_a_broken_file_is_set_aside() {
        let dir = std::env::temp_dir().join(format!("dinamic-island-{}-timers", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let first = || Timers::first("Tea".into(), "Pasta".into());
        assert_eq!(load(&dir, first), first());

        let (kept, _) = focusing();
        files::replace(&dir, FILE, &serde_json::to_string(&kept).unwrap()).unwrap();
        assert_eq!(load(&dir, first), kept);

        fs::write(dir.join(FILE), r#"{ "focus": { "rounds": 0 } }"#).unwrap();
        assert_eq!(load(&dir, first).focus, FocusSetup { rounds: 1, ..FocusSetup::default() });

        fs::write(dir.join(FILE), "{ oops").unwrap();
        assert_eq!(load(&dir, first), first());
        assert_eq!(fs::read_to_string(dir.join(BROKEN)).unwrap(), "{ oops");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn only_one_that_runs_will_tell() {
        let mut timers = Timers::default();
        timers.act(Action::Start { name: None, length: 60_000 }, NOW);
        timers.act(Action::Start { name: None, length: 60_000 }, NOW);
        timers.act(Action::Pause { id: timers.timers[0].id }, NOW);
        assert_eq!(timers.clone().running(), [timers.timers[1].clone()]);
    }

    #[test]
    fn as_the_web_side_writes_and_reads_it() {
        let action: Action = serde_json::from_str(r#"{"do":"set-focus","setup":{"focus":50,"shortBreak":10,"longBreak":20,"rounds":3}}"#).unwrap();
        let mut timers = Timers::default();
        timers.act(action, NOW);
        assert_eq!(timers.focus, FocusSetup { focus: 50, short_break: 10, long_break: 20, rounds: 3 });
        let event = timers.act(serde_json::from_str(r#"{"do":"start-focus"}"#).unwrap(), NOW).unwrap();
        let json = serde_json::to_value(event).unwrap();
        assert_eq!(json["kind"], "timer-set");
        assert_eq!(json["timer"]["run"]["state"], "running");
        assert_eq!(json["timer"]["focus"]["phase"], "work");
    }
}
