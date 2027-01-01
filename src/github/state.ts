/** The user's work on GitHub, as the Rust side gives it; the same as in src-tauri/src/github.rs and github_api.rs. Times are in milliseconds. */

import type { Tone } from "../ui/tone.ts";

export type Way = "gh" | "browser" | "token";

/** Why something was not done. */
export type Fail = "ended" | "refused" | "unapproved" | "missing" | "changed" | "service" | "offline";

/** Why signing in did not work. */
export type Problem = "denied" | "expired" | "refused" | "offline" | "service";

export interface Checks {
  passed: number;
  broken: number;
  running: number;
}

export type MergeWay = "squash" | "merge" | "rebase";

export interface Pull {
  repo: string;
  number: number;
  title: string;
  author: string;
  created: number;
  updated: number;
  merged: number | null;
  draft: boolean;
  branch: string;
  base: string;
  /** Its last commit. */
  head: string;
  /** The branch is in another repo, so it is not deleted from here. */
  foreign: boolean;
  files: number;
  added: number;
  removed: number;
  checks: Checks;
  approvals: number;
  /** It needs an approval that is not there. */
  unapproved: boolean;
  /** `null`: GitHub is still finding out. */
  conflicts: boolean | null;
  /** The user may merge it now. */
  ready: boolean;
  ways: MergeWay[];
}

/** Which issues are listed: the user's own, those that nobody is assigned to as well, or all. */
export const SCOPES = ["own", "free", "all"] as const;
export type Scope = (typeof SCOPES)[number];

/** Which pull requests are listed: the user's own, those that concern them as well, or all. */
export const PULL_SCOPES = ["own", "related", "all"] as const;
export type PullScope = (typeof PULL_SCOPES)[number];

export interface Issue {
  repo: string;
  number: number;
  title: string;
  author: string;
  created: number;
  updated: number;
  label: string | null;
  /** The first it is assigned to. */
  assignee: string | null;
  /** Assigned to the user. */
  mine: boolean;
  /** Assigned to the user or opened by them: theirs to close. */
  own: boolean;
  /** Assigned, and not marked as read. */
  waits: boolean;
}

export interface Mention {
  id: string;
  repo: string;
  number: number;
  title: string;
  who: string;
  at: number;
  text: string;
}

export type RunState = "running" | "passed" | "broken" | "other";

export interface Run {
  id: number;
  attempt: number;
  repo: string;
  name: string;
  branch: string;
  /** The first letters of the commit's number, and what it says. */
  commit: string;
  title: string;
  state: RunState;
  started: number;
  took: number | null;
  /** Who started it. */
  who: string;
  /** That is the user. */
  own: boolean;
  /** The step that broke. */
  step: string | null;
  /** It broke and waits for the user. */
  waits: boolean;
}

export interface Repo {
  /** "owner/name". */
  name: string;
  organisation: boolean;
  chosen: boolean;
  /** Its organisation has not approved the island. */
  unapproved: boolean;
}

export interface Broken {
  steps: { name: string; state: RunState; took: number | null }[];
  /** Empty when GitHub does not keep the log any more. */
  lines: { text: string; error: boolean }[];
}

export interface Github {
  way: Way | null;
  login: string;
  /** The account `gh` is signed in to, while the user has yet to sign in. */
  gh: string | null;
  waiting: { code: string } | null;
  problem: Problem | null;
  ready: boolean;
  trouble: Fail | null;
  failed: Fail | null;
  no_runs: boolean;
  all_issues: boolean;
  scope: Scope;
  pull_scope: PullScope;
  /** Only the runs that the user started are listed and told. */
  own_runs: boolean;
  closing: boolean;
  repos: Repo[];
  reviews: Pull[];
  pulls: Pull[];
  issues: Issue[];
  mentions: Mention[];
  runs: Run[];
}

export const EMPTY: Github = {
  way: null,
  login: "",
  gh: null,
  waiting: null,
  problem: null,
  ready: false,
  trouble: null,
  failed: null,
  no_runs: false,
  all_issues: false,
  scope: "own",
  pull_scope: "own",
  own_runs: false,
  closing: false,
  repos: [],
  reviews: [],
  pulls: [],
  issues: [],
  mentions: [],
  runs: [],
};

