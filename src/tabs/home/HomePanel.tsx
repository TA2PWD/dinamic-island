import type { ReactNode } from "react";
import { HOME } from "../../assets/theme/island.ts";
import { ringsOf, type BatteryRing } from "../../batteries/state.ts";
import { useBatteries } from "../../batteries/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { useMusic } from "../../music/store.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useJustShown } from "../../ui/useJustShown.ts";
import { BatteryCard } from "./BatteryCard.tsx";
import { BigClock } from "./BigClock.tsx";
import { lowerCard } from "./card.ts";
import { MusicCard } from "./MusicCard.tsx";
import { WeatherCard } from "./WeatherCard.tsx";

/** Under the weather: the music, the batteries, or that nothing plays. The card stays, and what is in it changes. */
function LowerCard({ rings }: { rings: BatteryRing[] }) {
  useLanguage();
  const music = useMusic();
  const isQuiet = useJustShown();
  const shows = lowerCard(music, rings, Date.now());
  const cards: Record<typeof shows, ReactNode> = {
    music: <MusicCard isQuiet={isQuiet} />,
    batteries: <BatteryCard rings={rings} isQuiet={isQuiet} />,
    nothing: (
      <p className="card nothing">
        <span>{t("music.nothing")}</span>
      </p>
    ),
  };
  // Each ring fades in on its own.
  const timing = shows === "batteries" ? { ...HOME.card, ms: 0 } : HOME.card;
  return (
    <Swap id={shows} place={0} className="lower" timing={timing} step={0} isQuiet={isQuiet}>
      {cards[shows]}
    </Swap>
  );
}

/** The day at a glance; each card leads to its tab. */
export function HomePanel() {
  // Each minute, also for the paused song that makes way for the batteries.
  const now = useNow();
  const batteries = useBatteries();
  return (
    <div className="home">
      <BigClock now={now} computer={batteries.computer} />
      <WeatherCard now={now} />
      <LowerCard rings={ringsOf(batteries)} />
    </div>
  );
}
