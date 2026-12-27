//! The lyrics of a song with the time of each line, from LRCLIB. What was found is kept on disk, so a song is
//! asked for once; see docs/tabs/music.md.

use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, SystemTime};
use std::{fs, io};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::music::{Song, name_of};
use crate::win32::{self, Request};
use crate::{files, web};

/// How far the length of a song and that of its lyrics may be apart, in seconds.
const SAME_LENGTH: f64 = 3.0;
/// That a song has no lyrics is asked again after this long: someone may have added them.
const ASK_AGAIN: Duration = Duration::from_secs(7 * 24 * 3600);
/// The files kept; the oldest go first.
const KEPT: usize = 1000;
const FOLDER: &str = "lyrics";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Line {
    /// In milliseconds from the start of the song.
    pub at: u64,
    /// Empty while nobody sings.
    pub text: String,
}

/// Reads "[01:02.34] A line": the time in milliseconds, and the text behind it. A line may have several times.
fn parse(lyrics: &str) -> Vec<Line> {
    let mut lines = Vec::new();
    for line in lyrics.lines() {
        let (mut rest, mut times) = (line.trim(), Vec::new());
        while let Some((time, after)) = rest.strip_prefix('[').and_then(|rest| rest.split_once(']')) {
            let Some(at) = parse_time(time) else { break };
            times.push(at);
            rest = after.trim_start();
        }
        lines.extend(times.into_iter().map(|at| Line { at, text: rest.trim().to_string() }));
    }
    lines.sort_by_key(|line| line.at);
    lines
}

fn parse_time(text: &str) -> Option<u64> {
    let (minutes, seconds) = text.split_once(':')?;
    let (minutes, seconds) = (minutes.parse::<u64>().ok()?, seconds.parse::<f64>().ok()?);
    (0.0..60.0).contains(&seconds).then_some(minutes * 60_000 + (seconds * 1000.0).round() as u64)
}

/// The title without what the services write differently: "(feat. ...)", " - Remastered 2011".
fn plain(title: &str) -> &str {
    let end = [" (", " [", " - "].iter().filter_map(|mark| title.find(mark)).min().unwrap_or(title.len());
    if end == 0 { title } else { &title[..end] }
}

fn get_url(song: &Song) -> String {
    let mut url = format!("https://lrclib.net/api/get?track_name={}&artist_name={}", web::escape(&song.title), web::escape(&song.artist));
    if !song.album.is_empty() {
        url += &format!("&album_name={}", web::escape(&song.album));
    }
    if song.length > 0 {
        url += &format!("&duration={}", (song.length as f64 / 1000.0).round());
    }
    url
}

fn search_url(title: &str, artist: &str) -> String {
    // Only the first artist: the services write several in different ways.
    let artist = artist.split([',', ';', '&']).next().unwrap_or_default().trim();
    // YouTube's own channel for the recordings of an artist.
    let artist = artist.strip_suffix(" - Topic").unwrap_or(artist);
    format!("https://lrclib.net/api/search?track_name={}&artist_name={}", web::escape(plain(title)), web::escape(artist))
}

/// What to search for: the title and the artist as they are told, then as they stand in a title like
/// "Artist - Title", which clips and files without details have.
fn searches(song: &Song) -> Vec<String> {
    let told = (!song.artist.is_empty()).then(|| search_url(&song.title, &song.artist));
    let written = [" - ", " – "].iter().find_map(|mark| song.title.split_once(mark)).map(|(artist, title)| search_url(title.trim(), artist));
    told.into_iter().chain(written).collect()
}

/// The lines of one answer, if they have times.
fn lines_of(found: &Value) -> Option<Vec<Line>> {
    let lines = parse(found["syncedLyrics"].as_str()?);
    (!lines.is_empty()).then_some(lines)
}

