import type { ReactNode } from "react";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import type { Tone } from "../../ui/tone.ts";

interface Props {
  icon: IconName;
  tone?: Tone;
  title: string;
  detail: string;
  children?: ReactNode;
}

/** A card with only something to say, in place of a list or of a whole screen. */
export function Empty({ icon, tone = "neutral", title, detail, children }: Props) {
  return (
    <div className="empty" data-tone={tone}>
      <span className="tile">
        <Icon name={icon} />
      </span>
      <strong>{title}</strong>
      <small>{detail}</small>
      {children}
    </div>
  );
}
