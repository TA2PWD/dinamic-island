import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { lastLaps, stopwatchAt, type Stopwatch } from "../../timers/state.ts";
import { act } from "../../timers/store.ts";
import { digits } from "../../timers/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { useSecond } from "./useSecond.ts";

const seconds = (ms: number) => digits(Math.floor(ms / 1000));

export function StopwatchView({ stopwatch, children }: { stopwatch: Stopwatch; children: ReactNode }) {
  useLanguage();
  const running = stopwatch.since !== null;
  const now = useSecond(running, (stopwatch.since ?? 0) - stopwatch.before);
  const shows = stopwatchAt(stopwatch, now);
  return (
    <>
      <div className="top">
        <output className="number">{seconds(shows)}</output>
        {children}
      </div>
      <ol className="laps">
        {lastLaps(stopwatch, now).map(({ lap, time, running: last }) => (
          <li key={lap} data-running={(last && running) || undefined}>
            <span>{t(last && running ? "timer.lapRunning" : "timer.lapDone", { lap })}</span>
            <strong>{seconds(time)}</strong>
          </li>
        ))}
      </ol>
      <div className="bottom">
        <div className="chips">
          {running && (
            <Button icon="lap" onClick={() => act({ do: "lap" })}>
              {t("timer.lap")}
            </Button>
          )}
        </div>
        <div className="controls">
          {shows > 0 && <IconButton icon="restart" label={t("timer.restart")} onClick={() => act({ do: "reset-stopwatch" })} />}
          <Button primary icon={running ? "pause" : "play"} onClick={() => act({ do: running ? "pause-stopwatch" : "start-stopwatch" })}>
            {t(running ? "timer.pause" : shows > 0 ? "timer.resume" : "timer.start")}
          </Button>
        </div>
      </div>
    </>
  );
}
