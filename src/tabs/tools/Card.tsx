import { useEffect, useRef, useState, type ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { copyMade } from "../../tools/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Roll } from "./Roll.tsx";
import { Scramble } from "./Scramble.tsx";

/** How long "Copied" is shown. */
const SAID_MS = 1500;

export interface Copied {
  /** What was copied last, for a moment. */
  what: string | null;
  failed: boolean;
}

/** Copies, and says for a moment that it did. `what` names the row or the button. */
export function useCopied() {
  const [copied, setCopied] = useState<Copied>({ what: null, failed: false });
  const timer = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      setCopied({ what: null, failed: false });
    },
    [],
  );

  async function copy(what: string, does: Promise<boolean>) {
    const failed = !(await does);
    clearTimeout(timer.current);
    setCopied({ what, failed });
    timer.current = setTimeout(() => setCopied({ what: null, failed: false }), SAID_MS);
  }
  return { copied, copy };
}

type Copying = ReturnType<typeof useCopied>;

const said = ({ failed }: Copied) => t(failed ? "tools.notCopied" : "tools.copied");

/** The top of a tool's card: what came out, a remark, and what can be done with it. */
export function Head({ title, note, error, children }: { title: string; note?: string; error?: boolean; children?: ReactNode }) {
  return (
    <div className="head" data-tone={error ? "error" : undefined}>
      <strong title={title}>{title}</strong>
      {note && <small>{note}</small>}
      {children}
    </div>
  );
}

/** The light button that copies. */
export function CopyButton({ text, label, disabled, copied, copy }: Copying & { text: () => string; label?: string; disabled?: boolean }) {
  useLanguage();
  const done = copied.what === "all";
  return (
    <Button primary data-copied={done && !copied.failed ? "" : undefined} icon={done && !copied.failed ? "check" : "copy"} disabled={disabled} onClick={() => copy("all", copyMade(text()))}>
      <Roll>{done ? said(copied) : (label ?? t("tools.copy"))}</Roll>
    </Button>
  );
}

/** `Result Row` in Figma: a name and a value, which is copied by a press. `made`: another value runs before it settles. */
export function ResultRow({ name, value, note, secret, made, copied, copy }: Copying & { name: string; value: string; note?: string; secret?: boolean; made?: boolean }) {
  useLanguage();
  const done = copied.what === name;
  return (
    <button type="button" className="result" data-copied={done ? (copied.failed ? "failed" : "") : undefined} onClick={() => copy(name, copyMade(value, secret))}>
      <span>{name}</span>
      {/* A row shows no more than its beginning. */}
      {made ? <Scramble>{value}</Scramble> : <code>{value.slice(0, 200)}</code>}
      <small>
        <Roll>{done ? said(copied) : (note ?? "")}</Roll>
      </small>
      <Icon name={done && !copied.failed ? "check" : "copy"} />
    </button>
  );
}
