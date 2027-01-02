import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { runningOf } from "../claude/state.ts";
import { useClaude } from "../claude/store.ts";
import { wantFor } from "../claude/wanted.ts";
import { Capsule } from "../events/Capsule.tsx";
import { tabOf } from "../events/catalogue.ts";
import { describeTrace } from "../events/describe.ts";
import { traceOf, type Current } from "../events/queue.ts";
import { Since } from "../github/Since.tsx";
import { useGithub } from "../github/store.ts";
import { wantFor as wantOnGithub } from "../github/wanted.ts";
import { useLanguage } from "../i18n/index.ts";
import { Cover, Sound } from "../music/Live.tsx";
import { musicTrace } from "../music/state.ts";
import { useMusic } from "../music/store.ts";
import { act as actOnNotes, useNotes } from "../notes/store.ts";
import type { Settings } from "../settings.ts";
import { followShortcuts, type ByShortcut } from "../shortcuts/store.ts";
import { usePartOfSystem } from "../system/store.ts";
import { percent } from "../system/text.ts";
import { wantFor as wantOnSystem } from "../system/wanted.ts";
import { wantFor as wantOnTailscale } from "../tailscale/wanted.ts";
import { Left, Ring } from "../timers/Live.tsx";
import { useTimers } from "../timers/store.ts";
import { mark as traceMark, markFrame, markFrames } from "../trace.ts";
import { Icon, WeatherIcon } from "../ui/Icon.tsx";
import { useWeather } from "../weather/store.ts";
import { degrees, iconOf } from "../weather/text.ts";
import { clockDay, clockTime } from "./clock.ts";
import { OpenIsland, type Wanted } from "./OpenIsland.tsx";
import { SIZES, sizeOf } from "./shape.ts";
import { SideIsland } from "./SideIsland.tsx";
import { useIsland } from "./useIsland.ts";
import { useNow } from "./useNow.ts";
import type { Status } from "./useStatus.ts";
import { useWidth } from "./useWidth.ts";

/** Where a press means that typing should follow; `data-asks-text` is a button that opens a text field. */
const TEXT_FIELDS = "input, textarea, [contenteditable], [data-asks-text]";

/** How long a tab still counts as opened by its shortcut without the keyboard. */
const BY_SHORTCUT_MS = 800;

