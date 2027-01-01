/** Everything that can be found or asked for, as the large card and the rows draw it, with what Enter does. */

import { canJoin, firstChoice, startOf, whenOf, type Calendars, type Entry } from "../../calendar/state.ts";
import { act as actOnCalendar, saveEvent, showDay } from "../../calendar/store.ts";
import { readSentence } from "../../calendar/sentence.ts";
import { calendarName } from "../../calendar/text.ts";
import { endingOf, sizeText, type Copy } from "../../clipboard/state.ts";
import { act as actOnClipboard, pasteCopy } from "../../clipboard/store.ts";
import { age } from "../../events/describe.ts";
import type { Account } from "../../google/state.ts";
import { t, type Language } from "../../i18n/index.ts";
import { clockLongDay } from "../../island/clock.ts";
import { readNote, type NoteRead } from "../../notes/sentence.ts";
import { dateOf, timeOf, type Note, type Tag } from "../../notes/state.ts";
import { act as actOnNotes, saveNote } from "../../notes/store.ts";
import { repeatText } from "../../notes/text.ts";
import { wantNote } from "../../notes/wanted.ts";
import { pasteText, type Outcome } from "../../paste.ts";
import type { Answer } from "../../search/answer.ts";
import { asksFirst, levelOf, pageOf, type Command, type Power, type SettingsPage } from "../../search/commands.ts";
import { amountText, exchanged, moneyText, oneText } from "../../search/money.ts";
import { numberText, roughText } from "../../search/numbers.ts";
import type { Found } from "../../search/rank.ts";
import type { FoundApp, FoundFile, Rates } from "../../search/state.ts";
import { act } from "../../search/store.ts";
import { ago, capital, dayAgo, meetingOf, timerText, titled, whenOfEvent, whenText } from "../../search/text.ts";
import { shortOf } from "../../search/units.ts";
import { currentOf, type Sound } from "../../sound/state.ts";
import { act as actOnSound } from "../../sound/store.ts";
import { percent } from "../../sound/text.ts";
import { MOST_TIMERS, type Timers } from "../../timers/state.ts";
import { act as actOnTimers } from "../../timers/store.ts";
import type { IconName, TabIconName } from "../../ui/Icon.tsx";
import type { Tone } from "../../ui/tone.ts";

export type AnyIcon = { ui: IconName } | { tab: TabIconName };

export interface Step {
  text: string;
  icon?: AnyIcon;
  run: () => void;
}

export interface Shown {
  key: string;
  icon: AnyIcon;
  /** Of a row, when it is another one there. */
  rowIcon?: AnyIcon;
  tone: Tone;
  /** Instead of the icon: the letters of a file's ending, or the icon of an app. */
  ending?: string | null;
  app?: string;
  title: string;
  /** The typed letters are marked in the title. */
  marked?: boolean;
  /** Under the title in a row. */
  detail: string;
  /** Under the title in the card. */
  lines: string[];
  /** At the end of a row. */
  kind: string;
  /** The result of a question; the title is then what was asked. */
  answer?: string;
  /** What Enter does; `null` when it cannot be done now. */
  main: Step | null;
  /** What Ctrl+Enter does. */
  other?: Step | null;
  /** In a row, where the buttons cannot be seen, Enter does `other`: the more careful one. */
  careful?: boolean;
  /** It asks before it does it. */
  asks?: Exclude<Power, "lock">;
}

/** What the shown things are made from. */
export interface Around {
  typed: string;
  now: Date;
  language: Language;
  hour12: boolean;
  tags: readonly Tag[];
  calendars: Calendars;
  accounts: readonly Account[];
  sound: Sound;
  timers: Timers;
  rates: Rates | null;
  /** The rates were waited for long enough. */
  noRates: boolean;
  brightness: number | null | undefined;
  openTab: (id: string) => void;
  /** It is done: the field is emptied, and says so. With `shows` that is seen first at what was pressed. */
  done: (said?: string, shows?: Shows) => void;
  /** It could not be done: what was typed stays. */
  failed: (said: string) => void;
}

