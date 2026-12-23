"""Compares builds of the app by how they follow other windows.

For each build: how soon the island hides when a window goes full screen and shows again when it
leaves, and the Rust process's CPU at rest and while the pointer moves. The builds take turns, so that
what else the computer does falls on all of them alike.

Usage: python scripts/measure_windows.py NAME=EXE [NAME=EXE ...] [--runs N] [--rounds N] [--seconds S] [--out DIR]

Close any running copy of the app first, and leave no full-screen window open on the main monitor: the
island would stay hidden. While it runs, leave the mouse and keyboard alone. It opens a grey window over
the whole screen for a second at a time.
"""

import argparse
import ctypes
import json
import math
import random
import statistics
import sys
import time
from ctypes import wintypes
from pathlib import Path

from measure import kernel32, keys, launch, now_us, power, read, running, screen, stop, user32

SWP_NOACTIVATE, SWP_SHOWWINDOW = 0x0010, 0x0040
WS_POPUP, WS_CAPTION, WS_THICKFRAME = 0x80000000, 0x00C00000, 0x00040000
GWL_STYLE = -16
# Longer than the slowest look at the windows (0.32 s in the build before the events), with room to spare.
SETTLE = 0.6

user32.CreateWindowExW.restype = wintypes.HWND
user32.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD] + [ctypes.c_int] * 4 + [
    wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID]
user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND] + [ctypes.c_int] * 4 + [wintypes.UINT]
user32.GetForegroundWindow.restype = wintypes.HWND
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
kernel32.QueryProcessCycleTime.argtypes = [wintypes.HANDLE, ctypes.POINTER(ctypes.c_uint64)]
kernel32.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4


class LASTINPUTINFO(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.UINT), ("dwTime", wintypes.DWORD)]


def last_input() -> int:
    info = LASTINPUTINFO(ctypes.sizeof(LASTINPUTINFO), 0)
    user32.GetLastInputInfo(ctypes.byref(info))
    return info.dwTime


def cursor() -> tuple[int, int]:
    at = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(at))
    return at.x, at.y


def full_screen_windows(width: int, height: int) -> list[str]:
    """Windows that hide the island: they cover the main monitor and have no frame (`Seen::fills`)."""
    found = []
    dwm = ctypes.WinDLL("dwmapi")

    @ctypes.WINFUNCTYPE(ctypes.c_bool, wintypes.HWND, wintypes.LPARAM)
    def look(hwnd, _):
        cloaked, r, name = wintypes.DWORD(), wintypes.RECT(), ctypes.create_unicode_buffer(64)
        dwm.DwmGetWindowAttribute(wintypes.HWND(hwnd), 14, ctypes.byref(cloaked), 4)
        if not user32.IsWindowVisible(hwnd) or user32.IsIconic(hwnd) or cloaked.value:
            return True
        user32.GetWindowRect(hwnd, ctypes.byref(r))
        user32.GetClassNameW(hwnd, name, 64)
        style = user32.GetWindowLongW(hwnd, GWL_STYLE)
        framed = style & WS_CAPTION == WS_CAPTION or style & WS_THICKFRAME
        covers = r.left <= 0 and r.top <= 0 and r.right >= width and r.bottom >= height
        if covers and not (user32.IsZoomed(hwnd) and framed) and name.value not in ("Progman", "WorkerW"):
            found.append(name.value)
        return True

    user32.EnumWindows(look, 0)
    return found


def pump(seconds: float):
    """Waits while answering the test window's messages, so that Windows does not call it hung."""
    end, message = time.perf_counter() + seconds, wintypes.MSG()
    while time.perf_counter() < end:
        while user32.PeekMessageW(ctypes.byref(message), None, 0, 0, 1):
            user32.DispatchMessageW(ctypes.byref(message))
        time.sleep(0.005)


def cpu(handle: int) -> tuple[int, float]:
    """Cycles, which count short wakes exactly, and milliseconds, which Windows may count in coarse steps."""
    cycles, t = ctypes.c_uint64(), [wintypes.FILETIME() for _ in range(4)]
    kernel32.QueryProcessCycleTime(handle, ctypes.byref(cycles))
    kernel32.GetProcessTimes(handle, *(ctypes.byref(x) for x in t))
    return cycles.value, sum((x.dwHighDateTime << 32) | x.dwLowDateTime for x in t[2:]) / 10_000


def rate(handle: int, seconds: float, act) -> dict:
    start, before = time.perf_counter(), cpu(handle)
    disturbed = act(seconds)
    took, after = time.perf_counter() - start, cpu(handle)
    return {"mcycles_per_s": round((after[0] - before[0]) / took / 1e6, 3),
            "ms_per_s": round((after[1] - before[1]) / took, 2), "disturbed": disturbed}


