import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { CLIPBOARD } from "../../assets/theme/island.ts";
import type { Copy } from "../../clipboard/state.ts";
import { FILTERS, filtered, searched, type Filter } from "../../clipboard/state.ts";
import { act, ask, pasteCopy, useClipboard, useMissing } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { usePasteTarget, type Outcome } from "../../paste.ts";
import { ChangeShortcut } from "../../shortcuts/ChangeShortcut.tsx";
import { useByShortcut } from "../../shortcuts/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Locked } from "../../ui/Locked.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useCameBack } from "../../ui/useCameBack.ts";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { Cards } from "./Cards.tsx";
import { ClipboardSettings, SkipApps } from "./ClipboardSettings.tsx";
import { ImageText } from "./ImageText.tsx";
import { flightOf, type Flight } from "./flight.ts";
import { useSearchField } from "./useSearchField.ts";

/** The cards that have a number. */
const NUMBERED = 8;
/** How long it says that a copy could only be put on the clipboard. */
const NOTICE_MS = 5000;

type View = { is: "list" | "settings" | "apps" | "shortcut" } | { is: "search"; text: string } | { is: "image"; id: number; from: Flight | null };

/** How many steps in from the cards each screen is: a deeper one comes from the right. The search has the same cards. */
const DEPTH = { list: 0, search: 0, settings: 1, image: 1, apps: 2, shortcut: 2 } as const;
/** What the row above the cards can be; a later one comes from the right. */
const LINES = ["quick", "filters", "paused", "locked", "deleted", "copied", "search"] as const;

/** The yellow dot of a row that says something is not as usual. */
function Dot({ isQuiet }: { isQuiet: () => boolean }) {
  const dot = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (isQuiet() || isStill()) return;
    const { ms, waitMs } = CLIPBOARD.dot;
    dot.current?.animate({ scale: ["0.01", "1"] }, { duration: ms, delay: waitMs, easing: curve("--motion-spring"), fill: "backwards" });
  }, [isQuiet]);
  return <i data-tone="warning" ref={dot} />;
}

export function ClipboardPanel() {
  useLanguage();
  const { copies, choices, deleted, locked } = useClipboard();
  const cameBack = useCameBack(locked);
  const [missing, lookForMissing] = useMissing(copies);
  const [view, setView] = useState<View>({ is: "list" });
  const [filter, setFilter] = useState<Filter>("all");
  /** The last paste only reached the clipboard. */
  const [onlyCopied, setOnlyCopied] = useState(false);
  /** The card that was pasted just now. */
  const [done, setDone] = useState<{ id: number; time: number } | null>(null);
  /** All of the cards go, or come back. */
  const [inTurn, setInTurn] = useState(false);
  const isQuiet = useJustShown();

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

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(null), CLIPBOARD.pastedMs);
    return () => {
      clearTimeout(timer);
      setDone(null);
    };
  }, [done]);

  useEffect(() => {
    if (!inTurn) return;
    const timer = setTimeout(() => setInTurn(false), CLIPBOARD.turnMs);
    return () => {
      clearTimeout(timer);
      setInTurn(false);
    };
  }, [inTurn]);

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
    if (missing.has(id)) return;
    void pasteCopy(id, plain).then((outcome) => {
      if (outcome === "pasted") setDone({ id, time: performance.now() });
      pasted(outcome);
    });
  };
  const back = () => setView({ is: "list" });
  const allAtOnce = (action: "clear" | "undo") => {
    if (!isQuiet()) setInTurn(true);
    act({ do: action });
  };
  const clear = () => {
    // The list has the way back. It is seen before its cards go.
    back();
    setTimeout(() => allAtOnce("clear"), isStill() ? 0 : CLIPBOARD.clearMs);
  };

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
      <Ground timing={CLIPBOARD.ground} />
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
        <Dot isQuiet={isQuiet} />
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
        <Button primary onClick={() => allAtOnce("undo")}>
          {t("clipboard.undo")}
        </Button>
      </span>
    );
  }
  if (onlyCopied) {
    line = "copied";
    head = (
      <span className="say">
        <Dot isQuiet={isQuiet} />
        <strong>{t("clipboard.onlyCopied")}</strong>
      </span>
    );
  }

  const header = useSearchField(view.is === "search");
  let field = null;
  if (view.is === "search") {
    line = "search";
    head = <span />;
    field = (
      <div className="line searching">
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

  const nothing = useComes<HTMLDivElement>(CLIPBOARD.empty);
  let why: "nothingFound" | "lockedEmpty" | "noneHere" | "empty" | null = null;
  if (!shown.length) {
    if (view.is === "search") why = "nothingFound";
    else if (locked && !copies.length) why = "lockedEmpty";
    else why = copies.length ? "noneHere" : "empty";
  }
  const buttons = !quick && view.is === "list";

  let screen;
  switch (view.is) {
    case "image":
      screen = <ImageText id={view.id} from={view.from} onBack={back} onPasted={(outcome) => (back(), pasted(outcome))} />;
      break;
    case "settings":
      screen = <ClipboardSettings onBack={back} onClear={clear} onApps={() => setView({ is: "apps" })} onShortcut={() => setView({ is: "shortcut" })} />;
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
          <header role="status" ref={header}>
            <Swap id={line} place={LINES.indexOf(line)}>
              {head}
            </Swap>
            {field}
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
              inTurn={cameBack || inTurn}
              pasted={done}
              onPaste={paste}
              onPasted={pasted}
              onReadImage={(id, picture) => setView({ is: "image", id, from: flightOf(picture) })}
            />
            {why && (
              <div className="nothing" key={why} ref={nothing}>
                {why === "nothingFound" || why === "lockedEmpty" ? <p>{t(`clipboard.${why}`)}</p> : <strong>{t(`clipboard.${why}`)}</strong>}
                {why === "empty" ? <p>{t("clipboard.emptyDetail")}</p> : null}
              </div>
            )}
          </div>
        </>
      );
  }
  const depth = DEPTH[view.is];
  return (
    <div className="clipboard-stage">
      <Swap id={depth ? view.is : "list"} place={depth} className="clipboard-tab">
        <div className="clipboard">{screen}</div>
      </Swap>
    </div>
  );
}
