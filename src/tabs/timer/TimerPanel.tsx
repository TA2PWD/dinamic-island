import { useState } from "react";
import { useLanguage } from "../../i18n/index.ts";
import { MOST_TIMERS } from "../../timers/state.ts";
import { useTimers } from "../../timers/store.ts";
import { ModePicker, Others, type Mode } from "./parts.tsx";
import { Running } from "./Running.tsx";
import { Setting } from "./Setting.tsx";
import { StopwatchView } from "./StopwatchView.tsx";
import { frontOf, type Pick } from "./view.ts";

export function TimerPanel() {
  useLanguage();
  const all = useTimers();
  const { timers, stopwatch } = all;
  const [pick, setPick] = useState<Pick>({ show: "newest", at: 0 });
  const [mode, setMode] = useState<Mode>("timer");
  const [minutes, setMinutes] = useState(25);

  const show = (what: Pick["show"]) => setPick({ show: what, at: Date.now() });
  const front = frontOf(timers, pick);
  const others = (onNew?: () => void) => (
    <Others
      timers={timers.filter((timer) => timer !== front)}
      stopwatch={front || mode !== "stopwatch" ? stopwatch : undefined}
      onTimer={show}
      onStopwatch={() => {
        setMode("stopwatch");
        show("setting");
      }}
      onNew={onNew}
    />
  );

  if (front)
    return (
      <div className="timer">
        <Running key={front.id} timer={front} sound={all.sound}>
          {others(
            timers.length < MOST_TIMERS
              ? () => {
                  setMode("timer");
                  show("setting");
                }
              : undefined,
          )}
        </Running>
      </div>
    );

  const head = (
    <div className="head">
      <ModePicker
        mode={mode}
        onMode={(next) => {
          setMode(next);
          // There is one focus session at a time: the picker leads to it.
          const session = next === "focus" && timers.find((timer) => timer.focus);
          show(session ? session.id : "setting");
        }}
      />
      {others()}
    </div>
  );
  return (
    <div className="timer">
      {mode === "stopwatch" ? (
        <StopwatchView stopwatch={stopwatch}>{head}</StopwatchView>
      ) : (
        <Setting key={mode} timers={all} mode={mode} minutes={minutes} onMinutes={setMinutes} onStart={() => show("newest")}>
          {head}
        </Setting>
      )}
    </div>
  );
}
