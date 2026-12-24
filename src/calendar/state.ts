/** The calendars and events as the Rust side keeps them (src-tauri/src/calendar.rs), and what can be read from them. Pure. */

/** Moments are in milliseconds since the Unix epoch. `until` is the day after the last one. */
export type When = { kind: "timed"; start: number; end: number } | { kind: "days"; first: string; until: string };

export interface Calendar {
  id: string;
  /** `null` for this computer. */
  account: string | null;
  /** Empty for this computer. */
  name: string;
  /** Like "#5ab0ff"; `null` for this computer. */
  colour: string | null;
  writable: boolean;
  primary: boolean;
  on: boolean;
}

export interface CalendarEvent {
  id: string;
  calendar: string;
  /** The same for one event in several accounts. */
  uid: string;
  title: string;
  when: When;
  /** It has a meeting to join. The Rust side opens it. */
  link: string | null;
  /** In minutes before the start. */
  reminders: number[];
  editable: boolean;
}

/** The same as `Shown` in calendar.rs. */
export interface Calendars {
  calendars: Calendar[];
  /** The accounts whose events are hidden; `COMPUTER` for this computer. */
  hidden: string[];
  events: CalendarEvent[];
  synced: number | null;
  problem: "service" | "turned-off" | null;
  /** What was read of Google. */
  from: number;
  until: number;
  /** The user went on without an account. */
  started: boolean;
  /** The calendar of the last new event. */
  last: string | null;
  deleted: { id: string; title: string } | null;
}

/** The same as `Action` in calendar.rs. */
export type Action =
  | { do: "start" | "sync" | "undo" }
  | { do: "turn"; calendar: string; on: boolean }
  | { do: "hide"; account: string; hidden: boolean }
  | { do: "move"; id: string; when: When }
  | { do: "delete" | "join"; id: string };

/** The same as `Draft` in calendar.rs. */
export interface Draft {
  id: string | null;
  calendar: string;
  title: string;
  when: When;
  /** `null` leaves them as they are. */
  reminders: number[] | null;
}

/** The calendar of this computer; the same as in calendar.rs. */
export const COMPUTER = "computer";

export const NONE: Calendars = {
  calendars: [{ id: COMPUTER, account: null, name: "", colour: null, writable: true, primary: false, on: true }],
  hidden: [],
  events: [],
  synced: null,
  problem: null,
  from: 0,
  until: 0,
  started: false,
  last: null,
  deleted: null,
};

const MINUTE = 60_000;
/** A meeting can be joined from this long before it starts. */
export const JOIN_FROM_MS = 10 * MINUTE;

const two = (number: number) => String(number).padStart(2, "0");

/** "2026-12-21" */
export const keyOf = (day: Date) => `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`;

