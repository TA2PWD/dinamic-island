import { useState } from "react";
import { SYSTEM } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { chosenOf, oldOf, type Chosen, type Space } from "../../system/state.ts";
import { act, useSystem } from "../../system/store.ts";
import { room } from "../../system/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Countdown } from "../../ui/Countdown.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { useComes } from "../../ui/useComes.ts";
import { useWidth } from "../../ui/useWidth.ts";
import { Words } from "../../ui/Words.tsx";
import { Back } from "./Back.tsx";

/** The longest of what it says while it counts down: the button is as wide as that from the start. */
const longest = (say: (size: number) => string, from: number) => Array.from({ length: 40 }, (_, i) => say((from * i) / 40)).reduce((long, text) => (text.length > long.length ? text : long), say(from));

/** What is deleted, and what follows from it, before it is done. */
export function FreeUp({ space, onBack }: { space: Space; onBack: () => void }) {
  useLanguage();
  const { freeing, gone, freed, scanning } = useSystem();
  const [chosen, setChosen] = useState<Chosen>({ modules: true, temp: false, bin: false, all: false });
  /** Something was chosen since the last time it deleted. */
  const [told, setTold] = useState(freed);
  /** What the button said as it was pressed, until it has counted down; `begun`: the deleting has. */
  const [wanted, setWanted] = useState<number | null>(null);
  const [begun, setBegun] = useState(false);
  if (freeing && !begun) setBegun(true);
  const bytes = chosenOf(space, chosen);
  const choose = (change: Partial<Chosen>) => {
    setTold(freed);
    setChosen({ ...chosen, ...change });
  };
  const start = () => {
    setWanted(bytes);
    setBegun(false);
    act({ do: "free", ...chosen });
  };
  const { modules, temp, bin, all } = chosen;
  const isDone = begun && !freeing;
  const isBusy = freeing || wanted !== null;
  const news = !freeing && freed !== told ? freed : null;

  const isQuiet = useQuiet();
  const button = useWidth<HTMLButtonElement>(SYSTEM.width, isQuiet);
  // It counts down from what it says already; only at the end other words come.
  const words = useComes<HTMLSpanElement>(SYSTEM.words, () => isQuiet() || wanted !== null);
  const tick = useComes<HTMLSpanElement>(SYSTEM.tick, isQuiet);

  function result(): string {
    if (freeing) return t("system.free.deleting");
    if (scanning) return t("system.free.refreshing");
    if (news) return news.left ? t("system.free.left", { size: room(news.bytes), left: room(news.left) }) : t("system.free.freed", { size: room(news.bytes) });
    if (modules && !space.projects.length && !temp && !bin) return t("system.free.noProjects");
    if (modules) return t("system.free.install");
    if (temp) return t("system.free.gone");
    return t(bin ? "system.free.binGone" : "system.free.unchosen");
  }

  const say = (size: number) => t("system.free.delete", { size: room(size) });
  const label = bytes ? say(bytes) : t("system.free.nothing");
  const projects = modules ? (all ? space.projects : oldOf(space)) : [];
  return (
    <>
      <Back title={t("system.free.title")} onBack={onBack}>
        <Button primary icon="bin" className="button counted" ref={button} data-counts={wanted !== null || undefined} disabled={isBusy || scanning || !bytes} onClick={start}>
          <span className="label" key={wanted === null ? "says" : "counts"} ref={words}>
            {wanted === null ? (
              <Digits text={label} timing={SYSTEM.digits} fromEnd isQuiet={isQuiet} />
            ) : (
              <>
                <Countdown
                  from={wanted}
                  to={isDone ? (freed?.left ?? 0) : Math.max(0, wanted - gone)}
                  ends={isDone}
                  onEnd={() => setWanted(null)}
                  onStep={(left) => button.current?.style.setProperty("--done", String(1 - left / wanted))}
                  say={say}
                />
                <span className="widest" aria-hidden>
                  {longest(say, wanted)}
                </span>
              </>
            )}
          </span>
        </Button>
      </Back>
      <dl className="card choices" inert={isBusy}>
        <dt>{t("system.free.what")}</dt>
        <dd>
          <Button aria-pressed={modules} onClick={() => choose({ modules: !modules })}>
            {t("system.free.modules")}
          </Button>
          <Button aria-pressed={temp} onClick={() => choose({ temp: !temp })}>
            {t("system.disk.temp")}
          </Button>
          <Button aria-pressed={bin} onClick={() => choose({ bin: !bin })}>
            {t("system.disk.bin")}
          </Button>
        </dd>
        <dt>{t("system.free.projects")}</dt>
        <dd>
          <Button aria-pressed={!all} disabled={!modules} onClick={() => choose({ all: false })}>
            {t("system.free.old")}
          </Button>
          <Button aria-pressed={all} disabled={!modules} onClick={() => choose({ all: true })}>
            {t("system.free.all")}
          </Button>
        </dd>
        <dt>{t("system.free.result")}</dt>
        <dd className="result" role="status" title={projects.map(({ name }) => name).join(", ")}>
          {news && (
            <span className="tick" ref={tick}>
              <Icon name="check" />
            </span>
          )}
          <Words kind={result()} timing={news ? SYSTEM.news : undefined}>
            {result()}
          </Words>
        </dd>
      </dl>
    </>
  );
}
