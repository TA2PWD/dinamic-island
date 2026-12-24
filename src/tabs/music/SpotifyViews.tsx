import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { MOST_SONGS, type Track } from "../../music/spotify.ts";
import { digits } from "../../music/state.ts";
import { act, askSpotify, useMusic, useSpotify } from "../../music/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Equaliser } from "../../music/Live.tsx";
import { Message, Picture, PlaylistCover, nameOf, songsOf } from "./parts.tsx";
import { useMoves } from "./useMoves.ts";

/** In place of the queue and the playlists until an account is connected. */
export function Linked({ onConnect, children }: { onConnect: () => void; children: ReactNode }) {
  useLanguage();
  const { link, client } = useSpotify();
  switch (link) {
    case "on":
      return children;
    case "waiting":
      return <Waiting />;
    case "ended":
      return (
        <Message title={t("music.connect.endedMessage")} detail={t("music.connect.endedDetail")}>
          <Button primary onClick={() => askSpotify({ do: "connect", client })}>
            {t("music.reconnect")}
          </Button>
        </Message>
      );
    case "off":
      return (
        <Message title={t("music.connect.message")} detail={t("music.connect.messageDetail")}>
          <Button primary onClick={onConnect}>
            {t("music.connect.title")}
          </Button>
        </Message>
      );
  }
}

/** Spotify's page is open in the browser. */
export function Waiting() {
  useLanguage();
  return (
    <Message title={t("music.connect.waiting")} detail={t("music.connect.waitingDetail")}>
      <Button onClick={() => askSpotify({ do: "cancel" })}>{t("music.connect.cancel")}</Button>
    </Message>
  );
}

/** Why there is nothing from Spotify to show; `null` when nothing went wrong. */
function Problem({ onRetry }: { onRetry: () => void }) {
  useLanguage();
  const { problem } = useSpotify();
  if (!problem) return null;
  return (
    <Message title={t("music.spotify")} detail={t(`music.problem.${problem}`)}>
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

function Songs({ queue, old }: { queue: readonly Track[]; old: boolean }) {
  const [rows, gone] = useMoves<HTMLUListElement, HTMLUListElement>();
  return (
    <div className="songs" data-old={old || undefined}>
      <ul ref={rows}>
        {named(queue).map(({ track, key }) => (
          <li key={key} data-key={key}>
            <Picture address={track.picture} />
            <span className="words">
              <strong>{track.title}</strong>
              <span>{track.artist}</span>
            </span>
            <time>{digits(track.length)}</time>
          </li>
        ))}
      </ul>
      <ul ref={gone} className="gone" aria-hidden />
    </div>
  );
}

export function QueueView() {
  useLanguage();
  const { song, here, spotify } = useMusic();
  const { queue, from, playlists, song: of, problem } = useSpotify();
  if (here && !spotify) return <Message title={t("music.queueOther")} detail={t("music.queueOtherDetail")} />;
  if (problem && !queue.length) return <Problem onRetry={() => askSpotify({ do: "look", title: song?.title ?? "" })} />;
  if (!here || (of === song?.title && !queue.length)) return <Message title={t("music.queueNothing")} detail={t("music.queueNothingDetail")} />;
  const playlist = playlists.find((one) => one.id === from);
  return (
    <div className="queue">
      <h3>
        {t("music.queue")} {playlist && <small>{t("music.fromPlaylist", { name: nameOf(playlist) })}</small>}
      </h3>
      <Songs queue={queue.slice(0, MOST_SONGS)} old={of !== song?.title} />
    </div>
  );
}

/** `seen`: this view is the one on show. */
export function PlaylistsView({ seen, onChoose }: { seen: boolean; onChoose: () => void }) {
  useLanguage();
  const { playing, here, spotify } = useMusic();
  const { playlists, chosen, from, problem } = useSpotify();
  if (!playlists.length)
    return problem ? <Problem onRetry={() => askSpotify({ do: "read-playlists" })} /> : <p className="quiet">{t("music.loading")}</p>;
  if (!chosen.length)
    return (
      <Message title={t("music.noneChosen")} detail={t("music.noneChosenDetail")}>
        <Button primary onClick={onChoose}>
          {t("music.choose")}
        </Button>
      </Message>
    );
  return (
    <ul className="playlists">
      {chosen.map((id) => {
        const playlist = playlists.find((one) => one.id === id);
        if (!playlist) return null;
        const current = here && spotify && from === id;
        const plays = current && playing;
        return (
          <li key={id}>
            <button
              type="button"
              title={t(plays ? "music.pause" : "music.play")}
              aria-current={current || undefined}
              // The one that plays is paused and goes on; only another one starts from its beginning.
              onClick={() => (current ? act({ do: plays ? "pause" : "play" }) : askSpotify({ do: "play", id }))}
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
