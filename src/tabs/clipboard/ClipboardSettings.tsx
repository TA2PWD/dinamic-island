import { useRef, type ReactNode } from "react";
import { CLIPBOARD } from "../../assets/theme/island.ts";
import { appsToSkip, type App } from "../../clipboard/state.ts";
import { act, useClipboard } from "../../clipboard/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { spaced } from "../../shortcuts/keys.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { isStill } from "../../ui/motion.ts";
import { SwitchRow } from "../../ui/Switch.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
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

/** How long copies are kept, in hours. */
const TIMES = [3, 6, 12, 24, 72] as const;

interface Props {
  onBack: () => void;
  onClear: () => void;
  onApps: () => void;
  onShortcut: () => void;
}

export function ClipboardSettings({ onBack, onClear, onApps, onShortcut }: Props) {
  useLanguage();
  const { copies, choices } = useClipboard();
  const { shortcuts } = useSettings();
  // One that could be chosen before stays there until another is chosen.
  const times: (number | null)[] = TIMES.some((hours) => hours === choices.hours) ? [...TIMES] : [...TIMES, choices.hours];
  const timeText = (hours: number | null) => {
    if (hours === null) return t("clipboard.settings.always");
    return hours % 24 ? t("clipboard.settings.hours", { count: hours }) : t("age.days", { count: hours / 24 });
  };
  const [chips, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>("skipped", CLIPBOARD.chip);
  return (
    <>
      <ScreenHead title={t("clipboard.settings.title")} onBack={onBack}>
        <Button icon="bin" data-tone="error" disabled={copies.every(({ pinned }) => pinned)} onClick={onClear}>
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
        <Row title={t("clipboard.settings.time")} detail={t("clipboard.settings.timeDetail")}>
          <Ground timing={CLIPBOARD.ground} />
          {times.map((hours) => (
            <Button key={hours} aria-pressed={hours === choices.hours} onClick={() => act({ do: "choose", choices: { ...choices, hours } })}>
              {timeText(hours)}
            </Button>
          ))}
        </Row>
        <Row title={t("clipboard.settings.skipped")} detail={t("clipboard.settings.skippedDetail")}>
          <div ref={chips}>
            {choices.skipped.map(({ exe, name }) => (
              <Button
                key={exe}
                data-key={exe}
                icon="close"
                title={t("clipboard.settings.unskip", { app: name })}
                onClick={() => act({ do: "choose", choices: { ...choices, skipped: choices.skipped.filter((app) => app.exe !== exe) } })}
              >
                {name}
              </Button>
            ))}
            <IconButton icon="plus" label={t("clipboard.settings.skip")} data-key="+" onClick={onApps} />
          </div>
          <div className="gone" ref={gone} inert aria-hidden />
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
  const pressed = useRef(false);
  const skip = (app: App, button: HTMLElement) => {
    if (pressed.current) return;
    pressed.current = true;
    const choose = () => act({ do: "choose", choices: { ...choices, skipped: [...choices.skipped, app] } });
    if (isStill()) return void (choose(), onBack());
    const { flashMs, backMs, comeMs } = CLIPBOARD.skip;
    const light = "var(--color-state-pressed)";
    button.animate({ boxShadow: [`inset 0 0 0 99px ${light}`, "inset 0 0 0 99px transparent"] }, { duration: flashMs, easing: "ease-out" });
    // It joins the others once they are seen.
    setTimeout(onBack, backMs);
    setTimeout(choose, backMs + comeMs);
  };
  return (
    <>
      <ScreenHead title={t("clipboard.settings.skip")} onBack={onBack} />
      <p className="note">{t(apps.length ? "clipboard.settings.skipDetail" : "clipboard.settings.noApps")}</p>
      <div className="apps">
        {apps.map((app) => (
          <Button key={app.exe} onClick={({ currentTarget }) => skip(app, currentTarget)}>
            {app.name}
          </Button>
        ))}
      </div>
    </>
  );
}
