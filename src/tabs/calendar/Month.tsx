import type { CSSProperties } from "react";
import { CALENDAR } from "../../assets/theme/island.ts";
import { colourOf } from "../../calendar/colour.ts";
import { eventsOn, isSameDay, keyOf, month, weeksOf, type Entry } from "../../calendar/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockDate, clockMonth, isWeekend } from "../../island/clock.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { useComes } from "../../ui/useComes.ts";

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** That a day has events, in the colour of its first one. */
function Dot({ of, past, isQuiet }: { of: Entry | undefined; past: boolean; isQuiet: () => boolean }) {
  const ref = useComes<HTMLElement>(CALENDAR.dot, isQuiet);
  return of ? <i ref={ref} style={colourOf(of.colours[0])} data-past={past || undefined} /> : null;
}

interface Props {
  now: Date;
  /** A day of the month on show. */
  shown: Date;
  selected: Date;
  entries: readonly Entry[];
  /** The day an event is dragged over. */
  target: string | null;
  onShow: (month: Date) => void;
  onSelect: (day: Date) => void;
  /** Only just come on show: nothing moves. */
  isQuiet: () => boolean;
}

/** `Month Calendar` in Figma. */
export function Month({ now, shown, selected, entries, target, onShow, onSelect, isQuiet }: Props) {
  const language = useLanguage();
  const weeks = weeksOf(shown);
  const place = shown.getFullYear() * 12 + shown.getMonth();
  const inMonth = (day: Date) => day.getMonth() === shown.getMonth();
  const at = weeks.flat().findIndex((day) => isSameDay(day, selected));
  const toToday = useComes<HTMLButtonElement>(CALENDAR.today, isQuiet);
  return (
    <section className="month card">
      <header>
        <Swap id={place} place={place} className="title" isQuiet={isQuiet}>
          <div>
            <h2>{clockMonth(shown, language)}</h2>
            <span>{shown.getFullYear()}</span>
          </div>
        </Swap>
        {!(now.getMonth() === shown.getMonth() && now.getFullYear() === shown.getFullYear()) && (
          <button ref={toToday} type="button" className="to-today" onClick={() => onSelect(now)}>
            {t("calendar.today")}
          </button>
        )}
        <button type="button" className="arrow" aria-label={t("calendar.previousMonth")} onClick={() => onShow(month(shown, -1))}>
          <Icon name="back" />
        </button>
        <button type="button" className="arrow" data-forward aria-label={t("calendar.nextMonth")} onClick={() => onShow(month(shown, 1))}>
          <Icon name="back" />
        </button>
      </header>
      <ol className="weekdays" aria-hidden>
        {WEEKDAYS.map((day) => (
          <li key={day}>{t(`home.weekdays.${day}`)}</li>
        ))}
      </ol>
      <Swap id={place} place={place} isQuiet={isQuiet}>
        <div className="weeks" data-weeks={weeks.length}>
          {at >= 0 && <span className="selected" style={{ "--column": at % 7, "--row": Math.floor(at / 7), "--weeks": weeks.length } as CSSProperties} />}
          {weeks.flat().map((day) => {
            const [first] = eventsOn(entries, day);
            const today = isSameDay(day, now);
            return (
              <button
                key={keyOf(day)}
                type="button"
                data-day={keyOf(day)}
                data-other={!inMonth(day) || undefined}
                data-weekend={isWeekend(day) || undefined}
                data-target={target === keyOf(day) || undefined}
                // On an empty day typing starts a new event.
                data-asks-text={first ? undefined : true}
                aria-label={clockDate(day, language)}
                aria-current={today ? "date" : undefined}
                aria-pressed={isSameDay(day, selected)}
                onClick={() => onSelect(day)}
              >
                {day.getDate()}
                <Dot of={today ? undefined : first} past={day < now} isQuiet={isQuiet} />
              </button>
            );
          })}
        </div>
      </Swap>
    </section>
  );
}
