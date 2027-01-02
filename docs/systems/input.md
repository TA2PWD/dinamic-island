# Input

How the pointer, the keyboard and the shortcut reach the island. The window is transparent and sits
above every app, so most of this document is about the opposite: letting clicks and typing go to the
app below, and taking them only when the user means the island. Where the window sits is in
[window.md](window.md); when the island opens is in [island.md](island.md).

## Purpose

- Tell whether the pointer is on the island, and let every click beside it through to the app below.
- Keep the keyboard in the user's app, and move it to the island only when asked: the shortcut, a press
  on a text field, or starting the app again. Give it back to the same window afterwards.
- Follow the shortcuts in every app, without breaking typing on keyboards that use AltGr.
- Paste into the window the user was typing in.

## Files

| File | Role |
|---|---|
| [`src-tauri/src/window.rs`](../../src-tauri/src/window.rs) | `follow`: reads the pointer, lets clicks through, moves the focus; `pointer_on` |
| [`src-tauri/src/geometry.rs`](../../src-tauri/src/geometry.rs) | `part_at`: which drawn part is under the pointer; `Part`, `Region` |
| [`src-tauri/src/keyboard.rs`](../../src-tauri/src/keyboard.rs) | `Keyboard` and `Ask`: whether typing goes to the island |
| [`src-tauri/src/shortcuts.rs`](../../src-tauri/src/shortcuts.rs) | `parse`: reads a shortcut from the settings; `press`: tells AltGr from Ctrl+Alt |
| [`src-tauri/src/lib.rs`](../../src-tauri/src/lib.rs) | `take_keyboard`, `set_regions`; the shortcut thread; second start; Alt+F4 |
| [`src-tauri/src/win32.rs`](../../src-tauri/src/win32.rs) | `pointer`, `button_down`, `focused_window`, `focus_window`, `follow_shortcuts`, `type_space`, `type_paste` |
| [`src-tauri/src/paste.rs`](../../src-tauri/src/paste.rs) | `paste`, `target`: into the window the user was typing in |
| [`src/shortcuts/`](../../src/shortcuts/) | A tab's own shortcut; the screen that changes one |
| [`src/island/shape.ts`](../../src/island/shape.ts) | `regionsFor`: the boxes the web side reports |
| [`src/island/useIsland.ts`](../../src/island/useIsland.ts) | Sends the boxes; `takeKeyboard` |
| [`src/island/useStatus.ts`](../../src/island/useStatus.ts) | Receives `pointer` and `keyboard`; stands in for Rust in a plain browser |
| [`src/island/Island.tsx`](../../src/island/Island.tsx) | A press on a text field takes the keyboard |
| [`src/island/OpenIsland.tsx`](../../src/island/OpenIsland.tsx) | Esc, Ctrl+Tab; focuses the selected tab |
| [`src/island/TabBar.tsx`](../../src/island/TabBar.tsx) | Arrow keys, Home and End in the tab bar |
| [`src/browserDefaults.ts`](../../src/browserDefaults.ts) | Turns off the browser's own keys and menu |

## How it works

### The pointer

The web side reports the boxes it draws, and Rust tests the pointer against them.

1. `regionsFor` turns the current shape into boxes in CSS pixels: one for the island and, while the side
   island is there, one for it. `x` is counted from the middle of the window. A capsule's box starts
   `CAPSULE_TOP` below the edge of the screen.
