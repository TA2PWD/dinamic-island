import { useState } from "react";
import { CLAUDE } from "../../assets/theme/island.ts";
import { addedTo, type Session } from "../../claude/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { useCardMoves } from "../../ui/useCardMoves.ts";

interface Drawn {
  lines: string[];
  /** A number for each of them that stays with it. */
  keys: number[];
  next: number;
}

/** The last tools of a session, the last one first: a new one comes from the top and pushes the others down. */
export function Tools({ tools }: { tools: Session["tools"] }) {
  useLanguage();
  const [list, gone] = useCardMoves<HTMLDListElement, HTMLDListElement>("tools", { small: "1", fromNone: true, ...CLAUDE.tools, isQuiet: useQuiet() });
  const lines = tools.map(({ tool, target }) => `${tool}\n${target}`);
  const [drawn, setDrawn] = useState<Drawn>({ lines: [], keys: [], next: 0 });
  let { keys } = drawn;
  if (lines.join("\0") !== drawn.lines.join("\0")) {
    const added = addedTo(drawn.lines, lines);
    const next = drawn.next + added;
    keys = lines.map((_, i) => (i < added ? next - 1 - i : drawn.keys[i - added]));
    setDrawn({ lines, keys, next });
  }
  return (
    <div className="tool-list">
      {!tools.length && <small>{t("claude.detail.noTools")}</small>}
      <dl className="tools" ref={list}>
        {tools.map(({ tool, target }, i) => (
          <div key={keys[i]} data-key={keys[i]}>
            <dt data-tone="notification">{tool}</dt>
            <dd title={target}>{target}</dd>
          </div>
        ))}
      </dl>
      <dl className="tools gone" ref={gone} inert aria-hidden />
    </div>
  );
}
