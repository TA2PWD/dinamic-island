# Network

Network shows the connection, changes the DNS server, turns a tool against deep packet inspection (DPI)
on and off, and lists the ports programs listen on and the devices on the same network. It reads from
Windows and shows the command before it changes anything.

This document records what the design has decided so far (issue #1). The decisions about the code were
put off, together with the user, until the tab is built; they are listed under
[Open questions](#open-questions).

## Purpose

- See the speed, the network, the addresses and the latency at a glance.
- Test how fast the connection can be, and compare it with the last tests.
- Change the DNS server, with encryption, without opening the Windows settings.
- Turn a DPI tool that is on the computer on and off, and see whether blocked addresses open.
- See which program listens on which port, and open it in the browser.
- See which devices are on the same network, name them, and be told of a new one at home.
- See where the fault is when there is no internet.

## Status

Designed in Figma on 2026-12-28, not built, and not yet approved by the user screen by screen. There is
no folder for it in `src/tabs/` yet.

The network and the open ports were drawn in the [System tab](system.md) first. They moved here, and were
removed from there.

## Figma

- **Page:** Network, `479:37200`.
- **Tab icon:** a globe; it fills when selected. See the Tab icons page (`135:1670`), number 25.
- **Lead text:** the connection, DNS, DPI, open ports and the devices on the network. Data is read from
  Windows, and the command is shown before a change.
- **Colours:** what is in use or works is green, what does not open is red, and a missing tool is yellow.
  The speed line and the programs behind a project are blue.

## Screens

The top row has five chips: Status, DNS, DPI, Ports and On the network. The last one is not called
Devices, because the [Devices tab](devices.md) is.

### Status

Two cards side by side. On the right of the top row is Settings.

- **Speed card:** the download speed in large type, the upload speed beside it, and a line for the last
  minute. This is what is used now, not what the connection can do; for that it has the Speed test button,
  which starts a test at once.
- **Connection card:** the network and its band, the local IP, the public IP, the DNS server and whether
  it is encrypted, the latency, and today's traffic. Clicking the card opens Network details.
- The public IP says Show until it is clicked: only then is it asked for on the internet.

### DNS

One row per server, the one in use on top with the tag "In use".

- A row shows the name, the addresses and the latency. The rows are Cloudflare, Google, Quad9 and
  Automatic, which is what the modem gives.
- Hovering a row shows Use in place of the latency. It opens Changing DNS.
- On the right of the top row are a plus, which opens Custom DNS, and the Encrypted switch.

### DPI

Two cards side by side. On the right of the top row is Settings.

- **DPI card:** on or off, the tool and how long it has been on, what it does in one sentence, and Turn
  off.
- **Access check:** a few addresses, and whether each opens, with its latency. Button: Try again.

### Ports

One row per port that a program listens on.

- A row shows the port, a tag such as "Vite", the program and its project, and who can reach it ("this
  PC" or "open to the network").
- Hovering a row shows Copy and Open, which opens it in the browser.
- To free a port, its program is closed from the System tab.
- On the right of the top row are the number of ports and Refresh.

### On the network

The devices on the same network, one row each.

- A row shows the name, the IP and, when known, the maker, and when the device was last seen ("now", "20
  min ago"). It never says "offline": a sleeping phone may not answer.
- A device seen for the first time is on top, yellow, with the tag "New". Without a name it is "Unknown
  device".
- Hovering a row shows Copy and Name. A name the user gives is remembered.
- On the right of the top row are the number of devices, when they were scanned, and Refresh, which scans.

### Other screens

| Screen | What shows |
|---|---|
| Network details | Opened by clicking the Connection card. Local IP, IPv6, gateway, DNS and MAC on the left; signal, band and channel, speed, security and type on the right, and the My home network switch. Clicking a value copies it. Button: Clear the DNS cache |
| Speed test running | The direction being measured, its speed now and its line; beside it the steps: latency, download, upload and latency under load. Button: Stop, back to Status |
| Speed test result | Download, upload, latency and latency under load; beside them the last tests with their download and upload. Button: Test again |
| Speed test not done | When the test server does not answer, with the likely reason. Buttons: Cancel and Try again |
| Changing DNS | The server now and after, the commands that will run, and "Windows asks for administrator permission. The old setting is kept and can be brought back." Button: Change |
| After DNS changed | The DNS view. The server used before has the tag "Previous", and hovering it shows Go back, which opens Changing DNS |
| DNS not changed | When permission is not given or the setting does not hold: the reason, and the server still in use. Buttons: Cancel and Try again |
| Custom DNS | Fields for a name, two addresses (the second optional) and the encrypted DNS address. Button: Add |
| DPI off | In place of the DPI view: what being off means, and that Windows asks for permission. Button: Turn on |
| DPI tool stopped | The DPI view when the tool closed by itself: the card is red, and the access check shows what does not open. Button: Restart |
| No DPI tool | In place of the DPI view. The island installs no tool; it turns on and off the one that is there. Some antivirus programs and games do not allow these tools. Button: Look again |
| No internet | In place of the Status view. Wi-Fi, modem and internet in three rows, to show where the fault is, and one sentence about it. Button: Try again |
| Settings | See [Settings](#settings) |
| Device details | Opened from On the network by clicking a row or Name. A field for the name, the IP, the MAC and whether it is random, first and last seen. Button: Save |
| Before the first scan | In place of On the network, when this network was never scanned. Says that every address is asked, and that a scan may raise an alarm on a company's or someone else's network. Button: Scan |
| Scanning | How many addresses were asked, a bar, and the devices as they are found. Button: Stop |
| No other device | In place of On the network, when only the modem answers. Says that guest networks and some modems hide devices from each other, and that sleeping phones may not answer. Button: Scan again |

## Parts

The tab's own components, in the Parts section on the right of its page. The screens are built from them.

| Component | States | Notes |
|---|---|---|
| `Speed Card` | One | Download and upload speed with the line of the last minute, and the Speed test button |
| `Speed Test Card` | One | While a test runs. The same card serves download and upload |
| `Speed Stat` | One | One number of a test's result |
| `Connection Row` | Normal, link, good, bad | A row inside a card, value on the right. Also used by the access check |
| `Info Row` | Normal, hover, good, switch | A row of the detail screens. Hovering shows the copy icon |
| `DPI Card` | On, turning on, stopped | When DPI is off or no tool is found, `Empty State` takes its place |
| `Text Field` | Empty, filled, focused, wrong | With a wrong value, Save or Add cannot be pressed |
| `Setting Row` | On, off | |
| `Scan Bar` | One | The filled part is the share of addresses asked |
| `Empty State` | Neutral, info, warning | Icon, title, text and one button |
| `Command Box` | One | The whole command, never shortened |

The lists of DNS, Ports and On the network use the shared `List Row`. With the components are the tab's
icons: shield, TV, unknown, pencil and gauge. The others come from the shared icons and other tabs.

## Events

Three events, drawn on the Closed island page (`0:1`). None is in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| DPI tool stopped | The tool closes and the user did not turn it off | 10 s | Restart asks for the Windows permission |
| DNS changed | The DNS server changes from outside the island | 10 s | Keep leaves it. Undo opens Changing DNS, which shows the command first |
| New device on the network | A device not seen before joins the home network, if its setting is on | 8 s | Show opens On the network |

The download speed can stand in the notch in place of the date, if its setting is on. A trace goes before
it, and so does the temperature of the [Weather tab](weather.md).

## Settings

Inside the tab, the Settings screen has five switches. Its rows are 32 high instead of 39, so that
five fit.

| Setting | Drawn as |
|---|---|
| Tell me when the DPI tool stops | On |
| Tell me when DNS changes from outside the island | On |
| Tell me when a new device joins my home network | Off |
| Show the public IP by itself when the tab opens | Off |
| Show the download speed in the notch | Off |

## What is possible

Looked into on 2026-12-28.

| What | Possible | Administrator |
|---|---|---|
| Addresses, gateway, DNS, network name, speed | Yes | Not needed |
| Band, channel and signal of the Wi-Fi | Yes. Since Windows 11 24H2 only with [location permission](https://learn.microsoft.com/en-us/windows/win32/nativewifi/wi-fi-access-location-changes) | Not needed |
| Speed test | Yes, with Cloudflare's test. 100 KB from its server was tried, not a whole test | Not needed |
| Public IP | Only by asking a service on the internet | Not needed |
| Changing DNS, also encrypted | Yes | Expected to be needed; not tried yet |
| Devices on the network: IP and MAC | Yes, by asking every address with ARP. Only on the same subnet | Not needed; tried with the modem, not with a whole network |
| Names of the devices | Partly: from what they announce (mDNS, UPnP) and the maker in the MAC | Not needed |
| Getting past DPI | Only with a separate tool | Depends on the tool |

Speed test:

- [`@cloudflare/speedtest`](https://github.com/cloudflare/speedtest) measures download, upload, latency and
  latency under load, and needs no account in its simple use. Cloudflare collects the results.
- [M-Lab](https://www.measurementlab.net/privacy/) was left out: it publishes the IP address and the time
  of every test.
- A test starts only when the user presses the button, and with no warning before it; the user decided so.
  It uses a lot of data: ten seconds of download at 100 Mb/s are about 125 MB.
- Wi-Fi, a VPN and running downloads lower the result.

DPI tools:

- [GoodbyeDPI-Turkey](https://github.com/cagritaskn/GoodbyeDPI-Turkey) and
  [zapret](https://github.com/bol-van/zapret-win-bundle) work for the whole computer. They need an
  administrator and the WinDivert driver, which some antivirus programs flag. zapret has no ready setting.
- [SplitWire-Turkey](https://github.com/cagritaskn/SplitWire-Turkey) is made for Turkey and kept up to
  date. Whether the island can control it was not looked into.
- [ByeDPI](https://github.com/hufrea/byedpi) is a local proxy. It covers only the apps that use the proxy.
  It should need no driver and no administrator; not tried.

Which of them works depends on the internet provider.

Devices on the network:

- Printers, TVs, modems and computers mostly give a name. Phones mostly do not: they use a
  [random MAC](https://support.apple.com/guide/security/secb9cb3140c), so the maker is hidden. On an
  iPhone it stays the same on a secured network by default, so a name the user gives holds.
- Guest networks and public Wi-Fi often hide devices from each other; modems differ in this.
- On a network that Windows counts as public, its firewall may block the answers with names. Not tried.
- The island cannot remove a device from the network, nor see what it does on the internet.

## Open questions

- Which DPI tool is supported. Figma draws zapret as a sample, and draws the island as installing none.
- How a change gets administrator permission: asked by Windows each time, as drawn, or once for a
  background service.
- Where the old DNS setting is kept, and for how long it can be brought back. The design does not show an
  old setting that is not in the list.
- Which service the public IP is asked of.
- How many speed tests are kept and where, and whether the test runs in the web side or in Rust.
- Which addresses the access check tries, and where the user changes them.
- What the latency is measured to, and from when today's traffic counts.
- How a port is matched to its project, and where tags such as "Vite" come from.
- What Open does for a program that is not a web server, such as postgres.
- How often the home network is scanned for a new device, only while that setting is on, and how a home
  network is recognised again.
- Where the names and the first and last times seen are kept, and where the list of makers comes from.
- How the island tells a DPI tool that stopped by itself from one that the user closed elsewhere.
- The tab's place in the bar: it is drawn at the end, after Docker.
