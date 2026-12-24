//! The shapes in which things lie on the clipboard of Windows, and in what is dragged from one app to another.
//! No Windows calls here; `win32.rs` puts the bytes there and takes them.

use std::os::windows::ffi::{OsStrExt, OsStringExt};
use std::path::PathBuf;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Format {
    Text,
    Html,
    Rtf,
    Files,
    /// Of a link, beside its text.
    Address,
    Png,
    /// A picture without the header a `.bmp` file has.
    Bitmap,
}

/// The same thing in the shapes other apps may ask for.
pub type Shapes = Vec<(Format, Vec<u8>)>;

/// UTF-16 up to its closing zero.
fn units(bytes: &[u8]) -> impl Iterator<Item = u16> {
    bytes.as_chunks().0.iter().map(|pair| u16::from_le_bytes(*pair))
}

pub fn read_text(bytes: &[u8]) -> String {
    String::from_utf16_lossy(&units(bytes).take_while(|unit| *unit != 0).collect::<Vec<_>>())
}

pub fn write_text(text: &str) -> Vec<u8> {
    text.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect()
}

/// The size of `DROPFILES`, the header before a list of files.
const FILES_HEADER: u32 = 20;

/// Old apps may write the names in a code page instead of UTF-16; those are left out.
pub fn read_files(bytes: &[u8]) -> Vec<PathBuf> {
    let number = |at: usize| Some(u32::from_le_bytes(*bytes.get(at..)?.first_chunk()?));
    let (Some(start), Some(1..)) = (number(0), number(16)) else { return Vec::new() };
    let names: Vec<u16> = units(bytes.get(start as usize..).unwrap_or_default()).collect();
    names.split(|unit| *unit == 0).take_while(|name| !name.is_empty()).map(|name| std::ffi::OsString::from_wide(name).into()).collect()
}

pub fn write_files(paths: &[PathBuf]) -> Vec<u8> {
    let mut bytes = Vec::new();
    for number in [FILES_HEADER, 0, 0, 0, 1] {
        bytes.extend(number.to_le_bytes());
    }
    let names = paths.iter().flat_map(|path| path.as_os_str().encode_wide().chain([0])).chain([0]);
    bytes.extend(names.flat_map(u16::to_le_bytes));
    bytes
}

/// The size of `FILEDESCRIPTORW`, and where in it the size of the file and its name are.
const DESCRIPTOR: usize = 592;
const DESCRIPTOR_SIZE: usize = 64;
const DESCRIPTOR_NAME: usize = 72;

/// The names and sizes of files that lie nowhere yet, such as a picture dragged from a web page. A size may be missing: 0.
pub fn read_descriptors(bytes: &[u8]) -> Vec<(String, u64)> {
    let number = |at: &[u8]| at.first_chunk().map_or(0, |four| u64::from(u32::from_le_bytes(*four)));
    let all = bytes.get(4..).unwrap_or_default().as_chunks::<DESCRIPTOR>().0;
    let read = |one: &[u8; DESCRIPTOR]| {
        let size = (number(&one[DESCRIPTOR_SIZE..]) << 32) | number(&one[DESCRIPTOR_SIZE + 4..]);
        (read_text(&one[DESCRIPTOR_NAME..]), size)
    };
    all.iter().take(number(bytes) as usize).map(read).collect()
}

/// The header of a `.bmp` file.
const BMP_HEADER: usize = 14;

/// The picture as a `.bmp` file: its header tells where the pixels begin.
pub fn bmp_of(bitmap: &[u8]) -> Option<Vec<u8>> {
    let number = |at: usize| Some(u32::from_le_bytes(*bitmap.get(at..)?.first_chunk()?));
    let (header, bits, compression, colours) = (number(0)?, number(12)? >> 16, number(16)?, number(32)?);
    // Kept as bit fields, the three masks follow the shortest header; the longer ones have them inside.
    let masks = if compression == 3 && header == 40 { 12 } else { 0 };
    let palette = if colours == 0 && bits <= 8 { 1 << bits } else { colours };
    let start = (BMP_HEADER as u32).checked_add(header)?.checked_add(masks)?.checked_add(palette.checked_mul(4)?)?;
    let size = u32::try_from(BMP_HEADER + bitmap.len()).ok().filter(|size| *size > start)?;
    let mut file = b"BM".to_vec();
    for number in [size, 0, start] {
        file.extend(number.to_le_bytes());
    }
    file.extend(bitmap);
    Some(file)
}

/// The other way round.
pub fn bitmap_of(bmp: &[u8]) -> Option<Vec<u8>> {
    Some(bmp.get(BMP_HEADER..)?.to_vec())
}

