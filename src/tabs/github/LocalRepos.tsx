import { useState } from "react";
import { act as actOnGithub, useGithub } from "../../github/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { cardsOf, inPlace, type Card, type Cloning, type Local } from "../../repos/state.ts";
import { act, useFetch, useLook, useRepos } from "../../repos/store.ts";
import { stateText, whyText } from "../../repos/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Empty } from "./Empty.tsx";
import { NoFolder } from "./Folders.tsx";

interface Props {
  onOpen: (local: Local) => void;
  onPull: (local: Local) => Promise<void>;
  /** There is more than one folder to clone into. */
  onPlace: (repo: string) => void;
  onChoose: () => void;
}

function Here({ local, isCloned, onOpen, onPull }: { local: Local; isCloned: boolean } & Pick<Props, "onOpen" | "onPull">) {
  useLanguage();
  const { commands } = useRepos();
  const [pulling, setPulling] = useState(false);
  const { path, name, github, branch } = local;
  const state = stateText(local, commands);
  const pull = async () => {
    setPulling(true);
    await onPull(local);
    setPulling(false);
  };
  return (
    <li className="repo" data-cloned={isCloned || undefined}>
      <strong>{name}</strong>
      <small className="owner">{github?.split("/")[0] ?? ""}</small>
      <p className="stands">
        <Icon name="branch" />
        <span>{branch ?? t("github.local.detached")}</span>
        {state && <small data-tone={state.tone}>{state.text}</small>}
      </p>
      <button type="button" className="press" aria-label={name} onClick={() => onOpen(local)} />
      <span className="quick">
        <IconButton icon="code" label={t("github.local.code")} onClick={() => act({ do: "open", path, with: "code" })} />
        <IconButton icon="folder" label={t("github.local.folder")} onClick={() => act({ do: "open", path, with: "folder" })} />
        <IconButton icon="pull" label={t("github.local.pull")} disabled={pulling} onClick={() => void pull()} />
        {github && <IconButton icon="open" label={t("github.local.onGithub")} onClick={() => actOnGithub({ do: "open", address: `https://github.com/${github}` })} />}
      </span>
    </li>
  );
}

function Missing({ repo, clone, onPlace }: { repo: string; clone: Cloning | null } & Pick<Props, "onPlace">) {
  useLanguage();
  const { folders } = useRepos();
  const [owner, name] = repo.split("/");
  const failed = clone?.failed ?? null;
  const goes = clone !== null && !failed;
  const begin = () => {
    const into = folders.find(({ path }) => path === clone?.into) ?? (folders.length === 1 ? folders[0] : null);
    if (into) act({ do: "clone", repo, into: into.path });
    else onPlace(repo);
  };
  let said = t("github.local.missing");
  if (failed) said = t("github.local.retry");
  else if (clone) said = t("github.local.cloning", { percent: t("github.local.percent", { percent: clone.percent }) });
  return (
    <li className="repo" data-tone={failed ? "error" : goes ? "progress" : undefined}>
      <strong>{name}</strong>
      <small className="owner" title={failed ? whyText(failed) : undefined}>
        {failed ? whyText(failed) : owner}
      </small>
      <p className="absent">
        <Icon name="pull" />
        <span>{said}</span>
      </p>
      {goes ? (
        <span className="quit">
          <IconButton icon="end" label={t("github.local.stopClone")} onClick={() => act({ do: "stop-clone", repo })} />
        </span>
      ) : (
        <button type="button" className="press" aria-label={`${name}, ${said}`} onClick={begin} />
      )}
    </li>
  );
}

/** The chosen repos, each with how it stands on the computer. */
export function LocalRepos({ onOpen, onPull, onPlace, onChoose }: Props) {
  useLanguage();
  useLook();
  const state = useRepos();
  const { repos } = useGithub();
  // While the cards are on the screen they keep their places, and those that were cloned meanwhile are known.
  const [places, setPlaces] = useState<{ order: string[]; missing: string[] }>({ order: [], missing: [] });
  const cards = state.ready ? inPlace(cardsOf(state, repos), places.order) : [];
  const order = cards.map(({ key }) => key);
  const missing = [...new Set([...places.missing, ...cards.filter(({ local }) => !local).map(({ key }) => key)])];
  if (order.join("\n") !== places.order.join("\n") || missing.length !== places.missing.length) setPlaces({ order, missing });
  useFetch(cards.flatMap(({ local }) => (local ? [local.path] : [])));
  if (!state.git)
    return (
      <Empty icon="branch" title={t("github.local.noGit")} detail={t("github.local.noGitDetail")}>
        <Button primary icon="open" onClick={() => act({ do: "get-git" })}>
          {t("github.local.getGit")}
        </Button>
      </Empty>
    );
  if (!state.folders.length) return <NoFolder />;
  if (!state.ready) return <Empty icon="loading" title={t("github.local.looking")} detail={t("github.local.lookingDetail")} />;
  const draw = (card: Card) =>
    card.local ? <Here key={card.key} local={card.local} isCloned={missing.includes(card.key)} onOpen={onOpen} onPull={onPull} /> : <Missing key={card.key} repo={card.repo} clone={card.clone} onPlace={onPlace} />;
  return (
    <ul className="repos">
      {cards.map(draw)}
      <li>
        <button type="button" className="choose" onClick={onChoose}>
          <Icon name="plus" />
          {t("github.repos.choose")}
        </button>
      </li>
    </ul>
  );
}
