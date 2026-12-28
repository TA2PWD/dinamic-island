import { useState } from "react";
import { whenText } from "../../github/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import type { Failed, Local } from "../../repos/state.ts";
import { askRepo, useDetail } from "../../repos/store.ts";
import { whyText } from "../../repos/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Back } from "./Back.tsx";
import type { Trouble } from "./LocalRepo.tsx";
import { Note } from "./Note.tsx";

interface Props {
  local: Local;
  onTrouble: (trouble: Trouble | null) => void;
  onNew: () => void;
  onBack: () => void;
}

/** The branches of a repo, and going to another one. */
export function Branches({ local, onTrouble, onNew, onBack }: Props) {
  useLanguage();
  const { path, name, branch, changes } = local;
  const now = useNow().getTime();
  const { detail } = useDetail(path);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState<Failed | null>(null);
  const go = async (to: string) => {
    setWorking(true);
    const failed = await askRepo(path, { do: "switch", to });
    setWorking(false);
    setFailed(failed);
    // The branch is another one by now, but what was set aside for it did not come back.
    const isThere = failed?.why === "kept";
    if (failed && !isThere) return;
    onTrouble(isThere ? { path, what: "other", failed } : null);
    onBack();
  };
  const all = detail?.branches ?? [];
  const inOrder = [...all.filter(({ current }) => current), ...all.filter(({ current }) => !current)];
  return (
    <>
      <Back title={t("github.local.branch")} note={failed ? whyText(failed) : name} isError={failed !== null} onBack={onBack}>
        <Button icon="plus" data-asks-text onClick={onNew}>
          {t("github.local.newBranch")}
        </Button>
      </Back>
      <ul className="branches">
        {inOrder.map((one) => (
          <li key={one.name} data-tone={one.current ? "success" : undefined}>
            <Icon name="branch" />
            <strong>{one.name}</strong>
            <small>{one.current ? t("github.local.current") : whenText(now - one.at)}</small>
            {!one.current && (
              <Button primary icon="branch" disabled={working} onClick={() => void go(one.name)}>
                {t(changes ? "github.local.stash" : "github.local.switch")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {changes > 0 && branch && <Note text={t("github.local.stashNote", { count: changes, branch })} />}
    </>
  );
}

export function NewBranch({ local, onDone, onBack }: { local: Local; onDone: () => void; onBack: () => void }) {
  useLanguage();
  const { path, name: project, branch, changes } = local;
  const [name, setName] = useState("");
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState<Failed | null>(null);
  const isReady = name.trim() !== "" && !working;
  const create = async () => {
    setWorking(true);
    const failed = await askRepo(path, { do: "branch", name: name.trim() });
    setWorking(false);
    setFailed(failed);
    if (!failed) onDone();
  };
  const from = branch ?? t("github.local.detached");
  return (
    <>
      <Back title={t("github.local.newBranch")} note={failed ? whyText(failed) : t("github.local.from", { project, branch: from })} isError={failed !== null} onBack={onBack}>
        <Button primary icon="check" disabled={!isReady} onClick={() => void create()}>
          {t("github.local.create")}
        </Button>
      </Back>
      <input
        type="text"
        className="line"
        value={name}
        spellCheck={false}
        aria-label={t("github.local.branchName")}
        placeholder={t("github.local.branchName")}
        autoFocus
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && isReady) void create();
        }}
      />
      {changes > 0 && <Note text={t("github.local.takeNote", { count: changes, branch: from })} />}
      <small className="under">{t("github.local.localNote")}</small>
    </>
  );
}
