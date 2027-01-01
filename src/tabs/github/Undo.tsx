import { useLayoutEffect, useRef } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { act } from "../../github/store.ts";
import { Button } from "../../ui/Button.tsx";
import { isStill } from "../../ui/motion.ts";

/** Opens the issue again that was closed at `closedAt`. Its ground empties from left to right for as long as it can. */
export function Undo({ closedAt }: { closedAt: number | null }) {
  useLanguage();
  const left = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const ground = left.current;
    if (!ground || closedAt === null || isStill()) return;
    const emptying = ground.animate({ clipPath: ["inset(0 0 0 0%)", "inset(0 0 0 100%)"] }, { duration: GITHUB.undoMs, fill: "forwards" });
    // It may have been hidden meanwhile.
    emptying.currentTime = Math.min(Date.now() - closedAt, GITHUB.undoMs);
    return () => {
      // The copy that goes has as much left.
      ground.style.clipPath = getComputedStyle(ground).clipPath;
      emptying.cancel();
    };
  }, [closedAt]);
  return (
    <Button className="button undo" onClick={() => act({ do: "undo" })}>
      {t("github.undo")}
      <span className="left" ref={left} aria-hidden>
        {t("github.undo")}
      </span>
    </Button>
  );
}
