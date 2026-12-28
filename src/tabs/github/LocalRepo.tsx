import { useState } from "react";
import { Since } from "../../github/Since.tsx";
import { whenText } from "../../github/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { isBehind, isGoing, runOf, type Ask, type Change, type Failed, type Local, type Running, type Script } from "../../repos/state.ts";
import { act, askRepo, useDetail, useFetch, useRepos } from "../../repos/store.ts";
import { endText, lineText, scriptText, standsText, whyText } from "../../repos/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Back } from "./Back.tsx";
import { Note, NotePlace } from "./Note.tsx";

const MINUTE = 60_000;

/** What was tried last in a repo and did not work. */
export interface Trouble {
  path: string;
  what: "pull" | "push" | "other";
  failed: Failed;
}

/** What the yellow strip says about it. */
export function troubleText({ what, failed }: Trouble, behind: number): string {
  const why = failed.why === "diverged" && behind ? t("github.local.theirs", { count: behind }) : whyText(failed);
  return t(what === "pull" ? "github.local.notPulled" : what === "push" ? "github.local.notPushed" : "github.local.notDone", { why });
}

/** How long a command has been running: by the second at first, then by the minute. */
export function Ran({ at }: { at: number }) {
  useLanguage();
  const ms = useNow().getTime() - at;
  return ms < MINUTE ? <Since at={at} /> : <>{whenText(ms)}</>;
}

function File({ change }: { change: Change }) {
  useLanguage();
  const { path, added, removed } = change;
  return (
    <li>
      <code title={path}>
        <bdi>{path}</bdi>
      </code>
      {added !== null && <code data-tone="success">+{added}</code>}
      {change.new ? (
        <code className="last">{t("github.local.new")}</code>
      ) : (
        <code className="last" data-tone={removed === null ? undefined : "error"}>
          {removed === null ? t("github.local.binary") : `−${removed}`}
        </code>
      )}
    </li>
  );
}

interface CommandProps {
  script: Script;
  run: Running | undefined;
  onStart: () => void;
  onOutput: (id: number) => void;
  onPoint: (on: boolean) => void;
}

function Command({ script, run, onStart, onOutput, onPoint }: CommandProps) {
  useLanguage();
  const name = scriptText(script);
  const goes = run !== undefined && isGoing(run);
  const isBroken = run?.ended != null && run.ended.code !== 0;
  return (
    <li className="command" onPointerEnter={() => onPoint(true)} onPointerLeave={() => onPoint(false)} onFocus={() => onPoint(true)} onBlur={() => onPoint(false)}>
      <code>{name}</code>
      {run && (
        <small data-tone={isBroken ? "error" : goes ? "success" : undefined}>
          {run.ended ? (
            endText(run.ended)
          ) : (
            <>
              {run.port !== null && `${run.port}, `}
              <Ran at={run.started} />
            </>
          )}
        </small>
      )}
      <button type="button" className="press" aria-label={run ? `${name}, ${t("github.local.output")}` : t("github.local.start", { name })} onClick={() => (run ? onOutput(run.id) : onStart())} />
      <IconButton
        icon={goes ? "end" : "run"}
        label={goes ? t("github.local.stop") : t("github.local.start", { name })}
        onClick={() => (goes ? act({ do: "stop", id: run.id }) : onStart())}
      />
    </li>
  );
}

interface Props {
  local: Local;
  trouble: Trouble | null;
  onTrouble: (trouble: Trouble | null) => void;
  onBack: () => void;
  onCommit: () => void;
  onBranches: () => void;
  onOutput: (command: number) => void;
}

/** One repo on the computer: what has changed in it, and its commands. */
export function LocalRepo({ local, trouble, onTrouble, onBack, onCommit, onBranches, onOutput }: Props) {
  useLanguage();
  const { commands } = useRepos();
  const { path, name, branch, behind } = local;
  const { detail, failed, read } = useDetail(path);
  useFetch([path]);
  const [working, setWorking] = useState(false);
  const [pointed, setPointed] = useState<Script | null>(null);
  const gets = isBehind(local);
  const canSend = branch !== null && (local.ahead > 0 || !local.sent);

  const ask = async (what: Trouble["what"], asked: Ask) => {
    onTrouble(null);
    setWorking(true);
    const failed = await askRepo(path, asked);
    setWorking(false);
    if (failed) onTrouble({ path, what, failed });
    void read();
  };
  const terminal = () => act({ do: "open", path, with: "terminal" });
  const changes = detail?.changes ?? [];
  const canJoin = trouble?.failed.why === "diverged";
  return (
    <>
      <Back title={name} note={standsText(local)} onBack={onBack}>
        <IconButton icon="terminal" label={t("github.local.terminal")} onClick={terminal} />
        <IconButton icon="code" label={t("github.local.code")} onClick={() => act({ do: "open", path, with: "code" })} />
        {gets ? (
          <Button primary icon="pull" disabled={working} onClick={() => void ask("pull", { do: "pull" })}>
            {t("github.local.pull")}
          </Button>
        ) : (
          <Button primary icon="push" disabled={working || !canSend} onClick={() => void ask("push", { do: "push" })}>
            {t("github.local.push")}
          </Button>
        )}
      </Back>
      <NotePlace>
        {trouble && (
          <Note text={troubleText(trouble, behind)}>
            {canJoin && (
              <Button icon="terminal" onClick={terminal}>
                {t("github.local.join")}
              </Button>
            )}
          </Note>
        )}
      </NotePlace>
      <div className="local">
        {pointed ? (
          <section className="card whole">
            <strong>{lineText(pointed)}</strong>
            <code>{pointed.text}</code>
            <small>{t("github.local.plainly")}</small>
          </section>
        ) : (
          <section className="card changes">
            <strong>{failed ? whyText(failed) : detail && (changes.length ? t("github.local.changes", { count: changes.length }) : t("github.local.noChanges"))}</strong>
            <ul>
              {changes.map((change) => (
                <File key={change.path} change={change} />
              ))}
            </ul>
            <footer>
              <Button icon="branch" onClick={onBranches}>
                <span className="cut">{branch ?? t("github.local.detached")}</span>
              </Button>
              <Button icon="check" data-asks-text disabled={!changes.length} onClick={onCommit}>
                {t("github.local.commit")}
              </Button>
            </footer>
          </section>
        )}
        <section className="card commands">
          <strong>{t("github.local.commands")}</strong>
          {detail && !detail.scripts.length && <small>{t("github.local.noCommands")}</small>}
          <ul>
            {detail?.scripts.map((script) => (
              <Command
                key={scriptText(script)}
                script={script}
                run={runOf(commands, path, script)}
                onStart={() => void ask("other", { do: "start", folder: script.folder, name: script.name })}
                onOutput={onOutput}
                onPoint={(on) => setPointed(on ? script : null)}
              />
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
