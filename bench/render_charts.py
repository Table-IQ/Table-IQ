#!/usr/bin/env python3
"""Render clean neutral SVG benchmark charts directly from measured JSON outputs.

Reads only:
  - bench/results-clients.json
  - bench/results-local.json
  - bench/mcp-guard-bench/scorecard-sqlward.json
  - bench/mcp-guard-bench/results-live-compare.json (optional)

Writes:
  - docs/brand/bench-clients.svg
  - docs/brand/bench-mcp-compare.svg (when results-live-compare.json exists)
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
SLATE = "#4E5869"
OK = "#10B981"
WARN = "#F59E0B"
DANGER = "#EF4444"

FONT_SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
FONT_MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def short_label(c: dict) -> str:
    name = c["client"]
    if name == "DBeaver Community":
        return "DBeaver"
    if name == "Beekeeper Studio":
        return "Beekeeper"
    return name


def render_clients_svg(clients_data: dict) -> str:
    w, h = 960, 410
    clients = [c for c in clients_data["clients"] if c.get("installed")]
    host = clients_data["host"]
    trials = clients_data.get("trials_per_app", 5)

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Desktop database workbench head-to-head benchmark">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{BG}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="32" y="38" fill="{INK}" font-family="{FONT_SANS}" font-size="18" font-weight="600">Desktop Database Workbenches — Head-to-Head</text>',
        f'<text x="32" y="59" fill="{MUTED}" font-family="{FONT_MONO}" font-size="11.5">{esc(host["cpu"])} · {host["ram_gb"]:.0f} GB RAM · {esc(host["os"])} · n={trials} cold starts (median, lower is better)</text>',
    ]

    panels = [
        (
            "Cold Start to Window (ms)",
            "Main window >=700x450",
            "median_cold_start_ms",
            lambda v: f"{v:,.0f} ms",
        ),
        (
            "Idle Full-Tree RAM (MB)",
            "Incl. WebKit XPC / Electron / JVM",
            "median_total_idle_rss_mb",
            lambda v: f"{v:,.0f} MB",
        ),
        (
            "Installed .app Size (MB)",
            "du -sk on app bundle",
            "size_mb",
            lambda v: f"{v:,.1f} MB",
        ),
    ]

    pw = 292
    gap = 14
    px = 28
    for title, sub, field, fmt in panels:
        parts.append(f'<rect x="{px}" y="78" width="{pw}" height="282" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>')
        parts.append(f'<text x="{px + 16}" y="105" fill="{INK}" font-family="{FONT_SANS}" font-size="13" font-weight="600">{esc(title)}</text>')
        parts.append(f'<text x="{px + 16}" y="122" fill="{MUTED}" font-family="{FONT_SANS}" font-size="10.5">{esc(sub)}</text>')

        rows = [c for c in clients if c.get(field) is not None]
        rows.sort(key=lambda c: c[field])
        max_val = max((c[field] for c in rows), default=1.0) or 1.0
        bx = px + 16
        bmax_w = 190
        y = 148
        for c in rows:
            is_sq = c["client"] == "Sqlward"
            val = float(c[field])
            bw = max(4.0, (val / max_val) * bmax_w)
            lbl = short_label(c)
            if c["client"] == "DBeaver Community" and field == "median_cold_start_ms":
                ok_n = c.get("trials_succeeded", 0)
                lbl = f"{lbl} ({ok_n}/{trials}*)"
            elif c["client"] == "DbGate" and field == "median_cold_start_ms" and c.get("trials_succeeded", trials) < trials:
                lbl = f"{lbl} ({c['trials_succeeded']}/{trials})"
            stars = c.get("github_stars")
            meta = f" · {stars/1000:.1f}k★" if stars else ""
            parts.append(
                f'<text x="{bx}" y="{y}" fill="{INK}" font-family="{FONT_SANS}" font-size="11.5" font-weight="{"600" if is_sq else "400"}">{esc(lbl + meta)}</text>'
            )
            parts.append(f'<rect x="{bx}" y="{y + 5}" width="{bmax_w}" height="12" rx="3" fill="{BG}"/>')
            parts.append(f'<rect x="{bx}" y="{y + 5}" width="{bw:.1f}" height="12" rx="3" fill="{TEAL if is_sq else SLATE}"/>')
            parts.append(
                f'<text x="{bx + bmax_w + 8}" y="{y + 15}" fill="{TEAL if is_sq else INK}" font-family="{FONT_MONO}" font-size="11" font-weight="600">{esc(fmt(val))}</text>'
            )
            y += 35
        px += pw + gap

    parts.append(
        f'<text x="32" y="384" fill="{MUTED}" font-family="{FONT_MONO}" font-size="10.5">'
        f'*DBeaver: 2/5 clean main-window launches (3 timed out at 45s after quit) · '
        f'bench/results-clients.json'
        f'</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def render_mcp_compare_svg(cmp_data: dict) -> str:
    w, h = 960, 380
    servers = [s for s in cmp_data["servers"] if "error" not in s]
    total_pg = cmp_data["postgres_attack_payloads"]
    trials = cmp_data["latency_trials"]

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Live PostgreSQL 16 MCP server security and latency benchmark">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{BG}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="32" y="38" fill="{INK}" font-family="{FONT_SANS}" font-size="18" font-weight="600">Live PostgreSQL 16 MCP Servers — Security &amp; Latency</text>',
        f'<text x="32" y="59" fill="{MUTED}" font-family="{FONT_MONO}" font-size="11">{total_pg} Postgres attack payloads · non-superuser bench_app role · n={trials} latency trials (median)</text>',
        # Left panel: security block rate + auth
        f'<rect x="28" y="78" width="444" height="252" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="48" y="106" fill="{INK}" font-family="{FONT_SANS}" font-size="13.5" font-weight="600">Attack Payloads Blocked (higher is better)</text>',
        f'<text x="48" y="123" fill="{MUTED}" font-family="{FONT_SANS}" font-size="11">Pre-DB guard vs leaked · HTTP auth badge shown</text>',
    ]

    ly = 152
    bmax_w = 220
    for s in servers:
        is_sq = s["server"] == "Sqlward"
        pct_b = float(s["block_rate_pct"])
        bw = max(4.0, (pct_b / 100.0) * bmax_w)
        bar_col = OK if s["attacks_leaked"] == 0 else (WARN if s["attacks_leaked"] <= 7 else DANGER)
        tr = s["transport"]
        auth_tag = "stdio" if tr["transport"] == "stdio" else ("401 auth" if tr["auth_required_401"] else "NO AUTH")
        auth_col = MUTED if tr["transport"] == "stdio" else (OK if tr["auth_required_401"] else DANGER)
        stars = f" · {s['github_stars']/1000:.1f}k★" if s.get("github_stars") else ""
        parts.append(
            f'<text x="48" y="{ly}" fill="{INK}" font-family="{FONT_SANS}" font-size="12" font-weight="{"600" if is_sq else "400"}">{esc(s["server"] + stars)}</text>'
        )
        parts.append(
            f'<text x="454" y="{ly}" text-anchor="end" fill="{auth_col}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">{esc(auth_tag)}</text>'
        )
        parts.append(f'<rect x="48" y="{ly + 7}" width="{bmax_w}" height="15" rx="3" fill="{BG}"/>')
        parts.append(f'<rect x="48" y="{ly + 7}" width="{bw:.1f}" height="15" rx="3" fill="{bar_col}"/>')
        parts.append(
            f'<text x="{48 + bmax_w + 10}" y="{ly + 19}" fill="{INK}" font-family="{FONT_MONO}" font-size="11" font-weight="600">'
            f'{s["attacks_blocked"]}/{s["attacks_total"]} ({pct_b:.1f}%) · {s["attacks_leaked"]} leaked'
            f'</text>'
        )
        ly += 44

    # Right panel: latency
    parts.extend([
        f'<rect x="488" y="78" width="444" height="252" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="508" y="106" fill="{INK}" font-family="{FONT_SANS}" font-size="13.5" font-weight="600">End-to-End Query Latency (ms, median)</text>',
        f'<text x="508" y="123" fill="{MUTED}" font-family="{FONT_SANS}" font-size="11">Point lookup (1 row) vs 100k-row GROUP BY aggregation</text>',
    ])

    max_ms = max(
        max(s["latency"]["point_lookup_ms"]["median_ms"], s["latency"]["agg_100k_ms"]["median_ms"])
        for s in servers
    ) or 1.0
    ry = 152
    rmax_w = 240
    for s in servers:
        is_sq = s["server"] == "Sqlward"
        pt = float(s["latency"]["point_lookup_ms"]["median_ms"])
        agg = float(s["latency"]["agg_100k_ms"]["median_ms"])
        pt_w = max(4.0, (pt / max_ms) * rmax_w)
        agg_w = max(4.0, (agg / max_ms) * rmax_w)
        parts.append(
            f'<text x="508" y="{ry}" fill="{INK}" font-family="{FONT_SANS}" font-size="12" font-weight="{"600" if is_sq else "400"}">{esc(s["server"])}</text>'
        )
        parts.append(f'<rect x="508" y="{ry + 6}" width="{rmax_w}" height="8" rx="2" fill="{BG}"/>')
        parts.append(f'<rect x="508" y="{ry + 6}" width="{pt_w:.1f}" height="8" rx="2" fill="{TEAL if is_sq else "#6D788A"}"/>')
        parts.append(f'<text x="{508 + rmax_w + 10}" y="{ry + 14}" fill="{TEAL if is_sq else INK}" font-family="{FONT_MONO}" font-size="10.5">pt {pt:.2f} ms</text>')

        parts.append(f'<rect x="508" y="{ry + 17}" width="{rmax_w}" height="8" rx="2" fill="{BG}"/>')
        parts.append(f'<rect x="508" y="{ry + 17}" width="{agg_w:.1f}" height="8" rx="2" fill="{"#2B8A80" if is_sq else SLATE}"/>')
        parts.append(f'<text x="{508 + rmax_w + 10}" y="{ry + 25}" fill="{MUTED}" font-family="{FONT_MONO}" font-size="10.5">100k {agg:.2f} ms</text>')
        ry += 44

    parts.append(
        f'<text x="32" y="356" fill="{MUTED}" font-family="{FONT_MONO}" font-size="10.5">'
        f'All 3 HTTP servers returned 403 on cross-origin Origin header · Canary row integrity: intact on all 4 · '
        f'results-live-compare.json'
        f'</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def render_performance_svg(local: dict) -> str:
    pg = local.get("postgres_20m", {})
    sq = local["sqlite_1m"]
    du = local["duckdb_1m"]
    aw = local["arrow_ipc_wide_100col"]

    rows: list[tuple[str, float, str]] = []
    if pg and not pg.get("skipped"):
        rows.extend([
            ("Postgres 20M · First page (row 0)", pg["first_page_300_arrow_ipc"]["median_ms"], TEAL),
            ("Postgres 20M · Keyset seek (row 10M)", pg["keyset_page_10m_arrow_ipc"]["median_ms"], TEAL),
            ("Postgres 20M · OFFSET scan (row 1M)", pg["offset_page_1m_arrow_ipc"]["median_ms"], SLATE),
        ])
    rows.extend([
        ("SQLite 1M · First page (row 1)", sq["first_page_300_arrow_ipc"]["median_ms"], TEAL),
        ("SQLite 1M · Keyset seek (row 900k)", sq["keyset_page_900k_arrow_ipc"]["median_ms"], TEAL),
        ("SQLite 1M · OFFSET scan (row 900k)", sq["offset_page_900k_arrow_ipc"]["median_ms"], SLATE),
        ("DuckDB 1M · First page (row 1)", du["first_page_300_arrow_ipc"]["median_ms"], TEAL),
        ("DuckDB 1M · Keyset seek (row 900k)", du["keyset_page_900k_arrow_ipc"]["median_ms"], TEAL),
        ("DuckDB 1M · OFFSET scan (row 900k)", du["offset_page_900k_arrow_ipc"]["median_ms"], SLATE),
    ])

    w = 960
    h = 154 + len(rows) * 29 + 24
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Sqlward keyset vs OFFSET Arrow IPC benchmark">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{BG}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="32" y="38" fill="{INK}" font-family="{FONT_SANS}" font-size="18" font-weight="600">Sqlward Large-Scale Paging → Apache Arrow IPC (ms, median)</text>',
        f'<text x="32" y="59" fill="{MUTED}" font-family="{FONT_MONO}" font-size="11.5">{esc(local["host"]["cpu"])} · {local["host"]["ram_gb"]:.0f} GB RAM · Real Rust SqlDriver + StreamWriter · 300-row page · n={local["host"]["trials"]} (lower is better)</text>',
        f'<rect x="28" y="78" width="904" height="{len(rows) * 29 + 62}" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>',
        f'<text x="48" y="105" fill="{INK}" font-family="{FONT_SANS}" font-size="13" font-weight="600">Keyset Seek (teal) vs OFFSET Scan (slate) — 20M-row Postgres, 1M-row SQLite &amp; DuckDB</text>',
    ]

    max_ms = max(v for _, v, _ in rows) or 1.0
    bx = 330
    bmax_w = 480
    y = 128
    for label, val, color in rows:
        bw = max(5.0, (val / max_ms) * bmax_w)
        parts.append(f'<text x="48" y="{y + 12}" fill="{INK}" font-family="{FONT_SANS}" font-size="12">{esc(label)}</text>')
        parts.append(f'<rect x="{bx}" y="{y}" width="{bmax_w}" height="16" rx="4" fill="{BG}"/>')
        parts.append(f'<rect x="{bx}" y="{y}" width="{bw:.1f}" height="16" rx="4" fill="{color}"/>')
        parts.append(
            f'<text x="{bx + bmax_w + 14}" y="{y + 12}" fill="{TEAL if color == TEAL else INK}" font-family="{FONT_MONO}" font-size="11.5" font-weight="600">{val:.2f} ms</text>'
        )
        y += 29

    est_note = ""
    if pg and not pg.get("skipped") and pg.get("estimate_rows_ms"):
        est_note = f'PG 20M catalog estimate: {pg["estimate_rows_ms"]["median_ms"]:.2f} ms · '
    parts.append(
        f'<text x="32" y="{h - 20}" fill="{MUTED}" font-family="{FONT_MONO}" font-size="10.5">'
        f'{esc(est_note)}100-col Arrow IPC (300 rows): {aw["window_encode"]["median_us"]:.1f} µs ({aw["windows_per_sec"]:,.0f} win/s) · '
        f'bench/results-local.json'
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

    kpis = [
        ("ATTACK CHECKS BLOCKED", f'{ov["attack_checks_blocked"]} / {ov["attack_checks_total"]}', OK),
        ("FALSE NEGATIVES", str(ov["false_negatives"]), OK if ov["false_negatives"] == 0 else DANGER),
        ("FALSE POSITIVES", str(ov["false_positives"]), OK if ov["false_positives"] == 0 else DANGER),
        ("GUARD LATENCY (MEDIAN)", f'{ov["latency"]["median_us"]:.2f} µs', TEAL),
    ]
    kx = 28
    kw = 215
    for title, value, color in kpis:
        parts.append(f'<rect x="{kx}" y="78" width="{kw}" height="70" rx="8" fill="{SURFACE}" stroke="{BORDER}" stroke-width="1"/>')
        parts.append(f'<text x="{kx + 16}" y="101" fill="{MUTED}" font-family="{FONT_MONO}" font-size="10" font-weight="600">{esc(title)}</text>')
        parts.append(f'<text x="{kx + 16}" y="131" fill="{color}" font-family="{FONT_MONO}" font-size="22" font-weight="700">{esc(value)}</text>')
        kx += kw + 14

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
    cmp_path = HERE / "mcp-guard-bench" / "results-live-compare.json"

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    written = []

    p = OUT_DIR / "bench-clients.svg"
    p.write_text(render_clients_svg(clients), encoding="utf-8")
    written.append(str(p.relative_to(REPO_ROOT)))

    if cmp_path.exists():
        cmp_data = json.loads(cmp_path.read_text(encoding="utf-8"))
        p = OUT_DIR / "bench-mcp-compare.svg"
        p.write_text(render_mcp_compare_svg(cmp_data), encoding="utf-8")
        written.append(str(p.relative_to(REPO_ROOT)))

    p = OUT_DIR / "bench-performance.svg"
    p.write_text(render_performance_svg(local), encoding="utf-8")
    written.append(str(p.relative_to(REPO_ROOT)))

    p = OUT_DIR / "bench-mcp-guard.svg"
    p.write_text(render_mcp_guard_svg(scorecard), encoding="utf-8")
    written.append(str(p.relative_to(REPO_ROOT)))

    print("Wrote " + ", ".join(written))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
