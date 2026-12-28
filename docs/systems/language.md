# Language

Every text the island shows comes from one file per language. This document covers where the texts are, how a
component shows one, and how to add a text or a language. How interface text is worded is in
[design-language.md](../design/design-language.md).

## Purpose

- Keep every interface text out of the components, so that a new language needs only its texts.
- Let the types and the tests find a wrong or missing text before the user does.
- Change the language without starting the app again.

## Files

| File | Role |
|---|---|
| [`src/i18n/tr.json`](../../src/i18n/tr.json) | The Turkish texts, the full list |
| [`src/i18n/en.json`](../../src/i18n/en.json) | The English texts |
| [`src/i18n/index.ts`](../../src/i18n/index.ts) | `TEXTS`, `t`, `chooseLanguage`, `setLanguage`, `useLanguage`; the types `Language` and `TextKey` |
| [`src/island/clock.ts`](../../src/island/clock.ts) | Dates and times in each language |
| [`src/main.tsx`](../../src/main.tsx) | Sets the language before the first drawing |
| [`src/settings.ts`](../../src/settings.ts) | `loadWindowsLanguage` |
| [`src-tauri/src/texts.rs`](../../src-tauri/src/texts.rs) | The Rust side's texts: `choose` and `text` |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `display_language` asks Windows |
| [`src/i18n/index.test.ts`](../../src/i18n/index.test.ts) | Compares the languages with each other |
| [`src/i18n/components.test.ts`](../../src/i18n/components.test.ts) | Looks for interface text written in the code |

The module is our own instead of a library; see
[decision 027](../planning/decisions.md#027-a-small-language-module-of-our-own).

## How it works

### The texts

A text is found by its key, which names the area first, then the text: `missed.heading` is `heading` inside
`missed` in the file. The titles of the tabs are under `tabs`.

| In a text | What it does |
|---|---|
| `{{percent}}` | Replaced by the value of that name |
| `_one`, `_other` at the end of a key | The plural forms of one text. The code names it without the ending: `missed.title` |

The place of a value is part of the text, because it differs by language: the percent sign comes before the number
in Turkish and after it in English.

### Finding a text

`t(key, values)` gives the text in the chosen language:

1. If `values` has a `count`, `Intl.PluralRules` picks the plural form for it. If that form is missing, `_other`
   is used, then the key without an ending.
2. If the language lacks the text, the Turkish one is used; if that is missing too, the key itself.
3. The values are put in. A value that was not given leaves its `{{name}}` in the text.

`TextKey` is made from `tr.json`, so a key that does not exist is a type error. The names of the values are not
checked by the types.

### The Rust side

The tray's tooltip and the plain menu of Windows are written by Rust, the menu itself by its own page. `texts.rs` builds the same JSON files into the app, so
its texts stand beside the web side's, under `tray`. It has no plurals; `tray.rs` puts the values in by itself, and gives a time its Turkish ending by the same rule as `clockUntil`.

### Dates and times

`clockTime`, `clockDay` and `clockDate` in `clock.ts` take the language and write with `Intl.DateTimeFormat`.
`LOCALES` says whose manner each language follows; English follows the British one, with the day before the month.
The clock has 24 hours, or 12 when the `hour12` setting is on; each language puts its own sign for the half of
the day before or after the time. `clockPieces` gives the sign apart from the time, for a clock that draws it smaller.
The region set in Windows is not looked at.

### Choosing the language

`main.tsx` reads the `language` setting and the display language of Windows (the `windows_language` command)
together, before the first drawing. `chooseLanguage` picks one of them:

| `language` in the settings | Windows is in | The island is in |
|---|---|---|
| The code of a language the island has, like `tr` | Any language | That language |
| `system`, or a code the island does not have | A language the island has, in any region | The language of Windows |
| The same | Another language | English |

In a plain browser (`npm run dev`) the browser's language stands in for that of Windows.

### Changing the language

`setLanguage` changes the language and tells every component that called `useLanguage`, which is then drawn again.
This is needed because many components are `memo` and would otherwise keep the old text. Functions that are not
components, such as `describe`, only call `t`; the component that calls them calls `useLanguage`.

`Island` keeps the page's `lang` attribute the same as the language. `main.tsx` sets
it before the first drawing, and `App` whenever the settings change; see
[settings.md](settings.md#while-the-app-runs). The tray's texts are changed by `tray::follow`.

## Adding a text

1. Add it to every file in `src/i18n/`, under its area. If it has a count, add each plural form the language uses.
2. Show it with `t`, and call `useLanguage` in the component.

## Adding a language

1. Copy `tr.json` to a file named by the language's code, and translate it. Give each plural every form the
   language uses; some have more than `_one` and `_other`.
2. Import it in `index.ts` and add it to `TEXTS`. Add it to `LANGUAGES` in `texts.rs` too.
3. Add its manner of writing dates to `LOCALES` in `clock.ts`; without it the types fail.
4. Run `npm run check`; the tests name what is missing.

## Rules

- **No interface text in a component.** It would stay in one language.
- **A component that shows a text calls `useLanguage`.** Otherwise it can stay in the old language after a change.
- **Call `t` while drawing, not when a file loads.** A text kept in a constant never changes. This is why `TABS`
  holds the keys of the titles.
- **A sentence is one text.** Do not join pieces; the order of words differs by language.

## Shared with the other side

| What | Rust | Web |
|---|---|---|
| The list of languages | `LANGUAGES` in `texts.rs` | `TEXTS` in `index.ts` |
| Which language is chosen | `choose` | `chooseLanguage` |

The rule is written twice because a plain browser has no Rust side.

## Testing

The tests in `texts.rs` check the choice of language, the tray's text, and that no file is missing from `LANGUAGES`.
`clock.test.ts` checks dates and times in both languages. `index.test.ts` checks that every language has every text,
every plural form it uses and the same values in each text; which language is chosen; that values and plurals come
out right; and that a missing text is shown in Turkish.

`components.test.ts` reads the code with Vite's parser. It fails when a text is written between tags, in an attribute
or in a property the user sees, such as `aria-label` or `detail`, and when a `.tsx` file shows a text but never calls
`useLanguage`. It does not follow a text through a variable, and it looks at files, not at single components.

Drawing again after a change of language has no test. To try it, change `language` in `settings.json` while the app
runs: the texts, the date and the tray's menu change at once.

## Known gaps

- The display language of Windows is asked for only at start-up. Windows itself changes it after signing in again.
- A text has no limit of width. The longest ones of today fit the design; a new language must be looked at.
