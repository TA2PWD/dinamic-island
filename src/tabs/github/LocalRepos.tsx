import { useEffect, useState } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { act as actOnGithub, useGithub } from "../../github/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { cardsOf, inPlace, type Card, type Local } from "../../repos/state.ts";
import { act, useFetch, useLook, useRepos } from "../../repos/store.ts";
import { stateText, whyText } from "../../repos/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Face, type Doing } from "../../ui/Doing.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { markOver } from "../../ui/markOver.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { useComes } from "../../ui/useComes.ts";
import { Words } from "../../ui/Words.tsx";
import { Empty } from "./Empty.tsx";
import { NoFolder } from "./Folders.tsx";

interface Props {
  onOpen: (local: Local) => void;
  /** Gives whether it was done. */
  onPull: (local: Local) => Promise<boolean>;
  /** There is more than one folder to clone into. */
  onPlace: (repo: string) => void;
  onChoose: () => void;
}

/** What is done with a repo on the computer, over its branch while the pointer is on the card. */
function Quick({ local, onPull }: { local: Local } & Pick<Props, "onPull">) {
  useLanguage();
  const { path, github } = local;
  const [doing, setDoing] = useState<Doing>("idle");
  const isDone = doing === "done";
  useEffect(() => {
    if (!isDone) return;
    const timer = setTimeout(() => setDoing("idle"), GITHUB.doneMs);
    return () => clearTimeout(timer);
  }, [isDone]);
  const pull = async () => {
    setDoing("working");
    setDoing((await onPull(local)) ? "done" : "idle");
  };
  return (
    <span className="quick">
      <IconButton icon="code" label={t("github.local.code")} onClick={() => act({ do: "open", path, with: "code" })} />
      <IconButton icon="folder" label={t("github.local.folder")} onClick={() => act({ do: "open", path, with: "folder" })} />
      <IconButton
        icon={<Face name="pull" doing={doing} way="down" />}
        label={t("github.local.pull")}
        data-doing={doing === "idle" ? undefined : doing}
        disabled={doing !== "idle"}
        onClick={() => void pull()}
      />
      {github && <IconButton icon="open" label={t("github.local.onGithub")} onClick={() => actOnGithub({ do: "open", address: `https://github.com/${github}` })} />}
    </span>
  );
}

/** One repo, which stays the same card while it is cloned: it fills from the left, and how it stands comes in place of how far it is. */
function RepoCard({ card, onOpen, onPull, onPlace }: { card: Card } & Omit<Props, "onChoose">) {
  useLanguage();
  const { folders, commands } = useRepos();
  const isQuiet = useQuiet();
  const line = useComes<HTMLParagraphElement>(GITHUB.words, isQuiet);
  const stands = useComes<HTMLElement>(GITHUB.words, isQuiet);
  const fill = useComes<HTMLSpanElement>(GITHUB.fill, isQuiet);

  const { local } = card;
  if (local) {
    const state = stateText(local, commands);
    return (
      <li className="repo" data-key={card.key} data-path={local.path}>
        <strong>{local.name}</strong>
        <small className="owner">{local.github?.split("/")[0] ?? ""}</small>
        <p key="here" ref={line} className="stands">
          <Icon name="branch" />
          <span>{local.branch ?? t("github.local.detached")}</span>
          {state && (
            <small key={state.text} ref={stands} data-tone={state.tone}>
              {state.text}
            </small>
          )}
        </p>
        <button type="button" className="press" aria-label={local.name} onClick={() => onOpen(local)} />
        <Quick local={local} onPull={onPull} />
      </li>
    );
  }

  const { repo, clone } = card;
  const [owner, name] = repo.split("/");
  const failed = clone?.failed ?? null;
  const goes = clone !== null && !failed;
  const begin = () => {
    const into = folders.find(({ path }) => path === clone?.into) ?? (folders.length === 1 ? folders[0] : null);
    if (into) act({ do: "clone", repo, into: into.path });
    else onPlace(repo);
  };
  const said = failed ? t("github.local.retry") : goes ? t("github.local.cloning", { percent: t("github.local.percent", { percent: clone.percent }) }) : t("github.local.missing");
  return (
    <li className="repo" data-key={card.key} data-tone={failed ? "error" : goes ? "progress" : undefined}>
      <strong>{name}</strong>
      <small className="owner" title={failed ? whyText(failed) : undefined}>
        <Words kind={failed ? "failed" : "owner"}>{failed ? whyText(failed) : owner}</Words>
      </small>
      <p key={failed ? "failed" : goes ? "goes" : "missing"} ref={line} className="absent">
        <Icon name="pull" />
        <span>{goes ? <Digits text={said} timing={GITHUB.digits} isQuiet={isQuiet} /> : said}</span>
      </p>
      {goes && <span className="fill" ref={fill} style={{ width: `${clone.percent}%` }} aria-hidden />}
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
  // While the cards are on the screen they keep their places.
  const [places, setPlaces] = useState<string[]>([]);
  const cards = state.ready ? inPlace(cardsOf(state, repos), places) : [];
  const order = cards.map(({ key }) => key);
  if (order.join("\n") !== places.join("\n")) setPlaces(order);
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
  if (!state.ready) return <Empty waits icon="repo" title={t("github.local.looking")} detail={t("github.local.lookingDetail")} />;
  return (
    <ul className="repos" onPointerOver={markOver} onPointerLeave={markOver}>
      {cards.map((card) => (
        <RepoCard key={card.key} card={card} onOpen={onOpen} onPull={onPull} onPlace={onPlace} />
      ))}
      <li>
        <button type="button" className="choose" onClick={onChoose}>
          <Icon name="plus" />
          {t("github.repos.choose")}
        </button>
      </li>
    </ul>
  );
}
