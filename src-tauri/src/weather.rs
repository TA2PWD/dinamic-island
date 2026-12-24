//! The weather of one or two places: where they are, their forecasts, and what is worth telling before it
//! comes. Read here and not by the tab, because the island tells of rain while it is closed.
//!
//! `win32.rs` finds the location and makes the requests. The services are Open-Meteo (the forecast and the
//! search) and BigDataCloud (the name of the user's own location); see docs/tabs/weather.md.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use std::{fs, io};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::{files, trace, win32};

const HOUR: u64 = 3600;
/// How old a forecast may be, in seconds.
const FRESH: u64 = 30 * 60;
/// The hours kept of a forecast: enough for the next day while there is no internet.
const KEPT_HOURS: usize = 48;
/// The chance from which rain or snow counts as coming. The same as in src/weather/state.ts.
const WET_CHANCE: u8 = 50;
/// In km/h: the wind, and its gusts. The same as in src/weather/state.ts.
const STRONG_WIND: f64 = 40.0;
const STRONG_GUSTS: f64 = 60.0;
/// How long before it starts rain is told, and wind and frost.
const TELL_RAIN: u64 = 3 * HOUR;
const TELL_LATER: u64 = 12 * HOUR;
/// In degrees. Within it, a new location is the same town: its name and forecast stay until the new ones come.
const NEAR: f64 = 0.1;

/// The weather now.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Now {
    temperature: f64,
    feels: f64,
    humidity: u8,
    wind: f64,
    /// The WMO weather code.
    code: u8,
    day: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Hour {
    /// Its start, in seconds since the Unix epoch.
    at: u64,
    temperature: f64,
    /// Of rain or snow, in percent.
    chance: u8,
    code: u8,
    day: bool,
    wind: f64,
    gusts: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Day {
    /// Its midnight, in seconds since the Unix epoch.
    at: u64,
    high: f64,
    low: f64,
    chance: u8,
    code: u8,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Forecast {
    /// When it was read, in seconds since the Unix epoch.
    read: u64,
    /// How far the place's clock is ahead of UTC, in seconds.
    offset: i32,
    now: Now,
    /// The first one is the hour it was read in.
    hours: Vec<Hour>,
    days: Vec<Day>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Place {
    id: u32,
    /// `None`: the user's location, whose name is not known.
    name: Option<String>,
    region: Option<String>,
    /// Two letters, like "TR".
    country: Option<String>,
    latitude: f64,
    longitude: f64,
    /// Follows the user's location. Only the first place does.
    here: bool,
    forecast: Option<Forecast>,
}

/// The tab's settings.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Choices {
    tell_rain: bool,
    tell_wind_and_frost: bool,
    in_notch: bool,
    fahrenheit: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Self { tell_rain: true, tell_wind_and_frost: true, in_notch: false, fahrenheit: false }
    }
}

/// Until when each is not told again, in seconds since the Unix epoch.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Told {
    rain: u64,
    wind: u64,
    frost: u64,
}

/// Why the last reading did not bring everything.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
enum Problem {
    Offline,
    /// A service gave no answer, or one that could not be read.
    Service,
    /// Windows does not give the location.
    Location,
}

/// Sent to the web side as `island://weather`, and kept in the file; the same as in src/weather/state.ts.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Weather {
    /// The first place follows the user's location.
    use_location: bool,
    /// At most two; the first is the primary one.
    places: Vec<Place>,
    choices: Choices,
    #[serde(skip_deserializing)]
    problem: Option<Problem>,
    told: Told,
    next_id: u32,
}

/// At the first start the user's location is shown.
impl Default for Weather {
    fn default() -> Self {
        Self { use_location: true, places: Vec::new(), choices: Choices::default(), problem: None, told: Told::default(), next_id: 1 }
    }
}

/// A place the search found.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Found {
    name: String,
    region: Option<String>,
    country: Option<String>,
    latitude: f64,
    longitude: f64,
    #[serde(default)]
    temperature: Option<f64>,
}

/// What the user does in the tab.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "do", rename_all = "kebab-case")]
pub enum Action {
    /// Try again.
    Read,
    UseLocation {
        on: bool,
    },
    Add {
        place: Found,
        primary: bool,
    },
    Remove {
        id: u32,
    },
    MakePrimary {
        id: u32,
    },
    Choose {
        choices: Choices,
    },
}

