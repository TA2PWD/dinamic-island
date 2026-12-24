import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { GLOW } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { askSpotify, useCover, useLyrics, useMusic, useSpotify, type Cover } from "../../music/store.ts";
import { IconButton } from "../../ui/Button.tsx";
import { isStill, wave } from "../../ui/motion.ts";
import { Choose } from "./Choose.tsx";
import { LyricsView } from "./LyricsView.tsx";
import { Connect, MusicSettings } from "./MusicSettings.tsx";
import { PlayerBar, VIEWS, type View } from "./PlayerBar.tsx";
import { Progress } from "../../music/Progress.tsx";
import { Linked, PlaylistsView, QueueView } from "./SpotifyViews.tsx";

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

function Player({ onScreen }: { onScreen: (screen: Screen) => void }) {
  useLanguage();
  const { song, here } = useMusic();
  const lyrics = useLyrics();
  /** Only the user changes it, and it stays while the island is closed. */
  const [view, setView] = useState<View>(song && here ? "lyrics" : "playlists");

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
        <PlaylistsView seen={view === "playlists"} onChoose={() => onScreen("choose")} />
      </Linked>
    ),
  };
  return (
    <>
      <div className="view">
        {/* All of them stay, each on its own side of the one on show, so that they can slide. */}
        {VIEWS.map((name, i) => (
          <div key={name} className="page" inert={name !== view} style={{ "--side": Math.sign(i - VIEWS.indexOf(view)) } as CSSProperties}>
            {views[name]}
          </div>
        ))}
        <IconButton icon="settings" label={t("music.settings")} onClick={() => onScreen("settings")} />
      </div>
      <Progress />
      <PlayerBar view={view} onView={setView} />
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
  const toPlayer = useCallback(() => setScreen("player"), []);
  const toSettings = () => setScreen("settings");
  useReading();
  const screens: Record<Screen, () => ReactNode> = {
    player: () => <Player onScreen={setScreen} />,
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
