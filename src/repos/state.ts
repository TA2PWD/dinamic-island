/** The repos on the computer, as the Rust side gives them; the same as in src-tauri/src/repos.rs, git.rs and scripts.rs. Times are in milliseconds. */

import type { Repo } from "../github/state.ts";

/** Why something was not done. */
export type Why =
  | "no-git"
  | "offline"
  | "refused"
  | "diverged"
  | "overwrites"
  | "nameless"
  | "bad-name"
  | "exists"
  | "kept"
  | "nowhere"
  | "gone"
  | "busy"
  | "no-runner"
  | "stopped"
  | "other";

export interface Failed {
  why: Why;
  /** What `git` said, when the island does not know what it means. */
  said: string | null;
}

/** A repo on the computer. */
export interface Local {
  path: string;
  name: string;
  /** "owner/name" on GitHub. */
  github: string | null;
  /** `null`: a commit is checked out, and no branch. */
  branch: string | null;
  /** The branch is on GitHub, too. */
  sent: boolean;
  ahead: number;
  behind: number;
  changes: number;
}

export interface Cloning {
  repo: string;
  percent: number;
  failed: Failed | null;
  into: string;
}

/** A command the island has started. */
export interface Running {
  id: number;
  path: string;
  project: string;
  folder: string;
  name: string;
  with: string;
  started: number;
  port: number | null;
  ended: { at: number; code: number | null } | null;
}

export interface Repos {
  ready: boolean;
  /** `git` was found. */
  git: boolean;
  folders: { path: string; repos: number }[];
  /** The repos that are not among the user's on GitHub are shown, too. */
  others: boolean;
  repos: Local[];
  clones: Cloning[];
  commands: Running[];
}

export const EMPTY: Repos = { ready: false, git: true, folders: [], others: false, repos: [], clones: [], commands: [] };

export interface Change {
  path: string;
  /** `null`: not a text, or too large to count. */
  added: number | null;
  removed: number | null;
  new: boolean;
}

export interface Branch {
  name: string;
  at: number;
  current: boolean;
}

export interface Script {
  /** The folder in the repo; empty for its root. */
  folder: string;
  name: string;
  text: string;
  with: string;
}

export interface Detail {
  changes: Change[];
  branches: Branch[];
  scripts: Script[];
}

export type Action =
  | { do: "look" | "add-folder" | "get-git" }
  | { do: "fetch"; paths: string[] }
  | { do: "remove-folder"; path: string }
  | { do: "others"; on: boolean }
  | { do: "clone"; repo: string; into: string }
  | { do: "stop-clone"; repo: string }
  | { do: "open"; path: string; with: "code" | "folder" | "terminal" }
  | { do: "stop" | "browse"; id: number };

/** Something done in a repo, whose answer the user waits for. */
export type Ask =
  | { do: "pull" | "push" }
  | { do: "commit"; message: string; files: string[] }
  | { do: "switch"; to: string }
  | { do: "branch"; name: string }
  | { do: "start"; folder: string; name: string };

/** One card: a repo on the computer, or one that is only on GitHub. */
export type Card = { key: string; local: Local } | { key: string; local: null; repo: string; clone: Cloning | null };

const isSame = (a: string, b: string | null) => a.toLowerCase() === b?.toLowerCase();

/**
 * The chosen repos, those on the computer first; then, when asked for, the ones that are not among the user's. A chosen one has
 * the same key before and after it was cloned.
 */
export function cardsOf({ repos: locals, clones, others }: Repos, repos: readonly Repo[]): Card[] {
  const chosen = repos.filter((repo) => repo.chosen);
  // Of a second copy of the same repo the key is where it is.
  const copiesOf = (name: string) => locals.filter(({ github }) => isSame(name, github)).map((local, i): Card => ({ key: i ? local.path : name, local }));
  const missing = chosen.filter(({ name }) => !locals.some(({ github }) => isSame(name, github)));
  const strangers = others ? locals.filter(({ github }) => !repos.some(({ name }) => isSame(name, github))) : [];
  return [
    ...chosen.flatMap(({ name }) => copiesOf(name)),
    ...missing.map(({ name }): Card => ({ key: name, local: null, repo: name, clone: clones.find(({ repo }) => repo === name) ?? null })),
    ...strangers.map((local): Card => ({ key: local.path, local })),
  ];
}

/** The cards in the order they had, so that a cloned repo stays where it is. New ones come after them. */
export function inPlace(cards: readonly Card[], before: readonly string[]): Card[] {
  const placeOf = ({ key }: Card) => (before.includes(key) ? before.indexOf(key) : before.length);
  return cards.toSorted((a, b) => placeOf(a) - placeOf(b));
}

export const isGoing = ({ ended }: Running) => ended === null;

/** The last time a command was run, if the island still knows of it. */
export const runOf = (commands: readonly Running[], path: string, { folder, name }: Pick<Script, "folder" | "name">) =>
  commands.find((one) => one.path === path && one.folder === folder && one.name === name);

/** Something on GitHub to get, and nothing of one's own that has to go there first. */
export const isBehind = ({ ahead, behind }: Local) => behind > 0 && ahead === 0;
