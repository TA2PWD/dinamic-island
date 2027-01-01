import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { usePartOfChoices } from "../../tools/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Face } from "../../ui/Doing.tsx";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { CopyButton, Head, useCopied } from "./Card.tsx";
import { countOf, mend, mendedLines, readJson, textOf, writeJson, type Mark, type Written } from "./json.ts";
import { bytesOf } from "./read.ts";
import { Roll } from "./Roll.tsx";
import { countSaid } from "./said.ts";
import { useFold } from "./useFold.ts";

/** As many signs of one line are drawn; all of it is copied. */
const WIDEST = 20_000;
/** Lines drawn above and below those that are seen. */
const MORE = 8;

function wrongSaid({ reason, line, about }: Mark): string {
  if (reason === "value" && !about) return t("tools.json.wrong.valueMissing", { line });
  return t(`tools.json.wrong.${reason}`, { line, about: about ?? "" });
}

/** Only the lines that are seen are drawn: an answer of a server can have a hundred thousand. */
function Lines({ lines, marks, plain, mended }: Written & { plain?: boolean; mended?: ReadonlySet<number> }) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState({ from: 0, to: 40 });
  const wrong = new Set(marks.map(({ line }) => line));
  const first = marks[0]?.line;

  function look() {
    const { scrollTop, clientHeight, firstElementChild } = box.current!;
    const height = parseFloat(getComputedStyle(firstElementChild!).lineHeight);
    const from = Math.max(0, Math.floor(scrollTop / height) - MORE);
    const to = Math.ceil((scrollTop + clientHeight) / height) + MORE;
    if (from !== seen.from || to !== seen.to) setSeen({ from, to });
  }
  // The line that is wrong is in sight.
  useEffect(() => {
    const height = parseFloat(getComputedStyle(box.current!.firstElementChild!).lineHeight);
    box.current!.scrollTop = first ? (first - 3) * height : 0;
  }, [first]);

  return (
    <div className="lines" ref={box} onScroll={look} data-plain={plain || undefined}>
      <ol style={{ "--lines": lines.length, "--digits": String(lines.length).length } as React.CSSProperties}>
        {lines.slice(seen.from, seen.to).map((line, i) => {
          const number = seen.from + i + 1;
          return (
            <li key={number} data-wrong={wrong.has(number) || undefined} data-mended={mended?.has(number) || undefined} style={{ "--at": number - 1 } as React.CSSProperties}>
              <i>{number}</i>
              <code>{line.map(({ text, paint }, at) => (paint === "plain" ? text.slice(0, WIDEST) : <b key={at} data-paint={paint}>{text.slice(0, WIDEST)}</b>))}</code>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A text of JSON over lines or on one, or what is wrong with it. */
export function JsonView({ text, onFix }: { text: string; onFix: (text: string) => void }) {
  const language = useLanguage();
  const sorted = usePartOfChoices(({ sort }) => sort);
  const [tight, setTight] = useState(false);
  const copying = useCopied();
  const card = useRef<HTMLDivElement>(null);
  /** The lines that were just mended, for a moment. */
  const [healed, setHealed] = useState<ReadonlySet<number>>();
  useEffect(() => {
    if (!healed) return;
    const timer = setTimeout(() => setHealed(undefined), TOOLS.mendedMs);
    return () => {
      clearTimeout(timer);
      setHealed(undefined);
    };
  }, [healed]);
  const json = useMemo(() => readJson(text), [text]);
  // The lines are counted as they were written, so what is wrong is never sorted.
  const asIs = useMemo(() => writeJson(json), [json]);
  const right = asIs.marks.length === 0;
  useFold(card, tight);
  /** Mended, or as it is typed: what is above and below the lines is for the other case now. */
  const isQuiet = useQuiet();
  const wasRight = useRef(right);
  useLayoutEffect(() => {
    if (wasRight.current === right) return;
    wasRight.current = right;
    if (isStill() || isQuiet()) return;
    for (const part of card.current!.querySelectorAll(".head > *, :scope > small")) part.animate({ opacity: [0, 1] }, { duration: TOOLS.partMs, easing: "ease-out" });
  }, [right]);
  const mended = useMemo(() => (right ? null : mend(text)), [right, text]);
  const written = useMemo(() => (right && (sorted || tight) ? writeJson(json, { sorted, tight }) : asIs), [right, sorted, tight, json, asIs]);

  if (!right) {
    return (
      <div className="card json" ref={card}>
        <Head title={wrongSaid(asIs.marks[0])} error>
          {mended !== null && (
            <Button primary icon="check" onClick={() => {
                // Sorted, the lines are no longer where they were.
                if (!sorted) setHealed(mendedLines(asIs.marks));
                onFix(mended);
              }}>
              {t("tools.json.fix")}
            </Button>
          )}
        </Head>
        <Lines key="lines" {...asIs} plain />
      </div>
    );
  }
  const count = countOf(json);
  const size = countSaid("tools.json.bytes", bytesOf(text.trim()), language);
  return (
    <div className="card json" ref={card}>
      <div className="head">
        <Button icon={<Face name={tight ? "json" : "compress"} />} onClick={() => setTight(!tight)}>
          <Roll>{t(tight ? "tools.json.wide" : "tools.json.tight")}</Roll>
        </Button>
        <CopyButton text={() => textOf(written)} {...copying} />
      </div>
      {tight ? <pre>{textOf(written).slice(0, WIDEST)}</pre> : <Lines key="lines" {...written} mended={healed} />}
      <small>{count ? countSaid(count.fields ? "tools.json.fields" : "tools.json.items", count.count, language, { size }) : size}</small>
    </div>
  );
}
