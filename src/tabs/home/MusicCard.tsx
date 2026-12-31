import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { IconName } from "../../assets/icons/names.ts";
import { HOME, SONG } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { HeadCover } from "../../music/Head.tsx";
import { Progress } from "../../music/Progress.tsx";
import { digits } from "../../music/state.ts";
import { act, askYouTube, useCover, useCoverUrl, useMusic, usePosition, useResumes } from "../../music/store.ts";
import { useGiveWay } from "../../music/useGiveWay.ts";
import { Icon, TabIcon } from "../../ui/Icon.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { useOpenTab } from "../open.ts";

/** There is no room for two times that long. */
const HOUR = 3_600_000;

function Control({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onPress}>
      <Icon name={icon} />
    </button>
  );
}

/** `Music Card` in Figma. The progress bar takes the cover's colour; the cover leads to the Music tab. It grows when the music takes the place of the batteries, but not as the tab opens (`isQuiet`). */
export function MusicCard({ isQuiet }: { isQuiet: () => boolean }) {
  useLanguage();
  const openTab = useOpenTab();
  const { song, here, ad, playing, can } = useMusic();
  const resumes = useResumes();
  const tint = useCover()?.tint;
  const url = useCoverUrl();
  const position = usePosition(250);
  /** Where the pointer holds the progress bar's knob, in milliseconds. */
  const [held, setHeld] = useState<number | null>(null);
  const title = ad ? t("music.ad") : song?.title;
  const detail = ad && song ? t("music.adThen", { title: song.title, artist: song.artist }) : song?.artist;
  const says = here ? detail : t(resumes ? "music.paused" : "music.lastPlayed");
  const strong = useGiveWay<HTMLElement>(title ?? "", "words");
  const small = useGiveWay<HTMLElement>(says ?? "", "words");
  const cover = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (isQuiet() || isStill()) return;
    const timing = { duration: SONG.ms, delay: HOME.card.waitMs, easing: curve("--motion-spring"), fill: "backwards" } as const;
    const coming = cover.current?.animate({ scale: [HOME.small, "1"] }, timing);
    return () => coming?.cancel();
  }, []);
  if (!song) return null;
  const at = digits(held ?? position);
  return (
    <div className="card player" style={tint ? ({ "--progress": tint } as CSSProperties) : undefined}>
      <button ref={cover} type="button" className="to-music" aria-label={t("tabs.music")} onClick={() => openTab("music")}>
        <HeadCover art={{ of: song.title, service: false, url, liked: false }} />
        <span className="over">
          <TabIcon name="music" selected={false} />
        </span>
      </button>
      <div className="song">
        <span className="words">
          <strong title={title} ref={strong}>
            {title}
          </strong>
          <small title={here ? detail : undefined} ref={small}>
            {says}
          </small>
        </span>
        <div className="controls">
          <Control icon="previous" label={t("music.previous")} disabled={!here || !can.previous} onPress={() => act({ do: "previous" })} />
          <Control
            icon={playing ? "pause" : "play"}
            label={t(playing ? "music.pause" : "music.play")}
            disabled={!resumes && (!here || !can.toggle)}
            onPress={() => (resumes ? askYouTube({ do: "resume" }) : act({ do: playing ? "pause" : "play" }))}
          />
          <Control icon="next" label={t("music.next")} disabled={!here || !can.next} onPress={() => act({ do: "next" })} />
          {song.length > 0 && <time>{song.length < HOUR ? `${at} / ${digits(song.length)}` : at}</time>}
        </div>
        <Progress onHold={setHeld} />
      </div>
    </div>
  );
}