/// Sent to the web side as `island://event`; see `IslandEvent` in src/events/catalogue.ts. The times are in
/// seconds since the Unix epoch, `offset` is the place's.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Event {
    Rain { place: Option<String>, offset: i32, snow: bool, start: u64, end: Option<u64> },
    StrongWind { place: Option<String>, offset: i32, at: u64, speed: f64 },
    Frost { place: Option<String>, offset: i32, at: u64, temperature: f64, fahrenheit: bool },
}

const fn is_snow(code: u8) -> bool {
    matches!(code, 71..=77 | 85 | 86)
}

/// Rain, snow or a thunderstorm.
const fn is_wet(code: u8) -> bool {
    matches!(code, 51..=67 | 80..=82 | 95..=99) || is_snow(code)
}

/// The hours of the first spell that starts after now and at most `within` seconds later, and when it ends, if
/// that is known.
fn spell(hours: &[Hour], now: u64, within: u64, is: impl Fn(&Hour) -> bool) -> Option<(&[Hour], Option<u64>)> {
    let start = (1..hours.len()).find(|&i| is(&hours[i]) && !is(&hours[i - 1]) && hours[i].at > now)?;
    if hours[start].at > now + within {
        return None;
    }
    let length = hours[start..].iter().take_while(|hour| is(hour)).count();
    Some((&hours[start..start + length], hours.get(start + length).map(|hour| hour.at)))
}

impl Weather {
    /// What is worth telling of the first place, each thing once.
    fn tell(&mut self, now: u64) -> Vec<Event> {
        let mut events = Vec::new();
        let Some(Place { name, forecast: Some(forecast), .. }) = self.places.first() else { return events };
        let (hours, offset) = (&forecast.hours, forecast.offset);
        let over = |spell: &[Hour], end: Option<u64>| end.unwrap_or(spell[spell.len() - 1].at + HOUR);
        if self.choices.tell_rain
            && now >= self.told.rain
            && !is_wet(forecast.now.code)
            && let Some((spell, end)) = spell(hours, now, TELL_RAIN, |hour| hour.chance >= WET_CHANCE)
        {
            self.told.rain = over(spell, end);
            events.push(Event::Rain { place: name.clone(), offset, snow: is_snow(spell[0].code), start: spell[0].at, end });
        }
        if self.choices.tell_wind_and_frost {
            let strong = |hour: &Hour| hour.wind >= STRONG_WIND || hour.gusts >= STRONG_GUSTS;
            if now >= self.told.wind
                && let Some((spell, end)) = spell(hours, now, TELL_LATER, strong)
                && let Some(most) = spell.iter().max_by(|a, b| a.wind.max(a.gusts).total_cmp(&b.wind.max(b.gusts)))
            {
                self.told.wind = over(spell, end);
                events.push(Event::StrongWind { place: name.clone(), offset, at: most.at, speed: most.wind.max(most.gusts) });
            }
            if now >= self.told.frost
                && let Some((spell, end)) = spell(hours, now, TELL_LATER, |hour| hour.temperature <= 0.0)
                && let Some(least) = spell.iter().min_by(|a, b| a.temperature.total_cmp(&b.temperature))
            {
                self.told.frost = over(spell, end);
                let fahrenheit = self.choices.fahrenheit;
                events.push(Event::Frost { place: name.clone(), offset, at: least.at, temperature: least.temperature, fahrenheit });
            }
        }
        events
    }

    fn act(&mut self, action: Action) {
        let first = self.places.first().map(|place| place.id);
        match action {
            Action::Read => self.problem = None,
            Action::UseLocation { on } => {
                self.use_location = on;
                self.problem = None;
                // Turned off, the place stays where the location was last.
                if let (false, Some(place)) = (on, self.places.first_mut()) {
                    place.here = false;
                }
            }
            Action::Add { place, primary } => self.add(place, primary),
            Action::Remove { id } => {
                if self.places.len() > 1 {
                    self.places.retain(|place| place.id != id);
                }
            }
            Action::MakePrimary { id } => {
                if self.places.iter().skip(1).any(|place| place.id == id) {
                    self.fix();
                    self.places.swap(0, 1);
                }
            }
            Action::Choose { choices } => self.choices = choices,
        }
        if self.places.first().map(|place| place.id) != first {
            self.told = Told::default();
        }
    }

    /// No place follows the location any more.
    fn fix(&mut self) {
        self.use_location = false;
        for place in &mut self.places {
            place.here = false;
        }
    }

