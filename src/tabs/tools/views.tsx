import { useEffect, useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { CopyButton, Head, ResultRow, useCopied } from "./Card.tsx";
import { claimsOf, fromBase64, fromUrl, isKnown, localIso, readJwt, readTime, toBase64, toUrl, utcIso, type Asked, type Type } from "./read.ts";
import { awaySaid, countSaid, dateSaid, shortDateSaid } from "./said.ts";

/** The user said what the text is, and it is not. */
export function Misfit({ type }: { type: Type }) {
  useLanguage();
  return (
    <div className="card">
      <Head title={t("tools.misfit", { name: t(`tools.types.${type}`) })} error />
      <p className="under">{t("tools.misfitDetail")}</p>
    </div>
  );
}

/** A tool opened from its card, before there is a text. */
export function Start({ asked, onPaste }: { asked: Asked; onPaste: () => void }) {
  useLanguage();
  const card = CARD_OF[asked];
  return (
    <div className="card">
      <Head title={t(`tools.cards.${card}.name`)} note={t(`tools.cards.${card}.does`)} />
      <div className="actions">
        <Button primary icon="copy" onClick={onPaste}>
          {t("tools.paste")}
        </Button>
      </div>
      <p className="hint">{t("tools.ready")}</p>
    </div>
  );
}
const CARD_OF = { json: "json", jwt: "jwt", link: "qr", time: "time", base64: "code", url: "code", code: "code", regex: "regex", text: "json" } as const;

/** What is in a token, and until when it is valid. */
export function JwtView({ text }: { text: string }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const now = useNow().getTime();
  const copying = useCopied();
  const jwt = readJwt(text);
  if (!jwt) return <Misfit type="jwt" />;
  const { expires } = jwt;
  const over = expires !== null && expires <= now;
  const title = expires === null ? t("tools.jwt.forever") : t(over ? "tools.jwt.expired" : "tools.jwt.expires", { when: awaySaid(expires, now) });
  return (
    <div className="card">
      <Head title={title} note={t("tools.jwt.unchecked")} error={over}>
        <CopyButton label={t("tools.jwt.copy")} text={() => JSON.stringify(jwt.claims, null, 2)} {...copying} />
      </Head>
      <div className="results">
        {claimsOf(jwt).map(({ name, time, text }) => (
          <ResultRow
            key={name}
            name={isKnown(name) ? t(`tools.jwt.claims.${name}`) : name}
            value={time === null ? text : shortDateSaid(time, now, language, hour12)}
            note={name === "exp" && time !== null ? awaySaid(time, now) : undefined}
            {...copying}
          />
        ))}
      </div>
    </div>
  );
}

/** The time now, renewed every second. */
function useSeconds(on: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}

/** A time in all its shapes; without a text the one now, which goes on. */
export function TimeView({ text, onPaste }: { text: string; onPaste: () => void }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const minute = useNow().getTime();
  const second = useSeconds(!text);
  const copying = useCopied();
  const ms = text ? readTime(text, true) : Math.floor(second / 1000) * 1000;
  if (ms === null) return <Misfit type="time" />;
  return (
    <div className="card">
      <Head title={dateSaid(ms, language, hour12)} note={text ? awaySaid(ms, minute) : t("tools.time.now")} rolls={text ? undefined : {}}>
        {!text && (
          <Button primary icon="copy" onClick={onPaste}>
            {t("tools.paste")}
          </Button>
        )}
      </Head>
      <div className="results">
        <ResultRow name={t("tools.time.local")} value={localIso(ms)} rolls={!text} {...copying} />
        <ResultRow name={t("tools.time.utc")} value={utcIso(ms)} rolls={!text} {...copying} />
        <ResultRow name={t("tools.time.seconds")} value={String(Math.floor(ms / 1000))} rolls={!text} {...copying} />
        <ResultRow name={t("tools.time.milliseconds")} value={String(ms)} rolls={!text} {...copying} />
      </div>
    </div>
  );
}

/** Encoded text is decoded, plain text is encoded; with `encode` in any case. */
export function CodedView({ text, type, encode }: { text: string; type: "base64" | "url"; encode: boolean }) {
  useLanguage();
  const copying = useCopied();
  const decoded = encode ? null : type === "url" ? fromUrl(text) : fromBase64(text);
  const plain = decoded ?? text;
  const base64 = decoded !== null && type === "base64" ? text.trim() : toBase64(plain);
  const url = decoded !== null && type === "url" ? text.trim() : toUrl(plain);
  return (
    <div className="card" data-spaced>
      <Head title={t(decoded === null ? "tools.code.encoded" : "tools.code.decoded")}>
        <CopyButton text={() => (decoded ?? (type === "url" ? url : base64))} {...copying} />
      </Head>
      <div className="results">
        <ResultRow name={t("tools.types.text")} value={plain} {...copying} />
        <ResultRow name={t("tools.types.base64")} value={base64} {...copying} />
        <ResultRow name={t("tools.types.url")} value={url} {...copying} />
      </div>
    </div>
  );
}

/** Nothing was recognised: the user says what to do. */
export function TextView({ text, onDo }: { text: string; onDo: (type: Type) => void }) {
  const language = useLanguage();
  const detail = countSaid("tools.ask.detail", [...text.trim()].length, language);
  return (
    <div className="card">
      <Head title={t("tools.ask.title")} note={detail} />
      <div className="actions">
        <Button icon="convert" onClick={() => onDo("url")}>
          {t("tools.ask.url")}
        </Button>
        <Button icon="qr" onClick={() => onDo("link")}>
          {t("tools.ask.qr")}
        </Button>
        <Button primary icon="convert" onClick={() => onDo("base64")}>
          {t("tools.ask.base64")}
        </Button>
      </div>
      <p className="hint">{t("tools.hint")}</p>
    </div>
  );
}
