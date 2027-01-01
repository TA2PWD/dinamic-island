import { age } from "../events/describe.ts";
import { t } from "../i18n/index.ts";
import type { Checks, Issue, Pull, Run, Scope } from "./state.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const WEEK = 7 * DAY;

/** The repo's name; with its owner, unless that is the user. */
export const repoText = (repo: string, login: string) => (repo.startsWith(`${login}/`) ? repo.slice(login.length + 1) : repo);

/** "now", "8 min", "yesterday", "3 days", "2 wk". */
export function whenText(ms: number): string {
  if (ms >= WEEK) return t("github.weeks", { count: Math.floor(ms / WEEK) });
  return ms >= DAY && ms < 2 * DAY ? t("github.yesterday") : age(ms);
}

/** The same in a sentence: "just now", "8 min ago", "yesterday". */
export function agoText(ms: number): string {
  if (ms < MINUTE) return t("github.justNow");
  return ms >= DAY && ms < 2 * DAY ? t("github.yesterday") : t("github.ago", { age: whenText(ms) });
}

/** How long something took: "48 sec", "2 min 14 sec". */
export function tookText(ms: number): string {
  const all = Math.round(ms / 1000);
  const [minutes, seconds] = [Math.floor(all / 60), all % 60];
  if (!minutes) return t("github.took.seconds", { seconds });
  return seconds ? t("github.took.both", { minutes, seconds }) : t("github.took.minutes", { minutes });
}

/** What the tests say; nothing without any. */
export function checksText({ passed, broken, running }: Checks): string | null {
  const all = passed + broken + running;
  if (!all) return null;
  if (broken) return t("github.checks.broken", { count: broken });
  return t(running ? "github.checks.running" : "github.checks.passed", { passed, all });
}

/** Who opened a pull request, when it was not the user. */
export const openerText = ({ author }: Pull, login: string) => (author === login ? null : t("github.pulls.opened", { who: author }));

/** The second line of a pull request. */
export function pullText(pull: Pull, login: string): string {
  const parts = [repoText(pull.repo, login)];
  const opener = openerText(pull, login);
  if (opener) parts.push(opener);
  if (pull.merged !== null) parts.push(t("github.pulls.merged"));
  else if (!pull.draft) {
    const checks = checksText(pull.checks);
    if (checks) parts.push(checks);
    if (pull.conflicts) parts.push(t("github.pulls.conflicts"));
    if (pull.unapproved) parts.push(t("github.pulls.unapproved"));
    else if (pull.approvals) parts.push(t("github.pulls.approvals", { count: pull.approvals }));
  }
  return parts.join(", ");
}

/** What is known before merging: "5/5 tests passed, 2 approvals, no conflicts". */
export function readyText({ checks, approvals, conflicts }: Pull): string {
  const parts = [checksText(checks) ?? t("github.checks.none")];
  if (approvals) parts.push(t("github.pulls.approvals", { count: approvals }));
  if (conflicts !== null) parts.push(t(conflicts ? "github.pulls.conflicts" : "github.pulls.noConflicts"));
  return parts.join(", ");
}

/** The second line of a run: the repo, who started it when it was not the user, the branch, and the commit or the step that broke. */
export function runText({ repo, own, who, branch, step, commit }: Run, login: string): string {
  return [repoText(repo, login), own ? "" : t("github.runs.by", { who }), branch, step ? t("github.runs.brokeIn", { step }) : commit].filter(Boolean).join(", ");
}

/** What a run is called once it has ended: "Build broke". */
export const brokeText = (name: string) => t("github.runs.broke", { name });

/** The second line of an issue: its repo, and whose it is where that is not plain. */
export function issueText({ repo, mine, assignee }: Issue, scope: Scope, login: string): string {
  let whose = "";
  if (mine) whose = t("github.todo.issueDetail");
  else if (scope !== "own") whose = assignee ? t("github.issues.assignee", { who: assignee }) : t("github.issues.free");
  return [repoText(repo, login), whose].filter(Boolean).join(", ");
}
