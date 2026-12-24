import { t, useLanguage } from "../../i18n/index.ts";
import { DAY, repeatFrom, wallOf, type Repeat } from "../../notes/state.ts";
import { dayName } from "../../notes/text.ts";

const CHOICES = ["day", "weekdays", "week", "month", "year"] as const;

/** Whether a note comes again: the choices, and the days of the week while they are what is chosen. */
export function RepeatChoice({ at, repeat, onChange }: { at: number | null; repeat: Repeat | null; onChange: (repeat: Repeat | null, at: number) => void }) {
  const language = useLanguage();
  const tomorrow = (Math.floor(wallOf(new Date()) / DAY) + 1) * DAY + 9 * 60;
  const from = at ?? tomorrow;
  const onDays = repeat?.every === "week";
  const days = onDays ? repeat.days : [];
  const turn = (day: number) => {
    const next = days.includes(day) ? days.filter((one) => one !== day) : [...days, day];
    if (next.length) onChange(repeatFrom("week", from, next), from);
  };
  return (
    <div className="repeat">
      <div role="radiogroup" aria-label={t("notes.repeat.label")}>
        <button type="button" role="radio" className="chip" aria-checked={!repeat} onClick={() => onChange(null, from)}>
          {t("notes.repeat.none")}
        </button>
        {CHOICES.map((every) => (
          <button
            key={every}
            type="button"
            role="radio"
            className="chip"
            aria-checked={repeat?.every === every}
            onClick={() => repeat?.every !== every && onChange(repeatFrom(every, from), from)}
          >
            {t(`notes.repeat.${every}`)}
          </button>
        ))}
      </div>
      {onDays && (
        <div role="group" aria-label={t("notes.repeat.week")}>
          {[0, 1, 2, 3, 4, 5, 6].map((day) => (
            <button key={day} type="button" className="chip" aria-pressed={days.includes(day)} onClick={() => turn(day)}>
              {dayName(day, language)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
