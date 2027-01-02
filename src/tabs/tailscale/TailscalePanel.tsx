import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SWAP, TAILSCALE, WORDS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Trouble } from "../../tailscale/state.ts";
import { act, useTailscale } from "../../tailscale/store.ts";
import { troubleText } from "../../tailscale/text.ts";
import { setTakesDrops, useWanted, type Wanted } from "../../tailscale/wanted.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { isStill } from "../../ui/motion.ts";
import { Quiet, useQuiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import { Switch } from "../../ui/Switch.tsx";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { AllDevices } from "./AllDevices.tsx";
import { DeviceInfo, KeyEnds, SshUser } from "./DeviceInfo.tsx";
import { Devices } from "./Devices.tsx";
import { ExitNodes } from "./ExitNodes.tsx";
import { connect } from "./moves.ts";
import { NotRunning } from "./NotRunning.tsx";
import { Send } from "./Send.tsx";
import { FunnelAsk, NO_CHOICE, PortForm, Shares, type Choice } from "./Shares.tsx";
import { Taildrop } from "./Taildrop.tsx";
import { AddAccount, Tailnets } from "./Tailnets.tsx";

const VIEWS = ["devices", "exit", "taildrop", "share"] as const;
type View = (typeof VIEWS)[number];

/** What lies over the views, one over the other. */
type Over = { is: "all" | "tailnets" | "add" | "key" } | { is: "device" | "user"; id: string } | { is: "port" | "funnel"; choice: Choice };

/** Where each screen stands beside the others. */
const PLACE: Record<Over["is"] | "views" | "not-running" | "send", number> = { "not-running": 0, views: 0, all: 1, tailnets: 1, port: 1, send: 1, device: 2, add: 2, funnel: 2, key: 2, user: 3 };
type Screen = keyof typeof PLACE;

/** The screens that say themselves what did not work on them. */
const SAYS_ITSELF = ["user", "add", "port", "funnel"];

/** What did not work, over the screen it was asked on. */
function Said({ trouble, onClose }: { trouble: Trouble | null; onClose: () => void }) {
  useLanguage();
  const bar = useComes<HTMLDivElement>(TAILSCALE.said, useQuiet());
  return (
    trouble && (
      <div className="trouble" data-tone="error" role="status" ref={bar}>
        <Icon name="issue" />
        <strong>{troubleText(trouble)}</strong>
        <IconButton icon="close" label={t("tailscale.trouble.close")} onClick={onClose} />
      </div>
    )
  );
}

export function TailscalePanel() {
  useLanguage();
  const { phase, doing, trouble, tailnet, own, devices, sharing, outbox } = useTailscale();
  const [view, setView] = useState<View>("devices");
  const [overs, setOvers] = useState<Over[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  /** The trouble that was put away; another one shows again. */
  const [closed, setClosed] = useState<string | null>(null);
  if (!trouble && closed !== null) setClosed(null);

  useEffect(() => {
    act({ do: "watch", on: true });
    return () => act({ do: "watch", on: false });
  }, []);

  const wanted = useWanted();
  const [followed, setFollowed] = useState<Wanted | null>(null);
  if (wanted !== followed) {
    setFollowed(wanted);
    if (wanted?.show === "key") setOvers([{ is: "key" }]);
    else if (wanted) {
      setView(wanted.show);
      setOvers([]);
    }
  }

  const open = (over: Over) => setOvers([...overs, over]);
  const back = () => setOvers(overs.slice(0, -1));
  const close = () => setOvers([]);
  const deviceOf = (id: string) => (own?.id === id ? own : devices.find((device) => device.id === id));
  const onUser = (id: string) => open({ is: "user", id });
  const onDetails = (id: string) => open({ is: "device", id });
  const onKey = () => open({ is: "key" });
  const onAdd = () => open({ is: "add" });
  const onPort = () => open({ is: "port", choice: NO_CHOICE });

  function screenOf(over: Over): ReactNode {
    switch (over.is) {
      case "all":
        return <AllDevices typed={typed} onType={setTyped} onDetails={onDetails} onUser={onUser} onBack={back} />;
      case "tailnets":
        return <Tailnets onAdd={onAdd} onBack={back} />;
      case "add":
        return <AddAccount onDone={close} onBack={back} />;
      case "key":
        return own && own.expires !== null ? <KeyEnds own={own} expires={own.expires} onBack={back} /> : null;
      case "port":
        return (
          <PortForm
            start={over.choice}
            // Back from the question, the same is chosen.
            onFunnel={(choice) => setOvers([...overs.slice(0, -1), { is: "port", choice }, { is: "funnel", choice }])}
            onDone={close}
            onBack={back}
          />
        );
      case "funnel":
        return <FunnelAsk choice={over.choice} onDone={close} onBack={back} />;
      case "device":
      case "user": {
        // It may have left the tailnet.
        const device = deviceOf(over.id);
        if (!device) return null;
        return over.is === "user" ? <SshUser device={device} onBack={back} /> : <DeviceInfo device={device} onUser={() => onUser(device.id)} onKey={onKey} onBack={back} />;
      }
    }
  }

  const isRunning = phase === "running" && doing !== "sign-in";
  const top = overs.at(-1);
  const isAccount = top?.is === "tailnets" || top?.is === "add";
  let id: Screen = "views";
  let screen: ReactNode = null;
  if (doing !== "sign-in" && isAccount) [id, screen] = [top.is, screenOf(top)];
  else if (!isRunning) [id, screen] = ["not-running", <NotRunning onAdd={onAdd} onTailnets={() => open({ is: "tailnets" })} />];
  else if (outbox) [id, screen] = ["send", <Send key={outbox.id} outbox={outbox} />];
  else if (top) {
    screen = screenOf(top);
    if (screen) id = top.is;
  }

  const takes = id === "views" && view === "taildrop";
  useEffect(() => setTakesDrops(takes), [takes]);

  const isQuiet = useJustShown();
  const lastExit = useRef<string | null>(undefined);
  const known = useRef<ReadonlySet<number>>(null);
  const [shown, setShown] = useState<{ now: Screen; before: Screen | null }>({ now: id, before: null });
  if (shown.now !== id) setShown({ now: id, before: shown.now });
  // Nobody asked for a connection that is lost: the two give way in their place. One that is there again opens the map.
  const turns = [id, shown.before].every((one) => one === "views" || one === "not-running");
  const connects = turns && id === "views" && view === "devices";
  const slides = connects ? { step: 0, timing: { ms: 0, outMs: TAILSCALE.connect.fadeMs } } : turns ? { step: WORDS.step, timing: WORDS } : { step: SWAP.step, timing: SWAP };
  const stage = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (id === "not-running") lastExit.current = undefined;
    if (connects && !isStill() && !isQuiet()) connect(stage.current!);
  }, [id]);

  const contents: Record<View, () => ReactNode> = {
    devices: () => <Devices chosen={chosen} lastExit={lastExit} onChoose={setChosen} onAll={() => (setTyped(""), open({ is: "all" }))} onDetails={onDetails} onUser={onUser} onKey={onKey} />,
    exit: () => <ExitNodes />,
    taildrop: () => <Taildrop />,
    share: () => <Shares known={known} onAdd={onPort} />,
  };
  const canAdd = view === "share";
  const said = trouble && troubleText(trouble);
  const isSaid = said === closed || id === "not-running" || SAYS_ITSELF.includes(id);
  const add = useComes<HTMLButtonElement>(TAILSCALE.there, isQuiet);
  const views = () => (
    <>
      <header>
        <span className="chips">
          <Ground timing={TAILSCALE.ground} />
          {VIEWS.map((name) => (
            <Button key={name} aria-pressed={view === name} onClick={() => setView(name)}>
              {t(`tailscale.views.${name}`)}
            </Button>
          ))}
        </span>
        <span className="right">
          {canAdd && <IconButton ref={add} icon="plus" label={t("tailscale.share.add")} disabled={sharing !== "yes"} data-asks-text onClick={onPort} />}
          <Button className="button which" icon="nodes" title={t("tailscale.tailnet")} onClick={() => open({ is: "tailnets" })}>
            <span>{tailnet || t("tailscale.noTailnet")}</span>
          </Button>
          <Switch label={t("tailscale.on")} on={doing !== "disconnect"} disabled={doing !== null} onChange={() => act({ do: "disconnect" })} />
        </span>
      </header>
      <Swap id={view} place={VIEWS.indexOf(view)} className="views" isQuiet={isQuiet}>
        <div className="view">{contents[view]()}</div>
      </Swap>
    </>
  );
  return (
    <Quiet value={isQuiet}>
      <div className="tailscale-stage" ref={stage}>
        <Swap id={id} place={PLACE[id]} {...slides} className="tailscale-tab" isQuiet={isQuiet}>
          <div className="tailscale">{screen ?? views()}</div>
        </Swap>
        <div className="tailscale said">
          <Said trouble={isSaid ? null : trouble} onClose={() => setClosed(said)} />
        </div>
      </div>
    </Quiet>
  );
}
