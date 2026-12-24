import { useEffect, useState } from "react";
import { textIn } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { pasteText, type Outcome } from "../../paste.ts";
import { Button } from "../../ui/Button.tsx";
import { Picture, ScreenHead } from "./parts.tsx";

interface Props {
  id: number;
  onBack: () => void;
  onPasted: (outcome: Outcome) => void;
}

/** The text in a picture, to correct and paste. */
export function ImageText({ id, onBack, onPasted }: Props) {
  useLanguage();
  const [state, setState] = useState<"reading" | "read" | "failed">("reading");
  const [text, setText] = useState("");

  useEffect(() => {
    if (state !== "reading") return;
    let here = true;
    textIn(id)
      .then((found) => {
        if (!here) return;
        setText(found);
        setState("read");
      })
      .catch((error: unknown) => {
        console.error(error);
        if (here) setState("failed");
      });
    return () => void (here = false);
  }, [id, state]);

  let note = t("clipboard.image.note");
  if (state === "reading") note = t("clipboard.image.reading");
  if (state === "failed") note = t("clipboard.image.failed");
  if (state === "read" && !text) note = t("clipboard.image.none");
  return (
    <>
      <ScreenHead title={t("clipboard.image.title")} onBack={onBack}>
        <Button primary icon="copy" disabled={!text.trim()} onClick={() => void pasteText(text).then(onPasted)}>
          {t("clipboard.image.paste")}
        </Button>
      </ScreenHead>
      <div className="reading">
        <Picture id={id} />
        <div>
          <textarea
            spellCheck={false}
            aria-label={t("clipboard.image.title")}
            readOnly={state !== "read"}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <small role="status">{note}</small>
        </div>
      </div>
    </>
  );
}
