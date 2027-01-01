import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CLAUDE } from "../../assets/theme/island.ts";
import { reachedOf, toneOf, usedOf } from "../../claude/state.ts";
import { act, useClaude } from "../../claude/store.ts";
import { resetsText } from "../../claude/text.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useSettings } from "../../settings.ts";
import { Digits } from "../../ui/Digits.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { SwitchRow } from "../../ui/Switch.tsx";
import { Empty } from "./Empty.tsx";
import { Joined } from "./Joined.tsx";

const SHOWN = 4;

/** It fills when it comes, the one `at` the top first. */
function Bar({ percent, at }: { percent: number; at: number }) {
  const isQuiet = useQuiet();
  const full = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (isStill() || isQuiet()) return;
    const { ms, waitMs, nextMs } = CLAUDE.fill;
    full.current?.animate([{ width: "0%", offset: 0 }], { duration: ms, delay: waitMs + at * nextMs, easing: curve("--motion-claude-curve"), fill: "backwards" });
  }, []);
  return (
    <div className="bar" data-tone={toneOf(percent)}>
      <i ref={full} style={{ width: `${Math.min(100, percent)}%` }} />
    </div>
  );
}

function Percent({ percent }: { percent: number }) {
  useLanguage();
  return <Digits text={t("battery.percent", { percent: Math.round(percent) })} timing={CLAUDE.digits} fromEnd isQuiet={useQuiet()} />;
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
      <Joined isOne>
        <Empty icon="context" tone="warning" title={t("claude.limit.title")} detail={detail}>
          {resets !== null && <SwitchRow label={t("claude.limit.tell")} on={choices.renewed} onChange={(renewed) => act({ do: "choose", choices: { ...choices, renewed } })} />}
        </Empty>
      </Joined>
    );
  }
  const hours = limits.five_hour && usedOf(limits.five_hour, now);
  const week = limits.seven_day && usedOf(limits.seven_day, now);
  return (
    <Joined isOne={false}>
      <div className="usage">
        <section className="card">
          <small>{t("claude.usage.limit")}</small>
          {hours && (
            <>
              <div className="amount">
                <Percent percent={hours.percent} />
                <small>{t("claude.usage.window")}</small>
              </div>
              <Bar percent={hours.percent} at={0} />
              {hours.resets !== null && <span>{resetsText(hours.resets, now, hour12)}</span>}
            </>
          )}
          {week && (
            <>
              <small>{t("claude.usage.week", { percent: week.percent })}</small>
              <Bar percent={week.percent} at={1} />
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
          {contexts.slice(0, SHOWN).map(({ session, project, percent }, at) => (
            <div className="context" key={session}>
              <strong>{project}</strong>
              <small>
                <Percent percent={percent} />
              </small>
              <Bar percent={percent} at={at} />
            </div>
          ))}
          {!contexts.length && <small>{t("claude.usage.noContexts")}</small>}
        </section>
      </div>
    </Joined>
  );
}
