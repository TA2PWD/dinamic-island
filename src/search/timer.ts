/** Reads a timer such as "25 dk odak", "çay 4 dk" or "focus". Pure. */

import { fold } from "../fold.ts";
import { isTooLong, readTime } from "../timers/typed.ts";

export interface TimerRead {
  /** In milliseconds; `null` for a focus round as it is set in the Timer tab. */
  length: number | null;
  name: string | null;
  focus: boolean;
}

/** "m" alone would be metres. */
const HAS_UNIT = /\d\s*(?:dk|dakika|min|mins|minute|minutes|sa|saat|h|hr|hrs|hour|hours)(?:'?l[iu]k)?(?![a-z])/;
const FOCUS = /^(?:odak(?:lan)?|focus|pomodoro)(?: (?:baslat|modu|start|mode))?$|^start (?:a )?focus$/;
/** Said of the timer, not what it is for. */
const ABOUT = /(?:^|\s)(?:zamanlayici(?:si)?|sayac|geri sayim|kur|baslat|start|set|timer|countdown|a|for|icin|lik|luk)(?=\s|$)/g;
/** "1 saat sonra ara" is a note. */
const NO_NAME = /^(?:sonra|once|later|ago|before|after|kala|gec|from)\b/;

export function readTimer(typed: string, now: Date): TimerRead | null {
  const text = typed.trim().replace(/\s+/g, " ");
  const folded = fold(text).replaceAll("’", "'");
  if (FOCUS.test(folded)) return { length: null, name: null, focus: true };
  if (!HAS_UNIT.test(folded)) return null;
  const words = text.split(" ");
  // The longest part with a time in it, from the front and then from the back.
  for (let count = words.length; count > 0; count--) {
    for (const [time, rest] of [
      [words.slice(0, count), words.slice(count)],
      [words.slice(-count), words.slice(0, -count)],
    ]) {
      const said = time.join(" ").replace(/(?<=\d ?(?:dk|dakika|sa|saat))['’]?l[ıiuü]k$/i, "");
      if (!HAS_UNIT.test(fold(said))) continue;
      const length = readTime(said, now);
      if (length === null) continue;
      if (isTooLong(length) || NO_NAME.test(fold(rest.join(" ")))) return null;
      // Taken out word by word, so that the name keeps its own letters.
      const name = rest.filter((word) => !` ${fold(word)}`.replace(ABOUT, "").match(/^\s*$/)).join(" ");
      const focus = /^(?:odak|focus|pomodoro)$/.test(fold(name));
      return { length, name: focus || !name ? null : name, focus };
    }
  }
  return null;
}
