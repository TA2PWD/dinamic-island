import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { TAILSCALE } from "../../assets/theme/island.ts";
import { age } from "../../events/describe.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { portOf, type Plan, type Server } from "../../tailscale/state.ts";
import { act, planShare, readServers, tryTo, useTailscale } from "../../tailscale/store.ts";
import { troubleText } from "../../tailscale/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { RowList } from "../../ui/RowList.tsx";
import { useGoesAlong, write } from "./moves.ts";
import { CopyButton, Fact, Head, Message } from "./parts.tsx";

/** So many servers have a button of their own; another port is typed. */
const MOST = 3;

/** Where a port is found. That of one that came to the list just now is written. */
function Address({ isNew, children }: { isNew: () => boolean; children: ReactNode }) {
  const line = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (isNew()) write(line.current!);
  }, []);
  return <span ref={line}>{children}</span>;
}

interface Props {
  /** The ports that the list showed last, by that of their address; `null` until there was one. */
  known: RefObject<ReadonlySet<number> | null>;
  onAdd: () => void;
}

/** The ports of this computer that others can reach. One shared in the form comes once the list is back. */
export function Shares({ known, onAdd }: Props) {
  useLanguage();
  const { shares, sharing, doing } = useTailscale();
  const isQuiet = useQuiet();
  const [late, setLate] = useState(() => shares.map(({ outside }) => outside).filter((outside) => known.current && !known.current.has(outside)));
  useLayoutEffect(() => {
    if (!late.length) return;
    if (isStill() || isQuiet()) return setLate([]);
    const timer = setTimeout(() => setLate([]), TAILSCALE.share.waitMs);
    return () => clearTimeout(timer);
  }, [late]);
  const note = useGoesAlong<HTMLElement>();
  /** Its first rows stand there. */
  const stands = useRef(false);
  useLayoutEffect(() => {
    known.current = new Set(shares.map(({ outside }) => outside));
    stands.current = true;
  });
  useLayoutEffect(() => () => void (stands.current = false), []);
  const isNew = () => stands.current && !isStill() && !isQuiet();
  if (!shares.length && sharing !== "yes") {
    const mayChange = sharing === "admin";
    return (
      <Message icon="share" title={t("tailscale.share.cannot")} detail={t(`tailscale.share.${sharing}`)}>
        {mayChange && (
          <Button icon="refresh" data-asks-text onClick={onAdd}>
            {t("tailscale.share.again")}
          </Button>
        )}
      </Message>
    );
  }
  if (!shares.length) {
    return (
      <Message icon="share" title={t("tailscale.share.none")} detail={t("tailscale.share.noneDetail")}>
        <Button primary icon="plus" data-asks-text onClick={onAdd}>
          {t("tailscale.share.add")}
        </Button>
      </Message>
    );
  }
  return (
    <div className="shares">
      <RowList name="shares" fromAbove fromNone>
        {shares.filter(({ outside }) => !late.includes(outside)).map(({ port, outside, address, funnel, project, since }) => (
          <ListRow
            key={outside}
            id={String(outside)}
            icon={funnel ? "exit" : "share"}
            tone={funnel ? "warning" : "info"}
            title={project ? t("tailscale.share.port", { port, project }) : String(port)}
            tag={t(funnel ? "tailscale.share.funnel" : "tailscale.share.serve")}
            detail={<Address isNew={isNew}>{t(funnel ? "tailscale.share.open" : "tailscale.share.tailnetOnly", { host: address.replace("https://", "") })}</Address>}
          >
            <span className="meta">{since !== null && age(Date.now() - since)}</span>
            <span className="actions">
              <Button icon="close" disabled={doing !== null} onClick={() => act({ do: "unshare", outside })}>
                {t("tailscale.share.stop")}
              </Button>
              <CopyButton primary text={address} />
            </span>
          </ListRow>
        ))}
      </RowList>
      <small className="under" ref={note}>{t("tailscale.share.note")}</small>
    </div>
  );
}

/** What the user chose to share. `typed`: a port no button stands for. */
export interface Choice {
  port: number | null;
  typed: string | null;
  funnel: boolean;
  /** What listens there, if that is known. */
  server: Server | null;
}

export const NO_CHOICE: Choice = { port: null, typed: null, funnel: false, server: null };

/** What sharing this would run, asked again whenever it changes; `null` when no address is free. */
function usePlan(port: number | null, funnel: boolean): Plan | null | undefined {
  const [found, setFound] = useState<{ port: number; funnel: boolean; plan: Plan | null }>();
  useEffect(() => {
    if (port === null) return;
    let stays = true;
    planShare(port, funnel)
      .then((plan) => stays && setFound({ port, funnel, plan }))
      .catch(console.error);
    return () => void (stays = false);
  }, [port, funnel]);
  return found?.port === port && found.funnel === funnel ? found.plan : undefined;
}

