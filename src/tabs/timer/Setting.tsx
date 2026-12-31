import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { TIMER } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockAt } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { MOST_PRESETS, type FocusSetup, type Preset } from "../../timers/state.ts";
import { act } from "../../timers/store.ts";
import { span } from "../../timers/text.ts";
import { isTooLong, readTime } from "../../timers/typed.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { ChipText } from "../../ui/ChipText.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import { Info, SoundButton } from "./parts.tsx";

const MINUTE = 60_000;
/** The setup is kept once the ruler has rested this long, not at every line it passes. */
const KEEP_AFTER_MS = 400;
const LONGEST_NAME = 24;
/** The words of a kept time, in letters, that are always shown whole: only longer ones make room for the others. */
const SHORT = 12;

/** The focus setup as the ruler shows it, and as it is kept a moment later. */
export function useSetup(kept: FocusSetup): [FocusSetup, (setup: FocusSetup) => void, () => void] {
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

/** What a typed time comes to, in milliseconds, and what is wrong with it. */
export function readTyped(typed: string | null): { read: number | null; wrong: "notUnderstood" | "tooLong" | null } {
  const read = typed ? readTime(typed, new Date()) : null;
  if (typed?.trim() && read === null) return { read, wrong: "notUnderstood" };
  return { read, wrong: read !== null && isTooLong(read) ? "tooLong" : null };
}

/** While a time is typed: when it would end. `length`: of the ruler, as long as nothing is typed. */
export function TypedInfo({ typed, length }: { typed: string; length: number }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const { read, wrong } = readTyped(typed);
  if (wrong) return <Info title={t(`timer.${wrong}`)} detail={t(wrong === "tooLong" ? "timer.tooLongDetail" : "timer.example")} />;
  return <Info title={t("timer.ends", { time: clockAt(new Date(Date.now() + (read ?? length)), language, hour12) })} detail={t("timer.enterStarts")} />;
}

/** The buttons where a time is set. */
export function SettingControls({ sound, disabled, onSettings, onStart }: { sound: boolean; disabled: boolean; onSettings: () => void; onStart: () => void }) {
  useLanguage();
  return (
    <div className="controls">
      <IconButton icon="settings" label={t("timer.settings.title")} onClick={onSettings} />
      <SoundButton on={sound} />
      {/* A press takes the focus from the number before it is a click, so the ruler's time is what starts. */}
      <Button primary icon="play" disabled={disabled} onClick={onStart}>
        {t("timer.start")}
      </Button>
    </div>
  );
}

export function SetupChips({ setup, part, onPart }: { setup: FocusSetup; part: keyof FocusSetup; onPart: (part: keyof FocusSetup) => void }) {
  useLanguage();
  const named = (name: string, minutes: number) => t("timer.named", { name, length: span(minutes * MINUTE) });
  const chips: [keyof FocusSetup, string][] = [
    ["focus", named(t("timer.modes.focus"), setup.focus)],
    ["shortBreak", named(t("timer.break"), setup.shortBreak)],
    ["longBreak", named(t("timer.longBreakShort"), setup.longBreak)],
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
  /** Of the ruler, which can be kept. */
  minutes: number;
  disabled: boolean;
  onStart: (preset: Preset) => void;
  isQuiet: () => boolean;
}

/** The kept times. The field for the name of a new one opens from the plus, over them. */
export function Presets({ presets, minutes, disabled, onStart, isQuiet }: PresetsProps) {
  useLanguage();
  /** The one that asks whether to delete it. */
  const [asking, setAsking] = useState<number | null>(null);
  /** What is typed as a name, and where the plus was. */
  const [naming, setNaming] = useState<{ name: string; from: number } | null>(null);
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

  // The chips follow the edge of one that asks; those of a longer or shorter list take their places with the spring.
  const last = useRef(presets);
  const { widthMs, curve } = TIMER.ask;
  const [cards, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>("presets", {
    fromNone: true,
    glide: last.current.length === presets.length ? { ms: widthMs, curve } : undefined,
    isQuiet,
  });
  useLayoutEffect(() => {
    last.current = presets;
  }, [presets]);
  const form = useComes<HTMLFormElement>(TIMER.form, isQuiet);

  return (
    <div className="presets">
      <div className="chips" data-under={naming !== null || undefined} inert={naming !== null} ref={cards}>
        {presets.map((preset) => {
          const { id, name, minutes } = preset;
          const length = span(minutes * MINUTE);
          const deleting = id === asking;
          const text = deleting ? t("timer.delete") : name ? t("timer.named", { name, length }) : length;
          return (
            <button
              key={id}
              type="button"
              className="chip"
              data-key={id}
              data-tone={deleting ? "error" : undefined}
              data-short={text.length <= SHORT || undefined}
              disabled={disabled && !deleting}
              onClick={() => (deleting ? act({ do: "delete-preset", id }) : onStart(preset))}
              onContextMenu={(event) => {
                event.preventDefault();
                setAsking(id);
              }}
              onKeyDown={(event) => event.key === "Delete" && setAsking(id)}
            >
              <ChipText text={text} timing={TIMER.ask} alone />
            </button>
          );
        })}
        {presets.length < MOST_PRESETS && (
          <IconButton icon="plus" label={t("timer.addPreset")} data-key="plus" onClick={({ currentTarget }) => setNaming({ name: "", from: currentTarget.offsetLeft })} />
        )}
      </div>
      <div className="gone" ref={gone} inert aria-hidden />
      {naming && (
        <form
          className="chips"
          ref={form}
          onSubmit={(event) => {
            event.preventDefault();
            act({ do: "save-preset", name: naming.name.trim() || null, minutes });
            setNaming(null);
          }}
        >
          <NameField name={naming.name} from={naming.from} onName={(name) => setNaming({ ...naming, name })} onLeave={() => setNaming(null)} />
          <span className="chip" data-tone="progress">
            {span(minutes * MINUTE)}
          </span>
          <Button type="submit">{t("timer.save")}</Button>
        </form>
      )}
    </div>
  );
}

interface NameFieldProps {
  name: string;
  /** Where the plus was that it opens from. */
  from: number;
  onName: (name: string) => void;
  onLeave: () => void;
}

function NameField({ name, from, onName, onLeave }: NameFieldProps) {
  useLanguage();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element || isStill()) return;
    const { ms, partMs, waitMs, step } = TIMER.field;
    const [width, small] = [element.offsetWidth, element.offsetHeight];
    const opening = [
      element.animate(
        {
          width: [`${small}px`, `${width}px`],
          // What stands beside it does not wait for its width.
          marginInlineEnd: [`${width - small}px`, "0px"],
          translate: [`${from}px`, "0px"],
          borderRadius: [`${small / 2}px`, getComputedStyle(element).borderRadius],
        },
        { duration: ms, easing: curve("--motion-timer-curve") },
      ),
    ];
    for (let part = element.nextElementSibling; part; part = part.nextElementSibling)
      opening.push(part.animate({ opacity: [0, 1], translate: [step, "0px"] }, { duration: partMs, delay: waitMs, easing: "ease-out", fill: "backwards" }));
    return () => opening.forEach((part) => part.cancel());
  }, []);
  return (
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
        onLeave();
      }}
    />
  );
}
