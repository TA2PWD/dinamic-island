//! Reads shortcuts as they are written in the settings, e.g. "Ctrl+Alt+Space".

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Shortcut {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub win: bool,
    /// The Windows virtual key code.
    pub key: u16,
}

pub const SPACE: u16 = 0x20;

/// What a press of the registered shortcut is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Press {
    /// The shortcut itself.
    Shortcut,
    /// Typing that Windows took for the shortcut: the space goes back into the text.
    TypeSpace,
    /// Typing that Windows took for the shortcut, with nothing to give back.
    Ignore,
}

/// Windows takes AltGr for Ctrl+Alt. On a Turkish keyboard "{ " is often typed with
/// AltGr still down: that is no shortcut, and the space belongs in the text.
pub fn press(shortcut: Shortcut, alt_gr_down: bool) -> Press {
    if !(shortcut.ctrl && shortcut.alt && alt_gr_down) {
        Press::Shortcut
    } else if shortcut.key == SPACE {
        Press::TypeSpace
    } else {
        Press::Ignore
    }
}

/// `None` for an empty or unreadable text, and for a key that would be lost for typing.
pub fn parse(text: &str) -> Option<Shortcut> {
    let mut found = Shortcut { ctrl: false, alt: false, shift: false, win: false, key: 0 };
    for part in text.split('+').map(|p| p.trim().to_ascii_lowercase()) {
        match part.as_str() {
            "ctrl" => found.ctrl = true,
            "alt" => found.alt = true,
            "shift" => found.shift = true,
            "win" => found.win = true,
            key if found.key == 0 => found.key = key_code(key)?,
            _ => return None,
        }
    }
    let function_key = (0x70..=0x87).contains(&found.key);
    (found.key != 0 && (function_key || found.ctrl || found.alt || found.win)).then_some(found)
}

fn key_code(name: &str) -> Option<u16> {
    match name.as_bytes() {
        b"space" => Some(SPACE),
        [c @ (b'a'..=b'z' | b'0'..=b'9')] => Some(u16::from(c.to_ascii_uppercase())),
        [b'f', number @ ..] => {
            let n: u16 = std::str::from_utf8(number).ok()?.parse().ok()?;
            (1..=24).contains(&n).then_some(0x6F + n)
        }
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NONE: Shortcut = Shortcut { ctrl: false, alt: false, shift: false, win: false, key: 0 };

    #[test]
    fn reads_modifiers_and_a_key_in_any_case() {
        assert_eq!(parse("Ctrl+Alt+Space"), Some(Shortcut { ctrl: true, alt: true, key: SPACE, ..NONE }));
        assert_eq!(parse("ctrl + shift + 1"), Some(Shortcut { ctrl: true, shift: true, key: 0x31, ..NONE }));
        assert_eq!(parse("Win+f"), Some(Shortcut { win: true, key: 0x46, ..NONE }));
        assert_eq!(parse("F12"), Some(Shortcut { key: 0x7B, ..NONE }));
    }

    #[test]
    fn alt_gr_is_typing_not_ctrl_alt() {
        let ctrl_alt_space = Shortcut { ctrl: true, alt: true, key: SPACE, ..NONE };
        let ctrl_alt_k = Shortcut { ctrl: true, alt: true, key: 0x4B, ..NONE };
        let ctrl_space = Shortcut { ctrl: true, key: SPACE, ..NONE };
        assert_eq!(press(ctrl_alt_space, false), Press::Shortcut);
        assert_eq!(press(ctrl_alt_space, true), Press::TypeSpace);
        assert_eq!(press(ctrl_alt_k, true), Press::Ignore);
        assert_eq!(press(ctrl_space, true), Press::Shortcut);
    }

    #[test]
    fn refuses_what_is_no_shortcut() {
        for text in ["", "Ctrl", "Ctrl+Alt", "Ctrl+A+B", "Ctrl+Nope", "F25", "A", "Shift+A"] {
            assert_eq!(parse(text), None, "{text}");
        }
    }
}
