import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { GLOW } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { isLinked, serviceOf, type ServiceName } from "../../music/services.ts";
import { askSpotify, useCover, useLyrics, useMusic, useResumes, useServices, useSpotify, type Cover, type Lyrics } from "../../music/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { isStill, wave } from "../../ui/motion.ts";
import { Choose } from "./Choose.tsx";
import { LyricsView } from "./LyricsView.tsx";
import { Connect, MusicSettings, SignIn } from "./MusicSettings.tsx";
import { NowPlaying } from "./NowPlaying.tsx";
import { PlayerBar } from "./PlayerBar.tsx";
import { Linked, PlaylistsView, QueueView } from "./ServiceViews.tsx";
import { SAID } from "./controls.tsx";
import { VIEWS, isVideo, shownOf, viewsOf, type View } from "./views.ts";

type Screen = "player" | "settings" | `${"connect" | "choose"}-${ServiceName}`;

/** How deep a screen lies: a deeper one comes from the right. */
const DEPTH: Record<Screen, number> = { player: 0, settings: 1, "connect-spotify": 2, "connect-youtube": 2, "choose-spotify": 2, "choose-youtube": 2 };

/** The playlists are read again when the tab is opened this long after the last time. */
const PLAYLISTS_OLD_MS = 10 * 60_000;
let playlistsRead = 0;

/** Asks Spotify for what the tab shows, only while the tab can be seen. */
function useReading() {
  const { song, here, service } = useMusic();
  const { link } = useSpotify();
  const title = link === "on" && here && service === "spotify" ? song?.title : undefined;
  useEffect(() => {
    if (title) askSpotify({ do: "look", title });
  }, [title]);
  useEffect(() => {
    if (link !== "on" || Date.now() - playlistsRead < PLAYLISTS_OLD_MS) return;
    playlistsRead = Date.now();
    askSpotify({ do: "read-playlists" });
  }, [link]);
}

/** The service whose queue and playlists show, and how the user picks the other one: until another service plays. */
function useShownService(): [ServiceName | null, (name: ServiceName) => void] {
  const { service } = useMusic();
  const { spotify, youtube } = useServices();
  const [picked, setPicked] = useState<{ name: ServiceName; while: ServiceName | null } | null>(null);
  const pick = useCallback((name: ServiceName) => setPicked({ name, while: service }), [service]);
  const stays = picked && picked.while === service ? picked.name : null;
  return [serviceOf({ spotify: spotify.link, youtube: youtube.link }, service, stays), pick];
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
  service: ServiceName | null;
  onService: (name: ServiceName) => void;
}

function Player({ chosen, onChoose, onScreen, service, onService }: PlayerProps) {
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

  const services = useServices();
  const resumes = useResumes();
  const other: ServiceName = service === "spotify" ? "youtube" : "spotify";
  const connect = (name: ServiceName) => onScreen(`connect-${name}`);
  const views: Record<View, ReactNode> = {
    lyrics: <LyricsView lyrics={lyrics} />,
    queue: (
      <Linked name={service} onConnect={connect}>
        {(name) => <QueueView name={name} />}
      </Linked>
    ),
    playlists: (
      <Linked name={service} onConnect={connect}>
        {(name) => <PlaylistsView name={name} seen={shown === "playlists"} onChoose={() => onScreen(`choose-${name}`)} />}
      </Linked>
    ),
  };
  const buttons = { shown, offered, lyrics: lyrics.state, onView: onChoose };
  const settings = <IconButton icon="settings" label={t("music.settings")} onClick={() => onScreen("settings")} />;
  const waits = resumes ? t("music.paused") : !music.here ? t("music.lastPlayed") : null;
  const note = !music.song || music.ad ? null : waits ? waits : chosen === "lyrics" && music.isMusic && lyrics.state !== "found" ? t(SAID[lyrics.state]) : null;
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
          {shown === "playlists" && service && isLinked(services[other].link) ? (
            <span className="corner">
              <Button onClick={() => onService(other)}>{t(`music.${other}`)}</Button>
              {settings}
            </span>
          ) : (
            settings
          )}
        </div>
        {shown && <PlayerBar {...buttons} />}
      </div>
    </>
  );
}

/** The cover, very blurred, behind the right side. The one before stays under it while it comes. `on`: the player shows. */
function Glow({ on }: { on: boolean }) {
  const cover = useCover();
  const [[now, before], setShown] = useState<[Cover | null, Cover | null]>([cover, null]);
  if (cover !== now) setShown([cover, now]);
  const covers = now ? [before, now] : [];
  const wandering = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!on || isStill()) return;
    const timer = setInterval(() => wandering.current?.style.setProperty("--way", wave(performance.now(), GLOW.ms).toFixed(4)), GLOW.frameMs);
    return () => clearInterval(timer);
  }, [on]);
  return (
    <span ref={wandering} className="glow" data-plain={now?.glow ? undefined : ""} data-off={on ? undefined : ""} aria-hidden>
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
  const [service, pick] = useShownService();
  // What was just connected shows first.
  const connected = useCallback(
    (name: ServiceName) => {
      pick(name);
      setScreen("player");
    },
    [pick],
  );
  const spotifyConnected = useCallback(() => connected("spotify"), [connected]);
  const youtubeConnected = useCallback(() => connected("youtube"), [connected]);
  useReading();
  const screens: Record<Screen, () => ReactNode> = {
    player: () => <Player chosen={chosen} onChoose={setChosen} onScreen={setScreen} service={service} onService={pick} />,
    settings: () => (
      <MusicSettings onBack={toPlayer} onConnect={(name) => setScreen(`connect-${name}`)} onChoose={(name) => setScreen(`choose-${name}`)} />
    ),
    "connect-spotify": () => <Connect onBack={toSettings} onDone={spotifyConnected} />,
    "connect-youtube": () => <SignIn onBack={toSettings} onDone={youtubeConnected} />,
    "choose-spotify": () => <Choose name="spotify" onBack={toSettings} />,
    "choose-youtube": () => <Choose name="youtube" onBack={toSettings} />,
  };
  return (
    <div className="music">
      {choices.glow ? <Glow on={screen === "player"} /> : null}
      <Swap id={screen} place={DEPTH[screen]}>
        <div className="screen">{screens[screen]()}</div>
      </Swap>
    </div>
  );
}
