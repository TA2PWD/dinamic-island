import { useLayoutEffect, useRef } from "react";
import { Button } from "./Button.tsx";
import { isStill } from "./motion.ts";

interface Props {
  label: string;
  /** When it was done; `null` when that is not known. */
  since: number | null;
  /** For so long it can be undone. */
  ms: number;
  onUndo: () => void;
}

/** Undoes what was done at `since`. Its ground empties from left to right for as long as it can. */
export function Undo({ label, since, ms, onUndo }: Props) {
  const left = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const ground = left.current;
    if (!ground || since === null || isStill()) return;
    const emptying = ground.animate({ clipPath: ["inset(0 0 0 0%)", "inset(0 0 0 100%)"] }, { duration: ms, fill: "forwards" });
    // It may have been hidden meanwhile.
    emptying.currentTime = Math.min(Date.now() - since, ms);
    return () => {
      // The copy that goes has as much left.
      ground.style.clipPath = getComputedStyle(ground).clipPath;
      emptying.cancel();
    };
  }, [since, ms]);
  return (
    <Button className="button undo" onClick={onUndo}>
      {label}
      <span className="left" ref={left} aria-hidden>
        {label}
      </span>
    </Button>
  );
}
