import { useEffect, useEffectEvent, useState } from "react";
import { t, useLanguage } from "../i18n/index.ts";
import { useSettings } from "../settings.ts";
import { Button } from "../ui/Button.tsx";
import { shortcutOf, spaced } from "./keys.ts";
import { changeShortcut, restShortcuts, type Refused, type ShortcutName } from "./store.ts";

interface Props {
  name: ShortcutName;
  onClose: () => void;
}

/** A screen of its own: the keys are written as they are pressed, and nothing changes before "Save". */
export function ChangeShortcut({ name, onClose }: Props) {
  useLanguage();
  const { shortcuts } = useSettings();
  const now = shortcuts[name];
  /** Empty: no shortcut at all. */
  const [keys, setKeys] = useState(now);
  const [refused, setRefused] = useState<Refused | null>(null);
  const other = (Object.keys(shortcuts) as ShortcutName[]).find((other) => other !== name && shortcuts[other] === keys);

  useEffect(() => {
    restShortcuts(true);
    return () => restShortcuts(false);
  }, []);

  const write = (next: string) => {
    setKeys(next);
    setRefused(null);
  };
  const save = (take = false) => {
    void changeShortcut(name, keys, take).then((refused) => (refused ? setRefused(refused) : onClose()));
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const { key } = event;
    const plain = !event.ctrlKey && !event.altKey && !event.metaKey;
    // Tab and Enter still walk over the buttons and press them.
    if (plain && (key === "Tab" || key === "Enter")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (key === "Escape") onClose();
    else if (plain && (key === "Delete" || key === "Backspace")) write("");
    // AltGr types letters, and Windows takes it for Ctrl+Alt.
    else if (!event.repeat && !event.getModifierState("AltGraph")) {
      const pressed = shortcutOf(event);
      if (pressed) write(pressed);
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    // Before the island's own keys, so that Escape only leaves this screen.
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, []);

  const shown = keys ? spaced(keys) : t("shortcuts.none");
  const taken = refused === "own" || refused === "other";
  const canTake = refused === "own";
  let detail = t("shortcuts.hint", { keys: now ? spaced(now) : t("shortcuts.none") });
  if (refused === "own" && other) detail = t("shortcuts.usedBy", { job: t(`shortcuts.names.${other}`) });
  if (refused === "other") detail = t("shortcuts.usedElsewhere");
  if (refused === "unreadable" || refused === "unwritten") detail = t("shortcuts.failed");

  return (
    <div className="change-shortcut">
      <header>
        <h2>{t(`shortcuts.titles.${name}`)}</h2>
        <Button onClick={onClose}>{t("shortcuts.cancel")}</Button>
        <Button primary disabled={keys === now || refused !== null} onClick={() => save()}>
          {t("shortcuts.save")}
        </Button>
      </header>
      {/* A press takes the keyboard, should typing have gone elsewhere meanwhile. */}
      <div className="keys" data-asks-text data-tone={taken ? "warning" : undefined} aria-live="polite">
        <span>{t(taken ? "shortcuts.taken" : "shortcuts.press")}</span>
        <strong>{shown}</strong>
        <p>{detail}</p>
        {canTake && (
          <span className="actions">
            <Button onClick={() => write(now)}>{t("shortcuts.another")}</Button>
            <Button primary onClick={() => save(true)}>
              {t(`shortcuts.give.${name}`)}
            </Button>
          </span>
        )}
      </div>
    </div>
  );
}
