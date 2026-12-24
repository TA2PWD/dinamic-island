import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { act } from "../../notes/store.ts";
import { nearnessOf, timeOf, wallOf, type Colour, type Note, type Tag } from "../../notes/state.ts";
import { whenText } from "../../notes/text.ts";
import { useNow } from "../../island/useNow.ts";
import { useSettings } from "../../settings.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";

/** The colour of a tag; grey without one. */
export const Dot = ({ colour = "grey" }: { colour?: Colour }) => <i className="dot" data-colour={colour} aria-hidden />;

/** `Note Time` in Figma: a bell, the time, and a sign when it comes again. */
export function Time({ note }: { note: Note }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const now = wallOf(useNow());
  const at = timeOf(note);
  if (at === null) return null;
  const near = nearnessOf(note, now);
  return (
    <span className="time" data-near={near ?? undefined}>
      <Icon name="bell" />
      {whenText(at, now, language, hour12, near === "near")}
      {note.repeat && <Icon name="repeat" />}
    </span>
  );
}

/** `Note Checkbox` in Figma. */
export function Tick({ note, tag }: { note: Note; tag: Tag | undefined }) {
  useLanguage();
  const done = note.done !== null;
  return (
    <button
      type="button"
      role="checkbox"
      className="tick"
      data-colour={tag?.colour ?? "grey"}
      aria-checked={done}
      aria-label={t(done ? "notes.untick" : "notes.tick", { title: note.title })}
      onClick={() => act({ do: "tick", id: note.id, done: !done })}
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
