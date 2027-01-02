import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { act, tryTo, useTailscale } from "../../tailscale/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Head } from "./parts.tsx";

/** The accounts on this computer, each with its tailnet. */
export function Tailnets({ onAdd, onBack }: { onAdd: () => void; onBack: () => void }) {
  useLanguage();
  const { accounts, doing } = useTailscale();
  return (
    <>
      <Head title={t("tailscale.tailnets.title")} onBack={onBack} />
      <ul className="tailnets">
        {accounts.map(({ id, name, tailnet, account, current }) => (
          <li key={id} className="tailnet" data-current={current || undefined}>
            <Icon name="nodes" />
            <span className="words">
              <strong>{name}</strong>
              <small>{[tailnet, account].filter((part) => part && part !== name).join(", ")}</small>
            </span>
            {current ? (
              <span className="done" role="img" aria-label={t("tailscale.tailnets.current")}>
                <Icon name="check" />
              </span>
            ) : (
              <Button icon="relay" disabled={doing !== null} onClick={() => act({ do: "switch", account: id })}>
                {t("tailscale.tailnets.switch")}
              </Button>
            )}
          </li>
        ))}
        <li>
          <button type="button" className="add" data-asks-text onClick={onAdd}>
            <Icon name="plus" />
            {t("tailscale.tailnets.add")}
          </button>
        </li>
      </ul>
    </>
  );
}

/** Another account, or the first one on a server of one's own. `onDone`: the browser is open. */
export function AddAccount({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  useLanguage();
  const { accounts } = useTailscale();
  const [server, setServer] = useState("");
  const [wrong, setWrong] = useState(false);
  const signIn = async () => {
    if (await tryTo({ do: "sign-in", server: server.trim() })) onDone();
    else setWrong(true);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void signIn();
      }}
    >
      <Head title={t("tailscale.account.title")} onBack={onBack}>
        <Button primary type="submit" icon="nodes">
          {t("tailscale.account.button")}
        </Button>
      </Head>
      <label className="card field">
        <strong>{t("tailscale.account.server")}</strong>
        <input autoFocus value={server} placeholder={t("tailscale.account.example")} spellCheck={false} autoComplete="off" onChange={({ target }) => (setServer(target.value), setWrong(false))} />
        <small data-tone={wrong ? "error" : undefined} role="status">
          {t(wrong ? "tailscale.account.wrong" : "tailscale.account.detail")}
        </small>
      </label>
      {accounts.length > 0 && <small className="under">{t("tailscale.account.note")}</small>}
    </form>
  );
}
