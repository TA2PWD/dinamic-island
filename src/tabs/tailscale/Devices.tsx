import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { TAILSCALE } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { endsSoon, hasSsh, iconOf, lineTo as kindOf, onMap, systemOf, type Device } from "../../tailscale/state.ts";
import { act, useTailscale } from "../../tailscale/store.ts";
import { latencyText, seenText, wayText, wayTone } from "../../tailscale/text.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Digits } from "../../ui/Digits.tsx";
import { Mark } from "../../ui/Mark.tsx";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import type { Tone } from "../../ui/tone.ts";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { Words } from "../../ui/Words.tsx";
import { lineTo, runFromExit, runToExit, useMapMoves, type Point } from "./moves.ts";
import { CopyButton, Fact, SshButton } from "./parts.tsx";

const { map } = TAILSCALE;

interface Spot extends Point {
  /** Its name is over it. */
  above?: boolean;
}

const placeOf = ({ x, y }: Spot) => ({ "--x": `${x}px`, "--y": `${y}px` }) as CSSProperties;

interface NodeProps {
  device: Device;
  /** It is the exit node, and its circle has that colour already. */
  used: boolean;
  spot: Spot;
  own?: boolean;
  chosen: boolean;
  onChoose: () => void;
}

function Node({ device, used, spot, own, chosen, onChoose }: NodeProps) {
  let tone: Tone = "success";
  if (own) tone = "info";
  else if (used) tone = "notification";
  else if (!device.online) tone = "neutral";
  return (
    <button
      type="button"
      className="node"
      style={placeOf(spot)}
      data-id={device.id}
      data-tone={tone}
      data-own={own || undefined}
      data-above={spot.above || undefined}
      data-offline={(!own && !device.online && !used) || undefined}
      aria-pressed={chosen}
      onClick={onChoose}
    >
      <span className="circle">
        <Mark name={used ? "exit" : own ? "laptop" : iconOf(device)} />
      </span>
      <span className="name">{device.name}</span>
    </button>
  );
}

/** The dot of a ping: it goes along the line and back for as long as no answer has come, and once at least. */
function Dot({ to, going, onBack }: { to: Point; going: boolean; onBack: () => void }) {
  const dot = useRef<SVGCircleElement>(null);
  const way = useRef<Animation>(null);
  const { x, y } = to;
  useLayoutEffect(() => {
    const element = dot.current!;
    // The map may be opening.
    const ends = [...(element.ownerSVGElement?.getAnimations({ subtree: true }) ?? [])].filter(({ id }) => id === "grow");
    const delay = Math.max(0, ...ends.map(({ effect, currentTime }) => Number(effect?.getComputedTiming().endTime) - Number(currentTime ?? 0)));
    const going = element.animate({ translate: ["0px 0px", `${x - map.centre.x}px ${y - map.centre.y}px`] }, { duration: TAILSCALE.dotMs, delay, iterations: Infinity, direction: "alternate", easing: "ease-in-out" });
    way.current = going;
    return () => {
      going.onfinish = null;
      going.cancel();
    };
  }, [x, y]);
  useLayoutEffect(() => {
    const now = way.current!;
    const trips = Math.floor((now.effect?.getComputedTiming().currentIteration ?? 0) / 2) + 1;
    now.effect?.updateTiming({ iterations: going ? Infinity : 2 * trips });
    now.onfinish = going ? null : onBack;
  }, [going, x, y]);
  return <circle className="dot" ref={dot} cx={map.centre.x} cy={map.centre.y} />;
}

interface Props {
  /** The one that was pressed last. */
  chosen: string | null;
  /** The exit node that the map showed last; `undefined` until there is a map. */
  lastExit: RefObject<string | null | undefined>;
  onChoose: (id: string) => void;
  onAll: () => void;
  onDetails: (id: string) => void;
  onUser: (id: string) => void;
  onKey: () => void;
}

