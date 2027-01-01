import { useLayoutEffect, useRef, type ReactNode } from "react";
import { NOTES } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { nearnessOf, timeOf, wallOf, type Colour, type Note, type Tag } from "../../notes/state.ts";
import { whenText } from "../../notes/text.ts";
import { useNow } from "../../island/useNow.ts";
import { useSettings } from "../../settings.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { useJustShown } from "../../ui/useJustShown.ts";

/** The colour of a tag; grey without one. */
export const Dot = ({ colour = "grey" }: { colour?: Colour }) => <i className="dot" data-colour={colour} aria-hidden />;

/** `Note Time` in Figma: a bell, the time, and a sign when it comes again. */
export function Time({ note }: { note: Note }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const now = wallOf(useNow());
  const isQuiet = useJustShown();
  const at = timeOf(note);
  if (at === null) return null;
  const near = nearnessOf(note, now);
  return (
    <span className="time" data-near={near ?? undefined}>
      <Icon name="bell" />
      <Digits text={whenText(at, now, language, hour12, near === "near")} timing={NOTES.digits} fromEnd isQuiet={isQuiet} />
      {note.repeat && <Icon name="repeat" />}
    </span>
  );
}

/** `Note Checkbox` in Figma. */
export function Tick({ title, done, tag, onTick }: { title: string; done: boolean; tag: Tag | undefined; onTick: () => void }) {
  useLanguage();
  const box = useRef<HTMLButtonElement>(null);
  const was = useRef(done);
  const isQuiet = useJustShown();
  // The tick is drawn from its first end.
  useLayoutEffect(() => {
    const before = was.current;
    was.current = done;
    if (!done || before || isStill() || isQuiet()) return;
    const { ms, waitMs } = NOTES.tick;
    const line = box.current?.querySelector("path");
    // A little more than it is long, or its round cap would stay as a dot.
    line?.animate({ strokeDasharray: ["14 28", "14 28"], strokeDashoffset: ["15", "0"] }, { duration: ms, delay: waitMs, easing: curve("--motion-notes-curve"), fill: "backwards" });
  }, [done]);
  return (
    <button
      ref={box}
      type="button"
      role="checkbox"
      className="tick"
      data-colour={tag?.colour ?? "grey"}
      aria-checked={done}
      aria-label={t(done ? "notes.untick" : "notes.tick", { title })}
      onClick={onTick}
    >
      {done && <Icon name="check" />}
    </button>
  );
}

/** The top row of a screen inside the tab. */
export function ScreenHead({ title, onBack, children }: { title: ReactNode; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("notes.back")} onClick={onBack} />
      {typeof title === "string" ? <h2>{title}</h2> : title}
      {children && <span className="right">{children}</span>}
    </header>
  );
}
