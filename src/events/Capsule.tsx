import { memo } from "react";
import { useLanguage } from "../i18n/index.ts";
import { Icon } from "../ui/Icon.tsx";
import type { IslandEvent } from "./catalogue.ts";
import { describe } from "./describe.ts";

export const Capsule = memo(function Capsule({ event }: { event: IslandEvent }) {
  useLanguage();
  const { icon, tone, title, detail, action } = describe(event);
  return (
    <>
      <span className="medallion" data-tone={tone}>
        <Icon name={icon} />
      </span>
      <span className="words">
        <strong>{title}</strong>
        <span>{detail}</span>
      </span>
      {/* A press anywhere on the capsule opens the island; the button says so. */}
      {action && (
        <button type="button" data-tone={tone}>
          {action}
        </button>
      )}
    </>
  );
});
