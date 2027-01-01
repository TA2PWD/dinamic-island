import { useEffect, useRef, useState, type ReactNode } from "react";
import { CLAUDE, SWAP } from "../../assets/theme/island.ts";
import { act, useClaude, useHistory } from "../../claude/store.ts";
import { useWanted, type Wanted } from "../../claude/wanted.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { isStill } from "../../ui/motion.ts";
import { NotePlace } from "../../ui/NotePlace.tsx";
import { Quiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { useJustShown } from "../../ui/useJustShown.ts";
import { Back } from "./Back.tsx";
import { Background, Output } from "./Background.tsx";
import { Head, VIEWS, type View } from "./Head.tsx";
import { History } from "./History.tsx";
import { AT_ONCE, useClaudeMoves, type Way } from "./moves.ts";
import { NewSession } from "./NewSession.tsx";
import { RequestDetail, Settling } from "./RequestCard.tsx";
import { SessionDetail } from "./SessionDetail.tsx";
import { Sessions } from "./Sessions.tsx";
import { Setup } from "./Setup.tsx";
import { keyOf, shownOf, useAnswers } from "./useAnswers.ts";
import { Usage } from "./Usage.tsx";

/** What lies over the views. */
type Over = { is: "settings" | "new" } | { is: "session" | "output"; id: string } | { is: "request"; id: number };

const SWITCHES = ["permissions", "done", "behind", "sound"] as const;

function Settings({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { choices, failed } = useClaude();
  return (
    <>
      <Back title={t("claude.settings.title")} note={t(failed ? "claude.setup.failed" : "claude.settings.undoDetail")} onBack={onBack}>
        <Button icon="undo" onClick={() => act({ do: "take-out" })}>
          {t("claude.settings.undo")}
        </Button>
      </Back>
      <div className="settings">
        {SWITCHES.map((name) => (
          <SwitchRow key={name} label={t(`claude.settings.${name}`)} on={choices[name]} onChange={(on) => act({ do: "choose", choices: { ...choices, [name]: on } })} />
        ))}
      </div>
    </>
  );
}

function wantedView(wanted: Wanted): { view: View; over: Over | null } {
  if (!("id" in wanted)) return { view: wanted.show, over: null };
  if (wanted.show === "request") return { view: "sessions", over: { is: "request", id: wanted.id } };
  return { view: wanted.show === "output" ? "background" : "sessions", over: { is: wanted.show, id: wanted.id } };
}

/** What is shown, and the row of a list that it belongs to. */
interface Look {
  is: View | Over["is"] | "setup";
  key: string | null;
}

/** How the tab goes from one look to another; `null` when it only slides. */
function wayOf(before: Look | null, now: Look, hasStarted: boolean): Way | null {
  if (!before) return null;
  const { is, key } = now;
  if (key !== null) {
    if ((is === "session" && before.is === "sessions") || (is === "output" && before.is === "background")) return { is: "open", key };
    return is === "request" && before.is === "sessions" ? { is: "ask", key } : null;
  }
  if (before.key !== null) {
    if ((is === "sessions" && before.is === "session") || (is === "background" && before.is === "output")) return { is: "close", key: before.key };
    return is === "sessions" && before.is === "request" ? { is: "asked", key: before.key } : null;
  }
  if (is === "new" && before.is === "sessions") return { is: "new" };
  if (is !== "sessions") return null;
  if (before.is === "new") return { is: hasStarted ? "start" : "cancel" };
  return before.is === "setup" ? { is: "added" } : null;
}

export function ClaudePanel() {
  useLanguage();
  const { requests, sessions, items, setup, off } = useClaude();
  const deleted = useHistory()?.deleted;
  const [view, setView] = useState<View>("sessions");
  const [over, setOver] = useState<Over | null>(null);
  const [answers, answer] = useAnswers();
  const [deletedAt, setDeletedAt] = useState<number | null>(null);
  const [hasStarted, setHasStarted] = useState(false);
  /** How the settings were when Add was pressed, until the button has said that it is done. */
  const [adding, setAdding] = useState<"none" | "old" | null>(null);
  const isQuiet = useJustShown();
  // The user or Claude Code may have changed the file meanwhile.
  useEffect(() => act({ do: "look" }), []);

  const wanted = useWanted();
  const [followed, setFollowed] = useState<Wanted | null>(null);
  if (wanted !== followed) {
    setFollowed(wanted);
    if (wanted) {
      const next = wantedView(wanted);
      setView(next.view);
      setOver(next.over);
    }
  }

  const back = () => setOver(null);
  const pick = (name: View) => {
    setView(name);
    setOver(null);
  };
  const shownRequests = shownOf(requests, answers);
  // What it was about may be gone: a session ends, a request is answered in the terminal.
  const session = over?.is === "session" ? sessions.find(({ id }) => id === over.id) : undefined;
  const item = over?.is === "output" ? items.find(({ id }) => id === over.id) : undefined;
  const request = over?.is === "request" ? shownRequests.find(({ id }) => id === over.id) : undefined;

  const isAdded = adding !== null && setup === "ready";
  useEffect(() => {
    if (!isAdded) return;
    const timer = setTimeout(() => setAdding(null), isStill() ? 0 : CLAUDE.addedMs);
    return () => clearTimeout(timer);
  }, [isAdded]);

  // What waits for an answer comes before anything else, even if the hooks were added by hand.
  const isSetUp = (setup === "ready" && !isAdded) || shownRequests.length > 0;
  let now: Look = { is: view, key: null };
  let screen: ReactNode = null;
  if (!isSetUp) {
    now = { is: "setup", key: null };
    screen = <Setup added={isAdded ? adding : null} onAdd={setAdding} />;
  } else if (over?.is === "settings") {
    now = { is: "settings", key: null };
    screen = <Settings onBack={back} />;
  } else if (over?.is === "new") {
    now = { is: "new", key: null };
    screen = (
      <NewSession
        onBack={back}
        onStarted={() => {
          setHasStarted(true);
          back();
        }}
      />
    );
  } else if (session) {
    now = { is: "session", key: session.id };
    screen = <SessionDetail session={session} onBack={back} />;
  } else if (item) {
    now = { is: "output", key: item.id };
    screen = <Output item={item} onBack={back} />;
  } else if (request) {
    now = { is: "request", key: keyOf(request, shownRequests) };
  }

  const ofRequest = request && isSetUp ? request.id : null;
  const look = `${now.is} ${ofRequest ?? now.key ?? ""}`;
  const [shown, setShown] = useState<{ look: string; now: Look; before: Look | null }>({ look, now, before: null });
  if (shown.look !== look) setShown({ look, now, before: shown.now });
  const way = wayOf(shown.before, now, hasStarted);
  const stage = useRef<HTMLDivElement>(null);
  useClaudeMoves(stage, look, way, isQuiet);

  const contents: Record<View, () => ReactNode> = {
    sessions: () => (
      <Sessions
        requests={shownRequests}
        answers={answers}
        onAnswer={answer}
        onOpenSession={(id) => setOver({ is: "session", id })}
        onOpenRequest={(id) => setOver({ is: "request", id })}
      />
    ),
    background: () => <Background onOpen={(id) => setOver({ is: "output", id })} />,
    history: () => (
      <History
        onDelete={(id) => {
          setDeletedAt(Date.now());
          act({ do: "delete", id });
        }}
      />
    ),
    usage: () => <Usage />,
  };

  const slides = way ? { step: 0, timing: AT_ONCE } : { step: SWAP.step, timing: SWAP };
  const isOver = screen !== null;
  const id = isOver ? look : "lists";
  const place = now.is === "setup" ? -1 : isOver ? 1 : 0;
  screen ??= (
    <>
      <Head
        view={view}
        isDeleted={view === "history" && !request && deleted === true}
        deletedAt={deletedAt}
        onView={pick}
        onNew={
          view === "sessions" && !request
            ? () => {
                setHasStarted(false);
                setOver({ is: "new" });
              }
            : null
        }
        onSettings={() => setOver({ is: "settings" })}
      />
      <NotePlace>
        {off && (
          <div className="warning" data-tone="warning">
            <span className="tile">
              <Icon name="permission" />
            </span>
            <strong>{t("claude.setup.off")}</strong>
          </div>
        )}
      </NotePlace>
      <Swap id={request ? look : view} place={VIEWS.indexOf(view)} {...slides} className="views" isQuiet={isQuiet}>
        <div className="view">
          {request ? (
            <Settling of={String(request.id)}>
              <RequestDetail request={request} answer={answers.find((one) => one.request.id === request.id)} onAnswer={answer} />
            </Settling>
          ) : (
            contents[view]()
          )}
        </div>
      </Swap>
    </>
  );
  return (
    <Quiet value={isQuiet}>
      <div className="claude-stage" ref={stage}>
        <Swap id={id} place={place} {...slides} className="claude-tab" isQuiet={isQuiet}>
          <div className="claude">{screen}</div>
        </Swap>
      </div>
    </Quiet>
  );
}
