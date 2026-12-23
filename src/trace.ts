import { invoke, isTauri } from "@tauri-apps/api/core";

/**
 * Timing marks for measuring how fast the island answers, written by the Rust side
 * (src-tauri/src/trace.rs). Off unless the app was started with `ISLAND_TRACE`.
 */
let on = false;
/** Marks made before the Rust side has said whether tracing is on. */
let early: [number, string, string][] | null = [];

/** Milliseconds since the Unix epoch, on the clock the Rust side uses too. */
const nowMs = () => performance.timeOrigin + performance.now();

function send(at: number, name: string, detail: string) {
  invoke("trace", { at, name, detail }).catch(console.error);
}

function markAt(at: number, name: string, detail: string) {
  if (on) send(at, name, detail);
  else early?.push([at, name, detail]);
}

export function mark(name: string, detail = "") {
  markAt(nowMs(), name, detail);
}

/**
 * Marks for the frame that shows the last change: `<name>-begin` when that frame began (the time its
 * `requestAnimationFrame` callbacks are given), and `<name>` once it is drawn, when the next frame's
 * callbacks run. The second carries the gap between the two frames: the refresh as the page sees it.
 */
export function markFrame(name: string, detail = "") {
  if (!on && !early) return;
  requestAnimationFrame((first) => {
    markAt(performance.timeOrigin + first, `${name}-begin`, detail);
    // A message posted now is handled once the page has done its part of this frame: style, layout, paint.
    const channel = new MessageChannel();
    channel.port1.onmessage = () => mark(`${name}-painted`, detail);
    channel.port2.postMessage(null);
    requestAnimationFrame((second) => mark(name, `${detail} gap=${(second - first).toFixed(1)}`));
  });
}

/**
 * One mark with the gaps between frames for the next `ms` milliseconds: how many frames there were, the
 * median gap and the longest, in milliseconds.
 */
export function markFrames(name: string, detail: string, ms: number) {
  if (!on && !early) return;
  const gaps: number[] = [];
  let last: number | null = null;
  const end = performance.now() + ms;
  const step = (t: number) => {
    if (last !== null) gaps.push(t - last);
    last = t;
    if (t < end) requestAnimationFrame(step);
    else {
      gaps.sort((a, b) => a - b);
      const median = gaps[Math.floor(gaps.length / 2)] ?? 0;
      mark(name, `${detail} frames=${gaps.length} median=${median.toFixed(1)} max=${(gaps.at(-1) ?? 0).toFixed(1)}`);
    }
  };
  requestAnimationFrame(step);
}

export async function startTrace() {
  on = isTauri() && (await invoke<boolean>("trace_on").catch(() => false));
  if (on) for (const [at, name, detail] of early ?? []) send(at, name, detail);
  early = null;
}
