import { shortFolder, type Session } from "../../claude/state.ts";
import { act, useClaude } from "../../claude/store.ts";
import { agoText, placeText, sinceText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import { Words } from "../../ui/Words.tsx";
import { Back } from "./Back.tsx";
import { Joined } from "./Joined.tsx";
import { Tools } from "./Tools.tsx";

/** While it works: what it is, and its last tools. Once it is done: what it said and changed. */
export function SessionDetail({ session, onBack }: { session: Session; onBack: () => void }) {
  const language = useLanguage();
  const now = useNow().getTime();
  const { contexts } = useClaude();
  const { id, project, folder, place, state, since, model, agents, tools, message, files } = session;
  const isDone = state === "done" && (message !== null || files.length > 0);
  const inSentence = (text: string) => text.toLocaleLowerCase(language);
  const context = contexts.find((one) => one.session === id);
  const is = t("claude.detail.is", { state: inSentence(t(`claude.state.${state}`)), since: isDone ? agoText(now - since) : sinceText(session, now) });
  const tone = ({ waiting: "warning", running: "notification", done: undefined, idle: undefined } as const)[state];
  const modelText = model ?? t("claude.detail.unknown");
  const contextText = context ? t("battery.percent", { percent: Math.round(context.percent) }) : t("claude.detail.unknown");
  const agentsText = agents ? t("claude.detail.running", { count: agents }) : t("claude.detail.none");
  return (
    <>
      <Back title={project} note={isDone ? is : placeText(place)} kind={isDone ? "done" : place} onBack={onBack}>
        <Button primary icon={place} onClick={() => act({ do: "go", session: id })}>
          {t(`claude.goTo.${place}`)}
        </Button>
      </Back>
      <Joined isOne={isDone}>
        {isDone ? (
          <section key="done" className="card said">
            {message !== null && (
              <>
                <h3>{t("claude.detail.message")}</h3>
                <p>{message}</p>
              </>
            )}
            {files.length > 0 && (
              <>
                <h3>{t("claude.detail.files")}</h3>
                {files.map((file) => (
                  <code key={file}>{file}</code>
                ))}
              </>
            )}
          </section>
        ) : (
          <div key="works" className="halves">
            <section className="card">
              <dl className="facts">
                <dt>{t("claude.detail.state")}</dt>
                <dd data-tone={tone}>
                  <Words kind={state}>{is}</Words>
                </dd>
                <dt>{t("claude.detail.model")}</dt>
                <dd>
                  <Words kind={modelText}>{modelText}</Words>
                </dd>
                <dt>{t("claude.detail.folder")}</dt>
                <dd title={folder}>{shortFolder(folder)}</dd>
                <dt>{t("claude.detail.context")}</dt>
                <dd>
                  <Words kind={contextText}>{contextText}</Words>
                </dd>
                <dt>{t("claude.detail.agents")}</dt>
                <dd>
                  <Words kind={agentsText}>{agentsText}</Words>
                </dd>
              </dl>
            </section>
            <section className="card">
              <h3>{t("claude.detail.tools")}</h3>
              <Tools tools={tools} />
            </section>
          </div>
        )}
      </Joined>
    </>
  );
}
