import type { ReactNode } from "react";
import { SERVICE_STEP } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { MOST_SONGS, SERVICES, type ServiceName, type Track } from "../../music/services.ts";
import { digits } from "../../music/state.ts";
import { act, askService, askSpotify, askYouTube, useMusic, useResumes, useServices, useSpotify, useYouTube } from "../../music/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { Equaliser } from "../../music/Live.tsx";
import { Message, Picture, PlaylistCover, nameOf, songsOf } from "./parts.tsx";
import { useMoves } from "./useMoves.ts";

/** Asks for the permission again, once it has run out. */
export function useReconnect(name: ServiceName): () => void {
  const { client } = useSpotify();
  return () => (name === "spotify" ? askSpotify({ do: "connect", client }) : askYouTube({ do: "sign-in" }));
}

/** The user is on Spotify's page, or in the window of Google. */
export function Waiting({ name }: { name: ServiceName }) {
  useLanguage();
  return (
    <Message title={t(`music.waiting.${name}`)} detail={t(`music.waitingDetail.${name}`)}>
      <Button onClick={() => askService(name, { do: "cancel" })}>{t("music.connect.cancel")}</Button>
    </Message>
  );
}

function Ended({ name }: { name: ServiceName }) {
  useLanguage();
  const reconnect = useReconnect(name);
  return (
    <Message title={t(`music.endedMessage.${name}`)} detail={t(`music.endedDetail.${name}`)}>
      <Button primary onClick={reconnect}>
        {t(name === "spotify" ? "music.reconnect" : "music.signIn.again")}
      </Button>
    </Message>
  );
}

interface LinkedProps {
  /** The service to show; `null` when none is connected. */
  name: ServiceName | null;
  onConnect: (name: ServiceName) => void;
  children: (name: ServiceName) => ReactNode;
}

/** The queue or the playlists of a service, or what is in their way. The two services lie side by side. */
export function Linked({ name, onConnect, children }: LinkedProps) {
  useLanguage();
  const services = useServices();
  if (name) {
    const ended = services[name].link === "ended";
    return (
      <Swap id={ended ? `${name} ended` : name} place={SERVICES.indexOf(name)} step={SERVICE_STEP}>
        {ended ? <Ended name={name} /> : children(name)}
      </Swap>
    );
  }
  const waiting = SERVICES.find((one) => services[one].link === "waiting");
  if (waiting)
    return (
      <Swap id="waiting" place={SERVICES.length}>
        <Waiting name={waiting} />
      </Swap>
    );
  return (
    <Swap id="none" place={-1}>
      <Message title={t("music.connect.message")} detail={t("music.connect.messageDetail")}>
        <span>
          {SERVICES.map((one) => (
            <Button key={one} onClick={() => onConnect(one)}>
              {t(`music.${one}`)}
            </Button>
          ))}
        </span>
      </Message>
    </Swap>
  );
}

/** Why there is nothing of a service to show; `null` when nothing went wrong. */
function useProblem(name: ServiceName): string | null {
  const { problem } = useSpotify();
  const { problem: noAnswer } = useYouTube();
  if (name === "youtube") return noAnswer ? t("music.problem.youtube") : null;
  return problem && t(`music.problem.${problem}`);
}

function Problem({ name, detail, onRetry }: { name: ServiceName; detail: string; onRetry: () => void }) {
  useLanguage();
  return (
    <Message title={t(`music.${name}`)} detail={detail}>
      <Button onClick={onRetry}>{t("music.retry")}</Button>
    </Message>
  );
}

/** Each song's name in the list, also when it is there twice. */
function named(queue: readonly Track[]) {
  const seen = new Map<string, number>();
  return queue.map((track) => {
    const name = `${track.title}\n${track.artist}`;
    const times = seen.get(name) ?? 0;
    seen.set(name, times + 1);
    return { track, key: `${name}\n${times}` };
  });
}