    fn add(&mut self, found: Found, primary: bool) {
        let Found { name, region, country, latitude, longitude, .. } = found;
        self.problem = None;
        // Already here: only its order can change.
        if let Some(at) = self.places.iter().position(|place| (place.latitude, place.longitude) == (latitude, longitude)) {
            if primary && at > 0 {
                self.fix();
                self.places.swap(0, at);
            }
            return;
        }
        let place = Place { id: self.next_id, name: Some(name), region, country, latitude, longitude, here: false, forecast: None };
        self.next_id += 1;
        // The first place there is, is the primary one, also when the location could not be found.
        if primary || self.places.is_empty() {
            self.fix();
            self.places.insert(0, place);
        } else {
            self.places.insert(1, place);
        }
        self.places.truncate(2);
    }

    /// The user's location is known. Tells whether its name has to be asked for.
    fn arrive(&mut self, (latitude, longitude): (f64, f64)) -> bool {
        if !self.use_location {
            return false;
        }
        if let Some(place) = self.places.first_mut().filter(|place| place.here) {
            if (place.latitude, place.longitude) == (latitude, longitude) {
                return place.name.is_none();
            }
            if (place.latitude - latitude).abs() > NEAR || (place.longitude - longitude).abs() > NEAR {
                (place.name, place.region, place.country, place.forecast) = (None, None, None, None);
                self.told = Told::default();
            }
            (place.latitude, place.longitude) = (latitude, longitude);
            return true;
        }
        // It was chosen by hand until now: it becomes the second place, unless there is one.
        let place = Place { id: self.next_id, name: None, region: None, country: None, latitude, longitude, here: true, forecast: None };
        self.next_id += 1;
        if self.places.len() > 1 {
            self.places.remove(0);
        }
        self.places.retain(|old| (old.latitude - latitude).abs() > NEAR || (old.longitude - longitude).abs() > NEAR);
        self.places.insert(0, place);
        self.told = Told::default();
        true
    }
}

impl Place {
    fn is_due(&self, now: u64) -> bool {
        // A clock that was set back counts as old too.
        self.forecast.as_ref().is_none_or(|forecast| now < forecast.read || now - forecast.read >= FRESH)
    }
}

/// To two decimals, about 1 km: no service needs to know more.
fn rounded((latitude, longitude): (f64, f64)) -> (f64, f64) {
    let round = |degrees: f64| (degrees * 100.0).round() / 100.0;
    (round(latitude), round(longitude))
}

fn forecast_url(latitude: f64, longitude: f64) -> String {
    format!(
        "https://api.open-meteo.com/v1/forecast?latitude={latitude}&longitude={longitude}\
         &current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day\
         &hourly=temperature_2m,precipitation_probability,weather_code,is_day,wind_speed_10m,wind_gusts_10m\
         &daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max\
         &timezone=auto&timeformat=unixtime&forecast_days=7"
    )
}

/// For the search: the temperature now at each place, all in one request.
fn temperatures_url(found: &[Found]) -> String {
    let list = |of: fn(&Found) -> f64| found.iter().map(|place| of(place).to_string()).collect::<Vec<_>>().join(",");
    format!(
        "https://api.open-meteo.com/v1/forecast?latitude={}&longitude={}&current=temperature_2m",
        list(|place| place.latitude),
        list(|place| place.longitude)
    )
}

fn search_url(text: &str, language: &str) -> String {
    let name: String =
        text.bytes().map(|byte| if byte.is_ascii_alphanumeric() { char::from(byte).to_string() } else { format!("%{byte:02X}") }).collect();
    format!("https://geocoding-api.open-meteo.com/v1/search?name={name}&count=8&language={language}")
}

fn name_url(latitude: f64, longitude: f64, language: &str) -> String {
    format!(
        "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude={latitude}&longitude={longitude}&localityLanguage={language}"
    )
}

fn number(value: &Value) -> Option<f64> {
    value.as_f64()
}

fn small(value: &Value) -> Option<u8> {
    value.as_f64().map(|number| number.clamp(0.0, 255.0) as u8)
}

fn word(value: &Value) -> Option<String> {
    value.as_str().filter(|text| !text.is_empty()).map(Into::into)
}

