# UI

The code counterpart of the Figma foundations and components: design tokens as CSS variables, and the
few shared components tabs build with. What the colours mean and how things should look is in
[design-language.md](../design/design-language.md); this document covers how that reaches the code.

## Purpose

- Give the code the same colours, sizes, shadows and text styles as Figma, under the same names.
- Give tabs shared components, so the same thing looks the same everywhere.
- Let colour carry meaning through one attribute, `data-tone`.

## Files

| File | Role |
|---|---|
| [`src/assets/styles/`](../../src/assets/styles/) | Every style sheet; see [theme.md](theme.md) |
| [`src/main.tsx`](../../src/main.tsx) | Loads the theme and the style sheets |
| [`src/ui/Button.tsx`](../../src/ui/Button.tsx) | `Button` |
| [`src/ui/Switch.tsx`](../../src/ui/Switch.tsx) | `SwitchRow`, `Switch`. The rows of the tray's menu have the same switch |
| [`src/ui/ListRow.tsx`](../../src/ui/ListRow.tsx) | `ListRow` |
| [`src/ui/Locked.tsx`](../../src/ui/Locked.tsx) | `Locked` |
| [`src/ui/Swap.tsx`](../../src/ui/Swap.tsx) | `Swap` |
| [`src/ui/Digits.tsx`](../../src/ui/Digits.tsx) | `Digits` |
| [`src/ui/useCardMoves.ts`](../../src/ui/useCardMoves.ts) | `useCardMoves`: moves the cards of a grid to their new places; with `glide` in a time and curve of the list's own; with `fromNone` the first card of an empty list comes too; with `oneByOne` they come, and go, one after the other; with `slide` a new one slides in instead of growing |
| [`src/ui/moves.ts`](../../src/ui/moves.ts) | What moves one look of a tab into the next: `spotIn` and `seenIn` tell where something lies in the stage, `lay` puts something there only while it moves, `glideGround` takes one ground from card to card, `comeIn` lets the parts come one after the other, `flyName` takes a name to its new place, `leave` lets the screen before go, `cutIntoRows` splits a card that waited into what was read, and `openScreen` and `closeScreen` make a row or a card into the cards of its own screen and back. Weather, System, Claude Code, GitHub, Sound and Tailscale |
| [`src/ui/glideFrame.ts`](../../src/ui/glideFrame.ts) | `glideFrame`: with the arrow keys one frame glides from card to card and takes the size of the next. Clipboard, Shelf and Search |
| [`src/ui/useComes.ts`](../../src/ui/useComes.ts) | `useComes`: for something that is only there at times, such as a button: it comes when it is drawn, and a copy of it goes when it no longer is; `waitMs` lets what was there go first, and with `to` it goes another way than it came |
| [`src/ui/useCameBack.ts`](../../src/ui/useCameBack.ts) | `useCameBack`: whether a locked list can be read since just now, so that its cards come one after the other |
| [`src/ui/useJustShown.ts`](../../src/ui/useJustShown.ts) | `useJustShown`: whether a tab has only just come on show, so that what changed while it was hidden does not move |
| [`src/ui/quiet.ts`](../../src/ui/quiet.ts) | `Quiet` and `useQuiet`: whether the tab is quiet since just now, for the parts deep in it |
| [`src/ui/Words.tsx`](../../src/ui/Words.tsx) | `Words` |
| [`src/ui/Mark.tsx`](../../src/ui/Mark.tsx) | `Mark`; `useMarkGrows`: the last line of an icon grows; `useJustEnded`: whether something has only just ended, for as long as a tick says so |
| [`src/ui/Doing.tsx`](../../src/ui/Doing.tsx) | `Face` and `DoingButton` |
| [`src/ui/RowList.tsx`](../../src/ui/RowList.tsx) | `RowList` |
| [`src/ui/Undo.tsx`](../../src/ui/Undo.tsx) | `Undo` |
| [`src/ui/NotePlace.tsx`](../../src/ui/NotePlace.tsx) | `NotePlace` |
| [`src/ui/markOver.ts`](../../src/ui/markOver.ts) | `markOver`: marks the row under the pointer with `data-over`, as a copy of it on its way out knows nothing of the pointer |
| [`src/ui/useWidth.ts`](../../src/ui/useWidth.ts) | `useWidth`: something whose words change glides to its new width |
| [`src/ui/Icon.tsx`](../../src/ui/Icon.tsx) | `Icon`, `TabIcon` and `WeatherIcon` |
| [`src/ui/tone.ts`](../../src/ui/tone.ts) | `Tone` |
| [`src/assets/styles/ui.css`](../../src/assets/styles/ui.css) | The tones and the shared components' styles |

