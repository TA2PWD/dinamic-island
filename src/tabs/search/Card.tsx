import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { SEARCH } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { AnIcon, TickIcon, Tile, Title } from "./parts.tsx";
import type { Shown, Step } from "./shown.ts";

/** How long the question is there before it can be answered with yes: the second press of a double Enter falls into it. */
const SETTLE_MS = 400;

/** How many letters fit into the card in the large type, and in the next one. */
const FITS = 11;
const FITS_SMALLER = 16;
const longness = ({ length }: string) => (length > FITS_SMALLER ? "very" : length > FITS ? "" : undefined);

interface CardProps {
  shown: Shown;
  typed: string;
  /** Which button was just done, and says so. */
  ticked: "main" | "other" | undefined;
  onPress: (other: boolean) => void;
  isQuiet: () => boolean;
}

/** What the card of the best result says (`Top Result` in Figma). */
export function Card({ shown, typed, ticked, onPress, isQuiet }: CardProps) {
  useLanguage();
  const { answer, lines, main, other } = shown;
  const button = ({ text, icon }: Step, primary: boolean) => (
    <Button primary={primary} title={primary ? undefined : t("search.withControl", { action: text })} onClick={() => onPress(!primary)}>
      {icon && <TickIcon icon={icon} ticked={ticked === (primary ? "main" : "other")} />}
      {text}
    </Button>
  );
  const detail = lines.filter(Boolean).map((line, at) => (
    <span key={at} title={line}>
      {line}
    </span>
  ));
  return (
    <div className="inside" data-answer={answer === undefined ? undefined : ""}>
      {answer === undefined ? (
        <div className="about">
          <Tile shown={shown} large />
          <div className="words">
            <Title shown={shown} typed={typed} />
            {detail}
          </div>
        </div>
      ) : (
        <div className="words">
          <span>{shown.title}</span>
          <Digits text={answer} long={longness(answer)} timing={SEARCH.digits} isQuiet={isQuiet} />
          {detail}
        </div>
      )}
      <div className="buttons">
        {other && button(other, false)}
        {main && button(main, true)}
      </div>
    </div>
  );
}

interface QuestionProps {
  what: NonNullable<Shown["asks"]>;
  onNo: () => void;
  onYes: () => void;
}

/** In the card, before the computer sleeps, restarts or shuts down. */
export function Question({ what, onNo, onYes }: QuestionProps) {
  useLanguage();
  const no = useRef<HTMLButtonElement>(null);
  const yes = useRef<HTMLButtonElement>(null);
  const since = useRef(0);
  useLayoutEffect(() => {
    no.current!.focus();
    since.current = performance.now();
  }, []);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") onNo();
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") (document.activeElement === no.current ? yes : no).current!.focus();
    else return;
    event.preventDefault();
    // Escape only takes the question back, and does not close the island.
    event.nativeEvent.stopImmediatePropagation();
  };
  return (
    <div className="inside" role="alertdialog" aria-label={t(`search.ask.${what}.title`)} onKeyDown={onKeyDown}>
      <div className="about">
        <span className="tile" data-tone="neutral">
          <AnIcon icon={{ ui: "power" }} />
        </span>
        <div className="words">
          <strong>{t(`search.ask.${what}.title`)}</strong>
          <p>{t(`search.ask.${what}.text`)}</p>
        </div>
      </div>
      <div className="buttons">
        <Button ref={no} onClick={onNo}>
          {t("search.ask.cancel")}
        </Button>
        <Button
          ref={yes}
          danger
          onClick={() => {
            if (performance.now() - since.current >= SETTLE_MS) onYes();
          }}
        >
          {t(`search.ask.${what}.yes`)}
        </Button>
      </div>
    </div>
  );
}
