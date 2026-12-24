import { useEffect, useState, type ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { LIKED, REDIRECT, isClient } from "../../music/spotify.ts";
import { act, askSpotify, useMusic, useSpotify } from "../../music/store.ts";
import { Button } from "../../ui/Button.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { ScreenHead } from "./parts.tsx";
import { Waiting } from "./SpotifyViews.tsx";

function Row({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <div className="setting">
      <span>{title}</span>
      <small>{detail}</small>
      {children}
    </div>
  );
}

interface Props {
  onBack: () => void;
  onConnect: () => void;
  onChoose: () => void;
}

export function MusicSettings({ onBack, onConnect, onChoose }: Props) {
  useLanguage();
  const { choices } = useMusic();
  const { link, account, client, chosen } = useSpotify();
  const liked = chosen.includes(LIKED);
  const said = {
    off: t("music.notConnected"),
    waiting: t("music.connect.waiting"),
    on: t("music.account", { name: account ?? "" }),
    ended: t("music.ended"),
  };
  const button = {
    off: <Button onClick={onConnect}>{t("music.connectShort")}</Button>,
    waiting: <Button onClick={() => askSpotify({ do: "cancel" })}>{t("music.connect.cancel")}</Button>,
    on: <Button onClick={() => askSpotify({ do: "disconnect" })}>{t("music.disconnect")}</Button>,
    ended: <Button onClick={() => askSpotify({ do: "connect", client })}>{t("music.reconnect")}</Button>,
  };
  return (
    <>
      <ScreenHead title={t("music.settings")} onBack={onBack} />
      <div className="rows">
        <SwitchRow
          label={t("music.getLyrics")}
          note={t("music.getLyricsDetail")}
          on={choices.lyrics}
          onChange={(lyrics) => act({ do: "choose", choices: { ...choices, lyrics } })}
        />
        <SwitchRow
          label={t("music.glow")}
          note={t("music.glowDetail")}
          on={choices.glow}
          onChange={(glow) => act({ do: "choose", choices: { ...choices, glow } })}
        />
        <Row title={t("music.spotify")} detail={said[link]}>
          {button[link]}
        </Row>
        {link === "on" ? (
          <Row
            title={t("music.playlists")}
            detail={t(liked ? "music.chosenWithLiked" : "music.chosen", { count: chosen.length - (liked ? 1 : 0) })}
          >
            <Button onClick={onChoose}>{t("music.change")}</Button>
          </Row>
        ) : null}
      </div>
    </>
  );
}

const COPIED_MS = 2000;

/** The three steps to an app of the user's own, whose client ID the island uses. */
export function Connect({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  useLanguage();
  const { client: known, link, problem } = useSpotify();
  const [client, setClient] = useState(known);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (link === "on") onDone();
  }, [link, onDone]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <>
      <ScreenHead title={t("music.connect.title")} onBack={onBack}>
        {t("music.connect.premium")}
      </ScreenHead>
      {link === "waiting" ? (
        <Waiting />
      ) : (
        <form
          className="steps"
          onSubmit={(event) => {
            event.preventDefault();
            if (isClient(client)) askSpotify({ do: "connect", client: client.trim() });
          }}
        >
          <div className="setting">
            <b>1</b>
            <span>{t("music.connect.app")}</span>
            <Button onClick={() => askSpotify({ do: "open-dashboard" })}>{t("music.connect.openPage")}</Button>
          </div>
          <div className="setting">
            <b>2</b>
            <span>{t("music.connect.address")}</span>
            <code>{REDIRECT}</code>
            <Button
              onClick={() => {
                askSpotify({ do: "copy-address" });
                setCopied(true);
              }}
            >
              {t(copied ? "music.connect.copied" : "music.connect.copy")}
            </Button>
          </div>
          <label className="setting">
            <b>3</b>
            <span>{t("music.connect.client")}</span>
            <input
              value={client}
              aria-label={t("music.connect.clientField")}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => setClient(event.target.value)}
            />
          </label>
          <footer>
            {problem ? <span data-tone="error">{t(`music.problem.${problem}`)}</span> : <span>{t("music.connect.privacy")}</span>}
            <Button primary type="submit" disabled={!isClient(client)}>
              {t("music.connect.go")}
            </Button>
          </footer>
        </form>
      )}
    </>
  );
}
