import { age } from "../../events/describe.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockAt } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { isBreak, isLastRound, roundBars, type Timer } from "../../timers/state.ts";
import { act } from "../../timers/store.ts";
import { nameOf, span } from "../../timers/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Info, MainButton, SoundButton } from "./parts.tsx";
import { kindOf, readyOf } from "./view.ts";

const MINUTE = 60_000;

/** What the timer in the large number is, and when it ends. */
export function RunningInfo({ timer, now }: { timer: Timer; now: number }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const { run, focus } = timer;
  const ready = readyOf(timer);

  let title = nameOf(timer);
  let detail: string;
  if (ready) detail = t("timer.roundReady", { round: ready.round + 1 });
  else if (run.state === "over") {
    const ago = now - run.at;
    if (focus?.phase === "work") detail = t(isLastRound(focus) ? "timer.longBreakQuestion" : "timer.breakQuestion");
    else detail = ago < MINUTE ? t("timer.justNow") : t("timer.ago", { age: age(ago) });
  } else if (run.state === "paused") detail = t("timer.paused");
  else if (focus && isBreak(timer)) detail = focus.phase === "longBreak" ? t("timer.lastBreak") : t("timer.thenRound", { round: focus.round + 1 });
  else detail = t("timer.ends", { time: clockAt(new Date(run.ends), language, hour12) });
  if (run.state === "over") title = t("timer.over", { name: title });

  return (
    <Info title={title} detail={detail} part={run.state === "paused" ? 1 : 0}>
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
  );
}

/** Which minutes can be added, as `AddChips` shows them. */
export function addsOf(timer: Timer): "minutes" | "break" | "ask" | "ready" {
  const kind = kindOf(timer);
  if (kind === "ask" || kind === "ready") return kind;
  return isBreak(timer) ? "break" : "minutes";
}

export function AddChips({ timer }: { timer: Timer }) {
  useLanguage();
  const adds = addsOf(timer);
  const label = adds === "ask" ? "timer.addFocus" : adds === "ready" ? "timer.addBreak" : "timer.add";
  const choices = { minutes: [1, 5, 10], break: [1, 5], ask: [5], ready: [5] }[adds];
  return (
    <div className="chips">
      {choices.map((minutes) => (
        <button key={minutes} type="button" className="chip" onClick={() => act({ do: "add", id: timer.id, minutes })}>
          {t(label, { minutes })}
        </button>
      ))}
    </div>
  );
}

/** The buttons of a timer, of the kind `kindOf` tells. */
export function Controls({ timer, sound }: { timer: Timer; sound: boolean }) {
  useLanguage();
  const { id, run, focus } = timer;
  const kind = kindOf(timer);
  if (kind === "ask" && focus) {
    const last = isLastRound(focus);
    const length = span((last ? focus.setup.longBreak : focus.setup.shortBreak) * MINUTE);
    return (
      <div className="controls">
        <Button onClick={() => act({ do: last ? "stop" : "next-round", id })}>{t(last ? "timer.stop" : "timer.skipBreak")}</Button>
        <Button primary icon="play" onClick={() => act({ do: "take-break", id })}>
          {t("timer.takeBreak", { length })}
        </Button>
      </div>
    );
  }
  if (kind === "ready" && focus)
    return (
      <div className="controls">
        <Button onClick={() => act({ do: "stop", id })}>{t("timer.stop")}</Button>
        <Button primary icon="play" onClick={() => act({ do: "next-round", id })}>
          {t("timer.startRound", { round: focus.round + 1 })}
        </Button>
      </div>
    );
  if (kind === "over")
    return (
      <div className="controls">
        <SoundButton on={sound} />
        <Button icon="restart" onClick={() => act({ do: "restart", id })}>
          {t("timer.again")}
        </Button>
        <Button primary onClick={() => act({ do: "stop", id })}>
          {t("timer.ok")}
        </Button>
      </div>
    );
  const paused = run.state === "paused";
  return (
    <div className="controls">
      <SoundButton on={sound} away={paused} />
      {kind === "break" ? (
        <Button onClick={() => act({ do: "end-break", id })}>{t("timer.endBreak")}</Button>
      ) : (
        <>
          <IconButton icon="restart" label={t("timer.restart")} onClick={() => act({ do: "restart", id })} />
          <IconButton icon="stop" label={t("timer.stop")} onClick={() => act({ do: "stop", id })} />
        </>
      )}
      <MainButton icon={paused ? "play" : "pause"} label={t(paused ? "timer.resume" : "timer.pause")} runs={!paused} onClick={() => act({ do: paused ? "resume" : "pause", id })} />
    </div>
  );
}
