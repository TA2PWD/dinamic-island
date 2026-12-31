import { TIMER } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { lastLaps, stopwatchAt, type Stopwatch } from "../../timers/state.ts";
import { act } from "../../timers/store.ts";
import { digits } from "../../timers/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { MainButton } from "./parts.tsx";

/** A time that runs up shows a second once it is over. */
export const countUp = (ms: number) => digits(Math.floor(ms / 1000));

/** The last three laps: one after the other when they come on show, and a new one pushes the others to the right. */
export function Laps({ stopwatch, now, isQuiet }: { stopwatch: Stopwatch; now: number; isQuiet: () => boolean }) {
  useLanguage();
  const [cards, gone] = useCardMoves<HTMLOListElement, HTMLOListElement>("laps", { oneByOne: true, slide: TIMER.lap, isQuiet });
  const running = stopwatch.since !== null;
  return (
    <div className="laps-place">
      <ol className="laps" ref={cards}>
        {lastLaps(stopwatch, now).map(({ lap, time, running: last }) => (
          <li key={lap} data-key={lap} data-running={(last && running) || undefined}>
            <span>{t(last && running ? "timer.lapRunning" : "timer.lapDone", { lap })}</span>
            <strong>{countUp(time)}</strong>
          </li>
        ))}
      </ol>
      <ol className="laps gone" ref={gone} inert aria-hidden />
    </div>
  );
}

export function LapButton({ stopwatch }: { stopwatch: Stopwatch }) {
  useLanguage();
  const away = stopwatch.since === null;
  return (
    <div className="chips">
      <Button icon="lap" data-away={away || undefined} inert={away} onClick={() => act({ do: "lap" })}>
        {t("timer.lap")}
      </Button>
    </div>
  );
}

export function StopwatchControls({ stopwatch, now }: { stopwatch: Stopwatch; now: number }) {
  useLanguage();
  const running = stopwatch.since !== null;
  const counted = stopwatchAt(stopwatch, now) > 0;
  return (
    <div className="controls">
      <IconButton icon="restart" label={t("timer.restart")} data-away={!counted || undefined} inert={!counted} onClick={() => act({ do: "reset-stopwatch" })} />
      <MainButton
        icon={running ? "pause" : "play"}
        label={t(running ? "timer.pause" : counted ? "timer.resume" : "timer.start")}
        runs={running}
        onClick={() => act({ do: running ? "pause-stopwatch" : "start-stopwatch" })}
      />
    </div>
  );
}
