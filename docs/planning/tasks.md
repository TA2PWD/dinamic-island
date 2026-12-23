# Tasks

Open work, grouped by area, in the order it is planned: first the language support is built, then the tabs.
The speed work on the foundation is done; see [performance.md](performance.md). A finished item is removed from here and recorded in
[progress.md](progress.md).

## 1. Language support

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

## 2. Tabs

- [ ] Start the tabs once the language support is done. Each tab is planned with the user first; its document in [`docs/tabs/`](../tabs/) is the plan.

## Later

- [ ] The user documents in [`docs/user/`](../user/): written when the app is finished or close to it.
