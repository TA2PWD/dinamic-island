import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { CLIPBOARD } from "../../assets/theme/island.ts";
import { COLUMNS, shortLink, sizeText, stepTo, type Copy } from "../../clipboard/state.ts";
import { act, dragCopy } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Outcome } from "../../paste.ts";
import { Icon } from "../../ui/Icon.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import { Picture, colourStyle } from "./parts.tsx";
import { Preview } from "./Preview.tsx";
import { usePreview } from "./usePreview.ts";

/** The pointer rests on a card for so long before its preview opens. */
const PREVIEW_AFTER_MS = 500;
/** The way from a card to its preview, over a gap or another card. */
const PREVIEW_STAYS_MS = 250;

/** Of a card: once it has a name, that comes as its title, and what was there shrinks below it; without one that grows back. */
function useNamed(name: string) {
  const words = useRef<HTMLSpanElement>(null);
  const last = useRef<{ name: string; title: Node | null } | null>(null);
  useLayoutEffect(() => {
    const element = words.current;
    const title = element?.querySelector("strong");
    const before = last.current;
    last.current = { name, title: title?.cloneNode(true) ?? null };
    if (!element || !title || !before || before.name === name || isStill()) return;
    const { ms, outMs, step, small } = CLIPBOARD.name;
    const way = { duration: ms, easing: curve("--motion-clipboard-curve") };
    const [at, below] = ["0px 0px", `0px ${step}px`];
    const reduced = { transformOrigin: ["0 0", "0 0"] };
    if (!name) return void title.animate({ ...reduced, opacity: [0, 1], translate: [below, at], scale: [small, "1"] }, way);
    title.animate({ opacity: [0, 1], translate: [`0px ${-step / 2}px`, at] }, way);
    if (before.name) return;
    element.querySelector("em")?.animate({ opacity: [0, 1], translate: [`0px ${-step}px`, at] }, way);
    const old = before.title as HTMLElement | null;
    if (!old) return;
    old.inert = true;
    old.ariaHidden = "true";
    element.append(old);
    old.animate({ ...reduced, translate: [at, below], scale: ["1", small] }, way);
    const leaving = old.animate({ opacity: [1, 0] }, { duration: outMs, easing: "ease-out", fill: "forwards" });
    leaving.onfinish = leaving.oncancel = () => old.remove();
  }, [name]);
  useLayoutEffect(() => () => void (last.current = null), []);
  return words;
}

interface CardProps {
  copy: Copy;
  number: number | null;
  first: boolean;
  missing: boolean;
  /** Its preview is open. */
  previewed: boolean;
  /** Another number each time it was pasted; 0 once it no longer says so. */
  pasted: number;
  onPaste: () => void;
  onOver: (over: boolean) => void;
}

function Card({ copy, number, first, missing, previewed, pasted, onPaste, onOver }: CardProps) {
  const language = useLanguage();
  const [dragged, setDragged] = useState(false);
  const { kind, text, name, app, bytes, colour, pinned } = copy;
  const title = useNamed(name);
  const pin = useComes<HTMLSpanElement>(CLIPBOARD.pin);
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
      data-previewed={previewed || undefined}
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
        <span className="what" ref={title}>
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
        {pinned && (
          <span className="pin" ref={pin}>
            <Icon name="pin" />
          </span>
        )}
        {number !== null && <b style={{ "--number": number - 1 } as CSSProperties}>{number}</b>}
      </span>
      {pasted > 0 && (
        <span className="pasted" key={pasted} aria-hidden>
          <span>
            <Icon name="check" />
          </span>
        </span>
      )}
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
  /** The list was locked until now, or all of it goes or comes back: its cards move one after the other. */
  inTurn: boolean;
  /** The card pasted last; see `CardProps`. */
  pasted: { id: number; time: number } | null;
  onPaste: (copy: Copy, plain?: boolean) => void;
  onPasted: (outcome: Outcome) => void;
  onReadImage: (id: number, picture: HTMLElement | null) => void;
}

export function Cards({ list, copies, missing, numbered, first, inTurn, pasted, onPaste, onPasted, onReadImage }: Props) {
  const [preview, setPreview] = useState<number | null>(null);
  const [cards, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>(list, { oneByOne: inTurn });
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
    const from = event.target as HTMLElement;
    all[to].focus();
    if (all.includes(from) && from !== all[to]) glideFrame(from, all[to]);
  };

  /** One frame goes from card to card; those of the cards themselves are not seen meanwhile. */
  const glideFrame = (from: HTMLElement, to: HTMLElement) => {
    const layer = gone.current;
    const top = cards.current?.scrollTop ?? 0;
    if (!layer || isStill()) return;
    const old = layer.querySelector<HTMLElement>(".frame");
    const seen = old && getComputedStyle(old).translate;
    old?.remove();
    const spot = ({ offsetLeft, offsetTop }: HTMLElement) => `${offsetLeft}px ${offsetTop - top}px`;
    const frame = document.createElement("span");
    frame.className = "frame";
    Object.assign(frame.style, { width: `${to.offsetWidth}px`, height: `${to.offsetHeight}px` });
    layer.append(frame);
    const { ms } = CLIPBOARD.frame;
    for (const card of [from, to]) {
      for (const animation of card.getAnimations({ subtree: true })) if (animation.id === "frame") animation.cancel();
      card.animate({ opacity: [0, 0] }, { id: "frame", duration: ms, pseudoElement: "::after" });
    }
    const gliding = frame.animate({ translate: [seen || spot(from), spot(to)] }, { duration: ms, easing: curve("--motion-clipboard-curve") });
    gliding.onfinish = gliding.oncancel = () => frame.remove();
  };

  const at = copies.findIndex(({ id }) => id === preview);
  // On the other half, so that it does not cover the card.
  const side = at % COLUMNS < COLUMNS / 2 ? "end" : "start";
  const [place, over] = usePreview(at < 0 ? null : copies[at].id);

  const remove = (id: number) => {
    clearTimeout(timer.current);
    setPreview(null);
    // First the preview goes back into its card.
    setTimeout(() => act({ do: "delete", id }), isStill() ? 0 : CLIPBOARD.goneMs);
  };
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
            previewed={copy.id === preview}
            pasted={pasted?.id === copy.id ? pasted.time : 0}
            onPaste={() => onPaste(copy)}
            onOver={(over) => later(over ? copy.id : null)}
          />
        ))}
      </div>
      <div className="gone" ref={gone} inert aria-hidden />
      <div className="over" ref={over}>
        {at >= 0 && (
          <Preview
            copy={copies[at]}
            missing={missing.has(copies[at].id)}
            side={side}
            onOver={(over) => (over ? clearTimeout(timer.current) : later(null))}
            onPastePlain={() => onPaste(copies[at], true)}
            onPasted={onPasted}
            onReadImage={(picture) => onReadImage(copies[at].id, picture)}
            onDelete={() => remove(copies[at].id)}
          />
        )}
      </div>
    </div>
  );
}
