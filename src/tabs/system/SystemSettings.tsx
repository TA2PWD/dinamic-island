import { t, useLanguage } from "../../i18n/index.ts";
import type { Choices } from "../../system/state.ts";
import { act, useSystem } from "../../system/store.ts";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Back } from "./Back.tsx";

const CHOICES = ["memory", "disk", "hung", "inNotch"] as const satisfies (keyof Choices)[];

/** What the island tells of, and what stands in the notch. */
export function SystemSettings({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { choices } = useSystem();
  return (
    <>
      <Back title={t("system.settings.title")} onBack={onBack} />
      <div className="settings">
        {CHOICES.map((name) => (
          <SwitchRow key={name} label={t(`system.settings.${name}`)} on={choices[name]} onChange={(on) => act({ do: "choose", choices: { ...choices, [name]: on } })} />
        ))}
      </div>
    </>
  );
}
