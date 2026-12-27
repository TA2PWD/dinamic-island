import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { Progress } from "../../music/Progress.tsx";
import { digits } from "../../music/state.ts";
import { turnVolume, useMusic, usePosition } from "../../music/store.ts";
import { Controls, Heart, ViewButtons, type ViewsProps } from "./controls.tsx";
import { useGlide } from "./useGlide.ts";
import { isWaiting, useHead } from "./useHead.tsx";

const VOLUME_STEP = 5;
const VOLUME_SHOWN_MS = 1200;

/** The wheel over `area` turns the player's volume. Gives the volume while it is shown. */
export function useVolume(area: RefObject<HTMLElement | null>, on: boolean): number | null {
  const [volume, setVolume] = useState<number | null>(null);
  const waiting = useRef(0);
  const busy = useRef(false);
  const hide = useRef(0);
  useEffect(() => () => clearTimeout(hide.current), []);

  // One request at a time; what the wheel turned meanwhile goes in one.
  async function send() {
    if (busy.current) return;
    busy.current = true;
    try {
      while (waiting.current) {
        const by = waiting.current;
        waiting.current = 0;
        const now = await turnVolume(by);
        if (now !== null) setVolume(now);
      }
    } catch (error) {
      console.error(error);
    }
    busy.current = false;
    clearTimeout(hide.current);
    hide.current = window.setTimeout(() => setVolume(null), VOLUME_SHOWN_MS);
  }

  const turn = useEffectEvent((event: WheelEvent) => {
    if (!on || !event.deltaY) return;
    waiting.current += event.deltaY < 0 ? VOLUME_STEP : -VOLUME_STEP;
    void send();
  });
  useEffect(() => {
    const element = area.current;
    const listener = (event: WheelEvent) => turn(event);
    element?.addEventListener("wheel", listener, { passive: true });
    return () => element?.removeEventListener("wheel", listener);
  }, [area]);
  return volume;
}

function Time() {
  const { song } = useMusic();
  const position = usePosition(250);
  if (!song) return null;
  return <>{song.length ? `${digits(position)} / ${digits(song.length)}` : digits(position)}</>;
}

/** `Player Bar` in Figma, under the progress bar: at the bottom of the tab while a view is open. */
export function PlayerBar(props: ViewsProps) {
  useLanguage();
  const { here } = useMusic();
  const { stage, title, detail, cover } = useHead();
  const foot = useGlide<HTMLDivElement>();
  const bar = useRef<HTMLDivElement>(null);
  const volume = useVolume(bar, here);
  return (
    <div className="foot" ref={foot}>
      <Progress empty={isWaiting(stage)} />
      <div className="player" ref={bar}>
        {cover}
        <div className="who">
          <span className="words">
            <strong title={title}>{title}</strong>
            <span title={detail}>{stage === "last" ? t("music.lastPlayed") : stage === "resumes" ? t("music.paused") : detail}</span>
          </span>
          <Heart />
        </div>
        <Controls />
        <time>{volume === null ? !isWaiting(stage) && <Time /> : t("music.volume", { percent: volume })}</time>
        <ViewButtons {...props} />
      </div>
    </div>
  );
}
