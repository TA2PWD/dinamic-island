import type { ReactNode } from "react";
import { ISLAND } from "../assets/theme/island.ts";
import { t, useLanguage } from "../i18n/index.ts";
import { clockDay, clockTime } from "../island/clock.ts";
import { useNow } from "../island/useNow.ts";
import { useSettings } from "../settings.ts";
import { Icon } from "../ui/Icon.tsx";
import type { Tray } from "./store.ts";

/** One end of the outline, from the shoulder to where the lower side begins. The other end is its mirror image. */
const END = (() => {
  const { height, radius } = ISLAND.notch;
  // The middle of a line of one pixel.
  const [curve, corner] = [ISLAND.shoulder + 0.5, radius - 0.5];
  const path = `M0 0A${curve} ${curve} 0 0 1 ${curve} ${curve}V${height - radius}A${corner} ${corner} 0 0 0 ${curve + corner} ${height - 0.5}`;
  return { width: curve + corner, height, path };
})();

/** The outline of a hidden island: dashes that follow the notch and its shoulders. In pieces, so that it is as wide as the notch at every moment. */
function Outline() {
  const end = (
    <svg width={END.width} height={END.height}>
      {/* A length that whole dashes fill: they go on into the lower side. */}
      <path d={END.path} pathLength={48} />
    </svg>
  );
  return (
    <div className="outline" aria-hidden>
      {end}
      <svg height={END.height}>
        <line x2="100%" y1={END.height - 0.5} y2={END.height - 0.5} />
      </svg>
      {end}
    </div>
  );
}

/** A part of the notch that comes and goes; the notch is as wide as those that are there. */
const Part = ({ on, children }: { on: boolean; children: ReactNode }) => (
  <div className="part" data-on={on || undefined} aria-hidden={!on}>
    <div>{children}</div>
  </div>
);

/** The notch at the top of the menu (`Tray Notch` in Figma): how the island is now, or what the menu asks. */
export function Notch({ tray: { stuck, hidden, mutedUntil }, asks }: { tray: Tray; asks?: string }) {
  const language = useLanguage();
  const now = useNow();
  const { hour12, showDate } = useSettings();
  // The first of these that is true.
  const says = asks ? "question" : stuck ? "stuck" : hidden ? "hidden" : mutedUntil !== null ? "muted" : "time";
  return (
    <div className="tray-notch" data-hidden={(hidden && !stuck) || undefined}>
      <div className="solid" />
      <Outline />
      <Part on={says === "question"}>
        <strong>{asks}</strong>
      </Part>
      <Part on={says === "stuck"}>
        <i aria-hidden />
        <strong>{stuck && t("tray.stuck")}</strong>
      </Part>
      <Part on={says === "muted"}>
        <Icon name="moon" />
        <span>{mutedUntil !== null && t("tray.until", { time: mutedUntil })}</span>
      </Part>
      <Part on={says === "hidden"}>
        <Icon name="hide" />
      </Part>
      <Part on={says === "time" || says === "hidden"}>
        <strong>{clockTime(now, language, hour12)}</strong>
        {showDate && <span>{clockDay(now, language)}</span>}
      </Part>
    </div>
  );
}
