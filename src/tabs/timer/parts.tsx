import { useLayoutEffect, useRef, type ReactNode } from "react";
import { TIMER } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Left } from "../../timers/Live.tsx";
import { isBreak, stopwatchAt, type Stopwatch, type Timer } from "../../timers/state.ts";
import { act } from "../../timers/store.ts";
import { digits, nameOf } from "../../timers/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { MODES, type Mode } from "./view.ts";

/** One background glides to the chosen mode. */
export function ModePicker({ mode, onMode }: { mode: Mode; onMode: (mode: Mode) => void }) {
  useLanguage();
  const ground = useRef<HTMLSpanElement>(null);
  const last = useRef<Mode | null>(null);
  useLayoutEffect(() => {
    const element = ground.current;
    const chosen = element?.parentElement?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!element || !chosen) return;
    // It may still be on its way.
    const { translate, width } = getComputedStyle(element);
    Object.assign(element.style, { translate: `${chosen.offsetLeft}px`, width: `${chosen.offsetWidth}px` });
    if (last.current !== null && last.current !== mode && !isStill()) {
      const way = { duration: TIMER.ground.ms, easing: curve("--motion-timer-curve") };
      element.animate({ translate: [translate, `${chosen.offsetLeft}px`], width: [width, `${chosen.offsetWidth}px`] }, way);
    }
    last.current = mode;
  });
  return (
    <div className="modes" role="group" aria-label={t("timer.modes.label")}>
      <span className="ground" ref={ground} aria-hidden />
      {MODES.map((name) => (
        <button key={name} type="button" aria-pressed={name === mode} onClick={() => onMode(name)}>
          <span>{t(`timer.modes.${name}`)}</span>
        </button>
      ))}
    </div>
  );
}

interface InfoProps {
  title: string;
  detail: string;
  /** Another one slides to its detail. */
  part?: number;
  children?: ReactNode;
}

/** At the top right: what runs, and one line about it. */
export function Info({ title, detail, part = 0, children }: InfoProps) {
  return (
    <div className="info">
      <strong>{title}</strong>
      <Swap id={part} place={part} className="detail">
        <span>
          <span>{detail}</span>
        </span>
      </Swap>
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
  isQuiet: () => boolean;
}

/** The timers that are not in the large number, as small chips. */
export function Others({ timers, stopwatch, onTimer, onStopwatch, onNew, isQuiet }: OthersProps) {
  useLanguage();
  const [cards, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>("others", { fromNone: true, isQuiet });
  const counts = stopwatch && (stopwatch.since !== null || stopwatch.before > 0);
  return (
    <div className="others-place">
      <div className="others" role="group" aria-label={t("timer.others")} ref={cards}>
        {timers.map((timer) => (
          <button
            key={timer.id}
            type="button"
            className="small-chip"
            data-key={timer.id}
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
          <button type="button" className="small-chip" data-key="stopwatch" data-tone={stopwatch.since === null ? "neutral" : "progress"} onClick={onStopwatch}>
            <span>{t("timer.modes.stopwatch")}</span>
            {stopwatch.since === null && <strong>{digits(Math.floor(stopwatchAt(stopwatch, 0) / 1000))}</strong>}
          </button>
        )}
        {onNew && (
          <button type="button" className="small-chip" data-key="new" data-new onClick={onNew}>
            <Icon name="plus" />
            <span>{t("timer.new")}</span>
          </button>
        )}
      </div>
      <div className="gone" ref={gone} inert aria-hidden />
    </div>
  );
}

/** `away`: it keeps its place, but is neither seen nor pressed. */
export function SoundButton({ on, away }: { on: boolean; away?: boolean }) {
  useLanguage();
  return (
    <IconButton
      icon="sound-switch"
      label={t(on ? "timer.soundOff" : "timer.soundOn")}
      data-off={!on || undefined}
      data-away={away || undefined}
      inert={away}
      onClick={() => act({ do: "set-sound", on: !on })}
    />
  );
}

interface MainButtonProps {
  icon: IconName;
  label: string;
  /** Something runs, which it pauses. */
  runs: boolean;
  onClick: () => void;
}

/** The main button of what can be paused: its icon and words slide when it says something else, and it takes their width. */
export function MainButton({ icon, label, runs, onClick }: MainButtonProps) {
  const face = useRef<HTMLSpanElement>(null);
  const last = useRef<{ label: string; width: number } | null>(null);
  useLayoutEffect(() => {
    const button = face.current?.closest("button");
    if (!button) return;
    const before = last.current;
    if (before?.label === label) return;
    const widthNow = () => parseFloat(getComputedStyle(button).width);
    const gliding = button.getAnimations();
    // It may still be on its way to the width before.
    const from = gliding.length ? widthNow() : before?.width;
    for (const animation of gliding) animation.cancel();
    const width = widthNow();
    last.current = { label, width };
    if (from === undefined || isStill()) return;
    button.animate({ width: [`${from}px`, `${width}px`] }, { duration: TIMER.face.ms, easing: "ease-out" });
  }, [label]);
  return (
    <Button primary className="button main" onClick={onClick}>
      <Swap id={label} place={runs ? 0 : 1} step={TIMER.face.step} timing={TIMER.face}>
        <span className="face" ref={face}>
          <Icon name={icon} />
          {label}
        </span>
      </Swap>
    </Button>
  );
}
