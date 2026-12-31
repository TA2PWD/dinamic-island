import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { HeadCover, HeadWords } from "../../music/Head.tsx";
import { Progress } from "../../music/Progress.tsx";
import { digits } from "../../music/state.ts";
import { useMusic, usePosition } from "../../music/store.ts";
import { Controls, Heart, ViewButtons, type ViewsProps } from "./controls.tsx";
import { Volume } from "./Volume.tsx";
import { useGlide } from "./useGlide.ts";
import { isWaiting, useHead } from "./useHead.ts";
import { useVolume } from "./useVolume.ts";

function Elapsed() {
  return <>{digits(usePosition(250))}</>;
}

/** `Now Playing` in Figma: the song or the video alone, in large. `note`: a line under the artist. */
export function NowPlaying({ note, video, children, ...views }: ViewsProps & { note: string | null; video: boolean; children: ReactNode }) {
  useLanguage();
  const { song, here, service } = useMusic();
  const { stage, title, detail, art } = useHead();
  const waits = isWaiting(stage);
  const whole = useGlide<HTMLDivElement>();
  const loudness = useVolume(whole, here);
  const { told: volume, look } = loudness;
  return (
    <div className="now" data-video={video || undefined} ref={whole} onPointerEnter={here ? look : undefined}>
      <HeadCover art={art} />
      {here && !waits && <Volume {...loudness} />}
      <div>
        <span className="words">
          <HeadWords title={title} detail={detail} />
          {note && !waits && <small>{note}</small>}
        </span>
        <Progress empty={waits} starting={stage === "starting"} />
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
