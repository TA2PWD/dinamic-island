import { CALENDAR } from "../../assets/theme/island.ts";
import { JOIN_FROM_MS, canJoin, isBeyond, isOver, type Entry } from "../../calendar/state.ts";
import { act, useCalendars } from "../../calendar/store.ts";
import { hoursText, leftText } from "../../calendar/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import { Bar, Say } from "./parts.tsx";
import type { useDrag } from "./useDrag.ts";

interface RowProps {
  entry: Entry;
  now: number;
  onOpen: () => void;
  drag: ReturnType<typeof useDrag>;
  isQuiet: () => boolean;
}

/** `Event Row` in Figma: over, plain, or about to start. */
function EventRow({ entry, now, onOpen, drag, isQuiet }: RowProps) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const { when, colours } = entry;
  const join = canJoin(entry, now);
  const soon = join || (when.kind === "timed" && when.start > now && when.start - now <= JOIN_FROM_MS);
  const title = entry.title || t("calendar.untitled");
  const carried = drag.drag?.entry.id === entry.id ? drag.drag : null;
  const left = useComes<HTMLElement>(CALENDAR.left, isQuiet);
  const button = useComes<HTMLButtonElement>(CALENDAR.join, isQuiet);
  return (
    <li
      className="event"
      data-key={entry.id}
      data-over={isOver(when, now) || undefined}
      data-soon={soon || undefined}
      data-carried={carried ? (carried.end ?? "held") : undefined}
    >
      <Bar colours={colours} />
      <span className="words">
        <strong>{title}</strong>
        <span>{hoursText(when, language, hour12)}</span>
      </span>
      {soon && (
        <b ref={left}>
          <Digits text={leftText(when, now)} timing={CALENDAR.minute} fromEnd isQuiet={isQuiet} />
        </b>
      )}
      <button type="button" className="press" aria-label={title} {...drag.handlers(entry)} onClick={() => !drag.wasDragged() && onOpen()} />
      {join && (
        <button ref={button} type="button" className="join" onClick={() => act({ do: "join", id: entry.id })}>
          {t("calendar.join")}
        </button>
      )}
    </li>
  );
}

interface Props {
  now: Date;
  day: Date;
  events: readonly Entry[];
  drag: ReturnType<typeof useDrag>;
  onOpen: (entry: Entry) => void;
  onAdd: () => void;
  isQuiet: () => boolean;
}

/** The events of one day, or that it has none. The rows glide when one comes or goes. */
export function Events({ now, day, events, drag, onOpen, onAdd, isQuiet }: Props) {
  useLanguage();
  const calendars = useCalendars();
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLDivElement>("day", { fromNone: true, isQuiet });
  const none = useComes<HTMLDivElement>(CALENDAR.empty, isQuiet);
  return (
    <div className="stage">
      <ul ref={rows}>
        {events.map((entry) => (
          <EventRow key={entry.id} entry={entry} now={now.getTime()} drag={drag} onOpen={() => onOpen(entry)} isQuiet={isQuiet} />
        ))}
      </ul>
      <div className="gone" ref={gone} inert aria-hidden />
      {!events.length && (
        <div className="none" ref={none}>
          {isBeyond(calendars, day) ? (
            <Say title={t("calendar.beyond")} detail={t("calendar.beyondDetail")} />
          ) : (
            <Say title={t("calendar.empty")} detail={t("calendar.emptyDetail")}>
              <Button data-asks-text onClick={onAdd}>
                {t("calendar.add")}
              </Button>
            </Say>
          )}
        </div>
      )}
    </div>
  );
}
