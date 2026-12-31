import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { inOrder, isForced, listOf, loadOf, type App, type Load } from "../../system/state.ts";
import { act, useSystem } from "../../system/store.ts";
import { appText, loadText, wholeText } from "../../system/text.ts";
import { Button } from "../../ui/Button.tsx";
import type { IconName } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import type { Tone } from "../../ui/tone.ts";
import { useCardMoves } from "../../ui/useCardMoves.ts";

function tileOf({ kind, own, frozen }: App): { icon: IconName; tone: Tone } {
  if (frozen !== null) return { icon: "window", tone: "error" };
  if (own) return { icon: "window", tone: "neutral" };
  if (kind === "browser") return { icon: "globe", tone: "warning" };
  return { icon: kind === "editor" ? "code" : "window", tone: "info" };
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
  const now = Date.now();
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>(`${by} ${all}`, { small: "1" });
  if (!list.length) return <p className="card nothing">{t(apps.length ? "system.apps.none" : "system.apps.reading")}</p>;
  return (
    <div className="list">
      <ul className="apps" ref={rows} onPointerEnter={() => setOrder(sorted.map(({ id }) => id))} onPointerLeave={() => setOrder(null)}>
        {list.map((app) => {
          const { icon, tone } = tileOf(app);
          const tag = app.frozen !== null ? t("system.apps.frozen") : app.own ? t("system.apps.own") : (app.tag ?? undefined);
          return (
            <ListRow key={app.id} id={app.id} icon={icon} tone={tone} title={app.name} tag={tag} detail={appText(app, now)} onClick={() => onOpen(app.id)}>
              <small className="whole">{wholeText(app)}</small>
              <span className="bar" data-tone={app.frozen !== null ? "error" : "info"}>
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
                  <Button primary icon="close" disabled={app.asked} onClick={() => (isForced(app) ? onForce(app.id) : act({ do: "close", app: app.id }))}>
                    {t(app.asked ? "system.apps.closing" : "system.apps.close")}
                  </Button>
                )}
              </span>
            </ListRow>
          );
        })}
      </ul>
      <ul className="apps gone" ref={gone} inert aria-hidden />
    </div>
  );
}