## How it works

### Tokens

The tokens are the Figma variables as CSS variables, named the same way: the Figma variable
`color/status/error-soft` is the CSS variable `--color-status-error-soft`. They live in
[`src/assets/theme/`](../../src/assets/theme/), with the fonts and icons; see [theme.md](theme.md). The
ones components use most:

| Group | Variables | Used as |
|---|---|---|
| `--color-background-*` | The island's surface, cards | `background` |
| `--color-text-*` | Primary and secondary text | `color` |
| `--color-status-*`, `--color-accent-*` | The meaning colours, each with a `-soft` version | Through `data-tone` |
| `--color-fill-*`, `--color-state-*` | Selected and hover fills, hover and pressed tints | `background` |
| `--color-border-*` | Dividers, the island's edge light, the focus ring | `border`, `outline`, `filter` |
| `--size-radius-*`, `--size-space-*` | Corner radii and gaps, from `xs` to `xl` | `border-radius`, `gap`, `padding` |
| `--elevation-*` | The edge light, and the capsule's and the open island's shadows | `filter` |
| `--text-*` | Text styles, matching the Figma styles `Display/`, `Heading/`, `Body/`, `Label/`, `Caption/`, `Code/` | The `font` shorthand |

A text style is one value for `font`: `font: var(--text-label-medium)`. The display styles also have a
`-spacing` variable for `letter-spacing`.

### Base styles

`base.css` sets up the page for an island instead of a web page: a transparent
background, `--text-body-medium` as the default text, no text selection, and no
margins. With `prefers-reduced-motion`, every animation and transition is turned off.

### Tones

A tone is a colour chosen by meaning. `Tone` lists the tones in use: `neutral`, `success`, `error`,
`warning`, `progress`, `info` and `notification`. An element with `data-tone` gets two variables from `ui.css`:

- `--tone`: the colour, for icons and coloured text,
- `--tone-soft`: its soft version, for the background behind an icon.

Components take a `tone` and set `data-tone`; their styles use only `--tone` and `--tone-soft`. Adding a
tone means a line in `Tone` and a rule in `ui.css`.

### Components

