import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { SHELF } from "../../assets/theme/island.ts";
import { sizeText, stepTo } from "../../clipboard/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { tileOf, type Item } from "../../shelf/state.ts";
import { act, dragShelved } from "../../shelf/store.ts";
import { glideFrame } from "../../ui/glideFrame.ts";
import { Icon } from "../../ui/Icon.tsx";
import { isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import { CopyIcon } from "./CopyIcon.tsx";
import { flyIntoZip, gather } from "./moves.ts";
import { usePassing } from "./usePassing.ts";

const NOWHERE: ReadonlyMap<number, string> = new Map();

interface CardProps {
  item: Item;
  missing: boolean;
  chosen: boolean;
  isNew: boolean;
  /** Carried out just now: how far it went toward the card that is held. */
  toward: string | undefined;
  onChoose: (add: boolean) => void;
  onDrag: () => void;
}

function Card({ item, missing, chosen, isNew, toward, onChoose, onDrag }: CardProps) {
  const language = useLanguage();
  const { id, kind, name, bytes, words, copying } = item;
  const [icon, tone] = tileOf(item);
  const [copied, setCopied] = usePassing<true>(SHELF.copiedMs);
  const tick = useComes<HTMLSpanElement>(SHELF.tick);
  const size = sizeText(bytes, language);
  let below = size;
  if (kind === "folder") below = t("shelf.folder", { size });
  if (kind === "link") below = t("shelf.link");
  if (kind === "text") below = t("shelf.words", { count: words });
  /** What kind of thing that is: the percentage runs in its place. */
  let says = "size";
  if (isNew) [says, below] = ["new", t("shelf.isNew", { size })];
  if (missing) [says, below] = ["gone", t("shelf.gone")];
  if (copying !== null) [says, below] = ["copying", t("shelf.ready", { percent: copying })];
  const ready = !missing && copying === null;
  const open = () => {
    if (!ready) return;
    act({ do: "open", id });
    if (kind === "text") setCopied(true);
  };
  const remove = () => act({ do: "remove", ids: [id] });
  const openLabel = t(kind === "text" ? "shelf.copy" : "shelf.open");
  return (
    <div
      className="thing"
      role="option"
      tabIndex={0}
      aria-selected={chosen}
      aria-label={`${name}, ${below}`}
      title={name}
      data-key={id}
      data-missing={missing || undefined}
      data-copying={copying !== null || undefined}
      data-dragged={toward ? "" : undefined}
      style={{ "--toward": toward, "--there": copying === null ? undefined : copying / 100 } as CSSProperties}
      draggable={ready}
      onDragStart={(event) => {
        // Windows carries it from here on, into any app.
        event.preventDefault();
        onDrag();
      }}
      onClick={(event) => onChoose(event.ctrlKey)}
      onDoubleClick={open}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === " ") onChoose(true);
        else if (event.key === "Enter") open();
        else if (event.key === "Delete") remove();
        else return;
        event.preventDefault();
      }}
    >
      <span className="tile" data-tone={missing ? "warning" : tone}>
        <Icon name={icon} />
      </span>
      <strong>{name}</strong>
      <Swap id={says} place={0} className="below">
        <div>
          <small>{below}</small>
        </div>
      </Swap>
      {isNew && <span className="flash" aria-hidden />}
      {chosen ? (
        <span className="tick" ref={tick}>
          <Icon name="chosen" />
        </span>
      ) : (
        <span className="actions" onDoubleClick={(event) => event.stopPropagation()}>
          {ready && (
            <button type="button" tabIndex={-1} aria-label={openLabel} title={openLabel} onClick={(event) => (event.stopPropagation(), open())}>
              {kind === "text" ? <CopyIcon copied={copied !== null} /> : <Icon name="open" />}
            </button>
          )}
          <button type="button" tabIndex={-1} aria-label={t("shelf.remove")} title={t("shelf.remove")} onClick={(event) => (event.stopPropagation(), remove())}>
            <Icon name="close" />
          </button>
        </span>
      )}
    </div>
  );
}

interface Props {
  items: Item[];
  missing: ReadonlySet<number>;
  chosen: ReadonlySet<number>;
  /** The zip made just now. */
  made: number | null;
  /** Those that are put in a zip now. */
  zipping: ReadonlySet<number>;
  /** The list was locked until now, or all of it goes or comes back: its cards move one after the other. */
  inTurn: boolean;
  /** `add`: with Ctrl, beside those already chosen. */
  onChoose: (id: number, add: boolean) => void;
  /** Something could not be dragged, because its copy is gone. */
  onGone: () => void;
  /** What shows in place of the cards. */
  children?: ReactNode;
}

export function Cards({ items, missing, chosen, made, zipping, inTurn, onChoose, onGone, children }: Props) {
  useLanguage();
  const [cards, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>("shelf", { oneByOne: inTurn });
  const [dragged, setDragged] = useState(NOWHERE);
  const drag = (id: number) => {
    // One of the chosen ones takes all of them.
    const ids = chosen.has(id) ? [...chosen] : [id];
    setDragged(gather((cards.current?.children ?? []) as Iterable<HTMLElement>, ids, id));
    void dragShelved(ids).then((here) => {
      setDragged(NOWHERE);
      if (!here) onGone();
    });
  };

  // After `useCardMoves`, which has the other cards make room for the zip.
  const last = useRef<{ ids: ReadonlySet<number>; made: number | null; zipAt: number } | null>(null);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { ids: new Set(items.map(({ id }) => id)), made, zipAt: before?.zipAt ?? -Infinity };
    const card = (id: number) => cards.current?.querySelector<HTMLElement>(`:scope > [data-key="${id}"]`);
    if (!before || isStill()) return;
    const zip = zipping.size ? items.find(({ id, name }) => !before.ids.has(id) && name.endsWith(".zip")) : undefined;
    const zipCard = zip && card(zip.id);
    if (zipCard && gone.current) {
      last.current.zipAt = performance.now();
      flyIntoZip(gone.current, zipCard, [...zipping].map(card).filter((packed) => packed != null));
    }
    if (made === null || made === before.made) return;
    const { flashMs, flashWaitMs } = SHELF.zip;
    const delay = Math.max(0, last.current.zipAt + flashWaitMs - performance.now());
    card(made)?.querySelector(".flash")?.animate({ opacity: [0, 1, 0], offset: [0, 0.2, 1] }, { duration: flashMs, delay, easing: "ease-out" });
  }, [items, made, zipping, cards, gone]);
  useLayoutEffect(() => () => void (last.current = null), []);

  const onKeyDown = (event: KeyboardEvent) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>(".thing")];
    const to = stepTo(all.indexOf(event.target as HTMLElement), event.key, all.length);
    if (to === null) return;
    event.preventDefault();
    const from = event.target as HTMLElement;
    all[to].focus();
    if (all.includes(from) && from !== all[to]) glideFrame(gone.current, cards.current, from, all[to], SHELF.frame);
  };
  return (
    <div className="stage">
      <div className="cards" ref={cards} role="listbox" aria-multiselectable aria-label={t("tabs.shelf")} onKeyDown={onKeyDown}>
        {items.map((item) => (
          <Card
            key={item.id}
            item={item}
            missing={missing.has(item.id)}
            chosen={chosen.has(item.id) || item.id === made}
            isNew={item.id === made}
            toward={dragged.get(item.id)}
            onChoose={(add) => onChoose(item.id, add)}
            onDrag={() => drag(item.id)}
          />
        ))}
      </div>
      {children}
      <div className="gone" ref={gone} inert aria-hidden />
    </div>
  );
}
