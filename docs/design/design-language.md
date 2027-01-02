# Design language

How Knoll looks, moves and speaks. These are the rules every screen follows, in Figma and in
code. The values live in Figma (the Foundations and components page, `9:266`) and in
[`src/assets/theme/`](../../src/assets/theme/); this document gives their meaning and when to use each. How
the Figma file is organised is in [figma.md](figma.md); how the values reach the code is in
[theme.md](../systems/theme.md).

## Principles

- **Part of the screen, not a window.** The island hangs from the top edge and curves into it. It
  should feel like the screen's own edge, not an app on top.
- **Quiet until needed.** Closed, it shows only the time and date. Colour, motion and text appear when
  something happens, and leave when it is over.
- **Colour means something.** A colour is never decoration: green is done, red is broken, and so on.
- **Short and plain.** One or two lines, in everyday words.

## Surface

- **Dark and flat.** The island's surface is `color/background/surface`. Cards inside it are one tone
  lighter, `color/background/card`. No gradients, no textures.
- **Shoulders.** Where the island meets the top edge of the screen, it curves outward into it, like a
  notch. The capsule and the thin line have no shoulders.
- **Edge light.** Every state of the island has a thin light on its outer edge (`Elevation/Island Edge`,
  using `color/border/edge`). On a black background, it is what separates the island.
- **Shadow.** The capsule and the open island also cast a shadow (`--elevation-capsule`,
  `--elevation-panel`). On a white background, the shadow is enough.

The Backgrounds page in Figma (`192:35870`) checks the island on a white window, a black window, a
dark code editor, and colourful and light wallpapers. A change to the surface, edge or shadow is checked
there.

## Colour

Every colour is a `color/` variable. Use the variable, never a raw value.

### Surface and text

| Variable | Use |
|---|---|
| `color/background/surface` | The island itself |
| `color/background/card` | A card inside the island |
| `color/background/glass` | The tray's menu while the island is hidden: what is behind it shows through, blurred |
| `color/text/primary` | Main text |
| `color/text/secondary` | Secondary text, idle state |
| `color/border/divider` | Thin dividers |
| `color/border/edge` | The island's edge light |
| `color/border/focus` | The keyboard focus ring |
| `color/fill/selected` | A selected row or tab, a secondary button, a tag |
| `color/fill/hover` | A hovered card, the background of a neutral icon |
| `color/state/hover`, `color/state/pressed` | A tint over a button while hovered or pressed; the `-inverse` versions for light buttons |

### Meaning

| Variable | Means |
|---|---|
| `color/status/success` | Succeeded, done, on, online |
| `color/status/error` | Error, broken, dropped, recording |
| `color/status/warning` | Attention, waiting for approval, a limit approaching |
| `color/status/progress` | A running job, a timer |
| `color/status/info` | A file, a download, information |
| `color/accent/notification` | A notification, a background job running |
| `color/accent/music` | Music |
| `color/accent/note` | Notes |

Each has a `-soft` version: the same colour, translucent, for the background behind an icon and for
badges. The colour itself goes on the icon or a small mark; the soft version goes behind it.

## Type

Geist for everything; Geist Mono for code, commands and logs. Only two weights: Regular and SemiBold.

| Style | Use |
|---|---|
| `Display/Large` | The home page's clock |
| `Display/Medium` | A large value on a card |
| `Heading/Large` | A detail screen's title, the playing song |
| `Heading/Medium` | A card's title |
| `Body/Medium` | Text |
| `Body/Medium Strong` | A row's or a card's title |
| `Label/Medium` | Buttons and tabs |
| `Caption/Medium` | Secondary information |
| `Body/Small Strong` | The closed island: the time, a value |
| `Body/Small` | The closed island: the date |
| `Label/Small` | A capsule's first line |
| `Caption/Small` | A capsule's second line |
| `Code/Medium` | Commands and logs |

- The open island uses the `Medium` sizes; the closed island and the capsule use the `Small` sizes.
- The smallest size is 11 px (`Caption/Small`). Nothing is smaller.
- Numbers that change in place, such as a clock, use tabular figures so they do not shift.

## Legibility

- The contrast between text and its background is at least 4.5.
- On a `-soft` background, such as a button, tag or badge, the text is `color/text/primary`. The colour
  is carried by the background and the icon, not the text.
- Disabled items are the only exception.

## Size and space

