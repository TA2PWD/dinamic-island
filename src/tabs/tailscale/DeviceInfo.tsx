import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { daysUntil, endsSoon, hasSsh, systemOf, type Device } from "../../tailscale/state.ts";
import { act, tryTo, useTailscale } from "../../tailscale/store.ts";
import { dateText, seenText, stateText } from "../../tailscale/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { CopyButton, Fact, Head, SshButton } from "./parts.tsx";

interface Props {
  device: Device;
  onUser: () => void;
  onKey: () => void;
  onBack: () => void;
}

/** All that is known of one device. */
export function DeviceInfo({ device, onUser, onKey, onBack }: Props) {
  useLanguage();
  const { hour12 } = useSettings();
  const { own, tailnet } = useTailscale();
  const isOwn = device.id === own?.id;
  const ssh = !isOwn && hasSsh(device);
  const noKey = device.tagged ? "tailscale.facts.noKeyTagged" : "tailscale.facts.noKey";
  return (
    <>
      <Head title={device.name} detail={t("tailscale.device.of", { name: tailnet })} onBack={onBack}>
        {!isOwn && (
          <IconButton icon="pin" label={t(device.pinned ? "tailscale.unpin" : "tailscale.pin")} aria-pressed={device.pinned} onClick={() => act({ do: "pin", device: device.id, on: !device.pinned })} />
        )}
        <CopyButton text={device.ip} />
        {ssh && <SshButton device={device} onUser={onUser} />}
      </Head>
      <div className="halves">
        <dl className="card facts">
          <Fact name={t("tailscale.facts.state")} tone={device.online ? "success" : undefined}>
            {stateText(device, isOwn)}
          </Fact>
          <Fact name={t("tailscale.facts.ip")}>{device.ip}</Fact>
          <Fact name={t("tailscale.facts.address")}>{device.address || t("tailscale.facts.noAddress")}</Fact>
          <Fact name={t("tailscale.facts.system")}>{systemOf(device)}</Fact>
          <Fact name={t("tailscale.facts.owner")}>{device.owner}</Fact>
        </dl>
        <div className="card side">
          {ssh ? (
            <button type="button" className="ssh-user" data-tone="info" data-asks-text onClick={onUser}>
              <Icon name="terminal" />
              {device.user === null ? t("tailscale.device.noUser") : t("tailscale.device.user", { user: device.user })}
            </button>
          ) : (
            <p className="ssh-user">
              <Icon name="terminal" />
              {t(isOwn ? "tailscale.state.self" : "tailscale.device.noSsh")}
            </p>
          )}
          <dl>
            <Fact name={t("tailscale.facts.key")}>{device.expires === null ? t(noKey) : dateText(device.expires, hour12)}</Fact>
            <Fact name={t("tailscale.facts.seen")}>{seenText(device)}</Fact>
          </dl>
          {!isOwn && (
            <Button icon="relay" disabled={!device.online || device.pinging} onClick={() => act({ do: "ping", device: device.id })}>
              {t(device.pinging ? "tailscale.state.measuring" : "tailscale.device.ping")}
            </Button>
          )}
          {isOwn && endsSoon(device, Date.now()) && (
            <Button icon="key" onClick={onKey}>
              {t("tailscale.key.button")}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/** Asked for before the first connection to a device. */
export function SshUser({ device, onBack }: { device: Device; onBack: () => void }) {
  useLanguage();
  const [user, setUser] = useState(device.user ?? "");
  const [wrong, setWrong] = useState(false);
  const connect = async () => {
    if (await tryTo({ do: "ssh", device: device.id, user: user.trim() })) onBack();
    else setWrong(true);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void connect();
      }}
    >
      <Head title={device.name} detail={t("tailscale.ssh")} onBack={onBack}>
        <Button primary type="submit" icon="terminal" disabled={!user.trim()}>
          {t("tailscale.user.button")}
        </Button>
      </Head>
      <label className="card field">
        <strong>{t("tailscale.user.name")}</strong>
        <input autoFocus value={user} spellCheck={false} autoComplete="off" onChange={({ target }) => (setUser(target.value), setWrong(false))} />
        <code>{t("tailscale.user.command", { user: user.trim() || "…", host: device.host })}</code>
      </label>
      <small className="under" data-tone={wrong ? "error" : undefined} role="status">
        {t(wrong ? "tailscale.user.wrong" : "tailscale.user.note")}
      </small>
    </form>
  );
}

/** The key of this computer ends soon. */
export function KeyEnds({ own, expires, onBack }: { own: Device; expires: number; onBack: () => void }) {
  useLanguage();
  const { hour12 } = useSettings();
  const days = daysUntil(expires, Date.now());
  return (
    <>
      <Head title={t("tailscale.key.title")} detail={own.name} onBack={onBack}>
        <Button primary icon="key" onClick={() => act({ do: "sign-in-again" })}>
          {t("tailscale.key.button")}
        </Button>
      </Head>
      <div className="card key">
        <strong>{days ? t("tailscale.key.ends", { count: days }) : t("tailscale.key.today")}</strong>
        <small>{t("tailscale.key.detail")}</small>
        <dl>
          <Fact name={t("tailscale.key.end")}>{dateText(expires, hour12)}</Fact>
        </dl>
        <small>{t("tailscale.key.note")}</small>
      </div>
    </>
  );
}
