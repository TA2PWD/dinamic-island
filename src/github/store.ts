import { invoke, isTauri } from "@tauri-apps/api/core";
import { rustState } from "../rustState.ts";
import { EMPTY, type Action, type Ask, type Broken, type Fail, type Github, type Problem } from "./state.ts";

export const { use: useGithub, start: startGithub, act } = rustState<Github, Action>("github", EMPTY);

/** Sends it, and gives why it was not done; `null` when it was. */
export async function send(ask: Ask): Promise<Fail | null> {
  if (!isTauri()) return null;
  return invoke("send_to_github", { ask }).then(
    () => null,
    (fail: Fail) => fail,
  );
}

/** Gives why the token does not work; `null` when the user is signed in with it. */
export async function signInWith(token: string): Promise<Problem | null> {
  if (!isTauri()) return null;
  return invoke("use_github_token", { token }).then(
    () => null,
    (problem: Problem) => problem,
  );
}

/** Where a run broke, or why that cannot be read. */
export async function readBroken(repo: string, run: number): Promise<Broken | Fail> {
  if (!isTauri()) return { steps: [], lines: [] };
  return invoke<Broken>("github_log", { repo, run }).catch((fail: Fail) => fail);
}

export async function readLabels(repo: string): Promise<string[]> {
  return isTauri() ? invoke<string[]>("github_labels", { repo }) : [];
}