function Song({ track, still }: { track: Track; still: boolean }) {
  useLanguage();
  const { id } = track;
  const parts = (
    <>
      <span className="art">
        <Picture address={track.picture} />
        {id && (
          <span className="over">
            <Icon name="play" />
          </span>
        )}
      </span>
      <span className="words">
        <strong>{track.title}</strong>
        <span>{track.artist}</span>
      </span>
      <time>{digits(track.length)}</time>
    </>
  );
  // Only YouTube Music can play a song of its queue.
  if (!id) return parts;
  return (
    <button type="button" title={t("music.play")} disabled={still} onClick={() => askYouTube({ do: "jump", id })}>
      {parts}
    </button>
  );
}

/** `still`: none of them can be played now. */
function Songs({ queue, old, still }: { queue: readonly Track[]; old: boolean; still: boolean }) {
  const [rows, gone] = useMoves<HTMLUListElement, HTMLUListElement>();
  return (
    <div className="songs" data-old={old || undefined}>
      <ul ref={rows}>
        {named(queue).map(({ track, key }) => (
          <li key={key} data-key={key}>
            <Song track={track} still={still} />
          </li>
        ))}
      </ul>
      <ul ref={gone} className="gone" aria-hidden />
    </div>
  );
}

export function QueueView({ name }: { name: ServiceName }) {
  useLanguage();
  const { song, here, ad, service } = useMusic();
  const { player } = useYouTube();
  const resumes = useResumes();
  const { queue, from, playlists, song: of } = useServices()[name];
  const problem = useProblem(name);
  if (name === "spotify" && problem && !queue.length)
    return <Problem name={name} detail={problem} onRetry={() => askSpotify({ do: "look", title: song?.title ?? "" })} />;
  const plays = service === name && (here || resumes);
  const isOf = of === song?.title;
  if (!plays || (!queue.length && (isOf || name === "youtube")))
    return <Message title={t("music.queueNothing")} detail={t(`music.queueNothingDetail.${name}`)} />;
  const playlist = playlists.find((one) => one.id === from);
  return (
    <div className="queue">
      <h3>
        {t("music.queue")} {playlist && <small>{t("music.fromPlaylist", { name: nameOf(playlist) })}</small>}
      </h3>
      <Songs queue={queue.slice(0, MOST_SONGS)} old={!isOf && !resumes} still={ad || player === "opening"} />
    </div>
  );
}

/** `seen`: this view is the one on show. */
export function PlaylistsView({ name, seen, onChoose }: { name: ServiceName; seen: boolean; onChoose: () => void }) {
  useLanguage();
  const { playing, here, service } = useMusic();
  const { player } = useYouTube();
  const resumes = useResumes();
  const { playlists, chosen, from } = useServices()[name];
  const problem = useProblem(name);
  if (!playlists.length)
    return problem ? (
      <Problem name={name} detail={problem} onRetry={() => askService(name, { do: "read-playlists" })} />
    ) : (
      <p className="quiet">{t(`music.loading.${name}`)}</p>
    );
  if (!chosen.length)
    return (
      <Message title={t("music.noneChosen")} detail={t("music.noneChosenDetail")}>
        <Button primary onClick={onChoose}>
          {t("music.choose")}
        </Button>
      </Message>
    );
  const starting = name === "youtube" && player === "opening";
  return (
    <ul className="playlists">
      {chosen.map((id) => {
        const playlist = playlists.find((one) => one.id === id);
        if (!playlist) return null;
        const goesOn = resumes && name === "youtube" && from === id;
        const current = !starting && from === id && ((here && service === name) || goesOn);
        const plays = current && playing;
        const press = () => {
          // The one that plays is paused and goes on; only another one starts from its beginning.
          if (goesOn) askYouTube({ do: "resume" });
          else if (current) act({ do: plays ? "pause" : "play" });
          else if (!(starting && from === id)) askService(name, { do: "play", id });
        };
        return (
          <li key={id}>
            <button
              type="button"
              title={t(plays ? "music.pause" : "music.play")}
              aria-current={current || (starting && from === id) || undefined}
              onClick={press}
            >
              <span className="art">
                <PlaylistCover playlist={playlist} />
                {current && (
                  <span className="badge">
                    <Equaliser playing={playing} seen={seen} />
                  </span>
                )}
                <span className="over">
                  <Icon name={plays ? "pause" : "play"} />
                </span>
              </span>
              <strong>{nameOf(playlist)}</strong>
              <small>{songsOf(playlist)}</small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
