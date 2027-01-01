import { useState } from "react";
import { pageOfPull, toneOfPull, type Fail, type MergeWay, type Pull } from "../../github/state.ts";
import { act, send, useGithub } from "../../github/store.ts";
import { openerText, pullText, readyText, whenText } from "../../github/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { Mark } from "../../ui/Mark.tsx";
import { RowList } from "../../ui/RowList.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Words } from "../../ui/Words.tsx";
import { Back } from "./Back.tsx";
import { Empty, ShowAll } from "./Empty.tsx";

/** The open pull requests, as far as the account screen lists them, then the user's own that were merged lately. */
export function Pulls({ onMerge }: { onMerge: (pull: Pull) => void }) {
  useLanguage();
  const { pulls, login, pull_scope } = useGithub();
  const isAll = pull_scope === "all";
  const now = useNow().getTime();
  if (!pulls.length)
    return (
      <Empty icon="pull-request" title={t("github.pulls.empty")} detail={t(`github.pulls.emptyDetail.${pull_scope}`)}>
        {!isAll && <ShowAll action={{ do: "pulls", scope: "all" }} />}
      </Empty>
    );
  return (
    <RowList name="pulls">
      {pulls.map((pull) => {
        const open = () => act({ do: "open", address: pageOfPull(pull) });
        return (
          <ListRow
            key={`${pull.repo}#${pull.number}`}
            id={`${pull.repo}#${pull.number}`}
            icon={<Mark name={pull.merged === null ? "pull-request" : "merged"} />}
            tone={toneOfPull(pull)}
            title={`${pull.title} #${pull.number}`}
            tag={pull.draft && pull.merged === null ? t("github.pulls.draft") : undefined}
            detail={<Words kind={pull.merged === null ? "open" : "merged"}>{pullText(pull, login)}</Words>}
            onClick={open}
          >
            <span className="meta">{whenText(now - (pull.merged ?? pull.updated))}</span>
            <span className="actions">
              <Button icon="open" onClick={open}>
                {t("github.open")}
              </Button>
              {pull.ready && (
                <Button primary icon="merged" onClick={() => onMerge(pull)}>
                  {t("github.pulls.merge")}
                </Button>
              )}
            </span>
          </ListRow>
        );
      })}
    </RowList>
  );
}

/** Asks how, before a pull request is merged. */
export function Merge({ pull, onBack }: { pull: Pull; onBack: () => void }) {
  useLanguage();
  const opener = openerText(pull, useGithub().login);
  const [way, setWay] = useState<MergeWay>(pull.ways[0]);
  // The branch of someone else is theirs to delete, unless the user says so.
  const [deletes, setDeletes] = useState(opener === null);
  const [sending, setSending] = useState(false);
  const [fail, setFail] = useState<Fail | null>(null);
  const merge = async () => {
    setSending(true);
    const fail = await send({ do: "merge", repo: pull.repo, number: pull.number, head: pull.head, way, delete: deletes && !pull.foreign });
    setSending(false);
    setFail(fail);
    if (!fail) onBack();
  };
  return (
    <>
      <Back title={t("github.pulls.merge")} note={`${pull.title} #${pull.number}`} noteEnd={opener} onBack={onBack}>
        <Button onClick={onBack}>{t("github.cancel")}</Button>
        <Button primary icon="merged" disabled={sending} onClick={() => void merge()}>
          {t("github.pulls.merge")}
        </Button>
      </Back>
      <section className="card merge">
        <strong>{t("github.merge.into", { branch: pull.branch, base: pull.base })}</strong>
        <small data-tone={fail || toneOfPull(pull) === "error" ? "error" : "success"}>{fail ? t(`github.fail.${fail}`) : readyText(pull)}</small>
        <div className="ways">
          <strong>{t("github.merge.way")}</strong>
          <span className="chips">
            {pull.ways.map((one) => (
              <Button key={one} aria-pressed={one === way} onClick={() => setWay(one)}>
                {t(`github.merge.${one}`)}
              </Button>
            ))}
          </span>
        </div>
        {!pull.foreign && <SwitchRow label={t("github.merge.delete")} on={deletes} onChange={setDeletes} />}
      </section>
    </>
  );
}
