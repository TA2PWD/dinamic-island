//! Whether typing goes to the island. Normally it never does: the island takes the
//! keyboard only when asked, and gives it back.

/// Who asked: the shortcut toggles, the web side takes it for a text field and
/// gives it back on Escape.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ask {
    Take,
    Release,
    Toggle,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Keyboard {
    Elsewhere,
    /// Asked for; Windows has this many more checks to bring it.
    Coming(u8),
    Here,
}

/// About a second of pointer checks.
const PATIENCE: u8 = 25;

impl Keyboard {
    pub fn next(self, ask: Option<Ask>, on_island: bool) -> Self {
        let take = match ask {
            Some(Ask::Take) => true,
            Some(Ask::Toggle) => self == Self::Elsewhere,
            Some(Ask::Release) => false,
            None => self != Self::Elsewhere,
        };
        match self {
            _ if !take => Self::Elsewhere,
            Self::Elsewhere => Self::Coming(PATIENCE),
            _ if on_island => Self::Here,
            Self::Coming(left @ 1..) => Self::Coming(left - 1),
            // Another window took it, or it never came.
            _ => Self::Elsewhere,
        }
    }
}

/// The window that typing goes to when the island gives the keyboard back: the one that had it, if it is
/// `ready` for it. If it has been closed or minimised since, the top one of `windows`, given from the top
/// down with whether each is always on top. Those come last: a small video above an editor is not where the
/// user was typing.
pub fn heir(previous: isize, ready: bool, windows: &[(isize, bool)]) -> Option<isize> {
    if ready {
        return Some(previous);
    }
    windows.iter().find(|(_, on_top)| !on_top).or(windows.first()).map(|(hwnd, _)| *hwnd)
}

#[cfg(test)]
mod tests {
    use super::*;
    use Keyboard::*;

    #[test]
    fn goes_back_to_the_window_that_had_it() {
        assert_eq!(heir(7, true, &[(1, false), (7, false)]), Some(7));
    }

    #[test]
    fn goes_to_the_next_window_when_that_one_is_gone() {
        assert_eq!(heir(7, false, &[(1, true), (2, false), (3, false)]), Some(2));
        assert_eq!(heir(7, false, &[(1, true)]), Some(1));
        assert_eq!(heir(7, false, &[]), None);
    }

    #[test]
    fn comes_when_asked_and_leaves_with_another_window() {
        let coming = Elsewhere.next(Some(Ask::Take), false);
        assert_eq!(coming, Coming(PATIENCE));
        assert_eq!(coming.next(None, true), Here);
        assert_eq!(Here.next(None, true), Here);
        assert_eq!(Here.next(None, false), Elsewhere);
        assert_eq!(Elsewhere.next(None, true), Elsewhere);
    }

    #[test]
    fn the_shortcut_toggles_it() {
        assert_eq!(Elsewhere.next(Some(Ask::Toggle), false), Coming(PATIENCE));
        assert_eq!(Here.next(Some(Ask::Toggle), true), Elsewhere);
        assert_eq!(Here.next(Some(Ask::Release), true), Elsewhere);
        assert_eq!(Here.next(Some(Ask::Take), true), Here);
    }

    #[test]
    fn does_not_wait_forever() {
        let mut keyboard = Elsewhere.next(Some(Ask::Take), false);
        for _ in 0..=PATIENCE {
            keyboard = keyboard.next(None, false);
        }
        assert_eq!(keyboard, Elsewhere);
    }
}
