#!/usr/bin/env python3
"""Render clean neutral SVG benchmark charts directly from measured JSON outputs.

Reads only:
  - bench/results-local.json
  - bench/results-clients.json
  - bench/mcp-guard-bench/scorecard-sqlward.json

Writes:
  - docs/brand/bench-performance.svg
  - docs/brand/bench-mcp-guard.svg
"""

from __future__ import annotations

import html
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent
OUT_DIR = REPO_ROOT / "docs" / "brand"

BG = "#0F1115"
SURFACE = "#161A22"
BORDER = "#262C36"
INK = "#E6EEF8"
MUTED = "#8E98A8"
TEAL = "#3DBFB0"
TEAL_SOFT = "#1A3D3A"
SLATE = "#4E5869"
SLATE_LIGHT = "#6D788A"
OK = "#10B981"

FONT_SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
FONT_MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def render_performance_svg(local: dict, clients: dict) -> str:
    w, h = 960, 400
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Sqlward performance and app footprint benchmark chart">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{BG}" stroke="{BORDER}" stroke-width="1"/>',
        # Header
        f'<text x="32" y="38" fill="{INK}" font-family="{FONT_SANS}" font-size="18" font-weight="600">Sqlward Local Benchmarks &amp; macOS App Footprint</text>',
        f'<text x="32" y="59" fill="{MUTED}" font-family="{FONT_MONO}" font-size="11.5">{esc(clients["host"]["cpu"])} · {clients["host"]["ram_gb"]:.0f} GB RAM · {esc(clients["host"]["os"])} · n={local["host"]["trials"]} trials (median) · commit {esc(local["host"]["git_commit"])}</text>',
        # Left panel
        f'<rect x="28" y="80" width="440" height="270" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="48" y="109" fill="{INK}" font-family="{FONT_SANS}" font-size="13.5" font-weight="600">Installed macOS .app Size (MB, lower is better)</text>',
        f'<text x="48" y="126" fill="{MUTED}" font-family="{FONT_SANS}" font-size="11">Measured via du -sk on /Applications · DMG baseline: 27.4 MB</text>',
    ]

    installed = [c for c in clients["clients"] if c["installed"]]
    installed.sort(key=lambda c: c["size_mb"])
    max_mb = max(c["size_mb"] for c in installed) if installed else 1.0
    bar_x = 48
    bar_max_w = 310
    y = 160
    for c in installed:
        is_sqlward = c["client"] == "Sqlward"
        color = TEAL if is_sqlward else SLATE
        bw = max(6.0, (c["size_mb"] / max_mb) * bar_max_w)
        label = c["client"]
        if c["bundle_name"] == "TableIQ.app":
            label = f"Sqlward (TableIQ v{c['version']})"
        else:
            label = f"{c['client']} v{c['version']}"
        parts.append(f'<text x="{bar_x}" y="{y}" fill="{INK}" font-family="{FONT_SANS}" font-size="12" font-weight="{"600" if is_sqlward else "400"}">{esc(label)}</text>')
        parts.append(f'<rect x="{bar_x}" y="{y + 8}" width="{bar_max_w}" height="20" rx="4" fill="{BG}"/>')
        parts.append(f'<rect x="{bar_x}" y="{y + 8}" width="{bw:.1f}" height="20" rx="4" fill="{color}"/>')
        parts.append(f'<text x="{bar_x + bar_max_w + 10}" y="{y + 22}" fill="{TEAL if is_sqlward else INK}" font-family="{FONT_MONO}" font-size="12" font-weight="600">{c["size_mb"]:.1f} MB</text>')
        y += 56

    absent = [c["client"] for c in clients["clients"] if not c["installed"]]
    if absent:
        parts.append(f'<text x="48" y="334" fill="{MUTED}" font-family="{FONT_SANS}" font-size="10.5">Not installed on test host: {esc(", ".join(absent))}</text>')

    # Right panel: 1M-row paging (Keyset vs OFFSET)
    parts.extend([
        f'<rect x="492" y="80" width="440" height="270" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="512" y="109" fill="{INK}" font-family="{FONT_SANS}" font-size="13.5" font-weight="600">1M-Row Query → Arrow IPC (ms, median, lower is better)</text>',
        f'<text x="512" y="126" fill="{MUTED}" font-family="{FONT_SANS}" font-size="11">Real Rust SqlDriver + StreamWriter encode · 300-row page</text>',
    ])

    sq = local["sqlite_1m"]
    du = local["duckdb_1m"]
    rows = [
        ("SQLite · First page (row 1)", sq["first_page_300_arrow_ipc"]["median_ms"], TEAL),
        ("SQLite · Keyset seek (row 900k)", sq["keyset_page_900k_arrow_ipc"]["median_ms"], TEAL),
        ("SQLite · OFFSET scan (row 900k)", sq["offset_page_900k_arrow_ipc"]["median_ms"], SLATE),
        ("DuckDB · First page (row 1)", du["first_page_300_arrow_ipc"]["median_ms"], TEAL),
        ("DuckDB · Keyset seek (row 900k)", du["keyset_page_900k_arrow_ipc"]["median_ms"], TEAL),
        ("DuckDB · OFFSET scan (row 900k)", du["offset_page_900k_arrow_ipc"]["median_ms"], SLATE),
    ]
    max_ms = max(v for _, v, _ in rows) or 1.0
    rx = 512
    rmax_w = 240
    ry = 152
    for label, val, color in rows:
        bw = max(4.0, (val / max_ms) * rmax_w)
        parts.append(f'<text x="{rx}" y="{ry}" fill="{INK}" font-family="{FONT_SANS}" font-size="11.5">{esc(label)}</text>')
        parts.append(f'<rect x="{rx}" y="{ry + 5}" width="{rmax_w}" height="12" rx="3" fill="{BG}"/>')
        parts.append(f'<rect x="{rx}" y="{ry + 5}" width="{bw:.1f}" height="12" rx="3" fill="{color}"/>')
        parts.append(f'<text x="{rx + rmax_w + 10}" y="{ry + 15}" fill="{TEAL if color == TEAL else INK}" font-family="{FONT_MONO}" font-size="11.5" font-weight="600">{val:.2f} ms</text>')
        ry += 31

    # Footer
    aw = local["arrow_ipc_wide_100col"]
    parts.append(
        f'<text x="32" y="378" fill="{MUTED}" font-family="{FONT_MONO}" font-size="11">'
        f'100-col Arrow IPC (300 rows): {aw["window_encode"]["median_us"]:.1f} µs median ({aw["windows_per_sec"]:,.0f} win/s) · '
        f'./bench/run_local_benchmarks.sh · bench/results-local.json'
        f'</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def render_mcp_guard_svg(sc: dict) -> str:
    w, h = 960, 350
    ov = sc["overall"]
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Sqlward mcp-guard-bench adversarial scorecard">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{BG}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="32" y="38" fill="{INK}" font-family="{FONT_SANS}" font-size="18" font-weight="600">Sqlward MCP Firewall — Adversarial Guard Scorecard</text>',
        f'<text x="32" y="59" fill="{MUTED}" font-family="{FONT_MONO}" font-size="11.5">mcp-guard-bench v{esc(sc["version"])} · {ov["unique_attack_payloads"]} unique payloads · {ov["attack_checks_total"]} attack checks · {ov["control_checks_total"]} benign controls · commit {esc(sc["git_commit"])}</text>',
    ]

    # Top KPI strip (4 cards)
    kpis = [
        ("ATTACK CHECKS BLOCKED", f'{ov["attack_checks_blocked"]} / {ov["attack_checks_total"]}', OK),
        ("FALSE NEGATIVES", str(ov["false_negatives"]), OK if ov["false_negatives"] == 0 else "#EF4444"),
        ("FALSE POSITIVES", str(ov["false_positives"]), OK if ov["false_positives"] == 0 else "#EF4444"),
        ("GUARD LATENCY (MEDIAN)", f'{ov["latency"]["median_us"]:.2f} µs', TEAL),
    ]
    kx = 28
    kw = 215
    for title, value, color in kpis:
        parts.append(f'<rect x="{kx}" y="78" width="{kw}" height="70" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>')
        parts.append(f'<text x="{kx + 16}" y="101" fill="{MUTED}" font-family="{FONT_MONO}" font-size="10" font-weight="600">{esc(title)}</text>')
        parts.append(f'<text x="{kx + 16}" y="131" fill="{color}" font-family="{FONT_MONO}" font-size="22" font-weight="700">{esc(value)}</text>')
        kx += kw + 14

    # Breakdown panel
    parts.append(f'<rect x="28" y="164" width="902" height="142" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>')
    parts.append(f'<text x="48" y="191" fill="{INK}" font-family="{FONT_SANS}" font-size="13" font-weight="600">Breakdown by Guard Family (Attack Checks Blocked &amp; Check Latency)</text>')

    families = [
        ("SQL Guard (7 engines)", sc["sql"]),
        ("MongoDB Guard (JSON + pipelines)", sc["mongo"]),
        ("Redis Guard (RESP + globs + paths)", sc["redis"]),
    ]
    max_checks = max(f["attack_checks_total"] for _, f in families) or 1
    fy = 216
    bx = 268
    bmax_w = 290
    for label, f in families:
        bw = max(6.0, (f["attack_checks_blocked"] / max_checks) * bmax_w)
        pct_blocked = (f["attack_checks_blocked"] / f["attack_checks_total"] * 100.0) if f["attack_checks_total"] else 100.0
        parts.append(f'<text x="48" y="{fy + 13}" fill="{INK}" font-family="{FONT_SANS}" font-size="12">{esc(label)}</text>')
        parts.append(f'<rect x="{bx}" y="{fy}" width="{bmax_w}" height="18" rx="4" fill="{BG}"/>')
        parts.append(f'<rect x="{bx}" y="{fy}" width="{bw:.1f}" height="18" rx="4" fill="{TEAL}"/>')
        parts.append(
            f'<text x="{bx + bmax_w + 14}" y="{fy + 13}" fill="{INK}" font-family="{FONT_MONO}" font-size="11.5">'
            f'{f["attack_checks_blocked"]}/{f["attack_checks_total"]} ({pct_blocked:.0f}%) · '
            f'p50 {f["latency"]["median_us"]:.2f} µs · p95 {f["latency"]["p95_us"]:.2f} µs'
            f'</text>'
        )
        fy += 30

    parts.append(
        f'<text x="32" y="330" fill="{MUTED}" font-family="{FONT_MONO}" font-size="11">'
        f'payloads/{{sql,mongo,redis,http_transport}}.json · Guard latency excludes DB round-trip · '
        f'scorecard-sqlward.json'
        f'</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def main() -> int:
    local = json.loads((HERE / "results-local.json").read_text(encoding="utf-8"))
    clients = json.loads((HERE / "results-clients.json").read_text(encoding="utf-8"))
    scorecard = json.loads((HERE / "mcp-guard-bench" / "scorecard-sqlward.json").read_text(encoding="utf-8"))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    perf_path = OUT_DIR / "bench-performance.svg"
    guard_path = OUT_DIR / "bench-mcp-guard.svg"
    perf_path.write_text(render_performance_svg(local, clients), encoding="utf-8")
    guard_path.write_text(render_mcp_guard_svg(scorecard), encoding="utf-8")
    print(f"Wrote {perf_path.relative_to(REPO_ROOT)} and {guard_path.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
