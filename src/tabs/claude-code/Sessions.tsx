import type { Session } from "../../claude/state.ts";
import { act, useClaude } from "../../claude/store.ts";
import { doingText, placeText, sinceText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import type { IconName } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import type { Tone } from "../../ui/tone.ts";
import { Empty } from "./Empty.tsx";
import { RequestCard, Settling } from "./RequestCard.tsx";

const LOOKS: Record<Session["state"], { icon: IconName; tone: Tone }> = {
  waiting: { icon: "session", tone: "warning" },
  running: { icon: "tool", tone: "notification" },
  done: { icon: "session", tone: "success" },
  idle: { icon: "session", tone: "neutral" },
};

interface Props {
  onOpenSession: (id: string) => void;
  onOpenRequest: (id: number) => void;
}

/** What waits for permission in large, then the open sessions. A press on one brings its window forward. */
export function Sessions({ onOpenSession, onOpenRequest }: Props) {
  useLanguage();
  const now = useNow().getTime();
  const { requests, sessions } = useClaude();
  // Its card already says so.
  const rows = sessions.filter(({ id, state }) => state !== "waiting" || !requests.some(({ session }) => session === id));
  if (!requests.length && !rows.length) return <Empty icon="session" title={t("claude.empty.title")} detail={t("claude.empty.detail")} />;
  return (
    <Settling of={requests.map(({ id }) => id).join()}>
      <ul>
        {requests.map((request) => (
          <RequestCard key={request.id} request={request} onOpen={() => onOpenRequest(request.id)} />
        ))}
        {rows.map((session) => (
          <ListRow
            key={session.id}
            {...LOOKS[session.state]}
            title={session.project}
            tag={placeText(session.place)}
            detail={doingText(session)}
            onClick={() => act({ do: "go", session: session.id })}
          >
            <span className="meta">{sinceText(session, now)}</span>
            <span className="actions">
              <Button onClick={() => onOpenSession(session.id)}>{t("claude.detail.open")}</Button>
            </span>
          </ListRow>
        ))}
      </ul>
    </Settling>
  );
}
