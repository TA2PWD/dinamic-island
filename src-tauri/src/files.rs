//! Writing the app's own files.

use std::path::Path;
use std::{fs, io};

/// Replaces the file in a single step, so a crash cannot leave half a file behind.
pub fn replace(dir: &Path, name: &str, text: &str) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let new = dir.join(format!("{name}.new"));
    fs::write(&new, text)?;
    fs::rename(&new, dir.join(name))
}
