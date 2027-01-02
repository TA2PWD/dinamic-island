/**
 * The island's own sizes, in CSS pixels, from the Figma "Size" collection (`size/notch/`,
 * `size/capsule/`, `size/line/`, `size/side/`, `size/panel/`, `size/tab/`, `size/tip/`), and the
 * timings the code needs as numbers. They are numbers because the island's rules and their tests use them;
 * `islandVariables` gives the same values to the style sheets, under their Figma names.
 *
 * The window must have room for the largest: `FRAME_CSS` in src-tauri/src/geometry.rs.
 */
export const ISLAND = {
  notch: { height: 32, radius: 16, padding: 14, statusGap: 10, ring: 16 },
  capsule: {
    height: 36,
    radius: 18,
    topOffset: 8,
    paddingStart: 4,
    paddingEnd: 16,
    paddingEndAction: 6,
    medallion: 28,
    buttonHeight: 24,
    buttonPadding: 10,
  },
  line: { width: 120, height: 5 },
  side: { width: 36, widthBoth: 52, notchGap: 30, capsuleGap: 8, panelGap: 8, lineWidth: 20, neck: 8 },
  panel: { width: 640, height: 300, radius: 28, padding: 16, contentHeight: 224 },
  tab: { button: 36, barGap: 10 },
  tip: { paddingX: 10, paddingY: 5, offset: 7 },
  /** How far a shoulder reaches past the side of an island (the `parça/omuz` parts in Figma). */
  shoulder: 12,
} as const;

/**
 * The closed island and the capsule are as wide as their contents. These widths are used
 * until they are measured: for "20:09 Pzt 21 Ara" and for the widest capsule in the design.
 */
export const START_WIDTH = { notch: 135, capsule: 334 } as const;

/** How long the pointer may be away before the open island closes. */
export const CLOSE_DELAY_MS = 350;

/** How long the pointer rests at least on a capsule with buttons before the island opens: it may only be on its way to one. */
export const PAST_BUTTONS_MS = 400;

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** `ISLAND` as CSS variables: `notch.height` is `--size-notch-height: 32px`. */
export function islandVariables(): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const [group, value] of Object.entries(ISLAND)) {
    if (typeof value === "number") variables[`--size-${group}`] = `${value}px`;
    else for (const [name, px] of Object.entries(value)) variables[`--size-${group}-${kebab(name)}`] = `${px}px`;
  }
  return variables;
}

/**
 * The bars of the playing music (`Müziğin çubukları` in the Timings of the Closed island page): each goes between
 * two shares of its height in its own time, in milliseconds. Paused, they sink to the rest.
 *
 * Moved by the code, this many milliseconds apart: they move for as long as music plays, and an animation of the
 * style sheet is drawn at the full rate of the screen, which took two thirds of a processor core.
 */
export const EQUALISER_FRAME_MS = 50;
export const EQUALISER: readonly { low: number; high: number; ms: number }[] = [
  { low: 0.25, high: 0.75, ms: 620 },
  { low: 0.31, high: 0.88, ms: 480 },
  { low: 0.25, high: 1, ms: 760 },
  { low: 0.38, high: 0.88, ms: 540 },
  { low: 0.25, high: 0.69, ms: 690 },
];
export const EQUALISER_REST = { height: 0.2, ms: 220 } as const;

/**
 * The strip of lyrics. Every line is laid out as large as the playing one and drawn smaller, so that its words never
 * wrap anew while it grows. `above`: where the playing line is, below the line before it. `below`: the room under it.
 */
export const LYRICS = { gap: 9, above: 31, below: 64, small: 14 / 24, next: 16 / 24 } as const;

/** The cover behind the tab wanders: once there and back takes `ms`. As with the bars, only so many times a second. */
export const GLOW = { ms: 48_000, frameMs: 100 } as const;

/** The song in large becoming the player bar, and the other way round. */
export const GLIDE_MS = 450;

/**
 * The Home tab. The music and the batteries give way to each other on a ground that stays (`Swap`): what was there shrinks to `small`
 * as it fades, the cover grows back as in `SONG`, and the rings come `nextMs` after each other, each growing in `ringMs` while it fills
 * in `fillMs`. `clock`: the digits of the large clock that change, from the last one (`Digits`).
 */
