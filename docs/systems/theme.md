# Theme and assets

Everything the island looks like comes from one folder, [`src/assets/`](../../src/assets/): colours,
sizes, text styles, motion, fonts, icons, and every style sheet that uses them. No other file sets a colour, a font, an island size or a
duration by value. This document covers what is in that folder, how it reaches the code, and how to
add to it. What the values mean is in [design-language.md](../design/design-language.md); the shared
components that use them are in [ui.md](ui.md).

The root [`assets/`](../../assets/) folder is something else: images for the GitHub page, screenshots
and Figma exports, which the app does not use.

## Purpose

- One source for the theme, so a change is made once and a new theme is one file.
- The same names as Figma, so a value can be found in both.
- Icons as the SVG files Figma exports, not shapes copied by hand.

## Files

| File | Role |
|---|---|
| [`theme/index.css`](../../src/assets/theme/index.css) | The theme's entry: imports the files below. `main.tsx` imports it once |
| [`theme/base.css`](../../src/assets/theme/base.css) | What every theme shares: radii, spacing, font stacks, text styles |
| [`theme/motion.css`](../../src/assets/theme/motion.css) | Every duration, delay and curve, including the spring |
| [`theme/themes/dark.css`](../../src/assets/theme/themes/dark.css) | The dark theme: colours and shadows. It is the default |
| [`theme/island.ts`](../../src/assets/theme/island.ts) | The island's sizes and the close delay, as numbers, and `islandVariables` |
| [`theme/ruler.ts`](../../src/assets/theme/ruler.ts) | The Timer tab's ruler, as numbers, because it is drawn and dragged by them |
| [`styles/index.css`](../../src/assets/styles/index.css) | Every style sheet, in order. `main.tsx` imports it after the theme |
| [`styles/base.css`](../../src/assets/styles/base.css) | The page: transparent, no margins, no selection, reduced motion |
| [`styles/island.css`](../../src/assets/styles/island.css) | The island, its shoulders, the closed and open island, the tab bar |
| [`styles/menu.css`](../../src/assets/styles/menu.css) | The menu of the tray icon, only in its own page: `src/menu/main.tsx` imports it with `base.css` and `ui.css` |
| [`styles/events.css`](../../src/assets/styles/events.css) | The capsule and the missed list |
| [`styles/ui.css`](../../src/assets/styles/ui.css) | The tones and the shared components |
| [`styles/tabs/`](../../src/assets/styles/tabs/) | One file per tab, `<id>.css` |
| [`fonts/`](../../src/assets/fonts/) | Geist and Geist Mono as `.woff2` files, `fonts.css`, and their licences |
| [`icons/ui/`](../../src/assets/icons/ui/) | The small icons, one SVG each |
| [`icons/tabs/`](../../src/assets/icons/tabs/) | The tab icons: `<name>.svg` and `<name>-selected.svg` |
| [`icons/weather/`](../../src/assets/icons/weather/) | The weather icons, one SVG each, in the theme's colours |
| [`icons/names.ts`](../../src/assets/icons/names.ts) | `ICON_NAMES`, `TAB_ICON_NAMES`, `WEATHER_ICON_NAMES`, and their types |
| [`icons/index.ts`](../../src/assets/icons/index.ts) | Loads every icon as a component: `iconSvg`, `tabIconSvg`, `weatherIconSvg` |
| [`scripts/clean-figma-icons.mjs`](../../scripts/clean-figma-icons.mjs) | Turns Figma's SVG exports into the files above |

## How it works

### Variables

Every value is a CSS variable named after its Figma variable or style: `color/status/error-soft` is
`--color-status-error-soft`, `size/panel/width` is `--size-panel-width`. The groups:

