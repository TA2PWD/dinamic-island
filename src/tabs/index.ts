import type { ComponentType } from "react";
import type { TabIconName } from "../assets/icons/index.ts";
import { ExamplePanel } from "./example/ExamplePanel.tsx";
import { TodayPanel } from "./today/TodayPanel.tsx";

export interface Tab {
  id: string;
  /** Shown while the pointer is on the icon. */
  title: string;
  /** Its icon in src/assets/icons/tabs/, in an outline and a filled version. */
  icon: TabIconName;
  /** Keeps its state once opened, but its effects run only while it can be seen. */
  Panel: ComponentType;
}

/** The island's tabs, in order; the first is the home page. To add one: a folder here and a line below. */
export const TABS: [Tab, ...Tab[]] = [
  { id: "today", title: "Ana sayfa", icon: "home", Panel: TodayPanel },
  { id: "example", title: "Örnek", icon: "tools", Panel: ExamplePanel },
];

/** The tab `by` places away, going round at the ends. */
export function neighbour(id: string, by: number): Tab {
  const at = TABS.findIndex((tab) => tab.id === id);
  return TABS[(at + by + TABS.length) % TABS.length];
}
