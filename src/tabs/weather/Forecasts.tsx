import { use } from "react";
import { WEATHER } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { useComes } from "../../ui/useComes.ts";
import { daysFrom, type Forecast, type Place } from "../../weather/state.ts";
import { useWeather } from "../../weather/store.ts";
import { conditionText, degrees, iconOf, nameOf, speed, summary, weekSummary } from "../../weather/text.ts";
import { useFollow } from "./moves.ts";
import { Days, Hours, Pin, Sky, useLive, useSeconds, Value, Words } from "./parts.tsx";
import { Shown } from "./shown.ts";

export type View = "today" | "week";

function Temperature({ forecast: { now } }: { forecast: Forecast }) {
  const { isQuiet, fahrenheit } = use(Shown);
  const icon = useFollow<HTMLSpanElement>(isQuiet, WEATHER.beside);
  return (
    <div className="temperature">
      <Value text={degrees(now.temperature, fahrenheit)} />
      <span ref={icon}>
        <Sky name={iconOf(now.code, now.day)} />
      </span>
    </div>
  );
}

/** One place, today: the weather now, and the next hours. */
function Today({ place, forecast }: { place: Place; forecast: Forecast }) {
  useLanguage();
  const seconds = useSeconds();
  const { hour12 } = useSettings();
  const { fahrenheit } = use(Shown);
  const { now } = forecast;
  const today = daysFrom(forecast, seconds).at(0);
  const [card, live] = useLive<HTMLElement>(iconOf(now.code, now.day));
  return (
    <>
      <section className="card now" ref={card} onPointerEnter={live}>
        <h3>
          <Pin />
          <span>{nameOf(place)}</span>
        </h3>
        <Temperature forecast={forecast} />
        <p>
          <Words text={conditionText(now.code)} />
        </p>
        <dl>
          <dt>{t("weather.feels")}</dt>
          <dd>
            <Value text={degrees(now.feels, fahrenheit)} />
          </dd>
          <dt>{t("weather.wind")}</dt>
          <dd>
            <Value text={speed(now.wind)} />
          </dd>
          <dt>{t("weather.humidity")}</dt>
          <dd>
            <Value text={t("weather.percent", { percent: now.humidity })} />
          </dd>
        </dl>
      </section>
      <section className="card">
        <div className="line">
          <strong>
            <Words text={summary(forecast, seconds, hour12)} />
          </strong>
          {today && (
            <span>
              <Value text={`${degrees(today.high, fahrenheit)} / ${degrees(today.low, fahrenheit)}`} />
            </span>
          )}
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
        <strong>
          <Words text={weekSummary(forecast, seconds)} />
        </strong>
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
  const { isQuiet, fahrenheit } = use(Shown);
  const { forecast } = place;
  const today = forecast && daysFrom(forecast, seconds).at(0);
  const isWeek = view === "week";
  const [card, live] = useLive<HTMLElement>(forecast && iconOf(forecast.now.code, forecast.now.day));
  const waiting = useComes<HTMLParagraphElement>(WEATHER.words, isQuiet);
  return (
    <section className="card place" data-waits={(!forecast && !weather.problem) || undefined} ref={card} onPointerEnter={live}>
      <h3>
        {place.here && <Pin />}
        <span>{nameOf(place)}</span>
        <small>{t(primary ? "weather.primary" : "weather.second")}</small>
      </h3>
      {!forecast && (
        <p className="waiting" ref={waiting}>
          {t(weather.problem ? "weather.failed" : "weather.loading")}
        </p>
      )}
      {forecast && isWeek && <Days forecast={forecast} />}
      {forecast && !isWeek && (
        <>
          <div className="glance">
            <div>
              <Temperature forecast={forecast} />
              <p>
                <Words text={summary(forecast, seconds, hour12)} />
              </p>
            </div>
            <Hours forecast={forecast} few={4} />
          </div>
          {today && (
            <p>
              <Words text={t("weather.range", { high: degrees(today.high, fahrenheit), low: degrees(today.low, fahrenheit) })} />
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** The key of the cards makes them others when they change as a whole, which `useHomeMoves` sees to. */
export function Forecasts({ places, view }: { places: Place[]; view: View }) {
  const [first, second] = places;
  if (second)
    return (
      <div className="cards" data-cards="places" key={`${view} places`}>
        <PlaceCard key={first.id} place={first} primary view={view} />
        <PlaceCard key={second.id} place={second} primary={false} view={view} />
      </div>
    );
  if (!first?.forecast) return null;
  return (
    <div className="cards" data-cards={view} key={view}>
      {view === "today" ? <Today place={first} forecast={first.forecast} /> : <Week place={first} forecast={first.forecast} />}
    </div>
  );
}
