import { t, useLanguage } from "../../i18n/index.ts";
import { clockHour } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { WeatherIcon } from "../../ui/Icon.tsx";
import { hoursFrom, placeTime, type Weather } from "../../weather/state.ts";
import { useWeather } from "../../weather/store.ts";
import { degrees, iconOf, summary } from "../../weather/text.ts";
import { useOpenTab } from "../open.ts";

const HOURS = 4;

/** Why there is no forecast; the Weather tab says what can be done. */
function missing({ places, problem }: Weather) {
  if (problem === "location") return places.length ? "weather.loading" : "weather.locationOff";
  return problem ? "weather.failed" : "weather.loading";
}

/** `Hourly Weather Card` in Figma: the primary place, now and in the next hours. Leads to the Weather tab. */
export function WeatherCard({ now }: { now: Date }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const openTab = useOpenTab();
  const weather = useWeather();
  const forecast = weather.places[0]?.forecast;
  const seconds = now.getTime() / 1000;
  const { fahrenheit } = weather.choices;
  return (
    <button type="button" className="card outside" data-hour12={hour12 || undefined} onClick={() => openTab("weather")}>
      {forecast ? (
        <>
          <span className="outside-now">
            <span>
              <b>{degrees(forecast.now.temperature, fahrenheit)}</b>
              <WeatherIcon name={iconOf(forecast.now.code, forecast.now.day)} />
            </span>
            <small>{summary(forecast, seconds, hour12)}</small>
          </span>
          {/* The first is the hour we are in. */}
          {hoursFrom(forecast, seconds)
            .slice(1, 1 + HOURS)
            .map((hour) => (
              <span className="hour" key={hour.at}>
                <small>{clockHour(placeTime(hour.at, forecast.offset), language, hour12)}</small>
                <WeatherIcon name={iconOf(hour.code, hour.day)} />
                <strong>{degrees(hour.temperature, fahrenheit)}</strong>
              </span>
            ))}
        </>
      ) : (
        <small className="nothing">{t(missing(weather))}</small>
      )}
    </button>
  );
}
