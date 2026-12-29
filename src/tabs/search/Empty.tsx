import type { KeyboardEvent } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { endingOf } from "../../clipboard/state.ts";
import type { App, Item, Search } from "../../search/state.ts";
import { act } from "../../search/store.ts";
import { useSettings } from "../../settings.ts";
import { spaced } from "../../shortcuts/keys.ts";
import { Icon } from "../../ui/Icon.tsx";
import { AppIcon } from "./parts.tsx";

/** `App Tile` in Figma. */
function AppTile({ app: { id, name } }: { app: App }) {
  useLanguage();
  return (
    <button type="button" className="app" title={name} onClick={() => act({ do: "open-app", id })}>
      <span className="tile">
        <AppIcon id={id}>{[...name][0]}</AppIcon>
      </span>
      <span>{name}</span>
    </button>
  );
}

function Recent({ item: { path, name, folder, within } }: { item: Item }) {
  let tone = folder ? "warning" : "neutral";
  if (!folder && endingOf(path) === "PDF") tone = "error";
  return (
    <button type="button" className="recent" title={path} onClick={() => act({ do: "open", path })}>
      <span className="tile" data-tone={tone}>
        <Icon name={folder ? "folder" : "file"} />
      </span>
      <span className="words">
        <strong>{name}</strong>
        <span>{within}</span>
      </span>
    </button>
  );
}

interface Props {
  search: Search;
  /** Up from the first row: the keyboard goes back to the field. */
  onUp: () => void;
  onShortcut: () => void;
}

/** What the tab shows before anything is typed: the apps opened most, and what was opened last. */
export function Empty({ search: { apps, recent }, onUp, onShortcut }: Props) {
  useLanguage();
  const { shortcuts } = useSettings();
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const rows = [".app", ".recent"].map((row) => [...event.currentTarget.querySelectorAll<HTMLElement>(row)]).filter((row) => row.length);
    const row = rows.findIndex((row) => row.includes(document.activeElement as HTMLElement));
    if (row < 0) return;
    const at = rows[row].indexOf(document.activeElement as HTMLElement);
    /** The one of another row that stands nearest. */
    const across = (to: HTMLElement[] | undefined) => to?.[Math.floor(((at + 0.5) / rows[row].length) * to.length)];
    if (event.key === "ArrowLeft") rows[row][at - 1]?.focus();
    else if (event.key === "ArrowRight") rows[row][at + 1]?.focus();
    else if (event.key === "ArrowDown") across(rows[row + 1])?.focus();
    else if (event.key === "ArrowUp" && row > 0) across(rows[row - 1])?.focus();
    else if (event.key === "ArrowUp") onUp();
    else return;
    event.preventDefault();
  };
  return (
    <div className="usual" onKeyDown={onKeyDown}>
      <div className="apps">
        {apps.map((app) => (
          <AppTile key={app.id} app={app} />
        ))}
      </div>
      <div className="line">
        <span>{recent.length > 0 && t("search.recent")}</span>
        <button type="button" title={t("search.changeShortcut")} onClick={onShortcut}>
          {t("search.shortcut", { keys: shortcuts.search ? spaced(shortcuts.search) : t("shortcuts.none") })}
        </button>
      </div>
      <div className="recents">
        {recent.map((item) => (
          <Recent key={item.path} item={item} />
        ))}
      </div>
    </div>
  );
}
