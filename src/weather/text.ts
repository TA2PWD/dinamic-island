import type { WeatherIconName } from "../assets/icons/names.ts";
import { currentLanguage, t } from "../i18n/index.ts";
import { clockAt, clockLongWeekday } from "../island/clock.ts";
import { conditionOf, outlook, placeTime, weekOutlook, type Forecast, type Place } from "./state.ts";

/** "9°", "−2°", with a real minus sign and never "−0°". */
export function degrees(celsius: number, fahrenheit: boolean): string {
  const shown = Math.round(fahrenheit ? celsius * 1.8 + 32 : celsius);
  return t("weather.degrees", { degrees: shown < 0 ? `−${-shown}` : Math.abs(shown) });
}

export const speed = (kmh: number) => t("weather.speed", { speed: Math.round(kmh) });

export const nameOf = (place: Pick<Place, "name">) => place.name ?? t("weather.here");

/** The country's everyday name; the service's own are the official ones. */
function countryOf(code: string | null): string | null {
  if (!code) return null;
  try {
    return new Intl.DisplayNames([currentLanguage()], { type: "region" }).of(code) ?? null;
  } catch {
    return null;
  }
}

/** "Kadıköy, İstanbul"; without the region if it says the same. */
export const fullNameOf = (place: Pick<Place, "name" | "region">) =>
  place.name && place.region && place.region !== place.name ? `${place.name}, ${place.region}` : nameOf(place);

/** "Kocaeli, Türkiye" under the name İzmit; "Türkiye" under İzmir. */
export const regionOf = ({ name, region, country }: Pick<Place, "name" | "region" | "country">) =>
  [region === name ? null : region, countryOf(country)].filter(Boolean).join(", ");

export function iconOf(code: number, day: boolean): WeatherIconName {
  const condition = conditionOf(code);
  switch (condition) {
    case "clear":
    case "partly":
      return `${condition}-${day ? "day" : "night"}`;
    case "drizzle":
      return "rain";
    default:
      return condition;
  }
}

export const conditionText = (code: number) => t(`weather.condition.${conditionOf(code)}`);

/** Sums up the next hours: "Rain starts at 23:00". */
export function summary(forecast: Forecast, now: number, hour12: boolean): string {
  const found = outlook(forecast, now);
  const time = (at: number) => clockAt(placeTime(at, forecast.offset), currentLanguage(), hour12);
  switch (found.what) {
    case "starts":
    case "stops":
    case "goesOn":
      return t(`weather.${found.what}.${found.snow ? "snow" : "rain"}`, { time: time(found.at) });
    case "frost":
      return found.at === null ? t("weather.frostNow") : t("weather.frostAt", { time: time(found.at) });
    case "wind":
      return found.at === null ? t("weather.windNow") : t("weather.windAt", { time: time(found.at) });
    case "sky":
      return t(`weather.allDay.${found.sky}`);
  }
}

/** Sums up the week: "Snow expected on Thursday". */
export function weekSummary(forecast: Forecast, now: number): string {
  const found = weekOutlook(forecast, now);
  if (found.what === "sky") return t(`weather.allWeek.${found.sky}`);
  if (found.today) return t(`weather.onToday.${found.what}`);
  return t(`weather.onDay.${found.what}`, { day: clockLongWeekday(placeTime(found.day.at, forecast.offset), currentLanguage()) });
}
