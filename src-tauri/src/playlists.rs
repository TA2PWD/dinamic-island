//! What the music services share: their playlists and songs as the Music tab shows them, which playlists are chosen,
//! and their pictures. Used by `spotify.rs` and `youtube.rs`. See docs/tabs/music.md.

use serde::{Deserialize, Serialize};

use crate::win32::{self, Request};

/// Stands for the liked songs among the playlists.
pub const LIKED: &str = "liked";
/// The playlists shown in the tab.
const SHOWN: usize = 6;
/// The songs shown of the queue; the same as `MOST_SONGS` in src/music/services.ts.
pub const SONGS: usize = 6;
/// The songs kept of it: those shown, and a few to move up when the first ones have played.
pub const NEXT: usize = 9;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Playlist {
    /// Its name in the service, like "spotify:playlist:..." or "PL...", or `LIKED`.
    pub id: String,
    /// Empty for the liked songs: the web side names them in its own language.
    pub name: String,
    pub count: Option<u32>,
    pub picture: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Track {
    /// Only where a song of the queue can be played by its row.
    pub id: Option<String>,
    pub title: String,
    pub artist: String,
    /// In milliseconds.
    pub length: u64,
    pub picture: Option<String>,
}

/// Those that are still there, at most six; without a choice the first six.
pub fn choose(playlists: &[Playlist], chosen: Option<&[String]>) -> Vec<String> {
    let known = |id: &&String| playlists.iter().any(|playlist| playlist.id == **id);
    match chosen {
        Some(chosen) => chosen.iter().filter(known).take(SHOWN).cloned().collect(),
        None => playlists.iter().take(SHOWN).map(|playlist| playlist.id.clone()).collect(),
    }
}

/// Two sources may write a title a little differently.
pub fn same_title(a: &str, b: &str) -> bool {
    let plain = |text: &str| text.chars().filter(|c| c.is_alphanumeric()).flat_map(char::to_lowercase).collect::<String>();
    plain(a) == plain(b)
}

/// The services keep their pictures here, and nothing else is fetched.
const HOSTS: [&str; 5] = [".scdn.co", ".spotifycdn.com", ".googleusercontent.com", ".ggpht.com", ".ytimg.com"];

pub fn is_picture(address: &str) -> bool {
    let host = address.strip_prefix("https://").and_then(|rest| rest.split('/').next()).unwrap_or_default();
    HOSTS.iter().any(|end| host.ends_with(end)) && host.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
}

pub fn picture(address: &str) -> Option<Vec<u8>> {
    if !is_picture(address) {
        return None;
    }
    let answer = win32::request(Request { method: "GET", address, ..Request::default() }).ok()?;
    (answer.status == 200).then_some(answer.body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_pictures_of_the_services() {
        assert!(is_picture("https://i.scdn.co/image/ab67"));
        assert!(is_picture("https://image-cdn-ak.spotifycdn.com/image/ab"));
        assert!(is_picture("https://yt3.googleusercontent.com/ab=w120-h120"));
        assert!(is_picture("https://i.ytimg.com/vi/ab/hqdefault.jpg?sqp=c"));
        assert!(!is_picture("https://example.com/i.scdn.co/x"));
        assert!(!is_picture("https://x@evil.com:1.scdn.co/x"));
        assert!(!is_picture("http://i.scdn.co/image/ab67"));
    }

    #[test]
    fn the_chosen_playlists() {
        let playlist = |id: &str| Playlist { id: id.into(), name: id.into(), count: Some(1), picture: None };
        let all: Vec<Playlist> = [LIKED, "a", "b", "c", "d", "e", "f"].map(playlist).into();
        assert_eq!(choose(&all, None), [LIKED, "a", "b", "c", "d", "e"]);
        let chosen = ["f".to_string(), "gone".into(), "a".into()];
        assert_eq!(choose(&all, Some(&chosen)), ["f", "a"]);
        assert!(choose(&all, Some(&[])).is_empty());
    }

    #[test]
    fn titles_are_compared_by_their_letters() {
        assert!(same_title("Şarkı – (Live)", "şarkı - live"));
        assert!(!same_title("Aya", "Nefret"));
    }
}
