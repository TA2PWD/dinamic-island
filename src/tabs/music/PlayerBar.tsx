import { useRef } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { HeadCover, HeadWords } from "../../music/Head.tsx";
import { Progress } from "../../music/Progress.tsx";
import { digits } from "../../music/state.ts";
import { useMusic, usePosition } from "../../music/store.ts";
import { Controls, Heart, ViewButtons, type ViewsProps } from "./controls.tsx";
import { useGlide } from "./useGlide.ts";
import { isWaiting, useHead } from "./useHead.ts";
import { useVolume } from "./useVolume.ts";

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
  const { stage, title, detail, art } = useHead();
  const says = stage === "last" ? t("music.lastPlayed") : stage === "resumes" ? t("music.paused") : detail;
  const foot = useGlide<HTMLDivElement>();
  const bar = useRef<HTMLDivElement>(null);
  const { told: volume } = useVolume(bar, here);
  return (
    <div className="foot" ref={foot}>
      <Progress empty={isWaiting(stage)} starting={stage === "starting"} />
      <div className="player" ref={bar}>
        <HeadCover art={art} />
        <div className="who">
          <span className="words">
            <HeadWords title={title} detail={detail} says={says} />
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
