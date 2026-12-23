//! When the island goes back above another always-on-top window that came later.
//! No Windows calls here; `win32.rs` gathers the windows and moves the island.
//!
//! Another app may keep putting itself on top as well. So the island waits longer after each time it had
//! to go back up soon after the last one, instead of taking turns with that app all the time.

use std::time::{Duration, Instant};

use crate::geometry::Rect;
use crate::visibility::Seen;

/// After going up, the island stays where it is for at least this long.
const SHORTEST: Duration = Duration::from_millis(250);
const LONGEST: Duration = Duration::from_secs(60);
/// Left alone for this long, and for twice the last wait, the island is quick again.
const CALM: Duration = Duration::from_secs(10);

/// Whether one of the windows above the island is over any part of its window. The whole window counts, not
/// only what is drawn now, so that the open island is not covered either.
pub fn covered(island: Rect, above: &[Seen]) -> bool {
    above.iter().any(|w| w.area.overlaps(&island))
}

/// Remembers when the island last went up, and how long it waits before the next time.
#[derive(Default)]
pub struct Climb {
    last: Option<(Instant, Duration)>,
}

impl Climb {
    /// Whether a covered island goes up now; counts it as done.
    pub fn due(&mut self, now: Instant) -> bool {
        let wait = match self.last {
            Some((at, wait)) if now - at < wait => return false,
            Some((at, wait)) if now - at < CALM.max(wait * 2) => (wait * 2).min(LONGEST),
            _ => SHORTEST,
        };
        self.last = Some((now, wait));
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ISLAND: Rect = Rect { left: 540, top: 0, right: 1380, bottom: 340 };

    fn window(area: Rect) -> Seen {
        Seen { hwnd: 1, area, maximised: false, framed: true }
    }

    #[test]
    fn only_a_window_over_the_island_covers_it() {
        let over = window(Rect { left: 0, top: 300, right: 600, bottom: 700 });
        let beside = window(Rect { left: 0, top: 0, right: 540, bottom: 700 });
        let below = window(Rect { left: 540, top: 340, right: 1380, bottom: 700 });
        assert!(covered(ISLAND, &[beside, over]));
        assert!(!covered(ISLAND, &[beside, below]));
        assert!(!covered(ISLAND, &[]));
    }

    #[test]
    fn goes_up_at_once_the_first_time_and_after_a_calm_while() {
        let start = Instant::now();
        let mut climb = Climb::default();
        assert!(climb.due(start));
        assert!(!climb.due(start + SHORTEST / 2));
        assert!(climb.due(start + CALM));
        assert_eq!(climb.last.unwrap().1, SHORTEST);
    }

    #[test]
    fn does_not_fight_an_app_that_keeps_going_on_top() {
        // Covered at every look, eight times a second for ten minutes.
        let start = Instant::now();
        let mut climb = Climb::default();
        let went = (0..4800).filter(|i| climb.due(start + Duration::from_millis(125) * *i)).count();
        // 250 ms, doubled each time up to a minute, then once a minute.
        assert!((10..=20).contains(&went), "{went}");
        assert_eq!(climb.last.unwrap().1, LONGEST);
    }
}
