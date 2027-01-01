import type { ReactNode } from "react";
import { LINE } from "../assets/theme/island.ts";
import { useQuiet } from "./quiet.ts";
import { useComes, type Comes } from "./useComes.ts";

/** Words that give way to others in their place once they are of another `kind`; those of one kind change at once. `timing`: another way to come. Something around them must be positioned. */
export function Words({ kind, timing = LINE, children }: { kind: string; timing?: Comes; children: ReactNode }) {
  const ref = useComes<HTMLSpanElement>(timing, useQuiet());
  return (
    <span key={kind} ref={ref}>
      {children}
    </span>
  );
}
