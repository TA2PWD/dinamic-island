import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { Cover } from "../../music/Live.tsx";
import { Progress } from "../../music/Progress.tsx";
import { digits } from "../../music/state.ts";
import { useMusic, usePosition } from "../../music/store.ts";
import { Controls, Heart, ViewButtons, type ViewsProps } from "./controls.tsx";
import { useVolume } from "./PlayerBar.tsx";
import { useGlide } from "./useGlide.ts";

function Elapsed() {
  return <>{digits(usePosition(250))}</>;
}

/** `Now Playing` in Figma: the song or the video alone, in large. `note`: a line under the artist. */
export function NowPlaying({ note, video, children, ...views }: ViewsProps & { note: string | null; video: boolean; children: ReactNode }) {
  useLanguage();
  const { song, here, spotify } = useMusic();
  const whole = useGlide<HTMLDivElement>();
  const volume = useVolume(whole, here);
  return (
    <div className="now" data-video={video || undefined} ref={whole}>
      <Cover />
      <div>
        <span className="words">
          <strong title={song?.title}>{song ? song.title : t("music.nothing")}</strong>
          <span>{song ? song.artist : t("music.nothingDetail")}</span>
          {note && <small>{note}</small>}
        </span>
        <Progress />
        <div className="times">
          <time>{song && <Elapsed />}</time>
          <time>{volume !== null ? t("music.volume", { percent: volume }) : song?.length ? digits(song.length) : null}</time>
        </div>
        <div className="keys">
          <Controls skips={here && !spotify} />
          <Heart />
          <ViewButtons {...views} />
        </div>
      </div>
      {children}
    </div>
  );
}
