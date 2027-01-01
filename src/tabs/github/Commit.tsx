import { useEffect, useEffectEvent, useRef, useState } from "react";
import { GITHUB } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Failed, Local } from "../../repos/state.ts";
import { askRepo, useDetail } from "../../repos/store.ts";
import { whyText } from "../../repos/text.ts";
import { DoingButton, type Doing } from "../../ui/Doing.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { useMarkGrows } from "../../ui/Mark.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Back } from "./Back.tsx";
import type { Trouble } from "./LocalRepo.tsx";

interface Props {
  local: Local;
  /** It was committed, but could not be sent. */
  onTrouble: (trouble: Trouble) => void;
  onBack: () => void;
}

/** A file that goes into the commit while it has its tick. */
function Ticked({ file, on, onTurn }: { file: string; on: boolean; onTurn: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useMarkGrows(button, on);
  return (
    <li>
      <button ref={button} type="button" role="checkbox" aria-checked={on} title={file} onClick={onTurn}>
        <Icon name="passed" />
        <code>
          <bdi>{file}</bdi>
        </code>
      </button>
    </li>
  );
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
  const [doing, setDoing] = useState<Doing>("idle");
  const [failed, setFailed] = useState<Failed | null>(null);
  const all = detail?.changes.map(({ path }) => path) ?? [];
  const files = all.filter((file) => !left.includes(file));
  const isReady = message.trim() !== "" && files.length > 0 && doing === "idle";

  const commit = async () => {
    setDoing("working");
    const failed = await askRepo(path, { do: "commit", message: message.trim(), files });
    setFailed(failed);
    if (failed) return setDoing("idle");
    const unsent = sends ? await askRepo(path, { do: "push" }) : null;
    if (!unsent) return setDoing("done");
    onTrouble({ path, what: "push", failed: unsent });
    onBack();
  };
  // It says that it is done before it goes back by itself.
  const goBack = useEffectEvent(onBack);
  useEffect(() => {
    if (doing !== "done") return;
    const timer = setTimeout(goBack, GITHUB.committedMs);
    return () => clearTimeout(timer);
  }, [doing]);
  return (
    <>
      <Back title={t("github.local.commit")} note={failed ? whyText(failed) : [name, branch].filter(Boolean).join(", ")} isError={failed !== null} onBack={onBack}>
        <DoingButton icon="check" way="turn" doing={doing} disabled={!isReady} onClick={() => void commit()}>
          {t("github.local.commit")}
        </DoingButton>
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
            return <Ticked key={file} file={file} on={on} onTurn={() => setLeft(on ? [...left, file] : left.filter((other) => other !== file))} />;
          })}
        </ul>
        <SwitchRow label={t("github.local.pushAfter")} on={sends} onChange={setSends} />
      </section>
    </>
  );
}
