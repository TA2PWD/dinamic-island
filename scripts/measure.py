"""Measures how fast the island answers, on the real app.

Starts the app with ISLAND_TRACE, drives it as a person would (pointer onto the island and
away, the shortcut, Esc), and reads the timing marks the app writes (src-tauri/src/trace.rs,
src/trace.ts). Prints the delays and saves them, with the raw marks, as JSON.

Usage: python scripts/measure.py [--exe PATH] [--rounds N] [--starts N] [--idle SECONDS] [--out DIR]

Build first with `npx tauri build --no-bundle`; the default exe is the release build.
Close any running copy of the app first: only one copy runs, so a second would not start.
While it runs, leave the mouse and keyboard alone. It presses Ctrl+Alt+Space and Esc.
"""

import argparse
import ctypes
import json
import os
import statistics
import subprocess
import sys
import time
from ctypes import wintypes
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXE = ROOT / "src-tauri" / "target" / "release" / "dinamic-island.exe"
NAME = "dinamic-island.exe"
# Long enough for the slowest opening or closing, with its delay and animation, to end.
SETTLE = 1.5

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)


def now_us() -> int:
    """Microseconds since the Unix epoch, from the same clock as the app's marks."""
    ft = wintypes.FILETIME()
    kernel32.GetSystemTimePreciseAsFileTime(ctypes.byref(ft))
    ticks = (ft.dwHighDateTime << 32) | ft.dwLowDateTime
    return (ticks - 116444736000000000) // 10


# --- Input -------------------------------------------------------------------------------

class KEYBDINPUT(ctypes.Structure):
    _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
                ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ctypes.c_size_t)]


class _U(ctypes.Union):
    _fields_ = [("ki", KEYBDINPUT), ("mi", MOUSEINPUT)]


class INPUT(ctypes.Structure):
    _fields_ = [("type", wintypes.DWORD), ("u", _U)]


VK = {"ctrl": 0xA2, "alt": 0xA4, "space": 0x20, "esc": 0x1B}  # left Ctrl and left Alt: right Alt is AltGr


def keys(*names: str):
    """Presses the keys in order and lets them go in reverse, as one input."""
    events = [(VK[n], 0) for n in names] + [(VK[n], 2) for n in reversed(names)]
    array = (INPUT * len(events))()
    for i, (vk, flags) in enumerate(events):
        array[i].type = 1
        array[i].u.ki = KEYBDINPUT(vk, user32.MapVirtualKeyW(vk, 0), flags, 0, 0)
    user32.SendInput(len(events), array, ctypes.sizeof(INPUT))


class SYSTEM_POWER_STATUS(ctypes.Structure):
    _fields_ = [("ACLineStatus", ctypes.c_ubyte), ("BatteryFlag", ctypes.c_ubyte), ("BatteryLifePercent", ctypes.c_ubyte),
                ("SystemStatusFlag", ctypes.c_ubyte), ("BatteryLifeTime", wintypes.DWORD), ("BatteryFullLifeTime", wintypes.DWORD)]


def power() -> dict:
    """On battery Windows slows the processor, and every step takes longer: worth knowing beside the numbers."""
    status = SYSTEM_POWER_STATUS()
    kernel32.GetSystemPowerStatus(ctypes.byref(status))
    source = {0: "battery", 1: "plugged in"}.get(status.ACLineStatus, "unknown")
    return {"source": source, "battery_saver": bool(status.SystemStatusFlag)}


def screen():
    """The main monitor's width and scale, in physical pixels."""
    ctypes.WinDLL("shcore").SetProcessDpiAwareness(2)
    return user32.GetSystemMetrics(0), user32.GetDpiForSystem() / 96


# --- The app -----------------------------------------------------------------------------

def running() -> list[int]:
    out = subprocess.run(["tasklist", "/FI", f"IMAGENAME eq {NAME}", "/FO", "CSV", "/NH"],
                         capture_output=True, text=True).stdout
    return [int(line.split('","')[1]) for line in out.splitlines() if line.startswith(f'"{NAME}"')]


