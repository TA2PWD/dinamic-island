import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { copyMade } from "../../tools/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { Words } from "../../ui/Words.tsx";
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

interface HeadProps {
  title: string;
  note?: string;
  error?: boolean;
  /** Of a title with a number in it only the digits that change roll. Another `form` is written with other words, and fades. */
  rolls?: { form?: string };
  children?: ReactNode;
}

/** The top of a tool's card: what came out, a remark, and what can be done with it. */
export function Head({ title, note, error, rolls, children }: HeadProps) {
  const isQuiet = useQuiet();
  return (
    <div className="head">
      <strong title={title}>
        <Words kind={rolls ? "rolls" : title}>
          <span data-tone={error ? "error" : undefined}>{rolls ? <Digits text={title} long={rolls.form} timing={TOOLS.digits} fromEnd isQuiet={isQuiet} /> : title}</span>
        </Words>
      </strong>
      {note && (
        <small>
          <Words kind={note}>{note}</Words>
        </small>
      )}
      {children}
    </div>
  );
}

/** The light button that copies. */
export function CopyButton({ text, label, copied, copy, ...props }: Copying & Pick<ComponentProps<"button">, "disabled" | "ref"> & { text: () => string; label?: string }) {
  useLanguage();
  const done = copied.what === "all";
  return (
    <Button primary data-copied={done && !copied.failed ? "" : undefined} icon={done && !copied.failed ? "check" : "copy"} {...props} onClick={() => copy("all", copyMade(text()))}>
      <Roll>{done ? said(copied) : (label ?? t("tools.copy"))}</Roll>
    </Button>
  );
}

/** `Result Row` in Figma: a name and a value, which is copied by a press. `made`: another value runs before it settles. `rolls`: only its digits that change roll. */
export function ResultRow({ name, value, note, secret, made, rolls, copied, copy }: Copying & { name: string; value: string; note?: string; secret?: boolean; made?: boolean; rolls?: boolean }) {
  useLanguage();
  const isQuiet = useQuiet();
  const done = copied.what === name;
  return (
    <button type="button" className="result" data-copied={done ? (copied.failed ? "failed" : "") : undefined} onClick={() => copy(name, copyMade(value, secret))}>
      <span>{name}</span>
      {/* A row shows no more than its beginning. */}
      {made ? <Scramble>{value}</Scramble> : <code>{rolls ? <Digits text={value} timing={TOOLS.digits} isQuiet={isQuiet} /> : value.slice(0, 200)}</code>}
      <small>
        <Roll>{done ? said(copied) : (note ?? "")}</Roll>
      </small>
      <Icon name={done && !copied.failed ? "check" : "copy"} />
    </button>
  );
}
