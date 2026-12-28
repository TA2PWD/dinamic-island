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

/// The menu of the tray icon: its width, and the height of the tallest one it becomes, in CSS pixels. Shorter ones stand at the
/// icon's end. The same as `--size-menu-width` in src/assets/theme/base.css.
const MENU_CSS: (f64, f64) = (288.0, 440.0);
/// Between the menu and the icon, and between it and the sides of the screen: `--size-menu-gap`.
const MENU_GAP: f64 = 12.0;
/// The room for its shadow, elsewhere than towards the icon: `--size-menu-shadow`.
const MENU_SHADOW: f64 = 32.0;
/// How far the picture of what is behind the menu goes past it, for the blur: `--size-menu-blur-room`.
const MENU_BLUR: f64 = 32.0;
/// The picture is this many times smaller than the screen. It is blurred anyway.
const MENU_COARSE: f64 = 8.0;
pub const MENU_WINDOW_CSS: (f64, f64) = (MENU_CSS.0 + 2.0 * MENU_SHADOW, MENU_CSS.1 + MENU_SHADOW + MENU_GAP);

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MenuPlace {
    /// Its tallest shape.
    pub menu: Rect,
    /// With the room for the shadow.
    pub window: Rect,
    /// Under the icon, as there is no room above it.
    pub below: bool,
    /// How far from its left side the middle of the icon is, in CSS pixels: it grows out of there.
    pub from: f64,
}

/// Above the icon and in the middle of it, as far as the sides of the screen let it. `work` is the screen without the taskbar,
/// which the menu never covers.
pub fn menu_at(icon: Rect, work: Rect, scale: f64) -> MenuPlace {
    let px = |css: f64| (css * scale).round() as i32;
    let (width, height, gap, shadow) = (px(MENU_CSS.0), px(MENU_CSS.1), px(MENU_GAP), px(MENU_SHADOW));
    let furthest = (work.right - gap - width).max(work.left + gap);
    let left = ((icon.left + icon.right - width) / 2).clamp(work.left + gap, furthest);
    let bottom = icon.top.min(work.bottom) - gap;
    let below = bottom - height < work.top;
    let top = if below { icon.bottom.max(work.top) + gap } else { bottom - height };
    let menu = Rect { left, top, right: left + width, bottom: top + height };
    let (above, under) = if below { (gap, shadow) } else { (shadow, gap) };
    let window = Rect { left: menu.left - shadow, top: menu.top - above, right: menu.right + shadow, bottom: menu.bottom + under };
    let from = (f64::from(icon.left + icon.right) / 2.0 - f64::from(left)) / scale;
    MenuPlace { menu, window, below, from: from.clamp(0.0, MENU_CSS.0) }
}

/// The part of the screen to blur behind the menu, and the size of its picture. At the side of the screen it is moved in: there
/// is nothing to see past it, and the blur hides the difference.
pub fn behind_menu(menu: Rect, screen: Rect, scale: f64) -> (Rect, (i32, i32)) {
    let more = (MENU_BLUR * scale).round() as i32;
    let (width, height) = (menu.width() + 2 * more, menu.height() + 2 * more);
    let left = (menu.left - more).min(screen.right - width).max(screen.left);
    let top = (menu.top - more).min(screen.bottom - height).max(screen.top);
    let small = |px: i32| (f64::from(px) / (MENU_COARSE * scale)).round().max(1.0) as i32;
    (Rect { left, top, right: left + width, bottom: top + height }, (small(width), small(height)))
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

    /// The screen without a taskbar of 48 pixels at the bottom.
    const WORK: Rect = Rect { bottom: 1152, ..SCREEN };

    #[test]
    fn the_menu_stands_above_its_icon() {
        let place = menu_at(Rect { left: 1500, top: 1156, right: 1532, bottom: 1196 }, WORK, 1.0);
        assert_eq!(place.menu, Rect { left: 1372, top: 700, right: 1660, bottom: 1140 });
        assert_eq!(place.window, Rect { left: 1340, top: 668, right: 1692, bottom: 1152 });
        assert!(!place.below);
        assert_eq!(place.from, 144.0);
        // One among the hidden icons, which is higher up.
        assert_eq!(menu_at(Rect { left: 1500, top: 1060, right: 1532, bottom: 1092 }, WORK, 1.0).menu.bottom, 1048);
    }

    #[test]
    fn the_menu_stays_on_the_screen() {
        let corner = Rect { left: 1880, top: 1156, right: 1912, bottom: 1196 };
        assert_eq!(menu_at(corner, WORK, 1.0).menu.right, 1908);
        assert_eq!(menu_at(corner, WORK, 1.5).menu.right, 1902);
        // It still grows out of its icon.
        assert_eq!(menu_at(corner, WORK, 1.0).from, 276.0);
        assert_eq!(menu_at(Rect { left: 4, top: 1156, right: 36, bottom: 1196 }, WORK, 1.0).menu.left, 12);
    }

    #[test]
    fn the_menu_hangs_from_a_taskbar_at_the_top() {
        let work = Rect { top: 48, ..SCREEN };
        let place = menu_at(Rect { left: 1500, top: 4, right: 1532, bottom: 44 }, work, 1.0);
        assert!(place.below);
        assert_eq!((place.menu.top, place.window.top, place.window.bottom), (60, 48, 532));
    }

    #[test]
    fn the_window_is_as_large_as_it_is_made() {
        let window = menu_at(Rect::default(), WORK, 1.0).window;
        assert_eq!((f64::from(window.width()), f64::from(window.height())), MENU_WINDOW_CSS);
    }

    #[test]
    fn what_is_behind_the_menu_is_all_on_the_screen() {
        let menu = Rect { left: 1620, top: 700, right: 1908, bottom: 1140 };
        let (area, size) = behind_menu(menu, SCREEN, 1.0);
        assert_eq!(area, Rect { left: 1568, top: 668, right: 1920, bottom: 1172 });
        assert_eq!(size, (44, 63));
        // As coarse on a sharper screen.
        assert_eq!(behind_menu(Rect { left: 300, top: 300, right: 732, bottom: 960 }, SCREEN, 1.5).1, (44, 63));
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
