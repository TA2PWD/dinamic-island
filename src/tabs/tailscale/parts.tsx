import { useEffect, useState, type ReactNode } from "react";
import { TAILSCALE } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Device, Trouble } from "../../tailscale/state.ts";
import { act, tryTo } from "../../tailscale/store.ts";
import { troubleText } from "../../tailscale/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import type { Tone } from "../../ui/tone.ts";

/** The top row of a screen that lies over the views. */
export function Head({ title, detail, onBack, children }: { title: string; detail?: string; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("tailscale.back")} onClick={onBack} />
      <h2>{title}</h2>
      {detail && <small>{detail}</small>}
      <span className="right">{children}</span>
    </header>
  );
}

/** One thing to know in the middle of a card: a state of the connection, or a view with nothing in it. */
export function Message({ icon, tone = "neutral", title, detail, trouble, children }: { icon: IconName; tone?: Tone; title: string; detail: string; trouble?: Trouble | null; children?: ReactNode }) {
  useLanguage();
  return (
    <div className="card message" role="status">
      <span className="tile" data-tone={tone} data-icon={icon}>
        <Icon name={icon} />
      </span>
      <strong>{title}</strong>
      {trouble ? <small data-tone="error">{troubleText(trouble)}</small> : <small>{detail}</small>}
      {children}
    </div>
  );
}

/** Copies an address, and says so for a moment. `bare`: without an icon until then. */
export function CopyButton({ text, primary, bare }: { text: string; primary?: boolean; bare?: boolean }) {
  useLanguage();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), TAILSCALE.copiedMs);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Button
      primary={primary}
      icon={copied ? "check" : bare ? undefined : "copy"}
      onClick={() => {
        act({ do: "copy", text });
        setCopied(true);
      }}
    >
      {t("tailscale.copy")}
    </Button>
  );
}

/** Opens a terminal on the device. `onUser`: its user name is not known yet, or does not work. */
export function SshButton({ device, onUser }: { device: Device; onUser: () => void }) {
  useLanguage();
  const connect = async () => {
    if (device.user === null || !(await tryTo({ do: "ssh", device: device.id, user: null }))) onUser();
  };
  return (
    <Button primary icon="terminal" data-asks-text={device.user === null || undefined} onClick={() => void connect()}>
      {t("tailscale.ssh")}
    </Button>
  );
}

/** A name and what it is, one under the other. `id`: what `useCardMoves` knows it by. */
export function Fact({ id, name, tone, children }: { id?: string; name: ReactNode; tone?: Tone; children: ReactNode }) {
  return (
    <div data-key={id}>
      <dt>{name}</dt>
      <dd data-tone={tone}>{children}</dd>
    </div>
  );
}
