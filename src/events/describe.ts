import { lineOf, type Action as ClaudeAction } from "../claude/state.ts";
import { filesText, resetsText } from "../claude/text.ts";
import { sizeText } from "../clipboard/state.ts";
import { pageOfIssue, pageOfReview, type Action as GithubAction, type Ask } from "../github/state.ts";
import { brokeText, tookText } from "../github/text.ts";
import { currentLanguage, t } from "../i18n/index.ts";
import { clockAt, clockUntil } from "../island/clock.ts";
import { isBreak, isLastRound, type Action, type Timer } from "../timers/state.ts";
import { LOUD, type Action as SoundAction } from "../sound/state.ts";
import { ICON_OF_DEVICE } from "../sound/text.ts";
import type { Action as SystemAction } from "../system/state.ts";
import { frozenText, percent as percentText, room } from "../system/text.ts";
import { daysUntil, type Action as TailscaleAction } from "../tailscale/state.ts";
import { digits, nameOf, span } from "../timers/text.ts";
import { wallOf, type NotesAction } from "../notes/state.ts";
import { whenText } from "../notes/text.ts";
import type { IconName } from "../assets/icons/names.ts";
import type { Tone } from "../ui/tone.ts";
import { placeTime } from "../weather/state.ts";
import { degrees, nameOf as placeOf, speed } from "../weather/text.ts";
import { RULES, type IslandEvent, type Joined } from "./catalogue.ts";
import type { Current, Trace } from "./queue.ts";

export interface CapsuleButton {
  label: string;
  /** Drawn in place of the label. */
  icon?: IconName;
  /** Grey instead of the event's colour, or the colour of what it starts. */
  tone?: Tone;
  /** What it does to the timers. Without it, it only opens the island. */
  act?: Action;
  /** What it does to the notes. */
  onNotes?: NotesAction;
  /** What it answers Claude Code. */
  onClaude?: ClaudeAction;
  /** What it does on GitHub. */
  onGithub?: GithubAction;
  /** What it sends to GitHub. */
  toGithub?: Ask;
  /** What it does to an app. */
  onSystem?: SystemAction;
  /** What it does to a device of sound. */
  onSound?: SoundAction;
  /** What it does in Tailscale. */
  onTailscale?: TailscaleAction;
  /** It only puts the capsule away. */
  later?: true;
  /** The event of the calendar whose meeting it opens. */
  join?: string;
}

export interface Description {
  icon: IconName;
  tone: Tone;
  title: string;
  detail: string;
  /** The detail is shown to its end, however long it is. */
  whole?: boolean;
  buttons?: CapsuleButton[];
}

/** The pointer may be on its way to one of them. */
export const hasButtons = (told: Pick<Current, "event" | "more">): boolean => Boolean(describeCapsule(told).buttons?.length);

/** What the capsule on show says. */
export function describeCapsule({ event, more }: Pick<Current, "event" | "more">, hour12 = false): Description {
  return more.length ? describeSeveral([event, ...more.map((entry) => entry.event)]) : describe(event, hour12);
}

const isJoined = (kind: IslandEvent["kind"]): kind is Joined => RULES[kind].joined === true;

/** Of one kind. What can be done differs from one to the next, so there are no buttons: the list is in the tab. */
function describeSeveral(events: IslandEvent[]): Description {
  const [{ kind }] = events;
  const { icon, tone, title, detail } = describe(events[0]);
  const places = events.flatMap((event) => ("repo" in event ? event.repo : "project" in event ? event.project : []));
  return { icon, tone, title: isJoined(kind) ? t(`several.${kind}`, { count: events.length }) : title, detail: [...new Set(places)].join(", ") || detail };
}

