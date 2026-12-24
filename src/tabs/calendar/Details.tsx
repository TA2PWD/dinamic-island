import { isReachable, type Entry } from "../../calendar/state.ts";
import { act, useCalendars } from "../../calendar/store.ts";
import { calendarName, reminderText, whenText } from "../../calendar/text.ts";
import { useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { Bar, CardHead } from "./parts.tsx";

interface Props {
  entry: Entry;
  onBack: () => void;
  onEdit: () => void;
}

/** One event, with what can be done with it. */
export function Details({ entry, onBack, onEdit }: Props) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const calendars = useCalendars();
  const { accounts } = useGoogle();
  const calendar = calendars.calendars.find(({ id }) => id === entry.calendar);
  const account = accounts.find(({ id }) => id === calendar?.account);
  const editable = entry.editable && isReachable(calendars, entry.calendar);
  const reminds = entry.when.kind === "timed" && entry.reminders.length > 0;
  const name = calendar ? calendarName(calendar, accounts) : "";
  return (
    <section className="card details">
      <CardHead title={t("calendar.event")} onBack={onBack} />
      <h3>
        <Bar colours={entry.colours} />
        <span>{entry.title || t("calendar.untitled")}</span>
      </h3>
      <p>{whenText(entry.when, language, hour12)}</p>
      <p>{account ? `${t("calendar.inCalendar", { name })}, ${account.address}` : name}</p>
      {reminds && <p>{t("calendar.reminds", { when: entry.reminders.map(reminderText).join(", ") })}</p>}
      <footer>
        {editable && (
          <>
            <Button
              data-tone="error"
              onClick={() => {
                act({ do: "delete", id: entry.id });
                onBack();
              }}
            >
              {t("calendar.delete")}
            </Button>
            <Button data-asks-text onClick={onEdit}>
              {t("calendar.edit")}
            </Button>
          </>
        )}
        {entry.link && (
          <Button primary onClick={() => act({ do: "join", id: entry.id })}>
            {t("calendar.join")}
          </Button>
        )}
      </footer>
    </section>
  );
}
