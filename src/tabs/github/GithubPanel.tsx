import { useEffect, useState, type ReactNode } from "react";
import { isSignedIn, todosOf, type Pull } from "../../github/state.ts";
import { act, useGithub } from "../../github/store.ts";
import { useWanted, type Wanted } from "../../github/wanted.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { Account } from "./Account.tsx";
import { Empty } from "./Empty.tsx";
import { Comment, Issues, NewIssue, type Thread } from "./Issues.tsx";
import { Merge, Pulls } from "./Pulls.tsx";
import { Repos } from "./Repos.tsx";
import { BrokenRun, Runs } from "./Runs.tsx";
import { Connecting, PasteToken, SignIn } from "./SignIn.tsx";
import { Todo } from "./Todo.tsx";

const VIEWS = ["todo", "actions", "issues", "pulls"] as const;
type View = (typeof VIEWS)[number];

/** What lies over the lists. */
type Over = { is: "account" | "repos" | "new-issue" | "token" } | { is: "run"; repo: string; run: number } | { is: "merge"; repo: string; number: number } | { is: "comment"; thread: Thread };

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
    } else if (wanted) setView(wanted.show);
  }

  const back = () => setOver(null);
  const pick = (name: View) => {
    setView(name);
    setOver(null);
  };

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
    else if (over.is === "new-issue") screen = <NewIssue onBack={back} />;
    else if (over.is === "comment") screen = <Comment thread={over.thread} onBack={back} />;
    else if (run) screen = <BrokenRun run={run} onBack={back} />;
    else if (pull) screen = <Merge pull={pull} onBack={back} />;
    if (screen) {
      id = over.is;
      place = VIEWS.length;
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
        <IconButton icon="repo" label={t("github.repos.choose")} onClick={() => setOver({ is: "repos" })} />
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
