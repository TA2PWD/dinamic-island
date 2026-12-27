import { useEffect, useRef, type ReactNode } from "react";
import { TOO_SOON_MS, shortFolder, type Request } from "../../claude/state.ts";
import { act, useClaude } from "../../claude/store.ts";
import { placeText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockTime } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";

const COMMANDS = ["Bash", "PowerShell"];

/** Presses that were meant for what was here before do nothing: a request may just have come under the pointer. */
export function Settling({ of, children }: { of: string; children: ReactNode }) {
  const moved = useRef(0);
  useEffect(() => {
    moved.current = performance.now();
  }, [of]);
  return (
    <div
      className="settling"
      onClickCapture={(press) => {
        if (performance.now() - moved.current < TOO_SOON_MS) press.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}

function Answers({ request: { id, whole } }: { request: Request }) {
  return (
    <span className="answers">
      <Button icon="close" onClick={() => act({ do: "answer", id, allow: false })}>
        {t("claude.deny")}
      </Button>
      {whole && (
        <Button primary icon="check" onClick={() => act({ do: "answer", id, allow: true })}>
          {t("claude.allow")}
        </Button>
      )}
    </span>
  );
}

const usePlace = ({ session }: Request) => {
  const place = useClaude().sessions.find(({ id }) => id === session)?.place;
  return place && placeText(place);
};

/** What a session wants to do, all of it, with Deny and Allow. */
export function RequestCard({ request, onOpen }: { request: Request; onOpen: () => void }) {
  useLanguage();
  const place = usePlace(request);
  const { project, folder, tool, file, text, whole } = request;
  let wants = t("claude.wants.tool", { tool });
  if (tool === "Bash") wants = t("claude.wants.command");
  else if (COMMANDS.includes(tool)) wants = t("claude.wants.shell", { tool });
  else if (file !== null) wants = t("claude.wants.file", { tool });
  return (
    <li className="request" data-tone="warning">
      <header>
        <button type="button" className="press" aria-label={project} onClick={onOpen} />
        <span className="tile">
          <Icon name="permission" />
        </span>
        <span className="words">
          <strong>
            {project}
            {place && <span className="tag">{place}</span>}
          </strong>
          <span>{wants}</span>
        </span>
        <Answers request={request} />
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
export function RequestDetail({ request }: { request: Request }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const place = usePlace(request);
  const { project, folder, tool, file, text, whole, at } = request;
  const time = clockTime(new Date(at), language, hour12);
  return (
    <section className="card request-detail" data-tone="warning">
      <header>
        <Icon name="permission" />
        <strong>{t("claude.event.wants", { project })}</strong>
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
        <Answers request={request} />
      </footer>
    </section>
  );
}