def measure(exe: Path, trace: Path, rounds: int, seconds: float, width: int, height: int) -> dict:
    away = (width // 2, height * 3 // 4)
    user32.SetCursorPos(*away)
    app = launch(exe, trace)
    try:
        time.sleep(5)
        handle = int(app._handle)

        def rest(s: float) -> bool:
            before = last_input()
            time.sleep(s)
            return last_input() != before or cursor() != away

        def move(s: float, every: float) -> bool:
            end, i, disturbed, at = time.perf_counter() + s, 0, False, away
            user32.SetCursorPos(*at)
            while time.perf_counter() < end:
                disturbed |= cursor() != at
                i += 1
                at = (away[0] + round(150 * math.cos(i / 20)), away[1] + round(80 * math.sin(i / 20)))
                user32.SetCursorPos(*at)
                time.sleep(every)
            moves.append(round(i / s))
            return disturbed

        moves: list[int] = []
        idle = rate(handle, seconds, rest)
        moving = rate(handle, seconds, lambda s: move(s, 0.008))
        fast = rate(handle, seconds, lambda s: move(s, 0.001))
        user32.SetCursorPos(*away)

        # Resized rather than opened: like a browser gone full screen, it sends no event but "location changed".
        small = (width // 2 - 200, height // 2, 400, 300)
        hwnd = user32.CreateWindowExW(0, "STATIC", "measure_windows", WS_POPUP, *small, None, None, None, None)
        if not hwnd:
            raise ctypes.WinError(ctypes.get_last_error())
        user32.SetWindowPos(hwnd, None, *small, SWP_NOACTIVATE | SWP_SHOWWINDOW)
        # In front, as a window that goes full screen is. Windows lets a process that just sent input do this.
        keys("alt")
        user32.SetForegroundWindow(hwnd)
        pump(1)
        if user32.GetForegroundWindow() != hwnd:
            raise RuntimeError("Windows did not let the test window come to the front")
        sent = []
        for _ in range(rounds):
            for kind, area in (("hidden", (0, 0, width, height)), ("shown", small)):
                sent.append((kind, now_us()))
                user32.SetWindowPos(hwnd, None, *area, SWP_NOACTIVATE)
                # A random length, so that the changes fall anywhere between two looks of the loop.
                pump(SETTLE + random.random() * 0.4)
        user32.DestroyWindow(hwnd)
    finally:
        stop(app)

    marks = read(trace)
    delays: dict[str, list] = {"hidden": [], "shown": []}
    for (kind, t0), t1 in zip(sent, [t for _, t in sent[1:]] + [now_us()]):
        hit = next((m for m in marks if t0 <= m["at"] < t1 and m["side"] == "rust" and m["name"] == kind), None)
        delays[kind].append(None if hit is None else round((hit["at"] - t0) / 1000, 1))
    return {"idle": idle, "moving": moving, "fast": fast, "moves_per_s": moves, **delays}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("builds", nargs="+", metavar="NAME=EXE")
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--rounds", type=int, default=12)
    parser.add_argument("--seconds", type=float, default=10)
    parser.add_argument("--out", type=Path, default=Path.cwd() / "measure-out")
    args = parser.parse_args()

    builds = {name: Path(exe).resolve() for name, _, exe in (b.partition("=") for b in args.builds)}
    for exe in builds.values():
        if not exe.is_file():
            sys.exit(f"{exe} is missing")
    if running():
        sys.exit("The app is already running; quit it first, from its tray icon")
    width, scale = screen()
    height = user32.GetSystemMetrics(1)
    if found := full_screen_windows(width, height):
        sys.exit(f"A full-screen window hides the island: {', '.join(found)}. Leave full screen first.")
    args.out.mkdir(parents=True, exist_ok=True)

    result: dict = {"screen": [width, height, scale], "power": power(), "runs": []}
    for i in range(args.runs):
        order = list(builds) if i % 2 == 0 else list(reversed(builds))
        for name in order:
            print(f"Run {i + 1} of {args.runs}: {name}", flush=True)
            trace = args.out / f"windows-{name}-{i}.tsv"
            result["runs"].append({"build": name, **measure(builds[name], trace, args.rounds, args.seconds, width, height)})
            time.sleep(1)
    result["full_screen_at_end"] = full_screen_windows(width, height)
    result["power_at_end"] = power()
    (args.out / "windows.json").write_text(json.dumps(result, indent=2), encoding="utf-8")

    for name in builds:
        runs = [r for r in result["runs"] if r["build"] == name]
        print(f"\n{name}")
        for kind in ("hidden", "shown"):
            every = [d for r in runs for d in r[kind]]
            values = sorted(d for d in every if d is not None)
            if values:
                p90 = values[round(0.9 * (len(values) - 1))]
                print(f"  {kind:<8} ms: median {statistics.median(values):.1f}, p90 {p90}, min {values[0]}, "
                      f"max {values[-1]}, n {len(values)}, missed {len(every) - len(values)}")
            else:
                print(f"  {kind:<8} never seen")
        for kind in ("idle", "moving", "fast"):
            print(f"  {kind:<8} Mcycles/s: {[r[kind]['mcycles_per_s'] for r in runs]}, ms/s: "
                  f"{[r[kind]['ms_per_s'] for r in runs]}, disturbed: {sum(r[kind]['disturbed'] for r in runs)}")
        print(f"  pointer moves per second, moving and fast: {[r['moves_per_s'] for r in runs]}")
    print(f"\nPower: {result['power']}; full screen at the end: {result['full_screen_at_end']}\nSaved in {args.out}")


if __name__ == "__main__":
    main()
