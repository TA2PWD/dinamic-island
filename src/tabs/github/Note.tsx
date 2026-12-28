import { useState, type ReactNode } from "react";

/** Something the user should know before they go on: a yellow strip, with a button at its end if there is something to do. */
export function Note({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="note" data-tone="warning" role="status">
      <span>{text}</span>
      {children}
    </div>
  );
}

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