/// The first of the search's answers that has times and the length of the song.
fn pick(found: &Value, length: u64) -> Option<Vec<Line>> {
    let fits = |one: &&Value| length > 0 && one["duration"].as_f64().is_some_and(|d| (d - length as f64 / 1000.0).abs() <= SAME_LENGTH);
    found.as_array()?.iter().filter(fits).find_map(lines_of)
}

fn ask(address: &str) -> Result<Value, String> {
    let answer = win32::request(Request { method: "GET", address, ..Request::default() })?;
    match answer.status {
        200 => serde_json::from_slice(&answer.body).map_err(|e| e.to_string()),
        404 => Ok(Value::Null),
        status => Err(format!("the answer was {status}")),
    }
}

/// One request at a time, as the service asks.
static ASKING: Mutex<()> = Mutex::new(());

/// The lines of the song, `None` when it has none with times. An error when the service gave no answer: then it
/// is worth asking again, and nothing is kept.
pub fn find(dir: &Path, song: &Song) -> Result<Option<Vec<Line>>, String> {
    let searches = searches(song);
    if song.title.is_empty() || searches.is_empty() {
        return Ok(None);
    }
    let _alone = ASKING.lock().unwrap();
    let dir = dir.join(FOLDER);
    let name = file_name(song);
    if let Some(known) = read(&dir, &name) {
        return Ok(known);
    }
    let mut lines = if song.artist.is_empty() { None } else { lines_of(&ask(&get_url(song))?) };
    for search in searches {
        if lines.is_none() {
            lines = pick(&ask(&search)?, song.length);
        }
    }
    if let Err(error) = keep(&dir, &name, &lines) {
        eprintln!("the lyrics could not be written: {error}");
    }
    Ok(lines)
}

fn file_name(song: &Song) -> String {
    let key = [&*song.title, &*song.artist, &*song.album, &*(song.length / 1000).to_string()].join("\n");
    // Two short names together: one alone could be the same for two songs.
    let turned: Vec<u8> = key.bytes().rev().collect();
    format!("{:08x}{:08x}.json", name_of(key.as_bytes()), name_of(&turned))
}

/// `None` when it has to be asked for.
fn read(dir: &Path, name: &str) -> Option<Option<Vec<Line>>> {
    let file = dir.join(name);
    let lines: Option<Vec<Line>> = serde_json::from_str(&fs::read_to_string(&file).ok()?).ok()?;
    let age = || SystemTime::now().duration_since(fs::metadata(&file).ok()?.modified().ok()?).ok();
    if lines.is_none() && age().is_none_or(|age| age > ASK_AGAIN) {
        return None;
    }
    Some(lines)
}

