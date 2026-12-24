import { t, useLanguage } from "../i18n/index.ts";
import { useSettings } from "../settings.ts";
import { Button } from "../ui/Button.tsx";
import { ListRow } from "../ui/ListRow.tsx";
import { age, describeMissed } from "./describe.ts";
import type { Entry } from "./queue.ts";

/** What came while the island was hidden, the newest first. */
export function MissedPanel({ entries, now, onClear }: { entries: Entry[]; now: Date; onClear: () => void }) {
  useLanguage();
  const { hour12 } = useSettings();
  return (
    <div className="missed">
      <header>
        <h2>{t("missed.heading")}</h2>
        <Button onClick={onClear}>{t("missed.clear")}</Button>
      </header>
      <ul>
        {entries.toReversed().map(({ id, event, at }) => {
          const { icon, tone, title, detail } = describeMissed(event, hour12);
          return (
            <ListRow key={id} icon={icon} tone={tone} title={title} detail={detail}>
              <time dateTime={new Date(at).toISOString()}>{age(now.getTime() - at)}</time>
            </ListRow>
          );
        })}
      </ul>
    </div>
  );
}
