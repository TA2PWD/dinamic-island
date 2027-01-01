/** What the Rust side tells about Claude Code, and what is read from it; the same shapes as in src-tauri/src/claude.rs and the files beside it. */

/** A tool that a session may use only once the user allows it. */
export interface Request {
  id: number;
  /** The name of the folder the session works in. */
  project: string;
  folder: string;
  tool: string;
  /** The file it changes. */
  file: string | null;
  /** The command, what is written into the file, or everything the tool is given. */
  text: string;
  /** `text` is all of it. What is not shown whole cannot be allowed here. */
  whole: boolean;
  /** In milliseconds since the Unix epoch. */
  at: number;
  session: string;
}

/** In the terminal, or in VS Code. */
export type Place = "terminal" | "editor";

/** An open session. Rust sorts them: those that wait first, then running, done and idle ones. */
export interface Session {
  id: string;
  project: string;
  folder: string;
  place: Place;
  /** `done`: a turn has ended since the island knows the session. */
  state: "waiting" | "running" | "done" | "idle";
  /** When it came into this state, in milliseconds since the Unix epoch. */
  since: number;
  model: string | null;
  /** Subagents that are running. */
  agents: number;
  /** The last one first. */
  tools: { tool: string; target: string }[];
  /** What it said last, once a turn has ended. */
  message: string | null;
  /** What it changed in this turn. */
  files: string[];
}

/** What runs behind a session, or has. */
export interface Item {
  id: string;
  project: string;
  kind: "agent" | "command";
  name: string;
  state: "running" | "done" | "failed" | "stopped";
  code: number | null;
  /** Where a server it started can be reached on this computer. */
  port: number | null;
  /** The files a subagent has read. */
  read: number;
  since: number;
  /** There is something to show of what it wrote. */
  output: boolean;
}

/** A session that is no longer open. */
export interface Past {
  id: string;
  project: string;
  folder: string;
  place: Place;
  title: string | null;
  /** In milliseconds since the Unix epoch. */
  at: number;
  pinned: boolean;
}

export interface History {
  /** The pinned ones first, and then the newest. */
  past: Past[];
  /** One was deleted a moment ago, and can come back. */
  deleted: boolean;
}

/** How the island stands in the settings of Claude Code: `old` when it is not there as this app would add it. */
export type Setup = "absent" | "none" | "ready" | "old" | "unreadable";

export interface Limit {
  used_percentage: number;
  /** In seconds since the Unix epoch. */
  resets_at: number | null;
}

export interface Choices {
  /** Permissions can be given from the island. */
  permissions: boolean;
  /** The island tells when a session is done. */
  done: boolean;
  /** But not while its window is in front. */
  behind: boolean;
  /** With a sound, and so for what a session asks. */
  sound: boolean;
  /** The island tells when a limit that was reached is over. */
  renewed: boolean;
}

export interface Claude {
  /** The oldest first. */
  requests: Request[];
  sessions: Session[];
  /** What runs behind them, the newest first. */
  items: Item[];
  /** How full the context of each session is. */
  contexts: { session: string; project: string; percent: number }[];
  /** `null` as long as Claude Code has not told. */
  limits: { five_hour: Limit | null; seven_day: Limit | null };
  setup: Setup;
  /** All hooks are turned off in the settings of Claude Code. */
  off: boolean;
  /** The last change of its settings did not succeed. */
  failed: boolean;
  choices: Choices;
}

export const EMPTY: Claude = {
  requests: [],
  sessions: [],
  items: [],
  contexts: [],
  limits: { five_hour: null, seven_day: null },
  setup: "absent",
  off: false,
  failed: false,
  choices: { permissions: true, done: true, behind: true, sound: false, renewed: true },
};

export type Action =
  | { do: "answer"; id: number; allow: boolean }
  | { do: "look" | "set-up" | "take-out" }
  | { do: "choose"; choices: Choices }
  /** Its window comes forward. */
  | { do: "go"; session: string }
  /** A session of the history goes on, or the command for that is copied. */
  | { do: "resume" | "copy"; id: string }
  | { do: "pin"; id: string; pinned: boolean }
  /** After the time for an undo it goes to the Recycle Bin. */
  | { do: "delete"; id: string }
  | { do: "undo" }
  | { do: "start"; folder: string; place: Place; message: string };

/** Those that work now; the notch counts them. */
export const runningOf = (sessions: readonly Session[]) => sessions.filter(({ state }) => state === "running").length;

/** Where a new session can start: the folders of the sessions, the last used first, each once. */
export function projectsOf(sessions: readonly Session[], past: readonly Past[]): { folder: string; project: string }[] {
  const seen = new Set<string>();
  return [...sessions, ...past.toSorted((a, b) => b.at - a.at)]
    .filter(({ folder }) => {
      const key = folder.toLowerCase();
      return !seen.has(key) && seen.add(key);
    })
    .map(({ folder, project }) => ({ folder, project }));
}

/** How many of `now` were added at its start, when the others are what `before` started with: both keep only the newest. */
export function addedTo(before: readonly string[], now: readonly string[]): number {
  const stayed = (by: number) => now.slice(by).every((one, i) => one === before[i]);
  let by = 0;
  while (!stayed(by)) by++;
  return by;
}

/** Without the user's own folder, as it is often written: "~/Github/ssh-control". */
export const shortFolder = (folder: string) => folder.replace(/^[a-z]:\\users\\[^\\]+/i, "~").replaceAll("\\", "/");

/** In percent; a bar is yellow from here on. */
const NEARLY_FULL = 60;

export const toneOf = (percent: number) => (percent >= NEARLY_FULL ? "warning" : "notification");

/** How much of a limit is used now: nothing, once its time has come round. */
export function usedOf(limit: Limit, now: number): { percent: number; resets: number | null } {
  if (limit.resets_at !== null && limit.resets_at * 1000 <= now) return { percent: 0, resets: null };
  return { percent: Math.round(limit.used_percentage), resets: limit.resets_at };
}

/** The limit that is reached now, and when that is over; with both reached, the later one. */
export function reachedOf({ five_hour, seven_day }: Claude["limits"], now: number): { resets: number | null } | null {
  const reached = [five_hour, seven_day].flatMap((limit) => (limit && usedOf(limit, now).percent >= 100 ? [limit.resets_at] : []));
  return reached.length ? { resets: reached.reduce((a, b) => ((a ?? 0) >= (b ?? 0) ? a : b)) } : null;
}

/** So long after a request came to its place, a press may still have been meant for what was there before. */
export const TOO_SOON_MS = 500;

/** Letters; what is longer does not fit into the capsule. */
const LONGEST_LINE = 44;

/** What a capsule shows of a request, when that is all there is to see. */
export function lineOf({ tool, file, text, whole }: Pick<Request, "tool" | "file" | "text" | "whole">): string | null {
  const line = `${tool}: ${text}`;
  return whole && file === null && line.length <= LONGEST_LINE && !/[\p{C}\p{Zl}\p{Zp}]/u.test(line) ? line : null;
}
