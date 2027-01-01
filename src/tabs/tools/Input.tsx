import { useEffect, useId, useRef, useState } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { useComes } from "../../ui/useComes.ts";
import { LONGEST, TYPES, type Type } from "./read.ts";
import { Roll } from "./Roll.tsx";

interface Props {
  text: string;
  type: Type;
  placeholder: string;
  /** Said for a moment in place of the text. */
  notice: string | null;
  onChange: (text: string) => void;
  onTooLong: () => void;
  onPick: (type: Type) => void;
  /** The hint was pressed. */
  onPaste: () => void;
}

/** The copy of a list on its way out is not one of them. */
const ITEMS = '.types:not([inert]) [role="menuitemradio"]';

/** `Tool Input` in Figma: the text on one line, and what it was taken for. */
export function Input({ text, type, placeholder, notice, onChange, onTooLong, onPick, onPaste }: Props) {
  useLanguage();
  const [open, setOpen] = useState(false);
  const menu = useId();
  const box = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLButtonElement>(null);
  const isQuiet = useQuiet();
  const list = useComes<HTMLDivElement>(TOOLS.types, isQuiet);
  // A typed text is there at once: the field draws it, too.
  const said = useComes<HTMLSpanElement>(TOOLS.hint, () => isQuiet() || (!notice && text !== ""));

  // A press anywhere else closes the list, and so does the island when it closes.
  useEffect(() => {
    if (!open) return;
    const press = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", press);
    return () => window.removeEventListener("pointerdown", press);
  }, [open]);
  useEffect(() => () => setOpen(false), []);
  // The list has the keyboard while it is open.
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>(`${ITEMS}[aria-checked="true"]`)?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    label.current?.focus();
  }

  function onKey(event: React.KeyboardEvent) {
    const items = [...(box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 }[event.key];
    if (step) {
      event.preventDefault();
      items[items.indexOf(document.activeElement as HTMLElement) + step]?.focus();
    }
    if (event.key === "Escape") {
      // Only the list, not the island.
      event.stopPropagation();
      close();
    }
  }

  return (
    <div className="input" ref={box} data-filled={text ? "" : undefined}>
      <Icon name="copy" />
      <div className="field">
        {/* More than one line may be pasted, and an `input` would lose where they end. */}
        <textarea
          data-takes-focus
          rows={1}
          wrap="off"
          spellCheck={false}
          autoComplete="off"
          value={text}
          aria-label={t("tools.text")}
          onChange={({ target }) => (target.value.length > LONGEST ? onTooLong() : onChange(target.value))}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
        />
        <span key={notice ?? (text ? "text" : placeholder)} ref={said} aria-hidden data-notice={notice ? "" : undefined}>
          {notice ?? (text ? text.slice(0, 200).replace(/\s+/g, " ") : placeholder)}
        </span>
      </div>
      {/* One button, so that the hint can turn into the type. */}
      <button
        ref={label}
        type="button"
        className="type"
        aria-haspopup={text ? "menu" : undefined}
        aria-expanded={text ? open : undefined}
        aria-controls={text ? menu : undefined}
        title={t(text ? "tools.changeType" : "tools.paste")}
        onClick={() => (text ? setOpen(!open) : onPaste())}
      >
        <Roll>{text ? t(`tools.types.${type}`) : t("tools.keys")}</Roll>
      </button>
      {open && text && (
        <div className="types" ref={list} id={menu} role="menu" aria-label={t("tools.changeType")} onKeyDown={onKey}>
          {TYPES.map((one) => (
            <button
              key={one}
              type="button"
              role="menuitemradio"
              aria-checked={one === type}
              onClick={() => {
                onPick(one);
                close();
              }}
            >
              {t(`tools.types.${one}`)}
              {one === type && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
