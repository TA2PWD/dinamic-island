import type { ReactNode } from "react";
import { age } from "../../events/describe.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockAt } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { isBreak, isLastRound, leftOf, roundBars, type Timer } from "../../timers/state.ts";
import { act } from "../../timers/store.ts";
import { countdown, nameOf, span } from "../../timers/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import type { Tone } from "../../ui/tone.ts";
import { Info } from "./parts.tsx";
import { Ruler } from "./Ruler.tsx";
import { scaleForRunning, scaleForSetting } from "./ruler.ts";
import { SoundButton } from "./Setting.tsx";
import { useSecond } from "./useSecond.ts";

const MINUTE = 60_000;

interface Props {
  timer: Timer;
  sound: boolean;
  /** The other timers. */
  children: ReactNode;
}

/** A timer in the large number: running, paused or over. */
export function Running({ timer, sound, children }: Props) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const { run, focus, length } = timer;
  const now = useSecond(run.state !== "paused", run.state === "running" ? run.ends : run.state === "over" ? run.at : 0);
  const left = leftOf(timer, now);
  const rest = isBreak(timer);
  const over = run.state === "over";
  /** The break is over and the next round waits: its time is shown, ready to start. */
  const ready = over && focus?.phase === "shortBreak" ? focus : null;

  let tone: Tone = rest ? "success" : "progress";
  if (run.state === "paused") tone = "neutral";

  let title = nameOf(timer);
  let detail: string;
  if (ready) detail = t("timer.roundReady", { round: ready.round + 1 });
  else if (run.state === "over") {
    const ago = now - run.at;
    if (focus?.phase === "work") detail = t(isLastRound(focus) ? "timer.longBreakQuestion" : "timer.breakQuestion");
    else detail = ago < MINUTE ? t("timer.justNow") : t("timer.ago", { age: age(ago) });
  } else if (run.state === "paused") detail = t("timer.paused");
  else if (focus && rest) detail = focus.phase === "longBreak" ? t("timer.lastBreak") : t("timer.thenRound", { round: focus.round + 1 });
  else detail = t("timer.ends", { time: clockAt(new Date(run.ends), language, hour12) });
  if (over) title = t("timer.over", { name: title });

  const minutes = left / MINUTE;
  const whole = length / MINUTE;
  return (
    <>
      <div className="top">
        <output className="number" data-tone={ready ? undefined : tone} data-paused={run.state === "paused" || undefined} data-over={(over && !ready) || undefined}>
          {ready ? countdown(ready.setup.focus * MINUTE) : countdown(left)}
        </output>
        {children}
        <Info title={title} detail={detail}>
          {focus && (
            <span className="rounds" role="img" aria-label={t("timer.progress", { round: focus.round, rounds: focus.setup.rounds })}>
              {roundBars(timer, now).map((done, i) => (
                <i key={i}>
                  <b style={{ width: `${done * 100}%` }} />
                </i>
              ))}
            </span>
          )}
        </Info>
      </div>

      {ready ? (
        <Ruler scale={scaleForSetting(ready.setup.focus)} tone="progress" value={ready.setup.focus} />
      ) : (
        <Ruler scale={scaleForRunning(minutes, whole)} tone={tone} value={minutes} length={whole} last={whole <= 5 ? whole : undefined} />
      )}

      <div className="bottom">
        <div className="chips">
          <AddChips timer={timer} />
        </div>
        <div className="controls">
          <Controls timer={timer} sound={sound} />
        </div>
      </div>
    </>
  );
}

function AddChips({ timer: { id, run, focus } }: { timer: Timer }) {
  useLanguage();
  const over = run.state === "over";
  let choices: [number, "timer.add" | "timer.addFocus" | "timer.addBreak"][] = [1, 5, 10].map((minutes) => [minutes, "timer.add"]);
  if (over && focus?.phase === "work") choices = [[5, "timer.addFocus"]];
  else if (over && focus?.phase === "shortBreak") choices = [[5, "timer.addBreak"]];
  else if (focus && focus.phase !== "work") choices = choices.slice(0, 2);
  return choices.map(([minutes, label]) => (
    <button key={minutes} type="button" className="chip" onClick={() => act({ do: "add", id, minutes })}>
      {t(label, { minutes })}
    </button>
  ));
}

function Controls({ timer: { id, run, focus }, sound }: { timer: Timer; sound: boolean }) {
  useLanguage();
  if (run.state === "over") {
    if (focus?.phase === "work") {
      const last = isLastRound(focus);
      const length = span((last ? focus.setup.longBreak : focus.setup.shortBreak) * MINUTE);
      return (
        <>
          <Button onClick={() => act({ do: last ? "stop" : "next-round", id })}>{t(last ? "timer.stop" : "timer.skipBreak")}</Button>
          <Button primary icon="play" onClick={() => act({ do: "take-break", id })}>
            {t("timer.takeBreak", { length })}
          </Button>
        </>
      );
    }
    if (focus?.phase === "shortBreak")
      return (
        <>
          <Button onClick={() => act({ do: "stop", id })}>{t("timer.stop")}</Button>
          <Button primary icon="play" onClick={() => act({ do: "next-round", id })}>
            {t("timer.startRound", { round: focus.round + 1 })}
          </Button>
        </>
      );
    return (
      <>
        <SoundButton on={sound} />
        <Button icon="restart" onClick={() => act({ do: "restart", id })}>
          {t("timer.again")}
        </Button>
        <Button primary onClick={() => act({ do: "stop", id })}>
          {t("timer.ok")}
        </Button>
      </>
    );
  }
  const paused = run.state === "paused";
  return (
    <>
      {!paused && <SoundButton on={sound} />}
      {focus && focus.phase !== "work" ? (
        <Button onClick={() => act({ do: "end-break", id })}>{t("timer.endBreak")}</Button>
      ) : (
        <>
          <IconButton icon="restart" label={t("timer.restart")} onClick={() => act({ do: "restart", id })} />
          <IconButton icon="stop" label={t("timer.stop")} onClick={() => act({ do: "stop", id })} />
        </>
      )}
      <Button primary icon={paused ? "play" : "pause"} onClick={() => act({ do: paused ? "resume" : "pause", id })}>
        {t(paused ? "timer.resume" : "timer.pause")}
      </Button>
    </>
  );
}
