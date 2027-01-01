import type { ReactElement, ReactNode, Ref } from "react";
import { PIN } from "../assets/theme/island.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { useQuiet } from "./quiet.ts";
import type { Tone } from "./tone.ts";
import { useComes } from "./useComes.ts";

interface Props {
  /** What `useCardMoves` knows the row by. */
  id?: string;
  /** An element when it becomes another one while the row stays. */
  icon: IconName | ReactElement;
  tone: Tone;
  title: string;
  /** A pin beside the title. */
  pinned?: boolean;
  /** A word beside the title. */
  tag?: string;
  /** For a tag that comes and goes (`useComes`). */
  tagRef?: Ref<HTMLSpanElement>;
  detail: ReactNode;
  /** What its styles know it by, such as an app that is closing. */
  state?: string;
  /** The whole row can be pressed. */
  onClick?: () => void;
  /** At the right end. */
  children?: ReactNode;
}

/** One row of a list, 44 px high (`List Row` in Figma). */
export function ListRow({ id, icon, tone, title, pinned, tag, tagRef, detail, state, onClick, children }: Props) {
  const pin = useComes<HTMLSpanElement>(PIN, useQuiet());
  return (
    <li className="row" data-key={id} data-state={state}>
      <span className="tile" data-tone={tone}>
        {typeof icon === "string" ? <Icon name={icon} /> : icon}
      </span>
      <span className="words">
        <strong>
          {title}
          {pinned && (
            <span ref={pin}>
              <Icon name="pin" />
            </span>
          )}
          {tag && <span className="tag" ref={tagRef}>{tag}</span>}
        </strong>
        <span>{detail}</span>
      </span>
      {children}
      {onClick && <button type="button" className="press" aria-label={title} onClick={onClick} />}
    </li>
  );
}