export const HOME = {
  card: { ms: 180, outMs: 140, waitMs: 80 },
  small: "0.85",
  ringMs: 320,
  fillMs: 600,
  nextMs: 60,
  clock: { ms: 300, nextMs: 40 },
} as const;

/** For so long after a tab comes on show, what changed while it was hidden takes its place without moving (`useJustShown`). */
export const JUST_SHOWN_MS = 400;

/** One thing giving way to another in its place, such as a day of the calendar to the next (`Swap`). `step`: how far they slide, in pixels. */
export const SWAP = { ms: 220, outMs: 140, step: 16 } as const;

/** What the Sound tab says giving way to what it says next (`Swap`), in its place; and the empty Search tab to what is found. `waitMs`: the old one goes first. */
export const WORDS = { ms: 180, outMs: 90, waitMs: 90, step: 0 } as const;

/** The volumes going down in a meeting and up after it, with `--motion-sound-curve`. */
export const TURN = { ms: 600, waitMs: 120 } as const;

/**
 * The Sound tab. `rows`: those of the apps taking new places, also in a meeting; a new one comes once they have made room. `part`: how each
 * part of a screen comes, and `outMs` how the screen before it goes. `grow`: the row of an app becoming its own screen, whose parts come after
 * `waitMs`; on the way back the rest comes after `backMs`, and the ground of the row goes in `fadeMs`. `list`: the card of a device
 * widens into the place of the devices, and its ground goes in `goneMs`, or comes in that time on the way back. `flowMs`: a volume that was
 * changed elsewhere. `handMs`: for so long after the last turn by hand a number follows at once. `tag`: of the device in use. `ground`: behind what is
 * chosen. `digits`: how many apps play.
 */
export const SOUND = {
  outMs: 140,
  rows: { ms: 420, curve: "--motion-sound-curve", waitMs: 100 },
  part: { ms: 300, fadeMs: 220 },
  grow: { ms: 380, waitMs: 160, nextMs: 40, step: "0px -8px", backMs: 100, fadeMs: 120 },
  list: { goneMs: 320, goneWaitMs: 60, waitMs: 120, nextMs: 45 },
  flowMs: 240,
  handMs: 600,
  tag: { ms: 300, curve: "--motion-sound-curve" },
  ground: { ms: 220, curve: "--motion-sound-curve" },
  digits: { ms: 300 },
} as const;

/**
 * The Tools tab. A pressed card grows into its tool in `growMs` and the tool shrinks back in `shrinkMs`; the parts of a tool, `most`
 * of them, come `nextMs` after each other from `step` pixels below, and go in `partOutMs`. A new value settles in `settleMs`,
 * with other signs every `signMs`. The squares of a QR code come in `rings` from its middle, `ringMs` apart. A mended line is seen for `mendedMs`.
 * `types`: the list of all types. `hint`: what the field says while it is empty, and a remark in its place. `fold`: the lines of JSON going to
 * the place of the one line, which comes after `waitMs`; and coming out of it in `backMs`, after `backWaitMs`. `marks`: the matches of a pattern
 * taking their colour, when no more than `most` of them change. `digits`: those of a number that changes. `ground`: behind what is chosen.
 * `savedMs`: how long the button says that it saved a code.
 */
export const TOOLS = {
  growMs: 420,
  shrinkMs: 300,
  fadeMs: 180,
  partMs: 220,
  partOutMs: 100,
  waitMs: 60,
  nextMs: 35,
  most: 12,
  step: 8,
  settleMs: 520,
  signMs: 40,
  rings: 12,
  ringMs: 34,
  squareMs: 180,
  mendedMs: 1300,
  types: { ms: 280, fadeMs: 180, outMs: 120, from: { opacity: 0, scale: "0.92" }, curve: "--motion-tools-curve" },
  hint: { ms: 220, waitMs: 60, outMs: 100, from: { opacity: 0, translate: "0 70%" }, to: { opacity: 0, translate: "0 -70%" } },
  fold: { ms: 260, fadeMs: 180, waitMs: 120, oneMs: 220, oneOutMs: 100, backMs: 280, backFadeMs: 220, backWaitMs: 60 },
  marks: { ms: 220, most: 300 },
  digits: { ms: 300 },
  ground: { ms: 220, curve: "--motion-tools-curve" },
  savedMs: 900,
} as const;

