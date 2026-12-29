import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockAt } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { MOST_PRESETS, MOST_TIMERS, type FocusSetup, type Preset, type Timers } from "../../timers/state.ts";
import { act } from "../../timers/store.ts";
import { digits, span } from "../../timers/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Info } from "./parts.tsx";
import { Ruler } from "./Ruler.tsx";
import { ROUNDS, scaleForSetting } from "./ruler.ts";
import { isTooLong, readTime } from "../../timers/typed.ts";

const MINUTE = 60_000;
/** The setup is kept once the ruler has rested this long, not at every line it passes. */
const KEEP_AFTER_MS = 400;
const LONGEST_NAME = 24;

interface Props {
  timers: Timers;
  mode: "timer" | "focus";
  minutes: number;
  onMinutes: (minutes: number) => void;
  /** Something was started: show it. */
  onStart: () => void;
  /** The mode picker, with the other timers under it. */
  children: ReactNode;
}

/** The focus setup as the ruler shows it, and as it is kept a moment later. */
function useSetup(kept: FocusSetup): [FocusSetup, (setup: FocusSetup) => void, () => void] {
  const [changed, setChanged] = useState<FocusSetup | null>(null);
  const keep = useEffectEvent(() => {
    if (changed) act({ do: "set-focus", setup: changed });
  });
  useEffect(() => {
    if (!changed) return;
    const later = setTimeout(keep, KEEP_AFTER_MS);
    return () => clearTimeout(later);
  }, [changed]);
  // The island may close before that.
  useEffect(() => () => keep(), []);
  return [changed ?? kept, setChanged, () => changed && act({ do: "set-focus", setup: changed })];
}

export function Setting({ timers, mode, minutes, onMinutes, onStart, children }: Props) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const [setup, setSetup, keepSetup] = useSetup(timers.focus);
  const [part, setPart] = useState<keyof FocusSetup>("focus");
  const [typed, setTyped] = useState<string | null>(null);
  const [naming, setNaming] = useState<string | null>(null);

  const focus = mode === "focus";
  const rounds = focus && part === "rounds";
  const rest = focus && (part === "shortBreak" || part === "longBreak");
  const value = focus ? setup[part] : minutes;
  const change = (next: number) => (focus ? setSetup({ ...setup, [part]: next }) : onMinutes(next));
  const full = timers.timers.length >= MOST_TIMERS && !timers.timers.some((timer) => timer.run.state === "over" && !timer.focus);

  const read = typed ? readTime(typed, new Date()) : null;
  const long = read !== null && isTooLong(read);
  const wrong = typed !== null && (typed.trim() !== "" && read === null ? "notUnderstood" : long ? "tooLong" : null);

  const start = (length = value * MINUTE, name: string | null = null) => {
    if (full) return;
    if (focus) {
      keepSetup();
      act({ do: "start-focus" });
    } else act({ do: "start", name, length });
    onStart();
  };

  const type = (text: string) => {
    setTyped(text);
    const length = readTime(text, new Date());
    if (length !== null && !isTooLong(length)) change(Math.max(1, Math.round(length / MINUTE)));
  };

  return (
    <>
      <div className="top">
        {rounds ? (
          <output className="number">{t("timer.rounds", { count: value })}</output>
        ) : (
          <input
            className="number"
            data-tone={rest ? "success" : undefined}
            aria-label={t("timer.field")}
            spellCheck={false}
            autoComplete="off"
            placeholder={digits(value * 60)}
            value={typed ?? digits(value * 60)}
            onFocus={(event) => {
              setTyped("");
              event.currentTarget.select();
            }}
            onBlur={() => setTyped(null)}
            onChange={(event) => type(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || wrong) return;
              event.currentTarget.blur();
              // Read again: "until 21.30" is a little nearer than when it was typed.
              start(readTime(typed ?? "", new Date()) ?? undefined);
            }}
          />
        )}
        {typed === null ? (
          children
        ) : (
          <Info
            title={
              wrong
                ? t(`timer.${wrong}`)
                : t("timer.ends", { time: clockAt(new Date(Date.now() + (read ?? value * MINUTE)), language, hour12) })
            }
            detail={wrong ? t(wrong === "tooLong" ? "timer.tooLongDetail" : "timer.example") : t("timer.enterStarts")}
          />
        )}
      </div>

      <Ruler
        scale={rounds ? ROUNDS : scaleForSetting(value)}
        tone={rest ? "success" : "progress"}
        value={value}
        valueText={rounds ? t("timer.rounds", { count: value }) : span(value * MINUTE)}
        onChange={change}
      />

      <div className="bottom">
        {focus ? (
          <SetupChips setup={setup} part={part} onPart={setPart} />
        ) : naming !== null ? (
          <NewPreset minutes={minutes} name={naming} onName={setNaming} />
        ) : (
          <Presets presets={timers.presets} disabled={full} onStart={(preset) => start(preset.minutes * MINUTE, preset.name)} onAdd={() => setNaming("")} />
        )}
        <div className="controls">
          <SoundButton on={timers.sound} />
          {/* A press takes the focus from the number before it is a click, so the ruler's time is what starts. */}
          <Button primary icon="play" disabled={full} onClick={() => start()}>
            {t("timer.start")}
          </Button>
        </div>
      </div>
    </>
  );
}

