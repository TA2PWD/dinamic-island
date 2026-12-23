const time = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" });
const weekday = new Intl.DateTimeFormat("tr-TR", { weekday: "short" });
const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" });

/** "20:09" */
export const clockTime = (now: Date) => time.format(now);

/** "Pzt 21 Ara". On its own, Turkish formatting puts the weekday last. */
export const clockDay = (now: Date) => `${weekday.format(now)} ${day.format(now)}`;