/** How it is seen that something is done: a tick at what was pressed, or the icon of what is opened going up once. */
export type Shows = "tick" | "hop";

const open = (run: () => void): Step => ({ text: t("search.open"), icon: { ui: "open" }, run });

function pasted(outcome: Outcome, { done, failed }: Around) {
  if (outcome === "missing") failed(t("search.said.missing"));
  else if (outcome === "copied") done(t("clipboard.onlyCopied"));
  else done();
}

function ofApp({ id, name, admin, last }: FoundApp, { now, language, done }: Around): Shown {
  const opened = last === null ? [] : [capital(t("search.opened", { when: dayAgo(last, now, language) }), language)];
  const doTo = (what: "open-app" | "run-as-administrator") => () => {
    act({ do: what, id });
    done(undefined, "hop");
  };
  return {
    key: `app ${id}`,
    icon: { ui: "grid" },
    tone: "neutral",
    app: id,
    title: name,
    marked: true,
    detail: opened[0] ?? t("search.kinds.app"),
    lines: [t("search.kinds.app"), ...opened],
    kind: t("search.kinds.app"),
    main: open(doTo("open-app")),
    other: admin ? { text: t("search.asAdministrator"), icon: { ui: "grid" }, run: doTo("run-as-administrator") } : null,
  };
}

function ofFile({ path, name, folder, within, changed, bytes, count }: FoundFile, { now, language, done }: Around): Shown {
  const ending = folder ? null : endingOf(path);
  const when = dayAgo(changed, now, language);
  const items = count === null ? null : t("search.items", { count });
  const doTo = (what: "open" | "show-in-folder") => () => {
    act({ do: what, path });
    done(undefined, "hop");
  };
  let tone: Tone = folder ? "warning" : "neutral";
  if (ending === "PDF") tone = "error";
  return {
    key: `file ${path}`,
    icon: { ui: folder ? "folder" : "file" },
    tone,
    ending,
    title: name,
    marked: true,
    detail: [within, folder ? items : when].filter(Boolean).join(", "),
    lines: [`${folder ? items : sizeText(bytes, language)}, ${when}`, within],
    kind: t(folder ? "search.kinds.folder" : "search.kinds.file"),
    main: open(doTo("open")),
    other: { text: t("search.showInFolder"), icon: { ui: "folder" }, run: doTo("show-in-folder") },
  };
}

function ofNote(note: Note, { now, language, hour12, tags, openTab, done }: Around): Shown {
  const tag = tags.find(({ id }) => id === note.tag)?.name;
  const at = timeOf(note);
  const time = at === null ? null : whenText(dateOf(at), now, language, hour12, { inside: Boolean(tag) });
  const [words] = note.text.trim().split("\n");
  const about = [tag, time].filter(Boolean).join(", ");
  const { length: files } = note.files;
  return {
    key: `note ${note.id}`,
    icon: { tab: "notes" },
    tone: "note",
    title: note.title,
    marked: true,
    detail: about || words || t("search.kinds.note"),
    lines: [about || t("search.kinds.note"), files ? t("search.files", { count: files }) : words],
    kind: t("search.kinds.note"),
    main: {
      text: t("search.done"),
      icon: { ui: "check" },
      run: () => {
        actOnNotes({ do: "tick", id: note.id, done: true });
        done(undefined, "tick");
      },
    },
    other: open(() => {
      wantNote(note.id);
      openTab("notes");
      done();
    }),
    careful: true,
  };
}

