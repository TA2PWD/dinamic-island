/** The add form: what is typed, and what was changed by hand, which wins. Pure. */

import { readSentence } from "../../calendar/sentence.ts";
import { firstChoice, hoursOf, movedTo, startOf, whenOf, type Calendars, type Draft, type Entry, type Hours } from "../../calendar/state.ts";
import type { Language } from "../../i18n/index.ts";

export interface Form {
  /** The event that is changed; `null` for a new one. */
  event: Entry | null;
  text: string;
  /** The day selected when the form was opened. */
  base: Date;
  /** Changed by hand. */
  day: Date | null;
  /** Changed by hand; `null` for the whole day. */
  hours: Hours | undefined;
  /** Changed by hand; `null` for none. */
  reminder: number | null | undefined;
  calendar: string;
}

const DEFAULT_REMINDER = 10;
/** What a click on the reminder goes through, in minutes before the start. */
const REMINDERS = [null, 0, 5, 10, 30, 60, 24 * 60];

export const newForm = (all: Calendars, base: Date, text = ""): Form => ({
  event: null,
  text,
  base,
  day: null,
  hours: undefined,
  reminder: undefined,
  calendar: firstChoice(all),
});

export const editForm = (event: Entry): Form => ({
  event,
  text: event.title,
  base: new Date(startOf(event.when)),
  day: null,
  hours: undefined,
  reminder: undefined,
  calendar: event.calendar,
});

export function nextReminder(minutes: number | null): number | null {
  const at = REMINDERS.indexOf(minutes);
  if (at >= 0) return REMINDERS[(at + 1) % REMINDERS.length];
  return REMINDERS.find((one) => one !== null && minutes !== null && one > minutes) ?? null;
}

export interface FormRead {
  marks: [number, number][];
  day: Date;
  hours: Hours;
  reminder: number | null;
  draft: Draft;
}

/** Of an event that exists, the text is only its name: "Cuma sunumu" must not move it to Friday. */
export function readForm(form: Form, now: Date, language: Language): FormRead {
  const { event } = form;
  const said = event ? { title: form.text.trim(), marks: [], day: null, hours: undefined } : readSentence(form.text, now, language);
  const day = form.day ?? said.day ?? form.base;
  const known = event ? hoursOf(event.when) : null;
  const hours = form.hours !== undefined ? form.hours : (said.hours ?? known);
  const reminder = form.reminder !== undefined ? form.reminder : event ? (event.reminders[0] ?? null) : DEFAULT_REMINDER;

  let when = whenOf(day, hours);
  // One that lasts several days, or whose time was not touched, keeps its length.
  if (event && (form.hours === undefined || (hours === null && event.when.kind === "days"))) {
    when = form.day ? movedTo(event.when, day) : event.when;
  }
  let reminders: number[] | null = null;
  // One that lasts all day does not remind here, and its calendar at Google decides for the phone.
  if (hours && (form.reminder !== undefined || !event)) reminders = reminder === null ? [] : [reminder];
  return { marks: said.marks, day, hours, reminder, draft: { id: event?.id ?? null, calendar: form.calendar, title: said.title, when, reminders } };
}
