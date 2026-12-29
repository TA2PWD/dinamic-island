import { t, useLanguage } from "../../i18n/index.ts";
import type { Choices } from "../../sound/state.ts";
import { act, useSound } from "../../sound/store.ts";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Top } from "./Top.tsx";

const CHOICES = ["lower", "quietSpeaker", "warn", "silent"] as const satisfies (keyof Choices)[];

/** What the island does by itself. */
export function SoundSettings({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { choices } = useSound();
  return (
    <>
      <Top title={t("sound.settings.title")} onBack={onBack} />
      <div className="settings">
        {CHOICES.map((name) => (
          <SwitchRow key={name} label={t(`sound.settings.${name}`)} on={choices[name]} onChange={(on) => act({ do: "choose", choices: { ...choices, [name]: on } })} />
        ))}
      </div>
    </>
  );
}
