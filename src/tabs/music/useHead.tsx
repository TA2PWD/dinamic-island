import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { LIKED } from "../../music/services.ts";
import { useCoverUrl, useMusic, usePicture, useResumes, useYouTube } from "../../music/store.ts";
import { Icon, TabIcon } from "../../ui/Icon.tsx";
import { nameOf } from "./parts.tsx";
import { useGiveWay } from "./useGiveWay.ts";
import { stageOf, type Stage } from "./views.ts";

/** The cover beside the title. */
export interface Art {
  /** What it is the cover of, to know the same one again when its picture comes from somewhere else. */
  of: string;
  /** The picture comes from the service itself, and not from Windows. */
  service: boolean;
  /** `null` without one, `undefined` while it is on its way. */
  url: string | null | undefined;
  liked: boolean;
}

export interface Head {
  stage: Stage;
  title: string;
  /** Under the title: the artist, or what is going on. */
  detail: string;
  art: Art;
}

/** `starting` and `failed`: the song is not there yet, so nothing can be done with it. */
export const isWaiting = (stage: Stage) => stage === "starting" || stage === "failed";

/** What the player bar and the song in large show at their top. */
export function useHead(): Head {
  useLanguage();
  const music = useMusic();
  const youtube = useYouTube();
  const stage = stageOf(music, youtube.player, useResumes());
  const { song } = music;
  const waits = isWaiting(stage);
  // A song that was asked for has its title; a playlist does not know its first song yet.
  const playlist = waits && youtube.song === null ? youtube.playlists.find((one) => one.id === youtube.from) : undefined;
  const address = playlist ? playlist.picture : waits || stage === "ad" ? youtube.cover : null;
  const picture = usePicture(address);
  const cover = useCoverUrl();
  const artOf = (of: string): Art => ({ of, service: address !== null, url: address ? picture : cover, liked: false });
  if (waits) {
    const detail = t(stage === "starting" ? "music.starting" : "music.notStarted");
    if (playlist) {
      const art = { of: `playlist ${playlist.id}`, service: true, url: address ? picture : null, liked: playlist.id === LIKED };
      return { stage, detail, title: nameOf(playlist), art };
    }
    const title = youtube.song ?? song?.title ?? t("music.youtube");
    return { stage, detail, title, art: artOf(title) };
  }
  if (!song) return { stage, title: t("music.nothing"), detail: t("music.nothingDetail"), art: artOf("") };
  if (stage === "ad") {
    const detail = t("music.adThen", { title: song.title, artist: song.artist });
    return { stage, title: t("music.ad"), detail, art: artOf(song.title) };
  }
  return { stage, title: song.title, detail: song.artist, art: artOf(song.title) };
}

/** The cover of what the player shows. The one before stays until the new one is there, and then gives way to it. */
export function HeadCover({ art }: { art: Art }) {
  const [{ shown, turn }, setShown] = useState({ shown: art, turn: 0 });
  if (art.url !== undefined && (art.url !== shown.url || art.liked !== shown.liked || art.of !== shown.of || art.service !== shown.service)) {
    // The same cover from somewhere else, and the first one to come, take their place unseen.
    const same = shown.url === undefined || (art.of === shown.of && art.service !== shown.service);
    const looks = art.url === shown.url && art.liked === shown.liked;
    setShown({ shown: art, turn: same || looks ? turn : turn + 1 });
  }
  const cover = useGiveWay<HTMLSpanElement>(turn, "cover");
  const { url, liked } = shown;
  return (
    <span className={liked ? "cover liked" : "cover"} ref={cover}>
      {liked ? <Icon name="heart-filled" /> : url ? <img src={url} alt="" draggable={false} decoding="sync" /> : <TabIcon name="music" selected />}
    </span>
  );
}

/** The title and what is under it; each fades when it says something else. */
export function HeadWords({ title, detail, says = detail }: { title: string; detail: string; says?: string }) {
  const strong = useGiveWay<HTMLElement>(title, "words");
  const span = useGiveWay<HTMLSpanElement>(says, "words");
  return (
    <>
      <strong title={title} ref={strong}>
        {title}
      </strong>
      <span title={detail} ref={span}>
        {says}
      </span>
    </>
  );
}
