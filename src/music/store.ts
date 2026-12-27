import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import { rustState } from "../rustState.ts";
import type { ServiceName, ServiceState } from "./services.ts";
import { NO_SPOTIFY, type Spotify, type SpotifyAction } from "./spotify.ts";
import { NONE, dimOf, positionAt, tintOf, type Action, type Line, type Music, type Song, type VolumeChange } from "./state.ts";
import { NO_YOUTUBE, type YouTube, type YouTubeAction } from "./youtube.ts";

/** What is playing, renewed whenever its player tells of a change. */
export const { use: useMusic, start: startMusic, act } = rustState<Music, Action>("music", NONE);

export const { use: useSpotify, start: startSpotify, act: askSpotify } = rustState<Spotify, SpotifyAction>("spotify", NO_SPOTIFY);

export const { use: useYouTube, start: startYouTube, act: askYouTube } = rustState<YouTube, YouTubeAction>("youtube", NO_YOUTUBE);

export function useServices(): Record<ServiceName, ServiceState> {
  return { spotify: useSpotify(), youtube: useYouTube() };
}

/** What can be asked of either of them. */
type ServiceAction = Extract<SpotifyAction, YouTubeAction> | { do: "cancel" | "read-playlists" } | { do: "play"; id: string };

export const askService = (name: ServiceName, action: ServiceAction) => (name === "spotify" ? askSpotify(action) : askYouTube(action));

/** The island's own player was closed after a pause, and the song on show can go on. */
export function useResumes(): boolean {
  const { here, service, song } = useMusic();
  const { link, resumes, player } = useYouTube();
  return !here && song !== null && service === "youtube" && link === "on" && resumes && player === "closed";
}

/** Where the song is, renewed every `step` milliseconds while it plays and this can be `seen`. */
export function usePosition(step: number, seen = true): number {
  const music = useMusic();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!music.playing || !seen) return;
    const timer = setInterval(() => setNow(Date.now()), step);
    return () => clearInterval(timer);
  }, [music.playing, step, seen]);
  // Drawn for another reason, the time kept here may be a little old.
  return positionAt(music, Math.max(now, Date.now()));
}

export interface Cover {
  url: string;
  /** The same picture, very blurred, for behind the tab. */
  glow: string | null;
  /** The colour that stands out in it; `null` for a grey one. */
  tint: string | null;
}

/** Blurred here, once and in small: a CSS filter would be worked out again for every frame of its movement. */
async function glowIn(picture: Blob): Promise<string | null> {
  const [SIZE, OVER, BLUR] = [96, 12, 9];
  const drawn = SIZE + 2 * OVER;
  const small = await createImageBitmap(picture, { resizeWidth: drawn, resizeHeight: drawn, resizeQuality: "medium" });
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.filter = `blur(${BLUR}px)`;
  context.drawImage(small, -OVER, -OVER);
  small.close();
  context.filter = "none";
  context.globalAlpha = 1 - dimOf(context.getImageData(0, 0, SIZE, SIZE).data);
  context.fillRect(0, 0, SIZE, SIZE);
  return URL.createObjectURL(await canvas.convertToBlob());
}

async function tintIn(picture: Blob): Promise<string | null> {
  const SIZE = 32;
  const small = await createImageBitmap(picture, { resizeWidth: SIZE, resizeHeight: SIZE, resizeQuality: "medium" });
  const context = new OffscreenCanvas(SIZE, SIZE).getContext("2d");
  context?.drawImage(small, 0, 0);
  small.close();
  return context && tintOf(context.getImageData(0, 0, SIZE, SIZE).data);
}

/** `of`: the name of the cover it was made from. */
let cover: { of: number | null; made: Cover | null } = { of: null, made: null };
let coverOf: number | null = null;
const coverListeners = new Set<() => void>();

function setCover(of: number | null, made: Cover | null) {
  const old = cover.made;
  cover = { of, made };
  for (const listener of coverListeners) listener();
  // Once nothing is drawn with it any more.
  if (old) setTimeout(() => [old.url, old.glow].forEach((url) => url && URL.revokeObjectURL(url)), 1000);
}

async function readCover(name: number | null) {
  if (name === coverOf) return;
  coverOf = name;
  if (name === null || !isTauri()) return setCover(name, null);
  const picture = new Blob([await invoke<ArrayBuffer>("music_cover")]);
  const made = (making: (picture: Blob) => Promise<string | null>) => (picture.size ? making(picture).catch(() => null) : null);
  const [glow, tint] = await Promise.all([made(glowIn), made(tintIn)]);
  // Another song may have come meanwhile. The one before stays until then, so that no empty cover flashes.
  if (name === coverOf) setCover(name, picture.size ? { url: URL.createObjectURL(picture), glow, tint } : null);
}