/// The words of the link, when what was copied is a single one: `<a href="…">words</a>`.
pub fn link_title(html: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    if lower.matches("<a ").count() != 1 {
        return None;
    }
    let start = lower.find("<a ")?;
    let start = start + lower[start..].find('>')? + 1;
    let end = start + lower[start..].find("</a")?;
    let mut words = String::new();
    let mut inside = false;
    for c in html[start..end].chars() {
        match c {
            '<' => inside = true,
            '>' => inside = false,
            c if !inside => words.push(c),
            _ => {}
        }
    }
    for (code, sign) in [("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&#39;", "'"), ("&nbsp;", " "), ("&amp;", "&")] {
        words = words.replace(code, sign);
    }
    let words = words.split_whitespace().collect::<Vec<_>>().join(" ");
    (!words.is_empty()).then_some(words)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_text_ends_at_its_zero() {
        let mut bytes = write_text("Kadıköy 🙂");
        assert_eq!(read_text(&bytes), "Kadıköy 🙂");
        bytes.extend(write_text("what lay there before"));
        assert_eq!(read_text(&bytes), "Kadıköy 🙂");
        assert_eq!(read_text(&[]), "");
    }

    #[test]
    fn files_come_back_as_they_were_written() {
        let paths = vec![PathBuf::from(r"C:\Belgeler\rapor.pdf"), PathBuf::from(r"D:\Fotoğraf")];
        assert_eq!(read_files(&write_files(&paths)), paths);
        assert!(read_files(&[]).is_empty());
        // It says that the names begin beyond its end.
        assert!(read_files(&[255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0]).is_empty());
    }

    #[test]
    fn files_that_lie_nowhere_yet_have_names_and_sizes() {
        let mut bytes = 1u32.to_le_bytes().to_vec();
        let mut one = [0; DESCRIPTOR];
        one[68..72].copy_from_slice(&1234u32.to_le_bytes());
        let name = write_text("afiş.png");
        one[72..72 + name.len()].copy_from_slice(&name);
        bytes.extend(one);
        assert_eq!(read_descriptors(&bytes), [("afiş.png".to_string(), 1234)]);
        // It says there is more than there is.
        bytes[0] = 9;
        assert_eq!(read_descriptors(&bytes).len(), 1);
        assert!(read_descriptors(&[1]).is_empty());
    }

    fn bitmap(header: u32, bits: u16, compression: u32, colours: u32, rest: usize) -> Vec<u8> {
        let mut bytes = Vec::new();
        bytes.extend(header.to_le_bytes());
        bytes.extend([0; 8]);
        bytes.extend(1u16.to_le_bytes());
        bytes.extend(bits.to_le_bytes());
        bytes.extend(compression.to_le_bytes());
        bytes.extend([0; 12]);
        bytes.extend(colours.to_le_bytes());
        bytes.resize(header as usize + rest, 0);
        bytes
    }

    #[test]
    fn a_picture_tells_where_its_pixels_begin() {
        let start = |bitmap: &[u8]| bmp_of(bitmap).map(|bmp| u32::from_le_bytes(bmp[10..14].try_into().unwrap()));
        assert_eq!(start(&bitmap(40, 32, 0, 0, 100)), Some(54));
        assert_eq!(start(&bitmap(40, 32, 3, 0, 100)), Some(66));
        assert_eq!(start(&bitmap(124, 32, 3, 0, 100)), Some(138));
        assert_eq!(start(&bitmap(40, 8, 0, 0, 2000)), Some(54 + 1024));
        assert_eq!(start(&bitmap(40, 8, 0, 2, 2000)), Some(62));
        assert_eq!(start(&bitmap(40, 8, 0, 0, 100)), None);
        assert_eq!(start(&[1, 2, 3]), None);
        let picture = bitmap(40, 32, 0, 0, 100);
        assert_eq!(bitmap_of(&bmp_of(&picture).unwrap()), Some(picture));
    }

    #[test]
    fn only_a_single_link_has_a_title() {
        assert_eq!(link_title(r#"x<A href="https://a.b">Tauri:  <b>küçük</b> &amp; hızlı</A>"#).as_deref(), Some("Tauri: küçük & hızlı"));
        assert_eq!(link_title("<p>words</p>"), None);
        assert_eq!(link_title("<a href=1>one</a> <a href=2>two</a>"), None);
        assert_eq!(link_title(r#"<a href="x"><img src="y"></a>"#), None);
        assert_eq!(link_title("<a href="), None);
    }
}
