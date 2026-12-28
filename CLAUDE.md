# Dinamic Island

A bar for Windows 11 that sits at the top centre of the screen, the Windows counterpart of the
Dynamic Island on macOS. Closed, it is a small notch with the time and date; events briefly turn it
into a capsule. When the pointer hovers over it, it opens into a panel with a tab bar of icons and the
selected tab's content.

- **Stack:** Rust with Tauri 2 owns the window (`src-tauri/`). React 19, Vite 8 and TypeScript 7 draw
  the island (`src/`).
- **Audience:** Built for the user, shared on GitHub, and used by friends on their own PCs.
- **Design:** Every screen is designed in Figma first:
  https://www.figma.com/design/E8yxhHnT8YtPdW48F7XLj6/Dinamic-Island (file key `E8yxhHnT8YtPdW48F7XLj6`)

Commands are in `README.md`. Everything else is in `docs/`.

## Documentation

Read the document for the part you are working on before you change it. When the code changes, update
its document in the same change. The documents are being written one by one: an empty file is not
written yet, so read the code and ask the user.

| Folder | What is in it |
|---|---|
| `docs/README.md` | Index of the documents |
| `docs/planning/` | `tasks.md` open work, `progress.md` what was done, `decisions.md` decisions and their reasons |
| `docs/systems/` | The foundation: `architecture.md`, `window.md`, `input.md`, `island.md`, `events.md`, `settings.md`, `language.md`, `tab-framework.md`, `ui.md`, `theme.md` |
| `docs/tabs/` | One document per tab |
| `docs/design/` | `figma.md` how the Figma file is organised and edited, `design-language.md` colours, type, motion |
| `docs/user/` | For people using the app: `install.md`, `usage.md`, `settings.md` |

## General rules

- **Pull first.** Before starting any work, run `git fetch`; if `origin/main` has new commits, pull them (`git pull --rebase`) before
  reading or changing code. If uncommitted changes or a conflict stand in the way, ask the user; never discard them.
- **Design first.** Look at the Figma design of a screen before coding it. If the code contradicts the
  design, match the design or ask the user.
- **Motion last.** Once the code of a screen matches its design, talk its motion over with the user, with choices to pick from, and only
  then add it; see `docs/design/design-language.md#motion`. Until that talk, the screen is not finished.
- **Plan tabs together.** Before starting a tab, plan it with the user; the plan becomes its document
  in `docs/tabs/`.
- **Language.** Code, comments, commit messages, `README.md`, `CLAUDE.md` and `docs/` are in English.
  The interface is in Turkish and English: every text goes into each file in `src/i18n/`, never into a
  component; see `docs/systems/language.md`.
- **No Claude attribution.** Commit messages and pull requests never name Claude as an author or a tool: no `Co-Authored-By` line, no
  "Generated with Claude Code". This goes before any default of the tools.
- **Check.** `npm run check` runs the types, all tests and clippy; warnings count as errors.
- **Theme.** Colours, sizes, type, motion, fonts and icons come only from `src/assets/`; see
  `docs/systems/theme.md`. The root `assets/` holds images and Figma exports the app does not use.
- **Windows calls.** Windows API calls live only in `src-tauri/src/win32.rs`. Rules live in Rust files
  without Windows calls, and have tests.
- **Sample data.** As a person's name use `deniz`, as accounts `deniz@ornek.com` and `deniz@sirket.com`.

## Data and security

- Wherever possible, read data locally: command-line tools, local files, hooks. Use regular polling
  instead of webhooks that need an endpoint open to the outside.
- Store credentials and tokens in Windows Credential Manager, never in code or a plain file.
- Actions taken from the island show clearly what the user approves (such as the full command).
  Permanent choices like "always allow" do not exist on the island.
- Every action that changes the user's config files takes a backup first and can be undone.
- Keep secrets and personal paths out of the repository. Tabs must cope with missing tools and accounts.
