#!/usr/bin/env python3
"""Measure macOS database client footprints, cold-start latency (ms), and idle full-tree RAM.

Default mode (--footprint-only) never launches or kills any GUI app.
--launch-bench compiles bench/measure_window.swift, runs 1 unrecorded warmup launch per app,
then measures N cold starts to first visible onscreen layer-0 window (>=700x450) plus idle
full-process-tree RSS (including newly spawned com.apple.WebKit.* XPC processes for Tauri apps).
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import plistlib
import re
import shutil
import statistics
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent
DEFAULT_OUT = HERE / "results-clients.json"
SWIFT_HELPER = HERE / "measure_window.swift"

CANDIDATES = [
    {
        "client": "Gridbolt",
        "repo": "gridbolt/gridbolt",
        "stack": "Rust / Tauri v2",
        "stars": None,
        "paths": [
            str(REPO_ROOT / "src-tauri" / "target" / "release" / "bundle" / "macos" / "Gridbolt.app"),
            "/Applications/Gridbolt.app",
            "/Applications/TableIQ.app",
        ],
    },
    {
        "client": "TablePlus",
        "repo": None,
        "stack": "Native macOS",
        "stars": None,
        "paths": ["/Applications/TablePlus.app"],
    },
    {
        "client": "Tabularis",
        "repo": "TabularisDB/tabularis",
        "stack": "Rust / Tauri v2",
        "stars": 5819,
        "paths": ["/Applications/Tabularis.app", "/Applications/tabularis.app"],
    },
    {
        "client": "DBeaver Community",
        "repo": "dbeaver/dbeaver",
        "stack": "Java / Eclipse RCP",
        "stars": 52776,
        "paths": ["/Applications/DBeaver.app"],
    },
    {
        "client": "Beekeeper Studio",
        "repo": "beekeeper-studio/beekeeper-studio",
        "stack": "Electron / Vue",
        "stars": 23994,
        "paths": ["/Applications/Beekeeper Studio.app"],
    },
    {
        "client": "DbGate",
        "repo": "dbgate/dbgate",
        "stack": "Electron / Svelte",
        "stars": 7425,
        "paths": ["/Applications/DbGate.app"],
    },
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


def ps_snapshot() -> list[tuple[int, int, int, str]]:
    """Return list of (pid, ppid, rss_kb, command_line)."""
    res = subprocess.run(["ps", "-axo", "pid=,ppid=,rss=,command="], capture_output=True, text=True)
    rows: list[tuple[int, int, int, str]] = []
    for line in res.stdout.splitlines():
        parts = line.strip().split(None, 3)
        if len(parts) == 4 and parts[0].isdigit() and parts[1].isdigit() and parts[2].isdigit():
            rows.append((int(parts[0]), int(parts[1]), int(parts[2]), parts[3]))
    return rows


def webkit_pids(snap: list[tuple[int, int, int, str]]) -> dict[int, int]:
    return {
        pid: rss
        for pid, _, rss, cmd in snap
        if "com.apple.WebKit." in cmd
    }


def app_bundle_pids(app_path: Path, main_pid: int | None = None) -> set[int]:
    marker = str(app_path.resolve()) + "/"
    snap = ps_snapshot()
    children: dict[int, list[int]] = {}
    matched: set[int] = set()
    if main_pid is not None:
        matched.add(main_pid)
    for pid, ppid, _, cmd in snap:
        children.setdefault(ppid, []).append(pid)
        if marker in cmd:
            matched.add(pid)
    stack = list(matched)
    while stack:
        cur = stack.pop()
        for ch in children.get(cur, []):
            if ch not in matched:
                matched.add(ch)
                stack.append(ch)
    return matched


def force_quit_app(app_path: Path, main_pid: int | None = None) -> None:
    app_name = app_path.stem
    try:
        subprocess.run(
            ["osascript", "-e", f'tell application "{app_name}" to quit'],
            capture_output=True,
            timeout=5,
        )
    except (subprocess.TimeoutExpired, OSError):
        pass
    deadline = time.monotonic() + 3.0
    while time.monotonic() < deadline:
        if not app_bundle_pids(app_path, main_pid):
            return
        time.sleep(0.2)
    remaining = app_bundle_pids(app_path, main_pid)
    for pid in remaining:
        try:
            os.kill(pid, 15)
        except OSError:
            pass
    deadline = time.monotonic() + 3.0
    while time.monotonic() < deadline:
        if not app_bundle_pids(app_path, main_pid):
            return
        time.sleep(0.2)
    for pid in app_bundle_pids(app_path, main_pid):
        try:
            os.kill(pid, 9)
        except OSError:
            pass
    time.sleep(0.5)


def true_median(values: list[float]) -> float:
    return round(float(statistics.median(values)), 1)


def phys_footprint_mb(pid: int) -> float | None:
    """Best-effort macOS physical memory footprint (`footprint -p <pid>`), None if unavailable."""
    if platform.system() != "Darwin":
        return None
    try:
        res = subprocess.run(["footprint", "-p", str(pid)], capture_output=True, text=True, timeout=5)
        if res.returncode != 0:
            return None
        m = re.search(r"Footprint:\s*([0-9.]+)\s*(B|KB|MB|GB)", res.stdout)
        if not m:
            return None
        val = float(m.group(1))
        unit = m.group(2)
        if unit == "KB":
            return round(val / 1024.0, 1)
        if unit == "MB":
            return round(val, 1)
        if unit == "GB":
            return round(val * 1024.0, 1)
        return round(val / (1024.0 * 1024.0), 1)
    except Exception:
        return None


def compile_window_helper(tmpdir: Path) -> Path:
    out_bin = tmpdir / "measure_window"
    subprocess.run(
        ["swiftc", "-O", str(SWIFT_HELPER), "-o", str(out_bin)],
        check=True,
    )
    return out_bin


def measure_one_trial(helper: Path, app_path: Path, timeout_s: float, settle_s: float) -> dict[str, Any]:
    force_quit_app(app_path)
    time.sleep(1.0)
    before_webkit = webkit_pids(ps_snapshot())

    res = subprocess.run(
        [str(helper), str(app_path), str(int(timeout_s))],
        capture_output=True,
        text=True,
        timeout=timeout_s + 15,
    )
    line = (res.stdout or "").strip().splitlines()[-1] if (res.stdout or "").strip() else "{}"
    data = json.loads(line)
    if not data.get("launched"):
        force_quit_app(app_path)
        return {"launched": False, "reason": data.get("reason", "unknown")}

    main_pid = int(data["pid"])
    time.sleep(settle_s)
    snap = ps_snapshot()
    tree_pids = app_bundle_pids(app_path, main_pid)
    rss_by_pid = {pid: rss for pid, _, rss, _ in snap}
    app_tree_kb = sum(rss_by_pid.get(p, 0) for p in tree_pids)

    after_webkit = webkit_pids(snap)
    # Count only newly spawned WebKit XPC processes not already attributed to tree_pids
    webkit_delta_kb = sum(
        rss for pid, rss in after_webkit.items() if pid not in before_webkit and pid not in tree_pids
    )
    app_tree_mb = round(app_tree_kb / 1024.0, 1)
    webkit_delta_mb = round(webkit_delta_kb / 1024.0, 1)
    total_mb = round((app_tree_kb + webkit_delta_kb) / 1024.0, 1)
    fp_vals = [phys_footprint_mb(p) for p in tree_pids]
    fp_mb = round(sum(v for v in fp_vals if v is not None), 1) if all(v is not None for v in fp_vals) else None

    force_quit_app(app_path, main_pid)
    time.sleep(1.5)
    return {
        "launched": True,
        "cold_start_ms": float(data["cold_start_ms"]),
        "window_w": data.get("window_w"),
        "window_h": data.get("window_h"),
        "app_tree_rss_mb": app_tree_mb,
        "webkit_delta_rss_mb": webkit_delta_mb,
        "total_idle_rss_mb": total_mb,
        "app_tree_phys_footprint_mb": fp_mb,
        "process_count": len(tree_pids),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--footprint-only", action="store_true", help="Only measure installed .app bundle sizes.")
    parser.add_argument("--launch-bench", action="store_true", help="Measure cold-start ms and idle full-tree RAM.")
    parser.add_argument("--trials", type=int, default=5, help="Measured trials per app when --launch-bench is set.")
    parser.add_argument("--timeout", type=float, default=30.0, help="Per-launch window timeout in seconds.")
    parser.add_argument("--settle", type=float, default=5.0, help="Seconds after window appears before sampling RSS.")
    parser.add_argument("--only", default="", help="Comma-separated client names to re-measure and merge into --out.")
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    args = parser.parse_args()

    only_set = {s.strip().lower() for s in args.only.split(",") if s.strip()}
    out_path = Path(args.out)
    existing_by_name: dict[str, dict[str, Any]] = {}
    if only_set and out_path.exists():
        prev = json.loads(out_path.read_text(encoding="utf-8"))
        existing_by_name = {c["client"].lower(): c for c in prev.get("clients", [])}

    do_launch = args.launch_bench and not args.footprint_only
    ram_bytes = int(cmd_out(["sysctl", "-n", "hw.memsize"])) if platform.system() == "Darwin" else 0

    clients: list[dict[str, Any]] = []
    tmpdir = Path(tempfile.mkdtemp(prefix="gridbolt-bench-")) if do_launch else None
    try:
        helper = compile_window_helper(tmpdir) if do_launch and tmpdir else None
        for spec in CANDIDATES:
            if only_set and spec["client"].lower() not in only_set:
                if spec["client"].lower() in existing_by_name:
                    clients.append(existing_by_name[spec["client"].lower()])
                continue
            found = next((Path(p) for p in spec["paths"] if Path(p).exists()), None)
            if found is None:
                clients.append(
                    {
                        "client": spec["client"],
                        "repo": spec["repo"],
                        "stack": spec["stack"],
                        "github_stars": spec["stars"],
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
                "client": spec["client"],
                "repo": spec["repo"],
                "stack": spec["stack"],
                "github_stars": spec["stars"],
                "installed": True,
                "bundle_path": str(found),
                "bundle_name": found.name,
                "version": read_plist_version(found),
                "size_mb": round(size_bytes / 1_000_000.0, 1),
                "size_mib": round(kb / 1024.0, 1),
            }
            if found.name == "TableIQ.app":
                entry["note"] = "Pre-rename TableIQ preview bundle; same Rust/Tauri v2 codebase"

            if do_launch and helper:
                print(f"==> Benchmarking {spec['client']} ({found.name} v{entry['version']})...", flush=True)
                # 1 unrecorded warmup launch
                warm = measure_one_trial(helper, found, args.timeout, min(args.settle, 3.0))
                if not warm.get("launched"):
                    entry["launch_failed"] = True
                    entry["launch_error"] = warm.get("reason", "warmup failed to show window")
                    print(f"    SKIPPED (warmup failed): {entry['launch_error']}", flush=True)
                else:
                    trials = []
                    for i in range(args.trials):
                        t = measure_one_trial(helper, found, args.timeout, args.settle)
                        print(
                            f"    trial {i + 1}/{args.trials}: "
                            + (
                                f"cold_start={t['cold_start_ms']:.1f}ms, "
                                f"rss={t['total_idle_rss_mb']:.1f}MB "
                                f"(tree={t['app_tree_rss_mb']:.1f} + webkit_delta={t['webkit_delta_rss_mb']:.1f})"
                                if t.get("launched")
                                else f"FAILED: {t.get('reason')}"
                            ),
                            flush=True,
                        )
                        trials.append(t)
                    ok = [t for t in trials if t.get("launched")]
                    entry["launch_trials"] = trials
                    if ok:
                        cs = [t["cold_start_ms"] for t in ok]
                        tot = [t["total_idle_rss_mb"] for t in ok]
                        tr = [t["app_tree_rss_mb"] for t in ok]
                        wk = [t["webkit_delta_rss_mb"] for t in ok]
                        entry["launch_failed"] = False
                        entry["trials_succeeded"] = len(ok)
                        entry["median_cold_start_ms"] = true_median(cs)
                        entry["min_cold_start_ms"] = round(min(cs), 1)
                        entry["max_cold_start_ms"] = round(max(cs), 1)
                        entry["median_app_tree_rss_mb"] = true_median(tr)
                        entry["median_webkit_delta_rss_mb"] = true_median(wk)
                        entry["median_total_idle_rss_mb"] = true_median(tot)
                        entry["min_total_idle_rss_mb"] = round(min(tot), 1)
                        entry["max_total_idle_rss_mb"] = round(max(tot), 1)
                        entry["median_idle_tree_rss_mb"] = entry["median_total_idle_rss_mb"]
                    else:
                        entry["launch_failed"] = True
                        entry["launch_error"] = ok[0].get("reason") if ok else "all measured trials failed"
            clients.append(entry)
    finally:
        if tmpdir and tmpdir.exists():
            shutil.rmtree(tmpdir, ignore_errors=True)

    payload = {
        "benchmark": "gridbolt-client-comparison",
        "mode": "footprint+launch" if do_launch else "footprint-only",
        "trials_per_app": args.trials if do_launch else 0,
        "settle_seconds": args.settle if do_launch else 0,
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
    print(f"\nWrote {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
