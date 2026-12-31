import { t, useLanguage } from "../../i18n/index.ts";
import type { Art } from "../../music/Head.tsx";
import { LIKED } from "../../music/services.ts";
import { useCoverUrl, useMusic, usePicture, useResumes, useYouTube } from "../../music/store.ts";
import { nameOf } from "./parts.tsx";
import { stageOf, type Stage } from "./views.ts";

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
