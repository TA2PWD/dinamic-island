import { invoke, isTauri } from "@tauri-apps/api/core";
import { rustState } from "../rustState.ts";
import { EMPTY, type Action, type Plan, type Server, type Tailscale } from "./state.ts";

export const { use: useTailscale, usePart: usePartOfTailscale, start: startTailscale, act, ask } = rustState<Tailscale, Action>("tailscale", EMPTY);

/** As `act`, and tells whether it was done. */
export const tryTo = async (action: Action): Promise<boolean> => (await ask(action)) !== false;

/** What sharing a port would run; `null` when no address is free. */
export async function planShare(port: number, funnel: boolean): Promise<Plan | null> {
  if (isTauri()) return invoke<Plan | null>("plan_share", { port, funnel });
  return { command: `tailscale ${funnel ? "funnel" : "serve"} --bg ${port}`, address: "https://deniz-pc.sirket.ts.net" };
}

/** The servers that run on this computer. */
export async function readServers(): Promise<Server[]> {
  if (isTauri()) return invoke<Server[]>("servers");
  return [
    { port: 3000, name: "Next", project: "web" },
    { port: 5173, name: "Vite", project: "knoll" },
  ];
}

/** What was just let go over the island is for another device. The tab then asks for which. */
export const sendDropped = () => invoke("send_dropped");

/** The same for things on the shelf, which stay there. */
export async function sendShelved(ids: number[]): Promise<void> {
  if (isTauri()) await invoke("send_shelved", { ids });
}
