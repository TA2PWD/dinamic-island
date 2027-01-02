import type { ComponentType } from "react";
import type { TabIconName } from "../assets/icons/index.ts";
import type { TextKey } from "../i18n/index.ts";
import { CalendarPanel } from "./calendar/CalendarPanel.tsx";
import { ClaudePanel } from "./claude-code/ClaudePanel.tsx";
import { ClipboardPanel } from "./clipboard/ClipboardPanel.tsx";
import { GithubPanel } from "./github/GithubPanel.tsx";
import { HomePanel } from "./home/HomePanel.tsx";
import { MusicPanel } from "./music/MusicPanel.tsx";
import { NotesPanel } from "./notes/NotesPanel.tsx";
import { SearchPanel } from "./search/SearchPanel.tsx";
import { ShelfPanel } from "./shelf/ShelfPanel.tsx";
import { SoundPanel } from "./sound/SoundPanel.tsx";
import { SystemPanel } from "./system/SystemPanel.tsx";
import { TailscalePanel } from "./tailscale/TailscalePanel.tsx";
import { TimerPanel } from "./timer/TimerPanel.tsx";
import { ToolsPanel } from "./tools/ToolsPanel.tsx";
import { WeatherPanel } from "./weather/WeatherPanel.tsx";

export interface Tab {
  id: string;
  /** The name of its text in src/i18n/, shown while the pointer is on the icon. */
  title: TextKey;
  /** Its icon in src/assets/icons/tabs/, in an outline and a filled version. */
  icon: TabIconName;
  /** Keeps its state once opened, but its effects run only while it can be seen. */
  Panel: ComponentType;
}

/** The island's tabs, in order; the first is the home page. To add one: a folder here and a line below. */
export const TABS: [Tab, ...Tab[]] = [
  { id: "home", title: "tabs.home", icon: "home", Panel: HomePanel },
  { id: "music", title: "tabs.music", icon: "music", Panel: MusicPanel },
  { id: "calendar", title: "tabs.calendar", icon: "calendar", Panel: CalendarPanel },
  { id: "timer", title: "tabs.timer", icon: "timer", Panel: TimerPanel },
  { id: "notes", title: "tabs.notes", icon: "notes", Panel: NotesPanel },
  { id: "clipboard", title: "tabs.clipboard", icon: "clipboard", Panel: ClipboardPanel },
  { id: "search", title: "tabs.search", icon: "search", Panel: SearchPanel },
  { id: "shelf", title: "tabs.shelf", icon: "shelf", Panel: ShelfPanel },
  { id: "github", title: "tabs.github", icon: "github", Panel: GithubPanel },
  { id: "tailscale", title: "tabs.tailscale", icon: "tailscale", Panel: TailscalePanel },
  { id: "claude-code", title: "tabs.claude", icon: "claude", Panel: ClaudePanel },
  { id: "system", title: "tabs.system", icon: "system", Panel: SystemPanel },
  { id: "sound", title: "tabs.sound", icon: "sound", Panel: SoundPanel },
  { id: "tools", title: "tabs.tools", icon: "tools", Panel: ToolsPanel },
  { id: "weather", title: "tabs.weather", icon: "weather", Panel: WeatherPanel },
];

/** The tab `by` places away, going round at the ends. */
export function neighbour(id: string, by: number): Tab {
  const at = TABS.findIndex((tab) => tab.id === id);
  return TABS[(at + by + TABS.length) % TABS.length];
}
