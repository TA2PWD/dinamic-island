import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { IconButton } from "../../ui/Button.tsx";

/** The top row of a screen that lies over the first one. */
export function Top({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("sound.back")} onClick={onBack} />
      <h2>{title}</h2>
      {children}
    </header>
  );
}
