import { useEffect, useRef, useState, type ReactNode } from "react";
import { TIMER } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { MOST_TIMERS, isBreak, leftOf, stopwatchAt, type FocusSetup, type Timers } from "../../timers/state.ts";
import { act } from "../../timers/store.ts";
import { countdown, digits, span } from "../../timers/text.ts";
import { isTooLong, readTime } from "../../timers/typed.ts";
import { Digits } from "../../ui/Digits.tsx";
import { Swap } from "../../ui/Swap.tsx";
import type { Tone } from "../../ui/tone.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { ModePicker, Others } from "./parts.tsx";
import { Ruler, type RulerProps } from "./Ruler.tsx";
import { ROUNDS, scaleForRunning, scaleForSetting } from "./ruler.ts";
import { AddChips, Controls, RunningInfo, addsOf } from "./Running.tsx";
import { Presets, SettingControls, SetupChips, TypedInfo, readTyped, useSetup } from "./Setting.tsx";
import { LapButton, Laps, StopwatchControls, countUp } from "./StopwatchView.tsx";
import { useFlight } from "./useFlight.ts";
import { useSecond } from "./useSecond.ts";
import { MODES, frontOf, kindOf, placeOf, readyOf, seenAfter, type Mode, type Pick, type Seen } from "./view.ts";

const MINUTE = 60_000;

/** What the user left the tab at. */
export interface View {
  pick: Pick;
  mode: Mode;
  /** On the ruler of a plain timer. */
  minutes: number;
  /** Which part of the focus setup is on the ruler. */
  part: keyof FocusSetup;
}

interface Props {
  all: Timers;
  view: View;
  onView: (change: Partial<View>) => void;
  onSettings: () => void;
}

interface Shown {
  number: string;
  tone?: Tone;
  /** The number of one that is paused, and of one whose time is up. */
  look?: "paused" | "over";
  ruler: Only<RulerProps, "of" | "scale" | "tone" | "value" | "ends" | "length" | "last">;
}

type Only<T, Keys extends keyof T> = { [Key in Keys]: T[Key] };

/**
 * A timer, the setting of one, or the stopwatch. The large number and the ruler are the same in all of them and stay where they are;
 * the rest gives way in its place.
 */
