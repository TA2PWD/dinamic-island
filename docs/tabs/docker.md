# Docker

Docker shows the containers, compose projects, images and volumes of the Docker on this computer. A
crashed container stays at the top with the last lines of its log, and can be started again from the
island.

This document records what the design has decided so far. Everything else is decided when the tab is
built, and is listed under [Open questions](#open-questions).

## Purpose

- See which containers are running, and how much processor and memory they use.
- Notice a crashed container and see why it crashed.
- Start and stop a whole compose project with one button.
- Free disk space by cleaning up images, build cache and volumes, knowing what will be deleted.

## Status

Designed in Figma, not built. There is no folder for it in `src/tabs/` yet.

## Figma

- **Page:** Docker, `133:12302`.
- **Tab icon:** the Docker line logo; it fills when selected. See the Tab icons page (`135:1670`),
  number 24.
- **Lead text:** running containers, compose projects, images and volumes. Only the Docker on this
  computer.
- **Colours:** a running container has a green dot; a crashed container or project is red; an image or
  volume in use is green. The memory bar is blue.

## Screens

Every list view has the same top row. On the left are four chips: Containers (with a count), Projects,
Images and Volumes. On the right are Search and Settings; in Images, Clean up takes the place of Search.

In every list, hovering a row shows that row's buttons in place of its time.

### Containers

The crashed container stays at the top. On the right are the processor, the memory and the uptime.
Hovering shows Stop, Log and Terminal.

- A crashed container is a large card: its name, the exit code and how many times it was retried (such
  as "Exit 1, retried 3 times") in red, how long ago, and the last lines of its log. Buttons: Logs and
  Start.
- One row per running container: a green dot, the name, the image and the address (such as "node:22,
  localhost:3000"), and small bars for the processor and the memory.
- A click opens the container's detail.

### Container detail

Opened by a click on a row. The log streams live, and a click on the address opens it in the browser.

- The top row: back, the name, the project and the uptime (such as "api-project, 2 h 14 min"), and
  Terminal, Restart and Stop.
- On the left, the log, streaming live. Lines that are not routine stand out (such as "redis answered
  slowly").
- On the right: the processor and the memory with bars (such as "182 / 512 MB"), the address, the health
  and the image.

### Projects

Compose projects. One button starts or stops them all; the volumes are not touched.

- One row per project: the name, and how many containers are running (such as "3 / 4 running, worker
  crashed" in red, or "2 containers, stopped").
- The project's folder, or when it last ran.
- Hovering a row shows a code button and Start all (or Stop all when it is running).

### Images

The size and what uses each image. An image in use cannot be deleted; Clean up first shows what will be
deleted.

- One row per image: the name and tag, the containers using it (or "Not used"), the size and its age.
  Untagged images are grouped in one row.
- Hovering an unused image shows Delete and Run.

### Other screens

| Screen | What shows |
|---|---|
| Cleaning up | What is deleted does not come back, and the size is written on the button. Four rows, each with its size and a switch: untagged images, build cache ("the next build is slower"), unused images, and unused volumes ("the data in them is deleted too", in yellow). The first two are drawn on. Button: Delete 5.4 GB |
| When a container crashes | Opened by Log on the capsule. The top row has the name, the exit code and how long ago, and Copy log and Restart. The last lines of the log, the exit code, and a summary: "Stopped after 3 tries. It did not hit the memory limit." |
| Port in use | When the port of a container being started is used by another program. "Port 5173 is in use", the project, and the program using it (such as `node.exe`, "website, npm run dev, started 14 min ago") with Close. "5174 is used only this time; the compose file does not change." Buttons: Cancel and Start on 5174 |
| Volumes | The data lives here, and the island asks before deleting. One row per volume: the name, the container using it (or "Not used"), and the size. Hovering an unused volume shows Delete and Back up |
| Docker not running | Docker is not started by itself. "Docker is not running. Starting it can take up to a minute." Button: Start Docker |
| Settings | For this tab only. See [Settings](#settings) |

## Parts

The tab has no components of its own. Its Parts section holds only the image icon. The package icon
comes from the [Devices tab](devices.md).

## Data

| Data | Notes |
|---|---|
| Containers: name, image, project, state, exit code, retries, uptime, address, health, processor, memory and its limit | |
| Container logs | Stream live in the detail; the last lines show on a crashed container |
| Compose projects: name, folder, containers and how many are running, when they last ran | |
| Images: name, tag, size, age, the containers using them | Untagged images are grouped |
| Volumes: name, size, the container using them | |
| The build cache size | For Cleaning up |
| The program using a port | For Port in use |
| Whether Docker is running | |

Only the Docker on this computer is read.

## Actions

- Containers: start, stop, restart, open a terminal, open the log, copy the log, open the address in
  the browser.
- Projects: start all, stop all, open the code.
- Images: run, delete an unused image.
- Volumes: back up, delete an unused volume (after asking).
- Clean up untagged images, build cache, unused images and unused volumes.
- Start a container on another port this time only, or close the program using the port.
- Start Docker.

## Events

One event, drawn on the Closed island page (`0:1`). It is not in the event catalogue yet; see
[events.md](../systems/events.md).

| Event | When | Time on screen | Notes |
|---|---|---|---|
| Container crashed | A container stops after its retries are used up | 8 s | Once. Log opens When a container crashes |

## Settings

Inside the tab, the Settings screen has four switches:

| Setting | Drawn as |
|---|---|
| Tell me when a container crashes | On |
| Tell me when a container nears its memory limit | On |
| Show stopped containers in the list | Off |
| Start Docker too when the computer starts | Off |

In Figma, the layer names of the last three rows do not match their text; the text is what is recorded
here.

## Open questions

- How Docker is read: the `docker` command-line tool, or the Docker Engine API.
- How the full command is shown before an action that changes Docker (stop, delete, clean up, start on
  another port), as the project rules ask.
- Whether a deletion can be undone; the design says what is deleted does not come back. Back up exists
  only for volumes.
- Where a volume backup is saved.
- How "Start on 5174" runs a container on another port without changing the compose file.
- Whether closing the program that uses a port asks first.
- What counts as near the memory limit, and whether there is an event for it; none is drawn.
- What the terminal button opens, and in which program.
- What the code button on a project opens.
- How often the state is read.
- The tab's folder name in `src/tabs/`.
