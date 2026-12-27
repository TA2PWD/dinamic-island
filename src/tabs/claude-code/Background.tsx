import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Item } from "../../claude/state.ts";
import { readOutput, useClaude } from "../../claude/store.ts";
import { itemText, nameOfItem, sinceText, toneOfItem } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { Back } from "./Back.tsx";
import { Empty } from "./Empty.tsx";

const READ_EVERY_MS = 2_000;

/** Subagents and background commands, those that have ended too. */
export function Background({ onOpen }: { onOpen: (id: string) => void }) {
  useLanguage();
  const now = useNow().getTime();
  const { items } = useClaude();
  if (!items.length) return <Empty icon="agent" title={t("claude.empty.background")} detail={t("claude.empty.backgroundDetail")} />;
  return (
    <ul>
      {items.map((item) => (
        <ListRow
          key={item.id}
          icon={item.kind === "agent" ? "agent" : "tool"}
          tone={toneOfItem(item)}
          title={nameOfItem(item)}
          tag={t(`claude.background.${item.kind}`)}
          detail={itemText(item)}
        >
          <span className="meta">{sinceText({ state: item.state === "running" ? "running" : "done", since: item.since }, now)}</span>
          {item.output && (
            <span className="actions">
              <Button primary icon="terminal" onClick={() => onOpen(item.id)}>
                {t("claude.background.output")}
              </Button>
            </span>
          )}
        </ListRow>
      ))}
    </ul>
  );
}

/** The end of what a command wrote, read again while it runs. */
export function Output({ item, onBack }: { item: Item; onBack: () => void }) {
  useLanguage();
  const [text, setText] = useState<string | null>(null);
  const end = useRef<HTMLPreElement>(null);
  const { id, state } = item;
  useEffect(() => {
    const read = () => void readOutput(id).then(setText).catch(console.error);
    read();
    if (state !== "running") return;
    const timer = setInterval(read, READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [id, state]);
  useLayoutEffect(() => {
    end.current?.scrollTo(0, end.current.scrollHeight);
  }, [text]);
  return (
    <>
      <Back title={nameOfItem(item)} note={itemText(item)} onBack={onBack} />
      <section className="card output">{text ? <pre ref={end}>{text}</pre> : <small>{t("claude.background.noOutput")}</small>}</section>
    </>
  );
}