/** The day of a key, at noon: no change of the clock moves it to another day. */
export function dayOf(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

/** The day so many days later, at noon. */
export const later = (day: Date, by: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + by, 12);

const midnight = (day: Date, by = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + by).getTime();

/** The moments an event starts and ends, here. */
export const startOf = (when: When) => (when.kind === "timed" ? when.start : midnight(dayOf(when.first)));
export const endOf = (when: When) => (when.kind === "timed" ? when.end : midnight(dayOf(when.until)));

export const isOn = (when: When, day: Date) => startOf(when) < midnight(day, 1) && endOf(when) > midnight(day);
export const isOver = (when: When, now: number) => endOf(when) <= now;

/** An event as the list shows it: once, even if it is in several accounts. */
export interface Entry extends CalendarEvent {
  /** One for each calendar it is in; `null` for this computer. */
  colours: (string | null)[];
}

/** Those of the same identity and start become one: the one that can be changed, with the colours of all. */
export function entriesOf({ events, calendars }: Calendars): Entry[] {
  const colours = new Map(calendars.map((calendar) => [calendar.id, calendar.colour]));
  const found = new Map<string, Entry>();
  for (const event of events) {
    const key = `${event.uid} ${startOf(event.when)}`;
    const colour = colours.get(event.calendar) ?? null;
    const known = found.get(key);
    if (!known) found.set(key, { ...event, colours: [colour] });
    else {
      const all = known.colours.includes(colour) ? known.colours : [...known.colours, colour];
      found.set(key, { ...(event.editable && !known.editable ? event : known), link: known.link ?? event.link, colours: all });
    }
  }
  return [...found.values()];
}

/** The events of a day: first those that last all day, then by their start. */
export function eventsOn(entries: readonly Entry[], day: Date): Entry[] {
  const order = ({ when }: Entry) => (when.kind === "days" ? 0 : startOf(when));
  return entries.filter((entry) => isOn(entry.when, day)).sort((a, b) => order(a) - order(b) || a.title.localeCompare(b.title));
}

/** The meeting can be joined now, or in a few minutes. */
export const canJoin = ({ link, when }: Entry, now: number) =>
  link !== null && when.kind === "timed" && now >= when.start - JOIN_FROM_MS && now < when.end;

/** What comes next today; what lasts all day does not come. */
export function nextToday(entries: readonly Entry[], now: number): Entry | undefined {
  return eventsOn(entries, new Date(now)).find(({ when }) => when.kind === "timed" && when.start > now);
}

/** The weeks of the month `day` is in, from Monday, each day at noon. */
export function weeksOf(day: Date): Date[][] {
  const first = new Date(day.getFullYear(), day.getMonth(), 1, 12);
  const start = later(first, -((first.getDay() + 6) % 7));
  const length = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil(((first.getDay() + 6) % 7 + length) / 7);
  return Array.from({ length: weeks }, (_, week) => Array.from({ length: 7 }, (_, i) => later(start, week * 7 + i)));
}

/** The first of a month so many months later. */
export const month = (day: Date, by: number) => new Date(day.getFullYear(), day.getMonth() + by, 1, 12);

export const isSameDay = (a: Date, b: Date) => keyOf(a) === keyOf(b);

/** The same event on another day: its time and its length stay. */
export function movedTo(when: When, day: Date): When {
  if (when.kind === "days") {
    const length = Math.round((dayOf(when.until).getTime() - dayOf(when.first).getTime()) / (24 * 60 * MINUTE));
    return { kind: "days", first: keyOf(day), until: keyOf(later(day, length)) };
  }
  const old = new Date(when.start);
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), old.getHours(), old.getMinutes()).getTime();
  return { kind: "timed", start, end: start + when.end - when.start };
}

/** Minutes after midnight; `to` may lie past the next one. `null` for the whole day. */
export type Hours = { from: number; to: number } | null;

export function whenOf(day: Date, hours: Hours): When {
  if (!hours) return { kind: "days", first: keyOf(day), until: keyOf(later(day, 1)) };
  const at = (minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes).getTime();
  return { kind: "timed", start: at(hours.from), end: at(hours.to) };
}

/** Back from an event, for changing it. */
export function hoursOf(when: When): Hours {
  if (when.kind === "days") return null;
  const start = new Date(when.start);
  const from = start.getHours() * 60 + start.getMinutes();
  return { from, to: from + Math.round((when.end - when.start) / MINUTE) };
}

/** Google cannot be asked now: its events are only shown. Those of this computer always can be changed. */
export const isReachable = ({ problem }: Calendars, calendar: string) => calendar === COMPUTER || problem === null;

/** Where a new event goes: the last calendar used, or the main one, or this computer. */
export function firstChoice(all: Calendars): string {
  const open = all.calendars.filter((calendar) => calendar.writable && isReachable(all, calendar.id));
  return (open.find(({ id }) => id === all.last) ?? open.find(({ primary }) => primary) ?? open.find(({ id }) => id === COMPUTER))?.id ?? COMPUTER;
}

/** The events of Google were not read for this day. */
export const isBeyond = ({ synced, from, until }: Calendars, day: Date) =>
  synced !== null && (day.getTime() < from || day.getTime() >= until);