| Component | Figma | What it is | Used in |
|---|---|---|---|
| `Button` | `Button` | A pill with a light fill, white with `primary`, or red with `danger`; with an icon if given one. Takes every `<button>` prop | Missed list, `TabBoundary`, Calendar, Notes, Clipboard, Shelf, Timer, Weather, Music, Claude Code, GitHub, System, Sound, Tools, Search, Tailscale |
| `IconButton` | `Timer Icon Button` | A round button with only an icon; its `label` shows under the pointer | Notes, Clipboard, Shelf, Timer, Weather, Music, Claude Code, GitHub, System, Sound, Tools, Tailscale |
| `SwitchRow` | `Switch` in a row | A setting that is on or off, with an optional icon and remark; the whole row turns it. With `disabled` it is dim, and the remark says why | Notes, Clipboard, Shelf, Timer, Weather, Music, Claude Code, GitHub, System, Sound, Tools, Tailscale |
| `Switch` | `Switch` | The same switch by itself, for a top row; its `label` shows under the pointer | Tailscale |
| `ListRow` | `List Row` | A 44 px row: an icon (a name, or an element that moves) on a soft tile, a title with an optional pin and tag, and a detail line, and an optional element at the right end, such as a time. With `onClick` the whole row can be pressed; `tagRef` is for a tag that comes and goes, and `state` for a look of its own, such as an app that is closing | Missed list, Weather, Claude Code, GitHub, System, Sound, Tailscale |
| `Locked` | The "Liste kilitliyken" scenes of the three tabs | Says that a tab's list is open in another program, with a Refresh button. When that did not help, it says so. Its dot shines once when the row has come, the icon turns once at every press, the new words slide in, and the row shakes a little at every press after that | Notes, Clipboard, Shelf |
| `Swap` | None | Shows one thing at a time: when its `id` changes, the new one slides in and the old one out, by their `place`. `step` and `timing` make it only fade, one after the other. With `isQuiet` it does not move for what changed while its tab was hidden. The old one fades only if it holds an element: words alone need a `<span>` of their own around them | Home, Music, Calendar, Timer, Notes, Clipboard, Shelf, Weather, Claude Code, GitHub, System, Sound, Search, Tailscale |
| `Digits` | None | A number in large of which only the letters that change are renewed: the old one leaves upwards, the new one comes from below; with `fromEnd` one after the other from the right | Home, Calendar, Timer, Notes, Shelf, Weather, Claude Code, GitHub, System, Sound, Search, Tools, Tailscale |
| `ChipText` | None | The words of a chip: others fade in as these fade out, while the chip glides to its new width | Calendar, Timer, Notes |
| `Words` | None | A line that says something else: the new words fade in as the old ones fade out | Claude Code, GitHub, System, Tools, Tailscale |
| `Ground` | None | What is behind the chosen one of several buttons beside it (`aria-pressed` or `aria-checked`): it glides to another one | Timer, Notes, Clipboard, Weather, Claude Code, GitHub, System, Sound, Tools, Tailscale |
| `RowList` | None | The rows of a list: they glide to their places when it changes, and under the pointer their buttons grow in place of the time. With `fromAbove` a new one comes from the top, and with `fromNone` the first one of an empty list too. Buttons that are `inert` stay away | Claude Code, GitHub, Sound, Tailscale |
| `Mark` | None | The icon of a tile that becomes another one, whose tick or cross grows; with `turns` an arc goes round it | Claude Code, GitHub, Tailscale |
| `Face`, `DoingButton` | None | The icon in a button that becomes a tick once it is done, and the main button that says how far it is | Claude Code, GitHub; `Face` also in Tools |
| `Undo` | `Undo Button` | A button whose white ground empties for as long as it can be pressed | Claude Code, GitHub |
| `NotePlace` | None | Where a note opens and pushes down what is under it, and closes again | Claude Code, GitHub |
| `Countdown` | None | A number that runs to another, soft where it arrives, such as what is still to be deleted; `onStep` is told of each number on the way | System |
| `Icon` | The `ikon/` icons on the Foundations and components page | A small icon, drawn in the text's colour, picked by `IconName` | Notch, capsule, `ListRow` |
| `WeatherIcon` | The `hava/` weather icons | The weather in its own colours, picked by `WeatherIconName` | Notch, Home, Weather |
| `TabIcon` | The `sekme/` and `sekme-dolu/` icons | A tab icon, in its outline or selected version, picked by `TabIconName` | The tab bar |

They draw the SVG files in [`src/assets/icons/`](../../src/assets/icons/).

## Adding a component

1. Add it together with the first tab that uses it, not before.
2. Build it from its Figma component, under the same name in PascalCase: `Icon Button` → `IconButton`.
3. Put it in `src/ui/`, and its styles in `src/assets/styles/ui.css`.
4. Use tokens for colours, sizes, radii, gaps, shadows and text.
5. Add it to the table above.

To add an icon, export it from Figma into `src/assets/icons/`; see [theme.md](theme.md#an-icon).

## Rules

- **Tokens, not values.** Colours, sizes, text styles, radii, gaps, shadows and timings come from the
  theme. A component's size that is not there yet is added to Figma and the theme first; see
  [theme.md](theme.md#a-value).
- **Figma first.** A token changes in Figma, then in the theme, under the same name.
- **Colour through tones.** Components do not pick a status or accent colour themselves; they take a tone.
- **Icons use `currentColor`.** An icon takes the colour of its text or its tone.

## Testing

There are no tests for these. Compare with Figma in the real app or in a plain browser (`npm run dev`).

## Known gaps

- Of the Figma components, only `Button`, the icon button, `Switch`, `List Row` and the icons exist in code.
- `Button` has no loading state.
