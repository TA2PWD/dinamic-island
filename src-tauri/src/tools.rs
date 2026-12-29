//! What the Tools tab chose, and its QR codes. The texts themselves stay on the web side, which works on them: nothing of
//! them is kept here or written to disk.
//!
//! See docs/tabs/tools.md.

use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::net::{IpAddr, Ipv4Addr, UdpSocket};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use qrcodegen::{QrCode, QrCodeEcc};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::formats::{self, Format};
use crate::{files, win32};

const FILE: &str = "tools.json";
/// In bytes, the same as in src/tabs/tools/read.ts. A phone does not read a denser code from a screen.
const LONGEST: usize = 500;
/// The empty rim that a reader needs, in squares.
const RIM: i32 = 4;
/// One square in the picture, in pixels.
const SQUARE: usize = 12;
/// What the picture is called in the folder of downloads.
const PICTURE: &str = "QR";

/// The same as in src/tools/store.ts.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Choices {
    /// The text is forgotten a while after the island closed.
    pub forget: bool,
    /// Passwords and keys stay out of the clipboard history of Windows.
    pub discreet: bool,
    /// The text on the clipboard is taken when the tab opens.
    pub paste: bool,
    /// The fields of JSON are sorted by name.
    pub sort: bool,
    /// Of a password.
    pub length: u8,
    /// How a key is written: as hex, or else as Base64.
    pub hex: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Self { forget: true, discreet: true, paste: false, sort: false, length: 20, hex: true }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    Choose { choices: Choices },
    /// The code that was saved last, in its folder.
    ShowSaved,
}

fn load(folder: &Path) -> Choices {
    fs::read_to_string(folder.join(FILE)).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

pub struct Keeper {
    choices: Mutex<Choices>,
    folder: PathBuf,
    saved: Mutex<Option<PathBuf>>,
}

impl Keeper {
    pub fn new(folder: PathBuf) -> Self {
        Self { choices: Mutex::new(load(&folder)), folder, saved: Mutex::new(None) }
    }

    pub fn choices(&self) -> Choices {
        self.choices.lock().unwrap().clone()
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        match action {
            Action::Choose { choices } => {
                let mut kept = self.choices.lock().unwrap();
                *kept = choices;
                let written = serde_json::to_string(&*kept).map_err(io::Error::from);
                if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                    eprintln!("the choices of the tools could not be written: {error}");
                }
                let _ = app.emit("island://tools", &*kept);
            }
            Action::ShowSaved => {
                let saved = self.saved.lock().unwrap().clone();
                if let Some(file) = saved {
                    win32::show_in_folder(&file);
                }
            }
        }
    }

    /// `secret`: a password or a key.
    pub fn copy(&self, text: &str, secret: bool) -> Result<(), String> {
        if secret && self.choices().discreet { win32::copy_secret(text) } else { win32::copy(text) }
    }

    pub fn save_code(&self, text: &str) -> Result<(), String> {
        let folder = win32::downloads().ok_or("Windows has no folder for downloads")?;
        let file = write_new(&folder, PICTURE, "png", &picture(text)?).map_err(|error| error.to_string())?;
        *self.saved.lock().unwrap() = Some(file);
        Ok(())
    }
}

/// Under the first name that is free: "QR.png", "QR (2).png" and so on.
fn write_new(folder: &Path, name: &str, ending: &str, bytes: &[u8]) -> io::Result<PathBuf> {
    fs::create_dir_all(folder)?;
    let mut number = 1;
    loop {
        let file = folder.join(if number == 1 { format!("{name}.{ending}") } else { format!("{name} ({number}).{ending}") });
        match OpenOptions::new().write(true).create_new(true).open(&file) {
            Ok(mut made) => return made.write_all(bytes).map(|()| file),
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => number += 1,
            Err(error) => return Err(error),
        }
    }
}

fn code_of(text: &str) -> Option<QrCode> {
    (!text.is_empty() && text.len() <= LONGEST).then(|| QrCode::encode_text(text, QrCodeEcc::Medium).ok()).flatten()
}

/// A QR code to be drawn as SVG.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Code {
    /// How many squares it is wide and high.
    size: i32,
    /// The dark ones, as the `d` of a `path`.
    path: String,
}

/// `None` for a text that is too long.
pub fn code(text: &str) -> Option<Code> {
    let code = code_of(text)?;
    let size = code.size();
    let mut path = String::new();
    for y in 0..size {
        let mut x = 0;
        while x < size {
            // Those beside each other are one, or thin lines would show between them.
            let wide = (x..size).take_while(|x| code.get_module(*x, y)).count() as i32;
            if wide > 0 {
                path += &format!("M{x} {y}h{wide}v1h-{wide}z");
            }
            x += wide.max(1);
        }
    }
    Some(Code { size, path })
}