function ofEvent(event: Entry, { now, language, hour12, calendars, accounts, openTab, done }: Around): Shown {
  const when = whenOfEvent(event, now, language, hour12);
  const calendar = calendars.calendars.find(({ id }) => id === event.calendar);
  const show: Step = {
    text: t("search.showInCalendar"),
    icon: { ui: "calendar" },
    run: () => {
      showDay(new Date(Math.max(startOf(event.when), now.getTime())));
      openTab("calendar");
      done();
    },
  };
  const join: Step = {
    text: t("search.join"),
    icon: { ui: "open" },
    run: () => {
      actOnCalendar({ do: "join", id: event.id });
      done();
    },
  };
  return {
    key: `event ${event.id}`,
    icon: { ui: "calendar" },
    tone: "notification",
    title: event.title || t("search.untitled"),
    marked: true,
    detail: when,
    lines: [when, (event.link && meetingOf(event.link)) ?? (calendar ? calendarName(calendar, accounts) : "")],
    kind: t("search.kinds.event"),
    main: event.link ? join : show,
    other: event.link ? show : null,
    careful: !canJoin(event, now.getTime()),
  };
}

const ICON_OF_COPY: Record<Copy["kind"], IconName> = { text: "text", link: "link", colour: "text", image: "image", file: "file" };

function ofCopy(copy: Copy, around: Around): Shown {
  const { now, language } = around;
  const { id, kind, name, text, app, at } = copy;
  const paste = (plain: boolean) => () => void pasteCopy(id, plain).then((outcome) => pasted(outcome, around));
  const words = name || copy.title || text.trim().split(/\s*\n\s*/)[0] || t("search.image");
  const from = app?.name ?? t("search.kinds.copy");
  return {
    key: `copy ${id}`,
    icon: { ui: ICON_OF_COPY[kind] },
    rowIcon: { tab: "clipboard" },
    tone: "neutral",
    title: words,
    marked: true,
    detail: `${from}, ${age(now.getTime() - at)}`,
    lines: [from, capital(ago(at, now, language), language)],
    kind: t("search.kinds.copy"),
    main: { text: t("search.paste"), icon: { ui: "copy" }, run: paste(false) },
    other: kind === "text" ? { text: t("search.plain"), icon: { ui: "text" }, run: paste(true) } : null,
  };
}

export function ofSetting(page: SettingsPage, { done }: Around): Shown {
  return {
    key: `setting ${page}`,
    icon: { tab: "settings" },
    tone: "neutral",
    title: t(`search.settings.${page}`),
    marked: true,
    detail: t("search.windows"),
    lines: [t("search.windows")],
    kind: t("search.kinds.setting"),
    main: open(() => {
      act({ do: "setting", page });
      done(undefined, "hop");
    }),
  };
}

export function shownOf(found: Found, around: Around): Shown {
  switch (found.is) {
    case "app":
      return ofApp(found.app, around);
    case "file":
      return ofFile(found.file, around);
    case "note":
      return ofNote(found.note, around);
    case "event":
      return ofEvent(found.event, around);
    case "copy":
      return ofCopy(found.copy, around);
    case "setting":
      return ofSetting(found.page, around);
  }
}

export function webOf({ typed, done }: Around): Shown {
  const text = typed.trim();
  return {
    key: "web",
    icon: { ui: "search" },
    tone: "info",
    title: t("search.web", { text }),
    detail: t("search.webDetail"),
    lines: [t("search.webDetail")],
    kind: t("search.kinds.web"),
    main: open(() => {
      act({ do: "web", text });
      done(undefined, "hop");
    }),
  };
}

/** Keeps the typed text as a note, with the time and the tag that are in it. */
export function addNote({ typed, now, language, done, failed }: Around) {
  const { title, at, repeat, tag } = readNote(typed, now, language);
  const draft = { id: null, title: titled(title || typed.trim(), language), text: "", tag: null, tag_name: tag, at, repeat, files: [] };
  void saveNote(draft).then((id) => (id === null ? failed(t("search.said.failed")) : done(t("search.said.note"), "tick")));
}

/** The row that keeps a question as a note: “25 dk odak”. */
const noteRow = (around: Around): Shown => ({
  key: "add note",
  icon: { tab: "notes" },
  tone: "note",
  title: t("search.note.row", { title: around.typed.trim() }),
  detail: t("tabs.notes"),
  lines: [t("tabs.notes")],
  kind: t("search.kinds.note"),
  main: { text: t("search.note.add"), icon: { ui: "check" }, run: () => addNote(around) },
});

