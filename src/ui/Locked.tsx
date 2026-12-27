import { useLayoutEffect, useRef, useState } from "react";
import { LOCKED, SWAP } from "../assets/theme/island.ts";
import { t, useLanguage } from "../i18n/index.ts";
import { Button } from "./Button.tsx";
import { curve, isStill } from "./motion.ts";
import { Swap } from "./Swap.tsx";

interface Props {
  /** What is not here. */
  title: string;
  /** What that means until then; without one it says why. */
  detail?: string;
  /** Looks whether the list can be read now, and ends when that is known. */
  look: () => Promise<unknown>;
}

/** A tab's list is open in another program and could not be read. It is gone once the list is there. */
export function Locked({ title, detail, look }: Props) {
  useLanguage();
  const [tried, setTried] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const left = useRef<number | null>(null);

  // The button glides along when the words before it become longer.
  useLayoutEffect(() => {
    const now = button.current?.offsetLeft ?? 0;
    const from = (left.current ?? now) - now;
    left.current = now;
    if (from && !isStill()) button.current?.animate({ translate: [`${from}px`, "0px"] }, { duration: SWAP.ms, easing: "ease-out" });
  }, [tried]);

  const refresh = async () => {
    // Looking takes no time to speak of: the turn says that the press was taken. The arrow points to the left.
    if (!isStill()) button.current?.querySelector(".icon")?.animate({ rotate: ["0deg", "-360deg"] }, { duration: LOCKED.turnMs, easing: curve("--motion-spring") });
    await look();
    setTried(true);
    // It said so already.
    if (tried && !isStill()) row.current?.animate({ translate: LOCKED.shake.map((x) => `${x}px`) }, { duration: LOCKED.shakeMs, easing: "ease-in-out" });
  };

  return (
    <div className="locked" ref={row}>
      <i data-tone="warning" />
      <strong>{title}</strong>
      <Swap id={tried ? "still" : "why"} place={tried ? 1 : 0} className="why">
        <div>
          <small>{tried ? t("locked.still") : (detail ?? t("locked.why"))}</small>
        </div>
      </Swap>
      <Button ref={button} primary icon="restart" onClick={() => void refresh()}>
        {t("locked.refresh")}
      </Button>
    </div>
  );
}
