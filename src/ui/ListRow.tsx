import type { ReactNode, Ref } from "react";
import { Icon, type IconName } from "./Icon.tsx";
import type { Tone } from "./tone.ts";

interface Props {
  /** What `useCardMoves` knows the row by. */
  id?: string;
  icon: IconName;
  tone: Tone;
  title: string;
  /** A pin beside the title. */
  pinned?: boolean;
  /** A word beside the title. */
  tag?: string;
  /** For a tag that comes and goes (`useComes`). */
  tagRef?: Ref<HTMLSpanElement>;
  detail: ReactNode;
  /** The whole row can be pressed. */
  onClick?: () => void;
  /** At the right end. */
  children?: ReactNode;
}

/** One row of a list, 44 px high (`List Row` in Figma). */
export function ListRow({ id, icon, tone, title, pinned, tag, tagRef, detail, onClick, children }: Props) {
  return (
    <li className="row" data-key={id}>
      <span className="tile" data-tone={tone}>
        <Icon name={icon} />
      </span>
      <span className="words">
        <strong>
          {title}
          {pinned && <Icon name="pin" />}
          {tag && <span className="tag" ref={tagRef}>{tag}</span>}
        </strong>
        <span>{detail}</span>
      </span>
      {children}
      {onClick && <button type="button" className="press" aria-label={title} onClick={onClick} />}
    </li>
  );
}
