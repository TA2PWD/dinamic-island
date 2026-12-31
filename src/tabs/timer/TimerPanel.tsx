import { useEffect, useState } from "react";
import { useTimers } from "../../timers/store.ts";
import { Swap } from "../../ui/Swap.tsx";
import { Screen, type View } from "./Screen.tsx";
import { TimerSettings } from "./TimerSettings.tsx";

export function TimerPanel() {
  const all = useTimers();
  const [view, setView] = useState<View>({ pick: { show: "newest", at: 0 }, mode: "timer", minutes: 25, part: "focus" });
  const [settings, setSettings] = useState(false);
  // It opens on its first screen again.
  useEffect(() => () => setSettings(false), []);
  return (
    <Swap id={settings ? "settings" : "timer"} place={settings ? 1 : 0} className="timer-tab">
      {settings ? (
        <TimerSettings onBack={() => setSettings(false)} />
      ) : (
        <Screen all={all} view={view} onView={(change) => setView((now) => ({ ...now, ...change }))} onSettings={() => setSettings(true)} />
      )}
    </Swap>
  );
}
