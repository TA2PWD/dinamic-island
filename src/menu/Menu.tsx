import { type CSSProperties, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { chooseLanguage, setLanguage, t, useLanguage } from "../i18n/index.ts";
import { SettingsContext, useLiveSettings, useSettings, type Settings } from "../settings.ts";
import { useSecond } from "../tabs/timer/useSecond.ts";
import { Button } from "../ui/Button.tsx";
import { Icon, TabIcon, type IconName } from "../ui/Icon.tsx";
import { endOf, lineOf, type Loss } from "./losses.ts";
import { move } from "./move.ts";
import { Notch } from "./Notch.tsx";
import { act, closeMenu, loadBehind, tellDrawn, useOpening, useTray, type Action, type Opening } from "./store.ts";

const LENGTHS = ["halfHour", "hour", "tomorrow"] as const satisfies readonly Action[];

interface RowProps {
  icon: IconName;
  label: string;
  /** A short text at its end. */
  value?: string;
  /** A switch at its end. */
  on?: boolean;
  /** More opens under it, and is open. */
  expanded?: boolean;
  disabled?: boolean;
  /** `byKeys`: pressed with the keyboard. */
  onClick: (byKeys: boolean) => void;
}

/** `Tray Menu Row` in Figma. */
function Row({ icon, label, value, on, expanded, disabled, onClick }: RowProps) {
  return (
    <button
      type="button"
      className="tray-row"
      role={on === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={on}
      aria-expanded={expanded}
      disabled={disabled}
      tabIndex={-1}
      // A click that no button of the mouse made.
      onClick={(event) => onClick(event.detail === 0)}
    >
      <Icon name={icon} />
      <span>{label}</span>
      {value && <small>{value}</small>}
      {on !== undefined && <i aria-hidden />}
      {expanded !== undefined && <Icon name="forward" />}
    </button>
  );
}

/** What is on the screen behind the menu, blurred. It is seen once the menu turns to glass, while the island is hidden. */
function Glass({ picture }: { picture: ImageData }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => canvas.current!.getContext("2d")!.putImageData(picture, 0, 0), [picture]);
  return <canvas ref={canvas} width={picture.width} height={picture.height} aria-hidden />;
}

/** How long the question is there before it can be answered with yes: it comes to where the second press of a double click falls. */
const SETTLE = 400;

/** The menu once it asks (`Durum=Soru` in Figma): what is lost, and the two answers. */
function Question({ restart, losses }: { restart: boolean; losses: Loss[] }) {
  const no = useRef<HTMLButtonElement>(null);
  const since = useRef(0);
  const ends = endOf(losses);
  const now = useSecond(ends !== null, ends ?? 0);
  useLayoutEffect(() => {
    no.current!.focus();
    since.current = performance.now();
  }, []);
  return (
    <div className="fold question">
      <div>
        {losses.map((loss, at) => {
          const { icon, label, value } = lineOf(loss, now);
          return (
            <div className="tray-row" key={loss.kind} style={{ "--at": at } as CSSProperties}>
              <TabIcon name={icon} selected={false} />
              <span title={label}>{label}</span>
              <small>{value}</small>
            </div>
          );
        })}
        <div className="answers" style={{ "--at": losses.length } as CSSProperties}>
          <Button role="menuitem" tabIndex={-1} ref={no} onClick={closeMenu}>
            {t("tray.cancel")}
          </Button>
          <Button
            danger
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              if (performance.now() - since.current >= SETTLE) act(restart ? "restartAnyway" : "quitAnyway");
            }}
          >
            {t(restart ? "tray.restartAnyway" : "tray.quitAnyway")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Opened({ opening, phase, below, from, behind, asking }: Opening & { opening: number }) {
  useLanguage();
  // What was chosen no longer changes a menu that is going away.
  const now = useTray();
  const [tray, setTray] = useState(now);
  if (phase !== "closing" && tray !== now) setTray(now);
  const { shortcuts } = useSettings();
  const menu = useRef<HTMLDivElement>(null);
  const lengths = useRef<HTMLDivElement>(null);
  const [showsLengths, setShowsLengths] = useState(false);
  // Undefined until it is known whether there is one.
  const [picture, setPicture] = useState<ImageData | null>();

  const load = useEffectEvent(() => loadBehind(behind));
  useEffect(() => {
    let ended = false;
    load().then((loaded) => {
      if (!ended) setPicture(loaded);
    }, console.error);
    return () => {
      ended = true;
    };
  }, []);
  // Laid out by now: the window may show.
  const ready = picture !== undefined;
  useLayoutEffect(() => {
    if (!ready) return;
    menu.current!.focus();
    tellDrawn(opening);
  }, [ready, opening]);

  const muteRow = () => menu.current!.querySelector<HTMLElement>("[aria-expanded]");
  /** `byKeys`: the keyboard goes on among them. */
  function openLengths(byKeys: boolean) {
    setShowsLengths(true);
    // Once they are there.
    if (byKeys) requestAnimationFrame(() => lengths.current?.querySelector("button")?.focus());
  }
  function closeLengths() {
    muteRow()?.focus();
    setShowsLengths(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    const at = document.activeElement as HTMLElement;
    const inLengths = lengths.current?.contains(at) ?? false;
    let key = event.key === "Tab" ? (event.shiftKey ? "ArrowUp" : "ArrowDown") : event.key;
    // The two answers stand side by side, and every arrow goes to the other.
    if (asking) key = { ArrowRight: "ArrowDown", ArrowLeft: "ArrowUp" }[key] ?? key;
    if (key === "Escape") {
      if (inLengths) closeLengths();
      else closeMenu();
    } else if (key === "ArrowRight" && at.ariaExpanded) openLengths(true);
    else {
      const buttons = [...menu.current!.querySelectorAll<HTMLElement>("button:enabled:not([inert] *)")];
      const [first, ...rest] = buttons.filter((button) => lengths.current?.contains(button));
      const lines = buttons.filter((button) => !rest.includes(button)).map((button) => (button === first ? [first, ...rest] : [button]));
      const next = move(lines, buttons.includes(at) ? at : null, key);
      if (next) next.focus();
      else if (key === "ArrowLeft" && inLengths) closeLengths();
      else if (event.key !== "Tab") return;
    }
    event.preventDefault();
  }

  const row = (action: Action, icon: IconName, more: Partial<RowProps> = {}): ReactNode => (
    <Row icon={icon} label={t(`tray.${action}`)} onClick={() => act(action)} {...more} />
  );
  const { stuck, hidden, mutedUntil, startsWithWindows } = tray;
  const rows = (
    <>
      {stuck && (
        <div className="notice">
          <span>{t("tray.refreshFailed")}</span>
          <Button primary role="menuitem" tabIndex={-1} onClick={() => act("restart")}>
            {t("tray.restart")}
          </Button>
        </div>
      )}
      {row("open", "island", { value: shortcuts.open.replaceAll("+", " "), disabled: stuck })}
      {mutedUntil !== null ? (
        row("unmute", "moon", { value: t("tray.until", { time: mutedUntil }), disabled: stuck })
      ) : (
        <Row
          icon="moon"
          label={t("tray.mute")}
          expanded={showsLengths && !stuck}
          disabled={stuck}
          onClick={(byKeys) => (showsLengths ? closeLengths() : openLengths(byKeys))}
        />
      )}
      {mutedUntil === null && !stuck && (
        <div className="lengths" ref={lengths} inert={!showsLengths}>
          <div>
            {LENGTHS.map((length, at) => (
              <Button key={length} role="menuitem" tabIndex={-1} style={{ "--at": at } as CSSProperties} onClick={() => act(length)}>
                {t(`tray.${length}`)}
              </Button>
            ))}
          </div>
        </div>
      )}
      {row("hide", "hide", { on: hidden })}
      <hr />
      {startsWithWindows !== null && row("startWithWindows", "monitor", { on: startsWithWindows })}
      {startsWithWindows !== null && <hr />}
      {row("refresh", "refresh")}
      {row("restart", "restart-app")}
      {row("quit", "power")}
    </>
  );

  return (
    // A press on the shadow is a press beside the menu.
    <main
      className="tray-window"
      data-below={below || undefined}
      data-phase={phase}
      style={{ "--from": `${from}px` } as CSSProperties}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) closeMenu();
      }}
    >
      <div
        className="tray-menu"
        data-hidden={(hidden && !stuck) || undefined}
        ref={menu}
        role="menu"
        aria-label={document.title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        {picture && <Glass picture={picture} />}
        <div className="face">
          <div className="screen">
            <Notch tray={tray} asks={asking ? t(asking.restart ? "tray.asksRestart" : "tray.asksQuit") : undefined} />
            <div className="rows">
              <div className="fold" inert={asking !== null}>
                <div>{rows}</div>
              </div>
              {asking && <Question {...asking} />}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

/** The menu of the tray icon (`Tray Menu` in Figma). Nothing is drawn while it is closed. */
export function Menu({ settings: first, windowsLanguage }: { settings: Settings; windowsLanguage: string }) {
  const settings = useLiveSettings(first);
  const language = chooseLanguage(settings.language, windowsLanguage);
  useLayoutEffect(() => {
    setLanguage(language);
    document.documentElement.lang = language;
  }, [language]);
  const menu = useOpening();
  if (menu.opening === null) return null;
  return (
    <SettingsContext value={settings}>
      <Opened key={menu.opening} {...menu} opening={menu.opening} />
    </SettingsContext>
  );
}
