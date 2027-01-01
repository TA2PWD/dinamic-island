import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Words } from "../../ui/Words.tsx";

interface Props {
  title: string;
  note?: string;
  /** What the note says, when its words change without that, such as how long ago. */
  kind?: string;
  onBack: () => void;
  children?: ReactNode;
}

/** The top row of a screen that lies over the tab's views. */
export function Back({ title, note = "", kind = note, onBack, children }: Props) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("claude.back")} onClick={onBack} />
      <h2>{title}</h2>
      <small>
        <Words kind={kind}>{note}</Words>
      </small>
      {children}
    </header>
  );
}
