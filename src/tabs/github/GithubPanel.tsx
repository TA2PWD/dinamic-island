import { useEffect, useRef, useState, type ReactNode } from "react";
import { GITHUB, SWAP } from "../../assets/theme/island.ts";
import { isSignedIn, todosOf, type Pull } from "../../github/state.ts";
import { act, useGithub } from "../../github/store.ts";
import { useWanted, type Wanted } from "../../github/wanted.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Local } from "../../repos/state.ts";
import { askRepo, useRepos } from "../../repos/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { NotePlace } from "../../ui/NotePlace.tsx";
import { Quiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import { Undo } from "../../ui/Undo.tsx";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { Account } from "./Account.tsx";
import { Branches, NewBranch } from "./Branches.tsx";
import { CommandOutput } from "./CommandOutput.tsx";
import { Commit } from "./Commit.tsx";
import { Empty } from "./Empty.tsx";
import { ClonePlace, Folders } from "./Folders.tsx";
import { Comment, Issues, NewIssue, type Thread } from "./Issues.tsx";
import { LocalRepo, troubleText, type Trouble } from "./LocalRepo.tsx";
import { LocalRepos } from "./LocalRepos.tsx";
import { AT_ONCE, useGithubMoves, type Way } from "./moves.ts";
import { Note } from "./Note.tsx";
import { Merge, Pulls } from "./Pulls.tsx";
import { Repos } from "./Repos.tsx";
import { BrokenRun, Runs } from "./Runs.tsx";
import { Connecting, PasteToken, SignIn } from "./SignIn.tsx";
import { Todo } from "./Todo.tsx";

const VIEWS = ["todo", "actions", "issues", "pulls", "repos"] as const;
type View = (typeof VIEWS)[number];

/** What lies over the lists. */
type Over =
  | { is: "account" | "repos" | "folders" | "new-issue" | "token" }
  | { is: "clone"; repo: string }
  /** One repo on the computer, and what lies over it in turn. */
  | { is: "local" | "commit" | "branches" | "new-branch"; path: string }
  /** `back`: it was opened from its repo, and not by a capsule. */
  | { is: "command"; id: number; back: string | null }
  | { is: "run"; repo: string; run: number }
  | { is: "merge"; repo: string; number: number }
  | { is: "comment"; thread: Thread };

/** What is not as it should be, over the list it is about. */
function Warning({ text }: { text: string }) {
  return (
    <div className="warning" data-tone="warning">
      <span className="tile">
        <Icon name="issue" />
      </span>
      <strong>{text}</strong>
    </div>
  );
}

interface HeadProps {
  view: View;
  /** How much waits for the user. */
  waits: number;
  login: string;
  /** An issue was closed, and that can be undone. */
  closing: boolean;
  closedAt: number | null;
  onView: (view: View) => void;
  /** Writes an issue. */
  onAdd: (() => void) | null;
  onFolders: () => void;
  onAccount: () => void;
  isQuiet: () => boolean;
}

/** The top row of the lists, which stays while they change. */
function Head({ view, waits, login, closing, closedAt, onView, onAdd, onFolders, onAccount, isQuiet }: HeadProps) {
  useLanguage();
  const row = useComes<HTMLDivElement>(GITHUB.words, isQuiet);
  const count = useComes<HTMLSpanElement>(GITHUB.there, isQuiet);
  const add = useComes<HTMLButtonElement>(GITHUB.there, isQuiet);
  const counts: Partial<Record<View, number>> = { todo: waits || undefined };
  return (
    <header>
      {closing ? (
        <div key="closed" className="closed-issue" ref={row}>
          <strong>{t("github.issues.closed")}</strong>
          <Undo label={t("github.undo")} since={closedAt} ms={GITHUB.undoMs} onUndo={() => act({ do: "undo" })} />
        </div>
      ) : (
        <div key="chips" className="chips" ref={row}>
          <Ground timing={GITHUB.ground} />
          {VIEWS.map((name) => (
            <Button key={name} aria-pressed={view === name} onClick={() => onView(name)}>
              {t(`github.views.${name}`)}
              {counts[name] && (
                <span className="count" ref={count}>
                  <Digits text={String(counts[name])} timing={GITHUB.digits} fromEnd isQuiet={isQuiet} />
                </span>
              )}
            </Button>
          ))}
        </div>
      )}
      {onAdd && <IconButton ref={add} icon="plus" label={t("github.newIssue.title")} data-asks-text onClick={onAdd} />}
      <IconButton icon="repo" label={t("github.local.title")} onClick={onFolders} />
      <button type="button" className="icon-button" aria-label={t("github.account.title")} title={t("github.account.title")} onClick={onAccount}>
        {login.slice(0, 1).toLocaleUpperCase("en")}
      </button>
    </header>
  );
}

export function GithubPanel() {
  useLanguage();
  const github = useGithub();
  const { login, waiting, ready, trouble, failed, closing, repos, pulls, mentions, runs } = github;
  const [view, setView] = useState<View>("todo");
  const [over, setOver] = useState<Over | null>(null);
  const { repos: locals, commands } = useRepos();
  const [stuck, setStuck] = useState<Trouble | null>(null);
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const isQuiet = useJustShown();
  // The lists may be a minute old, and the user may have signed in to `gh` meanwhile.
  useEffect(() => act({ do: "look" }), []);

  const reply = (id: string) => {
    const mention = mentions.find((one) => one.id === id);
    if (mention) setOver({ is: "comment", thread: { ...mention, mention: id } });
  };

  const wanted = useWanted();
  const [followed, setFollowed] = useState<Wanted | null>(null);
  if (wanted !== followed) {
    setFollowed(wanted);
    setOver(null);
    if (wanted?.show === "run") {
      setView("actions");
      setOver({ is: "run", repo: wanted.repo, run: wanted.run });
    } else if (wanted?.show === "comment") {
      setView("todo");
      reply(wanted.mention);
    } else if (wanted?.show === "command") {
      setView("repos");
      setOver({ is: "command", id: wanted.id, back: null });
    } else if (wanted) setView(wanted.show);
  }

  const back = () => setOver(null);
  const pick = (name: View) => {
    setView(name);
    setOver(null);
  };

  /** A repo on the computer, and the screens that are opened from it. */
  function inRepo(is: "local" | "commit" | "branches" | "new-branch", path: string): ReactNode {
    const local = locals.find((one) => one.path === path);
    if (!local) return null;
    const home = () => setOver({ is: "local", path });
    const branches = () => setOver({ is: "branches", path });
    if (is === "commit") return <Commit local={local} onTrouble={setStuck} onBack={home} />;
    if (is === "branches") return <Branches local={local} onTrouble={setStuck} onNew={() => setOver({ is: "new-branch", path })} onBack={home} />;
    if (is === "new-branch") return <NewBranch local={local} onDone={home} onBack={branches} />;
    return (
      <LocalRepo
        local={local}
        trouble={stuck?.path === path ? stuck : null}
        onTrouble={setStuck}
        onBack={() => (setStuck(null), back())}
        onCommit={() => setOver({ is: "commit", path })}
        onBranches={branches}
        onOutput={(id) => setOver({ is: "command", id, back: path })}
      />
    );
  }
  const pullFromCard = async ({ path }: Local) => {
    setStuck(null);
    const failed = await askRepo(path, { do: "pull" });
    if (failed) setStuck({ path, what: "pull", failed });
    return !failed;
  };
  const isRepos = view === "repos";
  const stuckAt = isRepos && stuck ? locals.find(({ path }) => path === stuck.path) : undefined;

  /** Of the lists, or of what lies over them. The ways to sign in are before the lists, which come from the right once the user has. */
  let id = "lists";
  let place = 0;
  let screen: ReactNode = null;
  if (!isSignedIn(github)) {
    const isToken = over?.is === "token" && !waiting;
    id = waiting ? "connecting" : isToken ? "token" : "sign-in";
    place = waiting || isToken ? -1 : -2;
    screen = waiting ? <Connecting code={waiting.code} /> : isToken ? <PasteToken onBack={back} /> : <SignIn onToken={() => setOver({ is: "token" })} />;
  } else if (over) {
    // What it was about may be gone: a run has been run again, a pull request was merged.
    const run = over.is === "run" ? runs.find((one) => one.repo === over.repo && one.id === over.run && one.state === "broken") : undefined;
    const pull = over.is === "merge" ? pulls.find((one) => one.repo === over.repo && one.number === over.number && one.merged === null) : undefined;
    if (over.is === "account") screen = <Account onBack={back} />;
    else if (over.is === "repos") screen = <Repos onBack={back} />;
    else if (over.is === "folders") screen = <Folders onBack={back} />;
    else if (over.is === "clone") screen = <ClonePlace repo={over.repo} onBack={back} />;
    else if (over.is === "new-issue") screen = <NewIssue onBack={back} />;
    else if (over.is === "comment") screen = <Comment thread={over.thread} onBack={back} />;
    else if (run) screen = <BrokenRun run={run} onBack={back} />;
    else if (pull) screen = <Merge pull={pull} onBack={back} />;
    else if ("path" in over) screen = inRepo(over.is, over.path);
    else if (over.is === "command") {
      const command = commands.find((one) => one.id === over.id);
      const { back: from } = over;
      if (command) screen = <CommandOutput run={command} onBack={from === null ? back : () => setOver({ is: "local", path: from })} />;
      // Stopped, it is gone, and the repo it was opened from shows again.
      else if (from !== null) screen = inRepo("local", from);
    }
    if (screen) {
      const isGone = over.is === "command" && !commands.some((one) => one.id === over.id);
      id = isGone ? "local" : over.is;
      place = id === "commit" || id === "branches" || id === "command" ? 2 : id === "new-branch" ? 3 : 1;
    }
  }

  const contents: Record<View, () => ReactNode> = {
    todo: () => <Todo onRun={(repo, run) => setOver({ is: "run", repo, run })} onReply={reply} />,
    actions: () => <Runs onOpen={(repo, run) => setOver({ is: "run", repo, run })} />,
    issues: () => (
      <Issues
        onComment={({ repo, number, author, created, title }) => setOver({ is: "comment", thread: { repo, number, who: author, at: created, text: title, mention: null } })}
        onClose={({ repo, number }) => {
          setClosedAt(Date.now());
          act({ do: "close", repo, number });
        }}
      />
    ),
    repos: () => (
      <LocalRepos
        onOpen={({ path }) => setOver({ is: "local", path })}
        onPull={pullFromCard}
        onPlace={(repo) => setOver({ is: "clone", repo })}
        onChoose={() => setOver({ is: "repos" })}
      />
    ),
    pulls: () => <Pulls onMerge={({ repo, number }: Pull) => setOver({ is: "merge", repo, number })} />,
  };

  function content(): ReactNode {
    if (!ready && trouble) return <Empty icon="wifi-off" tone="warning" title={t("github.unread")} detail={t(`github.fail.${trouble}`)} />;
    if (!ready) return <Empty waits icon="pull-request" title={t("github.reading")} detail={t("github.readingDetail")} />;
    if (!repos.some(({ chosen }) => chosen))
      return (
        <Empty icon="repo" title={t("github.repos.none")} detail={t("github.repos.noneDetail")}>
          <Button primary onClick={() => setOver({ is: "repos" })}>
            {t("github.repos.choose")}
          </Button>
        </Empty>
      );
    return contents[view]();
  }

  const path = screen && over && "path" in over && id === "local" ? over.path : null;
  const look = id === "lists" ? view : id;
  const [shown, setShown] = useState<{ look: string; path: string | null; before: { look: string; path: string | null } | null }>({ look, path, before: null });
  if (shown.look !== look || shown.path !== path) setShown({ look, path, before: { look: shown.look, path: shown.path } });
  const { before } = shown;
  let way: Way | null = null;
  if (path !== null && before?.look === "repos") way = { is: "open", path };
  else if (look === "repos" && id === "lists" && before?.path && locals.some((one) => one.path === before.path)) way = { is: "close", path: before.path };
  const stage = useRef<HTMLDivElement>(null);
  useGithubMoves(stage, look, way, isQuiet);

  const wrong = ready ? (failed ?? trouble) : null;
  screen ??= (
    <>
      <Head
        view={view}
        waits={todosOf(github).length}
        login={login}
        closing={closing}
        closedAt={closedAt}
        onView={pick}
        onAdd={view === "issues" && ready ? () => setOver({ is: "new-issue" }) : null}
        onFolders={() => setOver({ is: "folders" })}
        onAccount={() => setOver({ is: "account" })}
        isQuiet={isQuiet}
      />
      <Swap id={view} place={VIEWS.indexOf(view)} className="views" isQuiet={isQuiet}>
        <div className="view">
          <NotePlace>{isRepos && stuckAt && stuck && <Note text={`${stuckAt.name}: ${troubleText(stuck, stuckAt.behind)}`} />}</NotePlace>
          <NotePlace>{wrong && <Warning text={t(`github.fail.${wrong}`)} />}</NotePlace>
          {content()}
        </div>
      </Swap>
    </>
  );
  const slides = way ? { step: 0, timing: AT_ONCE } : { step: SWAP.step, timing: SWAP };
  return (
    <Quiet value={isQuiet}>
      <div className="github-stage" ref={stage}>
        <Swap id={id} place={place} {...slides} className="github-tab" isQuiet={isQuiet}>
          <div className="github">{screen}</div>
        </Swap>
      </div>
    </Quiet>
  );
}
