import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { TOO_SOON_MS, shortFolder, type Request } from "../../claude/state.ts";
import { useClaude } from "../../claude/store.ts";
import { placeText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockTime } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { Mark } from "../../ui/Mark.tsx";
import type { Answer, OnAnswer } from "./useAnswers.ts";

const COMMANDS = ["Bash", "PowerShell"];

/** What the icon shows once the user has answered. */
export const ANSWERED = { allow: { icon: "check", tone: "success" }, deny: { icon: "close", tone: "error" } } as const;

interface SettlingProps {
  of: string;
  ref?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/** Presses that were meant for what was here before do nothing: a request may just have come under the pointer. */
export function Settling({ of, ref, children }: SettlingProps) {
  const moved = useRef(0);
  useEffect(() => {
    moved.current = performance.now();
  }, [of]);
  return (
    <div
      className="settling"
      ref={ref}
      onClickCapture={(press) => {
        if (performance.now() - moved.current < TOO_SOON_MS) press.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

interface Props {
  request: Request;
  /** What the user has just answered. */
  answer: Answer | undefined;
  onAnswer: OnAnswer;
}

const answerOf = (answer: Answer | undefined) => answer && (answer.allow ? "allow" : "deny");

function Answers({ request, answer, onAnswer }: Props) {
  return (
    <span className="answers">
      <Button icon="close" disabled={answer !== undefined} onClick={() => onAnswer(request, false)}>
        {t("claude.deny")}
      </Button>
      {request.whole && (
        <Button primary icon="check" disabled={answer !== undefined} onClick={() => onAnswer(request, true)}>
          {t("claude.allow")}
        </Button>
      )}
    </span>
  );
}

function Tile({ answer }: { answer: Answer | undefined }) {
  const is = answerOf(answer);
  const { icon, tone } = is ? ANSWERED[is] : ({ icon: "permission", tone: "warning" } as const);
  return (
    <span className="tile" data-tone={tone}>
      <Mark name={icon} />
    </span>
  );
}

const usePlace = ({ session }: Request) => {
  const place = useClaude().sessions.find(({ id }) => id === session)?.place;
  return place && placeText(place);
};

/** What a session wants to do, all of it, with Deny and Allow. `id`: what the list knows it by (`keyOf`). */
export function RequestCard({ id, request, answer, onAnswer, onOpen }: Props & { id: string; onOpen: () => void }) {
  useLanguage();
  const place = usePlace(request);
  const { project, folder, tool, file, text, whole } = request;
  let wants = t("claude.wants.tool", { tool });
  if (tool === "Bash") wants = t("claude.wants.command");
  else if (COMMANDS.includes(tool)) wants = t("claude.wants.shell", { tool });
  else if (file !== null) wants = t("claude.wants.file", { tool });
  return (
    <li className="request" data-key={id} data-request={request.id} data-answered={answerOf(answer)} data-tone="warning">
      <header>
        <button type="button" className="press" aria-label={project} onClick={onOpen} />
        <Tile answer={answer} />
        <span className="words">
          <strong>
            {project}
            {place && <span className="tag">{place}</span>}
          </strong>
          <span>{wants}</span>
        </span>
        <Answers request={request} answer={answer} onAnswer={onAnswer} />
      </header>
      <div className="asked">
        <pre>{text}</pre>
        <small>{file ?? folder}</small>
      </div>
      {!whole && <small>{t("claude.tooLong")}</small>}
    </li>
  );
}

/** The same in large: opened from the capsule, or by a press on the card. */
export function RequestDetail({ request, answer, onAnswer }: Props) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const place = usePlace(request);
  const { project, folder, tool, file, text, whole, at } = request;
  const time = clockTime(new Date(at), language, hour12);
  // The name comes from the card, and the rest of the sentence after it.
  const title = t("claude.event.wants", { project });
  const name = title.startsWith(project) ? project : title;
  return (
    <section className="card request-detail" data-answered={answerOf(answer)} data-tone="warning">
      <header>
        <Tile answer={answer} />
        <strong>
          <span className="name">{name}</span>
          <span>{title.slice(name.length)}</span>
        </strong>
        <small>{place ? t("claude.request.place", { place, time }) : time}</small>
      </header>
      <dl className="facts">
        <dt>{t("claude.request.tool")}</dt>
        <dd>{tool}</dd>
        {file !== null && (
          <>
            <dt>{t("claude.request.file")}</dt>
            <dd title={file}>{file}</dd>
          </>
        )}
        <dt>{t(COMMANDS.includes(tool) ? "claude.request.command" : "claude.request.input")}</dt>
        <dd className="asked">
          <pre>{text}</pre>
        </dd>
        {/* The path of a file already says where, and leaves more room for what is written into it. */}
        {file === null && (
          <>
            <dt>{t("claude.request.folder")}</dt>
            <dd title={folder}>{shortFolder(folder)}</dd>
          </>
        )}
      </dl>
      <footer>
        <small>{t(whole ? "claude.request.always" : "claude.tooLong")}</small>
        <Answers request={request} answer={answer} onAnswer={onAnswer} />
      </footer>
    </section>
  );
}
