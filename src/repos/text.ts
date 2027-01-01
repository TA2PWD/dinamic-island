import { t } from "../i18n/index.ts";
import type { Tone } from "../ui/tone.ts";
import { isGoing, type Failed, type Local, type Running, type Script } from "./state.ts";

export const whyText = ({ why, said }: Failed) => (why === "other" && said ? said : t(`github.local.why.${why}`));

/** What stands beside the branch on a card: the first of these that holds. */
export function stateText({ path, ahead, behind, changes }: Local, commands: readonly Running[]): { text: string; tone?: Tone } | null {
  const running = commands.find((one) => one.path === path && isGoing(one));
  if (running) return { text: t("github.local.runs", { name: running.name }), tone: "success" };
  if (behind) return { text: t("github.local.behind", { count: behind }), tone: "info" };
  if (ahead) return { text: t("github.local.ahead", { count: ahead }) };
  return changes ? { text: t("github.local.changes", { count: changes }) } : null;
}

/** Beside the name of the repo: "main, 2 commits not pushed", in the two parts of which the second changes. */
export function standsText({ branch, sent, ahead, behind }: Local): [string, string] {
  const name = branch ?? t("github.local.detached");
  let rest = "";
  // With both there is only room for the short ones.
  if (ahead && behind) rest = `${t("github.local.ahead", { count: ahead })}, ${t("github.local.behind", { count: behind })}`;
  else if (ahead) rest = t("github.local.aheadLong", { count: ahead });
  else if (behind) rest = t("github.local.behindLong", { count: behind });
  else if (branch && !sent) rest = t("github.local.unsent");
  return [rest ? `${name}, ` : name, rest];
}

/** "dev", or "web: dev" for a command of a folder in the repo. */
export const scriptText = ({ folder, name }: Pick<Script, "folder" | "name">) => (folder ? `${folder}: ${name}` : name);

/** What is run: "npm run dev". */
export const lineText = ({ with: runner, name }: Pick<Script, "with" | "name">) => `${runner} run ${name}`;

/** How a command ended: "exit 1", "done". */
export function endText({ code }: { code: number | null }): string {
  if (code === 0) return t("github.local.ended");
  return code === null ? t("github.local.broke") : t("github.local.exit", { code });
}

/** The tone of a line a command wrote, from the words servers and compilers use. */
export function toneOfLine(line: string): Tone | undefined {
  if (/\b(error|failed|failure)\b/i.test(line) && !/\b(0|no) (errors?|failed|failures?)\b/i.test(line)) return "error";
  return /\bready\b/i.test(line) ? "success" : undefined;
}

/** Lines that only go with the others: what is run, where an error came from, and what has a time before it. */
export const isAside = (line: string) => /^(> |\s+at |\d\d?[:.]\d\d[:.]\d\d\b)/.test(line);

/** Without the empty lines a runner begins with. */
export const fromFirst = (lines: readonly string[]) => lines.slice(Math.max(0, lines.findIndex((line) => line.trim() !== "")));
