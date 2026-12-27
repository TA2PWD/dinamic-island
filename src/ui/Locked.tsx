import { useState } from "react";
import { t, useLanguage } from "../i18n/index.ts";
import { Button } from "./Button.tsx";

interface Props {
  /** What is not here. */
  title: string;
  /** What that means until then; without one it says why. */
  detail?: string;
  /** Looks whether the list can be read now, and ends when that is known. */
  look: () => Promise<unknown>;
}

/** A tab's list is open in another program and could not be read. It is gone once the list is there. */
export function Locked({ title, detail, look }: Props) {
  useLanguage();
  const [tried, setTried] = useState(false);
  return (
    <div className="locked">
      <i data-tone="warning" />
      <strong>{title}</strong>
      <small>{tried ? t("locked.still") : (detail ?? t("locked.why"))}</small>
      <Button primary icon="restart" onClick={() => void look().then(() => setTried(true))}>
        {t("locked.refresh")}
      </Button>
    </div>
  );
}
