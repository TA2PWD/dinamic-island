import { useState } from "react";
import { SCOPES } from "../../github/state.ts";
import { act, useGithub } from "../../github/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Back } from "./Back.tsx";

/** The letter that stands for someone. */
export const Letter = ({ name }: { name: string }) => (
  <span className="letter" aria-hidden>
    {name.slice(0, 1).toLocaleUpperCase("en")}
  </span>
);

/** Asks before the account is disconnected. */
function Disconnect({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { way } = useGithub();
  return (
    <>
      <Back title={t("github.account.disconnect")} onBack={onBack}>
        <Button onClick={onBack}>{t("github.cancel")}</Button>
        <Button data-tone="error" onClick={() => (act({ do: "disconnect" }), onBack())}>
          {t("github.account.disconnect")}
        </Button>
      </Back>
      <section className="card losses">
        <h3>{t("github.account.ask")}</h3>
        <ul>
          <li>{t("github.account.empties")}</li>
          <li>{t("github.account.stops")}</li>
          <li>{t(way === "gh" ? "github.account.secretGh" : "github.account.secret")}</li>
        </ul>
        <small>{t("github.account.safe")}</small>
      </section>
    </>
  );
}

/** The account, how the island is signed in to it, which issues and pull requests are listed, and what is told. */
export function Account({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { login, way, all_issues, scope, all_pulls, failed } = useGithub();
  const [asks, setAsks] = useState(false);
  if (asks) return <Disconnect onBack={() => setAsks(false)} />;
  return (
    <>
      <Back title={t("github.account.title")} note={failed ? t(`github.fail.${failed}`) : ""} isError onBack={onBack}>
        <Button data-tone="error" onClick={() => setAsks(true)}>
          {t("github.account.disconnect")}
        </Button>
      </Back>
      <div className="choices">
        <div className="wide">
          <Letter name={login} />
          <span className="words">
            <strong>{login}</strong>
            <span>{way && t(`github.account.${way}`)}</span>
          </span>
          <strong data-tone="success">{t("github.account.connected")}</strong>
        </div>
        <div className="wide">
          <span className="words">
            <strong>{t("github.account.show")}</strong>
            <span>{t(`github.account.scopeDetail.${scope}`)}</span>
          </span>
          <span className="chips">
            {SCOPES.map((one) => (
              <Button key={one} aria-pressed={one === scope} onClick={() => act({ do: "issues", scope: one })}>
                {t(`github.account.scope.${one}`)}
              </Button>
            ))}
          </span>
        </div>
        <div className="wide">
          <span className="words">
            <strong>{t("github.account.showPulls")}</strong>
            <span>{t(all_pulls ? "github.account.allPulls" : "github.account.ownPulls")}</span>
          </span>
          <span className="chips">
            {[false, true].map((on) => (
              <Button key={String(on)} aria-pressed={on === all_pulls} onClick={() => act({ do: "all-pulls", on })}>
                {t(on ? "github.account.scope.all" : "github.account.scope.own")}
              </Button>
            ))}
          </span>
        </div>
        <button type="button" role="switch" className="switch-row wide" aria-checked={all_issues} aria-label={t("github.account.all")} onClick={() => act({ do: "all-issues", on: !all_issues })}>
          <span className="words">
            <strong>{t("github.account.all")}</strong>
            <span>{t("github.account.allDetail")}</span>
          </span>
          <i aria-hidden />
        </button>
      </div>
    </>
  );
}
