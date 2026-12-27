import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { GLOW } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { askSpotify, useCover, useLyrics, useMusic, useSpotify, type Cover, type Lyrics } from "../../music/store.ts";
import { IconButton } from "../../ui/Button.tsx";
import { isStill, wave } from "../../ui/motion.ts";
import { Choose } from "./Choose.tsx";
import { LyricsView } from "./LyricsView.tsx";
import { Connect, MusicSettings } from "./MusicSettings.tsx";
import { NowPlaying } from "./NowPlaying.tsx";
import { PlayerBar } from "./PlayerBar.tsx";
import { Linked, PlaylistsView, QueueView } from "./SpotifyViews.tsx";
import { SAID } from "./controls.tsx";
import { VIEWS, isVideo, shownOf, viewsOf, type View } from "./views.ts";

type Screen = "player" | "settings" | "connect" | "choose";

/** The playlists are read again when the tab is opened this long after the last time. */
const PLAYLISTS_OLD_MS = 10 * 60_000;
let playlistsRead = 0;

/** Asks Spotify for what the tab shows, only while the tab can be seen. */
function useReading() {
  const { song, here, spotify: isSpotify } = useMusic();
  const { link } = useSpotify();
  const title = link === "on" && here && isSpotify ? song?.title : undefined;
  useEffect(() => {
    if (title) askSpotify({ do: "look", title });
  }, [title]);
  useEffect(() => {
    if (link !== "on" || Date.now() - playlistsRead < PLAYLISTS_OLD_MS) return;
    playlistsRead = Date.now();
    askSpotify({ do: "read-playlists" });
  }, [link]);
}

/** Whether the song has lyrics. While they are looked for it stays as it was, so that the tab does not change twice. */
function useHasLyrics(state: Lyrics["state"]): boolean {
  const [has, setHas] = useState(state === "found");
  const now = state === "loading" ? has : state === "found";
  if (now !== has) setHas(now);
  return now;
}

interface PlayerProps {
  /** Only the user changes it, and it stays while the island is closed. `null`: the song in large. */
  chosen: View | null;
  onChoose: (view: View | null) => void;
  onScreen: (screen: Screen) => void;
}

function Player({ chosen, onChoose, onScreen }: PlayerProps) {
  useLanguage();
  const music = useMusic();
  const lyrics = useLyrics();
  const hasLyrics = useHasLyrics(lyrics.state);
  const offered = viewsOf(music, hasLyrics);
  const shown = shownOf(chosen, offered, hasLyrics);
  /** The view that was open last keeps its place while the song shows in large. */
  const [last, setLast] = useState<View>("lyrics");
  if (shown && shown !== last) setLast(shown);
  const view = shown ?? last;

  const connect = () => onScreen("connect");
  const views: Record<View, ReactNode> = {
    lyrics: <LyricsView lyrics={lyrics} />,
    queue: (
      <Linked onConnect={connect}>
        <QueueView />
      </Linked>
    ),
    playlists: (
      <Linked onConnect={connect}>
        <PlaylistsView seen={shown === "playlists"} onChoose={() => onScreen("choose")} />
      </Linked>
    ),
  };
  const buttons = { shown, offered, lyrics: lyrics.state, onView: onChoose };
  const settings = <IconButton icon="settings" label={t("music.settings")} onClick={() => onScreen("settings")} />;
  const note = !music.song ? null : !music.here ? t("music.lastPlayed") : chosen === "lyrics" && music.isMusic && lyrics.state !== "found" ? t(SAID[lyrics.state]) : null;
  return (
    <>
      {!shown && (
        <NowPlaying note={note} video={isVideo(music, hasLyrics)} {...buttons}>
          {settings}
        </NowPlaying>
      )}
      <div className="opened" inert={!shown}>
        <div className="view">
          {/* All of them stay, each on its own side of the one on show, so that they can slide. */}
          {VIEWS.map((name, i) => (
            <div key={name} className="page" inert={name !== view} style={{ "--side": Math.sign(i - VIEWS.indexOf(view)) } as CSSProperties}>
              {views[name]}
            </div>
          ))}
          {settings}
        </div>
        {shown && <PlayerBar {...buttons} />}
      </div>
    </>
  );
}

/** The cover, very blurred, behind the right side. The one before stays under it while it comes. */
function Glow() {
  const cover = useCover();
  const [[now, before], setShown] = useState<[Cover | null, Cover | null]>([cover, null]);
  if (cover !== now) setShown([cover, now]);
  const covers = now ? [before, now] : [];
  const wandering = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (isStill()) return;
    const timer = setInterval(() => wandering.current?.style.setProperty("--way", wave(performance.now(), GLOW.ms).toFixed(4)), GLOW.frameMs);
    return () => clearInterval(timer);
  }, []);
  return (
    <span ref={wandering} className="glow" data-plain={now?.glow ? undefined : ""} aria-hidden>
      {covers.map((one) => (one?.glow ? <img key={one.url} src={one.glow} alt="" draggable={false} /> : null))}
    </span>
  );
}

export function MusicPanel() {
  const { choices } = useMusic();
  const [screen, setScreen] = useState<Screen>("player");
  const [chosen, setChosen] = useState<View | null>(null);
  const toPlayer = useCallback(() => setScreen("player"), []);
  const toSettings = () => setScreen("settings");
  useReading();
  const screens: Record<Screen, () => ReactNode> = {
    player: () => <Player chosen={chosen} onChoose={setChosen} onScreen={setScreen} />,
    settings: () => <MusicSettings onBack={toPlayer} onConnect={() => setScreen("connect")} onChoose={() => setScreen("choose")} />,
    connect: () => <Connect onBack={toSettings} onDone={toPlayer} />,
    choose: () => <Choose onBack={toSettings} />,
  };
  return (
    <div className="music">
      {choices.glow && screen === "player" ? <Glow /> : null}
      {screens[screen]()}
    </div>
  );
}
