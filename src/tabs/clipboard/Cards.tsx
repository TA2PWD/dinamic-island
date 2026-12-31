import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { COLUMNS, shortLink, sizeText, stepTo, type Copy } from "../../clipboard/state.ts";
import { dragCopy } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Outcome } from "../../paste.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { Picture, colourStyle } from "./parts.tsx";
import { Preview } from "./Preview.tsx";

/** The pointer rests on a card for so long before its preview opens. */
const PREVIEW_AFTER_MS = 500;
/** The way from a card to its preview, over a gap or another card. */
const PREVIEW_STAYS_MS = 250;

interface CardProps {
  copy: Copy;
  number: number | null;
  first: boolean;
  missing: boolean;
  onPaste: () => void;
  onOver: (over: boolean) => void;
}

function Card({ copy, number, first, missing, onPaste, onOver }: CardProps) {
  const language = useLanguage();
  const [dragged, setDragged] = useState(false);
  const { kind, text, name, app, bytes, colour, pinned } = copy;
  const files = kind === "file" && copy.paths.length > 1;
  let from = app?.name ?? "";
  if (kind === "file" && bytes !== null) from = sizeText(bytes, language);
  // There is little room beside a colour or on a picture: the code under its name, or only the name.
  if (kind === "colour") from = name && text;
  if (kind === "image") from = name;
  const icon = kind === "colour" ? null : kind;
  if (missing) from = t("clipboard.gone");
  const words = kind === "link" ? shortLink(text) : files ? t("clipboard.files", { count: copy.paths.length }) : text;
  /** The name given to it is the title, and what was copied stands small below it. */
  const below = kind === "colour" ? "" : words;
  return (
    <button
      type="button"
      className="copy"
      data-key={copy.id}
      data-kind={kind}
      data-named={name ? "" : undefined}
      data-first={first || undefined}
      data-takes-focus={first || undefined}
      data-missing={missing || undefined}
      data-dragged={dragged || undefined}
      aria-label={[name, words || t("clipboard.filters.image"), from !== name && from].filter(Boolean).join(", ")}
      aria-disabled={missing || undefined}
      style={colourStyle(colour)}
      draggable={!missing}
      onDragStart={(event) => {
        // Windows carries it from here on, into any app.
        event.preventDefault();
        onOver(false);
        setDragged(true);
        void dragCopy(copy.id).then(() => setDragged(false));
      }}
      onClick={onPaste}
      onPointerEnter={() => onOver(true)}
      onPointerLeave={() => onOver(false)}
    >
      {kind === "image" ? <Picture id={copy.id} /> : (
        <span className="what">
          <strong>{name || words}</strong>
          {name && below && <em>{below}</em>}
        </span>
      )}
      {from && (
        <small>
          {icon && <Icon name={icon} />}
          <span>{from}</span>
        </small>
      )}
      <span className="marks">
        {pinned && <Icon name="pin" />}
        {number !== null && <b>{number}</b>}
      </span>
    </button>
  );
}

interface Props {
  /** Which list it is; another one starts from the top. */
  list: string;
  copies: Copy[];
  missing: ReadonlySet<number>;
  /** So many cards show the number that pastes them. */
  numbered: number;
  /** The first one stands out: Enter pastes it. */
  first: boolean;
  /** The list was locked until now. */
  back: boolean;
  onPaste: (copy: Copy, plain?: boolean) => void;
  onPasted: (outcome: Outcome) => void;
  onReadImage: (id: number) => void;
}

export function Cards({ list, copies, missing, numbered, first, back, onPaste, onPasted, onReadImage }: Props) {
  const [preview, setPreview] = useState<number | null>(null);
  const place = useRef<HTMLDivElement>(null);
  const [cards, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>(list, { oneByOne: back });
  const timer = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      setPreview(null);
    },
    [],
  );
  const later = (id: number | null) => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        // A name is being typed in it.
        if (id === null && place.current?.querySelector(".preview :focus")?.matches("input")) return;
        setPreview(id);
      },
      id === null ? PREVIEW_STAYS_MS : PREVIEW_AFTER_MS,
    );
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>(".copy")];
    const to = stepTo(all.indexOf(event.target as HTMLElement), event.key, all.length);
    if (to === null) return;
    event.preventDefault();
    all[to].focus();
  };

  const at = copies.findIndex(({ id }) => id === preview);
  // On the other half, so that it does not cover the card.
  const side = at % COLUMNS < COLUMNS / 2 ? "end" : "start";
  // It comes from the card and goes back to it.
  let from = 0;
  if (at >= 0) from = side === "end" ? -1 : 1;
  return (
    <div className="copies" ref={place}>
      <div className="cards" ref={cards} onKeyDown={onKeyDown} onScroll={() => preview !== null && later(null)}>
        {copies.map((copy, index) => (
          <Card
            key={copy.id}
            copy={copy}
            number={index < numbered ? index + 1 : null}
            first={first && index === 0}
            missing={missing.has(copy.id)}
            onPaste={() => onPaste(copy)}
            onOver={(over) => later(over ? copy.id : null)}
          />
        ))}
      </div>
      <div className="gone" ref={gone} inert aria-hidden />
      <Swap id={at < 0 ? "none" : copies[at].id} place={from} className="over">
        {at < 0 ? (
          <span />
        ) : (
          <Preview
            copy={copies[at]}
            missing={missing.has(copies[at].id)}
            side={side}
            onOver={(over) => (over ? clearTimeout(timer.current) : later(null))}
            onPastePlain={() => onPaste(copies[at], true)}
            onPasted={onPasted}
            onReadImage={() => onReadImage(copies[at].id)}
          />
        )}
      </Swap>
    </div>
  );
}
