//! Pure geometry: where the window and the drawn island sit on the screen.
//! Everything here is in physical pixels unless a name says `css`.

use serde::{Deserialize, Serialize};

/// The window's size in CSS pixels. It has room for the open island, its shadow
/// and, on either side, the side island. It never changes, so growing and shrinking is only a CSS animation.
/// Keep in step with `width` and `height` in `tauri.conf.json`.
pub const FRAME_CSS: (f64, f64) = (840.0, 340.0);

/// Right and bottom are exclusive.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Rect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Rect {
    pub fn width(&self) -> i32 {
        self.right - self.left
    }

    pub fn height(&self) -> i32 {
        self.bottom - self.top
    }

    pub fn contains(&self, x: i32, y: i32) -> bool {
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }

    pub fn covers(&self, other: &Rect) -> bool {
        self.left <= other.left && self.top <= other.top && self.right >= other.right && self.bottom >= other.bottom
    }

    pub fn overlaps(&self, other: &Rect) -> bool {
        self.left < other.right && other.left < self.right && self.top < other.bottom && other.top < self.bottom
    }
}

/// The parts of the drawn island that take the pointer.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Part {
    Island,
    Side,
}

/// A part's box in CSS pixels. `x` is counted from the middle of the window.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
pub struct Region {
    pub part: Part,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// The part under a point on the screen, if any.
pub fn part_at(monitor: Rect, scale: f64, regions: &[Region], (x, y): (i32, i32)) -> Option<Part> {
    // Outside the window nothing is drawn, whatever the web side reports.
    if !top_centre(monitor, scale, FRAME_CSS).contains(x, y) {
        return None;
    }
    let middle = f64::from(monitor.left) + f64::from(monitor.width()) / 2.0;
    let (cx, cy) = ((f64::from(x) + 0.5 - middle) / scale, (f64::from(y) + 0.5 - f64::from(monitor.top)) / scale);
    regions.iter().find(|r| cx >= r.x && cx < r.x + r.width && cy >= r.y && cy < r.y + r.height).map(|r| r.part)
}

/// A box of this CSS size, hanging from the middle of the monitor's top edge.
pub fn top_centre(monitor: Rect, scale: f64, css: (f64, f64)) -> Rect {
    let w = (css.0 * scale).round() as i32;
    let h = (css.1 * scale).round() as i32;
    let left = monitor.left + (monitor.width() - w) / 2;
    Rect { left, top: monitor.top, right: left + w, bottom: monitor.top + h }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect { left: 0, top: 0, right: 1920, bottom: 1200 };

    #[test]
    fn hangs_from_the_middle_of_the_top_edge() {
        assert_eq!(top_centre(SCREEN, 1.0, (200.0, 34.0)), Rect { left: 860, top: 0, right: 1060, bottom: 34 });
    }

    #[test]
    fn grows_with_the_display_scale() {
        assert_eq!(top_centre(SCREEN, 1.5, (200.0, 34.0)), Rect { left: 810, top: 0, right: 1110, bottom: 51 });
    }

    #[test]
    fn follows_a_monitor_left_of_the_main_one() {
        let left = Rect { left: -1920, top: 120, right: 0, bottom: 1200 };
        assert_eq!(top_centre(left, 1.0, (200.0, 34.0)), Rect { left: -1060, top: 120, right: -860, bottom: 154 });
    }

    const REGIONS: [Region; 2] = [
        Region { part: Part::Island, x: -100.0, y: 0.0, width: 200.0, height: 34.0 },
        Region { part: Part::Side, x: 130.0, y: 0.0, width: 36.0, height: 32.0 },
    ];

    #[test]
    fn the_top_row_of_pixels_is_on_the_island() {
        let at = |x, y| part_at(SCREEN, 1.0, &REGIONS, (x, y));
        assert_eq!(at(960, 0), Some(Part::Island));
        assert_eq!(at(960, 34), None);
        assert_eq!(at(859, 0), None);
        assert_eq!(at(860, 0), Some(Part::Island));
    }

    #[test]
    fn the_gap_before_the_side_island_belongs_to_the_app_below() {
        let at = |x, y| part_at(SCREEN, 1.0, &REGIONS, (x, y));
        assert_eq!(at(1075, 10), None);
        assert_eq!(at(1090, 10), Some(Part::Side));
        assert_eq!(at(1126, 10), None);
    }

    #[test]
    fn regions_grow_with_the_display_scale() {
        let at = |x, y| part_at(SCREEN, 1.5, &REGIONS, (x, y));
        assert_eq!(at(1109, 50), Some(Part::Island));
        assert_eq!(at(1155, 47), Some(Part::Side));
        assert_eq!(at(1155, 48), None);
    }

    #[test]
    fn nothing_outside_the_window_is_the_island() {
        let all = [Region { part: Part::Island, x: -5000.0, y: 0.0, width: 10000.0, height: 5000.0 }];
        assert_eq!(part_at(SCREEN, 1.0, &all, (100, 10)), None);
        assert_eq!(part_at(SCREEN, 1.0, &all, (960, 400)), None);
    }
}
