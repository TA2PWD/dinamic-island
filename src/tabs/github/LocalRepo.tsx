import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { whenText } from "../../github/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { isBehind, isGoing, runOf, type Ask, type Change, type Failed, type Local, type Running, type Script } from "../../repos/state.ts";
import { act, askRepo, useDetail, useFetch, useRepos } from "../../repos/store.ts";
import { endText, lineText, scriptText, standsText, whyText } from "../../repos/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { DoingButton, Face, type Doing } from "../../ui/Doing.tsx";
import { isStill } from "../../ui/motion.ts";
import { NotePlace } from "../../ui/NotePlace.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { useComes } from "../../ui/useComes.ts";
import { useWidth } from "../../ui/useWidth.ts";
import { Words } from "../../ui/Words.tsx";
import { Back } from "./Back.tsx";
import { Counted } from "./Counted.tsx";
import { come } from "./moves.ts";
import { Note } from "./Note.tsx";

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
  return ms < MINUTE ? <Counted at={at} /> : <>{whenText(ms)}</>;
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
  const time = useComes<HTMLElement>(GITHUB.words, useQuiet());
  return (
    <li className="command" onPointerEnter={() => onPoint(true)} onPointerLeave={() => onPoint(false)} onFocus={() => onPoint(true)} onBlur={() => onPoint(false)}>
      <code>{name}</code>
      {run && (
        <small key={goes ? "goes" : "ended"} ref={time} data-tone={isBroken ? "error" : goes ? "success" : undefined}>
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
        icon={<Face name={goes ? "end" : "run"} />}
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
  const [starting, setStarting] = useState(false);
  /** What was asked of GitHub, until the button has said that it is done. */
  const [asked, setAsked] = useState<{ what: "pull" | "push"; doing: Doing } | null>(null);
  const [pointed, setPointed] = useState<Script | null>(null);
  const isQuiet = useQuiet();
  const left = useComes<HTMLDivElement>(GITHUB.words, isQuiet);
  const button = useWidth<HTMLButtonElement>(GITHUB.width, isQuiet);
  const what = asked?.what ?? (isBehind(local) ? "pull" : "push");
  const canAsk = what === "pull" || (branch !== null && (local.ahead > 0 || !local.sent));

  const isDone = asked?.doing === "done";
  useEffect(() => {
    if (!isDone) return;
    const timer = setTimeout(() => setAsked(null), GITHUB.doneMs);
    return () => clearTimeout(timer);
  }, [isDone]);

  // From one command to the next the changes do not show for a moment.
  const away = useRef(0);
  useEffect(() => () => clearTimeout(away.current), []);
  const point = (script: Script | null) => {
    clearTimeout(away.current);
    if (script) setPointed(script);
    else away.current = window.setTimeout(() => setPointed(null), GITHUB.pointMs);
  };

  // What is in the repo is read once its screen shows, and comes after the cards at the earliest.
  const cards = useRef<HTMLDivElement>(null);
  const since = useRef(0);
  useLayoutEffect(() => void (since.current = performance.now()), []);
  const isRead = detail !== null;
  useLayoutEffect(() => {
    if (!isRead || !cards.current || isStill() || isQuiet()) return;
    const { waitMs, nextMs, step } = GITHUB.grow;
    for (const list of cards.current.querySelectorAll("ul")) come(list.children, Math.max(0, waitMs - (performance.now() - since.current)), nextMs, step);
  }, [isRead]);

  const ask = async (what: Trouble["what"], asked: Ask) => {
    onTrouble(null);
    if (what === "other") setStarting(true);
    else setAsked({ what, doing: "working" });
    const failed = await askRepo(path, asked);
    setStarting(false);
    if (what !== "other") setAsked(failed ? null : { what, doing: "done" });
    if (failed) onTrouble({ path, what, failed });
    void read();
  };
  const terminal = () => act({ do: "open", path, with: "terminal" });
  const changes = detail?.changes ?? [];
  const canJoin = trouble?.failed.why === "diverged";
  const [where, stands] = standsText(local);
  return (
    <>
      <Back
        title={name}
        note={
          <>
            {where}
            <Words kind={stands}>{stands}</Words>
          </>
        }
        onBack={onBack}
      >
        <IconButton icon="terminal" label={t("github.local.terminal")} onClick={terminal} />
        <IconButton icon="code" label={t("github.local.code")} onClick={() => act({ do: "open", path, with: "code" })} />
        <DoingButton ref={button} icon={what} way={what === "pull" ? "down" : "up"} doing={asked?.doing ?? "idle"} disabled={starting || asked !== null || !canAsk} onClick={() => void ask(what, { do: what })}>
          <Words kind={what}>{t(`github.local.${what}`)}</Words>
        </DoingButton>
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
      <div className="local" ref={cards}>
        <section className="card left">
          {pointed ? (
            <div key={scriptText(pointed)} className="whole" ref={left}>
              <strong>{lineText(pointed)}</strong>
              <code>{pointed.text}</code>
              <small>{t("github.local.plainly")}</small>
            </div>
          ) : (
            <div key="" className="changes" ref={left}>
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
            </div>
          )}
        </section>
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
                onPoint={(on) => point(on ? script : null)}
              />
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
