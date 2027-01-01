import { WEATHER } from "../../assets/theme/island.ts";
import type { WeatherIconName } from "../../ui/Icon.tsx";
import { curve, isStill } from "../../ui/motion.ts";

const { ms, fallMs, flashMs, nextMs, cloud, sun, fall, fog, turn, rock } = WEATHER.live;

/** Plays a weather icon once, after `delay`; the files in src/assets/icons/weather/ have their parts in this order. */
export function play(icon: Element | null | undefined, name: WeatherIconName, delay = 0) {
  if (!icon || isStill() || icon.getAnimations({ subtree: true }).length) return;
  const parts = [...icon.children];
  const there = (part: Element, keyframes: PropertyIndexedKeyframes) => part.animate(keyframes, { duration: ms, delay, easing: "ease-in-out" });
  const slide = (part: Element, x: number, y = 0) => there(part, { translate: ["0px 0px", `${x}px ${y}px`, "0px 0px"] });
  const swing = (part: Element) => there(part, { rotate: ["0deg", `${rock}deg`, "0deg"] });
  /** Twice: it falls out of sight, and the next one comes from the cloud. */
  const drop = (part: Element, later = 0) =>
    part.animate(
      [
        { opacity: 1, translate: "0px 0px", easing: "ease-out" },
        { opacity: 0, translate: `0px ${fall}px`, offset: 0.4, easing: "step-start" },
        { opacity: 0, translate: `0px ${-fall}px`, offset: 0.55, easing: "ease-out" },
        { opacity: 1, translate: "0px 0px" },
      ],
      { duration: fallMs, delay: delay + later, iterations: 2 },
    );

  switch (name) {
    case "clear-day":
      // The rays look the same after an eighth of a turn.
      parts[0].animate({ rotate: ["0deg", `${turn}deg`] }, { duration: ms, delay, easing: curve("--motion-weather-curve") });
      break;
    case "clear-night":
      swing(parts[0]);
      break;
    case "partly-day":
      slide(parts[0], sun, -sun);
      slide(parts[1], -cloud);
      break;
    case "partly-night":
      swing(parts[0]);
      slide(parts[1], -cloud);
      break;
    case "cloudy":
      slide(parts[0], -cloud);
      break;
    case "rain":
      drop(parts[1]);
      break;
    case "snow":
      parts.slice(1).forEach((flake, i) => drop(flake, i * nextMs));
      break;
    case "thunder":
      parts[1].animate({ opacity: [1, 0.1, 1, 0.35, 1], offset: [0, 0.13, 0.34, 0.47, 1] }, { duration: flashMs, delay, easing: "ease-out" });
      break;
    case "fog":
      slide(parts[1], fog);
      slide(parts[2], -fog);
  }
}
