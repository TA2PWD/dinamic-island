import { useEffect, useState, type ReactNode } from "react";
import { isSignedIn, todosOf, type Pull } from "../../github/state.ts";
import { act, useGithub } from "../../github/store.ts";
import { useWanted, type Wanted } from "../../github/wanted.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Local } from "../../repos/state.ts";
import { askRepo, useRepos } from "../../repos/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { Account } from "./Account.tsx";
import { Branches, NewBranch } from "./Branches.tsx";
import { CommandOutput } from "./CommandOutput.tsx";
import { Commit } from "./Commit.tsx";
import { Empty } from "./Empty.tsx";
import { ClonePlace, Folders } from "./Folders.tsx";
import { Comment, Issues, NewIssue, type Thread } from "./Issues.tsx";
import { LocalRepo, troubleText, type Trouble } from "./LocalRepo.tsx";
import { LocalRepos } from "./LocalRepos.tsx";
import { Note, NotePlace } from "./Note.tsx";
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

export function GithubPanel() {
  useLanguage();
  const github = useGithub();
  const { login, waiting, ready, trouble, failed, closing, repos, pulls, mentions, runs } = github;
  const [view, setView] = useState<View>("todo");
  const [over, setOver] = useState<Over | null>(null);
  const { repos: locals, commands } = useRepos();
  const [stuck, setStuck] = useState<Trouble | null>(null);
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
  };
  const isRepos = view === "repos";
  const stuckAt = isRepos && stuck ? locals.find(({ path }) => path === stuck.path) : undefined;

  let id: string = view;
  let place: number = VIEWS.indexOf(view);
  let screen: ReactNode = null;
  if (!isSignedIn(github)) {
    const isToken = over?.is === "token" && !waiting;
    id = waiting ? "connecting" : isToken ? "token" : "sign-in";
    place = VIEWS.length + (waiting || isToken ? 1 : 0);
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
      place = VIEWS.length + (id === "commit" || id === "branches" || id === "command" ? 1 : id === "new-branch" ? 2 : 0);
    }
  }

  const contents: Record<View, () => ReactNode> = {
    todo: () => <Todo onRun={(repo, run) => setOver({ is: "run", repo, run })} onReply={reply} />,
    actions: () => <Runs onOpen={(repo, run) => setOver({ is: "run", repo, run })} />,
    issues: () => (
      <Issues
        onComment={({ repo, number, author, created, title }) => setOver({ is: "comment", thread: { repo, number, who: author, at: created, text: title, mention: null } })}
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
  const waits = todosOf(github).length;
  const counts: Partial<Record<View, number>> = { todo: waits || undefined };
  const canAdd = view === "issues" && ready;

  function content(): ReactNode {
    if (!ready && trouble) return <Empty icon="wifi-off" tone="warning" title={t("github.unread")} detail={t(`github.fail.${trouble}`)} />;
    if (!ready) return <Empty icon="loading" title={t("github.reading")} detail={t("github.readingDetail")} />;
    if (!repos.some(({ chosen }) => chosen))
      return (
        <Empty icon="repo" title={t("github.repos.none")} detail={t("github.repos.noneDetail")}>
          <Button primary onClick={() => setOver({ is: "repos" })}>
            {t("github.repos.choose")}
          </Button>
        </Empty>
      );
    const wrong = failed ?? trouble;
    return (
      <>
        {isRepos && <NotePlace>{stuckAt && stuck && <Note text={`${stuckAt.name}: ${troubleText(stuck, stuckAt.behind)}`} />}</NotePlace>}
        {wrong && <Warning text={t(`github.fail.${wrong}`)} />}
        {contents[view]()}
      </>
    );
  }

  screen ??= (
    <>
      <header>
        {closing ? (
          <div className="closed-issue">
            <strong>{t("github.issues.closed")}</strong>
            <Button primary onClick={() => act({ do: "undo" })}>
              {t("github.undo")}
            </Button>
          </div>
        ) : (
          <div className="chips">
            {VIEWS.map((name) => (
              <Button key={name} aria-pressed={view === name} onClick={() => pick(name)}>
                {t(`github.views.${name}`)}
                {counts[name] && <span className="count">{counts[name]}</span>}
              </Button>
            ))}
          </div>
        )}
        {canAdd && <IconButton icon="plus" label={t("github.newIssue.title")} data-asks-text onClick={() => setOver({ is: "new-issue" })} />}
        <IconButton icon="repo" label={t("github.local.title")} onClick={() => setOver({ is: "folders" })} />
        <button type="button" className="icon-button" aria-label={t("github.account.title")} title={t("github.account.title")} onClick={() => setOver({ is: "account" })}>
          {login.slice(0, 1).toLocaleUpperCase("en")}
        </button>
      </header>
      {content()}
    </>
  );
  return (
    <Swap id={id} place={place} className="github-tab">
      <div className="github">{screen}</div>
    </Swap>
  );
}