/// Reads the answer of `forecast_url`. An hour or a day with something missing is left out.
fn parse_forecast(text: &str, now: u64) -> Option<Forecast> {
    let all: Value = serde_json::from_str(text).ok()?;
    let current = &all["current"];
    let rows = |part: &str| all[part]["time"].as_array().map_or(0, Vec::len);
    let hour = |i: usize| {
        let hourly = |name: &str| &all["hourly"][name][i];
        Some(Hour {
            at: hourly("time").as_u64()?,
            temperature: number(hourly("temperature_2m"))?,
            chance: small(hourly("precipitation_probability")).unwrap_or(0),
            code: small(hourly("weather_code"))?,
            day: small(hourly("is_day"))? == 1,
            wind: number(hourly("wind_speed_10m")).unwrap_or(0.0),
            gusts: number(hourly("wind_gusts_10m")).unwrap_or(0.0),
        })
    };
    let day = |i: usize| {
        let daily = |name: &str| &all["daily"][name][i];
        Some(Day {
            at: daily("time").as_u64()?,
            high: number(daily("temperature_2m_max"))?,
            low: number(daily("temperature_2m_min"))?,
            chance: small(daily("precipitation_probability_max")).unwrap_or(0),
            code: small(daily("weather_code"))?,
        })
    };
    let forecast = Forecast {
        read: now,
        offset: all["utc_offset_seconds"].as_i64()? as i32,
        now: Now {
            temperature: number(&current["temperature_2m"])?,
            feels: number(&current["apparent_temperature"])?,
            humidity: small(&current["relative_humidity_2m"])?,
            wind: number(&current["wind_speed_10m"])?,
            code: small(&current["weather_code"])?,
            day: small(&current["is_day"])? == 1,
        },
        hours: (0..rows("hourly")).filter_map(hour).filter(|hour| hour.at + HOUR > now).take(KEPT_HOURS).collect(),
        days: (0..rows("daily")).filter_map(day).collect(),
    };
    (!forecast.hours.is_empty() && !forecast.days.is_empty()).then_some(forecast)
}

/// Reads the answer of `search_url`; without a match it has no `results`.
fn parse_search(text: &str) -> Option<Vec<Found>> {
    let all: Value = serde_json::from_str(text).ok()?;
    let found = |place: &Value| {
        Some(Found {
            name: word(&place["name"])?,
            region: word(&place["admin1"]),
            country: word(&place["country_code"]),
            latitude: number(&place["latitude"])?,
            longitude: number(&place["longitude"])?,
            temperature: None,
        })
    };
    Some(all["results"].as_array().map(|places| places.iter().filter_map(found).collect()).unwrap_or_default())
}

/// Reads the answer of `temperatures_url`: a list, or without one the only place.
fn parse_temperatures(text: &str) -> Vec<Option<f64>> {
    let of = |place: &Value| number(&place["current"]["temperature_2m"]);
    match serde_json::from_str(text) {
        Ok(Value::Array(places)) => places.iter().map(of).collect(),
        Ok(place) => vec![of(&place)],
        Err(_) => Vec::new(),
    }
}

/// Reads the answer of `name_url`: the district, or else the city, or else the locality; then the region and
/// the country.
fn parse_name(text: &str) -> Option<(String, Option<String>, Option<String>)> {
    let all: Value = serde_json::from_str(text).ok()?;
    let areas = all["localityInfo"]["administrative"].as_array();
    let district = areas.and_then(|areas| areas.iter().find(|area| area["adminLevel"] == 6)).and_then(|area| word(&area["name"]));
    let name = district.or_else(|| word(&all["city"])).or_else(|| word(&all["locality"]))?;
    Some((name, word(&all["principalSubdivision"]), word(&all["countryCode"])))
}

/// The places with this name, with their temperature now. `None` without an answer.
pub fn search(text: &str, language: &str) -> Option<Vec<Found>> {
    let mut found = parse_search(&win32::fetch(&search_url(text, language)).ok()?)?;
    if !found.is_empty()
        && let Ok(answer) = win32::fetch(&temperatures_url(&found))
    {
        for (place, temperature) in found.iter_mut().zip(parse_temperatures(&answer)) {
            place.temperature = temperature;
        }
    }
    Some(found)
}

const FILE: &str = "weather.json";
/// A file that could not be read is moved here, not lost.
const BROKEN: &str = "weather.broken.json";

fn load(dir: &Path) -> Weather {
    let file = dir.join(FILE);
    let Ok(text) = fs::read_to_string(&file) else { return Weather::default() };
    serde_json::from_str(&text).unwrap_or_else(|_| {
        let _ = fs::rename(&file, dir.join(BROKEN));
        Weather::default()
    })
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |since| since.as_secs())
}

/// What wakes the weather's thread.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Wake {
    /// The web side has begun to listen.
    Announce,
    /// The connection has changed.
    Network,
    /// The computer slept.
    Resume,
    /// The user changed the places, or asked to try again.
    Changed,
}

