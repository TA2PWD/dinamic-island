import { JOIN_FROM_MS, canJoin, eventsOn, isBeyond, isOver, isSameDay, type Entry } from "../../calendar/state.ts";
import { act, useCalendars } from "../../calendar/store.ts";
import { accountName, hoursText, leftText } from "../../calendar/text.ts";
import { serves } from "../../google/state.ts";
import { askGoogle, useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockDate, clockLongDay, clockLongWeekday } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { Bar, Letter, Say } from "./parts.tsx";
import type { useDrag } from "./useDrag.ts";

/** More letters would push the date away; the accounts show all. */
const MOST_LETTERS = 3;

interface RowProps {
  entry: Entry;
  now: number;
  onOpen: () => void;
  drag: ReturnType<typeof useDrag>;
}

/** `Event Row` in Figma: over, plain, or about to start. */
function EventRow({ entry, now, onOpen, drag }: RowProps) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const { when, colours } = entry;
  const join = canJoin(entry, now);
  const soon = when.kind === "timed" && when.start > now && when.start - now <= JOIN_FROM_MS;
  const title = entry.title || t("calendar.untitled");
  return (
    <li className="event" data-over={isOver(when, now) || undefined} data-soon={join || soon || undefined}>
      <Bar colours={colours} />
      <span className="words">
        <strong>{title}</strong>
        <span>{hoursText(when, language, hour12)}</span>
      </span>
      {(join || soon) && <b>{leftText(when, now)}</b>}
      <button type="button" className="press" aria-label={title} {...drag.handlers(entry)} onClick={() => !drag.wasDragged() && onOpen()} />
      {join && (
        <button type="button" className="join" onClick={() => act({ do: "join", id: entry.id })}>
          {t("calendar.join")}
        </button>
      )}
    </li>
  );
}

/** What needs an answer, at the bottom: one at a time. */
function Strip() {
  useLanguage();
  const { deleted, problem } = useCalendars();
  const lost = useGoogle().accounts.find((account) => !serves(account, "calendar"));
  if (deleted)
    return (
      <div className="strip">
        <span>{t("calendar.deleted", { title: deleted.title || t("calendar.untitled") })}</span>
        <button type="button" onClick={() => act({ do: "undo" })}>
          {t("calendar.undo")}
        </button>
      </div>
    );
  if (lost)
    return (
      <div className="strip" data-tone="warning">
        <span>{t("calendar.lost", { account: accountName(lost) })}</span>
        <button type="button" onClick={() => askGoogle({ do: "add", address: lost.address, service: "calendar" })}>
          {t("calendar.reconnect")}
        </button>
      </div>
    );
  if (!problem) return null;
  const off = problem === "turned-off";
  return (
    <div className="strip" data-tone="warning">
      <span>{t(off ? "calendar.turnedOff" : "calendar.notSynced")}</span>
      <button type="button" onClick={() => (off ? askGoogle({ do: "open-page", page: "api" }) : act({ do: "sync" }))}>
        {t(off ? "calendar.openPage" : "calendar.retry")}
      </button>
    </div>
  );
}

interface Props {
  now: Date;
  day: Date;
  entries: readonly Entry[];
  drag: ReturnType<typeof useDrag>;
  onOpen: (entry: Entry) => void;
  onAdd: () => void;
  onAccounts: () => void;
}

/** The day's events, with the ways to the accounts and to a new event. */
export function DaySide({ now, day, entries, drag, onOpen, onAdd, onAccounts }: Props) {
  const language = useLanguage();
  const calendars = useCalendars();
  const { accounts } = useGoogle();
  const today = isSameDay(day, now);
  const events = eventsOn(entries, day);
  const place = new Date(day).setHours(0, 0, 0, 0);
  return (
    <section className="day">
      <header>
        <Swap id={place} place={place} className="title">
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
      <Swap id={place} place={place} className="events">
        {events.length > 0 ? (
          <ul>
            {events.map((entry) => (
              <EventRow key={entry.id} entry={entry} now={now.getTime()} drag={drag} onOpen={() => onOpen(entry)} />
            ))}
          </ul>
        ) : isBeyond(calendars, day) ? (
          <Say title={t("calendar.beyond")} detail={t("calendar.beyondDetail")} />
        ) : (
          <Say title={t("calendar.empty")} detail={t("calendar.emptyDetail")}>
            <Button data-asks-text onClick={onAdd}>
              {t("calendar.add")}
            </Button>
          </Say>
        )}
      </Swap>
      <Strip />
    </section>
  );
}
