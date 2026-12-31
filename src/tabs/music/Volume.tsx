import { useState, type CSSProperties, type PointerEvent } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { Icon } from "../../ui/Icon.tsx";
import type { Loudness } from "./useVolume.ts";

const KEY_STEP = 5;

/** `Volume` in Figma: on the cover of the song in large, while the pointer is over it. */
export function Volume({ level, glides, change, look }: Loudness) {
  useLanguage();
  const [held, setHeld] = useState(false);
  const to = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    change({ to: Math.round(Math.min(1, Math.max(0, (event.clientX - left) / width)) * 100) });
  };
  return (
    <span className="volume" data-unknown={level === null || undefined} data-held={held || undefined} data-glides={glides || undefined}>
      <span className="speaker" data-off={level === 0 || undefined}>
        <Icon name="sound" />
        <Icon name="sound-off" />
      </span>
      <span
        role="slider"
        tabIndex={0}
        aria-label={t("music.volumeLevel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={level ?? 0}
        style={{ "--music-volume": (level ?? 0) / 100 } as CSSProperties}
        onFocus={look}
        onPointerDown={(event) => {
          if (event.button) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          setHeld(true);
          to(event);
        }}
        onPointerMove={(event) => held && to(event)}
        onPointerUp={() => setHeld(false)}
        onPointerCancel={() => setHeld(false)}
        onKeyDown={(event) => {
          const up = event.key === "ArrowRight" || event.key === "ArrowUp";
          if (up || event.key === "ArrowLeft" || event.key === "ArrowDown") change({ by: up ? KEY_STEP : -KEY_STEP });
        }}
      />
    </span>
  );
}
