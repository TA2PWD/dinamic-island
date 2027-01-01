import { useRef } from "react";
import { greenOf, pageOfIssue, pageOfReview, todosOf, type Pull, type Todo as One } from "../../github/state.ts";
import { act, useGithub } from "../../github/store.ts";
import { agoText, brokeText, checksText, repoText, whenText } from "../../github/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { RowList } from "../../ui/RowList.tsx";
import type { Tone } from "../../ui/tone.ts";
import { Empty } from "./Empty.tsx";
import { useTodoMoves } from "./moves.ts";

export interface Opens {
  onRun: (repo: string, run: number) => void;
  onReply: (mention: string) => void;
}

interface Look {
  icon: IconName;
  tone: Tone;
  /** In the large card: why it is here, where, what, and more of it. */
  why: string;
  where: string;
  title: string;
  more: string;
  /** In a row. */
  name: string;
  detail: string;
  /** What is done with it. */
  go: { icon: IconName; label: string; run: () => void };
}

function lookOf(todo: One, login: string, now: number, { onRun, onReply }: Opens): Look {
  switch (todo.kind) {
    case "review": {
      const { pull } = todo;
      const repo = repoText(pull.repo, login);
      return {
        icon: "pull-request",
        tone: "notification",
        why: t("github.todo.review"),
        where: `${repo} #${pull.number}`,
        title: pull.title,
        more: `${t("github.todo.opened", { who: pull.author, when: agoText(now - pull.created) })}, ${t("github.todo.files", { count: pull.files })}`,
        name: `${pull.title} #${pull.number}`,
        detail: `${repo}, ${t("github.todo.reviewDetail")}`,
        go: { icon: "open", label: t("github.todo.look"), run: () => act({ do: "open", address: pageOfReview(pull) }) },
      };
    }
    case "issue": {
      const { issue } = todo;
      const repo = repoText(issue.repo, login);
      return {
        icon: "issue",
        tone: "success",
        why: t("github.todo.issue"),
        where: `${repo} #${issue.number}`,
        title: issue.title,
        more: t("github.todo.opened", { who: issue.author, when: agoText(now - issue.created) }),
        name: `${issue.title} #${issue.number}`,
        detail: `${repo}, ${t("github.todo.issueDetail")}`,
        go: { icon: "open", label: t("github.open"), run: () => act({ do: "open", address: pageOfIssue(issue) }) },
      };
    }
    case "mention": {
      const { mention } = todo;
      const where = `${repoText(mention.repo, login)} #${mention.number}`;
      return {
        icon: "mention",
        tone: "info",
        why: t("github.todo.mention", { who: mention.who }),
        where,
        title: mention.title,
        more: mention.text,
        name: t("github.todo.quote", { text: mention.text }),
        detail: `${where}, ${t("github.todo.mentionDetail", { who: mention.who })}`,
        go: { icon: "comment", label: t("github.todo.reply"), run: () => onReply(mention.id) },
      };
    }
    case "run": {
      const { run } = todo;
      const repo = repoText(run.repo, login);
      const step = run.step && t("github.runs.inStep", { step: run.step });
      return {
        icon: "broken",
        tone: "error",
        why: brokeText(run.name),
        where: `${repo}, ${run.branch}`,
        title: run.title,
        more: step ?? "",
        name: brokeText(run.name),
        detail: `${repo}, ${step ?? run.branch}`,
        go: { icon: "open", label: t("github.runs.log"), run: () => onRun(run.repo, run.id) },
      };
    }
  }
}

/** The lines added and removed, and the tests. */
function Size({ pull }: { pull: Pull }) {
  useLanguage();
  const green = greenOf(pull.added, pull.removed);
  return (
    <p className="size">
      <b data-tone="success">+{pull.added}</b>
      <b data-tone="error">−{pull.removed}</b>
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} data-tone={pull.added + pull.removed === 0 ? "neutral" : i < green ? "success" : "error"} />
      ))}
      <small data-tone={pull.checks.broken ? "error" : "success"}>{checksText(pull.checks)}</small>
    </p>
  );
}

/** What waits for the user: the first in large, and the others beside it. */
export function Todo(opens: Opens) {
  useLanguage();
  const github = useGithub();
  const now = useNow().getTime();
  const [first, ...others] = todosOf(github);
  const stage = useRef<HTMLDivElement>(null);
  useTodoMoves(stage, first?.key, useQuiet());
  if (!first) return <Empty icon="check" title={t("github.todo.empty")} detail={t("github.todo.emptyDetail")} />;
  const pull = first.kind === "review" ? first.pull : null;
  const large = lookOf(first, github.login, now, opens);
  const read = (key: string) => act({ do: "read", key });
  return (
    <div className="todo" ref={stage}>
      <section className="card first" key={first.key}>
        <header>
          <span className="tile" data-tone={large.tone}>
            <Icon name={large.icon} />
          </span>
          <span className="words">
            <strong>{large.why}</strong>
            <span>{large.where}</span>
          </span>
        </header>
        <h3>{large.title}</h3>
        <p className="more" data-lines={first.kind === "mention" || undefined}>
          {large.more}
        </p>
        {pull && <Size pull={pull} />}
        <footer>
          <Button icon="check" onClick={() => read(first.key)}>
            {t("github.todo.read")}
          </Button>
          <Button primary icon={large.go.icon} onClick={large.go.run}>
            {large.go.label}
          </Button>
        </footer>
      </section>
      <RowList name="others">
        {others.map((todo) => {
          const { icon, tone, name, detail, go } = lookOf(todo, github.login, now, opens);
          return (
            <ListRow key={todo.key} id={todo.key} icon={icon} tone={tone} title={name} detail={detail}>
              <span className="meta">{whenText(now - todo.at)}</span>
              <span className="actions">
                <IconButton icon="check" label={t("github.todo.read")} onClick={() => read(todo.key)} />
                <IconButton icon={go.icon} label={go.label} onClick={go.run} />
              </span>
            </ListRow>
          );
        })}
      </RowList>
    </div>
  );
}
