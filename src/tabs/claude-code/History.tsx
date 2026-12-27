import { act, useHistory } from "../../claude/store.ts";
import { agoText, placeText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { Empty } from "./Empty.tsx";

/** The recent sessions that are not open. */
export function History() {
  useLanguage();
  const now = useNow().getTime();
  const past = useHistory()?.past;
  if (!past) return null;
  if (!past.length) return <Empty icon="history" title={t("claude.empty.history")} detail={t("claude.empty.historyDetail")} />;
  return (
    <ul>
      {past.map(({ id, project, place, title, at, pinned }) => (
        <ListRow key={id} icon="history" tone="neutral" title={project} pinned={pinned} tag={placeText(place)} detail={title ?? t("claude.history.untitled")}>
          <span className="meta">{agoText(now - at)}</span>
          <span className="actions">
            <IconButton icon="pin" label={t(pinned ? "claude.history.unpin" : "claude.history.pin")} onClick={() => act({ do: "pin", id, pinned: !pinned })} />
            <IconButton icon="copy" label={t("claude.history.copy")} onClick={() => act({ do: "copy", id })} />
            <IconButton icon="bin" label={t("claude.history.delete")} onClick={() => act({ do: "delete", id })} />
            <Button primary icon="terminal" onClick={() => act({ do: "resume", id })}>
              {t("claude.history.resume")}
            </Button>
          </span>
        </ListRow>
      ))}
    </ul>
  );
}
