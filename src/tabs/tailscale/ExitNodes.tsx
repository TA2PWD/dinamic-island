import { useEffect } from "react";
import { TAILSCALE } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { exitNodes, iconOf, type Device } from "../../tailscale/state.ts";
import { act, useTailscale } from "../../tailscale/store.ts";
import { latencyText, seenText } from "../../tailscale/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { Mark } from "../../ui/Mark.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { RowList } from "../../ui/RowList.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import type { Tone } from "../../ui/tone.ts";
import { Message } from "./parts.tsx";

const toneOf = ({ used, online }: Device): Tone => (used ? "notification" : online ? "success" : "neutral");

/** The devices that the traffic can go out through. */
export function ExitNodes() {
  useLanguage();
  const isQuiet = useQuiet();
  const { devices, exit, lan, doing } = useTailscale();
  const nodes = exitNodes(devices);
  const busy = doing !== null;

  // For their latency; only once for each while it is on show.
  const online = nodes.filter((node) => node.online).map(({ id }) => id).sort().join(" ");
  useEffect(() => {
    for (const device of online.split(" ").filter(Boolean)) act({ do: "ping", device });
  }, [online]);

  const off = (
    <Button primary icon="close" disabled={busy} onClick={() => act({ do: "exit", device: null })}>
      {t("tailscale.exit.off")}
    </Button>
  );
  // It was chosen, and is no longer one or has left the tailnet.
  const gone = exit && !nodes.some(({ used }) => used) ? exit : null;
  if (!nodes.length && !gone) return <Message icon="exit" title={t("tailscale.exit.none")} detail={t("tailscale.exit.noneDetail")} />;
  return (
    <>
      <RowList name="exit">
        {gone && (
          <ListRow key={gone.id} id={gone.id} icon="exit" tone="error" title={gone.name} detail={t("tailscale.exit.gone")}>
            <span className="actions">{off}</span>
          </ListRow>
        )}
        {nodes.map((node) => (
          <ListRow
            key={node.id}
            id={node.id}
            icon={<Mark name={iconOf(node) === "server" && !node.used ? "server" : "exit"} />}
            tone={toneOf(node)}
            title={node.name}
            detail={node.used && exit?.down ? <b data-tone="error">{t("tailscale.state.down")}</b> : [node.country, node.ip].filter(Boolean).join(", ")}
          >
            <span className="meta">{node.online ? <Digits text={latencyText(node)} timing={TAILSCALE.digits} fromEnd isQuiet={isQuiet} /> : seenText(node)}</span>
            {(node.used || node.online) && (
              <span className="actions">
                {node.used ? (
                  off
                ) : (
                  <Button primary icon="exit" disabled={busy} onClick={() => act({ do: "exit", device: node.id })}>
                    {t("tailscale.exit.use")}
                  </Button>
                )}
              </span>
            )}
          </ListRow>
        ))}
      </RowList>
      <SwitchRow label={t("tailscale.exit.lan")} on={lan} disabled={busy} onChange={(on) => act({ do: "lan", on })} />
    </>
  );
}
