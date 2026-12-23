//! The texts this side shows, such as the tray's menu. They come from the same files as the web
//! side's, `src/i18n/`, built into the app.

use serde_json::Value;

/// The same languages as `TEXTS` in `src/i18n/index.ts`.
const LANGUAGES: [(&str, &str); 2] = [("tr", include_str!("../../src/i18n/tr.json")), ("en", include_str!("../../src/i18n/en.json"))];

/// Used for a text the chosen language lacks.
const FALLBACK: &str = "tr";
/// Shown when Windows is in a language the island does not have.
const ELSEWHERE: &str = "en";

fn known(code: &str) -> Option<&'static str> {
    LANGUAGES.iter().map(|(name, _)| *name).find(|name| *name == code)
}

/// The language for the `language` setting; the same rule as `chooseLanguage` in `src/i18n/index.ts`.
pub fn choose(setting: &str, windows: Option<&str>) -> &'static str {
    let windows = windows.and_then(|name| name.split('-').next()).unwrap_or_default().to_lowercase();
    known(setting).or_else(|| known(&windows)).unwrap_or(ELSEWHERE)
}

fn find(language: &str, key: &str) -> Option<String> {
    let (_, file) = LANGUAGES.iter().find(|(name, _)| *name == language)?;
    let texts: Value = serde_json::from_str(file).ok()?;
    texts.pointer(&format!("/{}", key.replace('.', "/")))?.as_str().map(Into::into)
}

/// The text named like "tray.quit". The file is read at each call: only a few texts are asked for, at the start.
pub fn text(language: &str, key: &str) -> String {
    find(language, key).or_else(|| find(FALLBACK, key)).unwrap_or_else(|| key.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_setting_comes_before_the_language_of_windows() {
        assert_eq!(choose("en", Some("tr-TR")), "en");
        assert_eq!(choose("system", Some("tr-TR")), "tr");
        assert_eq!(choose("de", Some("tr-TR")), "tr");
    }

    #[test]
    fn a_language_the_island_does_not_have() {
        assert_eq!(choose("system", Some("de-DE")), "en");
        assert_eq!(choose("system", None), "en");
    }

    #[test]
    fn a_text_in_each_language() {
        assert_eq!(text("tr", "tray.quit"), "Çıkış");
        assert_eq!(text("en", "tray.quit"), "Quit");
        assert_eq!(text("en", "tray.missing"), "tray.missing");
    }

    #[test]
    fn every_file_of_the_web_side_is_here() {
        let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/i18n");
        let mut files: Vec<String> = std::fs::read_dir(folder)
            .unwrap()
            .filter_map(|entry| entry.unwrap().file_name().to_str()?.strip_suffix(".json").map(Into::into))
            .collect();
        let mut here = LANGUAGES.map(|(name, _)| name.to_string()).to_vec();
        files.sort();
        here.sort();
        assert_eq!(files, here);
    }
}
