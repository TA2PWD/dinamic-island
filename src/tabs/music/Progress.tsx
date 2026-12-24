import { useState, type CSSProperties, type PointerEvent } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { digits } from "../../music/state.ts";
import { act, useMusic, usePosition } from "../../music/store.ts";

/** How far an arrow key jumps, in milliseconds. */
const STEP = 5_000;

const shareAt = (event: PointerEvent<HTMLElement>) => {
  const { left, width } = event.currentTarget.getBoundingClientRect();
  return Math.min(1, Math.max(0, (event.clientX - left) / width));
};

/** `Progress Bar` in Figma. A press or a drag jumps to that point of the song. */
export function Progress() {
  useLanguage();
  const { song, here, can } = useMusic();
  const position = usePosition(250);
  /** Where the pointer holds the knob, from 0 to 1. */
  const [held, setHeld] = useState<number | null>(null);
  const length = song?.length ?? 0;
  const on = here && can.seek && length > 0;
  const share = held ?? (length ? position / length : 0);
  return (
    <div
      className="progress"
      role="slider"
      tabIndex={on ? 0 : -1}
      aria-label={t("music.position")}
      aria-valuemin={0}
      aria-valuemax={Math.round(length / 1000)}
      aria-valuenow={Math.round((share * length) / 1000)}
      aria-valuetext={digits(share * length)}
      aria-disabled={!on}
      style={{ "--share": share } as CSSProperties}
      onPointerDown={(event) => {
        if (!on || event.button) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setHeld(shareAt(event));
      }}
      onPointerMove={(event) => held !== null && setHeld(shareAt(event))}
      onPointerUp={(event) => {
        if (held === null) return;
        act({ do: "seek", to: Math.round(shareAt(event) * length) });
        setHeld(null);
      }}
      onPointerCancel={() => setHeld(null)}
      onKeyDown={(event) => {
        const by = event.key === "ArrowRight" ? STEP : event.key === "ArrowLeft" ? -STEP : 0;
        if (on && by) act({ do: "seek", to: Math.round(Math.min(length, Math.max(0, position + by))) });
      }}
    />
  );
}
