import type { ReactNode } from "react";
import { useLanguage } from "../../i18n/index.ts";
import { Icon, type IconName } from "../../ui/Icon.tsx";

/** Something is not there, or is not allowed, in place of the whole tab. */
export function Missing({ icon, title, detail, children }: { icon: IconName; title: string; detail: string; children: ReactNode }) {
  useLanguage();
  return (
    <div className="card missing">
      <span className="tile">
        <Icon name={icon} />
      </span>
      <strong>{title}</strong>
      <small>{detail}</small>
      <div>{children}</div>
    </div>
  );
}
