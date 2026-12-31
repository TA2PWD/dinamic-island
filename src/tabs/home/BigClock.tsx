import { useState } from "react";
import { HOME } from "../../assets/theme/island.ts";
import type { Batteries } from "../../batteries/state.ts";
import { colourOf } from "../../calendar/colour.ts";
import { entriesOf, eventsOn, isSameDay, nextToday, type Entry } from "../../calendar/state.ts";
import { showDay, useCalendars } from "../../calendar/store.ts";
import { until, whenOnDay } from "../../calendar/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockDate, clockPieces, clockTime, isWeekend, weekOf } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { Left, Ring } from "../../timers/Live.tsx";
import { isBreak, soonest, type Timer } from "../../timers/state.ts";
import { useTimers } from "../../timers/store.ts";
import { nameOf, span } from "../../timers/text.ts";
import { Digits } from "../../ui/Digits.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { useJustShown } from "../../ui/useJustShown.ts";
import { useOpenTab } from "../open.ts";

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** The running timer that ends first. */
function TimerNext({ timer }: { timer: Timer }) {
  useLanguage();
  const openTab = useOpenTab();
  return (
    <button type="button" className="next" data-tone={isBreak(timer) ? "success" : "progress"} onClick={() => openTab("timer")}>
      <span>
        <Ring timer={timer} />
      </span>
      <strong>
        <Left timer={timer} seconds />
      </strong>
      <small>{t("timer.withLength", { name: nameOf(timer), length: span(timer.length) })}</small>
    </button>
  );
}

interface NextProps {
  now: Date;
  entries: Entry[];
  /** The day of the week the pointer is on. */
  pointed: Date | null;
}

const dayOf = (date: Date) => new Date(date).setHours(0, 0, 0, 0);

/** `Up Next` in Figma: the pointed day's event, the running timer or today's next event. Its height stays without any. */
function UpNext({ now, entries, pointed }: NextProps) {
  const timer = soonest(useTimers().timers);
  const [ofDay] = pointed ? eventsOn(entries, pointed) : [];
  const entry = ofDay ?? (timer ? undefined : nextToday(entries, now.getTime()));
  const day = dayOf(ofDay && pointed ? pointed : now);
  const id = entry ? `${entry.id} ${ofDay ? day : ""}` : timer ? `timer ${timer.id}` : "";
  return (
    <Swap id={id} place={day} className="up-next">
      {entry ? (
        <EventNext entry={entry} now={now} day={ofDay && pointed ? pointed : null} />
      ) : timer ? (
        <TimerNext timer={timer} />
      ) : (
        <div className="next" />
      )}
    </Swap>
  );
}

/** `day`: the pointed one it is of; `null` for the next event of today. */
function EventNext({ entry, now, day }: { entry: Entry; now: Date; day: Date | null }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const openTab = useOpenTab();
  return (
    <button
      type="button"
      className="next"
      data-event
      onClick={() => {
        showDay(null);
        openTab("calendar");
      }}
    >
      <Icon name="calendar" />
      <strong>{entry.title || t("calendar.untitled")}</strong>
      <small>{day ? whenOnDay(entry.when, day, language, hour12) : until(entry.when, now.getTime())}</small>
    </button>
  );
}

interface WeekProps {
  now: Date;
  entries: Entry[];
  onPoint: (day: Date | null) => void;
}

/** The week, with a dot under each day that has events. A day leads to the Calendar tab. */
function Week({ now, entries, onPoint }: WeekProps) {
  const language = useLanguage();
  const openTab = useOpenTab();
  return (
    <ol className="week" onPointerLeave={() => onPoint(null)} onBlur={() => onPoint(null)}>
      {weekOf(now).map((day, i) => {
        const [first] = eventsOn(entries, day);
        const today = isSameDay(day, now);
        return (
          <li key={WEEKDAYS[i]} data-weekend={isWeekend(day) || undefined} aria-current={today ? "date" : undefined}>
            <button
              type="button"
              aria-label={clockDate(day, language)}
              onPointerEnter={() => onPoint(day)}
              onFocus={() => onPoint(day)}
              onClick={() => {
                showDay(day);
                openTab("calendar");
              }}
            >
              <span>{t(`home.weekdays.${WEEKDAYS[i]}`)}</span>
              <b>{day.getDate()}</b>
              {first && !today && <i data-past={day < now || undefined} style={colourOf(first.colours[0])} />}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** `Big Clock` in Figma: the time, the date with the computer's battery, what is next, and the week. */
export function BigClock({ now, computer }: { now: Date; computer: Batteries["computer"] }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const entries = entriesOf(useCalendars());
  const [pointed, setPointed] = useState<Date | null>(null);
  const isQuiet = useJustShown();
  const digits = (time: string) => <Digits key="time" text={time} timing={HOME.clock} fromEnd isQuiet={isQuiet} />;
  return (
    <div className="clock">
      <div>
        <time dateTime={now.toISOString()}>
          {hour12
            ? clockPieces(now, language).map(({ text, sign }) => (sign ? <small key="sign">{text}</small> : digits(text)))
            : digits(clockTime(now, language, false))}
        </time>
        <p>
          {clockDate(now, language)}
          {computer && (
            <span>
              <Icon name="battery" />
              {t("battery.percent", { percent: computer.percent })}
            </span>
          )}
        </p>
      </div>
      <UpNext now={now} entries={entries} pointed={pointed} />
      <Week now={now} entries={entries} onPoint={setPointed} />
    </div>
  );
}
