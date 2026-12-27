import { useEffect, useState, type ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { LIKED, SERVICES, type ServiceName } from "../../music/services.ts";
import { REDIRECT, isClient } from "../../music/spotify.ts";
import { act, askService, askSpotify, askYouTube, useMusic, useServices, useSpotify, useYouTube } from "../../music/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { ScreenHead } from "./parts.tsx";
import { Waiting, useReconnect } from "./ServiceViews.tsx";

function Row({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="setting">
      <span>{title}</span>
      <small>{detail}</small>
      {children}
    </div>
  );
}

/** A service: whose account it is, what shows of it, and what can be done with it. */
function ServiceRow({ name, onConnect, onChoose }: { name: ServiceName; onConnect: () => void; onChoose: () => void }) {
  useLanguage();
  const { link, account, chosen } = useServices()[name];
  const reconnect = useReconnect(name);
  const liked = chosen.includes(LIKED);
  const lists = t(liked ? "music.chosenWithLiked" : "music.chosen", { count: chosen.length - (liked ? 1 : 0) });
  const said = {
    off: t("music.notConnected"),
    waiting: t(`music.waiting.${name}`),
    on: account ? t("music.accountAndLists", { name: account, lists }) : lists,
    ended: t("music.ended"),
  };
  const leave = () => (name === "spotify" ? askSpotify({ do: "disconnect" }) : askYouTube({ do: "sign-out" }));
  const buttons = {
    off: <Button onClick={onConnect}>{t("music.connectShort")}</Button>,
    waiting: <Button onClick={() => askService(name, { do: "cancel" })}>{t("music.connect.cancel")}</Button>,
    on: (
      <>
        <Button onClick={onChoose}>{t("music.playlists")}</Button>
        <Button onClick={leave}>{t(name === "spotify" ? "music.disconnect" : "music.signOut")}</Button>
      </>
    ),
    ended: <Button onClick={reconnect}>{t("music.reconnect")}</Button>,
  };
  return (
    <Row title={t(`music.${name}`)} detail={said[link]}>
      <span>{buttons[link]}</span>
    </Row>
  );
}

interface Props {
  onBack: () => void;
  onConnect: (name: ServiceName) => void;
  onChoose: (name: ServiceName) => void;
}

export function MusicSettings({ onBack, onConnect, onChoose }: Props) {
  useLanguage();
  const { choices } = useMusic();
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
        {SERVICES.map((name) => (
          <ServiceRow key={name} name={name} onConnect={() => onConnect(name)} onChoose={() => onChoose(name)} />
        ))}
      </div>
    </>
  );
}

/** The steps to a service, and beside them the wait while the user is on its page. That stays until the tab moves on. */
function Steps({ name, children }: { name: ServiceName; children: ReactNode }) {
  const { link } = useServices()[name];
  const waits = link === "waiting" || link === "on";
  return (
    <Swap id={waits ? "waiting" : "steps"} place={waits ? 1 : 0}>
      <div className="screen">{waits ? <Waiting name={name} /> : children}</div>
    </Swap>
  );
}

const ABOUT = ["plays", "opens", "unofficial"] as const;

/** What the island's own player is, before the user signs in to YouTube Music. */
export function SignIn({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  useLanguage();
  const { link } = useYouTube();
  useEffect(() => {
    if (link === "on") onDone();
  }, [link, onDone]);
  return (
    <Steps name="youtube">
      <ScreenHead title={t("music.signIn.title")} onBack={onBack} />
      <div className="rows">
        {ABOUT.map((one) => (
          <Row key={one} title={t(`music.signIn.${one}`)} detail={t(`music.signIn.${one}Detail`)} />
        ))}
      </div>
      <footer>
        <span>{t("music.signIn.privacy")}</span>
        <Button primary onClick={() => askYouTube({ do: "sign-in" })}>
          {t("music.signIn.go")}
        </Button>
      </footer>
    </Steps>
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
    <Steps name="spotify">
      <ScreenHead title={t("music.connect.title")} onBack={onBack}>
        {t("music.connect.premium")}
      </ScreenHead>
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
    </Steps>
  );
}