export function SoundButton({ on }: { on: boolean }) {
  useLanguage();
  return <IconButton icon={on ? "sound" : "sound-off"} label={t(on ? "timer.soundOff" : "timer.soundOn")} onClick={() => act({ do: "set-sound", on: !on })} />;
}

function SetupChips({ setup, part, onPart }: { setup: FocusSetup; part: keyof FocusSetup; onPart: (part: keyof FocusSetup) => void }) {
  useLanguage();
  const named = (name: string, minutes: number) => t("timer.named", { name, length: span(minutes * MINUTE) });
  const chips: [keyof FocusSetup, string][] = [
    ["focus", named(t("timer.modes.focus"), setup.focus)],
    ["shortBreak", named(t("timer.break"), setup.shortBreak)],
    ["longBreak", named(t("timer.longBreak"), setup.longBreak)],
    ["rounds", t("timer.rounds", { count: setup.rounds })],
  ];
  return (
    <div className="chips">
      {chips.map(([name, label]) => (
        <button
          key={name}
          type="button"
          className="chip"
          aria-pressed={name === part}
          data-tone={name === "shortBreak" || name === "longBreak" ? "success" : "progress"}
          onClick={() => onPart(name)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

interface PresetsProps {
  presets: Preset[];
  disabled: boolean;
  onStart: (preset: Preset) => void;
  onAdd: () => void;
}

function Presets({ presets, disabled, onStart, onAdd }: PresetsProps) {
  useLanguage();
  /** The one that asks whether to delete it. */
  const [asking, setAsking] = useState<number | null>(null);
  useEffect(() => {
    if (asking === null) return;
    const elsewhere = (event: globalThis.PointerEvent) => {
      if (!(event.target as Element).closest("[data-tone='error']")) setAsking(null);
    };
    window.addEventListener("pointerdown", elsewhere);
    return () => {
      window.removeEventListener("pointerdown", elsewhere);
      setAsking(null);
    };
  }, [asking]);

  return (
    <div className="chips">
      {presets.map((preset) => {
        const { id, name, minutes } = preset;
        const length = span(minutes * MINUTE);
        const deleting = id === asking;
        return (
          <button
            key={id}
            type="button"
            className="chip"
            data-tone={deleting ? "error" : undefined}
            disabled={disabled && !deleting}
            onClick={() => (deleting ? act({ do: "delete-preset", id }) : onStart(preset))}
            onContextMenu={(event) => {
              event.preventDefault();
              setAsking(id);
            }}
            onKeyDown={(event) => event.key === "Delete" && setAsking(id)}
          >
            {deleting ? t("timer.delete") : name ? t("timer.named", { name, length }) : length}
          </button>
        );
      })}
      {presets.length < MOST_PRESETS && <IconButton icon="plus" label={t("timer.addPreset")} onClick={onAdd} />}
    </div>
  );
}

function NewPreset({ minutes, name, onName }: { minutes: number; name: string; onName: (name: string | null) => void }) {
  useLanguage();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <form
      className="chips"
      onSubmit={(event) => {
        event.preventDefault();
        act({ do: "save-preset", name: name.trim() || null, minutes });
        onName(null);
      }}
    >
      <input
        ref={field}
        className="name"
        placeholder={t("timer.presetName")}
        aria-label={t("timer.presetName")}
        maxLength={LONGEST_NAME}
        spellCheck={false}
        autoComplete="off"
        value={name}
        onChange={(event) => onName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          // Leaves only this; the next one closes the island.
          event.stopPropagation();
          onName(null);
        }}
      />
      <span className="chip" data-tone="progress">
        {span(minutes * MINUTE)}
      </span>
      <Button type="submit">{t("timer.save")}</Button>
    </form>
  );
}
