import { memo } from "react";
import { useLanguage } from "../i18n/index.ts";
import { useSettings } from "../settings.ts";
import { Left, Ring } from "../timers/Live.tsx";
import { act } from "../timers/store.ts";
import { Icon } from "../ui/Icon.tsx";
import type { IslandEvent } from "./catalogue.ts";
import { describe } from "./describe.ts";

interface Props {
  event: IslandEvent;
  /** A button did what it says; the island stays closed. */
  onAnswer: () => void;
}

export const Capsule = memo(function Capsule({ event, onAnswer }: Props) {
  useLanguage();
  const { icon, tone, title, detail, buttons } = describe(event, useSettings().hour12);
  const timer = event.kind === "timer-set" ? event.timer : null;
  return (
    <>
      <span className="medallion" data-tone={tone}>
        {timer ? <Ring timer={timer} seconds /> : <Icon name={icon} />}
      </span>
      <span className="words">
        <strong>{timer ? <Left timer={timer} seconds /> : title}</strong>
        <span>{detail}</span>
      </span>
      {buttons && (
        <span className="buttons">
          {buttons.map(({ label, icon, tone: own, act: action }) => (
            <button
              key={label}
              type="button"
              data-tone={own ?? tone}
              aria-label={icon && label}
              onClick={(press) => {
                // A press anywhere else on the capsule opens the island, and so does a button that does nothing itself.
                if (!action) return;
                press.stopPropagation();
                act(action);
                onAnswer();
              }}
            >
              {icon ? <Icon name={icon} /> : label}
            </button>
          ))}
        </span>
      )}
    </>
  );
});
