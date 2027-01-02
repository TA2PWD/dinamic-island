import { t, useLanguage } from "../../i18n/index.ts";
import { hasSsh, iconOf, listed, systemOf, type Device } from "../../tailscale/state.ts";
import { useTailscale } from "../../tailscale/store.ts";
import { seenText } from "../../tailscale/text.ts";
import { Icon } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { RowList } from "../../ui/RowList.tsx";
import { CopyButton, Head, SshButton } from "./parts.tsx";

function metaOf(device: Device): string {
  if (!device.online) return seenText(device);
  return t(device.way === "relay" ? "tailscale.state.relay" : "tailscale.state.online");
}

interface Props {
  typed: string;
  onType: (typed: string) => void;
  onDetails: (id: string) => void;
  onUser: (id: string) => void;
  onBack: () => void;
}

/** Every device of the tailnet, with a field to search them. */
export function AllDevices({ typed, onType, onDetails, onUser, onBack }: Props) {
  useLanguage();
  const { devices } = useTailscale();
  const found = listed(devices, typed);
  return (
    <>
      <Head title={t("tailscale.all.title")} detail={t("tailscale.all.count", { count: devices.length, online: devices.filter(({ online }) => online).length })} onBack={onBack}>
        <label className="search">
          <Icon name="search" />
          <input autoFocus value={typed} placeholder={t("tailscale.all.search")} aria-label={t("tailscale.all.search")} spellCheck={false} onChange={({ target }) => onType(target.value)} />
        </label>
      </Head>
      {found.length ? (
        <RowList name={typed}>
          {found.map((device) => (
            <ListRow
              key={device.id}
              id={device.id}
              icon={iconOf(device)}
              tone={device.online ? "success" : "neutral"}
              title={device.name}
              pinned={device.pinned}
              detail={[systemOf(device), device.owner, device.ip].filter(Boolean).join(", ")}
              onClick={() => onDetails(device.id)}
            >
              <span className="meta">{metaOf(device)}</span>
              <span className="actions">
                <CopyButton text={device.ip} />
                {hasSsh(device) && <SshButton device={device} onUser={() => onUser(device.id)} />}
              </span>
            </ListRow>
          ))}
        </RowList>
      ) : (
        <small className="under">{t("tailscale.all.none")}</small>
      )}
    </>
  );
}
