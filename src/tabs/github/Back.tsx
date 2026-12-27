import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { IconButton } from "../../ui/Button.tsx";

interface Props {
  title: string;
  /** Beside the title. An error is red. */
  note?: string;
  /** After the note, and never cut short. */
  noteEnd?: string | null;
  isError?: boolean;
  onBack: () => void;
  children?: ReactNode;
}

/** The top row of a screen that lies over the lists. */
export function Back({ title, note, noteEnd, isError, onBack, children }: Props) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("github.back")} onClick={onBack} />
      <h2>{title}</h2>
      <small data-tone={isError ? "error" : undefined}>
        <span>{note}</span>
        {noteEnd && <span>, {noteEnd}</span>}
      </small>
      {children}
    </header>
  );
}
