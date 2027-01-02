import { useRef } from "react";
import { TAILSCALE } from "../../assets/theme/island.ts";
import { sizeText } from "../../clipboard/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { shortName } from "../../shelf/state.ts";
import { iconOf, receivers, type Device, type Outbox } from "../../tailscale/state.ts";
import { act, useTailscale } from "../../tailscale/store.ts";
import { sendText } from "../../tailscale/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { RowList } from "../../ui/RowList.tsx";
import { useComes } from "../../ui/useComes.ts";
import { Words } from "../../ui/Words.tsx";
import { useSendEnds } from "./moves.ts";
import { Head } from "./parts.tsx";

function SendRow({ device, outbox }: { device: Device; outbox: Outbox }) {
  useLanguage();
  const sending = outbox.sends[device.id];
  const is = sending?.is ?? (device.online ? "ready" : "offline");
  const going = sending?.is === "going" ? sending : null;
  const [isSent, hasFailed, isReady] = [is === "sent", is === "failed", is === "ready"];
  const end = useRef<HTMLSpanElement>(null);
  const button = useComes<HTMLButtonElement>(TAILSCALE.there, useQuiet());
  useSendEnds(end, is);
  const send = () => act({ do: "send", device: device.id });
  return (
    <ListRow id={device.id} icon={iconOf(device)} tone="neutral" title={device.name} detail={<Words kind={is}>{sendText(device, sending, outbox)}</Words>} state={is}>
      <span className="end" ref={end}>
        {going && (
          <>
            <progress value={going.sent} max={outbox.bytes || 1} aria-label={device.name} />
            <Button key="stop" ref={button} icon="close" onClick={() => act({ do: "stop-sending", device: device.id })}>
              {t("tailscale.send.cancel")}
            </Button>
          </>
        )}
        {isSent && (
          <span className="done">
            <Icon name="check" />
          </span>
        )}
        {hasFailed && (
          <Button key="again" ref={button} icon="refresh" disabled={!device.online} onClick={send}>
            {t("tailscale.send.again")}
          </Button>
        )}
        {isReady && (
          <span className="actions">
            <Button primary icon="send" disabled={!outbox.ready} onClick={send}>
              {t("tailscale.send.button")}
            </Button>
          </span>
        )}
      </span>
    </ListRow>
  );
}

/** To which device the files go that were let go over the island, or are on the shelf. What is on its way goes on after this is closed. */
export function Send({ outbox }: { outbox: Outbox }) {
  const language = useLanguage();
  const { devices } = useTailscale();
  const { names, bytes, ready, broken } = outbox;
  const detail = broken ? t("tailscale.send.broken") : ready ? sizeText(bytes, language) : t("tailscale.send.packing");
  const title = names.length === 1 ? t("tailscale.send.title", { name: shortName(names[0]) }) : t("tailscale.send.many", { count: names.length });
  return (
    <>
      <Head title={title} detail={detail} onBack={() => act({ do: "close-outbox" })} />
      <div className="sends">
        <RowList name="send">
          {receivers(devices).map((device) => (
            <SendRow key={device.id} device={device} outbox={outbox} />
          ))}
        </RowList>
        <small className="under">{t("tailscale.send.note")}</small>
      </div>
    </>
  );
}