/// The weather of the running app.
pub struct Keeper {
    weather: Mutex<Weather>,
    folder: PathBuf,
    wake: Sender<Wake>,
}

impl Keeper {
    pub fn new(folder: PathBuf, wake: Sender<Wake>) -> Self {
        Self { weather: Mutex::new(load(&folder)), folder, wake }
    }

    pub fn weather(&self) -> Weather {
        self.weather.lock().unwrap().clone()
    }

    pub fn wake(&self, wake: Wake) {
        // Fails only once the weather's thread has ended, and then the app is ending too.
        let _ = self.wake.send(wake);
    }

    /// Changes the weather, keeps it in the file and tells the web side.
    fn change<T>(&self, app: &AppHandle, change: impl FnOnce(&mut Weather) -> T) -> T {
        let mut weather = self.weather.lock().unwrap();
        let before = weather.clone();
        let result = change(&mut weather);
        if *weather != before {
            let written = serde_json::to_string(&*weather).map_err(io::Error::from);
            if let Err(error) = written.and_then(|text| files::replace(&self.folder, FILE, &text)) {
                eprintln!("the weather could not be written: {error}");
            }
            let _ = app.emit("island://weather", &*weather);
        }
        result
    }

    pub fn act(&self, app: &AppHandle, action: Action) {
        let reads = !matches!(action, Action::Choose { .. } | Action::Remove { .. });
        self.change(app, |weather| weather.act(action));
        if reads {
            self.wake(Wake::Changed);
        }
    }

    /// Finds the user's location, and its name if it is a new one.
    fn locate(&self, app: &AppHandle, language: &str) -> Option<Problem> {
        let here = match win32::location() {
            Ok(here) => rounded(here),
            Err(win32::NoLocation::Denied) => return Some(Problem::Location),
            // With a place from before, that one is good enough.
            Err(win32::NoLocation::Failed) => return self.weather().places.is_empty().then_some(Problem::Service),
        };
        if self.change(app, |weather| weather.arrive(here)) {
            let named = win32::fetch(&name_url(here.0, here.1, language)).ok().and_then(|answer| parse_name(&answer));
            if let Some((name, region, country)) = named {
                self.change(app, |weather| {
                    if let Some(place) = weather.places.first_mut().filter(|p| p.here && (p.latitude, p.longitude) == here) {
                        (place.name, place.region, place.country) = (Some(name), region, country);
                    }
                });
            }
        }
        None
    }

    /// Reads what is old, or everything. Tells whether it all came.
    fn read(&self, app: &AppHandle, everything: bool, online: impl Fn() -> bool, language: &str) -> bool {
        let weather = self.weather();
        let located = weather.places.first().is_some_and(|place| place.here && !place.is_due(now()));
        let mut problem = weather.problem.filter(|problem| *problem == Problem::Location && located);
        if weather.use_location && (everything || !located) {
            problem = self.locate(app, language);
        }
        for place in self.weather().places.iter().filter(|place| everything || place.is_due(now())) {
            let answer = win32::fetch(&forecast_url(place.latitude, place.longitude));
            let Some(forecast) = answer.ok().and_then(|answer| parse_forecast(&answer, now())) else {
                problem = Some(Problem::Service);
                continue;
            };
            // The place may have been removed or have moved since it was asked for.
            self.change(app, |weather| {
                let same = |p: &&mut Place| p.id == place.id && (p.latitude, p.longitude) == (place.latitude, place.longitude);
                if let Some(place) = weather.places.iter_mut().find(same) {
                    place.forecast = Some(forecast);
                }
            });
        }
        if problem == Some(Problem::Service) && !online() {
            problem = Some(Problem::Offline);
        }
        trace::mark("weather", format_args!("{problem:?}"));
        let events = self.change(app, |weather| {
            weather.problem = problem;
            weather.tell(now())
        });
        for event in &events {
            let _ = app.emit("island://event", event);
        }
        problem.is_none()
    }

    /// How long to rest before the next reading, after this many failed ones.
    fn rest(&self, failed: u32) -> Duration {
        let weather = self.weather.lock().unwrap();
        if weather.places.is_empty() && weather.problem == Some(Problem::Location) {
            // Asks only Windows, and the user may be turning the permission on right now.
            return Duration::from_secs(15);
        }
        if failed > 0 && weather.problem != Some(Problem::Location) {
            return Duration::from_secs((60 << (failed - 1).min(4)).min(FRESH));
        }
        let oldest = weather.places.iter().filter_map(|place| place.forecast.as_ref()).map(|forecast| forecast.read).min();
        Duration::from_secs(oldest.map_or(60, |read| (read + FRESH).saturating_sub(now()).clamp(60, FRESH)))
    }
}

