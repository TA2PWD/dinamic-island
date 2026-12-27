import { useEffect, useEffectEvent, useState } from "react";
import type { Copy } from "../../clipboard/state.ts";
import { FILTERS, filtered, searched, type Filter } from "../../clipboard/state.ts";
import { act, ask, pasteCopy, useClipboard, useMissing } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { usePasteTarget, type Outcome } from "../../paste.ts";
import { ChangeShortcut } from "../../shortcuts/ChangeShortcut.tsx";
import { useByShortcut } from "../../shortcuts/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Locked } from "../../ui/Locked.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { useCameBack } from "../../ui/useCameBack.ts";
import { Cards } from "./Cards.tsx";
import { ClipboardSettings, SkipApps } from "./ClipboardSettings.tsx";
import { ImageText } from "./ImageText.tsx";

/** The cards that have a number. */
const NUMBERED = 8;
/** How long it says that a copy could only be put on the clipboard. */
const NOTICE_MS = 5000;

type View = { is: "list" | "settings" | "apps" | "shortcut" } | { is: "search"; text: string } | { is: "image"; id: number };

/** How many steps in from the cards each screen is: a deeper one comes from the right. The search has the same cards. */
const DEPTH = { list: 0, search: 0, settings: 1, image: 1, apps: 2, shortcut: 2 } as const;
/** What the row above the cards can be; a later one comes from the right. */
const LINES = ["quick", "filters", "paused", "locked", "deleted", "copied", "search"] as const;

