import type { ReactNode } from "react";
import { useLanguage, t } from "../../i18n/index.ts";
import { clockHour, clockWeekday } from "../../island/clock.ts";
import { useNow } from "../../island/useNow.ts";
import { useSettings } from "../../settings.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Icon, WeatherIcon, type WeatherIconName } from "../../ui/Icon.tsx";
import { daysFrom, hoursFrom, placeTime, type Forecast } from "../../weather/state.ts";
import { useWeather } from "../../weather/store.ts";
import { degrees, iconOf } from "../../weather/text.ts";

/** The time now, as the forecasts count it. */
export const useSeconds = () => Math.floor(useNow().getTime() / 1000);

interface ColumnProps {
  top: string;
  icon: WeatherIconName;
  temperature: string;
  low?: string;
  chance?: number;
  /** The hour or the day we are in: raised. */
  now?: boolean;
}

/** An hour or a day (`Weather Column` in Figma). */
function Column({ top, icon, temperature, low, chance, now }: ColumnProps) {
  useLanguage();
  return (
    <li className="column" data-now={now || undefined}>
      <span>{top}</span>
      <WeatherIcon name={icon} />
      <strong>{temperature}</strong>
      {low && <span>{low}</span>}
      {chance !== undefined && <em>{t("weather.percent", { percent: chance })}</em>}
    </li>
  );
}

/** The next hours. With `few`, that many without the one we are in, and without the chance of rain. */
export function Hours({ forecast, few }: { forecast: Forecast; few?: number }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const { fahrenheit } = useWeather().choices;
  const hours = hoursFrom(forecast, useSeconds());
  const shown = few ? hours.slice(1, 1 + few) : hours.slice(0, 24);
  return (
    <ul
      className="hours"
      data-few={few}
      onWheel={(event) => {
        event.currentTarget.scrollLeft += event.deltaY;
      }}
    >
      {shown.map((hour, i) => {
        const now = !few && i === 0;
        // The first column is now: what is measured, not what was foretold for the hour.
        const { temperature, code, day } = now ? forecast.now : hour;
        return (
          <Column
            key={hour.at}
            top={now ? t("weather.now") : clockHour(placeTime(hour.at, forecast.offset), language, hour12)}
            icon={iconOf(code, day)}
            temperature={degrees(temperature, fahrenheit)}
            chance={few ? undefined : hour.chance}
            now={now}
          />
        );
      })}
    </ul>
  );
}

/** Seven days, from today. */
export function Days({ forecast }: { forecast: Forecast }) {
  const language = useLanguage();
  const { fahrenheit } = useWeather().choices;
  return (
    <ul className="days">
      {daysFrom(forecast, useSeconds()).map((day, i) => (
        <Column
          key={day.at}
          top={i ? clockWeekday(placeTime(day.at, forecast.offset), language) : t("weather.today")}
          icon={iconOf(day.code, true)}
          temperature={degrees(day.high, fahrenheit)}
          low={degrees(day.low, fahrenheit)}
          chance={day.chance}
          now={i === 0}
        />
      ))}
    </ul>
  );
}

/** One thing to say in the middle of the tab, with what can be done about it. */
export function Message({ icon, title, detail, children }: { icon: ReactNode; title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="message">
      <span className="medallion">{icon}</span>
      <strong>{title}</strong>
      <p>{detail}</p>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

/** The top row of a screen inside the tab: a way back, its name, and something at the right end. */
export function ScreenHead({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("weather.back")} onClick={onBack} />
      <h2>{title}</h2>
      {children}
    </header>
  );
}

export const Pin = () => <Icon name="location" />;
