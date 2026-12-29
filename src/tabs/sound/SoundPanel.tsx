import { useEffect, useState, type ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { currentOf } from "../../sound/state.ts";
import { act, useSound } from "../../sound/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { AppDetail } from "./AppDetail.tsx";
import { Devices } from "./Devices.tsx";
import { General } from "./General.tsx";
import { MicTest } from "./MicTest.tsx";
import { Missing } from "./Missing.tsx";
import { SoundSettings } from "./SoundSettings.tsx";

/** What lies over the first screen. */
type Over = { is: "outputs" | "inputs" | "test" | "settings" } | { is: "app"; app: string };

export function SoundPanel() {
  useLanguage();
  const sound = useSound();
  const [over, setOver] = useState<Over | null>(null);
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

  let [id, place]: [string, number] = ["general", 0];
  let screen: ReactNode;
  if (over && (over.is !== "app" || app)) [id, place] = [over.is, over.is === "test" ? 2 : 1];
  if (over?.is === "settings") screen = <SoundSettings onBack={back} />;
  else if (over?.is === "test") screen = <MicTest onBack={() => setOver({ is: "inputs" })} />;
  else if (over?.is === "outputs" || over?.is === "inputs") screen = <Devices input={over.is === "inputs"} onTry={() => setOver({ is: "test" })} onBack={back} />;
  else if (app) screen = <AppDetail app={app} onBack={back} />;
  else if (!currentOf(sound, false))
    screen = (
      <Missing icon="speaker" title={t("sound.missing.title")} detail={t("sound.missing.detail")}>
        <Button primary icon="open" onClick={() => act({ do: "open-sound" })}>
          {t("sound.missing.open")}
        </Button>
      </Missing>
    );
  else screen = <General onDevices={(input) => setOver({ is: input ? "inputs" : "outputs" })} onApp={(app) => setOver({ is: "app", app })} onSettings={() => setOver({ is: "settings" })} />;

  return (
    <Swap id={id} place={place} className="sound-tab">
      <div className="sounds">{screen}</div>
    </Swap>
  );
}