/// Reads the weather every half hour, when the internet comes back and when the computer wakes, until the app
/// ends. Rests until the web side listens. `language`: the island's own, for the name of the location.
pub fn follow(app: AppHandle, wakes: Receiver<Wake>, language: impl Fn() -> &'static str) {
    let keeper = app.state::<Keeper>();
    let wake = |wake: Wake| {
        let sender = Mutex::new(keeper.wake.clone());
        move || {
            let _ = sender.lock().unwrap().send(wake);
        }
    };
    let network = win32::Network::new(wake(Wake::Network));
    win32::follow_resume(wake(Wake::Resume));
    let mut listening = false;
    let mut failed = 0;
    loop {
        let woken =
            if listening { wakes.recv_timeout(keeper.rest(failed)) } else { wakes.recv().map_err(|_| RecvTimeoutError::Disconnected) };
        let everything = match woken {
            Ok(Wake::Announce) => {
                listening = true;
                false
            }
            Ok(Wake::Network) if !network.online() => {
                keeper.change(&app, |weather| weather.problem = Some(Problem::Offline));
                continue;
            }
            Ok(Wake::Network) => keeper.weather.lock().unwrap().problem.is_some(),
            Ok(Wake::Resume) => true,
            Ok(Wake::Changed) | Err(RecvTimeoutError::Timeout) => false,
            Err(RecvTimeoutError::Disconnected) => return,
        };
        if listening {
            failed = if keeper.read(&app, everything, || network.online(), language()) { 0 } else { failed + 1 };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const START: u64 = 1_800_000_000;

    fn hour(i: u64) -> Hour {
        Hour { at: START + i * HOUR, temperature: 8.0, chance: 10, code: 3, day: false, wind: 10.0, gusts: 20.0 }
    }

    /// One place, 48 calm hours, and what `change` makes of them. It is 10 minutes past the first hour.
    fn weather(change: impl Fn(u64, &mut Hour)) -> Weather {
        let hours = (0..48)
            .map(|i| {
                let mut hour = hour(i);
                change(i, &mut hour);
                hour
            })
            .collect();
        let now = Now { temperature: 9.0, feels: 7.0, humidity: 72, wind: 14.0, code: 3, day: false };
        let mut weather = Weather::default();
        weather.act(Action::Add { place: found("Ankara", 39.92), primary: true });
        weather.places[0].forecast = Some(Forecast { read: START, offset: 10_800, now, hours, days: Vec::new() });
        weather
    }

    const NOW: u64 = START + 600;

    fn found(name: &str, latitude: f64) -> Found {
        Found { name: name.into(), region: None, country: Some("TR".into()), latitude, longitude: 32.85, temperature: None }
    }

    fn names(weather: &Weather) -> Vec<&str> {
        weather.places.iter().map(|place| place.name.as_deref().unwrap_or("here")).collect()
    }

    #[test]
    fn rain_is_told_once_at_most_three_hours_before() {
        let rain = |i: u64, hour: &mut Hour| {
            if (3..6).contains(&i) {
                hour.chance = 80
            }
        };
        let mut coming = weather(rain);
        let event =
            Event::Rain { place: Some("Ankara".into()), offset: 10_800, snow: false, start: START + 3 * HOUR, end: Some(START + 6 * HOUR) };
        assert_eq!(coming.tell(NOW), [event]);
        assert_eq!(coming.tell(NOW + HOUR), []);
        assert_eq!(
            weather(|i, hour| if i == 4 {
                hour.chance = 80
            })
            .tell(NOW),
            []
        );
        assert_eq!(
            weather(|i, hour| if i == 2 {
                hour.chance = 49
            })
            .tell(NOW),
            []
        );
    }

    #[test]
    fn rain_is_not_told_while_it_rains_or_when_turned_off() {
        let rain = |i: u64, hour: &mut Hour| {
            if i == 2 {
                hour.chance = 80
            }
        };
        let mut raining = weather(rain);
        raining.places[0].forecast.as_mut().unwrap().now.code = 61;
        assert_eq!(raining.tell(NOW), []);
        let mut off = weather(rain);
        off.choices.tell_rain = false;
        assert_eq!(off.tell(NOW), []);
    }

    #[test]
    fn snow_is_told_as_snow() {
        let snow = |i: u64, hour: &mut Hour| {
            if i > 1 {
                (hour.chance, hour.code) = (90, 73)
            }
        };
        assert!(matches!(weather(snow).tell(NOW)[..], [Event::Rain { snow: true, end: None, .. }]));
    }

    #[test]
    fn wind_and_frost_are_told_with_their_worst_hour() {
        let mut windy = weather(|i, hour| {
            if (8..12).contains(&i) {
                hour.gusts = if i == 10 { 85.0 } else { 61.0 };
            }
        });
        let events = windy.tell(NOW);
        assert_eq!(events, [Event::StrongWind { place: Some("Ankara".into()), offset: 10_800, at: START + 10 * HOUR, speed: 85.0 }]);
        assert_eq!(windy.tell(NOW + HOUR), []);

        let mut cold = weather(|i, hour| {
            if (6..9).contains(&i) {
                hour.temperature = -(i as f64 - 5.0)
            }
        });
        assert!(matches!(cold.tell(NOW)[..], [Event::Frost { temperature: -3.0, .. }]));
        assert_eq!(weather(|_, hour| hour.temperature = -4.0).tell(NOW), []);
    }

    #[test]
    fn the_second_place_is_replaced_and_can_become_the_first() {
        let mut weather = Weather::default();
        assert!(weather.arrive((41.0, 29.0)));
        assert!(weather.places[0].here);
        weather.act(Action::Add { place: found("Ankara", 39.92), primary: false });
        weather.act(Action::Add { place: found("Bursa", 40.18), primary: false });
        assert_eq!(names(&weather), ["here", "Bursa"]);
        assert!(weather.use_location);

        weather.act(Action::MakePrimary { id: weather.places[1].id });
        assert_eq!(names(&weather), ["Bursa", "here"]);
        assert!(!weather.use_location && !weather.places[1].here);

        weather.act(Action::Remove { id: weather.places[1].id });
        weather.act(Action::Remove { id: weather.places[0].id });
        assert_eq!(names(&weather), ["Bursa"]);
    }

    #[test]
    fn adding_a_primary_place_moves_the_first_one_down() {
        let mut weather = Weather::default();
        weather.act(Action::Add { place: found("Ankara", 39.92), primary: false });
        assert!(!weather.use_location, "the only place is the primary one, chosen by hand");
        weather.act(Action::Add { place: found("Bursa", 40.18), primary: true });
        assert_eq!(names(&weather), ["Bursa", "Ankara"]);
        weather.act(Action::Add { place: found("Ankara", 39.92), primary: true });
        assert_eq!(names(&weather), ["Ankara", "Bursa"]);
    }

    #[test]
    fn the_location_turned_on_again_keeps_a_place_chosen_by_hand() {
        let mut weather = Weather::default();
        weather.act(Action::Add { place: found("Ankara", 39.92), primary: true });
        weather.act(Action::UseLocation { on: true });
        assert!(weather.arrive((41.0, 29.0)));
        assert_eq!(names(&weather), ["here", "Ankara"]);
        weather.act(Action::UseLocation { on: false });
        assert!(!weather.places[0].here);
        assert!(!weather.arrive((38.0, 27.0)), "turned off while it was being found");
        // The same spot again does not leave it twice.
        weather.act(Action::Remove { id: weather.places[1].id });
        weather.act(Action::UseLocation { on: true });
        weather.arrive((41.01, 29.0));
        assert_eq!(names(&weather), ["here"]);
    }

    #[test]
    fn a_new_location_is_named_again_and_a_near_one_keeps_its_forecast() {
        let mut weather = weather(|_, _| ());
        weather.use_location = true;
        weather.places[0].here = true;
        let (latitude, longitude) = (weather.places[0].latitude, weather.places[0].longitude);
        assert!(!weather.arrive((latitude, longitude)));
        assert!(weather.arrive((latitude + 0.01, longitude)));
        assert!(weather.places[0].forecast.is_some());
        assert!(weather.arrive((latitude + 1.0, longitude)));
        assert!(weather.places[0].forecast.is_none() && weather.places[0].name.is_none());
    }

    #[test]
    fn the_location_is_rounded_and_names_are_written_for_an_address() {
        assert_eq!(rounded((40.990_51, 29.029_49)), (40.99, 29.03));
        assert!(search_url("Kadı köy&", "tr").ends_with("?name=Kad%C4%B1%20k%C3%B6y%26&count=8&language=tr"));
        assert!(temperatures_url(&[found("a", 1.5), found("b", 2.0)]).contains("latitude=1.5,2&longitude=32.85,32.85"));
    }

    #[test]
    fn a_forecast_is_read() {
        let text = format!(
            r#"{{"utc_offset_seconds":10800,
            "current":{{"temperature_2m":9.4,"apparent_temperature":7,"relative_humidity_2m":72,"wind_speed_10m":14.2,"weather_code":2,"is_day":0}},
            "hourly":{{"time":[{},{START},{}],"temperature_2m":[9,8,null],"precipitation_probability":[0,null,5],"weather_code":[1,2,3],
              "is_day":[0,0,0],"wind_speed_10m":[1,2,3],"wind_gusts_10m":[1,2,3]}},
            "daily":{{"time":[{START}],"temperature_2m_max":[11],"temperature_2m_min":[5],"weather_code":[61],"precipitation_probability_max":[90]}}}}"#,
            START - HOUR,
            START + HOUR
        );
        let forecast = parse_forecast(&text, NOW).unwrap();
        assert_eq!(forecast.now.temperature, 9.4);
        // The hour that is over and the one without a temperature are left out.
        assert_eq!(forecast.hours, [Hour { chance: 0, code: 2, wind: 2.0, gusts: 2.0, ..hour(0) }]);
        assert_eq!(forecast.days[0].chance, 90);
        assert_eq!(parse_forecast(r#"{"error":true}"#, NOW), None);
        assert_eq!(parse_forecast("<html>", NOW), None);
    }

    #[test]
    fn names_and_places_are_read() {
        let district = r#"{"city":"İstanbul","locality":"Caferağa","principalSubdivision":"İstanbul","countryCode":"TR",
            "localityInfo":{"administrative":[{"adminLevel":4,"name":"İstanbul"},{"adminLevel":6,"name":"Kadıköy"}]}}"#;
        assert_eq!(parse_name(district), Some(("Kadıköy".into(), Some("İstanbul".into()), Some("TR".into()))));
        assert_eq!(parse_name(r#"{"city":"","locality":"Oia"}"#), Some(("Oia".into(), None, None)));
        assert_eq!(parse_name("{}"), None);
        assert_eq!(parse_search(r#"{"generationtime_ms":0.1}"#), Some(Vec::new()));
        let one = parse_search(r#"{"results":[{"name":"İzmir","latitude":38.4,"longitude":27.1,"country_code":"TR"}]}"#).unwrap();
        assert_eq!((one[0].name.as_str(), &one[0].region), ("İzmir", &None));
        assert_eq!(parse_temperatures(r#"[{"current":{"temperature_2m":6}},{}]"#), [Some(6.0), None]);
        assert_eq!(parse_temperatures(r#"{"current":{"temperature_2m":6}}"#), [Some(6.0)]);
    }

    #[test]
    fn the_file_keeps_everything_but_the_problem() {
        let mut kept = weather(|_, _| ());
        kept.problem = Some(Problem::Offline);
        let read: Weather = serde_json::from_str(&serde_json::to_string(&kept).unwrap()).unwrap();
        assert_eq!(read, Weather { problem: None, ..kept });
        assert!(serde_json::from_str::<Weather>("{}").unwrap().use_location);
    }

    #[test]
    fn events_are_named_as_the_web_side_expects() {
        let wind = Event::StrongWind { place: None, offset: 0, at: 5, speed: 85.0 };
        assert_eq!(serde_json::to_string(&wind).unwrap(), r#"{"kind":"strong-wind","place":null,"offset":0,"at":5,"speed":85.0}"#);
        assert_eq!(serde_json::from_str::<Action>(r#"{"do":"use-location","on":true}"#).unwrap(), Action::UseLocation { on: true });
    }

    /// Asks the real services about a public place, and Windows whether it gives the location. Run by hand:
    /// `cargo test --lib the_services_answer -- --ignored --nocapture`
    #[test]
    #[ignore = "needs the internet"]
    fn the_services_answer() {
        let ankara = win32::fetch(&forecast_url(39.92, 32.85)).unwrap();
        assert!(parse_forecast(&ankara, now()).unwrap().hours.len() > 40);
        let found = search("izm", "tr").unwrap();
        assert!(found.iter().any(|place| place.name == "İzmir" && place.temperature.is_some()), "{found:?}");
        assert!(win32::fetch("https://api.open-meteo.com/v1/forecast?latitude=x").is_err());
        // Never the location itself.
        println!("the location: {:?}", win32::location().map(|_| "found"));
    }
}
