import { iconSvg, tabIconSvg, type IconName, type TabIconName } from "../assets/icons/index.ts";

export type { IconName, TabIconName };

/** A small icon from src/assets/icons/ui/, at its Figma size, drawn in the text's colour. */
export function Icon({ name }: { name: IconName }) {
  const Svg = iconSvg(name);
  return <Svg className="icon" aria-hidden />;
}

/** A tab icon from src/assets/icons/tabs/: lines, and filled while the tab is selected. */
export function TabIcon({ name, selected }: { name: TabIconName; selected: boolean }) {
  const Svg = tabIconSvg(name, selected);
  return <Svg aria-hidden />;
}
