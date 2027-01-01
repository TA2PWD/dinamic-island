import { useEffect, useState } from "react";
import { pageOfIssue, type Fail, type Issue } from "../../github/state.ts";
import { act, readLabels, send, useGithub } from "../../github/store.ts";
import { agoText, issueText, repoText, whenText } from "../../github/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { RowList } from "../../ui/RowList.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Letter } from "./Account.tsx";
import { Back } from "./Back.tsx";
import { Empty, ShowAll } from "./Empty.tsx";

/** The longest text GitHub takes. */
const LONGEST = 65_536;
const LONGEST_TITLE = 256;
/** The labels beside the repo, before the user has picked any. */
const OFFERED = 2;

/** The user's issues, with those of others in the chosen repos when the account screen says so. */
export function Issues({ onComment, onClose }: Record<"onComment" | "onClose", (issue: Issue) => void>) {
  useLanguage();
  const { issues, login, scope } = useGithub();
  const isAll = scope === "all";
  const now = useNow().getTime();
  if (!issues.length)
    return (
      <Empty icon="issue" title={t("github.issues.empty")} detail={t(`github.issues.emptyDetail.${scope}`)}>
        {!isAll && <ShowAll action={{ do: "issues", scope: "all" }} />}
      </Empty>
    );
  return (
    <RowList name="issues">
      {issues.map((issue) => (
        <ListRow
          key={`${issue.repo}#${issue.number}`}
          id={`${issue.repo}#${issue.number}`}
          icon="issue"
          tone="success"
          title={`${issue.title} #${issue.number}`}
          tag={issue.label ?? undefined}
          detail={issueText(issue, scope, login)}
          onClick={() => act({ do: "open", address: pageOfIssue(issue) })}
        >
          <span className="meta">{whenText(now - issue.updated)}</span>
          <span className="actions">
            <Button icon="comment" data-asks-text onClick={() => onComment(issue)}>
              {t("github.issues.comment")}
            </Button>
            {!issue.assignee && (
              <Button primary={!issue.own} icon="plus" onClick={() => void send({ do: "take", repo: issue.repo, number: issue.number })}>
                {t("github.issues.take")}
              </Button>
            )}
            {issue.own && (
              <Button primary icon="check" onClick={() => onClose(issue)}>
                {t("github.issues.close")}
              </Button>
            )}
          </span>
        </ListRow>
      ))}
    </RowList>
  );
}

/** What a comment is written under. `mention`: the text that named the user, which is then answered. */
export interface Thread {
  repo: string;
  number: number;
  who: string;
  at: number;
  text: string;
  mention: string | null;
}

export function Comment({ thread, onBack }: { thread: Thread; onBack: () => void }) {
  useLanguage();
  const { login } = useGithub();
  const now = useNow().getTime();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [fail, setFail] = useState<Fail | null>(null);
  const { repo, number, who, at, mention } = thread;
  const isReady = text.trim() !== "" && !sending;
  const post = async () => {
    setSending(true);
    const fail = await send({ do: "comment", repo, number, text: text.trim(), mention });
    setSending(false);
    setFail(fail);
    if (!fail) onBack();
  };
  return (
    <>
      <Back title={t("github.comment.title")} note={fail ? t(`github.fail.${fail}`) : `${repoText(repo, login)} #${number}`} isError={fail !== null} onBack={onBack}>
        <Button primary icon="comment" disabled={!isReady} onClick={() => void post()}>
          {t("github.comment.send")}
        </Button>
      </Back>
      <section className="card said">
        <Letter name={who} />
        <div>
          <small>{t("github.comment.said", { who, when: agoText(now - at) })}</small>
          <p>{thread.text}</p>
        </div>
      </section>
      <textarea
        value={text}
        maxLength={LONGEST}
        aria-label={t("github.comment.text")}
        placeholder={t("github.comment.text")}
        autoFocus
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.ctrlKey && isReady) void post();
        }}
      />
    </>
  );
}

export function NewIssue({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { repos, login } = useGithub();
  const chosen = repos.filter((repo) => repo.chosen).map(({ name }) => name);
  const [picked, setPicked] = useState<string | null>(null);
  const repo = picked ?? chosen[0];
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [labels, setLabels] = useState<string[]>([]);
  const [known, setKnown] = useState<{ repo: string; labels: string[] } | null>(null);
  const [mine, setMine] = useState(true);
  /** What the bottom row offers in place of what was picked. */
  const [picking, setPicking] = useState<"repo" | "label" | null>(null);
  const [sending, setSending] = useState(false);
  const [fail, setFail] = useState<Fail | null>(null);

  useEffect(() => {
    let left = false;
    if (repo) void readLabels(repo).then((labels) => !left && setKnown({ repo, labels }));
    return () => void (left = true);
  }, [repo]);

  const picksRepo = picking === "repo";
  const picksLabel = picking === "label";
  const all = known?.repo === repo ? known.labels : [];
  const offered = [...labels, ...all.slice(0, OFFERED).filter((label) => !labels.includes(label))];
  const isReady = title.trim() !== "" && repo !== undefined && !sending;
  const turn = (label: string) => setLabels(labels.includes(label) ? labels.filter((other) => other !== label) : [...labels, label]);
  const create = async () => {
    if (!repo) return;
    setSending(true);
    const fail = await send({ do: "issue", repo, title: title.trim(), text, labels, mine });
    setSending(false);
    setFail(fail);
    if (!fail) onBack();
  };
  return (
    <>
      <Back title={t("github.newIssue.title")} note={fail ? t(`github.fail.${fail}`) : ""} isError onBack={onBack}>
        <Button primary icon="check" disabled={!isReady} onClick={() => void create()}>
          {t("github.newIssue.create")}
        </Button>
      </Back>
      <section className="card new-issue">
        <input
          type="text"
          value={title}
          maxLength={LONGEST_TITLE}
          aria-label={t("github.newIssue.name")}
          placeholder={t("github.newIssue.name")}
          autoFocus
          onChange={(event) => setTitle(event.target.value)}
        />
        <textarea value={text} maxLength={LONGEST} aria-label={t("github.newIssue.text")} placeholder={t("github.newIssue.text")} onChange={(event) => setText(event.target.value)} />
        <footer>
          {picksRepo && (
            <span className="chips">
              {chosen.map((name) => (
                <Button
                  key={name}
                  aria-pressed={name === repo}
                  onClick={() => {
                    // Another repo has other labels.
                    if (name !== repo) setLabels([]);
                    setPicked(name);
                    setPicking(null);
                  }}
                >
                  {repoText(name, login)}
                </Button>
              ))}
            </span>
          )}
          {picksLabel && (
            <span className="chips">
              {all.map((label) => (
                <Button
                  key={label}
                  aria-pressed={labels.includes(label)}
                  onClick={() => {
                    turn(label);
                    setPicking(null);
                  }}
                >
                  {label}
                </Button>
              ))}
              {!all.length && <small>{t("github.newIssue.noLabels")}</small>}
            </span>
          )}
          {!picking && (
            <span className="chips">
              <Button aria-pressed onClick={() => setPicking("repo")}>
                {repo ? repoText(repo, login) : t("github.newIssue.repo")}
              </Button>
              {offered.map((label) => (
                <Button key={label} aria-pressed={labels.includes(label)} onClick={() => turn(label)}>
                  {label}
                </Button>
              ))}
              <Button aria-pressed={false} onClick={() => setPicking("label")}>
                {t("github.newIssue.label")}
              </Button>
            </span>
          )}
          <SwitchRow label={t("github.newIssue.mine")} on={mine} onChange={setMine} />
        </footer>
      </section>
    </>
  );
}
