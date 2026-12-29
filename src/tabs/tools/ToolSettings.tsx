import { t, useLanguage } from "../../i18n/index.ts";
import { act, useChoices, type Choices } from "../../tools/store.ts";
import { IconButton } from "../../ui/Button.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";

const SWITCHES = ["forget", "discreet", "paste", "sort"] as const satisfies (keyof Choices)[];

export function ToolSettings({ onBack }: { onBack: () => void }) {
  useLanguage();
  const choices = useChoices();
  return (
    <>
      <header>
        <IconButton icon="back" label={t("tools.back")} onClick={onBack} />
        <h2>{t("tools.settings.title")}</h2>
      </header>
      <div className="settings">
        {SWITCHES.map((name) => (
          <SwitchRow key={name} label={t(`tools.settings.${name}`)} on={choices[name]} onChange={(on) => act({ do: "choose", choices: { ...choices, [name]: on } })} />
        ))}
      </div>
    </>
  );
}
