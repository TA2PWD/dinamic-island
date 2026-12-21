import type { ComponentType } from "react";
import { ExamplePanel } from "./example/ExamplePanel.tsx";
import { TodayPanel } from "./today/TodayPanel.tsx";

export interface Tab {
  id: string;
  title: string;
  /** Mounted only while the island is open on this tab. */
  Panel: ComponentType;
}

/** The island's tabs, in order. To add one: a folder here and a line below. */
export const TABS: [Tab, ...Tab[]] = [
  { id: "today", title: "Bugün", Panel: TodayPanel },
  { id: "example", title: "Örnek", Panel: ExamplePanel },
];
