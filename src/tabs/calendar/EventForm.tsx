import { useRef, useState, type WheelEvent } from "react";
import { CALENDAR } from "../../assets/theme/island.ts";
import { readDay, readHours } from "../../calendar/sentence.ts";
import { isReachable } from "../../calendar/state.ts";
import { saveEvent, useCalendars } from "../../calendar/store.ts";
import { calendarName, hoursText, reminderText } from "../../calendar/text.ts";
import { useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockShortDate } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { ChipText } from "../../ui/ChipText.tsx";
import { useComes } from "../../ui/useComes.ts";
import { nextReminder, type Form, type FormRead } from "./form.ts";
import { Colour } from "./parts.tsx";

const CHIP = { ms: CALENDAR.chipMs };

/** The wheel moves a row of chips that is too long. */
function sideways(event: WheelEvent<HTMLDivElement>) {
  event.currentTarget.scrollLeft += event.deltaY;
}

/** A chip that turns into a field when it is clicked. */
function TypedChip({ text, label, onType }: { text: string; label: string; onType: (text: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  if (typed === null)
    return (
      <button type="button" className="chip" data-asks-text title={label} onClick={() => setTyped(text)}>
        <ChipText text={text} timing={CHIP} />
      </button>
    );
  const done = () => {
    if (typed !== text) onType(typed);
    setTyped(null);
  };
  return (
    <input
      autoFocus
      className="chip"
      type="text"
      spellCheck={false}
      maxLength={40}
      size={Math.max(typed.length, 8)}
      aria-label={label}
      value={typed}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={done}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          done();
        }
        if (event.key === "Escape") {
          // Only the field, not the island.
          event.stopPropagation();
          setTyped(null);
        }
      }}
    />
  );
}

/** The text field, with the words that were understood in another colour behind it. */
function Sentence({ form, marks, onType }: { form: Form; marks: FormRead["marks"]; onType: (text: string) => void }) {
  useLanguage();
  const behind = useRef<HTMLSpanElement>(null);
  const { text } = form;
  const pieces: { text: string; read: boolean }[] = [];
  let last = 0;
  for (const [from, until] of marks) {
    pieces.push({ text: text.slice(last, from), read: false }, { text: text.slice(from, until), read: true });
    last = until;
  }
  pieces.push({ text: text.slice(last), read: false });
  return (
    <span className="sentence">
      <span ref={behind} aria-hidden>
        {pieces.map((piece, i) => (piece.read ? <mark key={i}>{piece.text}</mark> : piece.text))}
      </span>
      <input
        autoFocus
        type="text"
        spellCheck={false}
        autoComplete="off"
        maxLength={200}
        aria-label={t("calendar.form.field")}
        placeholder={form.event ? undefined : t("calendar.form.placeholder")}
        value={text}
        onFocus={(event) => event.currentTarget.setSelectionRange(text.length, text.length)}
        onScroll={(event) => {
          if (behind.current) behind.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
        onChange={(event) => onType(event.target.value)}
      />
    </span>
  );
}

interface Props {
  now: Date;
  form: Form;
  read: FormRead;
  onChange: (form: Form) => void;
  onCancel: () => void;
  /** Saved: the day it went to. */
  onDone: (day: Date) => void;
}

/** `Event Form` in Figma: for a new event, and for changing one. */
export function EventForm({ now, form, read, onChange, onCancel, onDone }: Props) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const all = useCalendars();
  const { accounts } = useGoogle();
  const [state, setState] = useState<"typing" | "saving" | "failed">("typing");
  const failed = state === "failed";
  const remind = useComes<HTMLButtonElement>(CALENDAR.reminder);
  const { draft, day, hours, reminder } = read;
  // An event stays in its calendar.
  const choices = all.calendars.filter(({ id, writable }) => (form.event ? id === form.calendar : writable && isReachable(all, id)));

  const change = (part: Partial<Form>) => {
    setState("typing");
    onChange({ ...form, ...part });
  };
  const save = async () => {
    if (!draft.title || state === "saving") return;
    setState("saving");
    if (await saveEvent(draft)) onDone(day);
    else setState("failed");
  };

  return (
    <form
      className="card event-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h2>{t(form.event ? "calendar.form.edit" : "calendar.form.new")}</h2>
      <Sentence form={form} marks={read.marks} onType={(text) => change({ text })} />
      <div className="chips" onWheel={sideways}>
        <TypedChip
          text={clockShortDate(day, language)}
          label={t("calendar.form.date")}
          onType={(text) => {
            const found = readDay(text, now, language);
            if (found) change({ day: found });
          }}
        />
        <TypedChip
          text={hoursText(draft.when, language, hour12)}
          label={t("calendar.form.time")}
          onType={(text) => {
            const found = readHours(text, now, language);
            if (found !== undefined) change({ hours: found });
          }}
        />
        {hours && (
          <button ref={remind} type="button" className="chip" title={t("calendar.form.reminder")} onClick={() => change({ reminder: nextReminder(reminder) })}>
            <ChipText text={reminderText(reminder)} timing={CHIP} />
          </button>
        )}
      </div>
      <div
        className="chips choices"
        role="radiogroup"
        onWheel={sideways}
      >
        {choices.map((calendar) => (
          <button
            key={calendar.id}
            type="button"
            role="radio"
            className="chip"
            aria-checked={calendar.id === form.calendar}
            onClick={() => change({ calendar: calendar.id })}
          >
            <Colour colour={calendar.colour} />
            {calendarName(calendar, accounts)}
          </button>
        ))}
      </div>
      <footer>
        {failed && <span data-tone="error">{t("calendar.form.failed")}</span>}
        <button type="button" className="quiet" onClick={onCancel}>
          {t("calendar.form.cancel")}
        </button>
        <Button primary type="submit" disabled={!draft.title || state === "saving"}>
          {t(form.event ? "calendar.form.save" : "calendar.form.add")}
        </Button>
      </footer>
    </form>
  );
}