/** "yarın 9'da kargoyu al" as a note, and as an event. */
export function ofPlanned({ title: said, at, repeat, tag }: NoteRead, around: Around): [note: Shown, event: Shown] {
  const { typed, now, language, hour12, calendars, done, failed } = around;
  const title = titled(said, language);
  const date = dateOf(at!);
  const when = whenText(date, now, language, hour12);
  const inside = whenText(date, now, language, hour12, { inside: true });
  const note: Shown = {
    key: "add note",
    icon: { tab: "notes" },
    tone: "note",
    title,
    detail: when,
    lines: [tag ? `${tag}, ${inside}` : when, repeat ? repeatText(repeat, language) : t("search.note.reminds")],
    kind: t("search.kinds.note"),
    main: { text: t("search.note.add"), icon: { ui: "check" }, run: () => addNote(around) },
  };
  const add = () => {
    const { hours } = readSentence(typed, now, language);
    const draft = {
      id: null,
      calendar: firstChoice(calendars),
      title,
      when: whenOf(date, hours ?? null),
      reminders: hours ? [REMINDER_MINUTES] : null,
    };
    void saveEvent(draft).then((saved) => (saved ? done(t("search.said.event"), "tick") : failed(t("search.said.failed"))));
  };
  const event: Shown = {
    key: "add event",
    icon: { ui: "calendar" },
    tone: "notification",
    title: t("search.event.row", { title }),
    detail: when,
    lines: [when],
    kind: t("search.kinds.event"),
    main: { text: t("search.note.add"), icon: { ui: "check" }, run: add },
  };
  return [note, event];
}

/** As in the form of the Calendar tab. */
const REMINDER_MINUTES = 10;

function ofResult(asked: string, answer: string, detail: string, around: Around): Shown {
  const copy: Step = {
    text: t("search.copy"),
    icon: { ui: "copy" },
    run: () => {
      actOnClipboard({ do: "copy", text: answer });
      around.done(t("search.said.copied"), "tick");
    },
  };
  const paste: Step = {
    text: t("search.paste"),
    icon: { ui: "copy" },
    run: () => void pasteText(answer).then((outcome) => pasted(outcome, around)),
  };
  return { key: "answer", icon: { ui: "copy" }, tone: "neutral", title: asked, detail, lines: [detail], kind: "", answer, main: paste, other: copy };
}

function ofMoney(exchange: Extract<Answer, { is: "money" }>["exchange"], around: Around): Shown {
  const { rates, noRates, language } = around;
  const { amount, from, to } = exchange;
  const asked = amountText(amount, from, language);
  const value = exchanged(exchange, rates);
  if (value === null || !rates) {
    let why = noRates ? t("search.noRate") : t("search.askingRate");
    if (rates) why = t("search.unknownRate");
    return { ...ofResult(asked, "", why, around), answer: undefined, icon: { ui: rates || noRates ? "wifi-off" : "loading" }, main: null, other: null };
  }
  // The rate reads better from the dearer one: "1 dolar 40,00 TL" also for lira into dollars.
  const forward = (exchanged({ amount: 1, from, to }, rates) ?? 0) >= 1;
  const [one, other] = forward ? [from, to] : [to, from];
  const rate = moneyText(exchanged({ amount: 1, from: one, to: other }, rates) ?? 0, other, language);
  const day = clockLongDay(new Date(`${rates.date}T12:00`), language);
  return ofResult(asked, moneyText(value, to, language), t("search.rate", { one: oneText(one, language), value: rate, day }), around);
}

