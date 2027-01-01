import { useRef } from "react";
import type { Request, Session } from "../../claude/state.ts";
import { act, useClaude } from "../../claude/store.ts";
import { doingText, placeText, sinceText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import type { IconName } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { Mark, useJustEnded } from "../../ui/Mark.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { RowList } from "../../ui/RowList.tsx";
import type { Tone } from "../../ui/tone.ts";
import { Words } from "../../ui/Words.tsx";
import { Empty } from "./Empty.tsx";
import { useRequestMoves } from "./moves.ts";
import { ANSWERED, RequestCard, Settling } from "./RequestCard.tsx";
import { keyOf, type Answer, type OnAnswer } from "./useAnswers.ts";

const LOOKS: Record<Session["state"], { icon: IconName; tone: Tone }> = {
  waiting: { icon: "session", tone: "warning" },
  running: { icon: "tool", tone: "notification" },
  done: { icon: "session", tone: "success" },
  idle: { icon: "session", tone: "neutral" },
};

/** One session. Its icon says for a moment what was answered, or that it is done. */
function SessionRow({ session, answer, onOpen }: { session: Session; answer: Answer | undefined; onOpen: () => void }) {
  useLanguage();
  const now = useNow().getTime();
  const { id, state, project, place } = session;
  const isJustDone = useJustEnded(state === "done");
  const look = answer ? ANSWERED[answer.allow ? "allow" : "deny"] : { ...LOOKS[state], ...(isJustDone && { icon: "check" as const }) };
  const isCounting = state === "running" || state === "waiting";
  return (
    <ListRow
      id={id}
      icon={<Mark name={look.icon} turns={!answer && state === "running"} />}
      tone={look.tone}
      title={project}
      tag={placeText(place)}
      detail={<Words kind={doingText(session)}>{doingText(session)}</Words>}
      onClick={() => act({ do: "go", session: id })}
    >
      <span className="meta">
        <Words kind={String(isCounting)}>{sinceText(session, now)}</Words>
      </span>
      <span className="actions">
        <Button onClick={onOpen}>{t("claude.detail.open")}</Button>
      </span>
    </ListRow>
  );
}

interface Props {
  /** Also those that were just answered. */
  requests: Request[];
  answers: Answer[];
  onAnswer: OnAnswer;
  onOpenSession: (id: string) => void;
  onOpenRequest: (id: number) => void;
}

/** What waits for permission in large, then the open sessions. A press on one brings its window forward. */
export function Sessions({ requests, answers, onAnswer, onOpenSession, onOpenRequest }: Props) {
  useLanguage();
  const { sessions } = useClaude();
  const place = useRef<HTMLDivElement>(null);
  useRequestMoves(place, useQuiet());
  // The card of its request already says so, and becomes its row.
  const rows = sessions.filter(({ id }) => !requests.some(({ session }) => session === id));
  if (!requests.length && !rows.length) return <Empty icon="session" title={t("claude.empty.title")} detail={t("claude.empty.detail")} />;
  return (
    <Settling ref={place} of={requests.map(({ id }) => id).join()}>
      <RowList name="sessions" fromAbove>
        {requests.map((request) => (
          <RequestCard
            key={`request-${request.id}`}
            id={keyOf(request, requests)}
            request={request}
            answer={answers.find((one) => one.request.id === request.id)}
            onAnswer={onAnswer}
            onOpen={() => onOpenRequest(request.id)}
          />
        ))}
        {rows.map((session) => (
          <SessionRow key={session.id} session={session} answer={answers.findLast(({ request }) => request.session === session.id)} onOpen={() => onOpenSession(session.id)} />
        ))}
      </RowList>
    </Settling>
  );
}
