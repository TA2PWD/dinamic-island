import { useLayoutEffect } from "react";
import { SEARCH } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Filter } from "../../search/rank.ts";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { Ground } from "./Ground.tsx";
import { AnIcon, ReadingDetail, Row } from "./parts.tsx";
import type { Shown } from "./shown.ts";

interface Props {
  id: string;
  rows: readonly Shown[];
  /** The web search, under everything else. */
  last: Shown | undefined;
  typed: string;
  filter: Filter;
  /** Which of all results is chosen; the first one is the card. */
  at: number;
  /** How many files are read, when the first reading is not over yet. */
  reading: string | null;
  /** The key of the row that was just done. */
  ticked: string | undefined;
  onPress: (row: Shown) => void;
  isQuiet: () => boolean;
}

const MOVES = { ms: SEARCH.rowsMs, curve: "--motion-search-curve", outMs: SEARCH.outMs, waitMs: SEARCH.waitMs } as const;

/** What else fits, beside the card. Those that still fit after the next letter glide to their new places. */
export function Rows({ id, rows, last, typed, filter, at, reading, ticked, onPress, isQuiet }: Props) {
  useLanguage();
  const [list, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>(filter, { small: "1", glide: MOVES, isQuiet });

  const found = rows.map(({ key }) => key).join();
  useLayoutEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [list, at, found]);

  const row = (shown: Shown, place: number) => (
    <Row key={shown.key} shown={shown} typed={typed} id={`${id}-${place}`} selected={place === at} ticked={shown.key === ticked} onPress={() => onPress(shown)} />
  );
  const isLast = last !== undefined && at === rows.length + 1;
  return (
    <div className="stage">
      <div className="results" role="listbox" id={`${id}-list`} aria-label={t("search.results")} ref={list}>
        <Ground at={at === 0 ? null : at - 1 + (isLast && reading !== null ? 1 : 0)} />
        {rows.map((shown, place) => row(shown, place + 1))}
        {reading !== null && (
          <div className="result" role="status" data-key="reading">
            <span className="tile" data-tone="error">
              <AnIcon icon={{ ui: "file" }} />
            </span>
            <span className="words">
              <strong>{t("search.reading")}</strong>
              <span>
                <ReadingDetail count={reading} isQuiet={isQuiet} />
              </span>
            </span>
            <small>{t("search.kinds.file")}</small>
          </div>
        )}
        {last && row(last, rows.length + 1)}
      </div>
      <div className="results gone" ref={gone} inert aria-hidden />
    </div>
  );
}
