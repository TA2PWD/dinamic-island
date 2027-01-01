import { use, useEffectEvent, useLayoutEffect, useRef, type ReactNode } from "react";
import { WEATHER } from "../../assets/theme/island.ts";
import { useLanguage, t } from "../../i18n/index.ts";
import { clockHour, clockWeekday } from "../../island/clock.ts";
import { useNow } from "../../island/useNow.ts";
import { useSettings } from "../../settings.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Icon, WeatherIcon, type WeatherIconName } from "../../ui/Icon.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import { daysFrom, hoursFrom, placeTime, type Forecast } from "../../weather/state.ts";
import { degrees, iconOf } from "../../weather/text.ts";
import { play } from "./live.ts";
import { useShake } from "./moves.ts";
import { Shown } from "./shown.ts";

/** The time now, as the forecasts count it. */
export const useSeconds = () => Math.floor(useNow().getTime() / 1000);

/** Words that give way to others in their place. They are aligned in what is positioned around them, and what holds them is not that. */
export function Words({ text }: { text: string }) {
  const ref = useComes<HTMLSpanElement>(WEATHER.words, use(Shown).isQuiet);
  return (
    <span key={text} ref={ref}>
      {text}
    </span>
  );
}

/** A number of the forecast; only the digits that change roll. */
export const Value = ({ text }: { text: string }) => <Digits text={text} timing={WEATHER.digits} fromEnd isQuiet={use(Shown).isQuiet} />;

/** The icon of the weather, which shrinks and gives way when that changes. */
export function Sky({ name }: { name: WeatherIconName }) {
  const ref = useComes<HTMLSpanElement>(WEATHER.icon, use(Shown).isQuiet);
  return (
    <span className="sky" key={name} ref={ref}>
      <WeatherIcon name={name} />
    </span>
  );
}

/** For a card with one large icon: it plays once when the tab opens, and when the pointer comes over the card. */
export function useLive<Element extends HTMLElement>(name: WeatherIconName | null) {
  const card = useRef<Element>(null);
  const { isQuiet } = use(Shown);
  const start = (delay?: number) => name && play(card.current?.querySelector(".temperature .sky:not([inert]) > svg"), name, delay);
  const onShow = useEffectEvent(() => {
    if (isQuiet()) start(WEATHER.live.openMs);
  });
  useLayoutEffect(() => onShow(), []);
  return [card, () => void start()] as const;
}

interface ColumnProps {
  /** What `useCardMoves` knows it by. */
  at: number;
  top: string;
  icon: WeatherIconName;
  temperature: string;
  low?: string;
  chance?: number;
  /** The hour or the day we are in: raised. */
  now?: boolean;
}

/** An hour or a day (`Weather Column` in Figma). */
function Column({ at, top, icon, temperature, low, chance, now }: ColumnProps) {
  useLanguage();
  return (
    <li className="column" data-key={at} data-now={now || undefined}>
      <span>
        <Words text={top} />
      </span>
      <Sky name={icon} />
      <Value text={temperature} />
      {low && (
        <span>
          <Value text={low} />
        </span>
      )}
      {chance !== undefined && (
        <em>
          <Value text={t("weather.percent", { percent: chance })} />
        </em>
      )}
    </li>
  );
}

/** The next hours. With `few`, that many without the one we are in, and without the chance of rain. */
export function Hours({ forecast, few }: { forecast: Forecast; few?: number }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const { isQuiet, fahrenheit } = use(Shown);
  const hours = hoursFrom(forecast, useSeconds());
  const shown = few ? hours.slice(1, 1 + few) : hours.slice(0, 24);
  const [list, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>("hours", { small: "1", glide: WEATHER.hours, isQuiet });
  return (
    <div
      className="hours"
      data-few={few}
      onWheel={(event) => {
        event.currentTarget.scrollLeft += event.deltaY;
      }}
    >
      <ul ref={list}>
        {shown.map((hour, i) => {
          const now = !few && i === 0;
          // The first column is now: what is measured, not what was foretold for the hour.
          const { temperature, code, day } = now ? forecast.now : hour;
          return (
            <Column
              key={hour.at}
              at={hour.at}
              top={now ? t("weather.now") : clockHour(placeTime(hour.at, forecast.offset), language, hour12)}
              icon={iconOf(code, day)}
              temperature={degrees(temperature, fahrenheit)}
              chance={few ? undefined : hour.chance}
              now={now}
            />
          );
        })}
      </ul>
      <ul className="gone" ref={gone} inert aria-hidden />
    </div>
  );
}

/** Seven days, from today. */
export function Days({ forecast }: { forecast: Forecast }) {
  const language = useLanguage();
  const { fahrenheit } = use(Shown);
  return (
    <ul className="days">
      {daysFrom(forecast, useSeconds()).map((day, i) => (
        <Column
          key={day.at}
          at={day.at}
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

interface MessageProps {
  icon: ReactNode;
  /** Something is on its way; or it did not come. */
  state?: "waits" | "failed";
  title: string;
  detail: string;
  children?: ReactNode;
}

/** One thing to say in the middle of the tab, with what can be done about it. */
export function Message({ icon, state, title, detail, children }: MessageProps) {
  const { isQuiet } = use(Shown);
  const medallion = useShake<HTMLSpanElement>(state === "failed", isQuiet);
  const actions = useComes<HTMLDivElement>(WEATHER.failed, isQuiet);
  return (
    <div className="message">
      <span className="medallion" data-waits={state === "waits" || undefined}>
        <span ref={medallion}>{icon}</span>
      </span>
      <strong>
        <Words text={title} />
      </strong>
      <p>
        <Words text={detail} />
      </p>
      {children && (
        <div className="actions" ref={actions}>
          {children}
        </div>
      )}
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
