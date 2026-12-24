import type { IconName } from "../../assets/icons/names.ts";
import type { BatteryRing } from "../../batteries/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Icon } from "../../ui/Icon.tsx";

const ICONS: Record<BatteryRing["kind"], IconName> = {
  computer: "computer",
  headphones: "headphones",
  mouse: "mouse",
  other: "bluetooth",
};

/** `Battery Card Wide` in Figma: a ring for the computer and for each connected device. */
export function BatteryCard({ rings }: { rings: BatteryRing[] }) {
  useLanguage();
  return (
    <ul className="card batteries" data-count={rings.length}>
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
