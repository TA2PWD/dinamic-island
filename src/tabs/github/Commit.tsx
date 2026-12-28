import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Failed, Local } from "../../repos/state.ts";
import { askRepo, useDetail } from "../../repos/store.ts";
import { whyText } from "../../repos/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Back } from "./Back.tsx";
import type { Trouble } from "./LocalRepo.tsx";

interface Props {
  local: Local;
  /** It was committed, but could not be sent. */
  onTrouble: (trouble: Trouble) => void;
  onBack: () => void;
}

/** What goes into a commit, and what it says. */
export function Commit({ local, onTrouble, onBack }: Props) {
  useLanguage();
  const { path, name, branch } = local;
  const { detail } = useDetail(path);
  const [message, setMessage] = useState("");
  /** The files the user has taken the tick from. */
  const [left, setLeft] = useState<readonly string[]>([]);
  const [sends, setSends] = useState(true);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState<Failed | null>(null);
  const all = detail?.changes.map(({ path }) => path) ?? [];
  const files = all.filter((file) => !left.includes(file));
  const isReady = message.trim() !== "" && files.length > 0 && !working;

  const commit = async () => {
    setWorking(true);
    const failed = await askRepo(path, { do: "commit", message: message.trim(), files });
    setFailed(failed);
    if (!failed) {
      const unsent = sends ? await askRepo(path, { do: "push" }) : null;
      if (unsent) onTrouble({ path, what: "push", failed: unsent });
      onBack();
    }
    setWorking(false);
  };
  return (
    <>
      <Back title={t("github.local.commit")} note={failed ? whyText(failed) : [name, branch].filter(Boolean).join(", ")} isError={failed !== null} onBack={onBack}>
        <Button primary icon="check" disabled={!isReady} onClick={() => void commit()}>
          {t("github.local.commit")}
        </Button>
      </Back>
      <input
        type="text"
        className="line"
        value={message}
        aria-label={t("github.local.message")}
        placeholder={t("github.local.message")}
        autoFocus
        onChange={(event) => setMessage(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && isReady) void commit();
        }}
      />
      <section className="card ticked">
        <ul>
          {all.map((file) => {
            const on = !left.includes(file);
            return (
              <li key={file}>
                <button type="button" role="checkbox" aria-checked={on} title={file} onClick={() => setLeft(on ? [...left, file] : left.filter((other) => other !== file))}>
                  <Icon name="passed" />
                  <code>
                    <bdi>{file}</bdi>
                  </code>
                </button>
              </li>
            );
          })}
        </ul>
        <SwitchRow label={t("github.local.pushAfter")} on={sends} onChange={setSends} />
      </section>
    </>
  );
}