/**
 * The Search tab after a letter, with `--motion-search-curve`: the rows take their new places in `rowsMs` (`useCardMoves`), those that no
 * longer fit fade in `outMs`, and new ones come after `waitMs`. `card`: the best result giving way to another (`Swap`), and `ask`: to the
 * question before shutting down and back. `digits`: a digit of an answer, or of the files read, being renewed (`Digits`). `doneMs`: how long
 * a button says that it is done before the field is emptied. `hop`: the icon of what is opened, in pixels and with the share of the time it
 * goes up in. `words`: the field saying something else while it is empty, from `step` pixels below. `said`: what it says beside a text.
 * `frame`: the frame going to another app or file with the arrow keys.
 */
export const SEARCH = {
  rowsMs: 160,
  outMs: 90,
  waitMs: 60,
  card: { ms: 100, outMs: 60, waitMs: 60 },
  ask: { ms: 220, outMs: 120, waitMs: 80 },
  digits: { ms: 180 },
  doneMs: 620,
  hop: { ms: 400, high: 6, up: 0.35 },
  words: { ms: 180, outMs: 90, waitMs: 90, step: 8 },
  said: { ms: 180, outMs: 90, from: { opacity: 0, translate: "0px 8px" } },
  frame: { ms: 220, curve: "--motion-search-curve" },
} as const;

/** The cards of a grid, or the rows of a list, taking new places (`useCardMoves`); one comes from this size and leaves to it. `step`: for one whose height is not known. `nextMs`: how long after the one before it, when they come or go one by one; `roomMs`: when the others then take their places. */
export const CARDS = { ms: 380, outMs: 140, small: "0.9", step: 88, nextMs: 45, roomMs: 200 } as const;

/**
 * The Calendar tab. What is only there at times (`useComes`): the Today button, a dot in the month, the row at the bottom, the reminder of
 * the form, and the time left and Join on an event about to start. `waitMs`: how long after coming back to the day its rows move.
 * `chipMs`: a chip getting other words. `roomMs`: the list making room for the row at the bottom. A carried event shrinks to `drop` into its
 * day in `dropMs`, or glides back to its row in `backMs`.
 */
export const CALENDAR = {
  waitMs: 120,
  today: { ms: 160, outMs: 120, from: { opacity: 0, scale: "0.9" } },
  dot: { ms: 320, outMs: 140, from: { opacity: 0, scale: "0.01" }, curve: "--motion-spring" },
  strip: { ms: 220, outMs: 140, from: { opacity: 0, translate: "0px 12px" } },
  reminder: { ms: 160, outMs: 120, from: { opacity: 0, scale: "0.9" } },
  left: { ms: 220, outMs: 140, from: { opacity: 0 } },
  join: { ms: 320, outMs: 140, from: { opacity: 0, scale: "0.9" }, curve: "--motion-spring" },
  empty: { ms: 220, outMs: 140, from: { opacity: 0 } },
  minute: { ms: 180 },
  chipMs: 140,
  roomMs: 220,
  drop: "0.2",
  dropMs: 180,
  backMs: 280,
} as const;

/**
 * The Timer tab. `digits`: those of the large number that change (`Digits`). `ruler`: how long it glides to another time, after a notch of
 * the wheel and on being let go; and while time runs, how far it goes at a time, in pixels. `lines`: those of another scale. `choice`: a
 * timer chosen from its chip, whose time grows from `small` into the large number while the one before shrinks into a chip, whose name
 * comes after `waitMs`. `face`: the icon and the words of a button that says something else (`Swap`), and its width. `ground`: behind the
 * chosen mode. `field`: for a name, opening from the plus, and what stands beside it. `ask`: a kept time that asks whether to delete it.
 */
export const TIMER = {
  digits: { ms: 300 },
  ruler: { ms: 420, wheelMs: 160, settleMs: 220, flow: 0.12 },
  lines: { ms: 220, outMs: 140 },
  choice: { ms: 420, waitMs: 200, outMs: 140, small: "0.18" },
  face: { ms: 220, outMs: 140, step: 8 },
  ground: { ms: 220, curve: "--motion-timer-curve" },
  field: { ms: 280, partMs: 220, waitMs: 60, step: "16px" },
  form: { ms: 0, outMs: 140, from: { opacity: 0 } },
  ask: { ms: 140, widthMs: 220, curve: "--motion-timer-curve" },
  lap: "-40px",
} as const;

