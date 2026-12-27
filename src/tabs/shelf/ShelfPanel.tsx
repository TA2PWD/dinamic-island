import { useEffect, useState, type ReactNode } from "react";
import { sizeText } from "../../clipboard/state.ts";
import { useOver } from "../../dropped.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { draftOf } from "../../notes/state.ts";
import { saveNote, takeDropped } from "../../notes/store.ts";
import { bytesOf, shortName, zipDate, type Choices, type Refused } from "../../shelf/state.ts";
import { act, ask, findShelved, shelveDropped, useMissing, useShelf, zipShelved } from "../../shelf/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { Locked } from "../../ui/Locked.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { useCameBack } from "../../ui/useCameBack.ts";
import { useOpenTab } from "../open.ts";
import { Cards } from "./Cards.tsx";

/** How long it says that something was not taken. */
const NOTICE_MS = 5000;
/** How long the new zip stands out. */
const ZIP_MS = 10_000;

const CHOICES = ["open", "leave", "old"] as const satisfies (keyof Choices)[];

/** What the row above the cards can be; a later one comes from the right. */
const LINES = ["count", "locked", "missing", "chosen", "zip", "left", "refused"] as const;

/** Where each screen stands: the settings come from the right, the others fade in. */
const SCREENS = { places: 0, bare: 0, list: 0, settings: 1 } as const;

const NOTHING: ReadonlySet<number> = new Set();

/** Nothing that lasts longer than the tab is seen: `value` goes back to `null` after a while, and with the tab. */
function usePassing<T>(ms: number) {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (value === null) return;
    const timer = setTimeout(() => setValue(null), ms);
    return () => {
      clearTimeout(timer);
      setValue(null);
    };
  }, [value, ms]);
  return [value, setValue] as const;
}

function Say({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="line">
      <strong>{title}</strong>
      {detail && <small>{detail}</small>}
      <span className="right">{children}</span>
    </div>
  );
}

/** One of the two places to drop on. */
function Target({ to, icon, over }: { to: "shelf" | "note"; icon: IconName; over: boolean }) {
  useLanguage();
  return (
    <div className="place" data-to={to} data-over={over || undefined}>
      <Icon name={icon} />
      <strong>{t(`shelf.drop.${to}`)}</strong>
      <small>{t(`shelf.drop.${to}Detail`)}</small>
    </div>
  );
}

