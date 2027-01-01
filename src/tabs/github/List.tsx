import type { ReactNode } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { markOver } from "../../ui/markOver.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { useCardMoves } from "../../ui/useCardMoves.ts";

interface Props {
  /** Another one starts from the top. */
  name: string;
  /** Where a new row comes from, as in `translate`, pushing the others down; without it, it comes once they have made room. */
  from?: string;
  /** Each a `ListRow` with an `id`. */
  children: ReactNode;
}

/** Rows that glide to their places whenever the list changes; over them lie those on their way out. */
export function List({ name, from, children }: Props) {
  const glide = from ? GITHUB.rows : { ...GITHUB.rows, waitMs: GITHUB.rowWaitMs };
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>(name, { small: "1", slide: from, glide, isQuiet: useQuiet() });
  return (
    <div className="list">
      <ul className="rows" ref={rows} onPointerOver={markOver} onPointerLeave={markOver}>
        {children}
      </ul>
      <ul className="rows gone" ref={gone} inert aria-hidden />
    </div>
  );
}
