import { useState, type PointerEvent } from "react";
import { SYSTEM } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { inOrder, isForced, listOf, loadOf, type App, type Load } from "../../system/state.ts";
import { act, useSystem } from "../../system/store.ts";
import { appText, loadText, wholeText } from "../../system/text.ts";
import { Button } from "../../ui/Button.tsx";
import type { IconName } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import type { Tone } from "../../ui/tone.ts";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import { useQuiet } from "./shown.ts";
import { Waiting } from "./Waiting.tsx";
import { Words } from "./Words.tsx";

function tileOf({ kind, own, frozen }: App): { icon: IconName; tone: Tone } {
  if (frozen !== null) return { icon: "window", tone: "error" };
  if (own) return { icon: "window", tone: "neutral" };
  if (kind === "browser") return { icon: "globe", tone: "warning" };
  return { icon: kind === "editor" ? "code" : "window", tone: "info" };
}

/** A row that leaves, or becomes a screen, is drawn as it was under the pointer, which a copy of it knows nothing of. */
function markOver({ currentTarget, target }: PointerEvent<HTMLUListElement>) {
  const row = (target as Element).closest<HTMLElement>(".row");
  if (row && "over" in row.dataset) return;
  for (const other of currentTarget.querySelectorAll<HTMLElement>("[data-over]")) delete other.dataset.over;
  if (row) row.dataset.over = "";
}

interface RowProps {
  app: App;
  /** The load the list goes by, and the most that one of them takes of it. */
  by: Load;
  most: number;
  onOpen: () => void;
  onForce: () => void;
}

function AppRow({ app, by, most, onOpen, onForce }: RowProps) {
  useLanguage();
  const tag = useComes<HTMLSpanElement>(SYSTEM.tag, useQuiet());
  const { icon, tone } = tileOf(app);
  const isFrozen = app.frozen !== null;
  const state = app.asked ? "closing" : isFrozen ? "frozen" : undefined;
  return (
    <ListRow
      id={app.id}
      icon={icon}
      tone={tone}
      title={app.name}
      tag={isFrozen ? t("system.apps.frozen") : app.own ? t("system.apps.own") : (app.tag ?? undefined)}
      tagRef={tag}
      detail={<Words kind={state ?? "runs"}>{app.asked ? t("system.apps.closing") : appText(app, Date.now())}</Words>}
      state={state}
      onClick={onOpen}
    >
      <small className="whole" aria-hidden>
        {wholeText(app)}
      </small>
      <span className="bar" data-tone={isFrozen ? "error" : "info"}>
        <i style={{ width: `${most ? (loadOf(app, by) / most) * 100 : 0}%` }} />
      </span>
      <span className="meta">{loadText(app, by)}</span>
      <span className="actions">
        {app.path && (
          <Button icon="folder" onClick={() => act({ do: "locate", app: app.id })}>
            {t("system.apps.locate")}
          </Button>
        )}
        {app.closable && (
          <Button primary icon="close" disabled={app.asked} onClick={() => (isForced(app) ? onForce() : act({ do: "close", app: app.id }))}>
            {t("system.apps.close")}
          </Button>
        )}
      </span>
    </ListRow>
  );
}

interface Props {
  /** The load the list goes by. */
  by: Load;
  /** Every process, and not only what has a window or a port. */
  all: boolean;
  onOpen: (app: string) => void;
  onForce: (app: string) => void;
}

/** What runs, the one that takes the most first. */
export function Apps({ by, all, onOpen, onForce }: Props) {
  useLanguage();
  const { apps } = useSystem();
  /** Under the pointer the rows stay where they are: a press is to hit the app it was meant for. */
  const [order, setOrder] = useState<string[] | null>(null);
  const [shown, setShown] = useState({ by, all });
  if (shown.by !== by || shown.all !== all) {
    setShown({ by, all });
    setOrder(null);
  }
  const sorted = listOf(apps, by, all);
  const list = order ? inOrder(sorted, order) : sorted;
  const most = Math.max(...sorted.map((app) => loadOf(app, by)), 0);
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>(`${by} ${all}`, { small: "1", isQuiet: useQuiet() });
  if (!apps.length) return <Waiting icon="window" title={t("system.apps.reading")} detail={t("system.apps.readingDetail")} />;
  if (!list.length) return <p className="card nothing">{t("system.apps.none")}</p>;
  return (
    <div className="list">
      <ul
        className="apps"
        ref={rows}
        onPointerEnter={() => setOrder(sorted.map(({ id }) => id))}
        onPointerOver={markOver}
        onPointerLeave={(event) => {
          setOrder(null);
          markOver(event);
        }}
      >
        {list.map((app) => (
          <AppRow key={app.id} app={app} by={by} most={most} onOpen={() => onOpen(app.id)} onForce={() => onForce(app.id)} />
        ))}
      </ul>
      <ul className="apps gone" ref={gone} inert aria-hidden />
    </div>
  );
}