export function Island({ settings, start }: { settings: Settings; start: Status }) {
  const language = useLanguage();
  const now = useNow();
  const [closed, idle] = useWidth<HTMLDivElement>(SIZES.idle.width);
  const [capsule, capsuleWidth] = useWidth<HTMLDivElement>(SIZES.capsule.width);
  const widths = { idle, capsule: capsuleWidth };
  const [wanted, setWanted] = useState<Wanted | null>(null);
  // Opened from a capsule, the island shows the tab the event came from.
  const showTabOf = ({ event, more }: Current) => {
    const tab = tabOf(event);
    wantFor(event, more.length > 0);
    wantOnGithub(event, more.length > 0);
    wantOnSystem(event);
    wantOnTailscale(event);
    if (tab) setWanted({ tab });
  };
  // The tab on show in the open island: what happens there is not told again. Only asked as an event comes, so nothing is drawn for it.
  const viewed = useRef<string | null>(null);
  const onView = useCallback((tab: string | null) => {
    viewed.current = tab;
  }, []);
  const { shape, side, events, clearMissed, openNow, onAnswer, onButtons, onPointer, keyboard, takeKeyboard } = useIsland(settings, start, now, widths, showTabOf, () => viewed.current);
  const { width, height, radius } = sizeOf(shape, widths);
  const giveKeyboardBack = useCallback(() => takeKeyboard(false), [takeKeyboard]);
  const openCapsule = () => {
    if (last) showTabOf(last);
    openNow();
  };

  // A tab's own shortcut opens the island on it, and pressed again closes it.
  const [byShortcut, setByShortcut] = useState<ByShortcut | null>(null);
  const onShortcut = useEffectEvent((tab: string) => {
    if (keyboard && byShortcut?.tab === tab) return takeKeyboard(false);
    setWanted({ tab });
    setByShortcut({ tab });
    takeKeyboard(true);
  });
  useEffect(() => followShortcuts((tab) => onShortcut(tab)), []);
  // Only once the island has closed, so that nothing jumps while it fades; the keyboard comes just after the press.
  useEffect(() => {
    if (keyboard || !byShortcut) return;
    const timer = setTimeout(() => setByShortcut(null), BY_SHORTCUT_MS);
    return () => clearTimeout(timer);
  }, [keyboard, byShortcut]);

  // Screen readers and capital letters go by it.
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useLayoutEffect(() => {
    traceMark("shape", shape);
    markFrame("frame", shape);
    markFrames("frames", shape, 800);
  }, [shape]);

  // The last capsule stays drawn while it fades out.
  const [last, setLast] = useState(events.current);
  if (events.current && events.current !== last) setLast(events.current);

  const { timers } = useTimers();
  const { notes, locked } = useNotes();
  // The older notes do not remind until their list has been read, so it does not wait for the Notes tab.
  const isOpen = shape === "open";
  useEffect(() => {
    if (isOpen && locked) actOnNotes({ do: "look" });
  }, [isOpen, locked]);
  const music = useMusic();
  const trace = traceOf(events, timers, musicTrace(music, Date.now()), settings.eventsOff, notes, runningOf(useClaude().sessions), useGithub().runs);
  const sound = trace?.kind === "music" ? trace : null;
  const mark = trace && describeTrace(trace);
  // Without a trace, the processor and the memory can stand in the date's place, or else the temperature.
  const load = usePartOfSystem(({ choices, points }) => {
    const point = choices.inNotch && points.at(-1);
    return point ? `${percent(point.processor)} ${percent(point.memory)}` : null;
  });
  const busy = mark ? null : load;
  const { places, choices } = useWeather();
  const outside = (!mark && !busy && choices.inNotch && places[0]?.forecast?.now) || null;

  return (
    <div className="islands" data-shape={shape}>
      <main
        className="island"
        data-shape={shape}
        style={{ "--w": `${width}px`, "--h": `${height}px`, "--r": `${radius}px` } as CSSProperties}
        onPointerEnter={() => onPointer("island")}
        onPointerLeave={() => onPointer(null)}
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget) traceMark("grown", `${shape} ${event.propertyName}`);
        }}
        onPointerDown={(event) => {
          if ((event.target as Element).closest(TEXT_FIELDS)) takeKeyboard(true);
        }}
      >
        <div className="body">
          <div className="closed" ref={closed} data-tone={mark?.tone} data-weather={outside ? "" : undefined} data-load={busy ? "" : undefined} aria-hidden={shape !== "idle"}>
            {sound && <Cover />}
            {mark && !sound && (mark.timer ? <Ring timer={mark.timer} /> : <Icon name={mark.icon} />)}
            {busy && <Icon name="pulse" />}
            {outside && <WeatherIcon name={iconOf(outside.code, outside.day)} />}
            {mark?.count === undefined && mark?.since === undefined && <time dateTime={now.toISOString()}>{clockTime(now, language, settings.hour12)}</time>}
            {mark?.count !== undefined && <span className="count">{mark.count}</span>}
            {mark?.since !== undefined && (
              <span className="count">
                <Since at={mark.since} />
              </span>
            )}
            {mark?.timer && !mark.label && (
              <strong>
                <Left timer={mark.timer} />
              </strong>
            )}
            {mark?.label && <strong>{mark.label}</strong>}
            {sound && <Sound playing={sound.playing} seen={shape === "idle"} />}
            {busy && <span>{busy}</span>}
            {outside && <span>{degrees(outside.temperature, choices.fahrenheit)}</span>}
            {!mark && !busy && !outside && settings.showDate && <span>{clockDay(now, language)}</span>}
          </div>
          <div className="capsule" ref={capsule} role="status" onClick={openCapsule}>
            {last && <Capsule key={last.id} told={last} seen={shape === "capsule"} onAnswer={onAnswer} onButtons={onButtons} />}
          </div>
          <OpenIsland
            open={isOpen}
            keyboard={keyboard}
            now={now}
            wanted={wanted}
            byShortcut={byShortcut}
            missed={events.missed}
            onClearMissed={clearMissed}
            onEscape={giveKeyboardBack}
            onView={onView}
          />
        </div>
      </main>
      <SideIsland
        shape={shape}
        widths={widths}
        side={side}
        onPointer={(inside) => onPointer(inside ? "side" : null)}
        onPress={() => {
          setWanted({ tab: "sound" });
          openNow();
        }}
      />
    </div>
  );
}
