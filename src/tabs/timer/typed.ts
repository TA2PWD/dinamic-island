import { LONGEST } from "../../timers/state.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const HOURS = "sa|saat|h|hr|hrs|hour|hours";
const MINUTES = "dk|dakika|m|min|mins|minute|minutes";
const CLOCK = String.raw`(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm|öö|ös)?`;

/** "until 21.30", "21.30'a kadar" */
const UNTIL = [new RegExp(String.raw`^(?:until|till|til)\s+${CLOCK}$`), new RegExp(String.raw`^${CLOCK}\s*['’]?\s*(?:y?[ae])?\s*kadar$`)];
/** "1 h 20 min", "1,5 sa", "20 dk", "1 sa 20" */
const LENGTH = new RegExp(String.raw`^(?:(\d+(?:[.,]\d+)?)\s*(?:${HOURS}))?\s*(?:(\d+)\s*(?:${MINUTES})?)?$`);
/** "1:20", "1.20": hours and minutes. */
const SHORT = /^(\d{1,2})[.:]([0-5]\d)$/;

/** The time from now to the next time a clock shows this. Without am or pm, whichever half of the day comes first. */
function untilClock(hours: number, minutes: number, half: string | undefined, now: Date): number | null {
  if (hours > 23 || minutes > 59 || (half && (hours < 1 || hours > 12))) return null;
  let choices = [hours];
  if (half) choices = [(hours % 12) + (half === "pm" || half === "ös" ? 12 : 0)];
  else if (hours <= 12) choices = [hours % 12, (hours % 12) + 12];
  const waits = choices.map((hour) => {
    const at = new Date(now);
    at.setHours(hour, minutes, 0, 0);
    const wait = at.getTime() - now.getTime();
    return wait > 0 ? wait : wait + DAY;
  });
  return Math.min(...waits);
}

/** What was typed as a length in milliseconds: "90" (minutes), "1 h 20 min" or "until 21.30". Null if it is not a time. */
export function readTime(typed: string, now: Date): number | null {
  // The Turkish capital İ becomes an i with a dot above it, a character of its own.
  const text = typed.trim().toLowerCase().replaceAll("\u0307", "");
  if (!text) return null;
  for (const pattern of UNTIL) {
    const found = pattern.exec(text);
    if (found) return untilClock(Number(found[1]), Number(found[2] ?? 0), found[3], now);
  }
  const short = SHORT.exec(text);
  const found = short ?? LENGTH.exec(text);
  if (!found) return null;
  const minutes = Number((found[1] ?? "0").replace(",", ".")) * 60 + Number(found[2] ?? 0);
  return minutes > 0 ? Math.round(minutes * MINUTE) : null;
}

export const isTooLong = (length: number) => length > LONGEST * MINUTE;
