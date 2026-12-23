import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon.tsx";
import type { Tone } from "./tone.ts";

interface Props {
  icon: IconName;
  tone: Tone;
  title: string;
  detail: string;
  /** At the right end. */
  children?: ReactNode;
}

/** One row of a list, 44 px high (`List Row` in Figma). */
export function ListRow({ icon, tone, title, detail, children }: Props) {
  return (
    <li className="row">
      <span className="tile" data-tone={tone}>
        <Icon name={icon} />
      </span>
      <span className="words">
        <strong>{title}</strong>
        <span>{detail}</span>
      </span>
      {children}
    </li>
  );
}
