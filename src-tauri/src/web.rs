//! Writing texts into the addresses of requests, and reading them back.

/// For a value in an address: everything but the plainest letters is written as "%C5".
pub fn escape(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'-' | b'.' | b'_' | b'~' => char::from(byte).to_string(),
            _ if byte.is_ascii_alphanumeric() => char::from(byte).to_string(),
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

/// The names and values as "a=1&b=2", for an address or a form.
pub fn form(values: &[(&str, &str)]) -> String {
    values.iter().map(|(name, value)| format!("{name}={}", escape(value))).collect::<Vec<_>>().join("&")
}

/// The value of `name` in "a=1&b=2".
pub fn value(form: &str, name: &str) -> Option<String> {
    let raw = form.split('&').find_map(|pair| pair.split_once('=').filter(|(key, _)| *key == name))?.1;
    let (mut bytes, mut rest) = (Vec::new(), raw.bytes());
    while let Some(byte) = rest.next() {
        bytes.push(match byte {
            b'%' => {
                let digits = [rest.next()?, rest.next()?];
                u8::from_str_radix(std::str::from_utf8(&digits).ok()?, 16).ok()?
            }
            b'+' => b' ',
            _ => byte,
        });
    }
    String::from_utf8(bytes).ok()
}

/// Bytes as text that needs no escaping in an address (base64url without padding).
pub fn base64url(bytes: &[u8]) -> String {
    const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut text = String::new();
    for three in bytes.chunks(3) {
        let all = three.iter().fold(0u32, |all, byte| all << 8 | u32::from(*byte)) << (8 * (3 - three.len()));
        for i in 0..=three.len() {
            text.push(char::from(LETTERS[(all >> (18 - 6 * i) & 63) as usize]));
        }
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_text_there_and_back() {
        assert_eq!(escape("Sürahi & 1"), "S%C3%BCrahi%20%26%201");
        let sent = form(&[("a", "Sürahi & 1"), ("b", "x")]);
        assert_eq!(value(&sent, "a").as_deref(), Some("Sürahi & 1"));
        assert_eq!(value(&sent, "b").as_deref(), Some("x"));
        assert_eq!(value("a=1+2", "a").as_deref(), Some("1 2"));
        assert_eq!(value(&sent, "c"), None);
        assert_eq!(value("a=%F", "a"), None);
    }

    #[test]
    fn base64url_as_in_its_standard() {
        assert_eq!(base64url(b""), "");
        assert_eq!(base64url(b"f"), "Zg");
        assert_eq!(base64url(b"fo"), "Zm8");
        assert_eq!(base64url(b"foobar"), "Zm9vYmFy");
        assert_eq!(base64url(&[0xfb, 0xff]), "-_8");
    }
}
