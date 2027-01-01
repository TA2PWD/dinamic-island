import type { ReactNode } from "react";

/** Something the user should know before they go on: a yellow strip, with a button at its end if there is something to do. */
export function Note({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="note" data-tone="warning" role="status">
      <span>{text}</span>
      {children}
    </div>
  );
}
