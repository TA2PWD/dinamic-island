import type { ReactNode } from "react";
import type { Action } from "../../github/state.ts";
import { act } from "../../github/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import type { Tone } from "../../ui/tone.ts";

interface Props {
  icon: IconName;
  tone?: Tone;
  title: string;
  detail?: string;
  /** It stands for what is still being read, which comes out of it (`useGithubMoves`). */
  waits?: boolean;
  children?: ReactNode;
}

/** A card with only something to say, in place of a list. */
export function Empty({ icon, tone = "neutral", title, detail, waits = false, children }: Props) {
  return (
    <div className={waits ? "empty waiting" : "empty"} data-tone={tone} role={waits ? "status" : undefined}>
      <span className="tile">
        <Icon name={icon} />
      </span>
      <strong>{title}</strong>
      {detail && <small>{detail}</small>}
      {children}
    </div>
  );
}

/** On the card of a list that leaves some out: lists them all. */
export function ShowAll({ action }: { action: Action }) {
  useLanguage();
  return (
    <Button primary onClick={() => act(action)}>
      {t("github.showAll")}
    </Button>
  );
}
