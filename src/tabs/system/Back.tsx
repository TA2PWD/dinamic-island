import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { IconButton } from "../../ui/Button.tsx";

/** The top row of a screen that lies over the views. A note of an error is red. */
export function Back({ title, note, isError, onBack, children }: { title: string; note?: string; isError?: boolean; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("system.back")} onClick={onBack} />
      <h2>{title}</h2>
      <small data-tone={isError ? "error" : undefined}>{note}</small>
      {children}
    </header>
  );
}
