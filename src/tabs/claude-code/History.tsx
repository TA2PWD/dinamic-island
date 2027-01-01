import { useEffect, useState } from "react";
import { CLAUDE } from "../../assets/theme/island.ts";
import { act, useHistory } from "../../claude/store.ts";
import { agoText, placeText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Face } from "../../ui/Doing.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { RowList } from "../../ui/RowList.tsx";
import { Empty } from "./Empty.tsx";

/** Copies the command that resumes a session; a tick says so for a moment. */
function Copy({ id }: { id: string }) {
  useLanguage();
  /** How often it was pressed; 0 once the tick has gone. */
  const [copied, setCopied] = useState(0);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), CLAUDE.copiedMs);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <IconButton
      icon={<Face name="copy" doing={copied ? "done" : "idle"} />}
      label={t("claude.history.copy")}
      onClick={() => {
        act({ do: "copy", id });
        setCopied(copied + 1);
      }}
    />
  );
}

/** The recent sessions that are not open. */
export function History({ onDelete }: { onDelete: (id: string) => void }) {
  useLanguage();
  const now = useNow().getTime();
  const past = useHistory()?.past;
  if (!past) return null;
  if (!past.length) return <Empty icon="history" title={t("claude.empty.history")} detail={t("claude.empty.historyDetail")} />;
  return (
    <RowList name="history">
      {past.map(({ id, project, place, title, at, pinned }) => (
        <ListRow key={id} id={id} icon="history" tone="neutral" title={project} pinned={pinned} tag={placeText(place)} detail={title ?? t("claude.history.untitled")}>
          <span className="meta">{agoText(now - at)}</span>
          <span className="actions">
            <IconButton icon="pin" label={t(pinned ? "claude.history.unpin" : "claude.history.pin")} onClick={() => act({ do: "pin", id, pinned: !pinned })} />
            <Copy id={id} />
            <IconButton icon="bin" label={t("claude.history.delete")} onClick={() => onDelete(id)} />
            <Button primary icon="terminal" onClick={() => act({ do: "resume", id })}>
              {t("claude.history.resume")}
            </Button>
          </span>
        </ListRow>
      ))}
    </RowList>
  );
}
