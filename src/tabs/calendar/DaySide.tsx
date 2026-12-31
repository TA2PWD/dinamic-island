import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CALENDAR } from "../../assets/theme/island.ts";
import { eventsOn, isSameDay, type Entry } from "../../calendar/state.ts";
import { useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockDate, clockLongDay, clockLongWeekday } from "../../island/clock.ts";
import { Icon } from "../../ui/Icon.tsx";
import { isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { Events } from "./Events.tsx";
import { Letter } from "./parts.tsx";
import { Strip, useMessage } from "./Strip.tsx";
import type { useDrag } from "./useDrag.ts";

/** More letters would push the date away; the accounts show all. */
const MOST_LETTERS = 3;

interface Props {
  now: Date;
  day: Date;
  entries: readonly Entry[];
  /** The events as they were before a screen that may have changed them: they show first, so that the change is seen. */
  before: readonly Entry[] | null;
  drag: ReturnType<typeof useDrag>;
  onOpen: (entry: Entry) => void;
  onAdd: () => void;
  onAccounts: () => void;
  /** Only just come on show: nothing moves. */
  isQuiet: () => boolean;
}

/** The day's events, with the ways to the accounts and to a new event. */
export function DaySide({ now, day, entries, before, drag, onOpen, onAdd, onAccounts, isQuiet }: Props) {
  const language = useLanguage();
  const { accounts } = useGoogle();
  const [held, setHeld] = useState(before);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setHeld(null), CALENDAR.waitMs);
    return () => clearTimeout(timer);
  }, [held]);
  const message = useMessage();
  const said = held && message && !message.warns ? null : message;

  // The list makes room for the row at the bottom, and takes it back.
  const section = useRef<HTMLElement>(null);
  const height = useRef<number | null>(null);
  const isSaying = said !== null;
  useLayoutEffect(() => {
    const list = section.current?.querySelector<HTMLElement>(":scope > .events");
    if (!list) return;
    const was = height.current;
    height.current = list.offsetHeight;
    if (was === null || was === height.current || isStill() || isQuiet()) return;
    const giving = list.animate({ marginBottom: [`${height.current - was}px`, "0px"] }, { duration: CALENDAR.roomMs, easing: "ease-out" });
    return () => giving.cancel();
  }, [isSaying]);

  const today = isSameDay(day, now);
  const place = new Date(day).setHours(0, 0, 0, 0);
  return (
    <section className="day" ref={section}>
      <header>
        <Swap id={place} place={place} className="title" isQuiet={isQuiet}>
          <div>
            <h2>{today ? t("calendar.today") : clockLongWeekday(day, language)}</h2>
            <span>{today ? clockDate(day, language) : clockLongDay(day, language)}</span>
          </div>
        </Swap>
        <button type="button" className="letters" aria-label={t("calendar.accountsButton")} title={t("calendar.accountsButton")} onClick={onAccounts}>
          {accounts.slice(0, MOST_LETTERS).map((account) => (
            <Letter key={account.id} account={account} />
          ))}
          {!accounts.length && (
            <span className="letter">
              <Icon name="computer" />
            </span>
          )}
        </button>
        <button type="button" className="plus" data-asks-text aria-label={t("calendar.add")} title={t("calendar.add")} onClick={onAdd}>
          <Icon name="plus" />
        </button>
      </header>
      <Swap id={place} place={place} className="events" isQuiet={isQuiet}>
        <Events now={now} day={day} events={eventsOn(held ?? entries, day)} drag={drag} onOpen={onOpen} onAdd={onAdd} isQuiet={isQuiet} />
      </Swap>
      <Strip message={said} isQuiet={isQuiet} />
    </section>
  );
}
