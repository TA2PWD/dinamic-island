import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SOUND_ROWS_MS, TURN, WORDS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { currentOf, heardOf, newsOf, type App, type Device, type Sound } from "../../sound/state.ts";
import { act, useSound } from "../../sound/store.ts";
import { ICON_OF_APP, ICON_OF_DEVICE, inputText, outputText, percent } from "../../sound/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { Slider } from "./Slider.tsx";
import { turnWay } from "./turn.ts";

/** What happens, and the one thing to do about it. */
function newsText(sound: Sound): ReactNode {
  const output = currentOf(sound, false);
  const count = heardOf(sound);
  switch (newsOf(sound)) {
    case "mic-off":
      return (
        <>
          <strong>{t("sound.micOff")}</strong>
          <small>{t("sound.micOffDetail")}</small>
          <Button primary icon="microphone-line" onClick={() => act({ do: "microphone", on: true })}>
            {t("sound.turnMicOn")}
          </Button>
        </>
      );
    case "unplugged":
      return (
        <>
          <strong>{t("sound.unplugged")}</strong>
          <small>{t("sound.unpluggedDetail")}</small>
          {output && (
            <Button primary icon="sound" onClick={() => act({ do: "mute-device", device: output.id, on: false })}>
              {t("sound.turnOn")}
            </Button>
          )}
        </>
      );
    case "lowered":
      return (
        <>
          <strong>{t("sound.lowered")}</strong>
          <small>{t("sound.loweredDetail")}</small>
          <Button icon="undo" onClick={() => act({ do: "restore" })}>
            {t("sound.restore")}
          </Button>
        </>
      );
    case null:
      return (
        <>
          <strong>{count ? t("sound.playing", { count }) : t("sound.nothing")}</strong>
          <small />
          {currentOf(sound, true) && (
            <Button icon="microphone-off" onClick={() => act({ do: "microphone", on: false })}>
              {t("sound.turnMicOff")}
            </Button>
          )}
        </>
      );
  }
}

/** True for as long as the volumes take to go down in a meeting, and up after it. */
function useTurning(lowered: boolean): boolean {
  const [was, setWas] = useState(lowered);
  const [turning, setTurning] = useState(false);
  if (was !== lowered) {
    setWas(lowered);
    setTurning(!isStill());
  }
  useEffect(() => {
    if (!turning) return;
    const timer = setTimeout(() => setTurning(false), TURN.waitMs + TURN.ms);
    return () => clearTimeout(timer);
  }, [turning, lowered]);
  return turning;
}

/** The volume of an app in percent; `turning`, it runs to it together with the slider. */
function Volume({ level, turning }: { level: number; turning: boolean }) {
  const number = useRef<HTMLSpanElement>(null);
  const shown = useRef(level);
  useLayoutEffect(() => {
    const element = number.current;
    const from = shown.current;
    if (!element || from === level) return;
    const show = (value: number) => {
      shown.current = value;
      element.textContent = percent(value);
    };
    if (!turning) return show(level);
    show(from);
    // It moves nothing by itself: it tells how far along its way the slider is.
    const way = turnWay(element);
    let frame = requestAnimationFrame(function step() {
      const part = way.effect?.getComputedTiming().progress ?? 1;
      show(from + (level - from) * part);
      if (part < 1) frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      way.cancel();
    };
  }, [level, turning]);
  return (
    <span className="value" ref={number}>
      {percent(level)}
    </span>
  );
}

/** `Audio Device Card` in Figma. A press beside the slider opens the choice of devices. */
function DeviceCard({ device, detail, off, onOpen }: { device: Device; detail: string; off: boolean; onOpen: () => void }) {
  return (
    <div className="card device" data-off={off || undefined}>
      <button type="button" className="press" aria-label={device.name} onClick={onOpen} />
      <Icon name={device.input ? "microphone-switch" : ICON_OF_DEVICE[device.kind]} />
      <div className="words">
        <strong>{device.name}</strong>
        <Swap id={String(off)} place={0} timing={WORDS} step={WORDS.step}>
          <small>{detail}</small>
        </Swap>
      </div>
      <Icon name="forward" />
      <div className="turn">
        <Slider key={device.id} label={t("sound.level", { name: device.name })} level={device.volume} onTurn={(volume) => act({ do: "turn-device", device: device.id, volume })} />
        <Swap id={String(off)} place={0} timing={WORDS} step={WORDS.step} className="value">
          <span>{off ? t("sound.off") : percent(device.volume)}</span>
        </Swap>
      </div>
    </div>
  );
}

/** `App Volume Row` in Figma. */
function AppRow({ app, turning, onOpen }: { app: App; turning: boolean; onOpen: () => void }) {
  return (
    <li className="app" data-off={app.muted || undefined} data-key={app.id}>
      <button type="button" className="name" onClick={onOpen}>
        <span className="tile">
          <Icon name={ICON_OF_APP[app.sort]} />
        </span>
        <strong>{app.name}</strong>
      </button>
      <Slider label={t("sound.level", { name: app.name })} level={app.volume} turning={turning} onTurn={(volume) => act({ do: "turn-app", app: app.id, volume })} />
      <Volume level={app.volume} turning={turning} />
      <IconButton
        icon="sound-switch"
        label={t(app.muted ? "sound.app.unmute" : "sound.app.mute", { name: app.name })}
        onClick={() => act({ do: "mute-app", app: app.id, on: !app.muted })}
      />
    </li>
  );
}

interface Props {
  onDevices: (input: boolean) => void;
  onApp: (app: string) => void;
  onSettings: () => void;
}

/** The output and the microphone on the left, the apps on the right. */
export function General({ onDevices, onApp, onSettings }: Props) {
  useLanguage();
  const sound = useSound();
  const output = currentOf(sound, false);
  const input = currentOf(sound, true);
  const turning = useTurning(sound.lowered);
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>("apps", { small: "1", glide: { ms: SOUND_ROWS_MS, curve: "--motion-sound-curve" } });
  return (
    <>
      <header>
        <Swap id={newsOf(sound) ?? "none"} place={0} timing={WORDS} step={WORDS.step} className="news">
          <div>{newsText(sound)}</div>
        </Swap>
        <IconButton icon="settings" label={t("sound.settings.title")} onClick={onSettings} />
      </header>
      <div className="mixer">
        <div className="devices">
          {output && <DeviceCard device={output} detail={outputText(output)} off={output.muted} onOpen={() => onDevices(false)} />}
          {input ? (
            <DeviceCard device={input} detail={inputText(sound)} off={sound.micOff || input.muted} onOpen={() => onDevices(true)} />
          ) : (
            <div className="card device" data-off="">
              <Icon name="microphone-off" />
              <span className="words">
                <strong>{t("sound.input.none")}</strong>
                <small>{t("sound.input.noneDetail")}</small>
              </span>
            </div>
          )}
        </div>
        <div className="list">
          <ul className="apps" ref={rows}>
            {sound.apps.map((app) => (
              <AppRow key={app.id} app={app} turning={turning} onOpen={() => onApp(app.id)} />
            ))}
          </ul>
          <ul className="apps gone" ref={gone} inert aria-hidden />
        </div>
      </div>
    </>
  );
}