export type Action =
  | { do: "look" | "use-gh" | "get-code" | "open-page" | "cancel" | "disconnect" | "undo" }
  | { do: "all-issues" | "own-runs"; on: boolean }
  | { do: "issues"; scope: Scope }
  | { do: "pulls"; scope: PullScope }
  | { do: "choose"; repo: string; on: boolean }
  | { do: "read"; key: string }
  | { do: "close"; repo: string; number: number }
  | { do: "open"; address: string };

/** Something sent to GitHub, whose answer the user waits for. */
export type Ask =
  | { do: "comment"; repo: string; number: number; text: string; mention: string | null }
  | { do: "issue"; repo: string; title: string; text: string; labels: string[]; mine: boolean }
  | { do: "take"; repo: string; number: number }
  | { do: "merge"; repo: string; number: number; head: string; way: MergeWay; delete: boolean }
  | { do: "rerun"; repo: string; run: number; broken: boolean };

export const isSignedIn = ({ way, trouble }: Github) => way !== null && trouble !== "ended";

/** Something that waits for the user. `key`: what the Rust side knows it by once it is read. */
export type Todo =
  | { kind: "review"; key: string; at: number; pull: Pull }
  | { kind: "issue"; key: string; at: number; issue: Issue }
  | { kind: "mention"; key: string; at: number; mention: Mention }
  | { kind: "run"; key: string; at: number; run: Run };

/** What waits for the user: the reviews first, as someone else waits for those, then the newest. */
export function todosOf({ reviews, issues, mentions, runs }: Github): Todo[] {
  const others: Todo[] = [
    ...issues.filter(({ waits }) => waits).map((issue): Todo => ({ kind: "issue", key: `issue:${issue.repo}#${issue.number}`, at: issue.updated, issue })),
    ...mentions.map((mention): Todo => ({ kind: "mention", key: `mention:${mention.id}`, at: mention.at, mention })),
    ...runs.filter(({ waits }) => waits).map((run): Todo => ({ kind: "run", key: `run:${run.id}/${run.attempt}`, at: run.started, run })),
  ];
  return [
    ...reviews.map((pull): Todo => ({ kind: "review", key: `review:${pull.repo}#${pull.number}`, at: pull.updated, pull })),
    ...others.sort((a, b) => b.at - a.at),
  ];
}

export function toneOfPull({ merged, draft, checks, unapproved, conflicts }: Pull): Tone {
  if (merged !== null) return "notification";
  if (draft) return "neutral";
  return checks.broken || unapproved || conflicts ? "error" : "success";
}

const SQUARES = 5;

/** How many of the five squares are green, for the lines added and removed; a side that has any has at least one. */
export function greenOf(added: number, removed: number): number {
  const all = added + removed;
  if (!all) return 0;
  const green = Math.round((added / all) * SQUARES);
  return Math.min(Math.max(green, added ? 1 : 0), removed ? SQUARES - 1 : SQUARES);
}

/** The repos under their owners: the user's own first, then the others as they come. */
export function ownersOf(repos: readonly Repo[], login: string): { owner: string; organisation: boolean; repos: Repo[] }[] {
  const owners = new Map<string, Repo[]>();
  for (const repo of repos) {
    const [owner] = repo.name.split("/");
    owners.set(owner, [...(owners.get(owner) ?? []), repo]);
  }
  const all = [...owners].map(([owner, repos]) => ({ owner, organisation: repos[0].organisation, repos }));
  return all.sort((a, b) => Number(b.owner === login) - Number(a.owner === login));
}

const SITE = "https://github.com";
export const pageOfPull = ({ repo, number }: { repo: string; number: number }) => `${SITE}/${repo}/pull/${number}`;
export const pageOfReview = (pull: { repo: string; number: number }) => `${pageOfPull(pull)}/files`;
export const pageOfIssue = ({ repo, number }: { repo: string; number: number }) => `${SITE}/${repo}/issues/${number}`;
export const pageOfRun = ({ repo, id }: { repo: string; id: number }) => `${SITE}/${repo}/actions/runs/${id}`;
/** Where a token is made, with the permission it needs ticked. */
export const TOKEN_PAGE = `${SITE}/settings/tokens/new?scopes=repo&description=Knoll`;
/** Where an organisation is asked to approve the island. The client is the same as in src-tauri/src/github_api.rs. */
export const APPROVAL_PAGE = `${SITE}/settings/connections/applications/Ov23lixlhDT1M4ZK5srV`;
