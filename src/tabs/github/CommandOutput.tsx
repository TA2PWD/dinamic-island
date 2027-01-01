import { useEffect, useRef } from "react";
import { tookText, whenText } from "../../github/text.ts";
import { currentLanguage, t, useLanguage } from "../../i18n/index.ts";
import { clockAt } from "../../island/clock.ts";
import type { Running } from "../../repos/state.ts";
import { act, askRepo, useOutput } from "../../repos/store.ts";
import { endText, fromFirst, isAside, lineText, toneOfLine } from "../../repos/text.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { Words } from "../../ui/Words.tsx";
import { Back } from "./Back.tsx";
import { Ran } from "./LocalRepo.tsx";

const MINUTE = 60_000;

/** What a command writes, while it runs and after it has ended. */
export function CommandOutput({ run, onBack }: { run: Running; onBack: () => void }) {
  useLanguage();
  const { hour12 } = useSettings();
  const { id, path, project, folder, name, port, started, ended } = run;
  const read = useOutput(id);
  const lines = read && fromFirst(read);
  const place = [project, folder].filter(Boolean).join("/");

  const log = useRef<HTMLPreElement>(null);
  const last = lines?.at(-1);
  // Follows what is written, unless the user has scrolled up to read.
  const follows = useRef(true);
  useEffect(() => {
    if (follows.current) log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [lines?.length, last]);

  let foot = t("github.local.goesOn");
  if (ended) {
    const ms = ended.at - started;
    foot = t("github.local.ran", { took: ms < MINUTE ? tookText(ms) : whenText(ms), time: clockAt(new Date(ended.at), currentLanguage(), hour12) });
  }
  return (
    <>
      <Back title={lineText(run)} note={ended ? `${place}, ${endText(ended)}` : place} noteEnd={ended ? null : <Ran at={started} />} isError={ended !== null && ended.code !== 0} onBack={onBack}>
        {port !== null && (
          <Button icon="open" onClick={() => act({ do: "browse", id })}>
            {t("github.local.browse")}
          </Button>
        )}
        {ended ? (
          <Button primary icon="restart" onClick={() => void askRepo(path, { do: "start", folder, name })}>
            {t("github.local.again")}
          </Button>
        ) : (
          <Button primary icon="end" onClick={() => act({ do: "stop", id })}>
            {t("github.local.stop")}
          </Button>
        )}
      </Back>
      <section className="card output">
        <pre
          ref={log}
          onScroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => {
            follows.current = scrollTop + clientHeight >= scrollHeight - 4;
          }}
        >
          {lines?.map((line, i) => (
            <span key={i} data-tone={toneOfLine(line)} data-aside={isAside(line) || undefined}>
              {line}
              {"\n"}
            </span>
          ))}
          {lines && !lines.length && t("github.local.silent")}
        </pre>
        <small>
          <Words kind={ended ? "ended" : "goes"}>{foot}</Words>
        </small>
      </section>
    </>
  );
}
