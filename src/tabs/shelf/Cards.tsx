import { useState, type KeyboardEvent, type ReactNode } from "react";
import { sizeText, stepTo } from "../../clipboard/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { tileOf, type Item } from "../../shelf/state.ts";
import { act, dragShelved } from "../../shelf/store.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";

interface CardProps {
  item: Item;
  missing: boolean;
  chosen: boolean;
  isNew: boolean;
  dragged: boolean;
  onChoose: (add: boolean) => void;
  onDrag: () => void;
}

function Card({ item, missing, chosen, isNew, dragged, onChoose, onDrag }: CardProps) {
  const language = useLanguage();
  const { id, kind, name, bytes, words, copying } = item;
  const [icon, tone] = tileOf(item);
  const size = sizeText(bytes, language);
  let below = size;
  if (kind === "folder") below = t("shelf.folder", { size });
  if (kind === "link") below = t("shelf.link");
  if (kind === "text") below = t("shelf.words", { count: words });
  if (isNew) below = t("shelf.isNew", { size });
  if (missing) below = t("shelf.gone");
  if (copying !== null) below = t("shelf.ready", { percent: copying });
  const ready = !missing && copying === null;
  const open = () => ready && act({ do: "open", id });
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
      data-dragged={dragged || undefined}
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
      <small>{below}</small>
      {chosen ? (
        <Icon name="chosen" />
      ) : (
        <span className="actions" onDoubleClick={(event) => event.stopPropagation()}>
          {ready && (
            <button type="button" tabIndex={-1} aria-label={openLabel} title={openLabel} onClick={(event) => (event.stopPropagation(), open())}>
              <Icon name={kind === "text" ? "copy" : "open"} />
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
  /** The list was locked until now. */
  back: boolean;
  /** `add`: with Ctrl, beside those already chosen. */
  onChoose: (id: number, add: boolean) => void;
  /** Something could not be dragged, because its copy is gone. */
  onGone: () => void;
  /** What shows in place of the cards. */
  children?: ReactNode;
}

export function Cards({ items, missing, chosen, made, back, onChoose, onGone, children }: Props) {
  useLanguage();
  const [cards, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>("shelf", { oneByOne: back });
  const [dragged, setDragged] = useState<readonly number[]>([]);
  const drag = (id: number) => {
    // One of the chosen ones takes all of them.
    const ids = chosen.has(id) ? [...chosen] : [id];
    setDragged(ids);
    void dragShelved(ids).then((here) => {
      setDragged([]);
      if (!here) onGone();
    });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>(".thing")];
    const to = stepTo(all.indexOf(event.target as HTMLElement), event.key, all.length);
    if (to === null) return;
    event.preventDefault();
    all[to].focus();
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
            dragged={dragged.includes(item.id)}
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
