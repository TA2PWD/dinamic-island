import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { Left } from "../../timers/Live.tsx";
import { isBreak, stopwatchAt, type Stopwatch, type Timer } from "../../timers/state.ts";
import { digits, nameOf } from "../../timers/text.ts";
import { Icon } from "../../ui/Icon.tsx";

/** What the tab shows: a timer, or one of the screens with the mode picker. */
export type Mode = "timer" | "focus" | "stopwatch";
const MODES: Mode[] = ["timer", "focus", "stopwatch"];

export function ModePicker({ mode, onMode }: { mode: Mode; onMode: (mode: Mode) => void }) {
  useLanguage();
  return (
    <div className="modes" role="group" aria-label={t("timer.modes.label")}>
      {MODES.map((name) => (
        <button key={name} type="button" aria-pressed={name === mode} onClick={() => onMode(name)}>
          {t(`timer.modes.${name}`)}
        </button>
      ))}
    </div>
  );
}

/** At the top right: what runs, and one line about it. */
export function Info({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="info">
      <strong>{title}</strong>
      <span>{detail}</span>
      {children}
    </div>
  );
}

interface OthersProps {
  timers: Timer[];
  /** Shown if it counts. */
  stopwatch?: Stopwatch;
  onTimer: (id: number) => void;
  onStopwatch: () => void;
  /** Without it there is no room for one more. */
  onNew?: () => void;
}

/** The timers that are not in the large number, as small chips. */
export function Others({ timers, stopwatch, onTimer, onStopwatch, onNew }: OthersProps) {
  useLanguage();
  const counts = stopwatch && (stopwatch.since !== null || stopwatch.before > 0);
  if (!timers.length && !counts && !onNew) return null;
  return (
    <div className="others" role="group" aria-label={t("timer.others")}>
      {timers.map((timer) => (
        <button
          key={timer.id}
          type="button"
          className="small-chip"
          data-tone={timer.run.state === "paused" ? "neutral" : isBreak(timer) ? "success" : "progress"}
          onClick={() => onTimer(timer.id)}
        >
          <span>{nameOf(timer)}</span>
          <strong>
            <Left timer={timer} seconds />
          </strong>
        </button>
      ))}
      {counts && (
        <button type="button" className="small-chip" data-tone={stopwatch.since === null ? "neutral" : "progress"} onClick={onStopwatch}>
          <span>{t("timer.modes.stopwatch")}</span>
          {stopwatch.since === null && <strong>{digits(Math.floor(stopwatchAt(stopwatch, 0) / 1000))}</strong>}
        </button>
      )}
      {onNew && (
        <button type="button" className="small-chip" data-new onClick={onNew}>
          <Icon name="plus" />
          <span>{t("timer.new")}</span>
        </button>
      )}
    </div>
  );
}
