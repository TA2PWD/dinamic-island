import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LINE } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { useComes } from "../../ui/useComes.ts";
import { CopyButton, Head, useCopied } from "./Card.tsx";
import { carried, partsOf, readPattern, troubleOf, type Match, type Pattern } from "./pattern.ts";
import { countSaid } from "./said.ts";
import { useMarks } from "./useMarks.ts";

/** A pattern that takes longer is given up. */
const LONGEST_MS = 500;

/** The matches, and the sample they were found in. */
interface Found {
  matches: Match[];
  sample: string;
}
const NONE: Found = { matches: [], sample: "" };

/** Looks for the matches in a worker, which can be stopped. `null` when it took too long. */
function useMatches(pattern: Pattern | null, sample: string): Found | null {
  const [found, setFound] = useState<Found | null>(NONE);
  const worker = useRef<Worker | null>(null);
  const key = pattern && `${pattern.flags}/${pattern.source}`;
  useEffect(() => {
    if (!pattern) return setFound(NONE);
    const own = (worker.current ??= new Worker(new URL("./pattern.worker.ts", import.meta.url), { type: "module" }));
    const stop = () => {
      own.terminate();
      worker.current = null;
    };
    let answered = false;
    own.onmessage = ({ data }: MessageEvent<Match[]>) => {
      answered = true;
      clearTimeout(timer);
      setFound({ matches: data, sample });
    };
    const timer = setTimeout(() => {
      stop();
      setFound(null);
    }, LONGEST_MS);
    own.postMessage([pattern, sample]);
    return () => {
      clearTimeout(timer);
      // It may be busy with this one for ever.
      if (!answered) stop();
    };
  }, [key, sample]);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  return found;
}

interface Props {
  text: string;
  sample: string;
  onSample: (sample: string) => void;
  onPaste: () => void;
}

/** Tries a pattern on a sample, which can be changed. */
export function RegexView({ text, sample, onSample, onPaste }: Props) {
  const language = useLanguage();
  const copying = useCopied();
  /** What can be done: to paste, to copy, or nothing while the pattern is broken. */
  const button = useComes<HTMLButtonElement>(LINE, useQuiet());
  const pattern = useMemo(() => (text ? readPattern(text) : null), [text]);
  const trouble = useMemo(() => pattern && troubleOf(pattern), [pattern]);
  const found = useMatches(trouble ? null : pattern, sample);
  const marks = useRef<HTMLDivElement>(null);
  const wrong = trouble ?? (found ? null : "slow");

  // The sample may have been changed since they were found.
  const matches = useMemo(() => carried(found?.matches ?? [], found?.sample ?? "", sample), [found, sample]);
  /** What is marked on the screen. */
  const marked = useRef(NONE);
  const parts = useMemo(() => partsOf(matches, carried(marked.current.matches, marked.current.sample, sample)), [matches, sample]);
  useLayoutEffect(() => void (marked.current = { matches, sample }));
  useMarks(marks, parts);
  const pieces = parts.flatMap(({ start, end, on }, i) => [
    sample.slice(parts[i - 1]?.end ?? 0, start),
    <mark key={start} data-on={on || undefined}>
      {sample.slice(start, end)}
    </mark>,
  ]);

  function title(): string {
    if (!pattern) return t("tools.cards.regex.name");
    if (wrong) return t(`tools.regex.wrong.${wrong}`);
    return matches.length ? countSaid("tools.regex.matches", matches.length, language) : t("tools.regex.none");
  }

  return (
    <div className="card regex">
      <Head title={title()} note={pattern ? undefined : t("tools.cards.regex.does")} error={wrong !== null} rolls={pattern && !wrong && matches.length ? { form: matches.length === 1 ? "one" : undefined } : undefined}>
        {!pattern && (
          <Button key="paste" ref={button} primary icon="copy" onClick={onPaste}>
            {t("tools.paste")}
          </Button>
        )}
        {pattern && !wrong && (
          <CopyButton key="copy" ref={button} label={t("tools.regex.copy")} disabled={!matches.length} text={() => matches.map(([start, end]) => sample.slice(start, end)).join("\n")} {...copying} />
        )}
      </Head>
      <small>{t("tools.regex.sample")}</small>
      <div className="sample">
        <div aria-hidden ref={marks}>
          {pieces}
          {sample.slice(parts.at(-1)?.end ?? 0)}
          {/* As the text field, it has a last line that is empty. */}
          {"\n"}
        </div>
        <textarea
          value={sample}
          spellCheck={false}
          aria-label={t("tools.regex.sample")}
          maxLength={20_000}
          onChange={({ target }) => onSample(target.value)}
          onScroll={({ currentTarget }) => marks.current!.scrollTo({ top: currentTarget.scrollTop })}
        />
      </div>
    </div>
  );
}