| Variables | From | In |
|---|---|---|
| `--color-*`, `--elevation-*` | The Figma "Color" collection and the elevation styles | The theme file |
| `--size-radius-*`, `--size-space-*`, `--size-border-*`, `--size-button-*`, `--size-row-*`, `--size-icon-tile-*`, `--size-icon-button-*`, `--size-switch-*`, `--size-tag-*`, `--size-timer-*`, `--size-weather-*`, `--size-system-*`, `--size-sound-*`, `--size-tools-*`, `--size-search-*`, `--size-music-*`, `--size-home-*`, `--size-calendar-*`, `--size-equaliser-*`, `--size-menu-*` | The Figma "Size" collection | `base.css` |
| `--size-notch-*`, `--size-capsule-*`, `--size-line-*`, `--size-side-*`, `--size-panel-*`, `--size-tab-*`, `--size-tip-*`, `--size-shoulder` | The Figma "Size" collection | `island.ts` |
| `--font-*`, `--text-*` | The Figma text styles | `base.css` |
| `--motion-*` | The Timings sections of the Closed island, Open island, System tray, Home, Music, Calendar, Timer, Sound, Search and Tailscale pages | `motion.css` |

A `--motion-*` value goes after a property in `transition`, or after a name in `animation`:
`transition: opacity var(--motion-clock-in)`.

### The island's sizes

The island's sizes are numbers in `island.ts`, because the island's rules and their tests need them:
`shape.ts` builds each shape's size from them, and the boxes sent to Rust for hit-testing come from
there. At start-up `main.tsx` writes them onto `<html>` as CSS variables with `islandVariables`
(`ISLAND.capsule.topOffset` is `--size-capsule-top-offset: 8px`), so the style sheets use the same
values. The window's own size, `FRAME_CSS` in `geometry.rs`, must stay large enough for them.

### Themes

A theme sets every `--color-*` and `--elevation-*` variable, and `color-scheme`, for
`[data-theme="<name>"]` on `<html>`. The dark theme also applies to `:root`, so it is the default
without the attribute. Sizes, type and motion are the same in every theme.

### Fonts

`fonts.css` declares Geist and Geist Mono from the `.woff2` files beside it, in their Latin and
Latin Extended parts; Turkish needs both. They are files, not inlined, because the content security
policy allows fonts only as files. If they fail, `--font-sans` and `--font-mono` fall back to Segoe UI
and Cascadia Mono.

### Icons

Each icon is an SVG file exported from Figma, drawn in `currentColor` so it takes the colour of its text
or tone. In the selected tab icons, the parts cut out of the filled shape are drawn in
`var(--color-background-surface)`. `vite-plugin-svgr` turns a `file.svg?react` import into a React
component; `icons/index.ts` loads them all and looks them up by name. Draw them with `Icon`,
`TabIcon` and `WeatherIcon` from [`src/ui/Icon.tsx`](../../src/ui/Icon.tsx).

| Folder | Figma components | Size |
|---|---|---|
| `icons/ui/` | `ikon/<name>` on the Foundations and components page | 16×16, except `paused` at 14×14 |
| `icons/tabs/` | `sekme/<name>` (normal) and `sekme-dolu/<name>` (selected) | 20×20 |
| `icons/weather/` | `hava/<name>` on the Weather and Home pages | 24×24 |

The files have English names. The Figma names they come from:

| Small icon | Figma | Small icon | Figma |
|---|---|---|---|
| `battery` | `ikon/pil` | `close` | `ikon/kapat` |
| `battery-low` | `ikon/pil az` | `loading` | `ikon/yükleniyor` |
| `bell` | `ikon/zil` | `microphone` | `ikon/mikrofon` |
| `bluetooth` | `ikon/bluetooth` | `paused` | `ikon/duraklatıldı` |
| `brightness` | `ikon/parlaklık` | `volume` | `ikon/ses` |
| `calendar` | `ikon/takvim` | `wifi` | `ikon/internet` |
| `camera` | `ikon/kamera` | `wifi-off` | `ikon/internet yok` |
| `caps` | `ikon/büyük harf` | `num` | Not in Figma |
| `charging` | `ikon/şarj` | `check` | `ikon/tik` |

