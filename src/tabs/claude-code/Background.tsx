import { useEffect, useState } from "react";
import type { Item } from "../../claude/state.ts";
import { readOutput, useClaude } from "../../claude/store.ts";
import { itemText, nameOfItem, sinceText, toneOfItem } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import type { IconName } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { Mark, useJustEnded } from "../../ui/Mark.tsx";
import { RowList } from "../../ui/RowList.tsx";
import { Words } from "../../ui/Words.tsx";
import { Back } from "./Back.tsx";
import { Empty } from "./Empty.tsx";
import { Lines } from "./Lines.tsx";

const READ_EVERY_MS = 2_000;

/** What the icon shows for a moment once it has ended. One that was stopped says nothing. */
const ENDED: Partial<Record<Item["state"], IconName>> = { done: "check", failed: "close" };

function ItemRow({ item, onOpen }: { item: Item; onOpen: () => void }) {
  useLanguage();
  const now = useNow().getTime();
  const { id, kind, state, since, output } = item;
  const isRunning = state === "running";
  const isJustEnded = useJustEnded(!isRunning);
  const icon = kind === "agent" ? "agent" : "tool";
  return (
    <ListRow
      id={id}
      icon={<Mark name={(isJustEnded && ENDED[state]) || icon} turns={isRunning} />}
      tone={toneOfItem(item)}
      title={nameOfItem(item)}
      tag={t(`claude.background.${kind}`)}
      detail={<Words kind={itemText(item)}>{itemText(item)}</Words>}
    >
      <span className="meta">
        <Words kind={String(isRunning)}>{sinceText({ state: isRunning ? "running" : "done", since }, now)}</Words>
      </span>
      {output && (
        <span className="actions">
          <Button primary icon="terminal" onClick={onOpen}>
            {t("claude.background.output")}
          </Button>
        </span>
      )}
    </ListRow>
  );
}

/** Subagents and background commands, those that have ended too. */
export function Background({ onOpen }: { onOpen: (id: string) => void }) {
  useLanguage();
  const { items } = useClaude();
  if (!items.length) return <Empty icon="agent" title={t("claude.empty.background")} detail={t("claude.empty.backgroundDetail")} />;
  return (
    <RowList name="background" fromAbove>
      {items.map((item) => (
        <ItemRow key={item.id} item={item} onOpen={() => onOpen(item.id)} />
      ))}
    </RowList>
  );
}

/** The end of what a command wrote, read again while it runs. */
export function Output({ item, onBack }: { item: Item; onBack: () => void }) {
  useLanguage();
  const [text, setText] = useState<string | null>(null);
  const { id, state } = item;
  useEffect(() => {
    const read = () => void readOutput(id).then(setText).catch(console.error);
    read();
    if (state !== "running") return;
    const timer = setInterval(read, READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [id, state]);
  return (
    <>
      <Back title={nameOfItem(item)} note={itemText(item)} onBack={onBack} />
      <section className="card output">{text ? <Lines text={text} /> : <small>{t("claude.background.noOutput")}</small>}</section>
    </>
  );
}