export function Screen({ all, view: { pick, mode, minutes, part }, onView, onSettings }: Props) {
  useLanguage();
  const { timers, stopwatch, sound } = all;
  const isQuiet = useJustShown();
  const front = frontOf(timers, pick);
  const watching = !front && mode === "stopwatch";
  const running = front ? front.run.state !== "paused" : watching && stopwatch.since !== null;
  let phase = (stopwatch.since ?? 0) - stopwatch.before;
  if (front) phase = front.run.state === "running" ? front.run.ends : front.run.state === "over" ? front.run.at : 0;
  const now = useSecond(running, phase);

  const [before, setSeen] = useState<Seen>({ front: null, chips: [], turn: 0 });
  const seen = seenAfter(before, timers, front?.id ?? null);
  if (seen !== before) setSeen(seen);
  const stage = useFlight(seen.turn, seen.front, isQuiet);

  // The one that was started has come: from here on it is like any other.
  const started = typeof pick.show === "object" && front !== null;
  useEffect(() => {
    if (started) onView({ pick: { ...pick, show: "newest" } });
  }, [started]);

  const [setup, setSetup, keepSetup] = useSetup(all.focus);
  const [typed, setTyped] = useState<string | null>(null);
  const focus = mode === "focus";
  const rounds = focus && part === "rounds";
  const value = focus ? setup[part] : minutes;
  const change = (next: number) => (focus ? setSetup({ ...setup, [part]: next }) : onView({ minutes: next }));
  const full = timers.length >= MOST_TIMERS && !timers.some((timer) => timer.run.state === "over" && !timer.focus);

  const show = (what: Pick["show"]) => ({ pick: { show: what, at: Date.now() } });
  const start = (length = value * MINUTE, name: string | null = null) => {
    if (full) return;
    if (focus) {
      keepSetup();
      act({ do: "start-focus" });
    } else act({ do: "start", name, length });
    onView(show({ after: Math.max(0, ...timers.map(({ id }) => id)) }));
  };

  let shown: Shown;
  if (front) {
    const ready = readyOf(front);
    const left = leftOf(front, now);
    const whole = front.length / MINUTE;
    const rest = isBreak(front);
    let tone: Tone = rest ? "success" : "progress";
    if (front.run.state === "paused") tone = "neutral";
    if (ready) {
      const next = ready.setup.focus;
      shown = { number: countdown(next * MINUTE), ruler: { of: `${seen.turn}`, scale: scaleForSetting(next), tone: "progress", value: next } };
    } else
      shown = {
        number: countdown(left),
        tone,
        look: front.run.state === "running" ? undefined : front.run.state,
        ruler: {
          // A break has a ruler of its own.
          of: `${seen.turn}${rest ? " break" : ""}`,
          scale: scaleForRunning(left / MINUTE, whole),
          tone,
          value: left / MINUTE,
          ends: front.run.state === "running" ? front.run.ends : undefined,
          length: whole,
          last: whole <= 5 ? whole : undefined,
        },
      };
  } else {
    const rest = focus && (part === "shortBreak" || part === "longBreak");
    shown = {
      number: watching ? countUp(stopwatchAt(stopwatch, now)) : rounds ? t("timer.rounds", { count: value }) : digits(value * 60),
      tone: rest ? "success" : undefined,
      ruler: { of: `${seen.turn}`, scale: rounds ? ROUNDS : scaleForSetting(value), tone: rest ? "success" : "progress", value },
    };
  }

  const others = (beside: boolean) => (
    <Others
      timers={beside && !front ? [] : seen.chips.flatMap((id) => timers.find((timer) => timer.id === id) ?? [])}
      stopwatch={(beside ? front : !watching) ? stopwatch : undefined}
      onTimer={(id) => onView(show(id))}
      onStopwatch={() => onView({ mode: "stopwatch", ...show("setting") })}
      onNew={beside && front && timers.length < MOST_TIMERS ? () => onView({ mode: "timer", ...show("setting") }) : undefined}
      isQuiet={isQuiet}
    />
  );

  /** What stands at the top right, under the ruler on the left and on the right: which one, and where it stands beside the others. */
  const place = front ? placeOf(front) : MODES.indexOf(mode);
  let [side, left, right]: { id: string; place: number; part: ReactNode }[] = [];
  if (front) {
    side = { id: `timer ${place}`, place, part: <RunningInfo timer={front} now={now} /> };
    left = { id: addsOf(front), place, part: <AddChips timer={front} /> };
    right = { id: kindOf(front), place, part: <Controls timer={front} sound={sound} /> };
  } else {
    side =
      typed === null
        ? {
            id: "modes",
            place: 0,
            part: (
              <div className="head">
                <ModePicker
                  mode={mode}
                  onMode={(next) => {
                    // There is one focus session at a time: the picker leads to it.
                    const session = next === "focus" && timers.find((timer) => timer.focus);
                    onView({ mode: next, ...show(session ? session.id : "setting") });
                  }}
                />
                {others(false)}
              </div>
            ),
          }
        : { id: "typed", place: 1, part: <TypedInfo typed={typed} length={value * MINUTE} /> };
    if (watching) {
      left = { id: "lap", place, part: <LapButton stopwatch={stopwatch} /> };
      right = { id: "stopwatch", place, part: <StopwatchControls stopwatch={stopwatch} now={now} /> };
    } else {
      left = focus
        ? { id: "setup", place, part: <SetupChips setup={setup} part={part} onPart={(next) => onView({ part: next })} /> }
        : {
            id: "presets",
            place,
            part: <Presets presets={all.presets} minutes={minutes} disabled={full} onStart={(preset) => start(preset.minutes * MINUTE, preset.name)} isQuiet={isQuiet} />,
          };
      right = { id: "setting", place, part: <SettingControls sound={sound} disabled={full} onSettings={onSettings} onStart={() => start()} /> };
    }
  }

  const dragged = useRef(false);
  const editable = !front && !watching && !rounds;
  // The field may go while it is typed in, such as when a time is up; it is not told of leaving then.
  if (!editable && typed !== null) setTyped(null);
  return (
    <div className="timer" ref={stage}>
      <div className="top">
        <div className="number" key={seen.turn} data-tone={shown.tone} data-look={shown.look} data-typed={(editable && typed !== null) || undefined}>
          <span aria-hidden={editable || undefined}>
            <Digits text={shown.number} timing={TIMER.digits} fromEnd isQuiet={() => isQuiet() || dragged.current || typed !== null} />
          </span>
          {editable && (
            <input
              aria-label={t("timer.field")}
              spellCheck={false}
              autoComplete="off"
              placeholder={shown.number}
              value={typed ?? shown.number}
              onFocus={(event) => {
                setTyped("");
                event.currentTarget.select();
              }}
              onBlur={() => setTyped(null)}
              onChange={({ target }) => {
                setTyped(target.value);
                const length = readTime(target.value, new Date());
                if (length !== null && !isTooLong(length)) change(Math.max(1, Math.round(length / MINUTE)));
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || readTyped(typed).wrong) return;
                event.currentTarget.blur();
                // Read again: "until 21.30" is a little nearer than when it was typed.
                start(readTime(typed ?? "", new Date()) ?? undefined);
              }}
            />
          )}
        </div>
        {others(true)}
        <Swap id={side.id} place={side.place} className="corner" isQuiet={isQuiet}>
          {side.part}
        </Swap>
      </div>

      <Swap id={watching ? "laps" : "ruler"} place={0} timing={TIMER.lines} isQuiet={isQuiet}>
        {watching ? (
          <Laps stopwatch={stopwatch} now={now} isQuiet={isQuiet} />
        ) : (
          <div>
            <Ruler
              {...shown.ruler}
              valueText={rounds ? t("timer.rounds", { count: value }) : span(value * MINUTE)}
              onChange={front ? undefined : change}
              onDrag={(on) => {
                dragged.current = on;
              }}
              isQuiet={isQuiet}
            />
          </div>
        )}
      </Swap>

      <div className="bottom">
        <Swap id={left.id} place={left.place} className="left" isQuiet={isQuiet}>
          {left.part}
        </Swap>
        <Swap id={right.id} place={right.place} className="right" isQuiet={isQuiet}>
          {right.part}
        </Swap>
      </div>
    </div>
  );
}