function ofTimer({ length, name, focus }: Extract<Answer, { is: "timer" }>["timer"], { timers, done }: Around): Shown {
  const round = timers.focus.focus * 60_000;
  const lasts = length ?? round;
  const what = name ?? (focus ? t("search.timer.focus") : t("search.timer.plain"));
  /** The rounds as they are set in the Timer tab; another length is a timer of its own. */
  const rounds = focus && lasts === round;
  let cannot: string | null = null;
  if (timers.timers.length >= MOST_TIMERS) cannot = t("search.timer.full");
  else if (rounds && timers.timers.some((timer) => timer.focus)) cannot = t("search.timer.focusing");
  const start = () => {
    if (rounds) actOnTimers({ do: "start-focus" });
    else actOnTimers({ do: "start", name: focus ? t("timer.modes.focus") : name, length: lasts });
    done(t("search.said.timer"), "tick");
  };
  return {
    key: "answer",
    icon: { tab: "timer" },
    tone: "progress",
    title: timerText(lasts, what),
    detail: t("search.timer.name"),
    lines: [t("search.timer.name"), cannot ?? t("search.timer.now")],
    kind: "",
    main: cannot ? null : { text: t("search.timer.start"), icon: { ui: "play" }, run: start },
  };
}

const ICON_OF_COMMAND: Record<Command["what"], IconName> = {
  mute: "sound-off",
  unmute: "sound",
  volume: "sound",
  brightness: "brightness",
  lock: "lock",
  sleep: "moon",
  restart: "restart-app",
  "shut-down": "power",
};

function ofCommand(command: Command, { sound, brightness, done }: Around): Shown {
  const { what } = command;
  let level = 0;
  let state = "";
  let run: (() => void) | null = null;
  if (what === "mute" || what === "unmute" || what === "volume") {
    const device = currentOf(sound, false);
    if (!device) state = t("search.noSound");
    else {
      const { id, volume, muted } = device;
      state = muted ? t("search.nowOff", { level: percent(volume) }) : t("search.now", { level: percent(volume) });
      if (what === "volume") {
        level = levelOf(command, volume);
        run = () => {
          actOnSound({ do: "turn-device", device: id, volume: level });
          if (muted && level) actOnSound({ do: "mute-device", device: id, on: false });
        };
      } else run = () => actOnSound({ do: "mute-device", device: id, on: what === "mute" });
    }
  } else if (what === "brightness") {
    if (brightness === null) state = t("search.noBrightness");
    if (typeof brightness === "number") {
      state = t("search.now", { level: percent(brightness) });
      level = levelOf(command, brightness);
      run = () => act({ do: "brightness", percent: level });
    }
  } else run = () => act({ do: "power", what });
  let title = t(`search.commands.${what}.title`, { level: percent(level) });
  // It cannot be turned, so there is no level to say.
  if (!run && (what === "volume" || what === "brightness")) title = t(`search.commands.${what}.name`);
  return {
    key: "answer",
    icon: { ui: ICON_OF_COMMAND[what] },
    tone: "neutral",
    title,
    detail: state || t("search.computer"),
    lines: [t("search.computer"), state],
    kind: "",
    main: run && {
      text: t(`search.commands.${what}.do`),
      icon: { ui: "check" },
      run: () => {
        run();
        // The question took the place of the button, and the computer is about to stop.
        done(undefined, asksFirst(command) ? undefined : "tick");
      },
    },
    asks: asksFirst(command) ? (what as Shown["asks"]) : undefined,
  };
}

/** The card of an answer, and the rows that belong to it. */
export function ofAnswer(answer: Answer, around: Around): [card: Shown, ...rows: Shown[]] {
  const { language } = around;
  switch (answer.is) {
    case "sum":
      return [ofResult(answer.sum.label, numberText(answer.sum.value, language), t("search.sum"), around)];
    case "conversion": {
      const { amount, from, to, value } = answer.conversion;
      const asked = `${numberText(amount, language)} ${shortOf(from, language)}`;
      return [ofResult(asked, `${roughText(value, language)} ${shortOf(to, language)}`, t(`search.units.${from.kind}`), around)];
    }
    case "money":
      return [ofMoney(answer.exchange, around)];
    case "timer":
      return [ofTimer(answer.timer, around), noteRow(around)];
    case "command":
      return [ofCommand(answer.command, around), ofSetting(pageOf(answer.command), around)];
  }
}
