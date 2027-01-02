import { wantFor } from "../claude/wanted.ts";
import { wantFor as wantOnGithub } from "../github/wanted.ts";
import { t, useLanguage } from "../i18n/index.ts";
import { useSettings } from "../settings.ts";
import { wantFor as wantOnTailscale } from "../tailscale/wanted.ts";
import { Button } from "../ui/Button.tsx";
import { ListRow } from "../ui/ListRow.tsx";
import { tabOf } from "./catalogue.ts";
import { age, describeMissed } from "./describe.ts";
import type { Entry } from "./queue.ts";

interface Props {
  entries: Entry[];
  now: Date;
  onClear: () => void;
  onOpen: (tab: string) => void;
}

/** What came while the island was hidden, the newest first. A row opens the tab its event is about. */
export function MissedPanel({ entries, now, onClear, onOpen }: Props) {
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
          const tab = tabOf(event);
          return (
            <ListRow key={id} icon={icon} tone={tone} title={title} detail={detail} onClick={tab ? () => (wantFor(event), wantOnGithub(event), wantOnTailscale(event), onOpen(tab)) : undefined}>
              <time dateTime={new Date(at).toISOString()}>{age(now.getTime() - at)}</time>
            </ListRow>
          );
        })}
      </ul>
    </div>
  );
}
