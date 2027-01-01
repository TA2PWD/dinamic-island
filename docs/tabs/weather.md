# Weather

Weather shows the weather of one or two places. The primary place also shows on the Home tab. From the start it
is the user's location; the user can change it later, or add a second place.

This document is the plan of the tab, agreed with the user.

## Purpose

- See the weather now, the next hours and the next seven days.
- Know before the rain, a strong wind or frost starts.
- Compare two places, such as home and a city the user is going to.

## Status

Built; its motion has only been seen in a browser so far. The parts:

| File | Role |
|---|---|
| [`src-tauri/src/weather.rs`](../../src-tauri/src/weather.rs) | Keeps the places, their forecasts and the tab's choices; reads the services; tells of rain, wind and frost. The rules are plain functions with tests |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `location`, `fetch`, `follow_resume`, `open_location_settings` |
| [`src/weather/`](../../src/weather/) | The weather on the web side, outside the tab because the notch and the capsule show it too: `state.ts` the types and what the summary sentences say, `text.ts` the words, `store.ts` `useWeather`, `act` and `searchPlaces` |
| [`src/tabs/weather/`](../../src/tabs/weather/) | The tab: `WeatherPanel` picks the screen; `Forecasts`, `Places`, `Search` and `WeatherSettings` are the screens, and `parts` what they share. Their motion: `moves.ts` the cards, the search field and the unit, `live.ts` the icons that play, `shown.ts` when nothing moves |
| [`styles/tabs/weather.css`](../../src/assets/styles/tabs/weather.css), [`icons/weather/`](../../src/assets/icons/weather/) | The tab's styles, and the weather icons in their own colours |

## Figma

- **Page:** Weather, `112:1498`.
- **Motion:** the "Geçişler" section, `674:1711`.
- **Tab icon:** a sun behind a cloud; it fills when selected. See the Tab icons page (`135:1670`),
  number 18.
- **Colours:** the chance of rain is written in blue under each hour and day.

## Screens

Every view has the same top row: Today and 7 days on the left; on the right, Add place (only while there
is one place), the places button and the settings button.

### One place, today

The tab opens like this when there is one place, as at the first start.

- On the left, the now card: the place with a location pin, the temperature with an icon, the condition
  (such as "Partly cloudy"), and rows for feels like, wind and humidity.
- On the right, the hours card: a sentence that sums up the next hours (such as "Rain starts at 23.00"),
  the day's high and low, and one column per hour. The first column is "Now" and is raised.
- Each column shows the hour, an icon, the temperature and the chance of rain. The hours scroll with the
  wheel.

### One place, 7 days

- A sentence that sums up the week, such as "Snow expected on Thursday", and the place's name.
- One column per day, starting with Today: the day, an icon, the high, the low and the chance of rain.

### Two places

The tab opens like this when two places are added; there is no need to choose a place.

- Two place cards side by side. The primary place is on the left and is marked "Primary"; the other is
  marked "Second place".
