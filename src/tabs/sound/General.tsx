import { useEffect, useState, type ReactNode } from "react";
import { SOUND, TURN, WORDS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { currentOf, heardOf, newsOf, type App, type Device, type Sound } from "../../sound/state.ts";
import { act, useSound } from "../../sound/store.ts";
import { ICON_OF_APP, ICON_OF_DEVICE, inputText, outputText } from "../../sound/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { Slider } from "./Slider.tsx";
import { useHand } from "./turn.ts";
import { Volume } from "./Volume.tsx";

/** "3 apps playing sound". Only the number moves. */
function Playing({ count }: { count: number }) {
  const [before, after] = t("sound.playing", { count }).split(String(count));
  return (
    <strong>
      {before}
      <Digits text={String(count)} timing={SOUND.digits} fromEnd isQuiet={useQuiet()} />
      {after}
    </strong>
  );
}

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
          {count ? <Playing count={count} /> : <strong>{t("sound.nothing")}</strong>}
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

/** `Audio Device Card` in Figma. A press beside the slider opens the choice of devices. */
function DeviceCard({ device, detail, off, onOpen }: { device: Device; detail: string; off: boolean; onOpen: () => void }) {
  const [turn, isByHand] = useHand((volume) => act({ do: "turn-device", device: device.id, volume }));
  const isQuiet = useQuiet();
  // `Swap` leaves a copy of an element only: words stand in one of their own.
  const gives = { place: 0, timing: WORDS, step: WORDS.step, isQuiet };
  const icon = device.input ? "microphone-switch" : ICON_OF_DEVICE[device.kind];
  return (
    <div className="card device" data-off={off || undefined} data-side={device.input ? "input" : "output"}>
      <button type="button" className="press" aria-label={device.name} onClick={onOpen} />
      <Swap id={icon} {...gives} className="sign">
        <Icon name={icon} />
      </Swap>
      <div className="words">
        <Swap id={device.id} {...gives}>
          <strong>
            <span>{device.name}</span>
          </strong>
        </Swap>
        <Swap id={detail} {...gives}>
          <small>
            <span>{detail}</span>
          </small>
        </Swap>
      </div>
      <Icon name="forward" />
      <div className="turn">
        <Slider label={t("sound.level", { name: device.name })} level={device.volume} onTurn={turn} />
        <Swap id={String(off)} {...gives} className="value">
          <span>{off ? <span>{t("sound.off")}</span> : <Volume level={device.volume} isByHand={isByHand} />}</span>
        </Swap>
      </div>
    </div>
  );
}

/** `App Volume Row` in Figma. */
function AppRow({ app, turning, onOpen }: { app: App; turning: boolean; onOpen: () => void }) {
  const [turn, isByHand] = useHand((volume) => act({ do: "turn-app", app: app.id, volume }));
  return (
    <li className="app" data-off={app.muted || undefined} data-key={app.id}>
      <button type="button" className="name" onClick={onOpen}>
        <span className="tile">
          <Icon name={ICON_OF_APP[app.sort]} />
        </span>
        <strong>{app.name}</strong>
      </button>
      <Slider label={t("sound.level", { name: app.name })} level={app.volume} turning={turning} onTurn={turn} />
      <Volume level={app.volume} turning={turning} isByHand={isByHand} />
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
  const news = newsOf(sound) ?? (heardOf(sound) ? "playing" : "nothing");
  const isQuiet = useQuiet();
  const turning = useTurning(sound.lowered);
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>("apps", { small: "1", glide: SOUND.rows, isQuiet });
  return (
    <>
      <header>
        <Swap id={news} place={0} timing={WORDS} step={WORDS.step} isQuiet={isQuiet} className="news">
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
              <span className="sign">
                <Icon name="microphone-off" />
              </span>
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
