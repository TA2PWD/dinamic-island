import { useRef, type CSSProperties, type ReactNode } from "react";
import { useCopyPicture } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { IconButton } from "../../ui/Button.tsx";

/** The colour of a copy, for the style sheet. */
export const colourStyle = (colour: readonly number[] | null) =>
  colour ? ({ "--copied": `rgb(${colour.join(" ")})` } as CSSProperties) : undefined;

export function Picture({ id }: { id: number }) {
  const place = useRef<HTMLSpanElement>(null);
  const url = useCopyPicture(id, place);
  return (
    <span className="picture" ref={place}>
      {url && <img src={url} alt="" draggable={false} />}
    </span>
  );
}

/** The top row of a screen inside the tab. */
export function ScreenHead({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("clipboard.back")} onClick={onBack} />
      <h2>{title}</h2>
      {children && <span className="right">{children}</span>}
    </header>
  );
}