def launch(exe: Path, trace: Path) -> subprocess.Popen:
    env = dict(os.environ, ISLAND_TRACE=str(trace))
    return subprocess.Popen([str(exe)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def stop(app: subprocess.Popen):
    subprocess.run(["taskkill", "/PID", str(app.pid), "/T", "/F"], capture_output=True)
    app.wait()


def tree(root: int) -> list[dict]:
    """The app and every process it started (the WebView), with their CPU time and memory."""
    script = ("Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,"
              "KernelModeTime,UserModeTime,WorkingSetSize,PrivatePageCount | ConvertTo-Json -Compress")
    rows = json.loads(subprocess.run(["powershell", "-NoProfile", "-Command", script],
                                     capture_output=True, text=True).stdout)
    found, todo = [], [root]
    while todo:
        pid = todo.pop()
        for row in rows:
            if row["ProcessId"] == pid:
                found.append(row)
            if row["ParentProcessId"] == pid and row["ProcessId"] != pid:
                todo.append(row["ProcessId"])
    return found


def cpu_ms(rows: list[dict]) -> dict[str, float]:
    by_name: dict[str, float] = {}
    for r in rows:
        by_name[r["Name"]] = by_name.get(r["Name"], 0) + (int(r["KernelModeTime"]) + int(r["UserModeTime"])) / 10_000
    return by_name


def memory_mb(rows: list[dict]) -> dict[str, dict[str, float]]:
    by_name: dict[str, dict[str, float]] = {}
    for r in rows:
        m = by_name.setdefault(r["Name"], {"processes": 0, "working_set": 0.0, "private": 0.0})
        m["processes"] += 1
        m["working_set"] += int(r["WorkingSetSize"]) / 2**20
        m["private"] += int(r["PrivatePageCount"]) / 2**20
    return by_name


# --- Reading the marks -------------------------------------------------------------------

def read(trace: Path) -> list[dict]:
    marks = []
    for line in trace.read_text(encoding="utf-8").splitlines():
        at, side, name, detail, *extra = line.split("\t")
        mark = {"at": int(at), "side": side, "name": name, "detail": detail}
        for e in extra:
            key, _, value = e.partition("=")
            mark[key] = int(value)
        marks.append(mark)
    return sorted(marks, key=lambda m: m["at"])


# Each step: a label, the side, the mark's name, a text its detail must hold, and whether
# to take the last such mark in the window (for the animation's end) instead of the first.
HOVER = [
    ("pointer seen", "rust", "pointer", "Island", False),
    ("status sent", "rust", "status", "Some(Island)", False),
    ("status received", "web", "status", "island", False),
    ("shape open", "web", "shape", "open", False),
    ("frame begins", "web", "frame-begin", "open", False),
    ("page work done", "web", "frame-painted", "open", False),
    ("first frame", "web", "frame", "open", False),
    ("animation ended", "web", "grown", "open", True),
]
LEAVE = [
    ("pointer seen", "rust", "pointer", "None", False),
    ("status received", "web", "status", "null", False),
    ("shape closed", "web", "shape", "", False),
    ("frame begins", "web", "frame-begin", "", False),
    ("page work done", "web", "frame-painted", "", False),
    ("first frame", "web", "frame", "", False),
    ("animation ended", "web", "grown", "", True),
]
SHORTCUT = [
    ("hotkey received", "rust", "shortcut", "", False),
    ("loop took it", "rust", "ask", "Toggle", False),
    ("focus asked", "rust", "focus-asked", "", False),
    ("status sent", "rust", "status", "keyboard: true", False),
    ("status received", "web", "status", "true", False),
    ("shape open", "web", "shape", "open", False),
    ("window focused", "web", "focus", "", False),
    ("tab focused", "web", "tab-focused", "", False),
    ("keyboard here", "rust", "keyboard-here", "", False),
    ("frame begins", "web", "frame-begin", "open", False),
    ("page work done", "web", "frame-painted", "open", False),
    ("first frame", "web", "frame", "open", False),
    ("animation ended", "web", "grown", "open", True),
]
ESCAPE = [
    ("key in page", "web", "escape", "", False),
    ("command received", "rust", "take-keyboard", "release", False),
    ("loop took it", "rust", "ask", "Release", False),
    ("focus returned", "rust", "focus-returned", "", False),
    ("status received", "web", "status", "false", False),
    ("window blurred", "web", "blur", "", False),
    ("shape closed", "web", "shape", "", False),
    ("frame begins", "web", "frame-begin", "", False),
    ("page work done", "web", "frame-painted", "", False),
    ("first frame", "web", "frame", "", False),
    ("animation ended", "web", "grown", "", True),
]
START = [
    ("process running", "rust", "start", "", False),
    ("window shown", "rust", "shown", "", False),
    ("page script", "web", "boot", "", False),
    ("settings read", "web", "settings", "", False),
    ("first render", "web", "shape", "", False),
    ("frame begins", "web", "frame-begin", "", False),
    ("page work done", "web", "frame-painted", "", False),
    ("first frame", "web", "frame", "", False),
]


def steps(marks: list[dict], t0: int, t1: int, chain) -> dict[str, float | None]:
    """Milliseconds from `t0` to each step of the chain, among the marks before `t1`."""
    window = [m for m in marks if t0 <= m["at"] < t1]
    out: dict[str, float | None] = {}
    for label, side, name, has, last in chain:
        hits = [m for m in window if m["side"] == side and m["name"] == name and has in m["detail"]]
        if label in ("shape closed", "frame begins", "page work done", "first frame") and chain in (LEAVE, ESCAPE):
            hits = [m for m in hits if m["detail"].split(" ")[0] in ("idle", "slim")]
        hit = (hits[-1] if last else hits[0]) if hits else None
        out[label] = None if hit is None else round((hit["at"] - t0) / 1000, 1)
    return out


def summary(runs: list[dict[str, float | None]]) -> dict[str, dict]:
    table = {}
    for label in runs[0]:
        values = [r[label] for r in runs if r[label] is not None]
        if not values:
            table[label] = {"n": 0}
            continue
        values.sort()
        table[label] = {
            "n": len(values),
            "median": round(statistics.median(values), 1),
            "p90": values[min(len(values) - 1, round(0.9 * (len(values) - 1)))],
            "min": values[0],
            "max": values[-1],
        }
    return table


def show(title: str, table: dict[str, dict]):
    print(f"\n{title}")
    print(f"  {'step':<18}{'median':>9}{'p90':>9}{'min':>9}{'max':>9}{'n':>5}")
    for label, s in table.items():
        if s["n"] == 0:
            print(f"  {label:<18}{'-':>9}{'-':>9}{'-':>9}{'-':>9}{0:>5}")
        else:
            print(f"  {label:<18}{s['median']:>9}{s['p90']:>9}{s['min']:>9}{s['max']:>9}{s['n']:>5}")


# --- The run -----------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--exe", type=Path, default=EXE)
    parser.add_argument("--rounds", type=int, default=20)
    parser.add_argument("--starts", type=int, default=5)
    parser.add_argument("--idle", type=float, default=30)
    parser.add_argument("--out", type=Path, default=Path.cwd() / "measure-out")
    args = parser.parse_args()

    if not args.exe.exists():
        sys.exit(f"{args.exe} is missing; build with `npx tauri build --no-bundle`")
    if running():
        sys.exit(f"{NAME} is already running; quit it first, from its tray icon")
    args.out.mkdir(parents=True, exist_ok=True)

    width, scale = screen()
    on = (width // 2, 2)  # The top rows are inside the closed island and the thin line alike.
    away = (width // 2, round(500 * scale))  # Below the window.
    user32.SetCursorPos(*away)

    result: dict = {"exe": str(args.exe), "screen": {"width": width, "scale": scale}, "power": power()}

    print(f"Start-up, {args.starts} times")
    starts = []
    for i in range(args.starts):
        trace = args.out / f"start-{i}.tsv"
        t0 = now_us()
        app = launch(args.exe, trace)
        time.sleep(4)
        stop(app)
        starts.append(steps(read(trace), t0, now_us(), START))
        time.sleep(1)
    result["start"] = summary(starts)

    trace = args.out / "run.tsv"
    app = launch(args.exe, trace)
    time.sleep(5)

    print(f"Idle, {args.idle:.0f} s with the island closed")
    before = tree(app.pid)
    time.sleep(args.idle)
    after = tree(app.pid)
    cpu0, cpu1 = cpu_ms(before), cpu_ms(after)
    result["idle"] = {
        "seconds": args.idle,
        "cpu_ms_per_s": {n: round((cpu1[n] - cpu0.get(n, 0)) / args.idle, 2) for n in cpu1},
        "memory_mb": {n: {k: round(v, 1) for k, v in m.items()} for n, m in memory_mb(after).items()},
    }

    print(f"Pointer, shortcut and Esc, {args.rounds} rounds")
    sent = []
    for _ in range(args.rounds):
        for kind, act in (
            ("hover", lambda: user32.SetCursorPos(*on)),
            ("leave", lambda: user32.SetCursorPos(*away)),
            ("shortcut", lambda: keys("ctrl", "alt", "space")),
            ("escape", lambda: keys("esc")),
        ):
            sent.append((kind, now_us()))
            act()
            time.sleep(SETTLE)
    stop(app)

    marks = read(trace)
    ends = [t for _, t in sent[1:]] + [now_us()]
    chains = {"hover": HOVER, "leave": LEAVE, "shortcut": SHORTCUT, "escape": ESCAPE}
    for kind, chain in chains.items():
        runs = [steps(marks, t0, t1, chain) for (k, t0), t1 in zip(sent, ends) if k == kind]
        result[kind] = summary(runs)

    ipc = sorted((m["arrived"] - m["at"]) / 1000 for m in marks if "arrived" in m)
    result["web_to_rust_ms"] = {"median": round(statistics.median(ipc), 2), "max": round(ipc[-1], 2)} if ipc else None
    def frames(kind: str) -> dict | None:
        rows = [dict(kv.split("=") for kv in m["detail"].split(" ")[1:]) | {"shape": m["detail"].split(" ")[0]}
                for m in marks if m["name"] == kind]
        if not rows:
            return None
        by_shape: dict[str, dict] = {}
        for shape in sorted({r["shape"] for r in rows}):
            mine = [r for r in rows if r["shape"] == shape]
            median = sorted(float(r["median"]) for r in mine)
            longest = sorted(float(r["max"]) for r in mine)
            count = sorted(int(r["frames"]) for r in mine)
            by_shape[shape or "-"] = {"n": len(mine), "frames": count[len(count) // 2],
                                      "median_gap": median[len(median) // 2], "longest_gap": longest[len(longest) // 2]}
        return by_shape
    result["animation_frames"] = frames("frames")
    result["still_frames"] = frames("frames-still")
    gaps = sorted(float(m["detail"].split("gap=")[1]) for m in marks if m["name"] == "frame" and "gap=" in m["detail"])
    result["frame_gap_ms"] = {"median": gaps[len(gaps) // 2], "min": gaps[0], "max": gaps[-1]} if gaps else None
    presences = sorted({m["detail"].split(",")[0] for m in marks if m["name"] == "status" and m["side"] == "rust"})
    result["presence_seen"] = presences

    show("Start-up: ms from launching the process", result["start"])
    show("Pointer onto the island: ms from the move", result["hover"])
    show("Pointer away: ms from the move", result["leave"])
    show("Shortcut: ms from the key press", result["shortcut"])
    show("Esc: ms from the key press", result["escape"])
    print(f"\nWeb mark to Rust, ms: {result['web_to_rust_ms']}")
    print(f"Idle CPU, ms per second: {result['idle']['cpu_ms_per_s']}")
    print(f"Memory, MB: {result['idle']['memory_mb']}")
    print(f"Frame gap, ms: {result['frame_gap_ms']}")
    print(f"Frames in the 800 ms after a change, by shape: {result['animation_frames']}")
    print(f"Frames while nothing moves: {result['still_frames']}")
    print(f"Presence: {presences}")
    print(f"Power: {result['power']}")

    (args.out / "result.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(f"\nSaved in {args.out}")


if __name__ == "__main__":
    main()
