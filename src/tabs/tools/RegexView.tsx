import { useEffect, useMemo, useRef, useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { CopyButton, Head, useCopied } from "./Card.tsx";
import { readPattern, troubleOf, type Match, type Pattern } from "./pattern.ts";
import { countSaid } from "./said.ts";

/** A pattern that takes longer is given up. */
const LONGEST_MS = 500;

/** Looks for the matches in a worker, which can be stopped. `null` when it took too long. */
function useMatches(pattern: Pattern | null, sample: string): Match[] | null {
  const [found, setFound] = useState<Match[] | null>([]);
  const worker = useRef<Worker | null>(null);
  const key = pattern && `${pattern.flags}/${pattern.source}`;
  useEffect(() => {
    if (!pattern) return setFound([]);
    const own = (worker.current ??= new Worker(new URL("./pattern.worker.ts", import.meta.url), { type: "module" }));
    const stop = () => {
      own.terminate();
      worker.current = null;
    };
    let answered = false;
    own.onmessage = ({ data }: MessageEvent<Match[]>) => {
      answered = true;
      clearTimeout(timer);
      setFound(data);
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
  const pattern = useMemo(() => (text ? readPattern(text) : null), [text]);
  const trouble = useMemo(() => pattern && troubleOf(pattern), [pattern]);
  const found = useMatches(trouble ? null : pattern, sample);
  const marks = useRef<HTMLDivElement>(null);
  const wrong = trouble ?? (found ? null : "slow");

  // Those of a moment ago may end behind a sample that has just become shorter.
  const matches = (found ?? []).filter(([, end]) => end <= sample.length);
  const pieces = matches.flatMap(([start, end], i) => [sample.slice(matches[i - 1]?.[1] ?? 0, start), <mark key={start}>{sample.slice(start, end)}</mark>]);

  function title(): string {
    if (!pattern) return t("tools.cards.regex.name");
    if (wrong) return t(`tools.regex.wrong.${wrong}`);
    return matches.length ? countSaid("tools.regex.matches", matches.length, language) : t("tools.regex.none");
  }

  return (
    <div className="card regex">
      <Head title={title()} note={pattern ? undefined : t("tools.cards.regex.does")} error={wrong !== null}>
        {!pattern && (
          <Button primary icon="copy" onClick={onPaste}>
            {t("tools.paste")}
          </Button>
        )}
        {pattern && !wrong && (
          <CopyButton label={t("tools.regex.copy")} disabled={!matches.length} text={() => matches.map(([start, end]) => sample.slice(start, end)).join("\n")} {...copying} />
        )}
      </Head>
      <small>{t("tools.regex.sample")}</small>
      <div className="sample">
        <div aria-hidden ref={marks}>
          {pieces}
          {sample.slice(matches.at(-1)?.[1] ?? 0)}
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
