# Weather

Weather shows the weather of one or two places. The primary place also shows on the Home tab, and can
follow the user's location.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See the weather now, the next hours and the next seven days.
- Know before the rain, a strong wind or frost starts.
- Compare two places, such as home and a city the user is going to.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Weather, `112:1498`.
- **Tab icon:** a sun behind a cloud; it fills when selected. See the Tab icons page (`135:1670`),
  number 18.
- **Colours:** the chance of rain is written in blue under each hour and day.

## Screens

Every view has the same top row: Today and 7 days on the left; on the right, Add place (only while there
is one place), the places button and the settings button.

### One place, today

The tab opens like this when one place is added.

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

- A switch: Use my location for the primary place.
- One row per place, with its region and the temperature now. The primary row says "Primary", and
  whether it is taken from the location and shown on Home.
- Hovering the other row shows Remove and Make primary.
- At most two places. A note explains what happens when the second place is made primary: the location
  switch turns off, and the first place stays as the second place.

### Other screens

| Screen | What shows |
|---|---|
| Searching for a place | Opened by Add place or Search place. A search field and the matching places with their region and temperature. Hovering a row shows Make primary and Add. When there are already two places, the chosen place takes the second place's spot |
| The card on Home | Always shows the primary place. A click opens this tab. See [home.md](home.md) |
| No internet | The last forecast stays, and the top row says "No internet, last update 19.40" in the warning colour |
| Location off | When Windows has not given location permission: "Your location cannot be reached", with Open Windows setting and Search place |
| First open | "Which place's weather would you like to see?", with Search place and Use my location. It says the approximate location is sent to the weather service. Until a place is chosen, the card on Home says the same |
| Settings | See [Settings](#settings) |

## Parts

The tab's own components, in the Parts section on the right of its page:

| Component | States |
|---|---|
| `Place Card` | Today; 7 days. The Today view contains the Home tab's weather card |
| `Weather Column` | Normal; now. Used for both hours and days |

With them are the tab's icons: location, primary, add, wind, sun, sun and cloud, and snow. The moon,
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

The approximate location is sent to the weather service.

## Actions

- Switch between Today and 7 days.
- Add, remove and search for places; make a place primary.
- Use the location for the primary place, or open the Windows location setting.
- Open this tab from the card on Home.

## Events

Two events, drawn on the Closed island page (`0:1`), in the Notification, calendar and weather group. Both
are for the primary place only. Neither is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Capsule | Time on screen | After |
|---|---|---|---|---|
| Rain coming | Once, at most 3 hours before rain starts | A drop icon, "Rain starts at 23.00", the place and until when, and a Show button | 6 s | Nothing stays |
| Strong wind or frost | Once, when it is expected within 12 hours | A wind icon, "Strong wind", the place, the time and the speed, and a Show button | 6 s | Nothing stays |

## Settings

Inside the tab, the settings button opens four switches. The alerts are for the primary place only.

| Setting | Drawn as |
|---|---|
| Tell me before rain starts | On |
| Tell me about strong wind and frost | On |
| Show the temperature in the notch | Off |
| Show the temperature in Fahrenheit | Off |

## Open questions

- Which weather service is used, whether it needs a key, and how often it is read.
- How the location is read on Windows, and how approximate it is.
- How the summary sentences are written: by the service or by our own rules, and in which languages.
- What wind speed counts as strong, and what temperature counts as frost.
- What the notch shows when the temperature is in it, and how it shares the notch with other traces.
- How the island shows rain or wind alerts during quiet hours.
- The tab's folder name in `src/tabs/`.
