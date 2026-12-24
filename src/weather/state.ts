/** The weather as the Rust side keeps it (src-tauri/src/weather.rs), and what can be read from it. Pure. */

/** Times are in seconds since the Unix epoch, temperatures in °C, speeds in km/h, chances in percent. */
export interface Now {
  temperature: number;
  feels: number;
  humidity: number;
  wind: number;
  /** The WMO weather code. */
  code: number;
  day: boolean;
}

export interface Hour {
  at: number;
  temperature: number;
  chance: number;
  code: number;
  day: boolean;
  wind: number;
  gusts: number;
}

export interface Day {
  /** Its midnight. */
  at: number;
  high: number;
  low: number;
  chance: number;
  code: number;
}

export interface Forecast {
  /** When it was read. */
  read: number;
  /** How far the place's clock is ahead of UTC, in seconds. */
  offset: number;
  now: Now;
  hours: Hour[];
  days: Day[];
}

export interface Place {
  id: number;
  /** `null`: the user's location, whose name is not known. */
  name: string | null;
  region: string | null;
  /** Two letters, like "TR". */
  country: string | null;
  latitude: number;
  longitude: number;
  /** Follows the user's location. */
  here: boolean;
  forecast: Forecast | null;
}

export interface Choices {
  tellRain: boolean;
  tellWindAndFrost: boolean;
  inNotch: boolean;
  fahrenheit: boolean;
}

export interface Weather {
  /** The first place follows the user's location. */
  useLocation: boolean;
  /** At most two; the first is the primary one. */
  places: Place[];
  choices: Choices;
  /** Why the last reading did not bring everything. */
  problem: "offline" | "service" | "location" | null;
}

/** A place the search found. */
export interface Found extends Pick<Place, "region" | "country" | "latitude" | "longitude"> {
  name: string;
  temperature: number | null;
}

/** What the tab asks of the Rust side; the same as `Action` in weather.rs. */
export type Action =
  | { do: "read" }
  | { do: "use-location"; on: boolean }
  | { do: "add"; place: Found; primary: boolean }
  | { do: "remove" | "make-primary"; id: number }
  | { do: "choose"; choices: Choices };

export const NONE: Weather = {
  useLocation: true,
  places: [],
  choices: { tellRain: true, tellWindAndFrost: true, inNotch: false, fahrenheit: false },
  problem: null,
};

/** The limits below are the same as in src-tauri/src/weather.rs. */
const WET_CHANCE = 50;
const STRONG_WIND = 40;
const STRONG_GUSTS = 60;

const HOUR = 3600;
const DAY = 24 * HOUR;

export type Sky = "clear" | "partly" | "cloudy" | "fog";
export type Condition = Sky | "drizzle" | "rain" | "snow" | "thunder";

export function conditionOf(code: number): Condition {
  if (code <= 1) return "clear";
  if (code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunder";
  return code >= 61 ? "rain" : "cloudy";
}

export const isSnow = (code: number) => conditionOf(code) === "snow";
const isDry = (code: number) => ["clear", "partly", "cloudy", "fog"].includes(conditionOf(code));

/** The time of a place, as a date whose own hours and days are the place's. */
export function placeTime(at: number, offset: number): Date {
  const there = new Date((at + offset) * 1000);
  return new Date(there.getUTCFullYear(), there.getUTCMonth(), there.getUTCDate(), there.getUTCHours(), there.getUTCMinutes());
}

/** From the hour we are in; the hours that are over since the reading are left out. */
export const hoursFrom = (forecast: Forecast, now: number) => forecast.hours.filter((hour) => hour.at + HOUR > now);

/** From today. A day is over when the next one has begun. */
export const daysFrom = (forecast: Forecast, now: number) => forecast.days.filter((day) => day.at + DAY > now);

/** What the summary sentence of the next hours says; `at` is when. */
export type Outlook =
  | { what: "starts" | "stops" | "goesOn"; snow: boolean; at: number }
  | { what: "frost" | "wind"; at: number | null }
  | { what: "sky"; sky: Sky };

function mostCommon(codes: number[]): Sky {
  const counts = new Map<Sky, number>();
  for (const code of codes) {
    const condition = conditionOf(code);
    const sky = condition === "clear" || condition === "partly" || condition === "fog" ? condition : "cloudy";
    counts.set(sky, (counts.get(sky) ?? 0) + 1);
  }
  return [...counts].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? "cloudy";
}

/** The first that fits: rain or snow that starts or stops within a day, frost and strong wind within 12 hours, the sky. */
export function outlook(forecast: Forecast, now: number): Outlook {
  const hours = hoursFrom(forecast, now);
  const day = hours.slice(0, 24);
  const wet = (hour: Hour) => hour.chance >= WET_CHANCE;
  if (!isDry(forecast.now.code)) {
    const snow = isSnow(forecast.now.code);
    const end = day.slice(1).find((hour) => !wet(hour));
    return end ? { what: "stops", snow, at: end.at } : { what: "goesOn", snow, at: now };
  }
  const start = day.find((hour, i) => i > 0 && wet(hour) && !wet(day[i - 1]));
  if (start) return { what: "starts", snow: isSnow(start.code), at: start.at };

  const half = hours.slice(0, 12);
  /** `null`: it is so already. */
  const first = (is: (hour: Hour) => boolean) => {
    const at = half.findIndex(is);
    return at < 0 ? undefined : at === 0 ? null : half[at].at;
  };
  const frost = first((hour) => hour.temperature <= 0);
  if (frost !== undefined) return { what: "frost", at: frost };
  const wind = first((hour) => hour.wind >= STRONG_WIND || hour.gusts >= STRONG_GUSTS);
  if (wind !== undefined) return { what: "wind", at: wind };
  return { what: "sky", sky: mostCommon(half.map((hour) => hour.code)) };
}

/** What the summary sentence of the week says. */
export type WeekOutlook = { what: "snow" | "rain" | "frost"; day: Day; today: boolean } | { what: "sky"; sky: Sky };

/** The first that fits: snow, rain, frost, the sky. */
export function weekOutlook(forecast: Forecast, now: number): WeekOutlook {
  const days = daysFrom(forecast, now);
  const wet = (day: Day) => day.chance >= WET_CHANCE;
  const signs: [what: "snow" | "rain" | "frost", is: (day: Day) => boolean][] = [
    ["snow", (day) => wet(day) && isSnow(day.code)],
    ["rain", wet],
    ["frost", (day) => day.low <= 0],
  ];
  for (const [what, is] of signs) {
    const at = days.findIndex(is);
    if (at >= 0) return { what, day: days[at], today: at === 0 };
  }
  return { what: "sky", sky: mostCommon(days.map((day) => day.code)) };
}
