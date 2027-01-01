import { useEffect, useId, useState } from "react";
import { CLAUDE } from "../../assets/theme/island.ts";
import { projectsOf, type Place } from "../../claude/state.ts";
import { act, useClaude, useHistory } from "../../claude/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { Face } from "../../ui/Doing.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { isStill } from "../../ui/motion.ts";
import { Back } from "./Back.tsx";

const PLACES: Place[] = ["terminal", "editor"];
/** The same as in src-tauri/src/claude_start.rs. */
const LONGEST_MESSAGE = 8_000;

/** Where Claude Code opens, and what it is told first. */
export function NewSession({ onBack, onStarted }: { onBack: () => void; onStarted: () => void }) {
  useLanguage();
  const id = useId();
  const past = useHistory()?.past;
  const { sessions } = useClaude();
  const projects = projectsOf(sessions, past ?? []);
  const [picked, setPicked] = useState<string | null>(null);
  const [place, setPlace] = useState<Place>("terminal");
  const [message, setMessage] = useState("");
  const folder = projects.find((one) => one.folder === picked)?.folder ?? projects[0]?.folder;
  const [isStarting, setIsStarting] = useState(false);
  const start = () => {
    if (folder === undefined || isStarting) return;
    act({ do: "start", folder, place, message });
    setIsStarting(true);
  };
  // The button says so first.
  useEffect(() => {
    if (!isStarting) return;
    const timer = setTimeout(onStarted, isStill() ? 0 : CLAUDE.startedMs);
    return () => clearTimeout(timer);
  }, [isStarting]);
  return (
    <>
      <Back title={t("claude.new.title")} onBack={onBack}>
        <Button primary icon={<Face name="session" doing={isStarting ? "done" : "idle"} />} disabled={folder === undefined} onClick={start}>
          {t("claude.new.start")}
        </Button>
      </Back>
      <section className="card new-session">
        <span>{t("claude.new.project")}</span>
        <div className="chips">
          <Ground timing={CLAUDE.ground} />
          {projects.map((one) => (
            <Button key={one.folder} title={one.folder} aria-pressed={one.folder === folder} onClick={() => setPicked(one.folder)}>
              {one.project}
            </Button>
          ))}
          {past && !projects.length && <small>{t("claude.new.noProjects")}</small>}
        </div>
        <span>{t("claude.new.where")}</span>
        <div className="chips">
          <Ground timing={CLAUDE.ground} />
          {PLACES.map((one) => (
            <Button key={one} aria-pressed={one === place} onClick={() => setPlace(one)}>
              {t(`claude.new.${one}`)}
            </Button>
          ))}
        </div>
        <label htmlFor={id}>{t("claude.new.message")}</label>
        <textarea
          id={id}
          value={message}
          maxLength={LONGEST_MESSAGE}
          placeholder={t("claude.new.placeholder")}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            start();
          }}
        />
      </section>
    </>
  );
}
