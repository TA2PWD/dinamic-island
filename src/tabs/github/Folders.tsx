import type { ReactNode } from "react";
import { repoText } from "../../github/text.ts";
import { useGithub } from "../../github/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { act, useRepos } from "../../repos/store.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Back } from "./Back.tsx";
import { Empty } from "./Empty.tsx";

const add = () => act({ do: "add-folder" });

function Folder({ path, children }: { path: string; children: ReactNode }) {
  return (
    <li className="folder">
      <Icon name="folder" />
      <code title={path}>{path}</code>
      {children}
    </li>
  );
}

/** In place of what would come from the folders, while there is none. */
export function NoFolder() {
  useLanguage();
  return (
    <Empty icon="folder" title={t("github.local.none")} detail={t("github.local.noneDetail")}>
      <Button primary icon="plus" onClick={add}>
        {t("github.local.add")}
      </Button>
    </Empty>
  );
}

/** The folders repos are looked for in. */
export function Folders({ onBack }: { onBack: () => void }) {
  useLanguage();
  const { folders, others } = useRepos();
  return (
    <>
      <Back title={t("github.local.title")} onBack={onBack}>
        {folders.length > 0 && (
          <Button primary icon="plus" onClick={add}>
            {t("github.local.add")}
          </Button>
        )}
      </Back>
      {folders.length ? (
        <div className="folders">
          <ul>
            {folders.map(({ path, repos }) => (
              <Folder key={path} path={path}>
                <small>{t("github.local.count", { count: repos })}</small>
                <IconButton icon="bin" label={t("github.local.remove")} onClick={() => act({ do: "remove-folder", path })} />
              </Folder>
            ))}
          </ul>
          <SwitchRow label={t("github.local.others")} on={others} onChange={(on) => act({ do: "others", on })} />
          <small>{t("github.local.safe")}</small>
        </div>
      ) : (
        <NoFolder />
      )}
    </>
  );
}

/** Asks which of the folders a repo is cloned into. */
export function ClonePlace({ repo, onBack }: { repo: string; onBack: () => void }) {
  useLanguage();
  const { login } = useGithub();
  const { folders } = useRepos();
  return (
    <>
      <Back title={t("github.local.where")} note={repoText(repo, login)} onBack={onBack}>
        <Button icon="plus" onClick={add}>
          {t("github.local.add")}
        </Button>
      </Back>
      <ul className="places">
        {folders.map(({ path, repos }) => (
          <Folder key={path} path={path}>
            <small>{t("github.local.count", { count: repos })}</small>
            <Button primary icon="pull" onClick={() => (act({ do: "clone", repo, into: path }), onBack())}>
              {t("github.local.here")}
            </Button>
          </Folder>
        ))}
      </ul>
    </>
  );
}