export function describe(event: IslandEvent, hour12 = false): Description {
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
    case "timer-set":
      return {
        icon: "bell",
        tone: isBreak(event.timer) ? "success" : "progress",
        title: digits(Math.round(event.timer.length / 1000)),
        detail: t("timer.withLength", { name: nameOf(event.timer), length: span(event.timer.length) }),
      };
    case "time-up":
      return {
        icon: "bell",
        tone: "progress",
        ...timeUp(event.timer, event.late),
        // The round after a break still waits: that one is not put away here.
        buttons:
          event.timer.focus?.phase === "shortBreak"
            ? [{ label: t("timer.start"), tone: "progress", act: { do: "next-round", id: event.id } }]
            : [{ label: t("timer.close"), icon: "close", tone: "neutral", act: { do: "stop", id: event.id } }],
      };
    case "focus-over":
      return focusOver(event.timer);
    case "break-began":
      return { icon: "bell", tone: "success", title: t("timer.over", { name: t("timer.modes.focus") }), detail: t("timer.breakBegan", { length: span(event.timer.length) }) };
    case "round-began":
      return { icon: "bell", tone: "progress", title: t("timer.over", { name: t("timer.break") }), detail: t("timer.roundBegan", { round: event.timer.focus?.round ?? 1 }) };
    case "last-minute":
      return {
        icon: "bell",
        tone: isBreak(event.timer) ? "success" : "progress",
        title: t("timer.left", { length: span(60_000) }),
        detail: t("timer.withLength", { name: nameOf(event.timer), length: span(event.timer.length) }),
      };
    case "rain":
    case "strong-wind":
    case "frost":
      return { ...weather(event, hour12), buttons: [{ label: t("weather.event.show") }] };
    case "event-soon":
      return {
        icon: "calendar",
        tone: "notification",
        title: event.title || t("calendar.untitled"),
        detail: event.minutes > 0 ? t("calendar.eventSoon", { span: span(event.minutes * 60_000) }) : t("calendar.eventNow"),
        buttons: event.join ? [{ label: t("calendar.join"), join: event.key }] : undefined,
      };
    case "note-due":
      return {
        icon: "bell",
        tone: "note",
        title: event.title,
        detail: t("notes.event.at", { time: whenText(event.at, wallOf(new Date()), currentLanguage(), hour12) }),
        buttons: [
          { label: t("notes.event.snooze"), tone: "neutral", onNotes: { do: "snooze", id: event.note } },
          { label: t("notes.event.ok"), onNotes: { do: "answer", id: event.note } },
        ],
      };
    case "shelved":
      return {
        icon: "shelf",
        tone: "info",
        title: t("shelf.event"),
        detail: event.bytes
          ? t("shelf.eventDetail", { count: event.count, size: sizeText(event.bytes, currentLanguage()) })
          : t("shelf.count", { count: event.count }),
      };
    case "claude-permission": {
      const line = lineOf(event);
      return {
        icon: "permission",
        tone: "warning",
        title: t("claude.event.wants", { project: event.project }),
        detail: line ?? t("claude.event.long", { tool: event.tool }),
        whole: line !== null,
        // Nothing is allowed that is not in view.
        buttons: line
          ? [
              { label: t("claude.deny"), tone: "neutral", onClaude: { do: "answer", id: event.request, allow: false } },
              { label: t("claude.allow"), onClaude: { do: "answer", id: event.request, allow: true } },
            ]
          : [{ label: t("claude.event.show") }],
      };
    }
    case "claude-asks":
      return {
        icon: "session",
        tone: "warning",
        title: t("claude.event.asks", { project: event.project }),
        detail: t(`claude.event.${event.about}`),
        buttons: [{ label: t("claude.go"), onClaude: { do: "go", session: event.session } }],
      };
    case "claude-done":
      return {
        icon: "session",
        tone: "success",
        title: t("claude.event.done", { project: event.project }),
        detail: event.files ? filesText(event.files) : t("claude.event.answered"),
        buttons: [{ label: t("claude.go"), onClaude: { do: "go", session: event.session } }],
      };
    case "claude-stopped":
      return {
        icon: "tool",
        tone: "error",
        title: t("claude.event.stopped", { name: event.name }),
        detail: event.code === null ? event.project : `${event.project}, ${t("claude.background.exit", { code: event.code })}`,
        buttons: [{ label: t("claude.background.output") }],
      };
    case "claude-full":
      return {
        icon: "context",
        tone: "warning",
        title: t("claude.limit.title"),
        detail: event.resets === null ? t("claude.limit.unknown") : resetsText(event.resets, Date.now(), hour12),
      };
    case "claude-renewed":
      return { icon: "context", tone: "success", title: t("claude.event.renewed"), detail: t("claude.event.renewedDetail") };
    case "github-passed":
      return {
        icon: "passed",
        tone: "success",
        title: t("github.event.passed", { name: event.name }),
        detail: `${event.repo}, ${tookText(event.took)}`,
      };
    case "github-broken":
      return {
        icon: "broken",
        tone: "error",
        title: brokeText(event.name),
        detail: `${event.repo}, ${event.branch}`,
        buttons: [
          { label: t("github.runs.log"), tone: "neutral" },
          { label: t("github.runs.rerun"), toGithub: { do: "rerun", repo: event.repo, run: event.run, broken: false } },
        ],
      };
    case "github-review":
      return {
        icon: "pull-request",
        tone: "notification",
        title: t("github.event.review"),
        detail: t("github.event.numbered", event),
        buttons: [
          { label: t("github.event.later"), tone: "neutral", later: true },
          { label: t("github.todo.look"), onGithub: { do: "open", address: pageOfReview(event) } },
        ],
      };
    case "github-mention":
      return {
        icon: "mention",
        tone: "info",
        title: t("github.todo.mention", { who: event.who }),
        detail: t("github.event.numbered", { title: event.repo, number: event.number }),
        buttons: [{ label: t("github.event.later"), tone: "neutral", later: true }, { label: t("github.todo.reply") }],
      };
    case "github-issue":
      return {
        icon: "issue",
        tone: "success",
        title: t("github.event.numbered", { title: event.title, number: event.number }),
        detail: event.mine ? t("github.event.mine", { repo: event.repo }) : event.repo,
        buttons: [{ label: t("github.open"), onGithub: { do: "open", address: pageOfIssue(event) } }],
      };
    case "github-merged":
      return { icon: "merged", tone: "notification", title: t("github.event.merged"), detail: t("github.event.numbered", event) };
    case "github-command":
      return {
        icon: "tool",
        tone: "error",
        title: t("github.local.stoppedEvent", { name: event.name }),
        detail: event.code === null ? event.project : `${event.project}, ${t("github.local.exit", { code: event.code })}`,
        buttons: [{ label: t("github.local.output") }],
      };
    case "memory-full":
      return {
        icon: "pulse",
        tone: "warning",
        title: t("system.event.memory", { percent: percentText(event.percent) }),
        detail: event.most === null ? t("system.event.memoryDetail") : t("system.event.most", { name: event.most, size: sizeText(event.bytes, currentLanguage()) }),
        buttons: [{ label: t("system.event.later"), tone: "neutral", later: true }, { label: t("system.event.show") }],
      };
    case "disk-full":
      return {
        icon: "pulse",
        tone: "warning",
        title: t("system.event.disk", { drive: event.drive, size: room(event.free) }),
        detail: event.freeable ? t("system.event.freeable", { size: room(event.freeable) }) : t("system.event.diskDetail"),
        buttons: [{ label: t("system.free.title") }],
      };
    case "app-hung":
      return {
        icon: "broken",
        tone: "error",
        title: t("system.event.hung", { name: event.name }),
        detail: frozenText(event.seconds * 1000),
        // Nothing is lost by a press on a capsule: the button opens the screen that says what is.
        buttons: [{ label: t("system.event.wait"), tone: "neutral", onSystem: { do: "wait", app: event.app } }, { label: t("system.force.end") }],
      };
    case "app-back":
      return { icon: "passed", tone: "success", title: t("system.event.back", { name: event.name }), detail: t("system.event.backDetail") };
    case "tailscale-lost":
      return {
        icon: "nodes",
        tone: "error",
        title: t("tailscale.event.lost"),
        detail: t("tailscale.event.lostDetail"),
        buttons: [{ label: t("tailscale.event.connect"), onTailscale: { do: "connect", plain: false } }],
      };
    case "tailscale-exit-down":
      return {
        icon: "exit",
        tone: "error",
        title: t("tailscale.event.exitDown", { name: event.device }),
        detail: t("tailscale.event.exitDetail"),
        buttons: [{ label: t("tailscale.event.exitOff"), onTailscale: { do: "exit", device: null } }],
      };
    case "tailscale-files":
      return {
        icon: "send",
        tone: "info",
        title: event.count === 1 ? t("tailscale.event.fileCame", { name: event.name }) : t("tailscale.event.files", { count: event.count }),
        detail: t("tailscale.event.filesDetail", { size: sizeText(event.bytes, currentLanguage()) }),
        buttons: [{ label: t("tailscale.event.open"), onTailscale: { do: "open-arrival", id: event.arrival } }],
      };
    case "tailscale-key": {
      const days = daysUntil(event.expires, Date.now());
      return {
        icon: "key",
        tone: "warning",
        title: days ? t("tailscale.event.key", { count: days }) : t("tailscale.event.keyToday"),
        detail: t("tailscale.event.keyDetail", { device: event.device, tailnet: event.tailnet }),
        buttons: [{ label: t("tailscale.event.signIn"), onTailscale: { do: "sign-in-again" } }],
      };
    }
    case "music-started":
      return { icon: "play", tone: "music", title: event.title, detail: event.artist };
    case "music-paused":
      return { icon: "paused", tone: "music", title: event.title, detail: t("music.paused") };
    case "sound-output":
      return {
        icon: ICON_OF_DEVICE[event.device],
        tone: "neutral",
        title: event.name,
        detail: event.percent === null ? t("sound.event.outputOff") : t("sound.event.output", { percent: percentText(event.percent) }),
      };
    case "microphone-on":
      return { icon: "microphone", tone: "error", title: t("sound.event.microphoneOn"), detail: event.app };
    case "microphone-off":
      return { icon: "microphone-off", tone: "neutral", title: t("sound.event.microphoneOff"), detail: t("sound.event.everywhere") };
    case "headphones-loud":
      return {
        icon: "headphones-line",
        tone: "warning",
        title: percentText(event.percent),
        detail: t("sound.event.loud"),
        buttons: [{ label: t("sound.event.turnDown"), onSound: { do: "turn-device", device: event.device, volume: LOUD } }],
      };
    case "missed":
      return {
        icon: "bell",
        tone: "notification",
        title: t("missed.title", { count: event.count }),
        detail: t("missed.detail"),
        buttons: [{ label: t("missed.show") }],
      };
  }
}

