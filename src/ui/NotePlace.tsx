import { useState, type ReactNode } from "react";

/** Where a note comes and goes: it pushes what is under it down, and lets it up again. */
export function NotePlace({ children }: { children: ReactNode }) {
  // The last note stays drawn while its place closes.
  const [last, setLast] = useState(children);
  if (children && children !== last) setLast(children);
  return (
    <div className="note-place" data-open={children ? "" : undefined} inert={!children}>
      <div>{children || last}</div>
    </div>
  );
}
