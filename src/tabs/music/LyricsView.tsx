import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { LYRICS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Cover } from "../../music/Live.tsx";
import { digits, positionAt, rowAt, rowsOf, type Line, type Row } from "../../music/state.ts";
import { act, useMusic, type Lyrics } from "../../music/store.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Message } from "./parts.tsx";

const DOTS = 3;
const DOTS_STEP_MS = 500;

/** Which row plays, and how much of it is over if it is a silence. Drawn again only when that changes. */
function usePlayingRow(rows: readonly Row[]) {
  const music = useMusic();
  const [, redraw] = useState(0);
  const position = positionAt(music, Date.now());
  const index = rowAt(rows, position);
  const { at, until, text } = rows[index];
  const silent = text === null;
  useEffect(() => {
    if (!music.playing || until === null) return;
    let timer = 0;
    const wait = () => {
      const left = (until - positionAt(music, Date.now())) / music.rate;
      timer = window.setTimeout(
        () => {
          redraw((count) => count + 1);
          if (left > 0) wait();
        },
        Math.max(0, silent ? Math.min(left, DOTS_STEP_MS) : left) + 10,
      );
    };
    wait();
    return () => clearTimeout(timer);
  }, [music, until, silent]);
  return { index, share: silent && until !== null ? (position - at) / (until - at) : 0 };
}

/** The height of each row as it is laid out, again when a font comes late; `null` until it is known. */
function useHeights() {
  const strip = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState<number[] | null>(null);
  useEffect(() => {
    const rows = Array.from(strip.current?.children ?? []) as HTMLElement[];
    const observer = new ResizeObserver(() => setHeights(rows.map((row) => row.offsetHeight)));
    for (const row of rows) observer.observe(row);
    return () => observer.disconnect();
  }, []);
  return [strip, heights] as const;
}

/** How full each dot of a silence is: waiting, filling one by one, or over. */
const fullness = (place: number, share: number, dot: number) => (place ? (place < 0 ? 1 : 0.6) : 0.25 + 0.75 * Math.min(1, Math.max(0, share * DOTS - dot)));

/** The strip of lyrics. It follows the song until the wheel turns it. */
function Strip({ rows }: { rows: readonly Row[] }) {
  useLanguage();
  const { can } = useMusic();
  const { index, share } = usePlayingRow(rows);
  const [strip, heights] = useHeights();
  /** Where the wheel has left the strip; `null` while it follows the song. */
  const [browsed, setBrowsed] = useState<number | null>(null);
  // The first place is taken without a movement.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!heights) return;
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, [heights]);

  const scaleOf = (i: number) => (i === index ? 1 : i === index + 1 ? LYRICS.next : LYRICS.small);
  const tops: number[] = [];
  let end = 0;
  rows.forEach((_, i) => {
    tops.push(Math.round(end));
    end += (heights?.[i] ?? 0) * scaleOf(i) + LYRICS.gap;
  });
  const place = browsed ?? tops[index];
  // The end of the song stays at the bottom, unless the song itself is further.
  const last = Math.max(place, (tops.at(-1) ?? 0) - LYRICS.below);

  return (
    <div
      className="lyrics"
      data-moves={settled ? (browsed === null ? "song" : "wheel") : undefined}
      onWheel={(event) => {
        if (event.deltaY) setBrowsed(Math.min(last, Math.max(0, place + event.deltaY)));
      }}
    >
      <div ref={strip} style={{ translate: `0 ${LYRICS.above - place}px`, visibility: heights ? undefined : "hidden" }}>
        {rows.map(({ at, text }, i) => {
          const scale = scaleOf(i);
          const style = { translate: `0 ${tops[i]}px`, scale, "--scale": scale } as CSSProperties;
          const where = i === index ? "now" : i === index + 1 ? "next" : undefined;
          if (text === null)
            return (
              <span key={i} className="dots" data-place={where} style={style} aria-hidden>
                {Array.from({ length: DOTS }, (_, dot) => (
                  <i key={dot} style={{ opacity: fullness(i - index, share, dot) }} />
                ))}
              </span>
            );
          return (
            <button
              key={i}
              type="button"
              data-place={where}
              style={style}
              disabled={!can.seek}
              // The keyboard goes through those in sight.
              tabIndex={Math.abs(i - index) <= 2 ? 0 : -1}
              onClick={() => {
                act({ do: "seek", to: at });
                setBrowsed(null);
              }}
            >
              <span>{text}</span>
              <time>{digits(at)}</time>
            </button>
          );
        })}
      </div>
      <span className="follow" inert={browsed === null}>
        <IconButton icon="follow" label={t("music.follow")} onClick={() => setBrowsed(null)} />
      </span>
    </div>
  );
}

function Lines({ lines }: { lines: readonly Line[] }) {
  const length = useMusic().song?.length ?? 0;
  const rows = useMemo(() => rowsOf(lines, length), [lines, length]);
  // Another song starts anew, without a movement from the one before.
  return rows.length ? <Strip key={`${rows.length} ${rows[0].at} ${rows[0].text} ${rows.at(-1)?.text}`} rows={rows} /> : null;
}

const SAID = { off: "music.lyricsOff", loading: "music.searching", none: "music.noLyrics", failed: "music.lyricsFailed" } as const;

/** The lyrics, or without them the song in large. */
export function LyricsView({ lyrics }: { lyrics: Lyrics }) {
  useLanguage();
  const { song, here, isMusic } = useMusic();
  if (!song) return <Message title={t("music.nothing")} detail={t("music.nothingDetail")} />;
  if (lyrics.state === "found") return <Lines lines={lyrics.lines} />;
  return (
    <div className="large">
      <Cover />
      <span className="words">
        <strong>{song.title}</strong>
        <span>{song.artist}</span>
        {isMusic && <small>{t(here ? SAID[lyrics.state] : "music.lastPlayed")}</small>}
      </span>
    </div>
  );
}
