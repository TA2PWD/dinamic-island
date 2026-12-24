/**
 * The names of the icons in this folder. Each name is a file: `ui/<name>.svg`, or for a tab
 * `tabs/<name>.svg` and `tabs/<name>-selected.svg`. names.test.ts checks that they match.
 * The order of the tab icons is the order of the Tab icons page in Figma.
 */

/** The small icons, from the `ikon/` components in Figma and, for the timer, the `zamanlayıcı/` ones; `num` is not in Figma yet. */
export const ICON_NAMES = [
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
  "lap",
  "loading",
  "microphone",
  "num",
  "pause",
  "paused",
  "play",
  "plus",
  "restart",
  "sound",
  "sound-off",
  "stop",
  "volume",
  "wifi",
  "wifi-off",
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

export type IconName = (typeof ICON_NAMES)[number];
export type TabIconName = (typeof TAB_ICON_NAMES)[number];
