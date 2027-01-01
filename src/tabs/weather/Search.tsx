import { use, useEffect, useState } from "react";
import { WEATHER } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import type { Found } from "../../weather/state.ts";
import { act, searchPlaces, useWeather } from "../../weather/store.ts";
import { degrees, regionOf } from "../../weather/text.ts";
import { Shown } from "./shown.ts";

const SHORTEST = 2;
/** The service is asked once the user has stopped typing for this long. */
const AFTER_TYPING_MS = 300;

/** `found`: what the text `of` brought, `null` without an answer. */
interface Answer {
  of: string;
  found: Found[] | null;
}

const keyOf = ({ latitude, longitude }: Found) => `${latitude} ${longitude}`;

/** `onClose` is told whether a place was added. */
export function Search({ onClose }: { onClose: (added: boolean) => void }) {
  useLanguage();
  const { places, choices } = useWeather();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const wanted = text.trim();
  const enough = wanted.length >= SHORTEST;

  useEffect(() => {
    if (!enough) return;
    let ended = false;
    const timer = setTimeout(() => {
      searchPlaces(wanted)
        .catch((error: unknown) => {
          console.error(error);
          return null;
        })
        .then((found) => !ended && setAnswer({ of: wanted, found }));
    }, AFTER_TYPING_MS);
    return () => {
      ended = true;
      clearTimeout(timer);
    };
  }, [wanted, enough]);

  const add = (place: Found, primary: boolean) => {
    act({ do: "add", place, primary });
    onClose(true);
  };

  // While the next answer is on its way, the last one stays.
  const found = enough ? (answer?.found ?? []) : [];
  let note = t("weather.searchHint");
  if (enough) {
    if (answer?.of !== wanted) note = found.length ? "" : t("weather.searching");
    else if (!answer.found) note = t("weather.searchFailed");
    else if (!found.length) note = t("weather.nothingFound");
    else note = places.length > 1 ? t("weather.replaceNote") : "";
  }

  const { isQuiet } = use(Shown);
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>("found", { oneByOne: true, fromNone: true, small: "1", slide: WEATHER.foundFrom, glide: WEATHER.found, isQuiet });
  const hint = useComes<HTMLParagraphElement>(WEATHER.words, isQuiet);

  return (
    <>
      <header>
        <label className="search">
          <Icon name="search" />
          <input
            autoFocus
            type="text"
            spellCheck={false}
            maxLength={60}
            aria-label={t("weather.find")}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && found[0]) add(found[0], places.length === 0);
            }}
          />
        </label>
        <IconButton icon="close" label={t("weather.close")} onClick={() => onClose(false)} />
      </header>
      <div className="list">
        <ul className="places" data-found ref={rows}>
          {found.map((place) => (
            <ListRow
              key={keyOf(place)}
              id={keyOf(place)}
              icon="location"
              tone="neutral"
              title={place.name}
              detail={regionOf(place)}
            >
              {place.temperature !== null && <span className="meta">{degrees(place.temperature, choices.fahrenheit)}</span>}
              <span className="actions">
                {places.length > 0 && (
                  <Button icon="star" onClick={() => add(place, true)}>
                    {t("weather.makePrimary")}
                  </Button>
                )}
                <Button primary icon="plus" onClick={() => add(place, places.length === 0)}>
                  {t("weather.addThis")}
                </Button>
              </span>
            </ListRow>
          ))}
        </ul>
        <ul className="places gone" ref={gone} inert aria-hidden />
      </div>
      {note && (
        <p className="note" key={note} ref={hint}>
          {note}
        </p>
      )}
    </>
  );
}
