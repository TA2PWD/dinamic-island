import { useState } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { clockSaid } from "../../island/clock.ts";
import { useSettings } from "../../settings.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { TabIcon } from "../../ui/Icon.tsx";
import type { Weather } from "../../weather/state.ts";
import { act, openLocationSettings, useWeather } from "../../weather/store.ts";
import { Forecasts, type View } from "./Forecasts.tsx";
import { Message, Pin } from "./parts.tsx";
import { Places } from "./Places.tsx";
import { Search } from "./Search.tsx";
import { WeatherSettings } from "./WeatherSettings.tsx";

type Screen = "forecast" | "places" | "search" | "settings";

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
      <Message icon={icon} title={t("weather.failed")} detail={t("weather.failedDetail")}>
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
  return <Message icon={icon} title={t("weather.loading")} detail={t(useLocation ? "weather.locationNotice" : "weather.loadingDetail")} />;
}

export function WeatherPanel() {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const weather = useWeather();
  const [screen, setScreen] = useState<Screen>("forecast");
  const [view, setView] = useState<View>("today");
  const { places, problem } = weather;
  const back = () => setScreen("forecast");
  const search = () => setScreen("search");

  if (screen === "places")
    return (
      <div className="weather">
        <Places onBack={back} onSearch={search} />
      </div>
    );
  if (screen === "search")
    return (
      <div className="weather">
        <Search onClose={back} />
      </div>
    );
  if (screen === "settings")
    return (
      <div className="weather">
        <WeatherSettings onBack={back} />
      </div>
    );
  if (!places.some((place) => place.forecast))
    return (
      <div className="weather">
        <Nothing weather={weather} onSearch={search} />
      </div>
    );

  const last = Math.min(...places.flatMap((place) => place.forecast?.read ?? []));
  const old = (problem === "offline" || problem === "service") && problem;
  return (
    <div className="weather">
      <header>
        {(["today", "week"] as const).map((name) => (
          <Button key={name} aria-pressed={view === name} onClick={() => setView(name)}>
            {t(`weather.${name}`)}
          </Button>
        ))}
        <span className="right">
          {old && (
            <span data-tone="warning">
              {t(old === "offline" ? "weather.offline" : "weather.old", { time: clockSaid(new Date(last * 1000), language, hour12) })}
            </span>
          )}
          {places.length === 1 && !old && (
            <Button icon="plus" data-asks-text onClick={search}>
              {t("weather.add")}
            </Button>
          )}
          <IconButton icon="location" label={t("weather.places")} onClick={() => setScreen("places")} />
          <IconButton icon="settings" label={t("weather.settings")} onClick={() => setScreen("settings")} />
        </span>
      </header>
      <Forecasts places={places} view={view} />
    </div>
  );
}
