import { useEffect, useRef, useState, type ReactNode } from "react";
import { SWAP, SYSTEM } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { listOf, type Load } from "../../system/state.ts";
import { act, useSystem } from "../../system/store.ts";
import { useWanted, type Wanted } from "../../system/wanted.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { Quiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { AppDetail } from "./AppDetail.tsx";
import { Apps } from "./Apps.tsx";
import { DiskView } from "./DiskView.tsx";
import { ForceClose } from "./ForceClose.tsx";
import { FreeUp } from "./FreeUp.tsx";
import { General } from "./General.tsx";
import { AT_ONCE, useSystemMoves, type Look, type Way } from "./moves.ts";
import { SystemSettings } from "./SystemSettings.tsx";

const VIEWS = ["general", "apps", "disk"] as const;
type View = (typeof VIEWS)[number];

/** What lies over the views. */
type Over = { is: "settings" | "free" } | { is: "app" | "force"; app: string };

/** What the tab shows, with the app it is about. */
interface Shown {
  look: Look;
  app?: string;
}

interface HeadProps {
  view: View;
  all: boolean;
  onView: (view: View) => void;
  onAll: () => void;
  onSettings: () => void;
  isQuiet: () => boolean;
}

/** The top row of the views, which stays while they change. */
function Head({ view, all, onView, onAll, onSettings, isQuiet }: HeadProps) {
  useLanguage();
  const whole = useComes<HTMLButtonElement>(SYSTEM.all, isQuiet);
  const isApps = view === "apps";
  return (
    <header>
      <div className="chips">
        <Ground timing={SYSTEM.ground} />
        {VIEWS.map((name) => (
          <Button key={name} aria-pressed={view === name} onClick={() => onView(name)}>
            {t(`system.views.${name}`)}
          </Button>
        ))}
      </div>
      {isApps && (
        <Button className="button all" ref={whole} aria-pressed={all} onClick={onAll}>
          {t("system.all")}
        </Button>
      )}
      <IconButton icon="settings" label={t("system.settings.title")} onClick={onSettings} />
    </header>
  );
}

export function SystemPanel() {
  useLanguage();
  const { apps, space } = useSystem();
  const [view, setView] = useState<View>("general");
  const [over, setOver] = useState<Over | null>(null);
  /** What the list of apps goes by, and whether it has every process. */
  const [by, setBy] = useState<Load>("memory");
  const [all, setAll] = useState(false);
  /** The card of General that was pressed for the apps. */
  const [pressed, setPressed] = useState<Load | null>(null);
  const isQuiet = useJustShown();

  // The computer is read every second only while someone looks.
  useEffect(() => {
    act({ do: "watch", on: true });
    return () => act({ do: "watch", on: false });
  }, []);
  // What can be deleted takes a while to find, so it is looked for only where it is shown.
  const wantsSpace = over ? over.is === "free" : view === "disk";
  useEffect(() => {
    if (wantsSpace) act({ do: "scan" });
  }, [wantsSpace]);

  const wanted = useWanted();
  const [followed, setFollowed] = useState<Wanted | null>(null);
  if (wanted !== followed) {
    setFollowed(wanted);
    if (wanted) {
      setView(wanted.show === "free" ? "disk" : "apps");
      setBy("memory");
      setPressed(null);
      setOver(wanted.show === "force" ? { is: "force", app: wanted.app } : wanted.show === "free" ? { is: "free" } : null);
    }
  }

  const back = () => setOver(null);
  const force = (app: string) => setOver({ is: "force", app });
  const pick = (name: View) => {
    setView(name);
    setBy("memory");
    setPressed(null);
    setOver(null);
  };

  // It was asked to close from here, and did not: the next question is asked by itself.
  const isAmongApps = over?.is === "app" || (!over && view === "apps");
  const stayed = isAmongApps ? apps.find((app) => app.stayed) : undefined;
  const now = stayed ? ({ is: "force", app: stayed.id } as const) : over;
  // The app may have ended meanwhile.
  const app = now && "app" in now ? apps.find(({ id }) => id === now.app) : undefined;

  let screen: ReactNode = null;
  if (now?.is === "settings") screen = <SystemSettings onBack={back} />;
  else if (now?.is === "free" && space) screen = <FreeUp space={space} onBack={back} />;
  else if (now?.is === "app" && app) screen = <AppDetail app={app} onForce={() => force(app.id)} onBack={back} />;
  else if (now?.is === "force" && app) screen = <ForceClose app={app} onBack={back} />;

  const look: Look = screen && now ? now.is : view;
  const [shown, setShown] = useState<{ now: Shown; before: Shown | null }>({ now: { look }, before: null });
  if (shown.now.look !== look || shown.now.app !== app?.id) setShown({ now: { look, app: app?.id }, before: shown.now.look === look ? shown.before : shown.now });
  const { before } = shown;

  let way: Way | null = null;
  if (look === "apps" && before?.look === "general" && pressed) way = { is: "card", load: pressed };
  else if (look === "app" && before?.look === "apps" && app) way = { is: "open", app: app.id };
  // Its row may no longer be there.
  else if (look === "apps" && before?.look === "app" && listOf(apps, by, all).some(({ id }) => id === before.app)) way = { is: "close", app: before.app! };
  else if (look === "free" && before?.look === "disk") way = { is: "free" };
  else if (look === "disk" && before?.look === "free") way = { is: "freed" };
  const stage = useRef<HTMLDivElement>(null);
  useSystemMoves(stage, look, way, isQuiet);

  const slides = way ? { step: 0, timing: AT_ONCE } : { step: SWAP.step, timing: SWAP };
  const isView = look === view;
  if (isView) {
    const contents: Record<View, () => ReactNode> = {
      general: () => (
        <General
          onOpen={(load) => {
            pick("apps");
            setBy(load);
            setPressed(load);
          }}
        />
      ),
      apps: () => <Apps by={by} all={all} onOpen={(id) => setOver({ is: "app", app: id })} onForce={force} />,
      disk: () => <DiskView onFree={() => setOver({ is: "free" })} />,
    };
    screen = (
      <>
        <Head view={view} all={all} onView={pick} onAll={() => setAll(!all)} onSettings={() => setOver({ is: "settings" })} isQuiet={isQuiet} />
        <Swap id={view} place={VIEWS.indexOf(view)} {...slides} className="views" isQuiet={isQuiet}>
          {contents[view]()}
        </Swap>
      </>
    );
  }
  return (
    <Quiet value={isQuiet}>
      <div className="system-stage" ref={stage}>
        <Swap id={isView ? "views" : look} place={isView ? 0 : look === "force" ? 2 : 1} {...slides} className="system-tab" isQuiet={isQuiet}>
          <div className="system">{screen}</div>
        </Swap>
      </div>
    </Quiet>
  );
}