interface FormProps {
  start: Choice;
  /** It goes to the internet, which is asked once more. */
  onFunnel: (choice: Choice) => void;
  onDone: () => void;
  onBack: () => void;
}

/** Which port is shared, and with whom. */
export function PortForm({ start, onFunnel, onDone, onBack }: FormProps) {
  useLanguage();
  const { doing, trouble } = useTailscale();
  const [servers, setServers] = useState<Server[] | null>(null);
  const [choice, setChoice] = useState(start);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    readServers()
      .then((all) => {
        setServers(all);
        // The first one is chosen from the start; without any, a port is typed.
        setChoice((now) => (now.port === null && now.typed === null ? (all.length ? { ...now, port: all[0].port, server: all[0] } : { ...now, typed: "" }) : now));
      })
      .catch(console.error);
  }, []);
  const { port, typed, funnel } = choice;
  const plan = usePlan(port, funnel);
  const choose = (next: Partial<Choice>) => {
    setChoice({ ...choice, ...next });
    setFailed(false);
  };
  const share = async () => {
    if (port === null || !plan) return;
    if (funnel) return onFunnel(choice);
    if (await tryTo({ do: "share", port, funnel, project: choice.server?.project ?? null })) onDone();
    else setFailed(true);
  };

  let note = t("tailscale.port.warning");
  if (plan === null) note = t("tailscale.port.full");
  if (failed) note = trouble ? troubleText(trouble) : t("tailscale.trouble.share");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void share();
      }}
    >
      <Head title={t("tailscale.port.title")} onBack={onBack}>
        <Button primary type="submit" icon="share" disabled={!plan || doing !== null}>
          {t("tailscale.port.button")}
        </Button>
      </Head>
      <div className="card port">
        <div className="choice">
          <strong>{t("tailscale.port.port")}</strong>
          {servers?.slice(0, MOST).map((server) => (
            <Button key={server.port} aria-pressed={typed === null && port === server.port} onClick={() => choose({ port: server.port, typed: null, server })}>
              {t("tailscale.port.server", { port: server.port, name: server.name })}
            </Button>
          ))}
          {typed === null ? (
            <Button aria-pressed={false} data-asks-text onClick={() => choose({ port: null, typed: "", server: null })}>
              {t("tailscale.port.other")}
            </Button>
          ) : (
            <input
              autoFocus
              value={typed}
              inputMode="numeric"
              maxLength={5}
              placeholder={t("tailscale.port.typed")}
              aria-label={t("tailscale.port.typed")}
              onChange={({ target }) => {
                const port = portOf(target.value);
                choose({ typed: target.value, port, server: servers?.find((server) => server.port === port) ?? null });
              }}
            />
          )}
        </div>
        <div className="choice">
          <strong>{t("tailscale.port.whom")}</strong>
          <Button aria-pressed={!funnel} onClick={() => choose({ funnel: false })}>
            {t("tailscale.port.tailnet")}
          </Button>
          <Button aria-pressed={funnel} onClick={() => choose({ funnel: true })}>
            {t("tailscale.port.internet")}
          </Button>
        </div>
        <small>{plan && t("tailscale.port.address", { address: plan.address })}</small>
        <code>{plan?.command}</code>
        <p className="aside" data-tone={failed || plan === null ? "error" : "warning"} role="status">
          <Icon name="exit" />
          <span>{note}</span>
        </p>
      </div>
    </form>
  );
}

/** Before a port is open to everyone: all that will be done, in full. */
export function FunnelAsk({ choice, onDone, onBack }: { choice: Choice; onDone: () => void; onBack: () => void }) {
  useLanguage();
  const { doing, trouble } = useTailscale();
  const [failed, setFailed] = useState(false);
  const { port, server } = choice;
  const plan = usePlan(port, true);
  const open = async () => {
    if (port === null) return;
    if (await tryTo({ do: "share", port, funnel: true, project: server?.project ?? null })) onDone();
    else setFailed(true);
  };
  return (
    <>
      <Head title={t("tailscale.funnel.title")} detail={server ? t("tailscale.port.server", { port: server.port, name: server.name }) : String(port)} onBack={onBack}>
        <Button onClick={onBack}>{t("tailscale.funnel.cancel")}</Button>
        <Button primary icon="exit" disabled={!plan || doing !== null} onClick={() => void open()}>
          {t("tailscale.funnel.button")}
        </Button>
      </Head>
      <div className="card funnel">
        <p className="aside" data-tone="warning">
          <Icon name="exit" />
          <span>{t("tailscale.funnel.warning")}</span>
        </p>
        <dl>
          <Fact name={t("tailscale.funnel.address")}>{plan?.address}</Fact>
          <Fact name={t("tailscale.funnel.command")}>
            <code>{plan?.command}</code>
          </Fact>
        </dl>
        <small data-tone={failed ? "error" : undefined} role="status">
          {failed ? (trouble ? troubleText(trouble) : t("tailscale.trouble.share")) : t("tailscale.funnel.undo")}
        </small>
      </div>
    </>
  );
}
