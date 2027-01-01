import { SYSTEM } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { isForced, type App } from "../../system/state.ts";
import { act } from "../../system/store.ts";
import { briefText, lasted, size } from "../../system/text.ts";
import { Button } from "../../ui/Button.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { useWidth } from "../../ui/useWidth.ts";
import { Words } from "../../ui/Words.tsx";
import { Back } from "./Back.tsx";

/** One app: its processes, how long it has been open and where it lies. */
export function AppDetail({ app, onForce, onBack }: { app: App; onForce: () => void; onBack: () => void }) {
  useLanguage();
  const close = useWidth<HTMLButtonElement>(SYSTEM.width, useQuiet());
  return (
    <>
      <Back title={app.name} note={briefText(app)} onBack={onBack}>
        {app.closable && (
          <Button primary icon="close" ref={close} disabled={app.asked} onClick={() => (isForced(app) ? onForce() : act({ do: "close", app: app.id }))}>
            <Words kind={app.asked ? "closing" : "runs"}>{t(app.asked ? "system.apps.closing" : "system.apps.close")}</Words>
          </Button>
        )}
      </Back>
      <dl className="card facts">
        <dt>{t("system.app.processes")}</dt>
        <dd>{t("system.app.count", { count: app.processes, size: size(app.largest) })}</dd>
        <dt>{t("system.app.open")}</dt>
        <dd>{lasted(Date.now() - app.started)}</dd>
        <dt>{t("system.app.place")}</dt>
        <dd className="path" title={app.path ?? undefined}>
          {app.path?.replace(/\\[^\\]*$/, "") ?? t("system.app.unknown")}
        </dd>
      </dl>
    </>
  );
}