- In Today, each card shows the temperature, an icon, a sentence (such as "Clearing at night, frost
  likely"), the next four hours, and the day's high and low.
- In 7 days, each card shows the seven days, and the choice applies to both cards.

### Places

Opened by the places button.

- A switch: Use my location for the primary place. On from the start. Beside it stands that the approximate location is
  sent to the weather and place-name services.
- Search place, at the right of the top row, opens the search.
- One row per place, with its region and the temperature now. The primary row says "Primary", and
  whether it is taken from the location and shown on Home.
- Hovering the other row shows Remove and Make primary.
- Turning the switch off keeps the primary place where the location was last. Turning it on makes the location the
  primary place; a place chosen by hand becomes the second one, unless there is one already.
- At most two places. A note explains what happens when the second place is made primary: the location
  switch turns off, and the first place stays as the second place.

### Other screens

| Screen | What shows |
|---|---|
| Searching for a place | Opened by Add place or Search place. A search field and the matching places with their region and temperature. Hovering a row shows Make primary and Add. When there are already two places, the chosen place takes the second place's spot |
| The card on Home | Always shows the primary place. A click opens this tab. See [home.md](home.md) |
| No internet | The last forecast stays, and the top row says "No internet, last update 19.40" in the warning colour. When there is internet but the service does not answer: "Not updated, last update 19.40" |
| Location off | When Windows has not given location permission and no place is known yet: "Your location cannot be reached", with Open Windows setting and Search place |
| Loading | At the first start and after a place is chosen, until the first forecast comes: "Getting the weather". While the location is used, it says under it that the approximate location is sent to the weather and place-name services |
| Failed | The first forecast could not be read and there is no old one: "The weather could not be read", that it is tried again by itself, and Try again. Without any place, Search place too |
| Settings | See [Settings](#settings) |

### Motion

Chosen by the user on 2027-01-01 and drawn first: sixteen scenes with their timings, in the "Geçişler" section. In the code they are `WEATHER` in `island.ts` and
`--motion-weather-*` in `motion.css`; the slides are `SWAP`. What changes while the tab is hidden does not move when it is shown.

- **Today and 7 days:** the ground of the button glides. The hours card widens to the left into the card of the week and the now card fades; the columns come from left to right, and the
  same the other way round. With two places the cards stay and only what they hold changes (`useHomeMoves`).
- **A new forecast:** only the digits that change roll ([`Digits`](../systems/ui.md#components)), a large icon beside them glides along when the number gets wider, and an icon that
  changes shrinks while the new one grows.
- **On the hour** the column that is over fades and the others glide to the left; the ground of "Now" stays ([`useCardMoves`](../../src/ui/useCardMoves.ts)).
- **While the weather is read** the sun sways behind the cloud. Then the large card splits into the cards of the forecast, and what they hold comes in turn. When it fails the icon shakes
  its head once.
- **A second place:** the search fades, the first card narrows and the new one grows from the edge. A faint light passes through it until its forecast is there.
- **Places:** after Make primary the rows pass over each other, the tag and the blue go to the new primary place and the switch slides. A removed row fades and the note glides up.
- **The search:** Add place and Search place stretch to the left into the field, and the field becomes the button again (`useSearchStretch`). The results rise one after the other; with
  every letter those that stay glide and the others fade.
- **The large icon** plays once when the tab opens and when the pointer comes over its card (`play` in `live.ts`): the rays turn, the cloud sways, the drops fall, the lightning flashes.
- **No internet:** the warning comes from the right as Add place fades, and they change back.
- **Another unit** is taken 300 ms after the forecasts are back, so that the temperatures are seen to roll (`useUnit`).
- **Places and Settings** come from the right, and the forecasts come back from the left ([`Swap`](../systems/ui.md#components)).
- **Under the pointer** the buttons of a row grow in while its temperature fades.

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Place Card` | Today; 7 days. The Today view contains the Home tab's weather card |
| `Weather Column` | Normal; now. Used for both hours and days |

With them are the tab's icons: location, primary, add, wind, sun, sun and cloud, snow, fog, thunder and frost. The moon,
cloud and rain icons come from the Home tab.

## Data

| Data | Notes |
|---|---|
| Places: name, region, coordinates, primary or not, from the location or chosen by hand | At most two |
| Now: temperature, condition, feels like, wind, humidity | Per place |
| Hourly: temperature, condition, chance of rain | Per place |
| Daily for 7 days: high, low, condition, chance of rain | Per place |
| A summary sentence for the next hours and for the week | |
| When the forecast was last read | Shown when there is no internet |

### Where it comes from

| What | Service | Terms |
|---|---|---|
| The forecast, and searching for a place | [Open-Meteo](https://open-meteo.com/en/terms) | No key. Free for non-commercial use under 10,000 calls a day. The source must be shown (CC BY 4.0) |
| The name of the user's location | [BigDataCloud](https://www.bigdatacloud.com/docs/article/fair-use-policy-for-free-client-side-reverse-geocoding-api), its free reverse geocoding | No key. Only for the device's own current location, asked from that device |
| The location | Windows | Needs the location permission of Windows |

- The settings screen names both services.
- **Reading.** The Rust side (`follow`) reads the forecast every 30 minutes, when the internet comes back and when the
  computer wakes. After a failure it tries again after 1 minute, then 2, 4 and so on, up to 30. It keeps the last
  forecast and the tab's choices in `weather.json`, so they are there at the next start; a file that cannot be read is set
  aside as `weather.broken.json`.
- **No location.** While Windows gives none and there is no place, it is asked again every 15 seconds, so the weather
  comes soon after the permission is turned on. With a place known from before, that one goes on.
- **Requests** go through WinHTTP, Windows's own client, and carry no name for the app; see
  [decision 033](../planning/decisions.md#033-the-weather-its-services-and-the-location).
- **The location is rounded** to two decimals, about 1 km, before it is sent anywhere. It is read again with each
  forecast. Within 0.1° it is the same town: the old name and forecast stay until the new ones come.
- **The place's name** is asked for only when the rounded location has changed. It is the district (`adminLevel` 6, such
  as Kadıköy), or else the city, or else the locality. Without an answer the place is called "My location".
- A place found by searching has its name from the search, in the language of the island.
- Times are those of the place, not of the computer.

### The summary sentences

The service gives numbers and a weather code, not sentences. The sentences are our own rules, in Turkish and English. The
first that fits is used:

1. Rain or snow that starts within a day, or the hour at which it stops.
2. Frost, then strong wind, within 12 hours or already there.
3. The general condition, such as "Cloudy all day": the most common one of the next 12 hours.

For the week: snow, then rain, then frost, on the first day that has it; else the most common condition.

### The limits

| What | When |
|---|---|
| Rain or snow is coming | The chance is at least 50 %, and it does not rain or snow now |
| Strong wind | 40 km/h or more, or gusts of 60 km/h or more |
| Frost | 0° or below |

## Actions

- Switch between Today and 7 days.
- Add, remove and search for places; make a place primary.
- Use the location for the primary place, or open the Windows location setting.
- Open this tab from the card on Home.

## Events

Three events, drawn on the Closed island page (`0:1`), in the Notification, calendar and weather group. All are
for the primary place only. See
[events.md](../systems/events.md).

| Event | When | Capsule | Time on screen | After |
|---|---|---|---|---|
| Rain coming | Once, at most 3 hours before rain starts. Snow is told the same way: "Snow starts at 23.00" | A drop icon, "Rain starts at 23.00", the place and until when, and a Show button | 6 s | Nothing stays |
| Strong wind | Once, when it is expected within 12 hours | A wind icon, "Strong wind", the place, the time and the speed, and a Show button | 6 s | Nothing stays |
| Frost | Once, when it is expected within 12 hours | A snowflake, "Frost expected", the place, the time and the temperature, and a Show button | 6 s | Nothing stays |

The wind and the frost are told with their worst hour. "Until morning" is said when the rain stops between 5 and 10.
Nothing is told again until what was told is over. What has already begun is not told.

Show opens this tab. In quiet hours and during a focus round no capsule comes out; the event goes to the missed list.

## Settings

Inside the tab, the settings button opens four switches. The alerts are for the primary place only.

| Setting | Drawn as |
|---|---|
| Tell me before rain starts | On |
| Tell me about strong wind and frost | On |
| Show the temperature in the notch | Off |
| Show the temperature in Fahrenheit | Off |

The temperature in the notch stands in the date's place: the weather's icon and "9°". It is the last in the order of the
traces, so any trace, such as a timer, takes its place.

The services' names stand at the right of the settings screen's top row.

## Scope

The weather card on Home belongs to the Home tab; see [home.md](home.md).

## Testing

- `weather.rs`: what is told and when, once; adding, replacing, swapping and removing places; the location coming and
  moving; reading the services' answers; the file. `the_services_answer` asks the real services about a public place, by
  hand: `cargo test --lib the_services_answer -- --ignored --nocapture`.
- `weather.test.ts`: the summary sentences, the place's own hours, temperatures, icons, names and the capsules' texts.
- In a plain browser, set the weather from the console:
  `dispatchEvent(new CustomEvent("weather", { detail: { problem: "offline" } }))`
  The motion was looked at there frame by frame, slowed down, with a made-up Rust side that answers to the commands.

## Known gaps

- The location's name keeps the language it was asked in until the location changes.
- The sizes `--size-weather-*` have no variables in Figma yet.

## Open questions

None.
