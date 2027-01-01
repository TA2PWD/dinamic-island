import { use } from "react";
import { WEATHER } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button } from "../../ui/Button.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import type { Place, Weather } from "../../weather/state.ts";
import { act, useWeather } from "../../weather/store.ts";
import { degrees, fullNameOf, nameOf } from "../../weather/text.ts";
import { useFollow } from "./moves.ts";
import { ScreenHead, Words } from "./parts.tsx";
import { Shown } from "./shown.ts";

function detailOf(place: Place, primary: boolean, { problem }: Weather): string {
  if (place.here) return t(problem === "location" ? "weather.lastLocation" : "weather.fromLocation");
  return t(primary ? "weather.byHandPrimary" : "weather.byHand");
}

function PlaceRow({ place, primary }: { place: Place; primary: boolean }) {
  useLanguage();
  const weather = useWeather();
  const { isQuiet } = use(Shown);
  const tag = useComes<HTMLSpanElement>(WEATHER.tag, isQuiet);
  return (
    <ListRow
      id={String(place.id)}
      icon="location"
      tone={primary ? "info" : "neutral"}
      title={fullNameOf(place)}
      tag={primary ? t("weather.primary") : undefined}
      tagRef={tag}
      detail={<Words text={detailOf(place, primary, weather)} />}
    >
      {place.forecast && <span className="meta">{degrees(place.forecast.now.temperature, weather.choices.fahrenheit)}</span>}
      {!primary && (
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
  );
}

export function Places({ onBack, onSearch }: { onBack: () => void; onSearch: () => void }) {
  useLanguage();
  const weather = useWeather();
  const { places, useLocation } = weather;
  const { isQuiet } = use(Shown);
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>("places", { small: WEATHER.places.small, glide: WEATHER.places, isQuiet });
  const note = useFollow<HTMLParagraphElement>(isQuiet);
  const [first, second] = places;
  // Turned on while Windows does not give the location: the place chosen by hand stays until it does.
  const unreachable = useLocation && weather.problem === "location" && !first?.here;

  let said = t("weather.atMost");
  if (second)
    said = t(useLocation ? "weather.swapNoteLocation" : "weather.swapNote", { first: nameOf(first), second: nameOf(second) });
  if (unreachable) said = `${t("weather.locationOff")}. ${t("weather.locationOffDetail")}`;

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
      <div className="list">
        <ul className="places" ref={rows}>
          {places.map((place, i) => (
            <PlaceRow key={place.id} place={place} primary={i === 0} />
          ))}
        </ul>
        <ul className="places gone" data-removed ref={gone} inert aria-hidden />
      </div>
      <p className="note" data-tone={unreachable ? "warning" : undefined} ref={note}>
        <Words text={said} />
      </p>
    </>
  );
}
