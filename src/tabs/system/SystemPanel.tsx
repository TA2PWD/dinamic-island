import { useEffect, useState, type ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Load } from "../../system/state.ts";
import { act, useSystem } from "../../system/store.ts";
import { useWanted, type Wanted } from "../../system/wanted.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { AppDetail } from "./AppDetail.tsx";
import { Apps } from "./Apps.tsx";
import { DiskView } from "./DiskView.tsx";
import { ForceClose } from "./ForceClose.tsx";
import { FreeUp } from "./FreeUp.tsx";
import { General } from "./General.tsx";
import { SystemSettings } from "./SystemSettings.tsx";

const VIEWS = ["general", "apps", "disk"] as const;
type View = (typeof VIEWS)[number];

/** What lies over the views. */
type Over = { is: "settings" | "free" } | { is: "app" | "force"; app: string };

export function SystemPanel() {
  useLanguage();
  const { apps, space } = useSystem();
  const [view, setView] = useState<View>("general");
  const [over, setOver] = useState<Over | null>(null);
  /** What the list of apps goes by, and whether it has every process. */
  const [by, setBy] = useState<Load>("memory");
  const [all, setAll] = useState(false);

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
      setOver(wanted.show === "force" ? { is: "force", app: wanted.app } : wanted.show === "free" ? { is: "free" } : null);
    }
  }

  const back = () => setOver(null);
  const force = (app: string) => setOver({ is: "force", app });

  // It was asked to close from here, and did not: the next question is asked by itself.
  const isAmongApps = over?.is === "app" || (!over && view === "apps");
  const stayed = isAmongApps ? apps.find((app) => app.stayed) : undefined;
  const now = stayed ? ({ is: "force", app: stayed.id } as const) : over;
  // The app may have ended meanwhile.
  const app = now && "app" in now ? apps.find(({ id }) => id === now.app) : undefined;

  let id: string = view;
  let place: number = VIEWS.indexOf(view);
  let screen: ReactNode = null;
  if (now?.is === "settings") screen = <SystemSettings onBack={back} />;
  else if (now?.is === "free" && space) screen = <FreeUp space={space} onBack={back} />;
  else if (now?.is === "app" && app) screen = <AppDetail app={app} onForce={() => force(app.id)} onBack={back} />;
  else if (now?.is === "force" && app) screen = <ForceClose app={app} onBack={back} />;

  if (screen && now) {
    id = now.is;
    place = VIEWS.length + (now.is === "force" ? 1 : 0);
  } else {
    const isApps = view === "apps";
    const pick = (name: View) => {
      setView(name);
      setBy("memory");
      setOver(null);
    };
    const contents: Record<View, () => ReactNode> = {
      general: () => (
        <General
          onOpen={(load) => {
            setView("apps");
            setBy(load);
          }}
        />
      ),
      apps: () => <Apps by={by} all={all} onOpen={(app) => setOver({ is: "app", app })} onForce={force} />,
      disk: () => <DiskView onFree={() => setOver({ is: "free" })} />,
    };
    screen = (
      <>
        <header>
          <div className="chips">
            {VIEWS.map((name) => (
              <Button key={name} aria-pressed={view === name} onClick={() => pick(name)}>
                {t(`system.views.${name}`)}
              </Button>
            ))}
          </div>
          {isApps && (
            <Button className="button all" aria-pressed={all} onClick={() => setAll(!all)}>
              {t("system.all")}
            </Button>
          )}
          <IconButton icon="settings" label={t("system.settings.title")} onClick={() => setOver({ is: "settings" })} />
        </header>
        {contents[view]()}
      </>
    );
  }
  return (
    <Swap id={id} place={place} className="system-tab">
      <div className="system">{screen}</div>
    </Swap>
  );
}