/**
 * The Notes tab. `grow`: a card becoming the screen it opens (`useStage`), whose parts, `most` of them, come `nextMs` after each other from
 * `step` pixels below; `shrink`: the screen going back into its card, the other cards coming after `waitMs`, and after `roomMs` making room
 * for a new one. `folder`: each card going into the folder of its tag, `small`, and coming out of it; `swell`: the folder that is opened.
 * `holdMs`: how long a ticked note stays where it was (`useHeld`), and `goneMs` one deleted in its own screen. `clip`: the number of files
 * of a card. `drop`: the card that files are dropped on. `aside`: a card of another tag than the chosen one. `mark`: the ground of a word
 * that was understood.
 */
export const NOTES = {
  grow: { ms: 420, waitMs: 100, partMs: 220, nextMs: 35, most: 8, step: 8 },
  shrink: { ms: 300, partMs: 100, waitMs: 100, fadeMs: 180, roomMs: 120 },
  folder: { inMs: 300, fadeMs: 140, small: "0.3", nextMs: 25, oneMs: 45, waitMs: 80, swell: "1.06", swellMs: 180 },
  holdMs: 500,
  goneMs: 340,
  tick: { ms: 240, waitMs: 60 },
  digits: { ms: 300 },
  clip: { ms: 320, outMs: 140, from: { opacity: 0, scale: "0.01" }, curve: "--motion-spring" },
  drop: { ms: 410, dipMs: 90, dip: "0.97", over: "1.03" },
  aside: { ms: 220, opacity: 0.4 },
  menu: { ms: 280, fadeMs: 180, outMs: 120, from: { opacity: 0, scale: "0.92" }, curve: "--motion-notes-curve" },
  box: { ms: 280, fadeMs: 180, outMs: 120, from: { opacity: 0, scale: "0.96" }, curve: "--motion-notes-curve" },
  chip: { ms: 140 },
  mark: { ms: 220 },
  ground: { ms: 220, curve: "--motion-notes-curve" },
} as const;

/**
 * The Clipboard tab. `grow`: a card becoming its preview (`usePreview`), whose parts come `nextMs` after each other from `step` pixels
 * below; `shrink`: the preview going back into its card. `goneMs`: how long that takes before a copy deleted in it goes. `field`: the search
 * button becoming the field (`useSearchField`). `frame`: the white frame going to another card with the arrow keys. `pastedMs`: a card that
 * was pasted saying so; `copiedMs`: a code of a colour that was copied. `name`: the field for the name of a pinned copy opening, and that
 * name becoming the title of its card. `read`: the picture flying to where its text is read, the light passing over it once, and the lines,
 * no more than `most`, `nextMs` after each other. `skip`: the pressed app lighting up, and how long after going back it joins the others.
 * `clearMs`: how long the list is seen before all of it goes, and `turnMs` how long its cards may take to go and come one by one.
 */
export const CLIPBOARD = {
  grow: { ms: 420, waitMs: 100, partMs: 220, nextMs: 35, step: 8 },
  shrink: { ms: 300, partMs: 100 },
  goneMs: 260,
  field: { ms: 300, fadeMs: 180, waitMs: 80, wordsMs: 100 },
  frame: { ms: 220, curve: "--motion-clipboard-curve" },
  pastedMs: 700,
  copiedMs: 620,
  name: { ms: 280, outMs: 140, step: 14, small: "0.92", pop: "0.9", popMs: 320 },
  pin: { ms: 320, outMs: 140, from: { opacity: 0, scale: "0.01" }, curve: "--motion-spring" },
  read: { flyMs: 420, lightMs: 1020, lineMs: 220, nextMs: 70, most: 12, step: 8 },
  skip: { flashMs: 380, backMs: 160, comeMs: 340 },
  chip: { small: "0.8" },
  dot: { ms: 380, waitMs: 120 },
  empty: { ms: 280, outMs: 140, from: { opacity: 0, translate: "0px 6px" } },
  clearMs: 400,
  turnMs: 1500,
  ground: { ms: 220, curve: "--motion-clipboard-curve" },
} as const;

/**
 * The Shelf tab. `land`: the place something was dropped on shrinking into its card: its words and then its blue go, and the card comes.
 * `landWaitMs`: how long it waits for that card at most. `split`: the frame of the empty shelf becoming those of the places to drop on, and back.
 * `tick`: of a chosen card. `digits`: those of the number in the top line. `fill`: what a card says below its name. `zip`: copies of the
 * cards `nextMs` after each other onto that of the zip, which comes after `waitMs` from `small`; its frame flashes `flashWaitMs` after
 * they left. `gather`: how far chosen cards go toward the one that is dragged, in pixels. `turnMs`: how long the cards may take to go and
 * come one by one. `copiedMs`: how long a button says that it copied. `frame`: the frame going to another card with the arrow keys.
 */