/** This computer with the nearest devices around it, and what is known of the chosen one. */
export function Devices({ chosen, lastExit, onChoose, onAll, onDetails, onUser, onKey }: Props) {
  useLanguage();
  const isQuiet = useQuiet();
  const { own, devices } = useTailscale();
  const near = onMap(devices);
  const more = devices.length - near.length;
  const isOwn = own !== null && (chosen === own.id || !near.length);
  const device = isOwn ? own : (devices.find(({ id }) => id === chosen) ?? near[0]);

  // That is how its way and its latency are learned.
  const asked = device && !isOwn && device.online ? device.id : null;
  useEffect(() => {
    if (asked !== null) act({ do: "ping", device: asked });
  }, [asked]);

  const card = useRef<HTMLDivElement>(null);
  const spots = new Map<string, Spot>(near.map(({ id }, i) => [id, map.spots[i]]));
  useMapMoves(card, spots, device?.id);

  // The circle of a new exit node has its colour once that has come along the line. It may also have been chosen in the view beside this one.
  const exit = near.find(({ used }) => used);
  const exitId = exit?.id ?? null;
  const [drawnExit, setDrawnExit] = useState(() => (lastExit.current === undefined ? exitId : lastExit.current));
  const [waiting, setWaiting] = useState<string | null>(null);
  if (drawnExit !== exitId) {
    setDrawnExit(exitId);
    setWaiting(exitId);
  }
  useLayoutEffect(() => {
    const before = lastExit.current;
    lastExit.current = exitId;
    if (before === undefined || before === exitId || !card.current || isStill() || isQuiet()) return;
    if (before !== null) runFromExit(card.current);
    if (exit) runToExit(card.current, exit.id, kindOf({ ...exit, used: false }));
  }, [exitId]);
  useLayoutEffect(() => {
    if (waiting === null) return;
    if (isStill() || isQuiet()) return setWaiting(null);
    const timer = setTimeout(() => setWaiting(null), TAILSCALE.exit.circleWaitMs);
    return () => clearTimeout(timer);
  }, [waiting]);

  // What a ping learned is told once its dot is back.
  const [ping, setPing] = useState<{ id: string; latency: number | null } | null>(null);
  const spot = device && spots.get(device.id);
  const pings = device?.pinging && spot ? device.id : null;
  useLayoutEffect(() => {
    if (device && pings !== null && !isStill()) setPing({ id: device.id, latency: device.latency });
  }, [pings]);
  const isOut = ping !== null && ping.id === device?.id && spot !== undefined;
  if (ping !== null && !isOut) setPing(null);

  const hasKey = isOwn && device !== undefined && endsSoon(device, Date.now());
  const canSsh = !isOwn && device !== undefined && hasSsh(device);
  const [facts, goneFacts] = useCardMoves<HTMLDListElement, HTMLDListElement>("facts", { small: "1", isQuiet });
  const still = { step: 0, timing: TAILSCALE.card, place: 0, isQuiet };
  return (
    <div className="devices">
      <div className="card map" ref={card}>
        <svg width={map.width} height={map.height} aria-hidden>
          <g className="under" />
          {near.map((one, i) => (
            <path key={one.id} data-id={one.id} data-line={kindOf(one)} d={lineTo(map.spots[i])} />
          ))}
          <g className="over" />
          {isOut && <Dot key={ping.id} to={spot} going={device.pinging} onBack={() => setPing(null)} />}
        </svg>
        {near.map((one, i) => (
          <Node key={one.id} device={one} used={one.used && one.id !== waiting} spot={map.spots[i]} chosen={device?.id === one.id} onChoose={() => onChoose(one.id)} />
        ))}
        {own && <Node device={own} used={false} spot={map.centre} own chosen={isOwn} onChoose={() => onChoose(own.id)} />}
        <span className="picked" aria-hidden />
        {more > 0 && (
          <Button className="button more" aria-label={t("tailscale.map.more", { count: more })} title={t("tailscale.map.more", { count: more })} data-asks-text onClick={onAll}>
            +{more}
          </Button>
        )}
      </div>
      {device && (
        <div className="card about">
          <header>
            <Swap id={device.id} {...still} className="title">
              <div>
                <h2>{device.name}</h2>
                {device.user !== null && <span className="tag">{t("tailscale.sshTag")}</span>}
              </div>
            </Swap>
            <span className="right">
              <IconButton icon="forward" label={t("tailscale.details")} onClick={() => onDetails(device.id)} />
            </span>
          </header>
          <div className="known">
            <dl ref={facts}>
              <Fact id="ip" name={t("tailscale.facts.ip")}>
                <Words kind={device.id}>{device.ip}</Words>
              </Fact>
              <Fact id="way" name={t("tailscale.facts.way")}>
                <Words kind={isOwn ? "own" : wayText(device)}>
                  <span data-tone={isOwn ? undefined : wayTone(device)}>{isOwn ? t("tailscale.state.self") : wayText(device)}</span>
                </Words>
              </Fact>
              {!isOwn && (
                <Fact id="time" name={<Words kind={device.online ? "latency" : "seen"}>{t(device.online ? "tailscale.facts.latency" : "tailscale.facts.seen")}</Words>}>
                  <Words kind={device.id + device.online}>
                    {device.online ? <Digits text={latencyText(isOut ? { ...device, latency: ping.latency } : device)} timing={TAILSCALE.digits} fromEnd isQuiet={isQuiet} /> : seenText(device)}
                  </Words>
                </Fact>
              )}
              <Fact id="system" name={t("tailscale.facts.system")}>
                <Words kind={device.id}>{systemOf(device)}</Words>
              </Fact>
            </dl>
            <dl className="gone" ref={goneFacts} inert aria-hidden />
          </div>
          <Swap id={canSsh ? "ssh" : hasKey ? "key" : "none"} {...still} className="does">
            <footer>
              <CopyButton bare text={device.ip} />
              {canSsh && <SshButton device={device} onUser={() => onUser(device.id)} />}
              {hasKey && (
                <Button primary icon="key" onClick={onKey}>
                  {t("tailscale.key.button")}
                </Button>
              )}
            </footer>
          </Swap>
        </div>
      )}
    </div>
  );
}
