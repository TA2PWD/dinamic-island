import { useEffect, useState } from "react";
import { reachedOf, toneOf, usedOf } from "../../claude/state.ts";
import { act, useClaude } from "../../claude/store.ts";
import { resetsText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Empty } from "./Empty.tsx";

const SHOWN = 4;

function Bar({ percent }: { percent: number }) {
  return (
    <div className="bar" data-tone={toneOf(percent)}>
      <i style={{ width: `${Math.min(100, percent)}%` }} />
    </div>
  );
}

/** The usage limit, and how full the context of each session is. A limit that is reached takes their place. */
export function Usage() {
  useLanguage();
  const { hour12 } = useSettings();
  const { limits, contexts, choices } = useClaude();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const reached = reachedOf(limits, now);
  if (reached) {
    const { resets } = reached;
    const detail = resets === null ? t("claude.limit.unknown") : t(choices.renewed ? "claude.limit.detail" : "claude.limit.quiet", { resets: resetsText(resets, now, hour12) });
    return (
      <Empty icon="context" tone="warning" title={t("claude.limit.title")} detail={detail}>
        {resets !== null && <SwitchRow label={t("claude.limit.tell")} on={choices.renewed} onChange={(renewed) => act({ do: "choose", choices: { ...choices, renewed } })} />}
      </Empty>
    );
  }
  const hours = limits.five_hour && usedOf(limits.five_hour, now);
  const week = limits.seven_day && usedOf(limits.seven_day, now);
  return (
    <div className="usage">
      <section className="card">
        <small>{t("claude.usage.limit")}</small>
        {hours && (
          <>
            <div className="amount">
              <strong>{t("battery.percent", { percent: hours.percent })}</strong>
              <small>{t("claude.usage.window")}</small>
            </div>
            <Bar percent={hours.percent} />
            {hours.resets !== null && <span>{resetsText(hours.resets, now, hour12)}</span>}
          </>
        )}
        {week && (
          <>
            <small>{t("claude.usage.week", { percent: week.percent })}</small>
            <Bar percent={week.percent} />
          </>
        )}
        {!hours && !week && (
          <>
            <strong>{t("claude.usage.none")}</strong>
            <small>{t("claude.usage.noneDetail")}</small>
          </>
        )}
      </section>
      <section className="card">
        <small>{t("claude.usage.contexts")}</small>
        {contexts.slice(0, SHOWN).map(({ session, project, percent }) => (
          <div className="context" key={session}>
            <strong>{project}</strong>
            <small>{t("battery.percent", { percent: Math.round(percent) })}</small>
            <Bar percent={percent} />
          </div>
        ))}
        {!contexts.length && <small>{t("claude.usage.noContexts")}</small>}
      </section>
    </div>
  );
}
