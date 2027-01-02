import { useEffect, useRef, useState, type ReactNode } from "react";
import { SWAP, WORDS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { currentOf } from "../../sound/state.ts";
import { act, useSound } from "../../sound/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Quiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useJustShown } from "../../ui/useJustShown.ts";
import { AppDetail } from "./AppDetail.tsx";
import { Devices } from "./Devices.tsx";
import { General } from "./General.tsx";
import { MicTest } from "./MicTest.tsx";
import { Missing } from "./Missing.tsx";
import { AT_ONCE, useSoundMoves, type Look, type Way } from "./moves.ts";
import { SoundSettings } from "./SoundSettings.tsx";

/** Where each stands beside the others. */
const PLACE: Record<Look, number> = { general: 0, missing: 0, outputs: 1, inputs: 1, settings: 1, app: 1, test: 2 };

/** What the tab shows, with the app it is about. */
interface Shown {
  look: Look;
  app?: string;
}

/** What lies over the first screen. */
type Over = { is: "outputs" | "inputs" | "test" | "settings" } | { is: "app"; app: string };

export function SoundPanel() {
  useLanguage();
  const sound = useSound();
  const [over, setOver] = useState<Over | null>(null);
  const isQuiet = useJustShown();
  // The volumes are read every second only while someone looks. It opens on its first screen again: a microphone is not
  // listened to because the tab was left at its test.
  useEffect(() => {
    act({ do: "watch", on: true });
    return () => {
      act({ do: "watch", on: false });
      setOver(null);
    };
  }, []);

  const back = () => setOver(null);
  // It may have fallen silent and left the list meanwhile.
  const app = over?.is === "app" ? sound.apps.find(({ id }) => id === over.app) : undefined;

  const look: Look = over && (over.is !== "app" || app) ? over.is : currentOf(sound, false) ? "general" : "missing";
  const screens: Record<Look, () => ReactNode> = {
    settings: () => <SoundSettings onBack={back} />,
    test: () => <MicTest onBack={() => setOver({ is: "inputs" })} />,
    outputs: () => <Devices input={false} onTry={() => setOver({ is: "test" })} onBack={back} />,
    inputs: () => <Devices input onTry={() => setOver({ is: "test" })} onBack={back} />,
    app: () => app && <AppDetail app={app} onBack={back} />,
    missing: () => (
      <Missing icon="speaker" title={t("sound.missing.title")} detail={t("sound.missing.detail")}>
        <Button primary icon="open" onClick={() => act({ do: "open-sound" })}>
          {t("sound.missing.open")}
        </Button>
      </Missing>
    ),
    general: () => <General onDevices={(input) => setOver({ is: input ? "inputs" : "outputs" })} onApp={(app) => setOver({ is: "app", app })} onSettings={() => setOver({ is: "settings" })} />,
  };

  const [shown, setShown] = useState<{ now: Shown; before: Shown | null }>({ now: { look }, before: null });
  if (shown.now.look !== look || shown.now.app !== app?.id) setShown({ now: { look, app: app?.id }, before: shown.now.look === look ? shown.before : shown.now });
  const { before } = shown;
  const isList = (of: Look | undefined) => of === "outputs" || of === "inputs";

  let way: Way | null = null;
  if (look === "app" && before?.look === "general" && app) way = { is: "open", app: app.id };
  // Its row may no longer be there.
  else if (look === "general" && before?.look === "app" && sound.apps.some(({ id }) => id === before.app)) way = { is: "close", app: before.app! };
  else if (isList(look) && before?.look === "general") way = { is: "list", input: look === "inputs" };
  // The microphone may be gone, and its card with it.
  else if (look === "general" && isList(before?.look) && currentOf(sound, before!.look === "inputs")) way = { is: "card", input: before!.look === "inputs" };
  const stage = useRef<HTMLDivElement>(null);
  useSoundMoves(stage, look, way, isQuiet);

  // Nobody asked for a device that is gone: the screens give way in their place.
  const fades = look === "missing" || before?.look === "missing";
  const slides = way ? { step: 0, timing: AT_ONCE } : fades ? { step: WORDS.step, timing: WORDS } : { step: SWAP.step, timing: SWAP };
  return (
    <Quiet value={isQuiet}>
      <div className="sound-stage" ref={stage}>
        <Swap id={look} place={PLACE[look]} {...slides} isQuiet={isQuiet} className="sound-tab">
          <div className="sounds">{screens[look]()}</div>
        </Swap>
      </div>
    </Quiet>
  );
}
