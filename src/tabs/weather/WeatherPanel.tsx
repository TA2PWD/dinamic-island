import { use, useRef, useState, type ReactNode } from "react";
import { SWAP, WEATHER } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockSaid } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { TabIcon } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import type { Weather } from "../../weather/state.ts";
import { act, openLocationSettings, useWeather } from "../../weather/store.ts";
import { Forecasts, type View } from "./Forecasts.tsx";
import { useHomeMoves, useSearchStretch, useUnit } from "./moves.ts";
import { Message, Pin } from "./parts.tsx";
import { Places } from "./Places.tsx";
import { Search } from "./Search.tsx";
import { Shown } from "./shown.ts";
import { WeatherSettings } from "./WeatherSettings.tsx";

type Screen = "forecast" | "places" | "search" | "settings";

/** How many steps in from the forecasts each screen is: a deeper one comes from the right. The search comes in its place. */
const DEPTH = { forecast: 0, search: 0, places: 1, settings: 1 } as const;

/** In place of the forecasts while there is none: it is on its way, or why it is not. */
function Nothing({ weather: { places, useLocation, problem }, onSearch }: { weather: Weather; onSearch: () => void }) {
  useLanguage();
  if (problem === "location" && !places.length)
    return (
      <Message icon={<Pin />} title={t("weather.locationOff")} detail={t("weather.locationOffDetail")}>
        <Button icon="open" onClick={openLocationSettings}>
          {t("weather.openSettings")}
        </Button>
        <Button primary icon="search" data-asks-text onClick={onSearch}>
          {t("weather.find")}
        </Button>
      </Message>
    );
  const icon = <TabIcon name="weather" selected={false} />;
  if (problem && problem !== "location")
    return (
      <Message icon={icon} state="failed" title={t("weather.failed")} detail={t("weather.failedDetail")}>
        {/* The location may never come, such as on a computer without Wi-Fi. */}
        {!places.length && (
          <Button icon="search" data-asks-text onClick={onSearch}>
            {t("weather.find")}
          </Button>
        )}
        <Button primary onClick={() => act({ do: "read" })}>
          {t("weather.retry")}
        </Button>
      </Message>
    );
  return <Message icon={icon} state="waits" title={t("weather.loading")} detail={t(useLocation ? "weather.locationNotice" : "weather.loadingDetail")} />;
}

interface HeadProps {
  weather: Weather;
  view: View;
  onView: (view: View) => void;
  onScreen: (screen: Screen) => void;
}

/** The top row of the forecasts. */
function Head({ weather: { places, problem }, view, onView, onScreen }: HeadProps) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const { isQuiet } = use(Shown);
  const warning = useComes<HTMLSpanElement>(WEATHER.warning, isQuiet);
  const add = useComes<HTMLButtonElement>(WEATHER.add, isQuiet);
  const last = Math.min(...places.flatMap((place) => place.forecast?.read ?? []));
  const old = (problem === "offline" || problem === "service") && problem;
  return (
    <header>
      <Ground timing={WEATHER.ground} />
      {(["today", "week"] as const).map((name) => (
        <Button key={name} aria-pressed={view === name} onClick={() => onView(name)}>
          {t(`weather.${name}`)}
        </Button>
      ))}
      <span className="right">
        {old && (
          <span data-tone="warning" ref={warning}>
            {t(old === "offline" ? "weather.offline" : "weather.old", { time: clockSaid(new Date(last * 1000), language, hour12) })}
          </span>
        )}
        {places.length === 1 && !old && (
          <Button icon="plus" data-asks-text ref={add} onClick={() => onScreen("search")}>
            {t("weather.add")}
          </Button>
        )}
        <IconButton icon="location" label={t("weather.places")} onClick={() => onScreen("places")} />
        <IconButton icon="settings" label={t("weather.settings")} onClick={() => onScreen("settings")} />
      </span>
    </header>
  );
}

export function WeatherPanel() {
  useLanguage();
  const weather = useWeather();
  const [screen, setScreen] = useState<Screen>("forecast");
  const [before, setBefore] = useState<Screen>("forecast");
  const [view, setView] = useState<View>("today");
  /** The search that was open last has added a place. */
  const [added, setAdded] = useState(false);
  const isQuiet = useJustShown();
  const isHome = screen === "forecast";
  const fahrenheit = useUnit(weather.choices.fahrenheit, isHome, isQuiet);

  const go = (to: Screen) => {
    setBefore(screen);
    setScreen(to);
    setAdded(false);
  };
  const back = () => go("forecast");
  const search = () => go("search");

  let shown: ReactNode;
  switch (screen) {
    case "places":
      shown = <Places onBack={back} onSearch={search} />;
      break;
    case "search":
      shown = (
        <Search
          onClose={(added) => {
            back();
            setAdded(added);
          }}
        />
      );
      break;
    case "settings":
      shown = <WeatherSettings onBack={back} />;
      break;
    default:
      shown = weather.places.some((place) => place.forecast) ? (
        <>
          <Head weather={weather} view={view} onView={setView} onScreen={go} />
          <Forecasts places={weather.places} view={view} />
        </>
      ) : (
        <Nothing weather={weather} onSearch={search} />
      );
  }

  const stage = useRef<HTMLDivElement>(null);
  useHomeMoves(stage, isHome, weather, view, isQuiet);
  useSearchStretch(stage, screen === "search", added);
  return (
    <Shown value={{ isQuiet, fahrenheit }}>
      <div className="weather-stage" ref={stage}>
        <Swap id={screen} place={DEPTH[screen]} step={screen === "search" || before === "search" ? 0 : SWAP.step} className="weather-tab">
          <div className="weather">{shown}</div>
        </Swap>
      </div>
    </Shown>
  );
}
