import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TOOLS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { act, codeOf, copyCode, localAddress, saveCode, type Code } from "../../tools/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Face } from "../../ui/Doing.tsx";
import { isStill } from "../../ui/motion.ts";
import { Words } from "../../ui/Words.tsx";
import { Head, useCopied } from "./Card.tsx";
import { bytesOf, isLink, LONGEST_CODE, reachOf, withAddress } from "./read.ts";
import { ringsOf } from "./rings.ts";
import { Roll } from "./Roll.tsx";
import { numberSaid } from "./said.ts";

/** The empty rim that a reader needs, in squares. */
const RIM = 4;

/** The dark squares, which come from the middle outwards. */
function Squares({ code }: { code: Code }) {
  const rings = useMemo(() => ringsOf(code, TOOLS.rings), [code]);
  const all = useRef<SVGGElement>(null);
  const [begun] = useState(() => performance.now());
  const [whole, setWhole] = useState(isStill);
  useLayoutEffect(() => {
    const left = begun + TOOLS.rings * TOOLS.ringMs + TOOLS.squareMs - performance.now();
    // Hidden in the middle of it, they do not come a second time.
    if (isStill() || left <= 0) return setWhole(true);
    [...(all.current?.children ?? [])].forEach((ring, i) => ring.animate({ opacity: [0, 1] }, { duration: TOOLS.squareMs, delay: i * TOOLS.ringMs, easing: "ease-out", fill: "backwards" }));
    const timer = setTimeout(() => setWhole(true), left);
    return () => clearTimeout(timer);
  }, [begun]);
  return <g ref={all}>{whole ? <path d={code.path} /> : rings.map((d, i) => <path key={i} d={d} />)}</g>;
}

/** What the code of a text says, and its remark. `null` until the address of this computer is known. */
function useTarget(text: string): { target: string; note: string } | null {
  const reach = reachOf(text);
  const [address, setAddress] = useState<string | null | undefined>();
  useEffect(() => {
    if (reach !== "own") return;
    let gone = false;
    localAddress()
      .catch(() => null)
      .then((found) => {
        if (!gone) setAddress(found);
      });
    return () => void (gone = true);
  }, [reach]);
  if (reach !== "own") return { target: text.trim(), note: reach === "near" ? t("tools.qr.near") : "" };
  if (address === undefined) return null;
  return address ? { target: withAddress(text, address), note: t("tools.qr.own") } : { target: text.trim(), note: t("tools.qr.offline") };
}

function QrCode({ target, note }: { target: string; note: string }) {
  useLanguage();
  const [code, setCode] = useState<Code | null>(null);
  const [saved, setSaved] = useState<boolean | null>(null);
  /** It was saved just now, and the button says so with a tick. */
  const [ticks, setTicks] = useState(false);
  const { copied, copy } = useCopied();
  useEffect(() => {
    if (!ticks) return;
    const timer = setTimeout(() => setTicks(false), TOOLS.savedMs);
    return () => {
      clearTimeout(timer);
      setTicks(false);
    };
  }, [ticks]);

  async function save() {
    const done = await saveCode(target);
    setSaved(done);
    setTicks(done);
  }
  useEffect(() => {
    let gone = false;
    codeOf(target)
      .then((made) => {
        if (!gone) setCode(made);
      })
      .catch(console.error);
    return () => void (gone = true);
  }, [target]);

  const said = saved === null ? note : t(saved ? "tools.qr.saved" : "tools.qr.notSaved");
  const side = (code?.size ?? 0) + 2 * RIM;
  return (
    <div className="card qr">
      <svg viewBox={`${-RIM} ${-RIM} ${side} ${side}`} role="img" aria-label={t("tools.qr.label")} shapeRendering="crispEdges">
        {code && <Squares code={code} />}
      </svg>
      <div>
        <strong>{t("tools.qr.title")}</strong>
        <code title={target}>{target}</code>
        <small role="status">
          <Words kind={said}>{said}</Words>
        </small>
        <div className="actions">
          <Button icon={<Face name={saved ? "folder" : "save"} doing={ticks ? "done" : "idle"} />} onClick={() => (saved ? act({ do: "show-saved" }) : void save())}>
            <Roll>{t(saved ? "tools.qr.show" : "tools.qr.save")}</Roll>
          </Button>
          <Button primary data-copied={copied.what && !copied.failed ? "" : undefined} icon={copied.what && !copied.failed ? "check" : "copy"} onClick={() => copy("code", copyCode(target))}>
            <Roll>{copied.what ? t(copied.failed ? "tools.notCopied" : "tools.copied") : t("tools.qr.copy")}</Roll>
          </Button>
        </div>
      </div>
    </div>
  );
}

/** A link, or another text, to be read by a phone. */
export function QrView({ text }: { text: string }) {
  const language = useLanguage();
  const found = useTarget(text);
  if (!found) return <div className="card" />;
  const size = bytesOf(found.target);
  if (size > LONGEST_CODE) {
    return (
      <div className="card">
        <Head title={t("tools.qr.tooLong")} note={t("tools.qr.size", { size: numberSaid(size, language), most: LONGEST_CODE })} />
        <p className="under">{t(isLink(text) ? "tools.qr.tooLongLink" : "tools.qr.tooLongText")}</p>
      </div>
    );
  }
  return <QrCode key={found.target} {...found} />;
}
