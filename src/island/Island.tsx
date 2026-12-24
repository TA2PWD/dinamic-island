import { useCallback, useLayoutEffect, useState, type CSSProperties } from "react";
import { Capsule } from "../events/Capsule.tsx";
import { tabOf } from "../events/catalogue.ts";
import { describeTrace } from "../events/describe.ts";
import { traceOf } from "../events/queue.ts";
import { useLanguage } from "../i18n/index.ts";
import { Cover, Sound } from "../music/Live.tsx";
import { musicTrace } from "../music/state.ts";
import { useMusic } from "../music/store.ts";
import type { Settings } from "../settings.ts";
import { Left, Ring } from "../timers/Live.tsx";
import { useTimers } from "../timers/store.ts";
import { mark as traceMark, markFrame, markFrames } from "../trace.ts";
import { Icon, WeatherIcon } from "../ui/Icon.tsx";
import { useWeather } from "../weather/store.ts";
import { degrees, iconOf } from "../weather/text.ts";
import { clockDay, clockTime } from "./clock.ts";
import { OpenIsland, type Wanted } from "./OpenIsland.tsx";
import { SIZES, sizeOf } from "./shape.ts";
import { useIsland } from "./useIsland.ts";
import { useNow } from "./useNow.ts";
import type { Status } from "./useStatus.ts";
import { useWidth } from "./useWidth.ts";

/** Where a press means that typing should follow; `data-asks-text` is a button that opens a text field. */
const TEXT_FIELDS = "input, textarea, [contenteditable], [data-asks-text]";

export function Island({ settings, start }: { settings: Settings; start: Status }) {
  const language = useLanguage();
  const now = useNow();
  const [closed, idle] = useWidth<HTMLDivElement>(SIZES.idle.width);
  const [capsule, capsuleWidth] = useWidth<HTMLDivElement>(SIZES.capsule.width);
  const widths = { idle, capsule: capsuleWidth };
  const { shape, events, clearMissed, openNow, stayClosed, onPointer, keyboard, takeKeyboard } = useIsland(settings, start, now, widths);
  const { width, height, radius } = sizeOf(shape, widths);
  const giveKeyboardBack = useCallback(() => takeKeyboard(false), [takeKeyboard]);

  // Opened from a capsule, the island shows the tab the event came from.
  const [wanted, setWanted] = useState<Wanted | null>(null);
  const openCapsule = () => {
    const tab = last && tabOf(last.event);
    if (tab) setWanted({ tab });
    openNow();
  };

  // Screen readers and capital letters go by it.
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useLayoutEffect(() => {
    traceMark("shape", shape);
    markFrame("frame", shape);
    markFrames("frames", shape, 800);
  }, [shape]);

  // The last capsule stays drawn while it fades out.
  const [last, setLast] = useState(events.current);
  if (events.current && events.current !== last) setLast(events.current);

  const { timers } = useTimers();
  const music = useMusic();
  const trace = traceOf(events, timers, musicTrace(music, Date.now()), settings.eventsOff);
  const sound = trace?.kind === "music" ? trace : null;
  const mark = trace && describeTrace(trace);
  // Without a trace, the temperature can stand in the date's place.
  const { places, choices } = useWeather();
  const outside = (!mark && choices.inNotch && places[0]?.forecast?.now) || null;

  return (
    <main
      className="island"
      data-shape={shape}
      style={{ "--w": `${width}px`, "--h": `${height}px`, "--r": `${radius}px` } as CSSProperties}
      onPointerEnter={() => onPointer("island")}
      onPointerLeave={() => onPointer(null)}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget) traceMark("grown", `${shape} ${event.propertyName}`);
      }}
      onPointerDown={(event) => {
        if ((event.target as Element).closest(TEXT_FIELDS)) takeKeyboard(true);
      }}
    >
      <div className="body">
        <div className="closed" ref={closed} data-tone={mark?.tone} data-weather={outside ? "" : undefined} aria-hidden={shape !== "idle"}>
          {sound && <Cover />}
          {mark && !sound && (mark.timer ? <Ring timer={mark.timer} /> : <Icon name={mark.icon} />)}
          {outside && <WeatherIcon name={iconOf(outside.code, outside.day)} />}
          <time dateTime={now.toISOString()}>{clockTime(now, language, settings.hour12)}</time>
          {mark?.timer && !mark.label && (
            <strong>
              <Left timer={mark.timer} />
            </strong>
          )}
          {mark?.label && <strong>{mark.label}</strong>}
          {sound && <Sound playing={sound.playing} seen={shape === "idle"} />}
          {outside && <span>{degrees(outside.temperature, choices.fahrenheit)}</span>}
          {!mark && !outside && settings.showDate && <span>{clockDay(now, language)}</span>}
        </div>
        <div className="capsule" ref={capsule} role="status" onClick={openCapsule}>
          {last && <Capsule key={last.id} event={last.event} seen={shape === "capsule"} onAnswer={stayClosed} />}
        </div>
        <OpenIsland
          open={shape === "open"}
          keyboard={keyboard}
          now={now}
          wanted={wanted}
          missed={events.missed}
          onClearMissed={clearMissed}
          onEscape={giveKeyboardBack}
        />
      </div>
    </main>
  );
}