The island's own sizes, of the notch, capsule, thin line, side island, open island, tab bar and
tooltip, are the `size/notch/`, `size/capsule/`, `size/line/`, `size/side/`, `size/panel/`, `size/tab/`
and `size/tip/` variables in Figma. In code they are in
[`island.ts`](../../src/assets/theme/island.ts). The keyboard focus ring is `size/border/focus` thick.

The open island is the same for every tab: a tab bar on top, and under it a content area of 608×224.
In it, a header row is 32 high and a list row 44.

| Radius | Use |
|---|---|
| `size/radius/xs` | Small marks |
| `size/radius/sm` | Icon backgrounds |
| `size/radius/md` | Rows |
| `size/radius/lg` | Cards |
| `size/radius/full` | Buttons and tabs |

| Space | Use |
|---|---|
| `size/space/2xs` | Between lines of a row |
| `size/space/xs` | Between an icon and its text |
| `size/space/sm` | Between buttons, between cards |
| `size/space/md` | Inside a row |
| `size/space/lg` | Inside a card, and from the island's edge |
| `size/space/xl` | Between sections |

## Logo

- **The mark** is a K: a light stem, and the notch of the island lying on its side as an orange hill. It is `icon.svg`; up to 24 px a K drawn for 16 px
  takes its place.
- **The wordmark** is the mark with "noll" beside it, in `assets/brand/logo-dark.svg` and `logo-light.svg`. On a light background the stem and the letters turn dark; the hill
  stays orange.
- **The slogan** is "Gerekince büyür" in Turkish and "Small until you need it" in English.
- **Its two motions** are on the Logo page (`507:345`): the intro for outside the app, the short one for inside it.

## Icons

- **Line icons:** thin stroke, round caps and joins, drawn on a 16 px grid with a 1.5 stroke, in the
  colour of their text or tone.
- **Tab icons:** larger, an outline while normal and filled while selected. Each tab's icon and how it
  fills are on the Tab icons page (`135:1670`).
- **Brand logos** appear only as tab icons (Claude, Slack, Expo, Google Drive, Docker), drawn in one
  colour like the other icons. Everywhere else a generic icon is used.

## Buttons

| Button | Look | Place |
|---|---|---|
| Primary | Light background, dark text | Always on the right |
| Secondary | Dark background, light text | On the left |

- States: hover, pressed, focus, loading, disabled. The hover and pressed tints come from
  `color/state/`; the keyboard focus ring from `color/border/focus`.
- In a capsule, the coloured button is on the right and the secondary one on the left.

## Motion

- **The spring.** Opening, the capsule and selecting a tab use a spring with a slight overshoot
  (`--motion-spring` in [`motion.css`](../../src/assets/theme/motion.css), where every timing is).
- **Closing** uses a quick curve without overshoot.
- **One shape grows into the next.** A capsule grows out of the notch and shrinks back into it; the open
  island grows out of the notch. The old content fades out first, the surface changes, the new content
  fades in.
- **Changing tabs:** the new content comes in from the side the new tab is on.
- **A folder** expands to the right after the pointer rests on it, pushing the tabs on its right along.
- **Reduced motion.** With the system's reduced-motion setting, nothing animates.

Every transition's timings and curves are in the Timings section of the Closed island (`0:1`), Open
island (`17:703`), System tray (`391:338`), Home (`23:703`), Music (`27:703`), Calendar (`33:703`), Timer (`37:703`), Notes (`45:757`), Clipboard (`51:757`), Shelf (`131:1582`), Weather (`112:1498`), System (`102:7240`), GitHub (`60:757`), Claude Code (`82:1139`), Sound (`118:1552`), Search (`54:757`) and Tailscale (`72:1057`) pages.

## Writing

- The interface is in Turkish and English; see [language.md](../systems/language.md).
- In a clock of 12 hours the sign for the half of the day is part of the time in the notch. Beside a display-size
  clock it is small, `Heading/Large`, and in the secondary colour.
- Text is short and plain. A line of text fits on one or two lines.
- Sample data uses `deniz` as a person's name, and `deniz@ornek.com` and `deniz@sirket.com` as accounts.

## Known gaps

Where the code does not follow this yet:

- Changing tabs only fades the new content in; it does not come in from the side.
- Only the secondary button exists, with its hover and focus states; see [ui.md](../systems/ui.md).
