import type { ReactNode } from "react";
import { piecesOf } from "../../fold.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useAppIcon } from "../../search/store.ts";
import { Icon, TabIcon } from "../../ui/Icon.tsx";
import type { AnyIcon, Shown } from "./shown.ts";

export const AnIcon = ({ icon }: { icon: AnyIcon }) => ("ui" in icon ? <Icon name={icon.ui} /> : <TabIcon name={icon.tab} selected={false} />);

/** The icon of an app; until it is read, and for one without, what is given. */
export function AppIcon({ id, children }: { id: string; children: ReactNode }) {
  const url = useAppIcon(id);
  return url ? <img src={url} alt="" draggable={false} /> : children;
}

/** The square before a result; the card is large enough for the ending of a file. */
export function Tile({ shown: { icon, rowIcon, tone, ending, app }, large }: { shown: Shown; large?: boolean }) {
  const own = <AnIcon icon={(!large && rowIcon) || icon} />;
  if (large && ending) {
    return (
      <span className="tile" data-tone={tone} data-ending>
        {ending}
      </span>
    );
  }
  return (
    <span className="tile" data-tone={tone} data-app={app ? "" : undefined}>
      {app ? <AppIcon id={app}>{own}</AppIcon> : own}
    </span>
  );
}

/** A title with the typed letters marked. */
export function Title({ shown: { title, marked }, typed }: { shown: Shown; typed: string }) {
  return (
    <strong title={title}>
      {marked ? piecesOf(title, typed).map((piece, at) => (piece.typed ? <mark key={at}>{piece.text}</mark> : piece.text)) : title}
    </strong>
  );
}

interface RowProps {
  shown: Shown;
  typed: string;
  id: string;
  selected: boolean;
}

/** `Result Row` in Figma. The keyboard stays in the field, which tells which row is chosen. */
export function Row({ shown, typed, id, selected }: RowProps) {
  useLanguage();
  const { main, other } = shown;
  return (
    <div
      className="result"
      role="option"
      id={id}
      data-key={shown.key}
      aria-selected={selected}
      title={other ? t("search.withControl", { action: other.text }) : undefined}
      onClick={() => main?.run()}
    >
      <Tile shown={shown} />
      <span className="words">
        <Title shown={shown} typed={typed} />
        <span>{shown.detail}</span>
      </span>
      <small>{selected ? t("search.enter") : shown.kind}</small>
    </div>
  );
}
