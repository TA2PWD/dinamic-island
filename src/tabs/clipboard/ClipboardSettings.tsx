import type { ReactNode } from "react";
import { appsToSkip, type App } from "../../clipboard/state.ts";
import { act, useClipboard } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { spaced } from "../../shortcuts/keys.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { ScreenHead } from "./parts.tsx";

function Row({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <div className="setting">
      <span>{title}</span>
      <small>{detail}</small>
      <div>{children}</div>
    </div>
  );
}

const DAYS = [1, 7, 30, null];

interface Props {
  onBack: () => void;
  onApps: () => void;
  onShortcut: () => void;
}

export function ClipboardSettings({ onBack, onApps, onShortcut }: Props) {
  useLanguage();
  const { copies, choices } = useClipboard();
  const { shortcuts } = useSettings();
  const clear = () => {
    act({ do: "clear" });
    // The list has the way back.
    onBack();
  };
  return (
    <>
      <ScreenHead title={t("clipboard.settings.title")} onBack={onBack}>
        <Button icon="bin" data-tone="error" disabled={copies.every(({ pinned }) => pinned)} onClick={clear}>
          {t("clipboard.settings.clear")}
        </Button>
      </ScreenHead>
      <div className="settings">
        <SwitchRow
          label={t("clipboard.settings.keep")}
          note={t("clipboard.settings.keepDetail")}
          on={choices.keep}
          onChange={(keep) => act({ do: "choose", choices: { ...choices, keep } })}
        />
        <Row title={t("clipboard.settings.days")} detail={t("clipboard.settings.daysDetail")}>
          {DAYS.map((days) => (
            <Button key={days} aria-pressed={days === choices.days} onClick={() => act({ do: "choose", choices: { ...choices, days } })}>
              {days === null ? t("clipboard.settings.always") : t("age.days", { count: days })}
            </Button>
          ))}
        </Row>
        <Row title={t("clipboard.settings.skipped")} detail={t("clipboard.settings.skippedDetail")}>
          {choices.skipped.map(({ exe, name }) => (
            <Button
              key={exe}
              icon="close"
              title={t("clipboard.settings.unskip", { app: name })}
              onClick={() => act({ do: "choose", choices: { ...choices, skipped: choices.skipped.filter((app) => app.exe !== exe) } })}
            >
              {name}
            </Button>
          ))}
          <IconButton icon="plus" label={t("clipboard.settings.skip")} onClick={onApps} />
        </Row>
        <Row title={t("clipboard.settings.shortcut")} detail={t("clipboard.settings.shortcutDetail")}>
          <Button data-asks-text onClick={onShortcut}>
            {shortcuts.clipboard ? spaced(shortcuts.clipboard) : t("shortcuts.none")}
          </Button>
        </Row>
      </div>
    </>
  );
}

/** The apps the kept copies came from, to pick those whose copies are not kept from now on. */
export function SkipApps({ onBack }: { onBack: () => void }) {
  useLanguage();
  const clipboard = useClipboard();
  const { choices } = clipboard;
  const apps = appsToSkip(clipboard);
  const skip = (app: App) => {
    act({ do: "choose", choices: { ...choices, skipped: [...choices.skipped, app] } });
    onBack();
  };
  return (
    <>
      <ScreenHead title={t("clipboard.settings.skip")} onBack={onBack} />
      <p className="note">{t(apps.length ? "clipboard.settings.skipDetail" : "clipboard.settings.noApps")}</p>
      <div className="apps">
        {apps.map((app) => (
          <Button key={app.exe} onClick={() => skip(app)}>
            {app.name}
          </Button>
        ))}
      </div>
    </>
  );
}
