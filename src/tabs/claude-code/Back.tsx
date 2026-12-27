import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { IconButton } from "../../ui/Button.tsx";

/** The top row of a screen that lies over the tab's views. */
export function Back({ title, note, onBack, children }: { title: string; note?: string; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("claude.back")} onClick={onBack} />
      <h2>{title}</h2>
      <small>{note}</small>
      {children}
    </header>
  );
}
