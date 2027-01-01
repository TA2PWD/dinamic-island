import { useRef, type CSSProperties } from "react";
import { CLAUDE } from "../../assets/theme/island.ts";
import { act, useClaude } from "../../claude/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { useMarkGrows } from "../../ui/Mark.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { useWidth } from "../../ui/useWidth.ts";
import { Words } from "../../ui/Words.tsx";
import { Empty } from "./Empty.tsx";

/** The same as `EVENTS` in src-tauri/src/claude_setup.rs, as they are drawn. */
const HOOKS = ["SessionStart, SessionEnd, UserPromptSubmit", "Notification, PermissionRequest, Stop", "SubagentStart, SubagentStop", "PreToolUse, PostToolUse"];

interface Props {
  /** The lines were just added, or renewed if they were `old`: the button says so. */
  added: "none" | "old" | null;
  /** Add was pressed while the settings were so. */
  onAdd: (was: "none" | "old") => void;
}

/** Before the island is in the settings of Claude Code: what it adds there, and Add. */
export function Setup({ added, onAdd }: Props) {
  useLanguage();
  const { setup, failed } = useClaude();
  const button = useWidth<HTMLButtonElement>(CLAUDE.width, useQuiet());
  const place = useRef<HTMLElement>(null);
  useMarkGrows(place, added !== null);
  if (setup === "absent" || setup === "unreadable")
    return (
      <Empty
        icon={setup === "absent" ? "session" : "permission"}
        tone={setup === "absent" ? "neutral" : "warning"}
        title={t(`claude.setup.${setup}`)}
        detail={t(`claude.setup.${setup}Detail`)}
      />
    );
  const was = added ?? (setup === "old" ? "old" : "none");
  const label = added ? (was === "old" ? "renewed" : "added") : was === "old" ? "renew" : "add";
  return (
    <>
      <header ref={place}>
        <h2>{t("claude.setup.title")}</h2>
        <Button
          primary
          className="button add"
          ref={button}
          icon="check"
          onClick={() => {
            if (added) return;
            onAdd(was);
            act({ do: "set-up" });
          }}
        >
          <Words kind={label}>{t(`claude.setup.${label}`)}</Words>
        </Button>
      </header>
      <div className="card" data-added={added ? "" : undefined}>
        <strong>{t(was === "old" ? "claude.setup.old" : "claude.setup.adds")}</strong>
        <div>
          {HOOKS.map((line, at) => (
            <div key={line}>
              <code style={{ "--at": at } as CSSProperties}>{line}</code>
            </div>
          ))}
          <code style={{ "--at": HOOKS.length } as CSSProperties}>{t("claude.setup.status")}</code>
        </div>
        <small className={failed ? "note notice" : "note"}>
          <Words kind={String(failed)}>{t(failed ? "claude.setup.failed" : "claude.setup.backup")}</Words>
        </small>
      </div>
    </>
  );
}