2. `useIsland` sends them with `set_regions` whenever they change.
3. Every `POINTER_EVERY` (40 ms), `window::follow` reads the pointer and `part_at` finds the box under it, if any. While
   the window is hidden, nothing is under the pointer. While the pointer moves inside the window but beside
   the island, this happens every `POINTER_NEAR` (15 ms); see
   [decision 025](../planning/decisions.md#025-the-pointer-is-checked-more-often-near-the-island).
4. `pointer_on` applies the drag rule below, and the result goes into `Status.pointer`.
5. When `Status.pointer` changes, the window lets clicks through (`set_ignore_cursor_events`) if the
   pointer is on no box, and takes them if it is on one. Then `island://status` tells the web side.

The web side never reads the pointer itself in the real app: while the window lets clicks through,
the page sees no pointer events at all.

### The keyboard

`Keyboard` in `keyboard.rs` has three states:

| State | Meaning |
|---|---|
| `Elsewhere` | Typing goes to another app. The usual state |
| `Coming(n)` | The island asked for the keyboard; Windows has `n` more rounds to bring it |
| `Here` | Typing goes to the island |

Requests (`Ask`) come from:

| Ask | From |
|---|---|
| `Toggle` | The shortcut |
| `Take` | A press on a text field (`take_keyboard(true)`), or starting the app a second time |
| `Release` | Esc (`take_keyboard(false)`), or Alt+F4 |

A request goes as `Wake::Ask` through the channel that wakes `window::follow` (`Island.wake`), so the loop
takes it at once and runs `Keyboard::next`. Requests that come together count as the last of them.
Before, a request waited for the next pointer check, up to one `POINTER_EVERY`; that was the largest delay
of the shortcut and Esc (see [performance.md](../planning/performance.md) and
[decision 018](../planning/decisions.md#018-the-window-loop-wakes-on-a-channel)).

- On a request to take it, the state becomes `Coming(PATIENCE)`, about one second. The window remembers
  which window had the keyboard, becomes focusable, and takes the focus. It sends the new status first:
  sent after taking the focus, the status reached the web side about 10 ms later.
- `Coming` becomes `Here` once Windows gives the island the focus. If it does not within `PATIENCE`
  rounds, the state goes back to `Elsewhere`.
- `Here` lasts until a release, the shortcut again, or another window taking the focus.
- On leaving, the window stops being focusable. If it still has the focus, it gives it back to the
  window that had it before. If that one has been closed or minimised since, `heir` picks the top app window
  that is not always on top, then any app window, then the desktop.
- In `Elsewhere` the island may still find itself with the focus: when a window closes, Windows gives its focus
  to the one that had it before, and that may be the island. The loop then gives it to the next window at once.
  See [decision 023](../planning/decisions.md#023-the-keyboard-never-stays-on-a-closed-island).

`Status.keyboard` is true in `Coming` and `Here`. On the web side it opens the island and moves the focus
to the selected tab's button, unless a text field inside the island already has it. Giving the
keyboard back closes the island; see [island.md](island.md).

### The shortcuts

`settings.json` has them under `shortcuts`: `open` opens the island (`Ctrl+Alt+Space`), `clipboard` opens it on the
Clipboard tab (`Ctrl+Alt+P`), `search` on the Search tab (`Ctrl+Alt+F`), and `microphone` turns the microphone off and on in every app (`Ctrl+Alt+M`). `parse` reads each:

- Modifiers `Ctrl`, `Alt`, `Shift` and `Win`, and one key: a letter, a digit, `Space`, or `F1` to `F24`.
- Any case, spaces around `+` allowed.
- A key without `Ctrl`, `Alt` or `Win` is refused, because it would be lost for typing. Function keys
  are the exception.
- An empty or unreadable value means no shortcut.

One thread registers them all with Windows (`follow_shortcuts`) and waits for presses. When the settings change,
`shortcuts_changed` wakes it, and it registers them anew. If another app already has one, a line goes to the console.

`microphone` goes to the sound thread and leaves the island as it is; a capsule tells what was done.
`open` toggles the keyboard. A tab's own shortcut takes it, and `island://shortcut` tells the web side the tab's name.
`Island.tsx` then shows the tab; pressed again, it gives the keyboard back. A tab knows by `useByShortcut` that it was
opened this way, and what has `data-takes-focus` in it gets the focus instead of the tab's button.

`ChangeShortcut` in [`src/shortcuts/`](../../src/shortcuts/) is the screen that changes one. While it is open the
shortcuts rest (`rest_shortcuts`), so that their keys reach it. `change_shortcut` refuses keys that another app has, and
those of another shortcut of the island unless the user gives them away; that one is then left without.

Windows reports AltGr as Ctrl+Alt. So for a shortcut with both Ctrl and Alt, `press` checks whether
the right Alt key is down:

| Right Alt | Key | Result |
|---|---|---|
| Up | Any | The shortcut: the island toggles the keyboard |
| Down | `Space` | Typing: the space is typed again into the app below (`type_space`) |
| Down | Other | Typing: nothing happens |

### Pasting

`paste.rs` pastes for any tab. It puts the thing on the clipboard and types Ctrl+V into the window the user was typing
in: `Island.typing`, which the window loop keeps. When the island has the keyboard it gives it back first, and waits up to
0.6 s until that window has it. What was pasted stays on the clipboard.

Windows drops what the island types into a window that runs as administrator, without telling. `can_type_into` finds that out
before; then the thing is only copied, and the tab says so (`Outcome`).

### Keys in the open island

| Key | Effect | Handled in |
|---|---|---|
| `Esc` | Gives the keyboard back and closes the island. Not while an input method is composing | `OpenIsland.tsx` |
| `Ctrl+Tab`, `Ctrl+Shift+Tab` | Next or previous tab, from anywhere in the island | `OpenIsland.tsx` |
| `←`, `→` | Previous or next tab, in the tab bar; wraps around | `TabBar.tsx` |
| `Home`, `End` | First or last tab, in the tab bar | `TabBar.tsx` |
| `Tab` | Moves from the tab bar into the content. Only the selected tab's button is in the tab order | The browser |

In the built app, `browserDefaults.ts` turns off `F3`, `F5`, `F7`, `Ctrl+F`, `Ctrl+G`, `Ctrl+P`,
`Ctrl+R` and the browser's menu, because reloading would lose half-written text. Text fields keep
their menu, for cutting and pasting.

### In a plain browser

With `npm run dev` there is no Rust side. `useStatus` stands in for it: the page's own pointer events
set `pointer`, and `Ctrl+Alt+Space` toggles `keyboard`. `takeKeyboard` sets `keyboard` directly.

## Rules

- **The island never takes the keyboard by itself.** The window is not focusable, so a click on the
  island leaves the keyboard in the user's app. It becomes focusable only while it takes the keyboard.
- **The keyboard always goes back where it came from.** Giving it back focuses the window that had it
  before, not whatever Windows picks. Only when nobody can type there any more does another window get it.
- **A pointer that arrives with a button held does not count.** It is dragging something, perhaps a
  window to the snap bar Windows shows at the same place; the island stays out of the way.
  A file, a picture, a link or a text is the exception: carried onto the island it opens it, for the shelf, a note or a device (see
  [shelf.md](../tabs/shelf.md)). A setting of the shelf turns that off.
  While something is dragged over the island, an unseen window of our own, the catcher, lies over it; Windows asks it, as any
  drop target, whether it takes them (`catch_files` in `win32.rs`, `files_over` in `lib.rs`). The web view cannot do that:
  its windows belong to another process, and Windows does not ask them about files dragged from the desktop. A press that
  began on the island stays on it.
- **Clicks beside the island belong to the app below.** Only the reported boxes take the pointer; the
  gap between the island and the side island does not. Outside the window, nothing counts.
- **AltGr is not Ctrl+Alt.** On a Turkish keyboard, `{` is AltGr+7 and is often followed by a space
  with AltGr still down. Without the check, that space would open the island.
- **Alt+F4 closes only the island.** Closing the window is refused; the keyboard goes back instead.

## Shared with the other side

| What | Rust | Web |
|---|---|---|
| Parts and boxes | `Part`, `Region` in `geometry.rs` | `Part`, `Region` in `shape.ts` |
| Pointer and keyboard state | `pointer`, `keyboard` in `Status` in `lib.rs` | The same in `useStatus.ts` |
| The shortcuts | `Shortcuts`, `SHORTCUTS` in `settings.rs`; `Refused` in `lib.rs` | `shortcuts` in `settings.ts`; `Refused` in `src/shortcuts/store.ts` |
| What became of a paste | `Outcome` in `paste.rs` | `Outcome` in `src/paste.ts` |

## Testing

- `window.rs`: a pointer that arrives with its button held does not open it; a press that began on it stays.
- `geometry.rs`: which part is under the pointer, at different scales, and the gap before the side island.
- `keyboard.rs`: the keyboard comes when asked, leaves with another window, toggles with the shortcut,
  and does not wait forever; which window gets it back.
- `shortcuts.rs`: reading shortcuts, refusing what is no shortcut, and AltGr.

Only the real app (`npm run app:dev`) can show:

- clicks reaching the app below,
- the focus going back to the previous window, also when it was closed or minimised meanwhile, and the focus
  after closing the window the island gave it back to,
- the shortcut from other apps, and AltGr typing on a Turkish keyboard,
- dragging a window to the snap bar under the island.

## Known gaps

- The shortcuts that open the island and turn the microphone off can only be changed in `settings.json`, until the Settings tab exists.
- When another app already has a shortcut at the start, the user is not told; only the console gets a line.
- In a plain browser the stand-in shortcut is always `Ctrl+Alt+Space`, whatever the settings say.
