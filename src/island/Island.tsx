import { useCallback, useLayoutEffect, useState, type CSSProperties } from "react";
import { Capsule } from "../events/Capsule.tsx";
import { describeTrace } from "../events/describe.ts";
import { traceOf } from "../events/queue.ts";
import { useLanguage } from "../i18n/index.ts";
import type { Settings } from "../settings.ts";
import { mark as traceMark, markFrame, markFrames } from "../trace.ts";
import { Icon } from "../ui/Icon.tsx";
import { clockDay, clockTime } from "./clock.ts";
import { OpenIsland } from "./OpenIsland.tsx";
import { SIZES, sizeOf } from "./shape.ts";
import { useIsland } from "./useIsland.ts";
import { useNow } from "./useNow.ts";
import type { Status } from "./useStatus.ts";
import { useWidth } from "./useWidth.ts";

/** Where a press means that typing should follow. */
const TEXT_FIELDS = "input, textarea, [contenteditable]";

export function Island({ settings, start }: { settings: Settings; start: Status }) {
  const language = useLanguage();
  const now = useNow();
  const [closed, idle] = useWidth<HTMLDivElement>(SIZES.idle.width);
  const [capsule, capsuleWidth] = useWidth<HTMLDivElement>(SIZES.capsule.width);
  const widths = { idle, capsule: capsuleWidth };
  const { shape, events, clearMissed, openNow, onPointer, keyboard, takeKeyboard } = useIsland(settings, start, now, widths);
  const { width, height, radius } = sizeOf(shape, widths);
  const giveKeyboardBack = useCallback(() => takeKeyboard(false), [takeKeyboard]);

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

  const trace = traceOf(events);
  const mark = trace && describeTrace(trace);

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
        <div className="closed" ref={closed} data-tone={mark?.tone} aria-hidden={shape !== "idle"}>
          {mark && <Icon name={mark.icon} />}
          <time dateTime={now.toISOString()}>{clockTime(now, language, settings.hour12)}</time>
          {mark ? mark.label && <strong>{mark.label}</strong> : settings.showDate && <span>{clockDay(now, language)}</span>}
        </div>
        <div className="capsule" ref={capsule} role="status" onClick={openNow}>
          {last && <Capsule key={last.id} event={last.event} />}
        </div>
        <OpenIsland
          open={shape === "open"}
          keyboard={keyboard}
          now={now}
          missed={events.missed}
          onClearMissed={clearMissed}
          onEscape={giveKeyboardBack}
        />
      </div>
    </main>
  );
}
