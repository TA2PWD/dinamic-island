import { CLAUDE, LINE } from "../../assets/theme/island.ts";
import { act } from "../../claude/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { Undo } from "../../ui/Undo.tsx";
import { useComes } from "../../ui/useComes.ts";

export const VIEWS = ["sessions", "background", "history", "usage"] as const;
export type View = (typeof VIEWS)[number];

interface Props {
  view: View;
  /** One of the history was deleted, and that can be undone. */
  isDeleted: boolean;
  deletedAt: number | null;
  onView: (view: View) => void;
  /** Starts a session. */
  onNew: (() => void) | null;
  onSettings: () => void;
}

/** The top row of the views, which stays while they change. */
export function Head({ view, isDeleted, deletedAt, onView, onNew, onSettings }: Props) {
  useLanguage();
  const row = useComes<HTMLDivElement>(LINE, useQuiet());
  const plus = useComes<HTMLButtonElement>(CLAUDE.there, useQuiet());
  return (
    <header>
      {isDeleted ? (
        <div key="deleted" className="deleted" ref={row}>
          <strong>{t("claude.history.deleted")}</strong>
          <Undo label={t("claude.history.undo")} since={deletedAt} ms={CLAUDE.undoMs} onUndo={() => act({ do: "undo" })} />
        </div>
      ) : (
        <div key="chips" className="chips" ref={row}>
          <Ground timing={CLAUDE.ground} />
          {VIEWS.map((name) => (
            <Button key={name} aria-pressed={view === name} onClick={() => onView(name)}>
              {t(`claude.views.${name}`)}
            </Button>
          ))}
        </div>
      )}
      {onNew && <IconButton ref={plus} icon="plus" label={t("claude.new.title")} data-new onClick={onNew} />}
      <IconButton icon="settings" label={t("claude.settings.title")} onClick={onSettings} />
    </header>
  );
}
