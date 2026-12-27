import { shortFolder, type Session } from "../../claude/state.ts";
import { act, useClaude } from "../../claude/store.ts";
import { agoText, placeText, sinceText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Button } from "../../ui/Button.tsx";
import { Back } from "./Back.tsx";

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
  return (
    <>
      <Back title={project} note={isDone ? is : placeText(place)} onBack={onBack}>
        <Button primary icon={place} onClick={() => act({ do: "go", session: id })}>
          {t(`claude.goTo.${place}`)}
        </Button>
      </Back>
      {isDone ? (
        <section className="card said">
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
        <div className="halves">
          <section className="card">
            <dl className="facts">
              <dt>{t("claude.detail.state")}</dt>
              <dd data-tone={tone}>{is}</dd>
              <dt>{t("claude.detail.model")}</dt>
              <dd>{model ?? t("claude.detail.unknown")}</dd>
              <dt>{t("claude.detail.folder")}</dt>
              <dd title={folder}>{shortFolder(folder)}</dd>
              <dt>{t("claude.detail.context")}</dt>
              <dd>{context ? t("battery.percent", { percent: Math.round(context.percent) }) : t("claude.detail.unknown")}</dd>
              <dt>{t("claude.detail.agents")}</dt>
              <dd>{agents ? t("claude.detail.running", { count: agents }) : t("claude.detail.none")}</dd>
            </dl>
          </section>
          <section className="card">
            <h3>{t("claude.detail.tools")}</h3>
            {tools.length ? (
              <dl className="tools">
                {tools.map(({ tool, target }, at) => (
                  <div key={tools.length - at}>
                    <dt data-tone="notification">{tool}</dt>
                    <dd title={target}>{target}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <small>{t("claude.detail.noTools")}</small>
            )}
          </section>
        </div>
      )}
    </>
  );
}