`play`, `pause`, `restart`, `stop`, `sound`, `sound-off`, `lap` and `plus` come from the Timer page's Parts section
(`37:703`).

`shuffle`, `repeat`, `lyrics`, `queue`, `playlists`, `heart` and `heart-filled` come from the Music page's Parts section
(`27:704`: `karışık`, `döngü`, `sözler`, `sıra`, `listeler`, `kalp`), `previous` and `next` from its `Player Controls`, `follow` from `müzik/eşitle`, `back-10` and `forward-10` from
`müzik/10 sn geri` and `müzik/10 sn ileri`.

`permission`, `session`, `tool`, `agent`, `history`, `editor` and `context` come from the Claude Code page (`82:1139`: `claude/onay`, `oturum`, `araç`, `ajan`, `geçmiş`,
`editör`, `bağlam`), `terminal` from the SSH page.

`pull-request`, `issue`, `mention`, `passed`, `broken`, `running`, `merged`, `comment`, `repo`, `lock`, `window`, `branch`, `code`, `pull`, `push`, `run` and `end` come from the GitHub page (`60:757`), most of
them from its Parts section.

`island`, `moon`, `hide`, `monitor`, `restart-app`, `power` and `forward` come from the System tray page (`391:338`: `tepsi/aç`, `sessiz`, `gizle`, `başlangıç`,
`yeniden başlat`, `çıkış`, `ileri`).

`json`, `clock`, `convert`, `regex`, `number`, `refresh`, `save` and `compress` come from the Tools page (`125:1582`: `araç/json`, `zaman`, `çevir`, `regex`, `kimlik`, `yenile`,
`kaydet`, `sıkıştır`), `key` and `qr` from the EAS page (`eas/anahtar`, `eas/qr`).

`exit`, `laptop`, `nodes`, `phone`, `relay`, `send`, `server` and `share` come from the Parts section of the Tailscale page (`72:1058`). `nodes` is its network icon.

`disk`, `pulse` and `globe` come from the System page (`102:7240`).

`headphones-line`, `microphone-line`, `microphone-off`, `speaker`, `screen` and `music` come from the Sound page (`118:1552`: `ses/kulaklık`, `mikrofon`, `mikrofon kapalı`,
`hoparlör`, `monitör`, `müzik`). `sound-switch` and `microphone-switch` are put together by hand from `sound` with `sound-off` and `microphone-line` with
`microphone-off`: what crosses them out is a path of its own (`line`), so that it can be drawn.

`computer`, `headphones` and `mouse` come from the Home page's Parts section (`23:703`).

`location`, `star`, `wind` and `frost` come from the Weather page (`112:1498`: `konum`, `birincil`, `rüzgâr`, `don`), `drop`,
`open`, `text`, `link`, `file`, `image`, `pin`, `copy`, `to-text` and `plain` from the Clipboard page (`51:757`: `renk`, `aç`,
`metin`, `bağlantı`, `dosya`, `görsel`, `sabitle`, `kopyala`, `yazıya çevir`, `biçimsiz`), `bin`, `back`, `shelf`, `zip`, `box`, `video`, `undo` and `chosen` from the Shelf page (`131:1582`),
`folder`, `grid` and `clip` from the Notes page (`45:757`: `notlar/sil`, `notlar/geri`, and its folder, grid and paperclip). `search` and
`settings` are the tab icons at 16×16, for buttons.

| Weather icon | Figma | Weather icon | Figma |
|---|---|---|---|
| `clear-day` | `güneş` | `clear-night` | `ay` |
| `partly-day` | `güneş ve bulut` | `partly-night` | `ay ve bulut` |
| `cloudy` | `bulut` | `fog` | `sis` |
| `rain` | `yağmur` | `snow` | `kar` |
| `thunder` | `gök gürültüsü` | | |

