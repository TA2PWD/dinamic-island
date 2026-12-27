import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { Cover } from "../../music/Live.tsx";
import { useMusic, useResumes, useYouTube } from "../../music/store.ts";
import { Picture, PlaylistCover, nameOf } from "./parts.tsx";
import { stageOf, type Stage } from "./views.ts";

export interface Head {
  stage: Stage;
  title: string;
  /** Under the title: the artist, or what is going on. */
  detail: string;
  cover: ReactNode;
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
  const cover = <Cover />;
  if (stage === "starting" || stage === "failed") {
    const detail = t(stage === "starting" ? "music.starting" : "music.notStarted");
    // A song that was asked for has its title; a playlist does not know its first song yet.
    const playlist = youtube.song === null ? youtube.playlists.find((one) => one.id === youtube.from) : undefined;
    if (playlist) return { stage, detail, title: nameOf(playlist), cover: <PlaylistCover playlist={playlist} /> };
    const picture = youtube.cover ? <Picture address={youtube.cover} /> : cover;
    return { stage, detail, title: youtube.song ?? song?.title ?? t("music.youtube"), cover: picture };
  }
  if (!song) return { stage, title: t("music.nothing"), detail: t("music.nothingDetail"), cover };
  if (stage === "ad") {
    const detail = t("music.adThen", { title: song.title, artist: song.artist });
    return { stage, title: t("music.ad"), detail, cover: youtube.cover ? <Picture address={youtube.cover} /> : cover };
  }
  return { stage, title: song.title, detail: song.artist, cover };
}
