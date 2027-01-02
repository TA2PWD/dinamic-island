import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { act, useTailscale } from "../../tailscale/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Message } from "./parts.tsx";

/** In place of the views while there is no tailnet to show: why, and what can be done. */
export function NotRunning({ onAdd, onTailnets }: { onAdd: () => void; onTailnets: () => void }) {
  useLanguage();
  const { phase, doing, trouble, exit, accounts } = useTailscale();
  // Another account may work.
  const others = accounts.length > 1 && (
    <Button icon="nodes" onClick={onTailnets}>
      {t("tailscale.tailnet")}
    </Button>
  );
  const buttons = (children: ReactNode) => <span className="buttons">{children}</span>;

  if (doing === "sign-in") {
    return (
      <Message icon="key" title={t("tailscale.waiting.title")} detail={t("tailscale.waiting.detail")}>
        {buttons(<Button onClick={() => act({ do: "cancel" })}>{t("tailscale.waiting.cancel")}</Button>)}
      </Message>
    );
  }
  switch (phase) {
    case "unknown":
    case "running":
      return <Message icon="nodes" title={t("tailscale.reading.title")} detail={t("tailscale.reading.detail")} />;
    case "missing":
      return (
        <Message icon="nodes" title={t("tailscale.missing.title")} detail={t("tailscale.missing.detail")}>
          {buttons(
            <>
              <Button icon="refresh" onClick={() => act({ do: "look" })}>
                {t("tailscale.missing.again")}
              </Button>
              <Button primary icon="open" onClick={() => act({ do: "download" })}>
                {t("tailscale.missing.button")}
              </Button>
            </>,
          )}
        </Message>
      );
    case "closed":
      return (
        <Message icon="nodes" title={t("tailscale.closed.title")} detail={t("tailscale.closed.detail")}>
          {buttons(
            <>
              <Button icon="refresh" onClick={() => act({ do: "look" })}>
                {t("tailscale.missing.again")}
              </Button>
              <Button primary icon="open" onClick={() => act({ do: "open-app" })}>
                {t("tailscale.closed.button")}
              </Button>
            </>,
          )}
        </Message>
      );
    case "signed-out":
      return (
        <Message icon="key" title={t("tailscale.signedOut.title")} detail={t("tailscale.signedOut.detail")} trouble={trouble}>
          {buttons(
            <>
              {others}
              <Button data-asks-text onClick={onAdd}>
                {t("tailscale.signedOut.server")}
              </Button>
              <Button primary icon="nodes" disabled={doing !== null} onClick={() => act({ do: "sign-in", server: "" })}>
                {t("tailscale.signedOut.button")}
              </Button>
            </>,
          )}
        </Message>
      );
    case "unapproved":
      return (
        <Message icon="key" title={t("tailscale.unapproved.title")} detail={t("tailscale.unapproved.detail")} trouble={trouble}>
          {others && buttons(others)}
        </Message>
      );
    case "stopped":
    case "starting": {
      const busy = phase === "starting" || doing !== null;
      return (
        <Message icon="nodes" tone="error" title={t("tailscale.stopped.title")} detail={t("tailscale.stopped.detail")} trouble={trouble}>
          {exit && (
            <p className="aside" data-tone="notification">
              <Icon name="exit" />
              <span>{exit.name ? t("tailscale.stopped.exit", { name: exit.name }) : t("tailscale.stopped.exitUnknown")}</span>
            </p>
          )}
          {buttons(
            <>
              {others}
              {exit && (
                <Button disabled={busy} onClick={() => act({ do: "connect", plain: true })}>
                  {t("tailscale.stopped.plain")}
                </Button>
              )}
              <Button primary icon="nodes" disabled={busy} onClick={() => act({ do: "connect", plain: false })}>
                {t(busy ? "tailscale.stopped.busy" : "tailscale.stopped.button")}
              </Button>
            </>,
          )}
        </Message>
      );
    }
  }
}
