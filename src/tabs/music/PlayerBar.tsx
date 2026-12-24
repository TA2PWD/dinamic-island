import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { Cover } from "../../music/Live.tsx";
import { digits, nextRepeat } from "../../music/state.ts";
import { act, askSpotify, turnVolume, useMusic, usePosition, useSpotify } from "../../music/store.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Plain } from "./parts.tsx";

export type View = "lyrics" | "queue" | "playlists";
export const VIEWS: readonly View[] = ["lyrics", "queue", "playlists"];

const VOLUME_STEP = 5;
const VOLUME_SHOWN_MS = 1200;

/** The wheel turns the player's volume. Gives the volume while it is shown. */
function useVolume(on: boolean) {
  const [volume, setVolume] = useState<number | null>(null);
  const waiting = useRef(0);
  const busy = useRef(false);
  const hide = useRef(0);
  useEffect(() => () => clearTimeout(hide.current), []);

  // One request at a time; what the wheel turned meanwhile goes in one.
  async function send() {
    if (busy.current) return;
    busy.current = true;
    try {
      while (waiting.current) {
        const by = waiting.current;
        waiting.current = 0;
        const now = await turnVolume(by);
        if (now !== null) setVolume(now);
      }
    } catch (error) {
      console.error(error);
    }
    busy.current = false;
    clearTimeout(hide.current);
    hide.current = window.setTimeout(() => setVolume(null), VOLUME_SHOWN_MS);
  }

  const turn = useEffectEvent((event: WheelEvent) => {
    if (!on || !event.deltaY) return;
    waiting.current += event.deltaY < 0 ? VOLUME_STEP : -VOLUME_STEP;
    void send();
  });
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = bar.current;
    const listener = (event: WheelEvent) => turn(event);
    element?.addEventListener("wheel", listener, { passive: true });
    return () => element?.removeEventListener("wheel", listener);
  }, []);
  return [bar, volume] as const;
}

function Time() {
  const { song } = useMusic();
  const position = usePosition(250);
  if (!song) return null;
  return <>{song.length ? `${digits(position)} / ${digits(song.length)}` : digits(position)}</>;
}

function Heart() {
  useLanguage();
  const { song, here, spotify: isSpotify } = useMusic();
  const { link, liked, song: of } = useSpotify();
  if (!here || !isSpotify || link !== "on" || liked === null || of !== song?.title) return null;
  return (
    <Plain
      icon={liked ? "heart-filled" : "heart"}
      label={t(liked ? "music.unlike" : "music.like")}
      pressed={liked}
      onClick={() => askSpotify({ do: "like", on: !liked })}
    />
  );
}

interface Props {
  view: View;
  onView: (view: View) => void;
}

/** `Player Bar` in Figma: always at the bottom of the tab. */
export function PlayerBar({ view, onView }: Props) {
  useLanguage();
  const { song, here, playing, shuffle, repeat, can } = useMusic();
  const [bar, volume] = useVolume(here);
  return (
    <div className="player" ref={bar}>
      <Cover />
      <div className="who">
        <span className="words">
          <strong title={song?.title}>{song ? song.title : t("music.nothing")}</strong>
          <span title={here ? song?.artist : undefined}>{!song ? t("music.nothingDetail") : here ? song.artist : t("music.lastPlayed")}</span>
        </span>
        <Heart />
      </div>
      <div className="controls">
        <Plain
          icon="shuffle"
          label={t("music.shuffle")}
          pressed={shuffle}
          disabled={!here || !can.shuffle}
          onClick={() => act({ do: "shuffle", on: !shuffle })}
        />
        <Plain icon="previous" label={t("music.previous")} disabled={!here || !can.previous} onClick={() => act({ do: "previous" })} />
        <button
          type="button"
          className="play"
          aria-label={t(playing ? "music.pause" : "music.play")}
          disabled={!here || !can.toggle}
          onClick={() => act({ do: playing ? "pause" : "play" })}
        >
          <Icon name={playing ? "pause" : "play"} />
        </button>
        <Plain icon="next" label={t("music.next")} disabled={!here || !can.next} onClick={() => act({ do: "next" })} />
        <Plain
          icon="repeat"
          label={t(repeat === "one" ? "music.repeatOne" : "music.repeat")}
          pressed={repeat !== "off"}
          disabled={!here || !can.repeat}
          onClick={() => act({ do: "repeat", mode: nextRepeat[repeat] })}
        />
        {repeat === "one" ? <small aria-hidden>1</small> : null}
      </div>
      <time>{volume === null ? <Time /> : t("music.volume", { percent: volume })}</time>
      <div className="views" style={{ "--at": VIEWS.indexOf(view) } as CSSProperties}>
        {VIEWS.map((name) => (
          <Plain
            key={name}
            icon={name}
            label={t(`music.${name}`)}
            pressed={view === name}
            onClick={() => onView(name)}
          />
        ))}
      </div>
    </div>
  );
}
