import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useSyncExternalStore } from "react";

/**
 * Something the Rust side owns, keeps and changes, such as the timers. It answers to the command `name`, tells of
 * each change as `island://<name>`, and does what the command `act_on_<name>` asks. Outside the tabs, because it goes on
 * while the island is closed.
 */
export function rustState<State extends object, Action>(name: string, empty: State) {
  let state = empty;
  const listeners = new Set<() => void>();

  function set(next: State) {
    state = next;
    for (const listener of listeners) listener();
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  /** Called once at the start. Ends when the state is known, so that the first drawing has it. */
  async function start(): Promise<void> {
    if (!isTauri()) {
      // To try it by hand: dispatchEvent(new CustomEvent("timers", { detail: { sound: false } }))
      if (import.meta.env.DEV) window.addEventListener(name, (e) => set({ ...state, ...(e as CustomEvent<Partial<State>>).detail }));
      return;
    }
    // Asked for again once listening, so no change since the start is missed.
    listen<State>(`island://${name}`, (event) => set(event.payload))
      .then(() => invoke<State>(name))
      .then(set)
      .catch(console.error);
    try {
      set(await invoke<State>(name));
    } catch (error) {
      console.error(error);
    }
  }

  let last: Promise<unknown> = Promise.resolve();

  /** As `act`, and ends when it is done. */
  function ask(action: Action): Promise<unknown> {
    // One after the other: the Rust side takes them up on several threads.
    if (isTauri()) last = last.then(() => invoke(`act_on_${name}`, { action })).catch(console.error);
    else console.info(name, action);
    return last;
  }

  /** The Rust side does it, and tells how the state is then. */
  const act = (action: Action) => void ask(action);

  /** Only a part of it, a number, a text or an object it keeps: what draws it is not drawn again for the rest. */
  const usePart = <Part>(part: (state: State) => Part): Part => useSyncExternalStore(subscribe, () => part(state));

  return { use: (): State => useSyncExternalStore(subscribe, () => state), usePart, start, act, ask };
}
