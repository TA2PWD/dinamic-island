import { t } from "../i18n/index.ts";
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
      return { icon: "wifi-off", tone: "warning", title: t("connection.lost"), detail: t("connection.lostDetail") };
    case "online":
      return { icon: "wifi", tone: "neutral", title: t("connection.back"), detail: t("connection.backDetail") };
    case "battery-low":
      return { icon: "battery-low", tone: "warning", title: t("battery.percent", { percent: event.percent }), detail: t("battery.low") };
    case "charging":
      return { icon: "charging", tone: "success", title: t("battery.percent", { percent: event.percent }), detail: t("battery.charging") };
    case "caps-lock":
      return { icon: "caps", tone: "neutral", title: t("locks.caps"), detail: t(event.on ? "locks.on" : "locks.off") };
    case "num-lock":
      return { icon: "num", tone: "neutral", title: t("locks.num"), detail: t(event.on ? "locks.on" : "locks.off") };
    case "missed":
      return {
        icon: "bell",
        tone: "notification",
        title: t("missed.title", { count: event.count }),
        detail: t("missed.detail"),
        action: t("missed.show"),
      };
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
      return { icon: "battery-low", tone: "warning", label: t("battery.percent", { percent: trace.percent }) };
    case "missed":
      return { icon: "bell", tone: "notification", label: t("missed.trace", { count: trace.count }) };
  }
}

/** How long ago, in short: "now", "8 min", "3 h", "2 days". */
export function age(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return t("age.now");
  if (minutes < 60) return t("age.minutes", { minutes });
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? t("age.hours", { hours }) : t("age.days", { count: Math.floor(hours / 24) });
}
