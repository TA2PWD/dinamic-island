# Tailscale

Tailscale shows the user's tailnet: the devices on it, the exit node, files sent with Taildrop, and
ports shared with Serve and Funnel. It reads everything from the Tailscale app's command line.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See which devices are online, and how this computer reaches them.
- Turn an exit node on and off.
- Send a file to a device, and see the files that arrived.
- Share a port on this computer with the tailnet or the internet.
- Hear about it before this device's key expires, and when the connection or the exit node drops.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Tailscale, `72:1057`.
- **Tab icon:** three circles joined by lines; the circles fill when selected. See the Tab icons page
  (`135:1670`), number 11.
- **Lead text:** the tab reads from the Tailscale app's command line, so no API key is needed. The user
  can switch between several tailnets.
- **Colours:** a direct connection is green and the exit node is purple. Serve is blue and Funnel is
  yellow.

## Screens

Every view has the same top row. On the left are four chips: Devices, Exit node, Taildrop and Share. On
the right are the tailnet button with the tailnet's name, and the connection switch. In Share there is
also Share port.

In every list, hovering a row shows that row's buttons in place of its time.

### Devices

This device and the user's own devices come first, then the others.

- On the left, a map: this device in the middle, the other devices around it, and a line to each. The
  line's style shows how the device is reached: a solid green line, a dashed green line, a dotted grey
  line, or a purple line to the exit node.
- On the right, the selected device: its name, an SSH label when it is in `ssh-control`, its IP, the
  connection (such as "direct"), the latency and the system. Buttons: Copy and Connect with SSH.
- Connect with SSH opens the connection as in the [SSH tab](ssh.md).

### Exit node

The exit node in use is at the top. Choosing one sends the traffic out through that device; turning it
off goes back to normal.

- One row per exit node: the name, the country and the IP, and the latency.
- The exit node in use is purple, and shows Turn off.
- A switch at the bottom: allow local network access while the exit node is on (drawn on).

### Taildrop

A file dropped on the island goes to a device. Files that arrive show here and on the island.

- On the left, a drop target: "Drop the file here. The device is chosen next."
- On the right, the files that arrived, with their type, name and size. "Arrivals are saved to the
  Downloads folder."

### Share

A port on this computer is opened to the tailnet (Serve) or to the internet (Funnel).

- One row per shared port: the port and the project, a Serve or Funnel label, the address, and who can
  reach it ("tailnet only" or "open to the internet").
- Hovering a row shows Stop and Copy.
- A note: in a company tailnet the admin may have turned off Taildrop or Funnel. Then the button is grey
  and says why.

### Other screens

| Screen | What shows |
|---|---|
| Device info | The IP, MagicDNS name, owner and key expiry. The top row has the name, the tailnet, Copy and Connect with SSH. On the left: the state (such as "online, direct, 12 ms"), the IP, the MagicDNS name, the system and the owner (such as `tag:server`). On the right: "In ssh-control", the key expiry (such as "none, tagged device"), last seen, and Ping |
| Switching tailnet | Between the company and personal tailnets. One row per tailnet with its domain and account; the current one has a tick and the others show Switch. "Add account; sign-in happens in the browser" |
| Not connected | Connects with one button. "Tailscale is not connected. No access to the servers or the exit node. The servers in the SSH tab look grey." Button: Connect |
| Sending a file | Only online devices can be chosen. The top row has the file and its size. One row per device with its system and owner, and its state: a bar with a percentage while sending, Send, or "offline" |
| Sharing a port | The running ports are listed, and it warns about Funnel. Choices: the port (such as "5173 Vite", "3000 Next", "8081 Metro") and who can reach it (Tailnet, or Internet with Funnel). It shows the address, and in yellow "If Funnel is chosen, the address is open to everyone". Button: Share |
| Key expiring | Warns 7 days before. "This device's key expires in 3 days. When it does, the tailnet connection drops and the servers cannot be reached." The expiry date. "Signing in again happens in the browser. The admin may have turned off key expiry." Button: Sign in again |

## Parts

The tab has no components of its own. Its Parts section holds only icons: computer, exit, send,
broadcast, relay and network. The phone, server, key, terminal and copy icons come from other tabs.

## Data

| Data | Notes |
|---|---|
| Tailnets and their accounts, and the current one | The user can switch between them |
| Whether Tailscale is connected | |
| Devices: name, owner, system, IP, MagicDNS name, online, last seen, how it is reached, latency, key expiry | |
| Whether a device is in `ssh-control` | From the [SSH tab](ssh.md) |
| Exit nodes: name, country, IP, latency, the one in use | |
| Whether local network access is allowed while the exit node is on | |
| Files that arrived with Taildrop: name, type, size | Saved to the Downloads folder |
| Shared ports: port, project, Serve or Funnel, address, since when | |
| Ports running on this computer | For Sharing a port |
| What the admin has turned off: Taildrop, Funnel, key expiry | |

Everything is read from the Tailscale app's command line; no API key is needed.

## Actions

- Connect and disconnect; switch tailnet; add an account (sign-in in the browser).
- Copy a device's address; ping it; connect to it with SSH.
- Turn an exit node on or off; allow local network access.
- Send a file with Taildrop; open a file that arrived.
- Share a port with Serve or Funnel; stop sharing; copy the address.
- Sign in again before the key expires.

The [Shelf tab](shelf.md) will also send things to the phone. That part is written with this tab: a button beside Make a zip,
and the screen "Telefona gönderirken" on the Shelf page.

## Events

Four events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Tailscale disconnected | The connection drops | 15 s | Connect reconnects with one click |
| File arrived | A file arrives with Taildrop | 8 s | Open opens the file |
| Key expiring | 7 days before this device's key expires | 10 s | Once a day |
| Exit node down | The exit node in use stops answering | 15 s | Turn off turns the exit node off and the internet comes back |

## Settings

The tab has no settings screen of its own drawn. The tailnet button and the connection switch are in its
top row.

## Open questions

- Which `tailscale` commands are used, and what the tab shows when the app is not installed.
- What each line style on the map means; the design draws four but does not name them.
- How the map lays out more devices than fit.
- How the full command is shown before an action that changes the network (exit node, Serve, Funnel),
  as the project rules ask.
- Whether Funnel needs one more question before it opens a port to the internet.
- How the running ports and their projects are found for Sharing a port.
- How a dropped file is sent when the island is used as the drop target, and how it relates to the
  Shelf tab's Send to phone.
- How often the state is read.
- Whether the island shows Tailscale events during quiet hours.
- The tab's folder name in `src/tabs/`.