export const SHELF = {
  land: { ms: 420, wordsMs: 100, blueMs: 260, blueWaitMs: 120, cardMs: 220, cardWaitMs: 160 },
  landWaitMs: 1500,
  split: { ms: 300, wordsMs: 220, wordsWaitMs: 120 },
  tick: { ms: 320, fadeMs: 100, outMs: 140, from: { opacity: 0, scale: "0.01" }, curve: "--motion-spring" },
  digits: { ms: 300 },
  zip: { ms: 420, nextMs: 40, comeMs: 320, waitMs: 300, fadeMs: 160, small: "0.94", flashMs: 420, flashWaitMs: 400 },
  gather: 26,
  empty: { ms: 0, outMs: 140, from: { opacity: 0 } },
  turnMs: 1500,
  copiedMs: 620,
  frame: { ms: 220, curve: "--motion-shelf-curve" },
} as const;

/**
 * The Weather tab. `ground`: behind Today or 7 days. `digits`, `icon`, `words`: what a new forecast changes, and `beside`: the large
 * icon, when the number before it gets wider. `hours`: their columns when an hour is over (`useCardMoves`). `view`: the cards when Today
 * gives way to 7 days and back: the old contents go in `outMs`, one ground takes the other's place in `ms`, and the new columns come
 * after `waitMs`, each `nextMs` after the one before, from `step` pixels. `arrive`: the card that waited splits into the cards of the
 * forecast, its corners in `cornerMs`, and what they hold comes part by part, the columns last. `second`: a place that was added: the
 * card of the first makes room, and the new one grows from the edge. `tell`: the forecast of a place that waited. `failed`: the buttons
 * under the message. `warning`, `add`: in the top row. `field`: the search button becoming the field and back; its icon changes in
 * `iconMs`, on the way back after `backMs`. `places`: the rows changing places, and `small` what a removed one shrinks to. `tag`: of the
 * primary place. `found`: the rows of the search, which rise from `foundFrom`. `unitMs`: how long after the forecasts are back their
 * degrees take another unit. `live`: an icon that plays once: the whole, a drop that falls and the lightning, in milliseconds, and how
 * far its parts go, in the 24 units of the icon; `openMs`: how long after the tab opened.
 */
export const WEATHER = {
  ground: { ms: 220, curve: "--motion-weather-curve" },
  digits: { ms: 300 },
  beside: { ms: 300, waitMs: 0, curve: "--motion-weather-curve" },
  icon: { ms: 320, fadeMs: 120, waitMs: 100, outMs: 140, from: { opacity: 0, scale: "0.5" }, curve: "--motion-spring" },
  words: { ms: 220, waitMs: 80, outMs: 140, from: { opacity: 0 } },
  hours: { ms: 380, outMs: 140, waitMs: 120, curve: "--motion-weather-curve" },
  part: { ms: 300, fadeMs: 220 },
  view: { ms: 380, outMs: 140, nowWaitMs: 160, waitMs: 100, nextMs: 30, step: 10 },
  arrive: { ms: 420, outMs: 140, cornerMs: 160, waitMs: 160, rowMs: 25, lineMs: 220, columnsMs: 260, nextMs: 35, step: 10 },
  second: { ms: 420, waitMs: 60, outMs: 140, partsMs: 160, nextMs: 30, titleMs: 280, saidMs: 340 },
  tell: { waitMs: 80, nextMs: 35 },
  failed: { ms: 320, fadeMs: 120, waitMs: 180, outMs: 140, from: { opacity: 0, scale: "0.8" }, curve: "--motion-spring" },
  warning: { ms: 220, waitMs: 80, outMs: 140, from: { opacity: 0, translate: "16px 0px" } },
  add: { ms: 220, waitMs: 80, outMs: 140, from: { opacity: 0 } },
  field: { ms: 300, iconMs: 140, backMs: 160, wordsMs: 160, wordsWaitMs: 170, curve: "--motion-weather-curve" },
  places: { ms: 400, outMs: 140, small: "0.96", curve: "--motion-weather-curve" },
  note: { ms: 380, waitMs: 40, curve: "--motion-spring" },
  tag: { ms: 300, fadeMs: 120, waitMs: 160, outMs: 140, from: { opacity: 0, scale: "0.6" }, curve: "--motion-spring" },
  found: { ms: 380, outMs: 140, waitMs: 100, curve: "--motion-spring" },
  foundFrom: "0px 8px",
  unitMs: 300,
  live: { ms: 1000, fallMs: 540, flashMs: 560, openMs: 300, nextMs: 90, cloud: 1.4, sun: 0.85, fall: 2.4, fog: 1.6, turn: 90, rock: -12 },
} as const;

