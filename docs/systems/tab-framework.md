# Tab framework

The open island shows one tab at a time, picked from a bar of icons. This document covers what every
tab has in common: how it is registered, when it is mounted, how it keeps its state while the island is
closed, and how a tab that fails is kept from taking the island down. Each tab's own document is in
[`docs/tabs/`](../tabs/).

## Purpose

- Let a tab be added with one folder and one line.
- Keep a tab's state, such as half-written text, when the island closes, without keeping its work running.
- Keep a mistake in one tab inside that tab.

## Files

| File | Role |
|---|---|
| [`src/tabs/index.ts`](../../src/tabs/index.ts) | `Tab`, `TABS` (the list, in order) and `neighbour` |
| [`src/tabs/TabBoundary.tsx`](../../src/tabs/TabBoundary.tsx) | Catches a failing tab and shows a retry screen |
| [`src/tabs/<name>/`](../../src/tabs/) | One folder per tab: its panel, and anything only it uses |
| [`src/island/TabBar.tsx`](../../src/island/TabBar.tsx) | The bar of icons |
| [`src/island/OpenIsland.tsx`](../../src/island/OpenIsland.tsx) | The selected tab, which tabs are mounted, the missed list before them |
| [`src/assets/styles/island.css`](../../src/assets/styles/island.css) | The open island's layout, the tab bar, `.panel` |
| [`src/assets/styles/tabs/`](../../src/assets/styles/tabs/) | Each tab's styles, `<id>.css` |

## How it works

### A tab

Each tab is one entry in `TABS`:

| Field | What it is |
|---|---|
| `id` | The tab's name, the same as its folder in `src/tabs/` |
| `title` | The name of its text in [`src/i18n/`](../../src/i18n/); shown under the icon while the pointer is on it, and read by screen readers |
| `icon` | The name of its icon in [`src/assets/icons/tabs/`](../../src/assets/icons/tabs/); `TabIcon` draws it in its outline version or, when selected, its filled version |
| `Panel` | The tab's content |

The order of `TABS` is the order in the bar. The first tab is the home page.

### The bar

`TabBar` draws the home tab on the left, always visible, and the others after it in a strip that
scrolls sideways with the mouse wheel. While the pointer is on an icon, the tab's title shows under it;
the home tab's title is aligned to the left so it does not run over the island's edge.

The bar is a standard tab list: `role="tablist"`, each icon a `tab` that controls the one `tabpanel`, and
only the selected tab in the tab order. Its keys are in [input.md](input.md).

### Which tab shows

`OpenIsland` keeps the selected tab; it starts at the home page and stays the same when the island
closes and opens again.

Each time the island opens with missed events, the missed list shows in place of the tab until the user
picks one; see [events.md](events.md). Opened from the capsule of a timer, the calendar, the weather or the music, the island shows that tab instead
(`wanted` in `OpenIsland`). A tab leads to another one with `useOpenTab` ([`open.ts`](../../src/tabs/open.ts)), as the cards of the home page do. What it is to show there is asked for in the other tab's own folder outside `src/tabs/`, such as `wantNote` in [`src/notes/wanted.ts`](../../src/notes/wanted.ts) and `showDay` in `src/calendar/store.ts`. A tab with a shortcut of its own is shown by it; see [input.md](input.md#the-shortcuts).

### Keeping a tab

A tab is mounted the first time it is shown. From then on it stays mounted inside React's `Activity`:

| | Visible | Hidden |
|---|---|---|
| When | The island is open, the tab is selected, and the missed list is not showing | Every other time |
| State (`useState`, text in fields) | Kept | Kept |
| Effects (`useEffect`) | Run | Cleaned up, and run again when it shows |
| On screen | Yes | No |

So a tab never opened costs nothing, and a tab once opened keeps what the user typed. But nothing inside
a tab runs while it is hidden: a timer, a poll or a subscription in a tab stops when the island closes
or another tab is picked.

### What is drawn again

`OpenIsland`, `TabBar` and each tab's panel are `memo` components: the pointer or a capsule on the
closed island does not draw them again. This holds only while their props stay the same, so functions given to
them are made with `useCallback`.

### When a tab fails

Each tab is wrapped in its own `TabBoundary`. When a tab throws while it is drawn, only that tab is
replaced by a message that the tab could not be opened and a Try again button,
which draws it again. The island and the other tabs keep working.

Like every React error boundary, it catches errors while drawing, not in event handlers or after an
`await`. A tab handles those itself.

### Layout

The open island is laid out at its full size even while closed; see [island.md](island.md). Under the
tab bar, every tab gets the same content area, 608×224, as `.panel`. Switching tabs fades the new panel in.

## Adding a tab

1. Plan it with the user, and write the plan as its document in [`docs/tabs/`](../tabs/).
2. Check its page in Figma; see [figma.md](../design/figma.md).
3. Make `src/tabs/<name>/<Name>Panel.tsx`: a component without props, whose root has the tab's name as its class and fills the height. Make
   `src/assets/styles/tabs/<name>.css`, with everything nested under that class, and import it in `src/assets/styles/index.css`.
   [`WeatherPanel.tsx`](../../src/tabs/weather/WeatherPanel.tsx) is one to look at.
4. Give it its icon by name. If the icon is not in `src/assets/icons/tabs/` yet, export it from Figma;
   see [theme.md](theme.md#an-icon).
5. Add its texts to every file in `src/i18n/`, its title under `tabs` and the rest under the tab's own name.
   Then add a line to `TABS` in `index.ts`.
6. Use the shared components in [`src/ui/`](../../src/ui/); see [ui.md](ui.md).
7. Move any work that must go on while the island is closed out of the tab.
8. When the screens match the design, talk their motion over with the user, and add what was chosen; see
   [design-language.md](../design/design-language.md#motion).

## Rules

- **One folder per tab.** Everything only that tab uses lives in its folder, except its style sheet,
  which is in `src/assets/styles/tabs/`. A tab does not import from another tab.
- **A tab's styles stay inside it.** Each tab's CSS is nested under its own root class, such as `.home`,
  so it cannot change another tab.
- **No background work inside a tab.** Hidden tabs have no running effects. Work that must continue while
  the island is closed lives outside the tab. The timers, the weather, the music, the calendar, the notes and the copies are the examples: Rust keeps them (`timers.rs`), `rustState` brings them over, and
  [`src/timers/`](../../src/timers/) hands them to the tab, the notch and the capsule.
- **A failing tab closes only itself.**
- **No interface text in a component.** Titles and everything a tab shows are in `src/i18n/`. A component that
  shows a text calls `useLanguage`; see [language.md](language.md).

## Testing

There are no tests for the tab framework yet. By hand: type something into a new note, close the
island and open it again; the text is still there.

## Known gaps

- The tabs that are not in `TABS` are designed in Figma and not written yet.
- The fixed settings tab on the right does not exist.
- The user cannot turn tabs on or off, or reorder them; `TABS` is fixed in code.
- Folders of tabs do not exist.
- The `TabBoundary` screen is not in Figma.
