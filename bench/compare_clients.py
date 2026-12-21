#!/usr/bin/env python3
"""Measure installed macOS database client footprints (and optional cold-start benchmarks).

Default mode (--footprint-only) never launches or kills any GUI app.
Optional --launch-bench mode launches each installed client, samples process-tree RSS, and quits.
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import plistlib
import subprocess
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
DEFAULT_OUT = HERE / "results-clients.json"

CANDIDATES = [
    ("Sqlward", ["/Applications/Sqlward.app", "/Applications/TableIQ.app"]),
    ("TablePlus", ["/Applications/TablePlus.app"]),
    ("DBeaver Community", ["/Applications/DBeaver.app"]),
    ("Beekeeper Studio", ["/Applications/Beekeeper Studio.app"]),
    ("Tabularis", ["/Applications/Tabularis.app"]),
]


def cmd_out(cmd: list[str]) -> str:
    try:
        res = subprocess.run(cmd, check=True, capture_output=True, text=True)
        return res.stdout.strip()
    except Exception:
        return "unknown"


def read_plist_version(app_path: Path) -> str:
    plist_path = app_path / "Contents" / "Info.plist"
    if not plist_path.exists():
        return "unknown"
    try:
        with plist_path.open("rb") as fh:
            data = plistlib.load(fh)
        return str(data.get("CFBundleShortVersionString") or data.get("CFBundleVersion") or "unknown")
    except Exception:
        return "unknown"


def dir_size_kb(path: Path) -> int:
    res = subprocess.run(["du", "-sk", str(path)], check=True, capture_output=True, text=True)
    return int(res.stdout.split()[0])


def tree_rss_mb(pid: int) -> float:
    res = subprocess.run(["ps", "-axo", "pid,ppid,rss"], capture_output=True, text=True)
    rows: list[tuple[int, int, int]] = []
    for line in res.stdout.splitlines()[1:]:
        parts = line.split()
        if len(parts) == 3 and all(p.isdigit() for p in parts):
            rows.append((int(parts[0]), int(parts[1]), int(parts[2])))
    seen = {pid}
    changed = True
    while changed:
        changed = False
        for p, pp, _ in rows:
            if pp in seen and p not in seen:
                seen.add(p)
                changed = True
    total_kb = sum(rss for p, _, rss in rows if p in seen)
    return round(total_kb / 1024.0, 2)


def find_main_pid(app_path: Path) -> int | None:
    res = subprocess.run(["pgrep", "-f", str(app_path / "Contents" / "MacOS")], capture_output=True, text=True)
    pids = [int(p) for p in res.stdout.split() if p.isdigit()]
    return min(pids) if pids else None


def launch_trial(app_path: Path, wait_s: float = 5.0) -> dict[str, Any]:
    t0 = time.perf_counter()
    subprocess.run(["open", "-ga", str(app_path)], check=True)
    pid = None
    while time.perf_counter() - t0 < 15.0:
        pid = find_main_pid(app_path)
        if pid is not None:
            break
        time.sleep(0.05)
    launch_to_pid_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    time.sleep(wait_s)
    rss = tree_rss_mb(pid) if pid else 0.0
    app_name = app_path.stem
    subprocess.run(["osascript", "-e", f'tell application "{app_name}" to quit'], capture_output=True)
    for _ in range(20):
        if find_main_pid(app_path) is None:
            break
        time.sleep(0.25)
    return {"launch_to_pid_ms": launch_to_pid_ms, "idle_tree_rss_mb": rss}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--footprint-only", action="store_true", help="Only measure installed .app bundle sizes.")
    parser.add_argument("--launch-bench", action="store_true", help="Also launch each installed app and sample idle RSS.")
    parser.add_argument("--trials", type=int, default=3, help="Trials per app when --launch-bench is set.")
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    args = parser.parse_args()

    do_launch = args.launch_bench and not args.footprint_only
    ram_bytes = int(cmd_out(["sysctl", "-n", "hw.memsize"])) if platform.system() == "Darwin" else 0

    clients: list[dict[str, Any]] = []
    for label, paths in CANDIDATES:
        found = next((Path(p) for p in paths if Path(p).exists()), None)
        if found is None:
            clients.append(
                {
                    "client": label,
                    "installed": False,
                    "bundle_path": None,
                    "bundle_name": None,
                    "version": None,
                    "size_mb": None,
                    "size_mib": None,
                    "note": "Not installed on test host — run bench/compare_clients.py",
                }
            )
            continue

        kb = dir_size_kb(found)
        size_bytes = kb * 1024
        entry: dict[str, Any] = {
            "client": label,
            "installed": True,
            "bundle_path": str(found),
            "bundle_name": found.name,
            "version": read_plist_version(found),
            "size_mb": round(size_bytes / 1_000_000.0, 1),
            "size_mib": round(kb / 1024.0, 1),
        }
        if found.name == "TableIQ.app":
            entry["note"] = "Pre-rename TableIQ preview bundle installed on host; same Rust/Tauri v2 codebase"
        if do_launch:
            trials = [launch_trial(found) for _ in range(args.trials)]
            pids = sorted(t["launch_to_pid_ms"] for t in trials)
            rsses = sorted(t["idle_tree_rss_mb"] for t in trials)
            entry["launch_trials"] = trials
            entry["median_launch_to_pid_ms"] = pids[len(pids) // 2]
            entry["median_idle_tree_rss_mb"] = rsses[len(rsses) // 2]
        clients.append(entry)

    payload = {
        "benchmark": "sqlward-client-comparison",
        "mode": "footprint+launch" if do_launch else "footprint-only",
        "host": {
            "os": f"macOS {cmd_out(['sw_vers', '-productVersion'])}" if platform.system() == "Darwin" else platform.platform(),
            "arch": platform.machine(),
            "cpu": cmd_out(["sysctl", "-n", "machdep.cpu.brand_string"]) if platform.system() == "Darwin" else platform.processor(),
            "ram_gb": round(ram_bytes / (1024.0 ** 3), 2) if ram_bytes else 0.0,
            "measured_at_unix": int(time.time()),
        },
        "clients": clients,
    }

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    for c in clients:
        if c["installed"]:
            print(f"{c['client']} ({c['bundle_name']} v{c['version']}): {c['size_mb']:.1f} MB ({c['size_mib']:.1f} MiB)")
        else:
            print(f"{c['client']}: not installed")
    print(f"Wrote {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
