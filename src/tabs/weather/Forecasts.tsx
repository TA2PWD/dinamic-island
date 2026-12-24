import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { WeatherIcon } from "../../ui/Icon.tsx";
import { daysFrom, type Forecast, type Place } from "../../weather/state.ts";
import { useWeather } from "../../weather/store.ts";
import { conditionText, degrees, iconOf, nameOf, speed, summary, weekSummary } from "../../weather/text.ts";
import { Days, Hours, Pin, useSeconds } from "./parts.tsx";

export type View = "today" | "week";

function Temperature({ forecast: { now } }: { forecast: Forecast }) {
  const { fahrenheit } = useWeather().choices;
  return (
    <div className="temperature">
      <b>{degrees(now.temperature, fahrenheit)}</b>
      <WeatherIcon name={iconOf(now.code, now.day)} />
    </div>
  );
}

/** One place, today: the weather now, and the next hours. */
function Today({ place, forecast }: { place: Place; forecast: Forecast }) {
  useLanguage();
  const seconds = useSeconds();
  const { hour12 } = useSettings();
  const { fahrenheit } = useWeather().choices;
  const { now } = forecast;
  const today = daysFrom(forecast, seconds).at(0);
  return (
    <>
      <section className="card now">
        <h3>
          <Pin />
          <span>{nameOf(place)}</span>
        </h3>
        <Temperature forecast={forecast} />
        <p>{conditionText(now.code)}</p>
        <dl>
          <dt>{t("weather.feels")}</dt>
          <dd>{degrees(now.feels, fahrenheit)}</dd>
          <dt>{t("weather.wind")}</dt>
          <dd>{speed(now.wind)}</dd>
          <dt>{t("weather.humidity")}</dt>
          <dd>{t("weather.percent", { percent: now.humidity })}</dd>
        </dl>
      </section>
      <section className="card">
        <div className="line">
          <strong>{summary(forecast, seconds, hour12)}</strong>
          {today && <span>{`${degrees(today.high, fahrenheit)} / ${degrees(today.low, fahrenheit)}`}</span>}
        </div>
        <Hours forecast={forecast} />
      </section>
    </>
  );
}

function Week({ place, forecast }: { place: Place; forecast: Forecast }) {
  useLanguage();
  const seconds = useSeconds();
  return (
    <section className="card">
      <div className="line">
        <strong>{weekSummary(forecast, seconds)}</strong>
        <span>{nameOf(place)}</span>
      </div>
      <Days forecast={forecast} />
    </section>
  );
}

/** One of two places (`Place Card` in Figma). */
function PlaceCard({ place, primary, view }: { place: Place; primary: boolean; view: View }) {
  useLanguage();
  const seconds = useSeconds();
  const { hour12 } = useSettings();
  const weather = useWeather();
  const { fahrenheit } = weather.choices;
  const { forecast } = place;
  const today = forecast && daysFrom(forecast, seconds).at(0);
  const isWeek = view === "week";
  return (
    <section className="card place">
      <h3>
        {place.here && <Pin />}
        <span>{nameOf(place)}</span>
        <small>{t(primary ? "weather.primary" : "weather.second")}</small>
      </h3>
      {!forecast && <p className="waiting">{t(weather.problem ? "weather.failed" : "weather.loading")}</p>}
      {forecast && isWeek && <Days forecast={forecast} />}
      {forecast && !isWeek && (
        <>
          <div className="glance">
            <div>
              <Temperature forecast={forecast} />
              <p>{summary(forecast, seconds, hour12)}</p>
            </div>
            <Hours forecast={forecast} few={4} />
          </div>
          {today && <p>{t("weather.range", { high: degrees(today.high, fahrenheit), low: degrees(today.low, fahrenheit) })}</p>}
        </>
      )}
    </section>
  );
}

export function Forecasts({ places, view }: { places: Place[]; view: View }) {
  const [first, second] = places;
  if (second)
    return (
      <div className="cards" data-cards="places">
        <PlaceCard key={first.id} place={first} primary view={view} />
        <PlaceCard key={second.id} place={second} primary={false} view={view} />
      </div>
    );
  if (!first?.forecast) return null;
  return (
    <div className="cards" data-cards={view}>
      {view === "today" ? <Today place={first} forecast={first.forecast} /> : <Week place={first} forecast={first.forecast} />}
    </div>
  );
}
