//! Pure geometry: where the window and the drawn island sit on the screen.
//! Everything here is in physical pixels unless a name says `css`.

/// The window's size in CSS pixels. It has room for the largest island and its
/// shadow and never changes, so growing and shrinking is only a CSS animation.
/// Keep in step with `width` and `height` in `tauri.conf.json`.
pub const FRAME_CSS: (f64, f64) = (640.0, 320.0);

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

    #[test]
    fn the_top_row_of_pixels_is_on_the_island() {
        let island = top_centre(SCREEN, 1.0, (200.0, 34.0));
        assert!(island.contains(960, 0));
        assert!(!island.contains(960, 34));
        assert!(!island.contains(859, 0));
    }
}
