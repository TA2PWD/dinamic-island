# Figma

Every screen of Knoll is designed in Figma before it is coded. This document explains how the
Figma file is organised, how to find a screen in it, how it maps to the code, and the rules for changing
it. What the design looks like, its colours, type and motion, is in
[design-language.md](design-language.md).

- **File:** [Knoll](https://www.figma.com/design/E8yxhHnT8YtPdW48F7XLj6/Knoll)
- **File key:** `E8yxhHnT8YtPdW48F7XLj6`

Inside the file, page, frame and layer names, labels and descriptions are in Turkish. The documents name
them in English, and give each page's node id, so a page can be opened without knowing its Turkish name.

## Purpose

- Be the source of truth for how every screen looks and behaves. When the code and Figma disagree about
  what the user sees, Figma is right, or the user decides.
- Hold the design system the code is built from: variables, text styles, icons and components.
- Show every tab before it is built, so it can be planned with the user.

## Pages

Pages are in this order, grouped under divider pages. The ids open a page directly.

| Group | Page | Id | Holds |
|---|---|---|---|
| | Cover | `177:29024` | The file's cover |
| | Foundations and components | `9:266` | Variables, text styles, icons and every shared component |
| | Tab icons | `135:1670` | Every tab icon, normal and selected, in bar order |
| | Logo | `507:345` | The logo: the mark, the wordmark, the slogan in both languages, its two motions (the intro for outside the app, the short one for inside it), and where the logo is used |
| Island | Closed island | `0:1` | Every closed state, every event, the priority rules, and their transitions |
| Island | Open island | `17:703` | The open island's shell, tab bar, and its transitions and timings |
| Island | Backgrounds | `192:35870` | The island on white, black, dark and colourful backgrounds |
| Island | Prototype | `198:29338` | The clickable version |
| Island | Settings | `146:1589` | The settings tab |
| Island | System tray | `391:338` | The icon beside the clock, its menu and their states |
| Setup | Setup | `385:2331` | Installing, updating and repairing the app, and the parts of the Setup group |
| Setup | Removal | `385:2332` | Removing the app |
| Daily | Home | `23:703` | Tab |
| Daily | Music | `27:703` | Tab |
| Daily | Calendar | `33:703` | Tab |
| Daily | Timer | `37:703` | Tab |
| Daily | Notes | `45:757` | Tab |
| Daily | Clipboard | `51:757` | Tab |
| Daily | Search | `54:757` | Tab |
| Daily | Shelf | `131:1582` | Tab |
| Daily | Weather | `112:1498` | Tab |
| Development | GitHub | `60:757` | Tab |
| Development | EAS | `64:892` | Tab |
| Development | SSH | `69:975` | Tab |
| Development | Tailscale | `72:1057` | Tab |
| Development | Claude Code | `82:1139` | Tab |
| Development | Docker | `133:12302` | Tab |
| Development | Devices | `97:6579` | Tab |
| Development | Tools | `125:1582` | Tab |
| Communication and files | Slack | `94:6689` | Tab |
| Communication and files | Google Drive | `132:11594` | Tab |
| Communication and files | Downloads | `115:8733` | Tab |
| Computer | System | `102:7240` | Tab |
| Computer | Network | `479:37200` | Tab |
| Computer | Sound | `118:1552` | Tab |
| Computer | Capture | `105:7908` | Tab |
| Computer | Screen time | `100:6834` | Tab |

Each page maps to a part of the documentation:

| Figma | Documentation |
|---|---|
| Foundations and components | [design-language.md](design-language.md), [ui.md](../systems/ui.md) |
| Tab icons | [tab-framework.md](../systems/tab-framework.md) |
| Closed island | [island.md](../systems/island.md), [events.md](../systems/events.md) |
| Open island | [island.md](../systems/island.md), [tab-framework.md](../systems/tab-framework.md) |
| System tray | [tray.md](../systems/tray.md) |
| Setup, Removal | [installer.md](../systems/installer.md) |
| A tab's page | Its document in [`docs/tabs/`](../tabs/) |

## How a page is laid out

### A tab's page

Every tab page, and Settings, follows the same layout:

- **The main frame**, named after the tab, on the left:
  - A title: the tab's name and one sentence about it.
  - One frame per scene. Each has a label with the scene's name and what it shows, then the open island
    with that scene.
  - Interactions: small frames with a pointer, each labelled with what a click or hover does.
  - Other screens: screens that are not a main scene, such as empty states or details.
- **Parts**, a section on the right: the components only this tab uses, with their states as variants,
  and its own icons.

Each scene's island is an instance of `Panel`, and the scene's content goes into its `Content` slot, the
608×224 area under the tab bar. A detail screen without the tab bar uses `Detail Panel`.

### Closed island

- **The closed island frame:** the resting states, also with a clock of 12 hours, the side island, and the "when an event arrives"
  rules: the priority order, which events show at once, which wait, and the order of traces. Under it,
  a table of every event, grouped by area, with its duration, its capsule, and the notch after it.
- **Transitions:** each change between notch, capsule and thin line, and the side island splitting off, with its timings in milliseconds.

### Open island

The open island's shell, and its transitions: opening and closing, changing tabs, with the side island,
from the thin line, and a folder opening. A timings section gives each one's timings and curves. The
"Kaçırdıkların" scene is the missed list, which shows first when the island opens with something missed:
a header row (`size/row/header-height`) with a `Button`, then `List Row` instances, the newest first.

### System tray

Laid out like a tab's page. The menu stands above a drawn taskbar, and a table under it says what each row does and whether it
works while the island is stuck. Its Parts section has the menu and the notch at its top in their states, the menu's row, the states of the icon and the
`tepsi/` icons.

The timings of the menu's motion are in the section `Hareketler` (`458:3096`), under `Parçalar`.

### Setup and Removal

Laid out like a tab's page, with the flow from the first shape to the last at the top. The scenes use `Setup Panel`, the open
island without its tab bar, and the other screens `Detail Panel`. The Parts section of Setup serves both pages.

### Foundations and components

| Section | Holds |
|---|---|
| Island | The `Island` component set: every closed state of the island |
| Parts | Small icons and parts used by the island, such as the shoulders |
| Colour | The colour variables |
| Type | The text styles |
| Size | Sizes, corner radii and spacing |
| Side island | The `Side Island` component |
| Tab | `Tab Icon Button` and every tab icon, normal and selected |
| Tip | The tooltip under a tab icon |
| Shared components | `Button`, `Icon Button`, `Tab Item`, `Tabs`, `Tab Folder`, `Switch`, `Tag`, `Icon Tile`, `List Row`, `Card`, `Panel`, `Detail Panel` |

### Prototype

The clickable version, opened with the play button at the top right. It is built from copies of the tab
scenes, one frame per tab and scene, plus the closed island. A copy does not follow its original: when a
tab's design changes, its copy here must be replaced.

It has three flows. "Ada" starts at the closed island, shows a capsule and opens on hover. "Klasörler"
starts at the open island with its tab folders. "Kaçırılanlar" starts with the missed capsule; pointing
at the island or pressing "Göster" opens the missed list. Leaving the list keeps the notch's trace.
"Temizle" or a tab goes on to the tabs.

## Names

| What | Language and form | Example |
|---|---|---|
| Components | English | `List Row`, `Clock Card`, `Tab Tile` |
| Component descriptions | Turkish | |
| Variant properties and values | Turkish | The `Island` set's shape and state |
| Pages, frames, layers, labels | Turkish | |
| Styles | English, `Group/Name` | `Text/Primary`, `Status/Error Soft` |
| Variables | English, lower case, `group/name` | `color/status/error-soft`, `size/notch/height` |

A variable's CSS name follows it: `color/status/error-soft` is `--color-status-error-soft`. Each variable
carries this name as its code syntax, so Figma's code view and the design-context tools show
`var(--color-status-error-soft)`, the same as the code. Colour styles are bound to the `color/`
variables. The `Docs/` and `Illustration/` styles are for the Figma pages only, never for the app.

## Figma and the code

| Figma | Code |
|---|---|
| Variables and text styles | [`src/assets/theme/`](../../src/assets/theme/); see [theme.md](../systems/theme.md) |
| `Island` | The shapes in [`Island.tsx`](../../src/island/Island.tsx) and [`shape.ts`](../../src/island/shape.ts) |
| `Panel` | [`OpenIsland.tsx`](../../src/island/OpenIsland.tsx) |
| `Tab Icon Button` | [`TabBar.tsx`](../../src/island/TabBar.tsx) |
| The `sekme/`, `sekme-dolu/` and `ikon/` icons | SVG files in [`src/assets/icons/`](../../src/assets/icons/) |
| `Button`, `List Row`, `Icon` | [`src/ui/`](../../src/ui/) |
| The "when an event arrives" rules on Closed island | [`queue.ts`](../../src/events/queue.ts), [`catalogue.ts`](../../src/events/catalogue.ts) |
| The timings on Closed island, Open island, System tray, Home, Music, Calendar, Timer, Notes, Clipboard, Shelf, Weather, System, GitHub, Claude Code, Sound, Search and Tools | [`motion.css`](../../src/assets/theme/motion.css) |

## Changing the file

- **Build with what exists.** Use the existing components and variables. Never set a colour or a font
  size by hand.
- **Start a screen from `Panel`,** and a detail screen from `Detail Panel`. For rows, cards, buttons and
  tabs use `List Row`, `Card`, `Button`, `Icon Button`, `Tab Item`, `Tab Folder`, `Switch`, `Tag` and
  `Icon Tile`.
- **Name it as the rest.** Component names in English, their descriptions in Turkish; see [Names](#names).
- **Draw each screen once.** Before adding a screen, look for one that shows the same or nearly the same. Change that one so that it
  serves both, and say in its label when it shows; do not draw a second one beside it. This holds for settings, connecting, empty
  states and every other shared screen. A new feature's own section holds only what is found nowhere else.
- **Keep the file clean.** Delete rejected options and trial frames.
- **Check every change.** Take a screenshot and look for overflow and overlap.
- **Keep the prototype in step.** When a tab's scene changes, replace its copy on Prototype.
- **Keep the rules in step.** A change to the "when an event arrives" rules is a change to the event
  queue, and the other way round; see [events.md](../systems/events.md).

## For agents

- Open a page with its id from the table above. Read its structure first, then take screenshots of the
  frames you need, then read the design context of the one you build.
- The labels and descriptions on a page are part of the design: they say what a scene shows and what an
  interaction does.
- Do not change the file unless the user asks. Before changing it, read the Figma skills that come with
  the Figma tools.

## Known gaps

- The `TabBoundary` screen, which says that a tab could not be opened, is not in Figma.
