//! Signing in to a service on its own page in the browser, with PKCE. The answer comes to a port of this computer
//! that is open only meanwhile, so no password is ever typed in the island and nothing is open to the outside.

use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::thread;
use std::time::{Duration, Instant};

use crate::{web, win32};

/// How long the island waits for the user to finish on the page.
const PATIENCE: Duration = Duration::from_secs(5 * 60);

/// What the page is asked with.
pub struct Ask<'a> {
    pub redirect: &'a str,
    pub challenge: &'a str,
    pub state: &'a str,
}

/// What the service wants to see for a permission.
#[derive(Debug)]
pub struct Granted {
    pub code: String,
    pub verifier: String,
    pub redirect: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NotGranted {
    /// The user said no, did not answer, or stopped it.
    Refused,
    /// This computer could not do it.
    Failed,
}

/// The address the service sends the browser back to.
pub fn redirect(port: u16) -> String {
    format!("http://127.0.0.1:{port}/callback")
}

/// Opens the page and waits for its answer. `done`: what the browser says then, a text of our own.
pub fn ask(address: impl FnOnce(Ask) -> String, done: &str, stopped: impl Fn() -> bool) -> Result<Granted, NotGranted> {
    let failed = NotGranted::Failed;
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|_| failed)?;
    listener.set_nonblocking(true).map_err(|_| failed)?;
    let redirect = redirect(listener.local_addr().map_err(|_| failed)?.port());
    let verifier = web::base64url(&win32::random::<48>().ok_or(failed)?);
    let state = web::base64url(&win32::random::<16>().ok_or(failed)?);
    let challenge = web::base64url(&win32::sha256(verifier.as_bytes()).ok_or(failed)?);
    win32::open_address(&address(Ask { redirect: &redirect, challenge: &challenge, state: &state }));
    let end = Instant::now() + PATIENCE;
    loop {
        if Instant::now() > end || stopped() {
            return Err(NotGranted::Refused);
        }
        match listener.accept() {
            Ok((stream, _)) => {
                if let Some(found) = answer_browser(stream, &state, done) {
                    return found.map(|code| Granted { code, verifier, redirect });
                }
            }
            Err(_) => thread::sleep(Duration::from_millis(200)),
        }
    }
}

/// What the browser brought back: the code, or that the user said no. `None` when it is not the answer to this
/// sign-in, such as the browser asking for an icon.
fn parse_callback(request: &str, state: &str) -> Option<Result<String, NotGranted>> {
    let query = request.strip_prefix("GET /callback?")?.split_whitespace().next()?;
    if web::value(query, "state").as_deref() != Some(state) {
        return None;
    }
    Some(web::value(query, "code").ok_or(NotGranted::Refused))
}

fn page(text: &str) -> String {
    let body = format!(
        "<!doctype html><meta charset=\"utf-8\"><title>Dinamic Island</title>\
         <body style=\"background:#131417;color:#f5f5f7;font:600 20px system-ui;display:grid;place-content:center;height:100vh;margin:0\">{text}"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

fn answer_browser(mut stream: TcpStream, state: &str, text: &str) -> Option<Result<String, NotGranted>> {
    // Accepted from a listener that does not wait; the stream has to.
    stream.set_nonblocking(false).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    let mut request = [0u8; 4096];
    let length = stream.read(&mut request).ok()?;
    let found = parse_callback(&String::from_utf8_lossy(&request[..length]), state);
    let answer =
        if found.is_some() { page(text) } else { "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into() };
    let _ = stream.write_all(answer.as_bytes());
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_answer_to_this_sign_in_counts() {
        let request = |query: &str| format!("GET /callback?{query} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(parse_callback(&request("code=a%2Bb&state=s"), "s"), Some(Ok("a+b".into())));
        assert_eq!(parse_callback(&request("error=access_denied&state=s"), "s"), Some(Err(NotGranted::Refused)));
        assert_eq!(parse_callback(&request("code=ab&state=other"), "s"), None);
        assert_eq!(parse_callback("GET /favicon.ico HTTP/1.1", "s"), None);
    }

    #[test]
    fn the_browser_is_answered() {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let address = listener.local_addr().unwrap();
        let browser = thread::spawn(move || {
            let mut stream = TcpStream::connect(address).unwrap();
            stream.write_all(b"GET /callback?code=abc&state=s HTTP/1.1\r\n\r\n").unwrap();
            let mut text = String::new();
            stream.read_to_string(&mut text).unwrap();
            text
        });
        let (stream, _) = listener.accept().unwrap();
        assert_eq!(answer_browser(stream, "s", "Bağlandı"), Some(Ok("abc".into())));
        let text = browser.join().unwrap();
        assert!(text.starts_with("HTTP/1.1 200 OK") && text.ends_with("Bağlandı"));
    }

    #[test]
    fn the_hash_of_pkce() {
        // The example of RFC 7636.
        let hash = win32::sha256(b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk").unwrap();
        assert_eq!(web::base64url(&hash), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }
}
