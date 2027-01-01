import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as KeyPress } from "react";
import { flushSync } from "react-dom";
import { SEARCH, SWAP, WORDS } from "../../assets/theme/island.ts";
import { useCalendars } from "../../calendar/store.ts";
import { useClipboard } from "../../clipboard/store.ts";
import { useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { useNotes } from "../../notes/store.ts";
import { answerOf } from "../../search/answer.ts";
import { FILTERS, type Filter } from "../../search/rank.ts";
import { act, useBrightness, useSearch } from "../../search/store.ts";
import { useSettings } from "../../settings.ts";
import { ChangeShortcut } from "../../shortcuts/ChangeShortcut.tsx";
import { useByShortcut } from "../../shortcuts/store.ts";
import { useSound } from "../../sound/store.ts";
import { useTimers } from "../../timers/store.ts";
import { Button } from "../../ui/Button.tsx";
import { isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { useOpenTab } from "../open.ts";
import { Card, Question } from "./Card.tsx";
import { Empty } from "./Empty.tsx";
import { FieldWords } from "./FieldWords.tsx";
import { Ground } from "./Ground.tsx";
import { listFor } from "./list.ts";
import { hop } from "./moves.ts";
import { AnIcon, ReadingDetail, TickIcon } from "./parts.tsx";
import { Rows } from "./Rows.tsx";
import { addNote, webOf, type AnyIcon, type Around, type Shown, type Shows } from "./shown.ts";
import { useResults } from "./useResults.ts";

const ICON_OF_FILTER: Record<(typeof FILTERS)[number], AnyIcon> = {
  app: { ui: "grid" },
  file: { ui: "file" },
  note: { tab: "notes" },
  copy: { tab: "clipboard" },
  event: { ui: "calendar" },
};

const MOST_LETTERS = 200;
/** How long it says what was done. */
const NOTICE_MS = 5000;
/** How long the rates of the day are waited for before it says that they need the internet. */
const RATES_MS = 6000;

/** The key of the note that is added when nothing is found. */
const NOTE_THIS = "note this";

/** What was pressed, with the list as it was then: a note that is done is no longer found, and one that was added is. */
interface Pressed {
  key: string;
  other: boolean;
  all: Shown[];
  /** Once it is done: how that is seen. */
  shows?: Shows;
}

/** Another one takes the place of the card; within an answer only its digits change. */
function lookOf({ key, answer, icon }: Shown): string {
  if (key !== "answer") return key;
  return answer === undefined ? `${key} ${"ui" in icon ? icon.ui : icon.tab}` : key;
}

/** One field for everything: what fits best is a card, what else fits stands beside it. */
export function SearchPanel() {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const now = useNow();
  const search = useSearch();
  const { notes, tags } = useNotes();
  const { copies } = useClipboard();
  const calendars = useCalendars();
  const { accounts } = useGoogle();
  const sound = useSound();
  const timers = useTimers();
  const openTab = useOpenTab();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);

  const [text, setText] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  /** The place in the list; every change of what is looked for begins with the card again. */
  const [chosen, setChosen] = useState(0);
  /** The question is asked for a text; taken back, it is still known how the card came back. */
  const [asking, setAsking] = useState<{ text: string; open: boolean } | null>(null);
  const [pressed, setPressed] = useState<Pressed | null>(null);
  const [said, setSaid] = useState<{ said: string } | null>(null);
  const [shortcut, setShortcut] = useState(false);
  const [noRates, setNoRates] = useState(false);

  const settled = useResults(text, filter, search.reading);
  const answer = settled.filter === "all" ? answerOf(settled.text, now, language) : null;
  const brightness = useBrightness(answer?.is === "command" && answer.command.what === "brightness");

  const isQuiet = useJustShown();
  const beside = useComes<HTMLElement>(SEARCH.said, isQuiet);
  const tab = useRef<HTMLDivElement>(null);

  /** What was done is seen for a moment before the field is emptied. */
  const ending = useRef<{ timer: ReturnType<typeof setTimeout>; end: () => void } | null>(null);
  const endNow = () => {
    if (!ending.current) return;
    clearTimeout(ending.current.timer);
    ending.current.end();
  };

  const toField = () => field.current?.focus();
  const around: Around = {
    typed: settled.text,
    now,
    language,
    hour12,
    tags,
    calendars,
    accounts,
    sound,
    timers,
    rates: search.rates,
    noRates,
    brightness,
    openTab,
    done: (said, shows) => {
      const end = () => {
        ending.current = null;
        setPressed(null);
        setText("");
        setChosen(0);
        setSaid(said ? { said } : null);
      };
      endNow();
      if (shows && !isStill()) {
        setPressed((pressed) => pressed && { ...pressed, shows });
        ending.current = { timer: setTimeout(end, shows === "hop" ? SEARCH.hop.ms : SEARCH.doneMs), end };
      } else end();
      toField();
    },
    failed: (said) => {
      setPressed(null);
      setSaid({ said });
    },
  };
  // Emptied, it does not wait for an answer.
  const empty = !text.trim() || !settled.text.trim();
  const reading = search.reading !== null;
  const all = pressed && !empty ? pressed.all : empty ? [] : listFor(settled.filter, settled.results, { notes, copies, reading }, around);
  const at = Math.max(0, Math.min(chosen, all.length - 1));
  const [best, ...rows] = all;
  const asked = asking?.text === settled.text && best?.asks !== undefined;
  const asks = asked && asking.open ? best.asks : undefined;
  const last = settled.filter === "all" && rows.length ? rows.pop() : undefined;

  // The apps of the Start menu and what was opened last may be others by now.
  useEffect(() => act({ do: "look" }), []);
  // An unanswered question does not wait behind another tab, and neither does what was just done.
  const onHide = useEffectEvent(() => {
    endNow();
    setAsking(null);
  });
  useEffect(() => () => onHide(), []);

  const opened = pressed?.shows === "hop" ? pressed.key : null;
  useLayoutEffect(() => {
    if (opened === null) return;
    const row = tab.current?.querySelector(`.stage > :not([inert]) > [data-key="${CSS.escape(opened)}"]`);
    hop((row ?? tab.current?.querySelector(".best > :not([inert])"))?.querySelector(".tile") ?? null);
  }, [opened]);

  const money = answer?.is === "money";
  useEffect(() => {
    if (!money) return;
    act({ do: "rates" });
    const timer = setTimeout(() => setNoRates(true), RATES_MS);
    return () => {
      clearTimeout(timer);
      setNoRates(false);
    };
  }, [money]);

  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [said]);

  // Its shortcut begins a new search, with the old text to type over.
  const quick = useByShortcut("search");
  const [lastQuick, setLastQuick] = useState(quick);
  if (quick !== lastQuick) {
    setLastQuick(quick);
    if (quick) {
      setShortcut(false);
      setFilter("all");
      setChosen(0);
      setAsking(null);
      setSaid(null);
    }
  }
  useEffect(() => {
    if (quick) field.current?.select();
  }, [quick]);

  /** From where no icon is that could say so. */
  const toWeb = () => webOf({ ...around, done: () => around.done() }).main?.run();
  const run = (one: Shown | undefined, other = false) => {
    // It is being done already.
    if (pressed) return;
    if (!one) {
      // Nothing is found: Enter does what the light button does.
      if (!other && !empty) toWeb();
    } else if (!other && one.asks && one.main) setAsking({ text: settled.text, open: true });
    else {
      const step = other ? one.other : one.main;
      if (!step) return;
      setPressed({ key: one.key, other, all });
      step.run();
    }
  };

  /** An Enter pressed before what fits the last letter is here; it is for that, not for what still stands there. */
  const waiting = useRef<{ other: boolean } | null>(null);
  const isSettled = settled.text === text && settled.filter === filter;
  const runWaiting = useEffectEvent(() => {
    const waited = waiting.current;
    waiting.current = null;
    if (waited) run(all[at], waited.other);
  });
  useEffect(() => {
    if (isSettled) runWaiting();
  }, [isSettled, settled]);

  const pick = (next: Filter) => {
    endNow();
    setFilter(next);
    setChosen(0);
    toField();
  };
  const type = (next: string) => {
    if (ending.current) clearTimeout(ending.current.timer);
    ending.current = null;
    waiting.current = null;
    setPressed(null);
    setText(next);
    setChosen(0);
    setSaid(null);
  };
  /** The next key does not wait until what was done was seen: it finds the field empty. */
  const hurry = ({ key, repeat }: { key: string; repeat: boolean }) => {
    if (!ending.current || repeat || ["Control", "Shift", "Alt", "AltGraph", "Meta"].includes(key)) return false;
    flushSync(endNow);
    return true;
  };

  const onFieldKey = (event: KeyPress<HTMLInputElement>) => {
    const { key, ctrlKey, altKey, metaKey, shiftKey } = event;
    if (hurry(event) && key === "Enter") return event.preventDefault();
    if (event.nativeEvent.isComposing || altKey || metaKey) return;
    if (key === "Enter" && !event.repeat) {
      if (isSettled) run(all[at], ctrlKey);
      else waiting.current = { other: ctrlKey };
    } else if (ctrlKey) return;
    else if (key === "Tab" && !shiftKey) {
      const order: Filter[] = ["all", ...FILTERS];
      pick(order[(order.indexOf(filter) + 1) % order.length]);
    } else if (key === "ArrowDown" && empty) {
      event.currentTarget.closest(".search-tab")?.querySelector<HTMLElement>(".app, .recent")?.focus();
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      setChosen(Math.max(0, Math.min(all.length - 1, at + (key === "ArrowDown" ? 1 : -1))));
    } else return;
    event.preventDefault();
  };

  // Typing goes to the field from anywhere in the tab.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const { key, target } = event;
    const held = event.metaKey || ((event.ctrlKey || event.altKey) && !event.getModifierState("AltGraph"));
    if (shortcut || held || event.isComposing || key.length !== 1 || key === " " || (target as Element).matches?.("input, textarea")) return;
    event.preventDefault();
    setAsking(null);
    type(`${hurry(event) ? "" : text}${key}`.slice(0, MOST_LETTERS));
    toField();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const count = (search.reading ?? 0).toLocaleString(language);

  let screen;
  if (empty) screen = <Empty search={search} onUp={toField} onShortcut={() => setShortcut(true)} />;
  else if (!best)
    screen = (
      <div className="none">
        <strong>{t("search.none")}</strong>
        {reading && (
          <p>
            <ReadingDetail count={count} isQuiet={isQuiet} />
          </p>
        )}
        <span className="buttons">
          <Button
            onClick={() => {
              if (pressed) return;
              setPressed({ key: NOTE_THIS, other: true, all });
              addNote(around);
            }}
          >
            <TickIcon icon={{ tab: "notes" }} ticked={pressed?.key === NOTE_THIS && pressed.shows === "tick"} />
            {t("search.noteThis")}
          </Button>
          <Button primary icon="open" onClick={toWeb}>
            {t("search.searchWeb")}
          </Button>
        </span>
      </div>
    );
  else
    screen = (
      <div className="found" data-asks={asks && ""}>
        <Swap className="best" id={asks ? "question" : lookOf(best)} place={asks ? 1 : 0} step={SWAP.step} timing={asked ? SEARCH.ask : SEARCH.card} isQuiet={isQuiet}>
          {asks ? (
            <Question
              what={asks}
              onNo={() => {
                setAsking({ text: settled.text, open: false });
                toField();
              }}
              onYes={() => {
                setAsking(null);
                best.main?.run();
              }}
            />
          ) : (
            <Card
              shown={best}
              typed={settled.text}
              ticked={pressed?.shows === "tick" && pressed.key === best.key ? (pressed.other ? "other" : "main") : undefined}
              onPress={(other) => run(best, other)}
              isQuiet={isQuiet}
            />
          )}
        </Swap>
        <Rows
          id={id}
          rows={rows}
          last={last}
          typed={settled.text}
          filter={settled.filter}
          at={at}
          reading={reading && (settled.filter === "all" || settled.filter === "file") ? count : null}
          ticked={pressed?.shows === "tick" ? pressed.key : undefined}
          onPress={run}
          isQuiet={isQuiet}
        />
      </div>
    );

  const main = (
    <div className="search-tab" ref={tab}>
      <div className="field" data-asks-text>
        <label>
          <AnIcon icon={{ tab: "search" }} />
          <input
            ref={field}
            type="text"
            role="combobox"
            data-takes-focus
            spellCheck={false}
            autoComplete="off"
            maxLength={MOST_LETTERS}
            aria-label={t("tabs.search")}
            aria-placeholder={said?.said ?? t("search.hint")}
            aria-autocomplete="list"
            aria-expanded={rows.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={at > 0 ? `${id}-${at}` : undefined}
            value={text}
            onChange={(event) => type(event.target.value)}
            onKeyDown={onFieldKey}
          />
          <FieldWords text={text} words={said?.said ?? t("search.hint")} isQuiet={isQuiet} />
        </label>
        {said && text && (
          <small role="status" ref={beside}>
            {said.said}
          </small>
        )}
        <span className="filters" role="group" aria-label={t("search.filters.label")}>
          {FILTERS.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === filter}
              aria-label={t(`search.filters.${name}`)}
              title={t(`search.filters.${name}`)}
              onClick={() => pick(name === filter ? "all" : name)}
            >
              <AnIcon icon={ICON_OF_FILTER[name]} />
            </button>
          ))}
          <Ground at={filter === "all" ? null : FILTERS.indexOf(filter)} />
        </span>
      </div>
      <Swap className="screen" id={empty ? "usual" : best ? "found" : "none"} place={0} step={WORDS.step} timing={WORDS} isQuiet={isQuiet}>
        {screen}
      </Swap>
    </div>
  );
  return (
    <Swap className="search-stage" id={shortcut ? "shortcut" : "search"} place={shortcut ? 1 : 0} isQuiet={isQuiet}>
      {shortcut ? <ChangeShortcut name="search" onClose={() => setShortcut(false)} /> : main}
    </Swap>
  );
}
