import { invoke, isTauri } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { rustState } from "../rustState.ts";
import { EMPTY, type Action, type Ask, type Detail, type Failed, type Repos } from "./state.ts";

export const { use: useRepos, start: startRepos, act } = rustState<Repos, Action>("repos", EMPTY);

/** How often what is on the screen is read again: all repos, one of them, and what a command writes. */
const EVERY_ALL = 30_000;
const EVERY_ONE = 10_000;
const EVERY_OUTPUT = 1000;

/** Does it in the repo, and gives why it was not done; `null` when it was. */
export async function askRepo(path: string, ask: Ask): Promise<Failed | null> {
  if (!isTauri()) return null;
  return invoke("ask_repo", { path, ask }).then(
    () => null,
    (failed: Failed) => failed,
  );
}

/** Calls `read` now and then again and again, never twice at a time, while the component is on the screen. */
function useAgain(read: () => Promise<unknown>, every: number) {
  useEffect(() => {
    let left = false;
    let timer = 0;
    const go = async () => {
      await read();
      if (!left) timer = window.setTimeout(() => void go(), every);
    };
    void go();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [read, every]);
}

/** Keeps the repos up to date while they are on the screen. */
export function useLook() {
  useAgain(
    useCallback(async () => act({ do: "look" }), []),
    EVERY_ALL,
  );
}

/** These repos are on the screen, so what is new on GitHub is asked for. The Rust side sees to it that it is not too often. */
export function useFetch(paths: readonly string[]) {
  // A path of Windows has no line break.
  const all = paths.join("\n");
  useAgain(
    useCallback(async () => {
      if (all) act({ do: "fetch", paths: all.split("\n") });
    }, [all]),
    EVERY_ALL,
  );
}

/** What is in one repo; `null` until it was read. `read` reads it at once. */
export function useDetail(path: string) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [failed, setFailed] = useState<Failed | null>(null);
  const read = useCallback(async () => {
    if (!isTauri()) return;
    try {
      setDetail(await invoke<Detail>("repo_detail", { path }));
      setFailed(null);
    } catch (failed) {
      setFailed(failed as Failed);
    }
  }, [path]);
  useAgain(read, EVERY_ONE);
  return { detail, failed, read };
}

/** The last lines a command has written; `null` until they were read. */
export function useOutput(id: number): string[] | null {
  const [lines, setLines] = useState<string[] | null>(null);
  const read = useCallback(async () => {
    if (isTauri()) setLines(await invoke<string[] | null>("command_output", { id }).catch(() => null));
  }, [id]);
  useAgain(read, EVERY_OUTPUT);
  return lines;
}
