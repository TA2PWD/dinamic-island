import { ringsOf, type BatteryRing } from "../../batteries/state.ts";
import { useBatteries } from "../../batteries/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { useMusic } from "../../music/store.ts";
import { BatteryCard } from "./BatteryCard.tsx";
import { BigClock } from "./BigClock.tsx";
import { lowerCard } from "./card.ts";
import { MusicCard } from "./MusicCard.tsx";
import { WeatherCard } from "./WeatherCard.tsx";

/** Under the weather: the music, the batteries, or that nothing plays. */
function LowerCard({ rings }: { rings: BatteryRing[] }) {
  useLanguage();
  const music = useMusic();
  switch (lowerCard(music, rings, Date.now())) {
    case "music":
      return <MusicCard />;
    case "batteries":
      return <BatteryCard rings={rings} />;
    case "nothing":
      return <p className="card nothing">{t("music.nothing")}</p>;
  }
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
