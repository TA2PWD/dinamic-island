import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { IconName } from "../../assets/icons/names.ts";
import { HOME, JUST_SHOWN_MS } from "../../assets/theme/island.ts";
import type { BatteryRing } from "../../batteries/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Icon } from "../../ui/Icon.tsx";
import { curve, isStill } from "../../ui/motion.ts";

const ICONS: Record<BatteryRing["kind"], IconName> = {
  computer: "computer",
  headphones: "headphones",
  mouse: "mouse",
  other: "bluetooth",
};

/** `Battery Card Wide` in Figma: a ring for the computer and for each connected device. The rings come one after the other and fill when the music makes way for them, and glide to a new charge; neither as the tab opens (`isQuiet`). */
export function BatteryCard({ rings, isQuiet }: { rings: BatteryRing[]; isQuiet: () => boolean }) {
  useLanguage();
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (isQuiet() || isStill()) return;
    const easing = curve("--motion-home-curve");
    const coming = [...(list.current?.children ?? [])].flatMap((ring, i) => {
      const wait = { delay: HOME.card.waitMs + i * HOME.nextMs, fill: "backwards" } as const;
      const value = ring.querySelector("circle + circle");
      return [
        ring.animate({ opacity: [0, 1] }, { ...wait, duration: HOME.ringMs, easing: "ease-out" }),
        ring.animate({ scale: [HOME.small, "1"] }, { ...wait, duration: HOME.ringMs, easing }),
        ...(value ? [value.animate({ strokeDasharray: ["0 2", getComputedStyle(value).strokeDasharray] }, { ...wait, duration: HOME.fillMs, easing })] : []),
      ];
    });
    return () => {
      for (const animation of coming) animation.cancel();
    };
  }, []);
  const [glides, setGlides] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setGlides(true), JUST_SHOWN_MS);
    return () => {
      clearTimeout(timer);
      setGlides(false);
    };
  }, []);
  return (
    <ul ref={list} className="card batteries" data-count={rings.length} data-glides={glides || undefined}>
      {rings.map(({ kind, name, percent, low }, i) => {
        const label = name ?? t("home.computer");
        return (
          <li key={`${i} ${label}`} data-tone={low ? "warning" : "neutral"} title={label}>
            <span role="img" aria-label={label}>
              <svg className="ring" viewBox="0 0 32 32" aria-hidden>
                <circle cx="16" cy="16" r="14" />
                <circle cx="16" cy="16" r="14" pathLength="1" strokeDasharray={`${percent / 100} 2`} />
              </svg>
              <Icon name={ICONS[kind]} />
            </span>
            <strong>{t("battery.percent", { percent })}</strong>
          </li>
        );
      })}
    </ul>
  );
}
