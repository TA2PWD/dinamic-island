import { useLayoutEffect } from "react";
import { chooseLanguage, setLanguage } from "./i18n/index.ts";
import { Island } from "./island/Island.tsx";
import type { Status } from "./island/useStatus.ts";
import { SettingsContext, useLiveSettings, type Settings } from "./settings.ts";

interface Props {
  /** As they were at the start; changes come from the Rust side. */
  settings: Settings;
  start: Status;
  windowsLanguage: string;
}

export function App({ settings: first, start, windowsLanguage }: Props) {
  const settings = useLiveSettings(first);

  useLayoutEffect(() => setLanguage(chooseLanguage(settings.language, windowsLanguage)), [settings.language, windowsLanguage]);

  return (
    <SettingsContext value={settings}>
      <Island settings={settings} start={start} />
    </SettingsContext>
  );
}
