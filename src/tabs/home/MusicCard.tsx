import { useState, type CSSProperties } from "react";
import type { IconName } from "../../assets/icons/names.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Cover } from "../../music/Live.tsx";
import { Progress } from "../../music/Progress.tsx";
import { digits } from "../../music/state.ts";
import { act, askYouTube, useCover, useMusic, usePosition, useResumes } from "../../music/store.ts";
import { Icon, TabIcon } from "../../ui/Icon.tsx";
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

/** `Music Card` in Figma. The progress bar takes the cover's colour; the cover leads to the Music tab. */
export function MusicCard() {
  useLanguage();
  const openTab = useOpenTab();
  const { song, here, ad, playing, can } = useMusic();
  const resumes = useResumes();
  const tint = useCover()?.tint;
  const position = usePosition(250);
  /** Where the pointer holds the progress bar's knob, in milliseconds. */
  const [held, setHeld] = useState<number | null>(null);
  if (!song) return null;
  const at = digits(held ?? position);
  const title = ad ? t("music.ad") : song.title;
  const detail = ad ? t("music.adThen", { title: song.title, artist: song.artist }) : song.artist;
  return (
    <div className="card player" style={tint ? ({ "--progress": tint } as CSSProperties) : undefined}>
      <button type="button" className="to-music" aria-label={t("tabs.music")} onClick={() => openTab("music")}>
        <Cover />
        <span className="over">
          <TabIcon name="music" selected={false} />
        </span>
      </button>
      <div className="song">
        <span className="words">
          <strong title={title}>{title}</strong>
          <small title={here ? detail : undefined}>{here ? detail : t(resumes ? "music.paused" : "music.lastPlayed")}</small>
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
