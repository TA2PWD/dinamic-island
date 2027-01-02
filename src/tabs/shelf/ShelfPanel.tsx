import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { LOCKED, SHELF, SWAP } from "../../assets/theme/island.ts";
import { sizeText } from "../../clipboard/state.ts";
import { useOver } from "../../dropped.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { draftOf } from "../../notes/state.ts";
import { saveNote, takeDropped } from "../../notes/store.ts";
import { bytesOf, placesFor, shortName, zipDate, type Choices, type Place, type Refused } from "../../shelf/state.ts";
import { act, ask, findShelved, shelveDropped, useMissing, useShelf, zipShelved } from "../../shelf/store.ts";
import { canSend } from "../../tailscale/state.ts";
import { sendDropped, sendShelved, usePartOfTailscale } from "../../tailscale/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { Locked } from "../../ui/Locked.tsx";
import { isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { useCameBack } from "../../ui/useCameBack.ts";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { useOpenTab } from "../open.ts";
import { Cards } from "./Cards.tsx";
import { CopyIcon } from "./CopyIcon.tsx";
import { droppedOn, land, split, type Dropped } from "./moves.ts";
import { usePassing } from "./usePassing.ts";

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

interface SayProps {
  title: string;
  /** Of a title with a number: whether another one takes its place without moving; else only the digits that change do. */
  isQuiet?: () => boolean;
  detail?: string;
  children?: ReactNode;
}

function Say({ title, isQuiet, detail, children }: SayProps) {
  return (
    <div className="line">
      {isQuiet ? <Digits text={title} timing={SHELF.digits} fromEnd isQuiet={isQuiet} /> : <strong>{title}</strong>}
      {detail && <small>{detail}</small>}
      <span className="right">{children}</span>
    </div>
  );
}

/** What the screens give way to each other on. */
const stageOf = (screen: HTMLElement | null) => screen?.parentElement ?? null;

const ICON_OF: Record<Place, IconName> = { shelf: "shelf", note: "text", device: "send" };

/** One of the places to drop on. */
function Target({ to, over }: { to: Place; over: boolean }) {
  useLanguage();
  return (
    <div className="place" data-to={to} data-over={over || undefined}>
      <Icon name={ICON_OF[to]} />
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
  /** The cards that are put in a zip. */
  const [zipping, setZipping] = useState(NOTHING);
  /** All of the cards go, or come back. */
  const [inTurn, setInTurn] = usePassing<true>(SHELF.turnMs);
  const [copied, setCopied] = usePassing<true>(SHELF.copiedMs);
  /** Since something was dropped on the shelf, until it is there: what was there before. */
  const [waiting, setWaiting] = usePassing<ReadonlySet<number>>(SHELF.landWaitMs);
  const dropped = useRef<Dropped | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLElement>(null);
  const isQuiet = useJustShown();
  const empty = useComes<HTMLDivElement>(SHELF.empty);
  const openTab = useOpenTab();

  // Once the line says what was not taken, it shakes its head.
  useEffect(() => {
    if (!refused || isStill()) return;
    const line = top.current?.querySelector(":scope > .swap > :not([inert])");
    line?.animate({ translate: LOCKED.shake.map((x) => `${x}px`) }, { duration: LOCKED.shakeMs, delay: SWAP.ms, easing: "ease-in-out" });
  }, [refused]);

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
  const sends = usePartOfTailscale(canSend);
  // Every tab is there until they can be turned off.
  const places = placesFor(() => true, sends);
  // Beside the places, such as on the tab bar, it is for the first one.
  const targetOf = (on: Element | null) => places.find((place) => place === on?.closest<HTMLElement>("[data-to]")?.dataset.to) ?? places[0];
  const toDevice = (sending: Promise<unknown>) => {
    sending.catch(console.error);
    openTab("tailscale");
  };
  const over = useOver((on) => {
    const to = targetOf(on);
    if (to === "note") return void toNote().catch(console.error);
    if (to === "device") return toDevice(sendDropped());
    if (to !== "shelf") return;
    dropped.current = droppedOn(stageOf(root.current));
    setWaiting(new Set(items.map(({ id }) => id)));
    shelveDropped()
      .then(refuse)
      .catch(console.error)
      .finally(() => setWaiting(null));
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
    setZipping(chosenIds);
    const done = await zipShelved([...chosenIds], t("shelf.zip.name", { date: zipDate(new Date(), language) })).finally(() => setZipping(NOTHING));
    if (typeof done === "number") return setMade({ id: done, count: chosen.length });
    refuse(done);
    lookForMissing();
  };

  const allAtOnce = (action: "clear" | "undo") => {
    setInTurn(true);
    act({ do: action });
  };

  const lost = items.find(({ id }) => id === asked && missing.has(id)) ?? items.find(({ id }) => missing.has(id));
  const zipped = made && items.find(({ id }) => id === made.id);
  const size = (bytes: number) => (bytes ? sizeText(bytes, language) : undefined);
  const settingsButton = <IconButton icon="settings" label={t("shelf.settings.title")} onClick={() => setSettings(true)} />;

  let line: (typeof LINES)[number] = "count";
  let head = (
    <Say title={t("shelf.count", { count: items.length })} isQuiet={isQuiet} detail={size(bytesOf(items))}>
      <Button icon="bin" onClick={() => allAtOnce("clear")}>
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
      <Say title={t("shelf.chosen", { count: chosen.length })} isQuiet={isQuiet} detail={size(bytesOf(chosen))}>
        {sends && (
          <Button icon="send" onClick={() => (setPicked(NOTHING), toDevice(sendShelved([...chosenIds])))}>
            {t("shelf.send")}
          </Button>
        )}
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
        <Button
          primary
          onClick={() => {
            act({ do: "copy", id: zipped.id });
            setCopied(true);
          }}
        >
          <CopyIcon copied={copied !== null} />
          {t("shelf.copy")}
        </Button>
      </Say>
    );
  }
  if (left) {
    line = "left";
    head = (
      <Say title={items.length ? t("shelf.left.some", { count: left }) : t("shelf.left.all")} detail={items.length ? undefined : t("shelf.left.allDetail")}>
        <Button primary icon="undo" onClick={() => allAtOnce("undo")}>
          {t("shelf.left.undo")}
        </Button>
      </Say>
    );
  }
  if (refused) {
    line = "refused";
    head = <Say title={refused.title} detail={refused.detail} />;
  }

  /** What was dropped is there. */
  const landed = waiting !== null && items.some(({ id }) => !waiting.has(id));
  let is: keyof typeof SCREENS = "list";
  let screen;
  if (over || (waiting && !landed)) {
    is = "places";
    const to = over ? targetOf(over) : "shelf";
    screen = (
      <div className="places">
        {places.map((place) => (
          <Target key={place} to={place} over={to === place} />
        ))}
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
        <header role="status" ref={top}>
          <Swap id={line} place={LINES.indexOf(line)}>
            {head}
          </Swap>
        </header>
        <Cards items={items} missing={missing} chosen={chosenIds} made={zipped?.id ?? null} zipping={zipping} inTurn={cameBack || inTurn !== null} onChoose={choose} onGone={lookForMissing}>
          {!items.length && (
            <div className="nothing" ref={empty} data-late={inTurn ?? undefined}>
              <Icon name="shelf" />
              <small>{t("shelf.empty.again")}</small>
            </div>
          )}
        </Cards>
      </>
    );
  }

  const wasOn = useRef(is);
  useLayoutEffect(() => {
    const before = wasOn.current;
    wasOn.current = is;
    const stage = stageOf(root.current);
    if (!stage || before === is) return;
    if ((before === "bare" && is === "places") || (before === "places" && is === "bare")) split(stage, is === "bare");
  }, [is]);
  useLayoutEffect(() => {
    if (!landed) return;
    const stage = stageOf(root.current);
    if (stage && dropped.current) land(stage, dropped.current, waiting);
    dropped.current = null;
    setWaiting(null);
  }, [landed, waiting, setWaiting]);

  return (
    <Swap id={is} place={SCREENS[is]} className="shelf-tab">
      <div className="shelf" ref={root}>{screen}</div>
    </Swap>
  );
}
