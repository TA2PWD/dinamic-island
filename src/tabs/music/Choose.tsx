import { useEffect, useRef, useState, type PointerEvent } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { MOST_PLAYLISTS, moved, type ServiceName } from "../../music/services.ts";
import { askService, askYouTube, useServices } from "../../music/store.ts";
import { Icon } from "../../ui/Icon.tsx";
import { PlaylistCover, ScreenHead, nameOf, songsOf } from "./parts.tsx";

/** The pointer has to move this far before a press becomes a drag, in pixels. */
const DRAG_FROM = 5;

/** Which playlists the tab shows, and in what order. A choice takes effect at once. */
export function Choose({ name, onBack }: { name: ServiceName; onBack: () => void }) {
  useLanguage();
  const { playlists, chosen } = useServices()[name];
  const list = useRef<HTMLUListElement>(null);
  const start = useRef<{ x: number; id: string } | null>(null);
  /** The order while one is dragged. */
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const choose = (next: string[]) => askService(name, { do: "choose", chosen: next });
  // The tab reads those of Spotify when it opens. Reading these opens the player, so only now, and not if they are new.
  useEffect(() => {
    if (name === "youtube") askYouTube({ do: "read-playlists" });
  }, [name]);

  const order = drag?.order ?? chosen;
  const shown = order.flatMap((id) => playlists.find((playlist) => playlist.id === id) ?? []);
  const others = playlists.filter((playlist) => !chosen.includes(playlist.id));
  const full = chosen.length >= MOST_PLAYLISTS;

  const onMove = (event: PointerEvent) => {
    const from = start.current;
    const box = list.current?.getBoundingClientRect();
    if (!from || !box || (!drag && Math.abs(event.clientX - from.x) < DRAG_FROM)) return;
    const slot = Math.floor(((event.clientX - box.left) / box.width) * MOST_PLAYLISTS);
    const to = Math.min(order.length - 1, Math.max(0, slot));
    const at = order.indexOf(from.id);
    if (!drag || at !== to) setDrag({ id: from.id, order: moved(order, at, to) });
  };

  return (
    <>
      <ScreenHead title={t("music.playlists")} onBack={onBack}>
        {t("music.chosenOf", { count: chosen.length, most: MOST_PLAYLISTS })}
      </ScreenHead>
      <ul className="tiles" ref={list}>
        {shown.map((playlist, i) => (
          <li key={playlist.id}>
            <button
              type="button"
              aria-label={t("music.remove", { name: nameOf(playlist) })}
              data-dragged={drag?.id === playlist.id || undefined}
              onPointerDown={(event) => {
                if (event.button) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                start.current = { x: event.clientX, id: playlist.id };
              }}
              onPointerMove={onMove}
              onPointerUp={() => {
                if (start.current) choose(drag ? drag.order : chosen.filter((id) => id !== playlist.id));
                start.current = null;
                setDrag(null);
              }}
              onPointerCancel={() => {
                start.current = null;
                setDrag(null);
              }}
              onKeyDown={(event) => {
                const by = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                if (by && order[i + by]) choose(moved(order, i, i + by));
                if (event.key === "Enter" || event.key === "Delete") choose(chosen.filter((id) => id !== playlist.id));
              }}
            >
              <PlaylistCover playlist={playlist} />
              <span className="cross">
                <Icon name="close" />
              </span>
              <span>{nameOf(playlist)}</span>
            </button>
          </li>
        ))}
        {Array.from({ length: MOST_PLAYLISTS - shown.length }, (_, i) => (
          <li key={i} className="empty">
            <span className="cover" />
            <span>{t("music.empty")}</span>
          </li>
        ))}
      </ul>
      <h3>{t("music.others")}</h3>
      <ul className="others">
        {others.map((playlist) => (
          <li key={playlist.id}>
            <button
              type="button"
              disabled={full}
              aria-label={t("music.add", { name: nameOf(playlist) })}
              onClick={() => choose([...chosen, playlist.id])}
            >
              <PlaylistCover playlist={playlist} />
              <span className="words">
                <strong>{nameOf(playlist)}</strong>
                <span>{songsOf(playlist)}</span>
              </span>
              <Icon name="plus" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
