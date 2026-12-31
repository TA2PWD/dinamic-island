import type { ReactNode } from "react";
import { colourOf } from "../../calendar/colour.ts";
import { letterOf, type Account } from "../../google/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Icon } from "../../ui/Icon.tsx";

/** The line beside an event: the colours of the calendars it is in. */
export function Bar({ colours }: { colours: readonly (string | null)[] }) {
  return (
    <span className="bar" aria-hidden>
      {colours.map((colour) => (
        <i key={colour ?? ""} style={colourOf(colour)} />
      ))}
    </span>
  );
}

export const Colour = ({ colour }: { colour: string | null }) => <i className="colour" style={colourOf(colour)} aria-hidden />;

export const Letter = ({ account }: { account: Account }) => (
  <span className="letter">
    {letterOf(account)}
    <i data-on={account.ended || undefined} />
  </span>
);

/** The top row of a card: a way back, its name, and something at the right end. */
export function CardHead({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <button type="button" className="back" onClick={onBack} aria-label={t("calendar.back")}>
        <Icon name="back" />
        <h2>{title}</h2>
      </button>
      {children}
    </header>
  );
}

/** One thing to say in the middle of a card, with what can be done about it. */
export function Say({ title, detail, tone, children }: { title: string; detail: string; tone?: string; children?: ReactNode }) {
  return (
    <div className="say">
      <strong>{title}</strong>
      <p data-tone={tone}>{detail}</p>
      {children}
    </div>
  );
}

/** The `Switch` of Figma on its own. */
export function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" className="switch-row toggle" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <i aria-hidden />
    </button>
  );
}

