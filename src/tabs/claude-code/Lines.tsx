import { useLayoutEffect, useRef, useState } from "react";
import { CLAUDE } from "../../assets/theme/island.ts";
import { addedTo } from "../../claude/state.ts";
import { curve, isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { come } from "./moves.ts";

interface Drawn {
  text: string;
  lines: string[];
  /** The number of its first line; the others count on, and each line keeps its own. */
  first: number;
}

/** How many lines stand at the end of `now` that `before` did not have. */
function newIn(before: string[], now: string[]): number {
  const newest = before.toReversed();
  // Only the end of it is read, and the first line may have been cut.
  const whole = now.slice(1).reverse();
  const added = addedTo(newest, whole);
  // Of the last one only a part may have been written.
  return added < whole.length ? added : addedTo(newest.slice(1), whole);
}

/** What a command wrote. The first lines come one by one, and what it writes then slides in from below. The end stays in view unless the user has scrolled up. */
export function Lines({ text }: { text: string }) {
  const isQuiet = useQuiet();
  const box = useRef<HTMLPreElement>(null);
  const followsEnd = useRef(true);
  /** The last two lines and where they were seen: one of them is still there when others come. */
  const last = useRef<{ line: HTMLElement; top: number }[] | null>(null);
  const [drawn, setDrawn] = useState<Drawn>({ text: "", lines: [], first: 0 });
  let { lines, first } = drawn;
  if (drawn.text !== text) {
    lines = text.replace(/\r?\n$/, "").split(/\r?\n/);
    first = drawn.first + drawn.lines.length + newIn(drawn.lines, lines) - lines.length;
    setDrawn({ text, lines, first });
  }

  useLayoutEffect(() => {
    const pre = box.current;
    if (!pre) return;
    const before = last.current;
    if (followsEnd.current) pre.scrollTo(0, pre.scrollHeight);
    const all = [...pre.children] as HTMLElement[];
    const top = pre.getBoundingClientRect().top;
    const placeOf = (line: HTMLElement) => line.getBoundingClientRect().top - top;
    last.current = all.slice(-2).map((line) => ({ line, top: placeOf(line) }));
    if (isStill() || isQuiet()) return;
    /** Those that can be seen, also while they still lie so much lower. */
    const inView = (lower = 0) => all.filter((line) => placeOf(line) < pre.clientHeight && placeOf(line) + line.offsetHeight > -lower);
    const { ms, waitMs, nextMs } = CLAUDE.lines;
    // With its scrollbar.
    if (!before) return come([pre], waitMs), come(inView(), waitMs, nextMs);
    const anchor = before.findLast(({ line }) => line.isConnected);
    const added = anchor ? all.slice(all.indexOf(anchor.line) + 1) : inView();
    come(added, 0);
    const by = anchor && followsEnd.current ? anchor.top - placeOf(anchor.line) : 0;
    if (by > 0) for (const line of inView(by)) line.animate({ translate: [`0px ${by}px`, "0px 0px"] }, { duration: ms, easing: curve("--motion-claude-curve") });
  }, [text]);

  return (
    <pre
      ref={box}
      onScroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => {
        followsEnd.current = scrollTop + clientHeight >= scrollHeight - 2;
      }}
    >
      {lines.map((line, i) => (
        <span key={first + i} className="line">
          {line}
        </span>
      ))}
    </pre>
  );
}
