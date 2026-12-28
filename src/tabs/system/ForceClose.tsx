import { t, useLanguage } from "../../i18n/index.ts";
import type { App } from "../../system/state.ts";
import { act } from "../../system/store.ts";
import { troubleText } from "../../system/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Back } from "./Back.tsx";

/** Asks before an app is ended at once. Going back means to wait. */
export function ForceClose({ app, onBack }: { app: App; onBack: () => void }) {
  useLanguage();
  const isWaiting = app.frozen !== null || app.stayed;
  const leave = () => {
    if (isWaiting) act({ do: "wait", app: app.id });
    onBack();
  };
  return (
    <>
      <Back title={app.name} note={troubleText(app, Date.now())} isError={isWaiting} onBack={leave}>
        {app.closable && (
          <Button
            primary
            icon="close"
            onClick={() => {
              act({ do: "end", app: app.id });
              onBack();
            }}
          >
            {t("system.force.end")}
          </Button>
        )}
      </Back>
      <dl className="card facts" data-wide>
        <dt>{t("system.force.caution")}</dt>
        <dd>{t("system.force.lost")}</dd>
        {isWaiting && <dt>{t("system.force.wait")}</dt>}
        {isWaiting && <dd>{t(app.frozen !== null ? "system.force.waitFrozen" : "system.force.waitStayed")}</dd>}
      </dl>
    </>
  );
}
