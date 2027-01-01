import type { ReactNode } from "react";
import { SEARCH } from "../../assets/theme/island.ts";
import { piecesOf } from "../../fold.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useAppIcon } from "../../search/store.ts";
import { Digits } from "../../ui/Digits.tsx";
import { Icon, TabIcon } from "../../ui/Icon.tsx";
import type { AnyIcon, Shown } from "./shown.ts";

export const AnIcon = ({ icon }: { icon: AnyIcon }) => ("ui" in icon ? <Icon name={icon.ui} /> : <TabIcon name={icon.tab} selected={false} />);

/** An icon that becomes a tick for a moment, once what it stands for is done. */
export function TickIcon({ icon, ticked }: { icon: AnyIcon | null | undefined; ticked: boolean }) {
  return (
    <span className="tick-icon" data-ticked={ticked || undefined}>
      {icon && <AnIcon icon={icon} />}
      {ticked && <Icon name="check" />}
    </span>
  );
}

/** How many files are read at the first reading; only the digits that change move. */
export function ReadingDetail({ count, isQuiet }: { count: string; isQuiet: () => boolean }) {
  useLanguage();
  const text = t("search.readingDetail", { count });
  const at = text.indexOf(count);
  return (
    <>
      {text.slice(0, at)}
      <Digits text={count} timing={SEARCH.digits} fromEnd isQuiet={isQuiet} />
      {text.slice(at + count.length)}
    </>
  );
}

/** The icon of an app; until it is read, and for one without, what is given. */
export function AppIcon({ id, children }: { id: string; children: ReactNode }) {
  const url = useAppIcon(id);
  return url ? <img src={url} alt="" draggable={false} /> : children;
}

/** The square before a result; the card is large enough for the ending of a file. */
export function Tile({ shown: { icon, rowIcon, tone, ending, app }, large, ticked = false }: { shown: Shown; large?: boolean; ticked?: boolean }) {
  const own = large ? <AnIcon icon={icon} /> : <TickIcon icon={rowIcon || icon} ticked={ticked} />;
  if (large && ending) {
    return (
      <span className="tile" data-tone={tone} data-ending>
        {ending}
      </span>
    );
  }
  return (
    <span className="tile" data-tone={tone} data-app={app ? "" : undefined} data-waiting={"ui" in icon && icon.ui === "loading" ? "" : undefined}>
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
  /** It was just done, and its icon says so. */
  ticked: boolean;
  onPress: () => void;
}

/** `Result Row` in Figma. The keyboard stays in the field, which tells which row is chosen. */
export function Row({ shown, typed, id, selected, ticked, onPress }: RowProps) {
  useLanguage();
  const { other } = shown;
  return (
    <div
      className="result"
      role="option"
      id={id}
      data-key={shown.key}
      aria-selected={selected}
      title={other ? t("search.withControl", { action: other.text }) : undefined}
      onClick={onPress}
    >
      <Tile shown={shown} ticked={ticked} />
      <span className="words">
        <Title shown={shown} typed={typed} />
        <span>{shown.detail}</span>
      </span>
      <small>{selected ? t("search.enter") : shown.kind}</small>
    </div>
  );
}