/// The code as a `.bmp` file, black on white with its rim.
fn bmp(code: &QrCode) -> Vec<u8> {
    let side = (code.size() + 2 * RIM) as usize * SQUARE;
    // Every row of a bitmap is filled up to four bytes.
    let row = (side * 3).next_multiple_of(4);
    let start = 54;
    let mut bytes = b"BM".to_vec();
    for number in [start + row * side, 0, start, 40, side, side] {
        bytes.extend((number as u32).to_le_bytes());
    }
    // One plane of 24 bits, not compressed; the rest may stay empty.
    bytes.extend([1, 0, 24, 0]);
    bytes.resize(start, 0);
    // The lowest row comes first.
    for y in (0..side).rev() {
        for x in 0..side {
            let at = |pixel: usize| (pixel / SQUARE) as i32 - RIM;
            bytes.extend([if code.get_module(at(x), at(y)) { 0 } else { 255 }; 3]);
        }
        bytes.resize(start + row * (side - y), 0);
    }
    bytes
}

fn picture(text: &str) -> Result<Vec<u8>, String> {
    let code = code_of(text).ok_or("the text is too long for a code")?;
    Ok(win32::png_of(&bmp(&code), None)?.bytes)
}

pub fn copy_code(text: &str) -> Result<(), String> {
    let bmp = bmp(&code_of(text).ok_or("the text is too long for a code")?);
    let mut shapes = vec![(Format::Png, win32::png_of(&bmp, None)?.bytes)];
    shapes.extend(formats::bitmap_of(&bmp).map(|bitmap| (Format::Bitmap, bitmap)));
    win32::put_on_clipboard(&shapes)
}

/// The address of this computer on its network, for a phone beside it. Nothing is sent: Windows only picks the way it would
/// take to an address that is kept for documents, and so belongs to nobody.
pub fn local_address() -> Option<Ipv4Addr> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).ok()?;
    socket.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).ok()?;
    match socket.local_addr().ok()?.ip() {
        IpAddr::V4(own) if !own.is_loopback() && !own.is_unspecified() => Some(own),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LINK: &str = "http://192.168.1.20:5173";

    #[test]
    fn choices_of_an_older_version_keep_what_they_have() {
        let choices: Choices = serde_json::from_str(r#"{"sort":true,"gone":1}"#).unwrap();
        assert_eq!(choices, Choices { sort: true, ..Choices::default() });
    }

    #[test]
    fn the_path_has_every_dark_square_once() {
        let Code { size, path } = code(LINK).unwrap();
        let real = code_of(LINK).unwrap();
        let mut dark = Vec::new();
        for run in path.split('M').skip(1) {
            let mut numbers = run.split(|c: char| !c.is_ascii_digit()).filter_map(|number| number.parse::<i32>().ok());
            let (x, y, wide) = (numbers.next().unwrap(), numbers.next().unwrap(), numbers.next().unwrap());
            dark.extend((x..x + wide).map(|x| (y, x)));
        }
        let all = (0..size).flat_map(|y| (0..size).map(move |x| (y, x)));
        assert_eq!(dark, all.filter(|(y, x)| real.get_module(*x, *y)).collect::<Vec<_>>());
    }

    #[test]
    fn a_text_that_is_too_long_has_no_code() {
        assert!(code("").is_none());
        assert!(code(&"a".repeat(LONGEST)).is_some());
        assert!(code(&"a".repeat(LONGEST + 1)).is_none());
    }

    #[test]
    fn the_picture_is_the_code_with_a_rim() {
        for text in [LINK, "a", &"ş".repeat(LONGEST / 2)] {
            let code = code_of(text).unwrap();
            let bmp = bmp(&code);
            let side = (code.size() + 2 * RIM) as usize * SQUARE;
            let row = (side * 3).next_multiple_of(4);
            assert_eq!(bmp.len(), 54 + row * side);
            assert_eq!(bmp[2..6], (bmp.len() as u32).to_le_bytes());
            let dark = |x: usize, y: usize| bmp[54 + row * (side - 1 - y) + x * 3] == 0;
            let (rim, last) = (RIM as usize * SQUARE, side - 1);
            assert!(!dark(0, 0) && !dark(last, last) && !dark(rim - 1, rim) && dark(rim, rim));
            // Three corners have an eye, the lower right one has none.
            assert!(dark(last - rim, rim) && dark(rim, last - rim));
            for y in 0..code.size() {
                for x in 0..code.size() {
                    let at = |square: i32| (square + RIM) as usize * SQUARE + SQUARE / 2;
                    assert_eq!(dark(at(x), at(y)), code.get_module(x, y));
                }
            }
            assert!(win32::png_of(&bmp, None).unwrap().bytes.starts_with(b"\x89PNG"));
        }
    }

    #[test]
    fn a_file_never_replaces_another() {
        let folder = std::env::temp_dir().join(format!("knoll-tools-{}", std::process::id()));
        let names: Vec<_> = (0..3).map(|n| write_new(&folder, "QR", "png", &[n]).unwrap().file_name().unwrap().to_owned()).collect();
        let first = fs::read(folder.join("QR.png"));
        let _ = fs::remove_dir_all(&folder);
        assert_eq!(names, ["QR.png", "QR (2).png", "QR (3).png"]);
        assert_eq!(first.unwrap(), [0]);
    }
}
