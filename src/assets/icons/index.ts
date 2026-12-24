/**
 * Every icon as a React component, by name. The SVG files are exported from Figma and drawn
 * in `currentColor`, so an icon takes the colour of its text or tone; the cut-outs of the
 * selected tab icons are drawn in the surface colour, and the weather in the theme's colours. Draw them with
 * `Icon`, `TabIcon` and `WeatherIcon` from src/ui/Icon.tsx.
 */
import type { FunctionComponent, SVGProps } from "react";
import type { IconName, TabIconName, WeatherIconName } from "./names.ts";

export { ICON_NAMES, TAB_ICON_NAMES, WEATHER_ICON_NAMES, type IconName, type TabIconName, type WeatherIconName } from "./names.ts";

type Svg = FunctionComponent<SVGProps<SVGSVGElement>>;

const load = (files: Record<string, Svg>) =>
  Object.fromEntries(Object.entries(files).map(([path, svg]) => [path.replace(/^.*\/|\.svg$/g, ""), svg]));

const ui = load(import.meta.glob<Svg>("./ui/*.svg", { query: "?react", import: "default", eager: true }));
const tabs = load(import.meta.glob<Svg>("./tabs/*.svg", { query: "?react", import: "default", eager: true }));
const weather = load(import.meta.glob<Svg>("./weather/*.svg", { query: "?react", import: "default", eager: true }));

export const iconSvg = (name: IconName): Svg => ui[name];
export const tabIconSvg = (name: TabIconName, selected: boolean): Svg => tabs[selected ? `${name}-selected` : name];
export const weatherIconSvg = (name: WeatherIconName): Svg => weather[name];