/** A line that gives way to another in its place (`Words`). */
export const LINE = { ms: 220, waitMs: 80, outMs: 140, from: { opacity: 0 } } as const;

/** The icon of a tile that becomes another one (`Mark`), whose last line grows as in `line`. `endedMs`: how long a tick or a cross says that something ended. */
export const MARK = { look: { ms: 280, outMs: 280, from: { opacity: 0 } }, line: { ms: 320, fadeMs: 120, waitMs: 100, small: "0.4" }, endedMs: 1300 } as const;

/** The icon in a button that becomes another one (`Face`). */
export const FACE = { ms: 280, fadeMs: 120, waitMs: 60, outMs: 120, from: { opacity: 0, scale: "0.6" }, curve: "--motion-spring" } as const;

/** The rows of a list taking new places (`RowList`). A new one comes after `waitMs` when others make room for it, or from `above` and pushes them down. */
export const ROWS = { ms: 380, curve: "--motion-spring", outMs: 140, waitMs: 100, above: "0px -46px" } as const;

/** The pin of a row (`ListRow`), which pushes the tag beside it away. */
export const PIN = { ms: 320, fadeMs: 120, waitMs: 100, outMs: 140, from: { opacity: 0, scale: "0.4", marginInlineEnd: "-20px" }, curve: "--motion-spring" } as const;

/**
 * The System tab. `ground`: behind General, Apps or Disk. `all`: the button that comes with Apps. `digits`: those of a load, and of the
 * amount that is to be deleted. `words`: a line that says something else. `part`: how each part of a screen comes, and `outMs` how the
 * screen before it goes. `list`: a card of the loads widens into the place of the apps and goes in `goneMs`; the rows come `nextMs` after
 * each other from `step`, and the bar of each fills `barMs` later; `cardMs`: the card that said they are being read. `grow`: the row of an
 * app, or the card of what can be deleted, becoming its own screen, whose parts come after `waitMs`; on the way back the rest comes after
 * `backMs`, and the ground of the row goes in `fadeMs`. `split`: the card that waited for the disk becoming two, its corners in `cornerMs`,
 * and the bar. `tag`: of an app that hangs. `width`: a button whose words change. `news`, `tick`:
 * what came of deleting.
 */
export const SYSTEM = {
  outMs: 140,
  ground: { ms: 220, curve: "--motion-system-curve" },
  all: { ms: 220, outMs: 140, from: { opacity: 0 } },
  digits: { ms: 300 },
  words: LINE,
  part: { ms: 300, fadeMs: 220 },
  list: { goneMs: 320, goneWaitMs: 60, cardMs: 300, waitMs: 120, nextMs: 45, step: "0px -8px", barMs: 40, fillMs: 600 },
  grow: { ms: 380, waitMs: 160, nextMs: 40, step: "0px -8px", backMs: 100, fadeMs: 120 },
  split: { ms: 420, cornerMs: 160, waitMs: 160, nextMs: 30, fillWaitMs: 260, fillMs: 900, goneWaitMs: 200, goneMs: 300 },
  tag: { ms: 300, fadeMs: 120, waitMs: 160, outMs: 140, from: { opacity: 0, scale: "0.6" }, curve: "--motion-spring" },
  width: { ms: 300, curve: "--motion-system-curve" },
  news: { ms: 300, fadeMs: 220, waitMs: 80, outMs: 140, from: { opacity: 0, translate: "0px 8px" }, curve: "--motion-system-curve" },
  tick: { ms: 320, fadeMs: 120, waitMs: 140, outMs: 140, from: { opacity: 0, scale: "0.4" }, curve: "--motion-spring" },
} as const;

