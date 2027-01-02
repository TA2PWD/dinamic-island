import { memo, useState } from "react";
import { act as actOnCalendar } from "../calendar/store.ts";
import { TOO_SOON_MS } from "../claude/state.ts";
import { act as actOnClaude } from "../claude/store.ts";
import { act as actOnGithub, send } from "../github/store.ts";
import { useLanguage } from "../i18n/index.ts";
import { CoverRing, Equaliser } from "../music/Live.tsx";
import { act as actOnNotes } from "../notes/store.ts";
import { useSettings } from "../settings.ts";
import { act as actOnSound } from "../sound/store.ts";
import { act as actOnSystem } from "../system/store.ts";
import { act as actOnTailscale } from "../tailscale/store.ts";
import { Left, Ring } from "../timers/Live.tsx";
import { act } from "../timers/store.ts";
import { Icon } from "../ui/Icon.tsx";
import { describeCapsule } from "./describe.ts";
import type { Current } from "./queue.ts";

interface Props {
  told: Current;
  /** The capsule is on show, not only drawn. */
  seen: boolean;
  /** A button did what it says; the island stays closed. */
  onAnswer: () => void;
  /** The pointer has come to the buttons, or has left them. */
  onButtons: (over: boolean) => void;
}

export const Capsule = memo(function Capsule({ told, seen, onAnswer, onButtons }: Props) {
  useLanguage();
  const { event } = told;
  const { icon, tone, title, detail, whole, buttons } = describeCapsule(told, useSettings().hour12);
  /** Each event has a capsule of its own, which may come under a pointer that was about to press another. */
  const [came] = useState(() => performance.now());
  /** Its medallion is a ring that empties; only of one that was just set is the time left told in large. */
  const timer = event.kind === "timer-set" || event.kind === "last-minute" || event.kind === "break-began" || event.kind === "round-began" ? event.timer : null;
  const music = event.kind === "music-started" || event.kind === "music-paused";
  return (
    <>
      <span className="medallion" data-tone={tone} data-paused={event.kind === "music-paused" || undefined}>
        {timer && <Ring timer={timer} seconds />}
        {music && <CoverRing seen={seen} />}
        {!timer && !music && <Icon name={icon} />}
      </span>
      <span className="words">
        <strong>{timer && event.kind === "timer-set" ? <Left timer={timer} seconds /> : title}</strong>
        <span data-whole={whole || undefined}>{detail}</span>
      </span>
      {music && (
        <span className="sign" data-tone={tone}>
          {event.kind === "music-started" ? <Equaliser seen={seen} /> : <Icon name={icon} />}
        </span>
      )}
      {buttons && (
        <span className="buttons" onPointerEnter={() => onButtons(true)} onPointerLeave={() => onButtons(false)}>
          {buttons.map(({ label, icon, tone: own, act: action, onNotes, onClaude, onGithub, toGithub, onSystem, onSound, onTailscale, later, join }) => (
            <button
              key={label}
              type="button"
              data-tone={own ?? tone}
              aria-label={icon && label}
              onClick={(press) => {
                // A press anywhere else on the capsule opens the island, and so does a button that does nothing itself.
                if (!action && !onNotes && !onClaude && !onGithub && !toGithub && !onSystem && !onSound && !onTailscale && !later && !join) return;
                press.stopPropagation();
                if (onClaude && performance.now() - came < TOO_SOON_MS) return;
                if (action) act(action);
                if (onNotes) actOnNotes(onNotes);
                if (onClaude) actOnClaude(onClaude);
                if (onGithub) actOnGithub(onGithub);
                if (toGithub) void send(toGithub);
                if (onSystem) actOnSystem(onSystem);
                if (onSound) actOnSound(onSound);
                if (onTailscale) actOnTailscale(onTailscale);
                if (join) actOnCalendar({ do: "join", id: join });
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
