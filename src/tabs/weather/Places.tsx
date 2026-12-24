import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import type { Place, Weather } from "../../weather/state.ts";
import { act, useWeather } from "../../weather/store.ts";
import { degrees, fullNameOf, nameOf } from "../../weather/text.ts";
import { ScreenHead } from "./parts.tsx";

function detailOf(place: Place, primary: boolean, { problem }: Weather): string {
  if (place.here) return t(problem === "location" ? "weather.lastLocation" : "weather.fromLocation");
  return t(primary ? "weather.byHandPrimary" : "weather.byHand");
}

export function Places({ onBack, onSearch }: { onBack: () => void; onSearch: () => void }) {
  useLanguage();
  const weather = useWeather();
  const { places, useLocation, choices } = weather;
  const [first, second] = places;
  // Turned on while Windows does not give the location: the place chosen by hand stays until it does.
  const unreachable = useLocation && weather.problem === "location" && !first?.here;

  let note = t("weather.atMost");
  if (second)
    note = t(useLocation ? "weather.swapNoteLocation" : "weather.swapNote", { first: nameOf(first), second: nameOf(second) });
  if (unreachable) note = `${t("weather.locationOff")}. ${t("weather.locationOffDetail")}`;

  return (
    <>
      <ScreenHead title={t("weather.places")} onBack={onBack}>
        <Button icon="search" data-asks-text onClick={onSearch}>
          {t("weather.find")}
        </Button>
      </ScreenHead>
      <SwitchRow
        label={t("weather.useLocation")}
        note={t("weather.locationNotice")}
        on={useLocation}
        onChange={(on) => act({ do: "use-location", on })}
      />
      <ul className="places">
        {places.map((place, i) => (
          <ListRow
            key={place.id}
            icon="location"
            tone={i ? "neutral" : "info"}
            title={fullNameOf(place)}
            tag={i ? undefined : t("weather.primary")}
            detail={detailOf(place, i === 0, weather)}
          >
            {place.forecast && <span className="meta">{degrees(place.forecast.now.temperature, choices.fahrenheit)}</span>}
            {i > 0 && (
              <span className="actions">
                <Button icon="close" onClick={() => act({ do: "remove", id: place.id })}>
                  {t("weather.remove")}
                </Button>
                <Button primary icon="star" onClick={() => act({ do: "make-primary", id: place.id })}>
                  {t("weather.makePrimary")}
                </Button>
              </span>
            )}
          </ListRow>
        ))}
      </ul>
      <p className="note" data-tone={unreachable ? "warning" : undefined}>
        {note}
      </p>
    </>
  );
}