/** Rain that lasts until one of these hours is said to last until morning. */
const MORNING = { from: 5, to: 10 };

function weather(event: Extract<IslandEvent, { kind: "rain" | "strong-wind" | "frost" }>, hour12: boolean): Description {
  const place = placeOf({ name: event.place });
  const at = (seconds: number) => clockAt(placeTime(seconds, event.offset), currentLanguage(), hour12);
  switch (event.kind) {
    case "rain": {
      const end = event.end === null ? null : placeTime(event.end, event.offset);
      let detail = place;
      if (end && end.getHours() >= MORNING.from && end.getHours() <= MORNING.to) detail = t("weather.event.untilMorning", { place });
      else if (end) detail = t("weather.event.until", { place, time: clockUntil(end, currentLanguage(), hour12) });
      return { icon: "drop", tone: "info", title: t(`weather.starts.${event.snow ? "snow" : "rain"}`, { time: at(event.start) }), detail };
    }
    case "strong-wind":
      return {
        icon: "wind",
        tone: "warning",
        title: t("weather.event.wind"),
        detail: t("weather.event.windDetail", { place, time: at(event.at), speed: speed(event.speed) }),
      };
    case "frost":
      return {
        icon: "frost",
        tone: "warning",
        title: t("weather.event.frost"),
        detail: t("weather.event.frostDetail", { place, time: at(event.at), degrees: degrees(event.temperature, event.fahrenheit) }),
      };
  }
}

