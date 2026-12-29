import type { IconName } from "../assets/icons/names.ts";
import { t } from "../i18n/index.ts";
import { percent } from "../system/text.ts";
import type { App, Device, Kind, Sound } from "./state.ts";

export { percent };

export const ICON_OF_DEVICE: Record<Kind, IconName> = { headphones: "headphones-line", speaker: "speaker", monitor: "screen", microphone: "microphone-line" };

export const ICON_OF_APP: Record<App["sort"], IconName> = { music: "music", browser: "globe", meeting: "video", other: "window" };

/** "Bluetooth, pil %80", "Dahili". */
export function linkText({ link, battery }: Device): string {
  const name = t(`sound.links.${link}`);
  return battery === null ? name : t("sound.linkBattery", { link: name, percent: percent(battery) });
}

/** "Çıkış, pil %80", "Çıkış, dahili". */
export function outputText({ link, battery }: Device): string {
  if (battery !== null) return t("sound.output.battery", { percent: percent(battery) });
  return t("sound.output.detail", { link: t(`sound.within.${link}`) });
}

/** "Discord kullanıyor". */
export function inputText({ listeners, micOff }: Sound): string {
  if (micOff) return t("sound.input.silent");
  const [name, ...others] = listeners;
  if (name === undefined) return t("sound.input.unused");
  return others.length ? t("sound.input.usedMore", { name, count: others.length }) : t("sound.input.used", { name });
}