/**
 * The GitHub tab. `ground`: behind the chosen list. `there`: the plus of Issues and the number of what waits. `digits`: that number,
 * the time of what runs and how far a repo was cloned. `part`: how each part of a screen comes, and `outMs` how what was there before goes. `grow`: the row
 * that becomes the large card, and the card of a repo that becomes its screen, which is cut in two at `left` of its width; the other
 * parts come after `waitMs`, and on the way back after `backMs`. `split`: the card that waited becoming what was read; the rows that follow an empty card come as in it too. `log`: the
 * lines of a log that can be seen. `fill`: how far a repo was cloned, once it is. `undoMs`: how long closing an issue can be undone, as UNDO in
 * src-tauri/src/github.rs. `doneMs`, `committedMs`: how long a button says that it is done. `letters`: of the code to type. `pointMs`:
 * the pointer may pass between two commands for so long.
 */
export const GITHUB = {
  outMs: 140,
  ground: { ms: 220, curve: "--motion-github-curve" },
  there: { ms: 220, outMs: 140, from: { opacity: 0 } },
  digits: { ms: 300 },
  words: LINE,
  part: { ms: 300, fadeMs: 220 },
  grow: { ms: 380, waitMs: 160, nextMs: 40, step: "0px -8px", backMs: 100, cornerMs: 160, left: 0.62 },
  split: { ms: 420, cornerMs: 160, waitMs: 160, nextMs: 45, goneWaitMs: 200, goneMs: 300 },
  log: { waitMs: 220, nextMs: 30 },
  steps: { waitMs: 0, nextMs: 45 },
  fill: { ms: 0, outMs: 300, from: { opacity: 0 } },
  width: { ms: 300, curve: "--motion-github-curve" },
  undoMs: 5000,
  doneMs: 1100,
  committedMs: 700,
  letters: { ms: 300, fadeMs: 220, waitMs: 120, nextMs: 45, from: "0px 12px" },
  pointMs: 60,
} as const;

/**
 * The Claude Code tab. `ground`: behind the chosen list, project or place. `there`: the plus of Sessions. `digits`: how much is used.
 * `part`: how each part of a screen comes, and `outMs` how what was there before goes. `grow`: a row, or the plus, that becomes its own
 * screen, which is cut in two at `left` of its width; the other parts come after `waitMs`, and on the way back after `backMs`, when the
 * ground of the row goes as in `gone`. `ask`: a row that becomes the card of a request: its words come after `wordsMs`, the command after
 * `waitMs` and its buttons from `small` after `buttonsMs`; and back, with its words after `backMs`. `answeredMs`: how long that card says what was answered,
 * and `markedMs` how long the row does so after the press. `split`: what was added to the settings becoming the sessions. `first`: the card that said there are none
 * becoming the first row. `fill`: a bar, each after the one before it. `lines`: what a command wrote. `tools`: from where the last tool
 * comes. `width`: a button whose words change. `undoMs`: how long deleting can be undone, as UNDO in src-tauri/src/claude.rs. `addedMs`,
 * `startedMs`, `copiedMs`: how long a button says that it is done.
 */
export const CLAUDE = {
  outMs: 140,
  ground: { ms: 220, curve: "--motion-claude-curve" },
  there: { ms: 220, outMs: 140, from: { opacity: 0 } },
  digits: { ms: 300 },
  part: { ms: 300, fadeMs: 220 },
  grow: { ms: 380, cornerMs: 160, waitMs: 160, nextMs: 40, step: "0px -8px", backMs: 100, left: 0.48, gone: { waitMs: 280, ms: 200 } },
  ask: { ms: 380, wordsMs: 100, waitMs: 160, buttonsMs: 200, buttonMs: 280, buttonFadeMs: 120, nextMs: 40, small: "0.6", backMs: 80, goneWaitMs: 100, goneMs: 280 },
  answeredMs: 700,
  markedMs: 1800,
  split: { ms: 420, cornerMs: 160, waitMs: 160, nextMs: 60, goneWaitMs: 260, goneMs: 300 },
  first: { ms: 380, cornerMs: 160, waitMs: 180, nextMs: 50, goneWaitMs: 200, goneMs: 300 },
  fill: { ms: 600, waitMs: 100, nextMs: 60 },
  lines: { ms: 300, waitMs: 100, nextMs: 30 },
  tools: { slide: "0px -32px", glide: { ms: 380, curve: "--motion-spring", outMs: 140 } },
  width: { ms: 300, curve: "--motion-claude-curve" },
  undoMs: 5000,
  addedMs: 1500,
  startedMs: 400,
  copiedMs: 900,
} as const;

