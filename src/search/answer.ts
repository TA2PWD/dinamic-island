/** What a typed text asks for, if it asks for something: it then stands before everything that was found. Pure. */

import type { Language } from "../i18n/index.ts";
import { readNote, type NoteRead } from "../notes/sentence.ts";
import { readCommand, type Command } from "./commands.ts";
import { readExchange, type Exchange } from "./money.ts";
import { readSum, type Sum } from "./sums.ts";
import { readTimer, type TimerRead } from "./timer.ts";
import { readConversion, type Conversion } from "./units.ts";

export type Answer =
  | { is: "sum"; sum: Sum }
  | { is: "conversion"; conversion: Conversion }
  | { is: "money"; exchange: Exchange }
  | { is: "timer"; timer: TimerRead }
  | { is: "command"; command: Command };

export function answerOf(typed: string, now: Date, language: Language): Answer | null {
  const command = readCommand(typed);
  if (command) return { is: "command", command };
  const sum = readSum(typed, language);
  if (sum) return { is: "sum", sum };
  const conversion = readConversion(typed, language);
  if (conversion) return { is: "conversion", conversion };
  const exchange = readExchange(typed, language);
  if (exchange) return { is: "money", exchange };
  const timer = readTimer(typed, now);
  return timer && { is: "timer", timer };
}

/** A note with a time in it, such as "yarın 9'da kargoyu al". It gives way to what has such a name. */
export function plannedIn(typed: string, now: Date, language: Language): NoteRead | null {
  const note = readNote(typed, now, language);
  return note.at !== null && /\p{L}{2}/u.test(note.title) ? note : null;
}
