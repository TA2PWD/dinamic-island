import { t, useLanguage } from "../../i18n/index.ts";
import { quietWhileFocusing, useSettings } from "../../settings.ts";
import type { Choices } from "../../timers/state.ts";
import { act, useTimers } from "../../timers/store.ts";
import { IconButton } from "../../ui/Button.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";

/** What happens by itself, in a focus round and with every timer. */
export function TimerSettings({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { choices, canHush } = useTimers();
  const { quiet } = useSettings();
  const row = (name: keyof Choices, note?: string) => (
    <SwitchRow label={t(`timer.settings.${name}`)} note={note} on={choices[name]} onChange={(on) => act({ do: "choose", choices: { ...choices, [name]: on } })} />
  );
  return (
    <div className="timer-settings">
      <header>
        <IconButton icon="back" label={t("timer.settings.back")} onClick={onBack} />
        <h2>{t("timer.settings.title")}</h2>
      </header>
      <div className="settings">
        <h3>{t("timer.settings.focusing")}</h3>
        {canHush ? (
          row("hushWindows", t("timer.settings.hushWindowsNote"))
        ) : (
          <SwitchRow label={t("timer.settings.hushWindows")} note={t("timer.settings.cannotHush")} on={false} disabled onChange={() => {}} />
        )}
        <SwitchRow label={t("timer.settings.whileFocusing")} note={t("timer.settings.whileFocusingNote")} on={quiet.whileFocusing} onChange={quietWhileFocusing} />
        {row("pauseMusic", t("timer.settings.pauseMusicNote"))}
        {row("autoBreak")}
        {row("autoRound")}
        <h3>{t("timer.settings.every")}</h3>
        {row("lastMinute", t("timer.settings.lastMinuteNote"))}
      </div>
    </div>
  );
}
