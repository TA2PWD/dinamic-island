import { useEffect, useState, type ReactNode } from "react";
import { act, useClaude, useHistory } from "../../claude/store.ts";
import { useWanted, type Wanted } from "../../claude/wanted.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Back } from "./Back.tsx";
import { Background, Output } from "./Background.tsx";
import { History } from "./History.tsx";
import { NewSession } from "./NewSession.tsx";
import { RequestDetail, Settling } from "./RequestCard.tsx";
import { SessionDetail } from "./SessionDetail.tsx";
import { Sessions } from "./Sessions.tsx";
import { Setup } from "./Setup.tsx";
import { Usage } from "./Usage.tsx";

const VIEWS = ["sessions", "background", "history", "usage"] as const;
type View = (typeof VIEWS)[number];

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

export function ClaudePanel() {
  useLanguage();
  const { requests, sessions, items, setup, off } = useClaude();
  const deleted = useHistory()?.deleted;
  const [view, setView] = useState<View>("sessions");
  const [over, setOver] = useState<Over | null>(null);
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
  // What it was about may be gone: a session ends, a request is answered in the terminal.
  const session = over?.is === "session" ? sessions.find(({ id }) => id === over.id) : undefined;
  const item = over?.is === "output" ? items.find(({ id }) => id === over.id) : undefined;
  const request = over?.is === "request" ? requests.find(({ id }) => id === over.id) : undefined;

  // What waits for an answer comes before anything else, even if the hooks were added by hand.
  const isSetUp = setup === "ready" || requests.length > 0;
  let id: string = view;
  let place = VIEWS.indexOf(view);
  let screen = null;
  if (!isSetUp) {
    id = "setup";
    screen = <Setup />;
  } else if (over?.is === "settings") {
    screen = <Settings onBack={back} />;
  } else if (over?.is === "new") {
    screen = <NewSession onBack={back} />;
  } else if (session) {
    screen = <SessionDetail session={session} onBack={back} />;
  } else if (item) {
    screen = <Output item={item} onBack={back} />;
  }
  if (screen && over && isSetUp) {
    id = "id" in over ? `${over.is}-${over.id}` : over.is;
    place = VIEWS.length;
  }
  if (request && isSetUp) id = `request-${request.id}`;

  const contents: Record<View, ReactNode> = {
    sessions: <Sessions onOpenSession={(id) => setOver({ is: "session", id })} onOpenRequest={(id) => setOver({ is: "request", id })} />,
    background: <Background onOpen={(id) => setOver({ is: "output", id })} />,
    history: <History />,
    usage: <Usage />,
  };
  let content = contents[view];
  if (request)
    content = (
      <Settling of={String(request.id)}>
        <RequestDetail request={request} />
      </Settling>
    );
  const isDeleted = view === "history" && !request && deleted;
  const canStart = view === "sessions" && !request;

  screen ??= (
    <>
      <header>
        {isDeleted ? (
          <div className="deleted">
            <strong>{t("claude.history.deleted")}</strong>
            <Button primary onClick={() => act({ do: "undo" })}>
              {t("claude.history.undo")}
            </Button>
          </div>
        ) : (
          <div className="chips">
            {VIEWS.map((name) => (
              <Button key={name} aria-pressed={view === name} onClick={() => pick(name)}>
                {t(`claude.views.${name}`)}
              </Button>
            ))}
          </div>
        )}
        {canStart && <IconButton icon="plus" label={t("claude.new.title")} onClick={() => setOver({ is: "new" })} />}
        <IconButton icon="settings" label={t("claude.settings.title")} onClick={() => setOver({ is: "settings" })} />
      </header>
      {off && (
        <div className="warning" data-tone="warning">
          <span className="tile">
            <Icon name="permission" />
          </span>
          <strong>{t("claude.setup.off")}</strong>
        </div>
      )}
      {content}
    </>
  );
  return (
    <Swap id={id} place={place} className="claude-tab">
      <div className="claude">{screen}</div>
    </Swap>
  );
}
