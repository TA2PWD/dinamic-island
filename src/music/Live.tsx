import { useEffect, useRef } from "react";
import { EQUALISER, EQUALISER_FRAME_MS, EQUALISER_REST } from "../assets/theme/island.ts";
import { isStill, wave } from "../ui/motion.ts";
import { Icon, TabIcon } from "../ui/Icon.tsx";
import { shareOf } from "./state.ts";
import { useCover, useMusic, usePosition } from "./store.ts";

/** The cover of the song on show, or a note without one. Its size comes from around it. */
export function Cover() {
  const cover = useCover();
  return <span className="cover">{cover ? <img src={cover.url} alt="" draggable={false} decoding="sync" /> : <TabIcon name="music" selected />}</span>;
}

/** The cover with a ring of how much has been played; the ring rests while it is not `seen`. */
export function CoverRing({ seen }: { seen: boolean }) {
  const music = useMusic();
  usePosition(1000, seen);
  return (
    <>
      <svg className="ring" viewBox="0 0 32 32" aria-hidden>
        <circle cx="16" cy="16" r="14" />
        <circle cx="16" cy="16" r="14" pathLength="1" strokeDasharray={`${shareOf(music, Date.now())} 2`} />
      </svg>
      <Cover />
    </>
  );
}

/** Five bars that move while music plays (`Equaliser` in Figma), and sink when it stops. `seen`: they rest while nobody can see them. */
export function Equaliser({ playing = true, seen = true }: { playing?: boolean; seen?: boolean }) {
  const bars = useRef<HTMLSpanElement>(null);
  const moves = playing && seen;
  useEffect(() => {
    if (!moves || isStill()) return;
    const all = Array.from((bars.current?.children ?? []) as Iterable<HTMLElement>);
    const start = performance.now();
    const draw = () =>
      all.forEach((bar, i) => {
        const { low, high, ms } = EQUALISER[i];
        bar.style.scale = `1 ${low + (high - low) * wave(performance.now() - start, 2 * ms)}`;
      });
    const timer = setInterval(draw, EQUALISER_FRAME_MS);
    return () => {
      clearInterval(timer);
      const rest = `1 ${EQUALISER_REST.height}`;
      for (const bar of all) {
        bar.animate({ scale: [bar.style.scale, rest] }, { duration: EQUALISER_REST.ms, easing: "ease-out" });
        bar.style.scale = rest;
      }
    };
  }, [moves]);
  return (
    <span className="equaliser" ref={bars} aria-hidden>
      {EQUALISER.map((_, i) => (
        <i key={i} style={{ scale: `1 ${EQUALISER_REST.height}` }} />
      ))}
    </span>
  );
}

/** The bars, which make way for the pause icon when the music stops. */
export function Sound({ playing, seen }: { playing: boolean; seen: boolean }) {
  return (
    <span className="sound" data-paused={!playing || undefined}>
      <Equaliser playing={playing} seen={seen} />
      <Icon name="paused" />
    </span>
  );
}
