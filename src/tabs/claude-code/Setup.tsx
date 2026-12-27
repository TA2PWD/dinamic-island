import { act, useClaude } from "../../claude/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Empty } from "./Empty.tsx";

/** The same as `EVENTS` in src-tauri/src/claude_setup.rs, as they are drawn. */
const HOOKS = ["SessionStart, SessionEnd, UserPromptSubmit", "Notification, PermissionRequest, Stop", "SubagentStart, SubagentStop", "PreToolUse, PostToolUse"];

/** Before the island is in the settings of Claude Code: what it adds there, and Add. */
export function Setup() {
  useLanguage();
  const { setup, failed } = useClaude();
  if (setup === "absent" || setup === "unreadable")
    return (
      <Empty
        icon={setup === "absent" ? "session" : "permission"}
        tone={setup === "absent" ? "neutral" : "warning"}
        title={t(`claude.setup.${setup}`)}
        detail={t(`claude.setup.${setup}Detail`)}
      />
    );
  return (
    <>
      <header>
        <h2>{t("claude.setup.title")}</h2>
        <Button primary icon="check" onClick={() => act({ do: "set-up" })}>
          {t(setup === "old" ? "claude.setup.renew" : "claude.setup.add")}
        </Button>
      </header>
      <div className="card">
        <strong>{t(setup === "old" ? "claude.setup.old" : "claude.setup.adds")}</strong>
        <div>
          {HOOKS.map((line) => (
            <div key={line}>
              <code>{line}</code>
            </div>
          ))}
          <code>{t("claude.setup.status")}</code>
        </div>
        <small className={failed ? "notice" : undefined}>{t(failed ? "claude.setup.failed" : "claude.setup.backup")}</small>
      </div>
    </>
  );
}