fn keep(dir: &Path, name: &str, lines: &Option<Vec<Line>>) -> io::Result<()> {
    files::replace(dir, name, &serde_json::to_string(lines)?)?;
    let mut files: Vec<_> =
        fs::read_dir(dir)?.filter_map(|entry| entry.ok()).filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
    if files.len() > KEPT {
        files.sort();
        for (_, file) in &files[..files.len() - KEPT] {
            fs::remove_file(file)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song() -> Song {
        Song { title: "Nefret (feat. Ceza) - Live".into(), artist: "Ezhel, Ceza".into(), album: String::new(), length: 207_000 }
    }

    fn line(at: u64, text: &str) -> Line {
        Line { at, text: text.into() }
    }

    #[test]
    fn lines_with_their_times() {
        let lyrics = "[ar:Ezhel]\n[00:12.50] Bir\n[01:02.3]İki\n\n[00:20.00]\nnot timed\n[00:05.00][02:00.00] Nakarat";
        let expected = [line(5_000, "Nakarat"), line(12_500, "Bir"), line(20_000, ""), line(62_300, "İki"), line(120_000, "Nakarat")];
        assert_eq!(parse(lyrics), expected);
        assert_eq!(parse("Bir\nİki"), []);
        assert_eq!(parse("[00:99.00] x"), []);
    }

    #[test]
    fn what_is_sent() {
        assert_eq!(
            get_url(&song()),
            "https://lrclib.net/api/get?track_name=Nefret%20%28feat.%20Ceza%29%20-%20Live&artist_name=Ezhel%2C%20Ceza&duration=207"
        );
        assert_eq!(search_url("Nefret (feat. Ceza) - Live", "Ezhel, Ceza"), "https://lrclib.net/api/search?track_name=Nefret&artist_name=Ezhel");
        assert_eq!(plain("(Everything I Do) I Do It"), "(Everything I Do) I Do It");
    }

    #[test]
    fn the_artist_may_stand_in_the_title() {
        let named = |title: &str, artist: &str| searches(&Song { title: title.into(), artist: artist.into(), ..Song::default() });
        let nefret = search_url("Nefret", "Ezhel");
        assert_eq!(named("Nefret", "Ezhel"), std::slice::from_ref(&nefret));
        // A clip of a channel, and a file without details.
        assert_eq!(named("Ezhel - Nefret (Official Video)", "Kanal"), [search_url("Ezhel", "Kanal"), nefret.clone()]);
        assert_eq!(named("Ezhel – Nefret", ""), [nefret]);
        assert_eq!(named("Nefret", "Ezhel - Topic"), [search_url("Nefret", "Ezhel")]);
        assert!(named("Nefret", "").is_empty());
    }

    #[test]
    fn the_search_must_fit_the_length() {
        let found = serde_json::json!([
            { "duration": 300.0, "syncedLyrics": "[00:01.00] Uzun" },
            { "duration": 206.0, "syncedLyrics": null },
            { "duration": 208.5, "syncedLyrics": "[00:01.00] Bu" },
        ]);
        assert_eq!(pick(&found, 207_000), Some(vec![line(1_000, "Bu")]));
        assert_eq!(pick(&found, 100_000), None);
        assert_eq!(pick(&found, 0), None);
        assert_eq!(pick(&Value::Null, 207_000), None);
    }

    #[test]
    fn found_and_not_found_are_kept() {
        let dir = std::env::temp_dir().join(format!("dinamic-island-lyrics-{}", std::process::id()));
        let name = file_name(&song());
        assert_eq!(read(&dir, &name), None);
        keep(&dir, &name, &None).unwrap();
        assert_eq!(read(&dir, &name), Some(None));
        keep(&dir, &name, &Some(vec![line(1, "Bir")])).unwrap();
        assert_eq!(read(&dir, &name), Some(Some(vec![line(1, "Bir")])));
        fs::remove_dir_all(&dir).unwrap();
        assert_ne!(name, file_name(&Song { title: "Aya".into(), ..song() }));
    }

    /// By hand: `cargo test --lib the_lyrics_answer -- --ignored --nocapture`.
    #[test]
    #[ignore = "asks the real service"]
    fn the_lyrics_answer() {
        let dir = std::env::temp_dir().join(format!("dinamic-island-lyrics-real-{}", std::process::id()));
        let known = |title: &str, artist: &str, length| Song { title: title.into(), artist: artist.into(), album: String::new(), length };
        assert!(find(&dir, &known("Bohemian Rhapsody", "Queen", 354_000)).unwrap().is_some_and(|lines| lines.len() > 20));
        // As YouTube Music, a clip on YouTube and a file without details tell them.
        for (title, artist) in [
            ("Together Forever (2022 Remaster)", "Rick Astley"),
            ("Rick Astley - Together Forever (Official Video) [4K Remaster]", "Kanal"),
            ("Rick Astley - Together Forever", ""),
        ] {
            assert!(find(&dir, &known(title, artist, 203_341)).unwrap().is_some_and(|lines| lines.len() > 20), "{title}");
        }
        assert_eq!(find(&dir, &known("Qwxz Plmk Vbnt", "Nobody Qwxz", 100_000)).unwrap(), None);
        fs::remove_dir_all(&dir).unwrap();
    }
}
