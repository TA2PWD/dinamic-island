import { LINE } from "../../assets/theme/island.ts";
import { endingOf, sizeText } from "../../clipboard/state.ts";
import { useOver } from "../../dropped.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { canSend } from "../../tailscale/state.ts";
import { act, sendDropped, useTailscale } from "../../tailscale/store.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { RowList } from "../../ui/RowList.tsx";
import type { Tone } from "../../ui/tone.ts";
import { useComes } from "../../ui/useComes.ts";
import { Message } from "./parts.tsx";

const ARCHIVES = ["7Z", "GZ", "RAR", "TAR", "ZIP"];

/** The colour behind the ending of a file's name. */
function toneOf(ending: string | null): Tone {
  if (ending === "PDF") return "error";
  return ending && ARCHIVES.includes(ending) ? "warning" : "info";
}

/** Where files are let go, and those that came. */
export function Taildrop() {
  const language = useLanguage();
  const tailscale = useTailscale();
  const { arrivals } = tailscale;
  const sends = canSend(tailscale);
  const none = useComes<HTMLElement>(LINE, useQuiet());
  const over = useOver(() => {
    if (sends) void sendDropped().catch(console.error);
  });
  if (!sends && !arrivals.length) return <Message icon="send" title={t("tailscale.taildrop.noDevice")} detail={t("tailscale.taildrop.noDeviceDetail")} />;
  return (
    <div className="taildrop">
      {sends ? (
        <div className="drop" data-over={over !== null || undefined}>
          <Icon name="send" />
          <strong>{t("tailscale.taildrop.drop")}</strong>
          <small>{t("tailscale.taildrop.dropDetail")}</small>
        </div>
      ) : (
        <div className="drop">
          <Icon name="send" />
          <strong>{t("tailscale.taildrop.noDevice")}</strong>
        </div>
      )}
      <div className="arrivals">
        <h3>{t("tailscale.taildrop.arrivals")}</h3>
        {!arrivals.length && <small ref={none}>{t("tailscale.taildrop.none")}</small>}
        <RowList name="arrivals" fromAbove fromNone>
          {arrivals.map(({ id, name, bytes }) => (
            <li key={id} data-key={id}>
              <button type="button" title={t("tailscale.taildrop.open")} onClick={() => act({ do: "open-arrival", id })}>
                <span className="type" data-tone={toneOf(endingOf(name))}>
                  {endingOf(name) ?? <Icon name="file" />}
                </span>
                <strong>{name}</strong>
                <small>{sizeText(bytes, language)}</small>
              </button>
            </li>
          ))}
        </RowList>
      </div>
    </div>
  );
}
