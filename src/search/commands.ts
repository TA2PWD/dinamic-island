/** Reads what the computer is asked to do, such as "sesi kapat", "parlaklık 50" or "lock". Pure. */

import { fold } from "../fold.ts";

export type Power = "lock" | "sleep" | "restart" | "shut-down";
export type Command =
  | { what: "mute" | "unmute" }
  /** In percent; with `by`, from where it is now. */
  | { what: "volume" | "brightness"; to?: number; by?: number }
  | { what: Power };

/** What a command can say besides itself. */
const COMPUTER = "(?: (?:the )?(?:computer|pc))?";

const PHRASES: [Command, RegExp][] = [
  [{ what: "mute" }, /^(?:sesi? kapat|sessize al|sessiz|sesi? sustur|mute(?: (?:the )?(?:sound|volume))?|(?:turn off (?:the )?)?sound off|turn off (?:the )?sound)$/],
  [{ what: "unmute" }, /^(?:sesi? (?:geri )?ac|sessizi kaldir|sessizden cik|unmute(?: (?:the )?(?:sound|volume))?|sound on|turn on (?:the )?sound)$/],
  [{ what: "volume", by: 10 }, /^(?:sesi? (?:artir|yukselt)|(?:volume|sound) up|turn up (?:the )?(?:volume|sound)|louder)$/],
  [{ what: "volume", by: -10 }, /^(?:sesi? (?:kis|azalt|dusur)|(?:volume|sound) down|turn down (?:the )?(?:volume|sound)|quieter)$/],
  [{ what: "brightness", by: 10 }, /^(?:(?:ekran )?parlakli(?:k|gi)(?:ni)? (?:artir|yukselt)|brightness up|brighter)$/],
  [{ what: "brightness", by: -10 }, /^(?:(?:ekran )?parlakli(?:k|gi)(?:ni)? (?:kis|azalt|dusur)|brightness down|dimmer)$/],
  [{ what: "lock" }, new RegExp(`^(?:(?:ekrani |bilgisayari )?kilitle|lock${COMPUTER}|lock (?:the )?screen)$`)],
  [{ what: "sleep" }, new RegExp(`^(?:(?:bilgisayari )?uyut|(?:bilgisayari )?uykuya al|uyku(?: modu)?|(?:put )?(?:the )?(?:computer|pc)? ?(?:to )?sleep${COMPUTER})$`)],
  [{ what: "restart" }, new RegExp(`^(?:(?:bilgisayari )?yeniden baslat|(?:restart|reboot)${COMPUTER})$`)],
  [{ what: "shut-down" }, new RegExp(`^(?:bilgisayari kapat|(?:shut ?down|power off)${COMPUTER}|turn off (?:the )?(?:computer|pc))$`)],
];

const TO = String.raw`(?:(?:to|seviyesi|level) )?(?:% ?|yuzde )?(\d{1,3})(?: ?%| percent)?(?: ?'?[ea]?)?(?: yap| getir| ayarla)?$`;
const LEVELS: ["volume" | "brightness", RegExp][] = [
  ["volume", new RegExp(`^(?:set )?(?:the )?(?:sesi?|volume|sound) ${TO}`)],
  ["brightness", new RegExp(`^(?:set )?(?:the )?(?:(?:ekran )?parlakli(?:k|gi)(?:ni)?|brightness) ${TO}`)],
];

export function readCommand(typed: string): Command | null {
  const text = fold(typed).replaceAll("’", "'").replace(/\s+/g, " ").trim();
  for (const [command, pattern] of PHRASES) if (pattern.test(text)) return command;
  for (const [what, pattern] of LEVELS) {
    const to = pattern.exec(text)?.[1];
    if (to && Number(to) <= 100) return { what, to: Number(to) };
  }
  return null;
}

/** These ask first: something open may be lost. */
export const asksFirst = ({ what }: Command) => what === "sleep" || what === "restart" || what === "shut-down";

/** Where it goes from `now`, both in percent. */
export function levelOf({ to, by }: { to?: number; by?: number }, now: number): number {
  return Math.min(100, Math.max(0, to ?? now + (by ?? 0)));
}

/** The pages of the Windows settings that can be found: their address, and other words for them. Their names are in the texts. */
export const SETTINGS = {
  sound: "volume hoparlor speaker",
  display: "ekran monitor cozunurluk brightness parlaklik resolution",
  bluetooth: "cihaz devices",
  "network-wifi": "wifi kablosuz wireless internet",
  "network-status": "internet ag network",
  "network-vpn": "vpn",
  notifications: "bildirim",
  powersleep: "pil batarya uyku battery sleep",
  storagesense: "disk alan space",
  "personalization-background": "duvar kagidi wallpaper",
  "personalization-colors": "karanlik mod tema dark mode theme",
  lockscreen: "kilit",
  taskbar: "",
  mousetouchpad: "fare imlec pointer",
  typing: "klavye keyboard",
  dateandtime: "saat dilimi time zone",
  regionlanguage: "klavye dili keyboard language",
  windowsupdate: "guncelle",
  appsfeatures: "program kaldir uninstall",
  startupapps: "",
  defaultapps: "",
  printers: "tarayici scanner",
  privacy: "izin permission",
  signinoptions: "parola pin sifre password",
  nightlight: "",
  about: "sistem ozellikleri system specs",
} as const;
export type SettingsPage = keyof typeof SETTINGS;
export const SETTINGS_PAGES = Object.keys(SETTINGS) as SettingsPage[];

/** The page that belongs to a command. */
export function pageOf({ what }: Command): SettingsPage {
  if (what === "mute" || what === "unmute" || what === "volume") return "sound";
  if (what === "brightness") return "display";
  return what === "lock" ? "lockscreen" : "powersleep";
}
