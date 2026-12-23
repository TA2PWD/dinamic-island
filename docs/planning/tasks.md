# Tasks

Open work, grouped by area, in the order it is planned: first the foundation is made fast, then the
language support is built, then the tabs. A finished item is removed from here and recorded in
[progress.md](progress.md).

## 1. A fast foundation

Every line of opening, closing, the pointer, typing and the shortcut is read again and made as fast as it
can be, before the tabs are started. Each change is measured before and after.

### Measuring

- [ ] Measure again with no maximised window, so that the closed island is the notch and not the thin line.
- [ ] Measure on a 60 Hz screen, and with power saving on; the baseline was taken at 144 Hz.
- [ ] Idle CPU varies from run to run (the WebView 2.1 to 5.2 ms per second): measure it for longer, or several times, before comparing.

### The window loop

- [ ] Learn of the foreground window from Windows (`SetWinEventHook` with `EVENT_SYSTEM_FOREGROUND`) instead of asking at every pointer check. Asking costs about 3 µs a turn, so this is worth it only together with the window events.
- [ ] Measure the window events against the build before them: how soon the island hides for a full-screen window and shows again, and the Rust process's CPU at rest and while the pointer moves (the pointer's own events reach the hook). Needs no full-screen window open on the main monitor.
- [ ] A full-screen window behind other windows still hides the island: `presence_on` does not look at which window is in front. Decide whether only the front window should count.
- [ ] Learn of display and scale changes from Windows (`WM_DISPLAYCHANGE`, `WM_DPICHANGED`) instead of reading the monitor in the loop.
- [ ] Pointer checks: compare a shorter `POINTER_EVERY` near the island and a longer one far from it with other ways to learn of the pointer. A low-level mouse hook slows every app's mouse and is a last resort.
- [ ] `keep_on_top`: put the island back on top when another always-on-top window comes, not only when the island shows.

### Keyboard and shortcut

- [ ] Giving the keyboard back: check that the previous window gets it at once, also after Esc, Alt+F4 and a second start of the app.
- [ ] Review the AltGr path in `follow_shortcut` (`type_space`) for any delay while typing.

### Computer signals

- [ ] Learn of battery and power changes from Windows (`RegisterPowerSettingNotification`) instead of reading them every `POWER_EVERY` checks in [`signals.rs`](../../src-tauri/src/signals.rs).
- [ ] Learn of connection changes from `INetworkListManagerEvents` instead of asking.
- [ ] Caps Lock and Num Lock: find a way that does not wake every `KEYS_EVERY`, or keep the check and record why.

### Between Rust and the web side

- [ ] Review what crosses at each change (`island://status`, `island://event`, `set_regions`, `take_keyboard`): send only what changed, and nothing twice.
- [ ] Start-up: [`main.tsx`](../../src/main.tsx) waits for `loadSettings` before the first drawing. Draw at once, or hand the settings over with the page, and measure.
- [ ] The window shows about 110 ms before the page's first frame: keep it hidden until the web side has drawn once.
- [ ] Find what fills the 425 ms between Rust's `run` and the window showing, and what of it can be cut.

### The web side

- [ ] Profile `useIsland`, `Island`, `OpenIsland` and `TabBar` with the React profiler: find what draws again at each status change, and stop what need not.
- [ ] Count the frames of the capsule's animation; opening and closing run at the full refresh (see [performance.md](performance.md)).
- [ ] `useWidth`: check that measuring the closed island and the capsule does not cause a second layout at each change.
- [ ] Review the build: bundle size, the fonts and icons loaded at start, and what can load only when its tab opens.

### Documents

- [ ] Write what changed into [window.md](../systems/window.md), [input.md](../systems/input.md), [events.md](../systems/events.md) and [architecture.md](../systems/architecture.md), and each non-obvious choice into [decisions.md](decisions.md).

## 2. Language support

The interface is Turkish now and will support more languages later. The infrastructure is built now, so
that a new language needs only its texts.

- [ ] Choose the library: i18next with react-i18next is the likely choice; compare it with a small module of our own by bundle size and start-up time, and record the choice in [decisions.md](decisions.md).
- [ ] Decide where the texts live (one file per language) and how their keys are named.
- [ ] A `language` setting in `settings.json`, [`settings.rs`](../../src-tauri/src/settings.rs) and [`settings.ts`](../../src/settings.ts); by default it follows the Windows display language.
- [ ] Move every interface text into the Turkish file: the event texts in `describe.ts`, the missed list, the tab titles, the tab bar's label, `TabBoundary` and the example tab.
- [ ] The Rust side's texts too: the tray's menu and tooltip in [`lib.rs`](../../src-tauri/src/lib.rs). Decide whether Rust reads the same files or its own.
- [ ] Dates and times in the chosen language: `clock.ts` and `TodayPanel` fix `tr-TR`, and the order of weekday, day and month differs by language.
- [ ] Plurals, numbers and short durations through the library or `Intl`: the missed count, the battery's percent, and the "8 dk" durations in `describe.ts`.
- [ ] The `lang` attribute of `index.html` follows the chosen language.
- [ ] A change of language takes effect without starting the app again.
- [ ] A test that every language has every key, and a check that no interface text is written in a component.
- [ ] Check the closed island, the capsule and the tab tooltip with the longest text of each language against Figma.
- [ ] A second language file, even a short one, to try the infrastructure with two languages.
- [ ] Document it: a system document for language support (named with the user), and a new decision in place of [decision 015](decisions.md#015-english-for-code-and-documents-turkish-for-the-interface) if the rule for the interface changes.

## 3. Tabs

- [ ] Start the tabs once the two parts above are done. Each tab is planned with the user first; its document in [`docs/tabs/`](../tabs/) is the plan.

## Later

- [ ] The user documents in [`docs/user/`](../user/): written when the app is finished or close to it.
