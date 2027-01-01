import { useRef, type ReactNode } from "react";
import { useQuiet } from "../../ui/quiet.ts";
import { useJoins } from "./moves.ts";

/** One card, or what holds two side by side: the two become the one, and the other way round. */
export function Joined({ isOne, children }: { isOne: boolean; children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null);
  useJoins(place, isOne, useQuiet());
  return (
    <div className="joined" ref={place}>
      {children}
    </div>
  );
}