export function ClipboardPanel() {
  useLanguage();
  const { copies, choices, deleted, locked } = useClipboard();
  const cameBack = useCameBack(locked);
  const [missing, lookForMissing] = useMissing(copies);
  const [view, setView] = useState<View>({ is: "list" });
  const [filter, setFilter] = useState<Filter>("all");
  /** The last paste only reached the clipboard. */
  const [onlyCopied, setOnlyCopied] = useState(false);

  const quick = useByShortcut("clipboard");
  const target = usePasteTarget(quick);
  const [lastQuick, setLastQuick] = useState(quick);
  if (quick !== lastQuick) {
    setLastQuick(quick);
    if (quick) {
      setView({ is: "list" });
      setFilter("all");
      setOnlyCopied(false);
    }
  }

  useEffect(() => {
    if (!onlyCopied) return;
    const timer = setTimeout(() => setOnlyCopied(false), NOTICE_MS);
    return () => {
      clearTimeout(timer);
      setOnlyCopied(false);
    };
  }, [onlyCopied]);

  // The other program may have closed the list since.
  useEffect(() => {
    if (locked) act({ do: "look" });
  }, [locked]);

  // A search ends with the tab going out of sight.
  useEffect(() => () => setView((view) => (view.is === "search" ? { is: "list" } : view)), []);

  const pasted = (outcome: Outcome) => {
    setOnlyCopied(outcome === "copied");
    if (outcome === "missing") lookForMissing();
  };
  const paste = ({ id }: Copy, plain = false) => {
    if (!missing.has(id)) void pasteCopy(id, plain).then(pasted);
  };
  const back = () => setView({ is: "list" });

  let shown: Copy[] = [];
  if (view.is === "list") shown = filtered(copies, filter);
  if (view.is === "search") shown = searched(copies, view.text);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const { key, target } = event;
    const typing = (target as Element).matches?.("input, textarea");
    const held = event.metaKey || ((event.ctrlKey || event.altKey) && !event.getModifierState("AltGraph"));
    if (view.is !== "list" || typing || held || event.isComposing || key.length !== 1 || key === " ") return;
    event.preventDefault();
    const number = Number(key);
    if (!quick || !(number >= 1 && number <= NUMBERED)) setView({ is: "search", text: key });
    else if (shown[number - 1] && !event.repeat) paste(shown[number - 1]);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  let line: (typeof LINES)[number] = "filters";
  let head = (
    <div className="line chips" role="group" aria-label={t("clipboard.filters.label")}>
      {FILTERS.map((name) => (
        <Button key={name} aria-pressed={name === filter} onClick={() => setFilter(name)}>
          {t(`clipboard.filters.${name}`)}
        </Button>
      ))}
    </div>
  );
  if (quick) {
    line = "quick";
    head = (
      <div className="line">
        <span className="say">
          <Icon name="open" />
          <strong>{target ? t("clipboard.target", { window: target }) : t("clipboard.noTarget")}</strong>
        </span>
        <small>{t("clipboard.keys")}</small>
      </div>
    );
  } else if (locked) {
    line = "locked";
    head = <Locked title={t("clipboard.locked")} look={() => ask({ do: "look" })} />;
  } else if (!choices.keep) {
    line = "paused";
    head = (
      <span className="say">
        <i data-tone="warning" />
        <strong>{t("clipboard.paused")}</strong>
        <Button primary icon="play" onClick={() => act({ do: "choose", choices: { ...choices, keep: true } })}>
          {t("clipboard.continue")}
        </Button>
      </span>
    );
  }
  if (deleted > 0) {
    line = "deleted";
    head = (
      <span className="say">
        <strong>{t(deleted === 1 ? "clipboard.deletedOne" : "clipboard.deletedMany", { count: deleted })}</strong>
        <Button primary onClick={() => act({ do: "undo" })}>
          {t("clipboard.undo")}
        </Button>
      </span>
    );
  }
  if (onlyCopied) {
    line = "copied";
    head = (
      <span className="say">
        <i data-tone="warning" />
        <strong>{t("clipboard.onlyCopied")}</strong>
      </span>
    );
  }

  if (view.is === "search") {
    line = "search";
    head = (
      <div className="line">
        <label className="search">
          <Icon name="search" />
          <input
            autoFocus
            type="text"
            spellCheck={false}
            maxLength={100}
            aria-label={t("clipboard.search")}
            value={view.text}
            onFocus={({ currentTarget }) => currentTarget.setSelectionRange(view.text.length, view.text.length)}
            onChange={(event) => setView({ is: "search", text: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Enter" && shown[0]) paste(shown[0]);
              if (event.key !== "ArrowDown") return;
              event.preventDefault();
              event.currentTarget.closest(".clipboard")?.querySelector<HTMLElement>(".copy")?.focus();
            }}
          />
        </label>
        <IconButton icon="close" label={t("clipboard.closeSearch")} onClick={back} />
      </div>
    );
  }

  let nothing = null;
  if (!shown.length) {
    if (view.is === "search") nothing = <p>{t("clipboard.nothingFound")}</p>;
    else if (locked && !copies.length) nothing = <p>{t("clipboard.lockedEmpty")}</p>;
    else nothing = <strong>{t(copies.length ? "clipboard.noneHere" : "clipboard.empty")}</strong>;
  }
  const buttons = !quick && view.is === "list";

  let screen;
  switch (view.is) {
    case "image":
      screen = <ImageText id={view.id} onBack={back} onPasted={(outcome) => (back(), pasted(outcome))} />;
      break;
    case "settings":
      screen = <ClipboardSettings onBack={back} onApps={() => setView({ is: "apps" })} onShortcut={() => setView({ is: "shortcut" })} />;
      break;
    case "apps":
      screen = <SkipApps onBack={() => setView({ is: "settings" })} />;
      break;
    case "shortcut":
      screen = <ChangeShortcut name="clipboard" onClose={() => setView({ is: "settings" })} />;
      break;
    default:
      screen = (
        <>
          <header role="status">
            <Swap id={line} place={LINES.indexOf(line)}>
              {head}
            </Swap>
            {buttons && (
              <span className="right">
                <IconButton icon="search" label={t("clipboard.search")} data-asks-text onClick={() => setView({ is: "search", text: "" })} />
                <IconButton icon="settings" label={t("clipboard.settings.title")} onClick={() => setView({ is: "settings" })} />
              </span>
            )}
          </header>
          <div className="stage">
            <Cards
              list={view.is === "search" ? `search ${view.text}` : filter}
              copies={shown}
              missing={missing}
              numbered={quick && view.is === "list" ? NUMBERED : 0}
              first={quick !== null || view.is === "search"}
              back={cameBack}
              onPaste={paste}
              onPasted={pasted}
              onReadImage={(id) => setView({ is: "image", id })}
            />
            {nothing && (
              <div className="nothing">
                {nothing}
                {!copies.length && !locked && <p>{t("clipboard.emptyDetail")}</p>}
              </div>
            )}
          </div>
        </>
      );
  }
  const depth = DEPTH[view.is];
  return (
    <Swap id={depth ? view.is : "list"} place={depth} className="clipboard-tab">
      <div className="clipboard">{screen}</div>
    </Swap>
  );
}
