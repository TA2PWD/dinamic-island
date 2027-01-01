import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { pageOfRun, type Broken, type Fail, type Run, type RunState } from "../../github/state.ts";
import { act, readBroken, send, useGithub } from "../../github/store.ts";
import { repoText, runText, tookText, whenText } from "../../github/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { Mark } from "../../ui/Mark.tsx";
import { isStill } from "../../ui/motion.ts";
import { shownIn } from "../../ui/moves.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { RowList } from "../../ui/RowList.tsx";
import type { Tone } from "../../ui/tone.ts";
import { useComes } from "../../ui/useComes.ts";
import { Words } from "../../ui/Words.tsx";
import { Back } from "./Back.tsx";
import { Counted } from "./Counted.tsx";
import { Empty, ShowAll } from "./Empty.tsx";
import { come } from "./moves.ts";

const LOOKS: Record<RunState, { icon: IconName; tone: Tone }> = {
  running: { icon: "running", tone: "progress" },
  passed: { icon: "passed", tone: "success" },
  broken: { icon: "broken", tone: "error" },
  other: { icon: "running", tone: "neutral" },
};

const rerun = ({ repo, id }: Run, broken: boolean) => void send({ do: "rerun", repo, run: id, broken });

/** At the end of a row: how long it has been running, then how long it took or when it was. */
function Meta({ run, now }: { run: Run; now: number }) {
  useLanguage();
  const { state, started, took } = run;
  const meta = useComes<HTMLSpanElement>(GITHUB.words, useQuiet());
  const isRunning = state === "running";
  const ended = state === "passed" && took !== null ? tookText(took) : state === "other" ? t("github.runs.stopped") : whenText(now - started);
  return (
    <span key={state} ref={meta} className="meta" data-tone={isRunning ? "progress" : undefined}>
      {isRunning ? <Counting at={started} /> : ended}
    </span>
  );
}

/** "1:12 running", in the word order of the language. */
function Counting({ at }: { at: number }) {
  useLanguage();
  const [before, after] = t("github.runs.running", { time: "\n" }).split("\n");
  return (
    <>
      {before}
      <Counted at={at} />
      {after}
    </>
  );
}

/** The runs of the chosen repos, all or those the user started: those that are going, then the newest. */
export function Runs({ onOpen }: { onOpen: (repo: string, run: number) => void }) {
  useLanguage();
  const { runs, login, no_runs, own_runs } = useGithub();
  const now = useNow().getTime();
  if (no_runs && !runs.length) return <Empty icon="lock" tone="warning" title={t("github.runs.refused")} detail={t("github.runs.refusedDetail")} />;
  if (!runs.length)
    return (
      <Empty icon="running" title={t("github.runs.empty")} detail={t(own_runs ? "github.runs.emptyOwn" : "github.runs.emptyDetail")}>
        {own_runs && <ShowAll action={{ do: "own-runs", on: false }} />}
      </Empty>
    );
  return (
    <RowList name="runs" fromAbove>
      {runs.map((run) => {
        const isBroken = run.state === "broken";
        const isOver = run.state !== "running";
        const open = () => (isBroken ? onOpen(run.repo, run.id) : act({ do: "open", address: pageOfRun(run) }));
        return (
          <ListRow
            key={run.id}
            id={String(run.id)}
            icon={<Mark name={LOOKS[run.state].icon} turns={!isOver} />}
            tone={LOOKS[run.state].tone}
            title={run.name}
            detail={<Words kind={run.state}>{runText(run, login)}</Words>}
            onClick={open}
          >
            <Meta run={run} now={now} />
            {isOver && (
              <span className="actions">
                <Button icon="open" onClick={open}>
                  {t(isBroken ? "github.runs.log" : "github.open")}
                </Button>
                {isBroken && (
                  <Button primary icon="restart" onClick={() => rerun(run, false)}>
                    {t("github.runs.rerun")}
                  </Button>
                )}
              </span>
            )}
          </ListRow>
        );
      })}
    </RowList>
  );
}

/** Where a run broke: its steps, and the end of the log. */
export function BrokenRun({ run, onBack }: { run: Run; onBack: () => void }) {
  useLanguage();
  const { login } = useGithub();
  const { repo, id } = run;
  const [read, setRead] = useState<Broken | Fail | null>(null);
  useEffect(() => {
    let left = false;
    void readBroken(repo, id).then((broken) => {
      if (!left) setRead(broken);
    });
    return () => void (left = true);
  }, [repo, id]);

  const log = useRef<HTMLPreElement>(null);
  const steps = useRef<HTMLUListElement>(null);
  const isQuiet = useQuiet();
  const show = useEffectEvent(() => {
    // What broke is at the end of both.
    log.current?.scrollTo({ top: log.current.scrollHeight });
    steps.current?.querySelector('[data-state="broken"]')?.scrollIntoView({ block: "center" });
    if (!steps.current || isStill() || isQuiet()) return;
    come(shownIn(steps.current), GITHUB.steps.waitMs, GITHUB.steps.nextMs, GITHUB.grow.step);
    const top = log.current?.getBoundingClientRect().top ?? 0;
    const lines = [...(log.current?.children ?? [])].filter((line) => line.getBoundingClientRect().bottom > top);
    come(lines, GITHUB.log.waitMs, GITHUB.log.nextMs);
  });
  useLayoutEffect(() => {
    if (read) show();
  }, [read]);

  const broken = typeof read === "object" ? read : null;
  let said = read === null ? t("github.runs.reading") : typeof read === "string" ? t(`github.fail.${read}`) : "";
  if (broken && !broken.lines.length) said = t("github.runs.gone");
  const again = (only: boolean) => {
    rerun(run, only);
    onBack();
  };
  return (
    <>
      <Back title={run.name} note={[repoText(repo, login), run.branch].filter(Boolean).join(", ")} onBack={onBack}>
        <Button onClick={() => again(true)}>{t("github.runs.onlyBroken")}</Button>
        <Button primary icon="restart" onClick={() => again(false)}>
          {t("github.runs.rerun")}
        </Button>
      </Back>
      <div className="broken">
        <ul ref={steps}>
          {broken?.steps.map(({ name, state, took }, i) => (
            <li key={i} className="step" data-state={state} data-tone={LOOKS[state].tone}>
              <Icon name={LOOKS[state].icon} />
              <strong>{name}</strong>
              <small>{state === "other" ? t("github.runs.skipped") : took !== null && tookText(took)}</small>
            </li>
          ))}
        </ul>
        <section className="log">
          {said ? (
            <p>{said}</p>
          ) : (
            <pre ref={log}>
              {broken?.lines.map(({ text, error }, i) => (
                <span key={i} data-tone={error ? "error" : undefined}>
                  {text}
                  {"\n"}
                </span>
              ))}
            </pre>
          )}
          <button type="button" className="link" onClick={() => act({ do: "open", address: pageOfRun(run) })}>
            {t("github.runs.whole")}
          </button>
        </section>
      </div>
    </>
  );
}
