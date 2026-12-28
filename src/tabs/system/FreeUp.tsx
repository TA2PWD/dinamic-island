import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { chosenOf, oldOf, type Chosen, type Space } from "../../system/state.ts";
import { act, useSystem } from "../../system/store.ts";
import { room } from "../../system/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Countdown } from "../../ui/Countdown.tsx";
import { Back } from "./Back.tsx";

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

  function result(): string {
    if (freeing) return t("system.free.deleting");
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
        <Button primary icon="bin" className="button counted" disabled={isBusy || scanning || !bytes} onClick={start}>
          {wanted === null ? label : <Countdown from={wanted} to={isDone ? (freed?.left ?? 0) : Math.max(0, wanted - gone)} ends={isDone} onEnd={() => setWanted(null)} say={say} />}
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
          <span key={news ? "news" : "says"} data-news={news ? "" : undefined}>
            {result()}
          </span>
        </dd>
      </dl>
    </>
  );
}