function timeUp(timer: Timer, late: number): { title: string; detail: string } {
  const { focus } = timer;
  const title = focus ? t("timer.over", { name: nameOf(timer) }) : t("timer.timeUp");
  if (focus?.phase === "shortBreak") return { title, detail: t("timer.roundReady", { round: focus.round + 1 }) };
  let length = span(timer.length);
  if (late) length = late < 60_000 ? t("timer.justNow") : t("timer.ago", { age: age(late) });
  return { title, detail: focus ? length : t("timer.withLength", { name: nameOf(timer), length }) };
}

function focusOver(timer: Timer): Description {
  const { id, focus } = timer;
  const last = focus !== null && isLastRound(focus);
  const minutes = focus ? (last ? focus.setup.longBreak : focus.setup.shortBreak) : 0;
  return {
    icon: "bell",
    tone: "progress",
    title: t("timer.over", { name: nameOf(timer) }),
    detail: t(last ? "timer.capsuleLongQuestion" : "timer.capsuleQuestion"),
    buttons: [
      { label: t(last ? "timer.stop" : "timer.skip"), tone: "neutral", act: { do: last ? "stop" : "next-round", id } },
      { label: t("timer.takeBreak", { length: span(minutes * 60_000) }), tone: "success", act: { do: "take-break", id } },
    ],
  };
}

/** In the missed list, what happened comes before the number, and "starts in 10 min" is no longer true. */
export function describeMissed(event: IslandEvent, hour12 = false): Description {
  const seen = describe(event, hour12);
  if (event.kind === "event-soon") return { ...seen, detail: event.minutes > 0 ? t("calendar.eventWas", { span: span(event.minutes * 60_000) }) : seen.detail };
  return event.kind === "battery-low" ? { ...seen, title: seen.detail, detail: seen.title } : seen;
}

/**
 * `timer`: the notch draws a ring for it in place of the icon, and without a label the time it has left.
 * `count` stands in place of the clock, and so does the time since `since`.
 */
export function describeTrace(trace: Trace): { icon: IconName; tone: Tone; label?: string; timer?: Timer; count?: number; since?: number } {
  switch (trace.kind) {
    case "offline":
      return { icon: "wifi-off", tone: "warning" };
    case "battery":
      return { icon: "battery-low", tone: "warning", label: t("battery.percent", { percent: trace.percent }) };
    case "break-question":
      return { icon: "bell", tone: "progress", label: t("timer.trace"), timer: trace.timer };
    case "timer":
      return { icon: "bell", tone: isBreak(trace.timer) ? "success" : "progress", timer: trace.timer };
    case "claude":
      return { icon: "running", tone: "warning", label: t("claude.trace"), count: trace.running };
    case "github":
      return { icon: "running", tone: "progress", label: trace.run.name, since: trace.run.started };
    case "notes":
      return { icon: "bell", tone: "note", label: t("notes.trace", { count: trace.count }) };
    case "missed":
      return { icon: "bell", tone: "notification", label: t("missed.trace", { count: trace.count }) };
    case "music":
      return { icon: trace.playing ? "play" : "paused", tone: "music" };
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
