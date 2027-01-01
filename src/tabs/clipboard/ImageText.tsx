import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CLIPBOARD, SWAP } from "../../assets/theme/island.ts";
import { textIn } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { pasteText, type Outcome } from "../../paste.ts";
import { Button } from "../../ui/Button.tsx";
import { isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useComes } from "../../ui/useComes.ts";
import { comeInLines, fly, wholeIn, type Flight } from "./flight.ts";
import { Picture, ScreenHead } from "./parts.tsx";

const LIGHT = { ms: SWAP.ms, outMs: SWAP.outMs, from: { opacity: 0 } };

interface Props {
  id: number;
  /** The picture as it stood in the preview. */
  from: Flight | null;
  onBack: () => void;
  onPasted: (outcome: Outcome) => void;
}

/** The text in a picture, to correct and paste. */
export function ImageText({ id, from, onBack, onPasted }: Props) {
  useLanguage();
  const [state, setState] = useState<"reading" | "read" | "failed">("reading");
  const [text, setText] = useState("");
  const place = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  /** How large the picture is, for the light that passes over it while it is read. */
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  /** The light has passed once: reading is often over sooner. */
  const [passed, setPassed] = useState(from === null);
  const reading = state === "reading" || !passed;
  const light = useComes<HTMLSpanElement>(LIGHT);

  useLayoutEffect(() => {
    const picture = place.current?.querySelector<HTMLElement>(".picture");
    if (!from || !picture) return;
    setSize(wholeIn(from.size, picture.getBoundingClientRect()));
    return fly(from, picture);
  }, [from]);

  useEffect(() => {
    if (passed) return;
    const timer = setTimeout(() => setPassed(true), CLIPBOARD.read.lightMs);
    return () => clearTimeout(timer);
  }, [passed]);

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

  const wasReading = useRef(true);
  useLayoutEffect(() => {
    if (wasReading.current && !reading && field.current?.value && !isStill()) comeInLines(field.current);
    wasReading.current = reading;
  }, [reading]);

  let note: "note" | "reading" | "failed" | "none" = "note";
  if (reading) note = "reading";
  else if (state === "failed") note = "failed";
  else if (!text) note = "none";
  return (
    <>
      <ScreenHead title={t("clipboard.image.title")} onBack={onBack}>
        <Button primary icon="copy" disabled={reading || !text.trim()} onClick={() => void pasteText(text).then(onPasted)}>
          {t("clipboard.image.paste")}
        </Button>
      </ScreenHead>
      <div className="reading" ref={place}>
        <span className="read">
          <Picture id={id} />
          {reading && size && <span className="light" ref={light} style={{ width: size.width, height: size.height }} />}
        </span>
        <div>
          <textarea
            ref={field}
            spellCheck={false}
            aria-label={t("clipboard.image.title")}
            readOnly={reading || state !== "read"}
            value={reading ? "" : text}
            onChange={(event) => setText(event.target.value)}
          />
          <Swap id={note} place={0} step={0} className="says">
            <small role="status">{t(`clipboard.image.${note}`)}</small>
          </Swap>
        </div>
      </div>
    </>
  );
}
