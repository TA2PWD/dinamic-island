import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { Progress } from "../../music/Progress.tsx";
import { digits } from "../../music/state.ts";
import { useMusic, usePosition } from "../../music/store.ts";
import { Controls, Heart, ViewButtons, type ViewsProps } from "./controls.tsx";
import { useVolume } from "./PlayerBar.tsx";
import { useGlide } from "./useGlide.ts";
import { isWaiting, useHead } from "./useHead.tsx";

function Elapsed() {
  return <>{digits(usePosition(250))}</>;
}

/** `Now Playing` in Figma: the song or the video alone, in large. `note`: a line under the artist. */
export function NowPlaying({ note, video, children, ...views }: ViewsProps & { note: string | null; video: boolean; children: ReactNode }) {
  useLanguage();
  const { song, here, service } = useMusic();
  const { stage, title, detail, cover } = useHead();
  const waits = isWaiting(stage);
  const whole = useGlide<HTMLDivElement>();
  const volume = useVolume(whole, here);
  return (
    <div className="now" data-video={video || undefined} ref={whole}>
      {cover}
      <div>
        <span className="words">
          <strong title={title}>{title}</strong>
          <span title={detail}>{detail}</span>
          {note && !waits && <small>{note}</small>}
        </span>
        <Progress empty={waits} />
        <div className="times">
          <time>{song && !waits && <Elapsed />}</time>
          <time>{volume !== null ? t("music.volume", { percent: volume }) : song?.length && !waits ? digits(song.length) : null}</time>
        </div>
        <div className="keys">
          <Controls skips={here && !service && !waits} />
          <Heart />
          <ViewButtons {...views} />
        </div>
      </div>
      {children}
    </div>
  );
}