export function ShelfPanel() {
  const language = useLanguage();
  const { items, choices, left, locked } = useShelf();
  const cameBack = useCameBack(locked);
  const [missing, lookForMissing] = useMissing(items);
  const [settings, setSettings] = useState(false);
  const [picked, setPicked] = useState(NOTHING);
  /** The missing one that was pressed last. */
  const [asked, setAsked] = useState<number | null>(null);
  const [refused, setRefused] = usePassing<{ title: string; detail?: string }>(NOTICE_MS);
  const [made, setMade] = usePassing<{ id: number; count: number }>(ZIP_MS);
  const openTab = useOpenTab();

  // The other program may have closed the list since.
  useEffect(() => {
    if (locked) act({ do: "look" });
  }, [locked]);

  const refuse = (what: Refused | null) => what && setRefused({ title: t(`shelf.refused.${what.why}`, { name: shortName(what.name) }), detail: t(`shelf.refused.${what.why}Detail`) });
  const toNote = async () => {
    const staged = await takeDropped();
    const draft = draftOf(staged);
    if (draft && (await saveNote(draft)) !== null) openTab("notes");
    else setRefused({ title: staged.refused ? t("notes.refused", { count: staged.refused }) : t("notes.failed") });
  };
  const targetOf = (on: Element | null) => (on?.closest<HTMLElement>("[data-to]")?.dataset.to === "note" ? "note" : "shelf");
  const over = useOver((on) => {
    // Beside the two places, such as on the tab bar, it is for the shelf.
    (targetOf(on) === "note" ? toNote() : shelveDropped().then(refuse)).catch(console.error);
  });

  // Some may have left meanwhile.
  const chosen = items.filter(({ id }) => picked.has(id));
  const chosenIds = new Set(chosen.map(({ id }) => id));
  const choose = (id: number, add: boolean) => {
    setMade(null);
    if (missing.has(id)) return setAsked(id);
    if (!add && !chosen.length) return;
    const next = new Set(chosenIds);
    if (!next.delete(id) && items.find((item) => item.id === id)?.copying === null) next.add(id);
    setPicked(next);
  };
  const zip = async () => {
    setPicked(NOTHING);
    const done = await zipShelved([...chosenIds], t("shelf.zip.name", { date: zipDate(new Date(), language) }));
    if (typeof done === "number") return setMade({ id: done, count: chosen.length });
    refuse(done);
    lookForMissing();
  };

  const lost = items.find(({ id }) => id === asked && missing.has(id)) ?? items.find(({ id }) => missing.has(id));
  const zipped = made && items.find(({ id }) => id === made.id);
  const size = (bytes: number) => (bytes ? sizeText(bytes, language) : undefined);
  const settingsButton = <IconButton icon="settings" label={t("shelf.settings.title")} onClick={() => setSettings(true)} />;

  let line: (typeof LINES)[number] = "count";
  let head = (
    <Say title={t("shelf.count", { count: items.length })} detail={size(bytesOf(items))}>
      <Button icon="bin" onClick={() => act({ do: "clear" })}>
        {t("shelf.clear")}
      </Button>
      {settingsButton}
    </Say>
  );
  if (locked) {
    line = "locked";
    head = (
      <div className="line">
        <Locked title={t("shelf.locked")} look={() => ask({ do: "look" })} />
        <span className="right">{settingsButton}</span>
      </div>
    );
  }
  if (lost) {
    line = "missing";
    head = (
      <Say title={t("shelf.missing.title", { name: shortName(lost.name) })} detail={lost.from ? t("shelf.missing.detail", { folder: lost.from }) : undefined}>
        <Button icon="close" onClick={() => act({ do: "remove", ids: [lost.id] })}>
          {t("shelf.remove")}
        </Button>
        <Button primary icon="folder" onClick={() => void findShelved(lost.id).then(refuse).catch(console.error)}>
          {t("shelf.missing.find")}
        </Button>
      </Say>
    );
  }
  if (chosen.length) {
    line = "chosen";
    head = (
      <Say title={t("shelf.chosen", { count: chosen.length })} detail={size(bytesOf(chosen))}>
        <Button primary icon="zip" onClick={() => void zip().catch(console.error)}>
          {t("shelf.zip.make")}
        </Button>
        <IconButton icon="close" label={t("shelf.unchoose")} onClick={() => setPicked(NOTHING)} />
      </Say>
    );
  }
  if (made && zipped) {
    line = "zip";
    head = (
      <Say title={t("shelf.zip.done")} detail={t("shelf.zip.detail", { count: made.count, size: sizeText(zipped.bytes, language) })}>
        <Button icon="folder" onClick={() => act({ do: "show-in-folder", id: zipped.id })}>
          {t("shelf.zip.show")}
        </Button>
        <Button primary icon="copy" onClick={() => act({ do: "copy", id: zipped.id })}>
          {t("shelf.copy")}
        </Button>
      </Say>
    );
  }
  if (left) {
    line = "left";
    head = (
      <Say title={items.length ? t("shelf.left.some", { count: left }) : t("shelf.left.all")} detail={items.length ? undefined : t("shelf.left.allDetail")}>
        <Button primary icon="undo" onClick={() => act({ do: "undo" })}>
          {t("shelf.left.undo")}
        </Button>
      </Say>
    );
  }
  if (refused) {
    line = "refused";
    head = <Say title={refused.title} detail={refused.detail} />;
  }

  let is: keyof typeof SCREENS = "list";
  let screen;
  if (over) {
    is = "places";
    screen = (
      <div className="places">
        <Target to="shelf" icon="shelf" over={targetOf(over) === "shelf"} />
        <Target to="note" icon="text" over={targetOf(over) === "note"} />
      </div>
    );
  } else if (settings) {
    is = "settings";
    screen = (
      <>
        <header>
          <IconButton icon="back" label={t("shelf.settings.back")} onClick={() => setSettings(false)} />
          <h2>{t("shelf.settings.title")}</h2>
        </header>
        <div className="settings">
          {CHOICES.map((name) => (
            <SwitchRow key={name} label={t(`shelf.settings.${name}`)} on={choices[name]} onChange={(on) => act({ do: "choose", choices: { ...choices, [name]: on } })} />
          ))}
        </div>
      </>
    );
  } else if (!items.length && line === "count") {
    is = "bare";
    screen = (
      <div className="nothing">
        <Icon name="shelf" />
        <strong>{t("shelf.empty.title")}</strong>
        <small>{t("shelf.empty.detail")}</small>
        {settingsButton}
      </div>
    );
  } else {
    screen = (
      <>
        <header role="status">
          <Swap id={line} place={LINES.indexOf(line)}>
            {head}
          </Swap>
        </header>
        <Cards items={items} missing={missing} chosen={chosenIds} made={zipped?.id ?? null} back={cameBack} onChoose={choose} onGone={lookForMissing}>
          {!items.length && (
            <div className="nothing">
              <Icon name="shelf" />
              <small>{t("shelf.empty.again")}</small>
            </div>
          )}
        </Cards>
      </>
    );
  }
  return (
    <Swap id={is} place={SCREENS[is]} className="shelf-tab">
      <div className="shelf">{screen}</div>
    </Swap>
  );
}
