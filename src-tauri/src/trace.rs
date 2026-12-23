//! Timing marks for measuring how fast the island answers. Off unless the
//! `ISLAND_TRACE` environment variable names a file; then each mark is one line in it.
//! `scripts/measure.py` drives the island and reads the file.

use std::fs::File;
use std::io::Write;
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

static FILE: OnceLock<Option<Mutex<File>>> = OnceLock::new();

fn file() -> Option<&'static Mutex<File>> {
    FILE.get_or_init(|| {
        let path = std::env::var_os("ISLAND_TRACE")?;
        File::create(path).ok().map(Mutex::new)
    })
    .as_ref()
}

pub fn on() -> bool {
    file().is_some()
}

/// Microseconds since the Unix epoch: the one clock every process on the computer shares.
pub fn now_us() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_micros() as u64)
}

/// One line: the time, which side made the mark, its name and what it adds.
fn line(at_us: u64, side: &str, name: &str, detail: &str) -> String {
    format!("{at_us}\t{side}\t{name}\t{detail}\n")
}

/// Writes a mark made at `at_us`; does nothing while tracing is off.
pub fn mark_at(at_us: u64, side: &str, name: &str, detail: &str) {
    if let Some(file) = file() {
        let _ = file.lock().unwrap().write_all(line(at_us, side, name, detail).as_bytes());
    }
}

/// A mark made by the Rust side now. The detail is written out only while tracing is on.
pub fn mark(name: &str, detail: impl std::fmt::Display) {
    if on() {
        mark_at(now_us(), "rust", name, &detail.to_string());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_mark_is_one_tab_separated_line() {
        assert_eq!(line(1_700_000_000_000_000, "web", "shape", "open"), "1700000000000000\tweb\tshape\topen\n");
    }
}