| Tab icon | Figma | Tab icon | Figma |
|---|---|---|---|
| `home` | `ana sayfa` | `claude` | `claude` |
| `music` | `müzik` | `slack` | `slack` |
| `calendar` | `takvim` | `devices` | `cihazlar` |
| `timer` | `zamanlayıcı` | `screen-time` | `ekran süresi` |
| `notes` | `notlar` | `system` | `sistem` |
| `clipboard` | `pano` | `capture` | `yakalama` |
| `search` | `arama` | `weather` | `hava` |
| `github` | `github` | `downloads` | `indirilenler` |
| `eas` | `eas` | `sound` | `ses` |
| `ssh` | `ssh` | `tools` | `araçlar` |
| `tailscale` | `tailscale` | `shelf` | `raf` |
| `drive` | `drive` | `docker` | `docker` |
| `network` | `ağ` | `settings` | `ayarlar` |

## Adding to it

### A value

1. Add or change it in Figma first, under its Figma name.
2. Add it to the file for its group (see [Variables](#variables)), named the same way.
3. A colour or a shadow goes into every theme file.

### A theme

1. Add a mode to the Figma "Color" collection and set every colour in it.
2. Copy `themes/dark.css` to `themes/<name>.css`, change the selector to `[data-theme="<name>"]`
   only, and set every variable.
3. Import it in `theme/index.css`.

### An icon

1. Export the components from Figma as SVG, into a folder with `tabs/` and `ui/` inside, each file
   named with the English name: `tabs/<name>.svg`, `tabs/<name>-selected.svg`, `ui/<name>.svg`.
2. Run `node scripts/clean-figma-icons.mjs <that folder> src/assets/icons`. It keeps only the
   component's own group (Figma's export also draws the page behind it), turns every colour into
   `currentColor` and the surface colour into its variable, and gives each mask an id of its own.
3. Add the name to `ICON_NAMES` or `TAB_ICON_NAMES` in `names.ts`.
4. Add the name to the tables above.

## Rules

- **Values come from here.** Colours, sizes, radii, gaps, text styles, shadows, durations and curves
  come from `src/assets/theme/`. A style sheet writes no size of its own: a new one is added to Figma's
  "Size" collection first, bound on its component, then added to the theme.
- **Figma names.** A value has the name of its Figma variable or style.
- **Icons from Figma.** Icons are exported from Figma and cleaned with the script, never drawn by hand.
- **Icons use `currentColor`.** No colour is fixed inside an icon file, apart from the surface colour of
  a selected tab icon's cut-outs and the weather icons, which take several colours of the theme through its variables. The
  script does not make those: put the variables in by hand.

## Shared with the other side

| Web side | Rust side |
|---|---|
| The largest island in `island.ts`, the open panel with its shoulders and shadow | `FRAME_CSS` in [`geometry.rs`](../../src-tauri/src/geometry.rs) and the window size in `tauri.conf.json` must have room for it |

## Testing

| Test | Checks |
|---|---|
| [`island.test.ts`](../../src/assets/theme/island.test.ts) | The island's sizes become CSS variables under their Figma names |
| [`names.test.ts`](../../src/assets/icons/names.test.ts) | Every icon name has its files, and every file has a name |

For how it looks, compare with Figma in a plain browser (`npm run dev`).

## Known gaps

- The ruler's sizes, `--size-timer-*`, `--size-weather-*`, `--size-system-*`, `--size-sound-*`, `--size-tools-*`, the lines in `load.ts`, `--size-music-*`, `--size-home-*`, `--size-calendar-*`, `--size-equaliser-*`, `--size-switch-*`, `--size-icon-button-size`
  and `size/notch/ring` are measured from the pages of their tabs and the Closed island page; Figma has no variables for them yet.
- There is only the dark theme, and no setting to choose a theme.
- The selected tab icons draw their cut-outs in the surface colour, not as holes. On the selected tab's
  lighter fill they are slightly darker than the fill around them.
- The `num` icon (Num Lock) is not in Figma; it is the text "123".
- The app's own icon (`src-tauri/icons/`) is not in Figma and has no source file.
- `size/tip/offset` is not bound to anything in Figma: the tooltip on the Open island page is placed by
  hand, 7 px under the tab.
