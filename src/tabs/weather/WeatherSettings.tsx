import { t, useLanguage } from "../../i18n/index.ts";
import { SwitchRow } from "../../ui/Switch.tsx";
import type { Choices } from "../../weather/state.ts";
import { act, useWeather } from "../../weather/store.ts";
import { ScreenHead } from "./parts.tsx";

const SWITCHES = ["tellRain", "tellWindAndFrost", "inNotch", "fahrenheit"] as const satisfies (keyof Choices)[];

export function WeatherSettings({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { choices } = useWeather();
  return (
    <>
      <ScreenHead title={t("weather.settings")} onBack={onBack}>
        <span>{t("weather.source")}</span>
      </ScreenHead>
      {SWITCHES.map((name) => (
        <SwitchRow
          key={name}
          label={t(`weather.${name}`)}
          on={choices[name]}
          onChange={(on) => act({ do: "choose", choices: { ...choices, [name]: on } })}
        />
      ))}
    </>
  );
}