function subscribeCover(listener: () => void) {
  coverListeners.add(listener);
  return () => void coverListeners.delete(listener);
}

function useMadeCover() {
  const name = useMusic().cover;
  useEffect(() => void readCover(name).catch(console.error), [name]);
  const made = useSyncExternalStore(subscribeCover, () => cover);
  return { ...made, isNew: made.of === name };
}

/** The cover of the song on show; `null` without one. */
export const useCover = (): Cover | null => useMadeCover().made;

/** The address of the cover of the song on show; `undefined` while it is still that of the song before. */
export function useCoverUrl(): string | null | undefined {
  const { made, isNew } = useMadeCover();
  return isNew ? (made?.url ?? null) : undefined;
}

const pictures = new Map<string, Promise<string | null>>();
/** Those of them that have come, so that they show at once. */
const come = new Map<string, string>();
const MOST_PICTURES = 80;

/** A picture of a service: the web side itself has no way to the internet. */
function loadPicture(address: string): Promise<string | null> {
  const known = pictures.get(address);
  if (known) return known;
  const loading = invoke<ArrayBuffer>("service_picture", { address }).then((bytes) => {
    if (!bytes.byteLength) {
      // It did not come: asked again when it is needed again.
      pictures.delete(address);
      return null;
    }
    const url = URL.createObjectURL(new Blob([bytes]));
    come.set(address, url);
    return url;
  });
  pictures.set(address, loading);
  const [oldest] = pictures.keys();
  if (pictures.size > MOST_PICTURES) {
    void pictures.get(oldest)?.then((url) => url && URL.revokeObjectURL(url));
    pictures.delete(oldest);
    come.delete(oldest);
  }
  return loading;
}

/** `undefined` while it is on its way, `null` when there is none. */
export function usePicture(address: string | null): string | null | undefined {
  const [found, setFound] = useState<{ address: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!address || !isTauri()) return;
    let here = true;
    loadPicture(address)
      .catch((error: unknown) => (console.error(error), null))
      .then((url) => here && setFound({ address, url }));
    return () => void (here = false);
  }, [address]);
  if (!address || !isTauri()) return null;
  return found?.address === address ? found.url : come.get(address);
}

export type Lyrics = { state: "off" | "loading" | "none" | "failed" } | { state: "found"; lines: Line[] };

/** The length comes a moment after the title, and a skipped song needs no lyrics. */
const SETTLE_MS = 400;
let lastLyrics: { key: string; lyrics: Lyrics } | null = null;

/** The lyrics of the song on show, asked for only while this can be seen. */
export function useLyrics(): Lyrics {
  const { song, here, ad, choices } = useMusic();
  const resumes = useResumes();
  const wanted = (here || resumes) && !ad && song !== null && choices.lyrics;
  const key = wanted ? JSON.stringify([song.title, song.artist, song.album, Math.round(song.length / 1000)]) : null;
  const [found, setFound] = useState(lastLyrics);
  useEffect(() => {
    if (key === null) return;
    // One that failed is asked for again whenever the tab is opened.
    if (lastLyrics?.key === key && lastLyrics.lyrics.state !== "failed") return setFound(lastLyrics);
    const [title, artist, album, seconds] = JSON.parse(key) as [string, string, string, number];
    const asked: Song = { title, artist, album, length: seconds * 1000 };
    let here = true;
    const timer = setTimeout(async () => {
      let lyrics: Lyrics;
      try {
        const lines = isTauri() ? await invoke<Line[] | null>("lyrics", { song: asked }) : null;
        lyrics = lines ? { state: "found", lines } : { state: "none" };
      } catch (error) {
        console.error(error);
        lyrics = { state: "failed" };
      }
      if (here) setFound((lastLyrics = { key, lyrics }));
    }, SETTLE_MS);
    return () => {
      here = false;
      clearTimeout(timer);
    };
  }, [key]);
  if (!choices.lyrics) return { state: "off" };
  if (key === null) return { state: "none" };
  return found?.key === key ? found.lyrics : { state: "loading" };
}

/** Changes the volume of the player alone, and gives the new one; `null` when it makes no sound now. */
export async function turnVolume(volume: VolumeChange): Promise<number | null> {
  return isTauri() ? invoke<number | null>("turn_volume", { volume }) : null;
}
