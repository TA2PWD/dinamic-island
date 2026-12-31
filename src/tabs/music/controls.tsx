import type { CSSProperties } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { nextRepeat } from "../../music/state.ts";
import { act, askService, askYouTube, useMusic, useServices, useYouTube, useResumes, type Lyrics } from "../../music/store.ts";
import { useGiveWay } from "../../music/useGiveWay.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Plain } from "./parts.tsx";
import { SKIP_MS, skipTo, type View } from "./views.ts";

/** Why there are no lyrics. */
export const SAID = { off: "music.lyricsOff", loading: "music.searching", none: "music.noLyrics", failed: "music.lyricsFailed" } as const;

/** Swells as it fills, but not for being that of another song. */
function HeartIcon({ liked, of }: { liked: boolean; of: string }) {
  const heart = useGiveWay<HTMLSpanElement>(liked ? "liked" : "unliked", liked ? "liked" : "unliked", of);
  return (
    <span className="heart" ref={heart}>
      <Icon name={liked ? "heart-filled" : "heart"} />
    </span>
  );
}

export function Heart() {
  useLanguage();
  const { song, here, service, ad } = useMusic();
  const services = useServices();
  const { player } = useYouTube();
  if (!here || !service || ad || player === "opening") return null;
  const { link, liked, song: of } = services[service];
  if (link !== "on" || liked === null || of !== song?.title) return null;
  return (
    <Plain
      icon={liked ? "heart-filled" : "heart"}
      label={t(liked ? "music.unlike" : "music.like")}
      pressed={liked}
      onClick={() => askService(service, { do: "like", on: !liked })}
    >
      <HeartIcon liked={liked} of={song.title} />
    </Plain>
  );
}

/** `Player Controls` in Figma. With `skips`, ten seconds back and forward take the place of shuffle and repeat. */
export function Controls({ skips = false }: { skips?: boolean }) {
  useLanguage();
  const music = useMusic();
  const { player } = useYouTube();
  const resumes = useResumes();
  const waits = player === "opening" || player === "failed";
  const { playing, shuffle, repeat, can } = music;
  const here = music.here && !waits;
  const skip = (by: number) => act({ do: "seek", to: skipTo(music, Date.now(), by) });
  const previous = <Plain icon="previous" label={t("music.previous")} disabled={!here || !can.previous} onClick={() => act({ do: "previous" })} />;
  const next = <Plain icon="next" label={t("music.next")} disabled={!here || !can.next} onClick={() => act({ do: "next" })} />;
  const play = (
    <button
      type="button"
      className="play"
      aria-label={t(playing ? "music.pause" : "music.play")}
      disabled={!resumes && (!here || !can.toggle)}
      onClick={() => (resumes ? askYouTube({ do: "resume" }) : act({ do: playing ? "pause" : "play" }))}
    >
      <Icon name={here && playing ? "pause" : "play"} />
    </button>
  );
  if (skips)
    return (
      <div className="controls" data-skips>
        {previous}
        <Plain icon="back-10" label={t("music.skipBack")} disabled={!here || !can.seek} onClick={() => skip(-SKIP_MS)} />
        {play}
        <Plain icon="forward-10" label={t("music.skipForward")} disabled={!here || !can.seek} onClick={() => skip(SKIP_MS)} />
        {next}
      </div>
    );
  return (
    <div className="controls">
      <Plain
        icon="shuffle"
        label={t("music.shuffle")}
        pressed={shuffle}
        disabled={!here || !can.shuffle}
        onClick={() => act({ do: "shuffle", on: !shuffle })}
      />
      {previous}
      {play}
      {next}
      <Plain
        icon="repeat"
        label={t(repeat === "one" ? "music.repeatOne" : "music.repeat")}
        pressed={repeat !== "off"}
        disabled={!here || !can.repeat}
        onClick={() => act({ do: "repeat", mode: nextRepeat[repeat] })}
      />
      {repeat === "one" ? <small aria-hidden>1</small> : null}
    </div>
  );
}

export interface ViewsProps {
  /** The view on show; `null` for the song in large. */
  shown: View | null;
  offered: readonly View[];
  lyrics: Lyrics["state"];
  onView: (view: View | null) => void;
}

/** The buttons that open the views. The one of the open view closes it. */
export function ViewButtons({ shown, offered, lyrics, onView }: ViewsProps) {
  useLanguage();
  return (
    <div className="views" data-open={shown ?? undefined} style={{ "--at": shown ? offered.indexOf(shown) : 0 } as CSSProperties}>
      {offered.map((name) => {
        const without = name === "lyrics" && shown !== name && lyrics !== "found" && lyrics !== "loading";
        return (
          <Plain
            key={name}
            icon={name}
            label={t(without ? SAID[lyrics] : `music.${name}`)}
            disabled={without}
            pressed={shown === name}
            onClick={() => onView(shown === name ? null : name)}
          />
        );
      })}
    </div>
  );
}
