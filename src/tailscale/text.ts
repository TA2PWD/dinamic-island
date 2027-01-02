import { sizeText } from "../clipboard/state.ts";
import { age } from "../events/describe.ts";
import { currentLanguage, t } from "../i18n/index.ts";
import type { Tone } from "../ui/tone.ts";
import type { Device, Outbox, Sending, Trouble } from "./state.ts";

/** How long ago a device was there: "3 days ago". */
export const seenText = ({ online, seen }: Device): string => {
  if (online) return t("tailscale.state.now");
  return seen === null ? t("tailscale.state.never") : t("tailscale.state.ago", { age: age(Date.now() - seen) });
};

/** How it is reached. */
export function wayText({ online, way }: Device): string {
  if (!online) return t("tailscale.state.offline");
  return t(`tailscale.state.${way ?? "unknown"}`);
}

export const wayTone = ({ online, way }: Device): Tone | undefined => (online && way ? "success" : undefined);

export function latencyText({ latency, pinging }: Device): string {
  if (latency !== null) return t("tailscale.state.ms", { ms: latency });
  return t(pinging ? "tailscale.state.measuring" : "tailscale.state.unknown");
}

/** "online, direct, 12 ms": only what is known. */
export function stateText(device: Device, isOwn: boolean): string {
  const { online, way, latency } = device;
  if (!online) return t("tailscale.state.offline");
  const parts = [t("tailscale.state.online")];
  if (isOwn) parts.push(t("tailscale.state.self"));
  else if (way) parts.push(wayText(device));
  if (!isOwn && latency !== null) parts.push(latencyText(device));
  return parts.join(", ");
}

/** "25 December, 14:20". */
export function dateText(time: number, hour12: boolean): string {
  const date = new Date(time);
  const day = new Intl.DateTimeFormat(currentLanguage(), { day: "numeric", month: "long" }).format(date);
  return `${day}, ${new Intl.DateTimeFormat(currentLanguage(), { hour: "2-digit", minute: "2-digit", hour12 }).format(date)}`;
}

export function troubleText({ what, said }: Trouble): string {
  const title = t(`tailscale.trouble.${what}`);
  return said ? t("tailscale.trouble.why", { what: title, said }) : title;
}

/** "1.3 / 2.4 MB": the unit is told once when it is the same. */
export function partText(sent: number, bytes: number, language: string): { sent: string; size: string } {
  const [part, size] = [sizeText(sent, language), sizeText(bytes, language)];
  const [number, unit] = part.split(" ");
  return { sent: sent === 0 || size.endsWith(` ${unit}`) ? number : part, size };
}

export function sendText(device: Device, sending: Sending | undefined, { bytes }: Pick<Outbox, "bytes">): string {
  const language = currentLanguage();
  switch (sending?.is) {
    case "going":
      return t("tailscale.send.going", partText(sending.sent, bytes, language));
    case "sent":
      return t("tailscale.send.sent", { size: sizeText(bytes, language) });
    case "failed":
      return t(device.online ? "tailscale.send.failed" : "tailscale.send.failedOffline");
    default:
      if (device.online) return t("tailscale.send.ready");
      return device.seen === null ? t("tailscale.send.offlineOnly") : t("tailscale.send.offline", { seen: seenText(device) });
  }
}