/**
 * The Tailscale tab. `copiedMs`: how long a button says that it copied. `map`: the size of the map in pixels, and where the circles stand on
 * it: this computer in the middle, and the spots around it from the nearest device on; `above`: its name is over the circle.
 *
 * `ground`: behind the chosen view. `digits`: those of a latency. `there`: what only some devices or files have, and what did not work (`said`).
 * `card`: what is known of a device giving way to what is known of another. `grow`: the map opening: this computer, then every line `nextMs`
 * after the one before it, its circle after `circleWaitMs`, and the button for the others after `moreWaitMs`. `glide`: a device going to
 * another spot, and one that comes or goes. `ring`: around the chosen one. `dotMs`: the dot of a ping, one way. `exit`: the colour of the exit
 * node running along its line, its circle taking it `circleWaitMs` after the change, and running back in `backMs`. `connect`: the card that
 * said there is no connection splitting into the two cards, the three dots of its icon flying to the first circles, `dot` being their radius
 * and `dots` their places in the 16 units of the icon; the other lines follow after `linesMs`, the top row after `headMs` and the words after
 * `wordsMs`. `sent`: the bar of a file shrinking into its tick. `share`: a new port comes this long after its form has gone, and its address
 * is written in `writeMs`.
 */
export const TAILSCALE = {
  copiedMs: 900,
  ground: { ms: 220, curve: "--motion-tailscale-curve" },
  digits: { ms: 300 },
  there: { ms: 220, outMs: 140, from: { opacity: 0 } },
  said: { ms: 220, outMs: 140, from: { opacity: 0, translate: "0px 12px" } },
  card: { ms: 220, outMs: 140, waitMs: 80 },
  grow: { ownMs: 380, waitMs: 80, nextMs: 45, lineMs: 300, circleWaitMs: 180, circleMs: 380, fadeMs: 120, small: "0.4", moreWaitMs: 600, moreMs: 180 },
  glide: { ms: 380, outMs: 140, curve: "--motion-spring" },
  ring: { ms: 320, curve: "--motion-spring" },
  dotMs: 420,
  exit: { waitMs: 240, ms: 420, circleWaitMs: 600, backMs: 300 },
  connect: {
    waitMs: 100,
    ms: 420,
    cornerMs: 160,
    flyMs: 480,
    dot: 1.6,
    dots: [
      { x: 8, y: 3.8 },
      { x: 3.6, y: 12 },
      { x: 12.4, y: 12 },
    ],
    headMs: 300,
    wordsMs: 360,
    linesMs: 420,
    fadeMs: 220,
  },
  sent: { ms: 320, tickWaitMs: 200, tickMs: 320, fadeMs: 120, small: "0.4" },
  share: { waitMs: 160, writeWaitMs: 240, writeMs: 480 },
  map: {
    width: 320,
    height: 184,
    centre: { x: 160, y: 92 },
    spots: [
      { x: 72, y: 38, above: true },
      { x: 248, y: 38, above: true },
      { x: 44, y: 92 },
      { x: 276, y: 92 },
      { x: 72, y: 147 },
      { x: 248, y: 147 },
    ],
  },
} as const;

/** A number running to another (`Countdown`). */
export const COUNTDOWN = { ms: 900 } as const;

/** A list that is locked (`Locked`): the turn of the Refresh icon, the row shaken when it still is, in pixels, and how long its cards may still come one by one. */
export const LOCKED = { turnMs: 600, shakeMs: 320, shake: [0, -4, 4, -3, 2, 0], backMs: 1000 } as const;

/**
 * What the player shows giving way to what comes next (`useGiveWay`). The cover before shrinks to `small`, and the new one
 * grows from there; the words fade; a liked heart swells to `heart`. `waitMs`: how much later the new one comes.
 */
export const SONG = { ms: 420, wordsMs: 220, outMs: 140, waitMs: 80, small: "0.85", heart: "1.25" } as const;

/** How far the playlists of a service slide when those of the other one take their place, in pixels. */
export const SERVICE_STEP = 64;

/** The songs of the queue moving up; a new list comes in one song after the other. */
export const QUEUE = { ms: 450, step: 35 } as const;
