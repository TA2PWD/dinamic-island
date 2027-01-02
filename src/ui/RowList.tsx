import type { ReactNode } from "react";
import { ROWS } from "../assets/theme/island.ts";
import { markOver } from "./markOver.ts";
import { useQuiet } from "./quiet.ts";
import { useCardMoves } from "./useCardMoves.ts";

interface Props {
  /** Another one starts from the top. */
  name: string;
  /** A new row comes from above and pushes the others down; without it, it comes once they have made room. */
  fromAbove?: boolean;
  /** The first row of a list that was seen empty comes too. */
  fromNone?: boolean;
  /** Each a `ListRow` with an `id`, or something else with a `data-key`. */
  children: ReactNode;
}

/** Rows that glide to their places whenever the list changes; over them lie those on their way out. */
export function RowList({ name, fromAbove = false, fromNone = false, children }: Props) {
  const { above, waitMs, ...glide } = ROWS;
  const ways = fromAbove ? { slide: above, glide } : { glide: { ...glide, waitMs } };
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>(name, { small: "1", fromNone, ...ways, isQuiet: useQuiet() });
  return (
    <div className="row-list">
      <ul className="rows" ref={rows} onPointerOver={markOver} onPointerLeave={markOver}>
        {children}
      </ul>
      <ul className="rows gone" ref={gone} inert aria-hidden />
    </div>
  );
}
