import { useState } from "react";
import { act } from "../../calendar/store.ts";
import { isClient, isSecret } from "../../google/state.ts";
import { askGoogle, useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { CardHead, Say } from "./parts.tsx";

/** The first thing the tab shows: with an account, or without. */
export function NotConnected({ onConnect }: { onConnect: () => void }) {
  useLanguage();
  const { problem } = useGoogle();
  return (
    <section className="card">
      <Say title={t("google.title")} detail={problem ? t(`google.problem.${problem}`) : t("google.detail")} tone={problem ? "error" : undefined}>
        <Button primary onClick={onConnect}>
          {t("google.connect")}
        </Button>
        <button type="button" className="quiet" onClick={() => act({ do: "start" })}>
          {t("google.without")}
        </button>
      </Say>
    </section>
  );
}

/** Google's page is open in the browser. */
export function Waiting() {
  useLanguage();
  return (
    <section className="card">
      <div className="say">
        <span className="spinner" aria-hidden />
        <strong>{t("google.waiting")}</strong>
        <p>{t("google.waitingDetail")}</p>
        <button type="button" className="quiet strong" onClick={() => askGoogle({ do: "cancel" })}>
          {t("google.cancel")}
        </button>
      </div>
    </section>
  );
}

const STEPS = ["api", "consent", "client"] as const;

/** The steps to a Google project of the user's own; over the whole tab, as it asks for more than half has room for. */
export function Setup({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { client: known, problem } = useGoogle();
  const [client, setClient] = useState(known);
  const [secret, setSecret] = useState("");
  const right = isClient(client) && isSecret(secret);
  return (
    <form
      className="setup"
      onSubmit={(event) => {
        event.preventDefault();
        if (right) askGoogle({ do: "connect", client: client.trim(), secret: secret.trim() });
      }}
    >
      <CardHead title={t("google.setup.title")} onBack={onBack}>
        <small data-tone={problem ? "error" : undefined}>{problem ? t(`google.problem.${problem}`) : t("google.setup.privacy")}</small>
      </CardHead>
      <ol>
        {STEPS.map((page, i) => (
          <li key={page}>
            <b>{i + 1}</b>
            <span>{t(`google.setup.${page}`)}</span>
            <Button onClick={() => askGoogle({ do: "open-page", page })}>{t("google.setup.openPage")}</Button>
          </li>
        ))}
        <li>
          <b>{STEPS.length + 1}</b>
          <input
            type="text"
            value={client}
            placeholder={t("google.setup.clientId")}
            aria-label={t("google.setup.clientId")}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setClient(event.target.value)}
          />
          <input
            type="password"
            value={secret}
            placeholder={t("google.setup.secret")}
            aria-label={t("google.setup.secret")}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setSecret(event.target.value)}
          />
          <Button primary type="submit" disabled={!right}>
            {t("google.setup.go")}
          </Button>
        </li>
      </ol>
    </form>
  );
}
