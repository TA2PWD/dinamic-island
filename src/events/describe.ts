import type { IconName } from "../ui/Icon.tsx";
import type { Tone } from "../ui/tone.ts";
import type { IslandEvent } from "./catalogue.ts";
import type { Trace } from "./queue.ts";

export interface Description {
  icon: IconName;
  tone: Tone;
  title: string;
  detail: string;
  /** The label of the capsule's button. */
  action?: string;
}

export function describe(event: IslandEvent): Description {
  switch (event.kind) {
    case "offline":
      return { icon: "wifi-off", tone: "warning", title: "İnternet yok", detail: "Bağlantı kesildi" };
    case "online":
      return { icon: "wifi", tone: "neutral", title: "İnternet geldi", detail: "Yeniden bağlandı" };
    case "battery-low":
      return { icon: "battery-low", tone: "warning", title: `%${event.percent}`, detail: "Pil azaldı" };
    case "charging":
      return { icon: "charging", tone: "success", title: `%${event.percent}`, detail: "Şarj oluyor" };
    case "caps-lock":
      return { icon: "caps", tone: "neutral", title: "Caps Lock", detail: event.on ? "Açık" : "Kapalı" };
    case "num-lock":
      return { icon: "num", tone: "neutral", title: "Num Lock", detail: event.on ? "Açık" : "Kapalı" };
    case "missed":
      return { icon: "bell", tone: "notification", title: `${event.count} olay kaçırdın`, detail: "Ada gizliyken geldi", action: "Göster" };
  }
}

/** In the missed list, what happened comes before the number. */
export function describeMissed(event: IslandEvent): Description {
  const seen = describe(event);
  return event.kind === "battery-low" ? { ...seen, title: seen.detail, detail: seen.title } : seen;
}

export function describeTrace(trace: Trace): { icon: IconName; tone: Tone; label?: string } {
  switch (trace.kind) {
    case "offline":
      return { icon: "wifi-off", tone: "warning" };
    case "battery":
      return { icon: "battery-low", tone: "warning", label: `%${trace.percent}` };
    case "missed":
      return { icon: "bell", tone: "notification", label: `${trace.count} olay` };
  }
}

/** "şimdi", "8 dk", "3 sa", "2 gün" */
export function age(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "şimdi";
  if (minutes < 60) return `${minutes} dk`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} sa` : `${Math.floor(hours / 24)} gün`;
}
