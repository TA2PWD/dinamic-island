import { useState } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { PULL_SCOPES, SCOPES } from "../../github/state.ts";
import { act, useGithub } from "../../github/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { Words } from "../../ui/Words.tsx";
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

interface ChoiceProps<T extends string> {
  title: string;
  detail: string;
  /** Each with its name. */
  options: readonly (readonly [T, string])[];
  chosen: T;
  onChoose: (option: T) => void;
}

/** Which ones a list shows. */
const Choice = <T extends string>({ title, detail, options, chosen, onChoose }: ChoiceProps<T>) => (
  <div className="wide">
    <span className="words">
      <strong>{title}</strong>
      <Words kind={chosen}>{detail}</Words>
    </span>
    <span className="chips">
      <Ground timing={GITHUB.ground} />
      {options.map(([option, name]) => (
        <Button key={option} aria-pressed={option === chosen} onClick={() => onChoose(option)}>
          {name}
        </Button>
      ))}
    </span>
  </div>
);

/** The account, how the island is signed in to it, which runs, issues and pull requests are listed, and what is told. */
export function Account({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { login, way, all_issues, scope, pull_scope, own_runs, failed } = useGithub();
  const runs = own_runs ? "own" : "all";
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
        <Choice
          title={t("github.account.showRuns")}
          detail={t(`github.account.runsDetail.${runs}`)}
          options={(["own", "all"] as const).map((one) => [one, t(`github.account.scope.${one}`)] as const)}
          chosen={runs}
          onChoose={(one) => act({ do: "own-runs", on: one === "own" })}
        />
        <Choice
          title={t("github.account.show")}
          detail={t(`github.account.scopeDetail.${scope}`)}
          options={SCOPES.map((one) => [one, t(`github.account.scope.${one}`)] as const)}
          chosen={scope}
          onChoose={(one) => act({ do: "issues", scope: one })}
        />
        <Choice
          title={t("github.account.showPulls")}
          detail={t(`github.account.pullsDetail.${pull_scope}`)}
          options={PULL_SCOPES.map((one) => [one, t(`github.account.scope.${one}`)] as const)}
          chosen={pull_scope}
          onChoose={(one) => act({ do: "pulls", scope: one })}
        />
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
