import { useEffect, useEffectEvent, useId, useRef, useState, type KeyboardEvent as KeyPress } from "react";
import { SEARCH, WORDS } from "../../assets/theme/island.ts";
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
import { Swap } from "../../ui/Swap.tsx";
import { useOpenTab } from "../open.ts";
import { Card, Question } from "./Card.tsx";
import { Empty } from "./Empty.tsx";
import { Ground } from "./Ground.tsx";
import { listFor } from "./list.ts";
import { AnIcon } from "./parts.tsx";
import { Rows } from "./Rows.tsx";
import { addNote, webOf, type AnyIcon, type Around, type Shown } from "./shown.ts";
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
  const [asking, setAsking] = useState<{ text: string } | null>(null);
  const [said, setSaid] = useState<{ said: string } | null>(null);
  const [shortcut, setShortcut] = useState(false);
  const [noRates, setNoRates] = useState(false);

  const settled = useResults(text, filter, search.reading);
  const answer = settled.filter === "all" ? answerOf(settled.text, now, language) : null;
  const brightness = useBrightness(answer?.is === "command" && answer.command.what === "brightness");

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
    done: (said) => {
      setText("");
      setChosen(0);
      setSaid(said ? { said } : null);
      toField();
    },
    failed: (said) => setSaid({ said }),
  };
  // Emptied, it does not wait for an answer.
  const empty = !text.trim() || !settled.text.trim();
  const reading = search.reading !== null;
  const all = empty ? [] : listFor(settled.filter, settled.results, { notes, copies, reading }, around);
  const at = Math.max(0, Math.min(chosen, all.length - 1));
  const [best, ...rows] = all;
  const asks = asking?.text === settled.text ? best?.asks : undefined;
  const last = settled.filter === "all" && rows.length ? rows.pop() : undefined;

  // The apps of the Start menu and what was opened last may be others by now.
  useEffect(() => act({ do: "look" }), []);
  // An unanswered question does not wait behind another tab.
  useEffect(() => () => setAsking(null), []);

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

  const run = (one: Shown | undefined, other = false) => {
    if (!one) {
      // Nothing is found: Enter does what the light button does.
      if (!other && !empty) webOf(around).main?.run();
    } else if (other) one.other?.run();
    else if (one.asks && one.main) setAsking({ text: settled.text });
    else one.main?.run();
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
    setFilter(next);
    setChosen(0);
    toField();
  };
  const type = (next: string) => {
    waiting.current = null;
    setText(next);
    setChosen(0);
    setSaid(null);
  };

  const onFieldKey = (event: KeyPress<HTMLInputElement>) => {
    const { key, ctrlKey, altKey, metaKey, shiftKey } = event;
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
    type(`${text}${key}`.slice(0, MOST_LETTERS));
    toField();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  if (shortcut) return <ChangeShortcut name="search" onClose={() => setShortcut(false)} />;

  const count = (search.reading ?? 0).toLocaleString(language);

  let screen;
  if (empty) screen = <Empty search={search} onUp={toField} onShortcut={() => setShortcut(true)} />;
  else if (!best)
    screen = (
      <div className="none">
        <strong>{t("search.none")}</strong>
        {reading && <p>{t("search.readingDetail", { count })}</p>}
        <span className="buttons">
          <Button onClick={() => addNote(around)}>
            <AnIcon icon={{ tab: "notes" }} />
            {t("search.noteThis")}
          </Button>
          <Button primary icon="open" onClick={() => webOf(around).main?.run()}>
            {t("search.searchWeb")}
          </Button>
        </span>
      </div>
    );
  else
    screen = (
      <div className="found">
        <Swap className="best" id={asks ? "question" : best.key} place={0} step={0} timing={SEARCH.card}>
          {asks ? (
            <Question
              what={asks}
              onNo={() => {
                setAsking(null);
                toField();
              }}
              onYes={() => {
                setAsking(null);
                best.main?.run();
              }}
            />
          ) : (
            <Card shown={best} typed={settled.text} onMain={() => run(best)} />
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
        />
      </div>
    );

  return (
    <div className="search-tab">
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
            placeholder={said?.said ?? t("search.hint")}
            aria-label={t("tabs.search")}
            aria-autocomplete="list"
            aria-expanded={rows.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={at > 0 ? `${id}-${at}` : undefined}
            value={text}
            onChange={(event) => type(event.target.value)}
            onKeyDown={onFieldKey}
          />
        </label>
        {said && text && <small role="status">{said.said}</small>}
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
      <Swap className="screen" id={empty ? "usual" : best ? "found" : "none"} place={0} step={WORDS.step} timing={WORDS}>
        {screen}
      </Swap>
    </div>
  );
}
