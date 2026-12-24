/**
 * The names of the icons in this folder. Each name is a file: `ui/<name>.svg`, or for a tab
 * `tabs/<name>.svg` and `tabs/<name>-selected.svg`, or `weather/<name>.svg`. names.test.ts checks that they match.
 * The order of the tab icons is the order of the Tab icons page in Figma.
 */

/** The small icons, from the `ikon/` components in Figma and, for the tabs, their pages' own; `num` is not in Figma yet. */
export const ICON_NAMES = [
  "back",
  "back-10",
  "battery",
  "battery-low",
  "bell",
  "bluetooth",
  "brightness",
  "calendar",
  "camera",
  "caps",
  "charging",
  "check",
  "close",
  "computer",
  "drop",
  "follow",
  "forward-10",
  "frost",
  "headphones",
  "heart",
  "heart-filled",
  "lap",
  "loading",
  "location",
  "lyrics",
  "microphone",
  "mouse",
  "next",
  "num",
  "open",
  "pause",
  "paused",
  "play",
  "playlists",
  "plus",
  "previous",
  "queue",
  "repeat",
  "restart",
  "search",
  "settings",
  "shuffle",
  "sound",
  "sound-off",
  "star",
  "stop",
  "volume",
  "wifi",
  "wifi-off",
  "wind",
] as const;

/** The tab icons, from the `sekme/` and `sekme-dolu/` components in Figma. */
export const TAB_ICON_NAMES = [
  "home",
  "music",
  "calendar",
  "timer",
  "notes",
  "clipboard",
  "search",
  "github",
  "eas",
  "ssh",
  "tailscale",
  "claude",
  "slack",
  "devices",
  "screen-time",
  "system",
  "capture",
  "weather",
  "downloads",
  "sound",
  "tools",
  "shelf",
  "drive",
  "docker",
  "settings",
] as const;

/** The weather, in colours of their own, from the `hava/` components in Figma. */
export const WEATHER_ICON_NAMES = [
  "clear-day",
  "clear-night",
  "cloudy",
  "fog",
  "partly-day",
  "partly-night",
  "rain",
  "snow",
  "thunder",
] as const;

export type IconName = (typeof ICON_NAMES)[number];
export type TabIconName = (typeof TAB_ICON_NAMES)[number];
export type WeatherIconName = (typeof WEATHER_ICON_NAMES)[number];
