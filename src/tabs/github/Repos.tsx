import { APPROVAL_PAGE, ownersOf, type Repo } from "../../github/state.ts";
import { act, useGithub } from "../../github/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Icon } from "../../ui/Icon.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Back } from "./Back.tsx";

function Row({ repo }: { repo: Repo }) {
  useLanguage();
  const name = repo.name.split("/")[1];
  if (!repo.unapproved) return <SwitchRow icon="repo" label={name} on={repo.chosen} onChange={(on) => act({ do: "choose", repo: repo.name, on })} />;
  return (
    <button type="button" className="switch-row unapproved" data-tone="warning" onClick={() => act({ do: "open", address: APPROVAL_PAGE })}>
      <Icon name="repo" />
      <span>{name}</span>
      <small>{t("github.repos.unapproved")}</small>
    </button>
  );
}

/** Which repos the lists and the events come from. */
export function Repos({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { repos, login } = useGithub();
  const owners = ownersOf(repos, login);
  // The user's own and other people's on the left, the organisations on the right.
  const sides = [owners.filter(({ organisation }) => !organisation), owners.filter(({ organisation }) => organisation)].filter((side) => side.length);
  return (
    <>
      <Back title={t("github.repos.title")} note={t("github.repos.detail")} onBack={onBack}>
        <small>{t("github.repos.chosen", { count: repos.filter(({ chosen }) => chosen).length })}</small>
      </Back>
      <div className="sides">
        {sides.map((side, i) => (
          <div key={i}>
            {side.map(({ owner, organisation, repos }) => (
              <section key={owner}>
                <h3>
                  {owner} <small>{t(organisation ? "github.repos.organisation" : "github.repos.own")}</small>
                </h3>
                {repos.map((repo) => (
                  <Row key={repo.name} repo={repo} />
                ))}
              </section>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
