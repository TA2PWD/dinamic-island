# Tailscale

Tailscale shows the user's tailnet: the devices on it, the exit node, files sent with Taildrop, and
ports shared with Serve and Funnel. It reads everything from the Tailscale app's command line.

It was planned with the user on 2027-01-02. What is still to be found out is listed under
[Open questions](#open-questions).

## Purpose

- See which devices are online, and how this computer reaches them.
- Turn an exit node on and off.
- Send a file to a device, and see the files that arrived.
- Share a port on this computer with the tailnet or the internet.
- Hear about it before this device's key expires, and when the connection or the exit node drops.

## Status

Written on 2027-01-02, with its [motion](#motion). It was looked at in a browser with made-up data, its motion frame by frame, and compared with
Figma; what needs a connected tailnet is under [To try](#to-try). Its place in the bar is between GitHub and Claude Code.

## Files

| File | Role |
|---|---|
| [`src-tauri/src/tailscale.rs`](../../src-tauri/src/tailscale.rs) | The tailnet as the island knows it: `Keeper`, `Action`, what is told, what is sent, what is kept |
| [`src-tauri/src/tailscale_cli.rs`](../../src-tauri/src/tailscale_cli.rs) | Finding and running the Tailscale program, and reading its answers |
| [`src/tailscale/`](../../src/tailscale/) | `state.ts`: the shapes, the map, the order of the devices. `store.ts`: the state and the commands. `text.ts`: what is said of a device, a file and a failure. `wanted.ts`: which view a capsule opens, and whether Taildrop takes what is dropped |
| [`src/tabs/tailscale/`](../../src/tabs/tailscale/) | The screens: `TailscalePanel` holds the views and what lies over them, with one file for each view. `moves.ts`: what moves on the map and between the screens |

## Figma

- **Page:** Tailscale, `72:1057`.
- **Tab icon:** three circles joined by lines; the circles fill when selected. See the Tab icons page
  (`135:1670`), number 11.
- **Lead text:** the tab reads from the Tailscale app's command line, so no API key is needed. The user
  can switch between several tailnets.
- **Colours:** a direct connection is green and the exit node is purple. Serve is blue and Funnel is
  yellow.
- **Motion:** the "Geçişler" section (`765:3412`), ten scenes with their timings. How the targets of the Dropping screen come is on the Shelf page.

## Screens

Every view has the same top row. On the left are four chips: Devices, Exit node, Taildrop and Share. On
the right are the tailnet button with the tailnet's name, and the connection switch. In Share there is
also Share port.

In every list, hovering a row shows that row's buttons in place of its time.

### Devices

This device and the user's own devices come first, then the others.

- On the left, a map: this device in the middle, at most six others around it, and a line to each. First the exit node in use, then the
  pinned devices, then those that are online. "+15" opens All devices.
- The line shows how the device is reached:

  | Line | Meaning |
  |---|---|
  | Solid green | Direct |
  | Dashed green | Through a relay |
  | Solid grey | Online, but nothing was sent yet, so the way is not known |
  | Dotted grey | Offline |
  | Purple | The exit node in use |

- On the right, the selected device: its name, an SSH label when its SSH user is known, its IP, the
  connection (such as "direct"), the latency and the system. Buttons: Copy, Connect with SSH, and an arrow to Device info.
- A device is pinged when it is selected; that gives its way and its latency.
- A device is called by the first part of its MagicDNS name, because two devices can have the same host name.
- Connect with SSH opens `ssh user@device` in Windows Terminal. It is only on Linux and macOS devices. The user name is asked for the first
  time and remembered for the device. Once the [SSH tab](ssh.md) is written, it connects as that tab does.

### Exit node

The exit node in use is at the top. Choosing one sends the traffic out through that device; turning it
off goes back to normal.

- One row per exit node: the name, the country and the IP, and the latency. Without a known country, only the IP.
- The exit node in use is purple, and shows Turn off.
- A switch at the bottom: allow local network access while the exit node is on (drawn on).

### Taildrop

Files go to another device, and the ones that arrive show here and on the island.

- A file dropped while this view is open goes to a device. Anywhere else the shared [Dropping](#dropping) screen opens.
- What is no file yet becomes one before it is sent: a folder a zip, a link a `.url` and a text a `.txt`.
- On the left, a drop target: "Drop the file here. The device is chosen next."
- On the right, the files that arrived, with their type, name and size. "Arrivals are saved to the
  Downloads folder."

### Dropping

Decided with the user on 2027-01-02. One screen, the same for this tab, the [Shelf](shelf.md) and [Notes](notes.md); it is drawn on all three pages.

- When something is dragged onto the island, up to three targets come, each as wide as the others: **Drop on the shelf**, **Add to a note** and
  **Send to a device**, which opens Sending a file.
- Only what the user uses is shown: a tab that is turned off has no target, and the others share its room. With one target, it fills the screen; with
  none, the island takes nothing.
- Send to a device also needs Tailscale to be connected and a device to send to.
- An island that was left on Notes or on Taildrop takes the file there, without this screen.

In the code the screen is part of the Shelf tab, and `placesFor` in [`src/shelf/state.ts`](../../src/shelf/state.ts) picks the targets. Tabs cannot be turned off
yet; that comes with the [Settings tab](settings.md).

### Share

A port on this computer is opened to the tailnet (Serve) or to the internet (Funnel).

- One row per shared port: the port and the project, a Serve or Funnel label, the address, and who can
  reach it ("tailnet only" or "open to the internet").
- Hovering a row shows Stop and Copy.
- When the tailnet's server does not have Serve and Funnel, or the admin turned them off, the view says why and its button is grey.
  Headscale has neither.

### Other screens

| Screen | What shows |
|---|---|
| Device info | The IP, MagicDNS name, owner and key expiry. The top row has the name, the tailnet, a pin that keeps the device on the map, Copy and Connect with SSH. On the left: the state (such as "online, direct, 12 ms"), the IP, the MagicDNS name, the system and the owner (such as `tag:server`). On the right: the SSH user, the key expiry (such as "none, tagged device"), last seen, and Ping |
| Switching tailnet | Between the company and personal tailnets. One row per tailnet with its domain and account; the current one has a tick and the others show Switch. "Add account; sign-in happens in the browser" |
| Not connected | "Tailscale is not connected. No access to the servers or the exit node." When an exit node is still chosen, a purple line says that the traffic will go out through it, and a second button connects without it. Button: Connect |
| Sending a file | The same screen from Taildrop and from the Shelf. The top row has the file and its size. One row per device: ready, Send under the pointer, a bar with Cancel while sending, sent, failed with Try again, or dimmed while offline |
| Sharing a port | The ports of development programs, and Another port to type one. Who can reach it: Tailnet, or Internet with Funnel. It shows the address, the command, and in yellow "If Funnel is chosen, the address is open to everyone". Button: Share |
| Confirming Funnel | After Share, only with Funnel: the address, the whole command (`tailscale funnel --bg 3000`) and that everyone who knows the address reaches the port. Buttons: Cancel and Open to the internet |
| All devices | Every device with a search field: its own first, then the pinned, the online and the offline ones. Hovering a row shows Copy and Connect with SSH |
| SSH user name | Asked at the first connection to a device; shows the command |
| Adding an account | A server address, which may stay empty; Headscale needs it. Button: Sign in in the browser |
| Signed out | No account, or its key has expired. Buttons: Server address and Sign in |
| Not installed | Buttons: Look again and Download. Installed but not running, it says so and the button is Open |
| Empty views | No device to send to, no exit node, no shared port, and sharing not possible |
| Key expiring | Warns 7 days before. "This device's key expires in 3 days. When it does, the tailnet connection drops and the servers cannot be reached." The expiry date. "Signing in again happens in the browser. The admin may have turned off key expiry." Button: Sign in again |

### Not in Figma

Added while writing the code, from the parts that are drawn:

- Reading Tailscale, before the first answer; this device waits for the admin's approval; and waiting for the sign-in in the browser, with Cancel.
- A red line at the bottom when something did not work, with a button that closes it.
- Switch tailnet on the screens without a connection, when there is more than one account.
- Sign in again on this device's card, in the last 7 days of its key.

## Parts

| Component | States |
|---|---|
| `Device Node` | This device, online, exit node, offline; the name below or above; selected and hovered rings |
| `Map Line` | Direct, relay, not contacted, offline, exit node |
| `Tailnet Button` | Normal, hovered. A name longer than 140 px is cut |
| `Tailnet Row` | Current, other, hovered |
| `Send Row` | Ready, hovered, sending, sent, failed, offline |
| `Drop Target` | Normal, with a file over it |
| `Tailscale Field` | Empty, typed |

The targets of the Dropping screen are `Drop Place` and `Drop Places`, in the Parts of the Shelf page (`131:1583`). The latter has a switch for each target.

The section also holds the icons computer, exit, send, broadcast, relay and network. The arrivals use `File Row` from Notes.

## Data

| Data | Notes |
|---|---|
| Tailnets and their accounts, and the current one | The user can switch between them |
| Whether Tailscale is connected | |
| Devices: name, owner, system, IP, MagicDNS name, online, last seen, how it is reached, latency, key expiry | |
| The SSH user of a device, and whether it is pinned | Kept by Knoll |
| Exit nodes: name, country, IP, latency, the one in use | |
| Whether local network access is allowed while the exit node is on | |
| Files that arrived with Taildrop: name, type, size | Saved to the Downloads folder |
| Shared ports: port, project, Serve or Funnel, address, since when | |
| Ports running on this computer | For Sharing a port |
| What the admin has turned off: Taildrop, Funnel, key expiry | |

Everything is read from the Tailscale app's command line; no API key is needed. `tailscale debug watch-ipn` tells when something changes, and
then `tailscale status --json` is read. Where the first does not work, the second is read every 30 s.

Received files are saved by the Tailscale app itself; Knoll only lists them. Who sent them is not known.

Knoll keeps in `tailscale.json`, in the app's local folder: the SSH user of each device, the pinned devices, the list of arrivals, which project was shared on
a port, and the day the end of the key was last told. It holds no key and no password.

## Actions

Connecting, the exit node and switching tailnet take one click. Only Funnel asks once more, with the whole command.

- Connect and disconnect; switch tailnet; add an account (sign-in in the browser).
- Copy a device's address; ping it; connect to it with SSH.
- Turn an exit node on or off; allow local network access.
- Send a file with Taildrop; open a file that arrived.
- Share a port with Serve or Funnel; stop sharing; copy the address.
- Sign in again before the key expires.

The [Shelf tab](shelf.md) sends the chosen things too, by its button Send to a device, which opens Sending a file. They stay on the shelf.

An arrival that could do harm, such as an `.exe`, is not opened; its folder is shown.

## Motion

Chosen by the user on 2027-01-02 and drawn first: ten scenes with their timings. In the code they are `TAILSCALE` in `island.ts` and `--motion-tailscale-*` in
`motion.css`; the slides are `SWAP` and the rows `ROWS`. What changes while the tab is hidden does not move when it is shown. With reduced motion nothing moves,
and a ping has no dot.

- **The map opens** whenever the tab comes on show: the lines grow from the middle, each a little after the one before it, and every device comes at the end of
  its line. Coming back from another view, the map only slides in.
- **Another device chosen:** the one ring (`.picked`) glides to it, and in the card only what differs gives way.
- **A ping:** a dot goes along the line and back for as long as no answer has come, and once at least. Only when it is back do the digits of the latency roll.
- **The exit node:** its row glides to the top and its tile turns purple. On the map the purple runs along the line, and the circle takes it when it arrives;
  turned off, it runs back. The map remembers the exit node it showed last, so this is also seen when the exit node was chosen in the other view.
- **The map changes:** a device glides to another spot with its line, a new one grows, and one that is gone fades.
- **Connecting:** the card that said there is no connection splits into the two cards, and the three dots of its icon fly to the first three circles; the other
  lines follow. Losing the connection only fades.
- **Sending a file:** the bar fills in steps of `--motion-tailscale-bar`, shrinks to the right and becomes the tick. When it fails, the row shakes a little.
- **A file that arrives** comes from above and pushes the others down, the first one too.
- **A port that is shared:** the list comes back as it was, then the new row comes down into it and its address is written from left to right.
- **The views:** the ground of the chosen one glides, and only what is under the top row slides. The other screens slide as in the other tabs.

A line is a `path`, because the style property `d` can be animated: the dashes of a line through a relay stay as they are while it grows.

## Events

Disconnected is not told when the user turned it off, or while the computer itself is offline. In quiet hours only Tailscale disconnected and
Exit node down show.

Four events, drawn on the Closed island page (`0:1`); how they are shown is in [events.md](../systems/events.md).

| Event | Name | When | Time on screen | Notes |
|---|---|---|---|---|
| Tailscale disconnected | `tailscale-lost` | The connection has been gone for `LOST_AFTER` | 15 s | Connect reconnects with one click |
| File arrived | `tailscale-files` | A file arrived with Taildrop | 8 s | Open opens the file. Several that come together are one capsule |
| Key expiring | `tailscale-key` | This device's key expires within `KEY_SOON` | 10 s | Once a day |
| Exit node down | `tailscale-exit-down` | The exit node in use has not answered for `EXIT_LOST_AFTER` | 15 s | Turn off turns the exit node off and the internet comes back |

A press on a capsule opens the view it is about. What is not seen goes to the missed list.

## Background work

Two threads, which begin once the web side listens:

- `tailscale::listen` keeps `tailscale debug watch-ipn` running, which tells of changes and of files on their way. When it ends, it is started again, later each time.
- `tailscale::follow` reads the status when something changes. By itself it reads every 5 s while the tab is seen, every 30 s when nothing tells of changes, and
  otherwise every 10 minutes. The accounts and the shared ports are read at most once a minute.

Every call to the program has a time limit; one that does not answer is ended.

## Settings

The tab has no settings screen of its own drawn. The tailnet button and the connection switch are in its
top row.

## Testing

- `tailscale_cli.rs`: reading every answer, and ending a program that does not answer. One test asks the Tailscale app of this computer without changing
  anything; it is ignored, and runs with `cargo test --lib -- --ignored the_app_of_this_computer`.
- `tailscale.rs`: when each event is told and when not, where an arrival lies, the command and the address of a share.
- `state.test.ts`: the map, the lines, the order of the devices, the texts.
- In a plain browser, `dispatchEvent(new CustomEvent("tailscale", { detail: { phase: "running", … } }))` fills the tab.

## To try

Nothing was tried in the real app yet. With the user's own tailnet:

- Connecting, with and without the exit node that is chosen; disconnecting; the exit node and the local network switch.
- The map with real devices, the ping, the way to a device, and Connect with SSH.
- The capsule when the connection drops, and that none comes when the user turned it off.
- The motion: how long a real ping keeps the dot on its way, and connecting, where the devices may come after the map has opened.

With a second, personal account, because the first tailnet is run by Headscale:

- Sending and receiving a file, also from the shelf and by dropping; cancelling; several files at once.
- Sharing with Serve and with Funnel, the address, and Stop.
- Adding an account, switching, signing in again, and signing in to a server of its own.

## Open questions

- Whether `watch-ipn` tells of every file that arrives; it was read only while disconnected.
- Whether Taildrop has a device to send to in a tailnet where every device has another owner.
