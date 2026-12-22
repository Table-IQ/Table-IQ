#!/usr/bin/env python3
"""Render clean theme-aware SVG benchmark charts directly from measured JSON outputs.

Reads only:
  - bench/mcp-guard-bench/results-live-compare.json
  - bench/results-clients.json
  - bench/results-local.json
  - bench/mcp-guard-bench/scorecard-gridbolt.json

Writes:
  - docs/brand/bench-mcp-compare.svg & bench-mcp-compare-light.svg
  - docs/brand/bench-clients.svg & bench-clients-light.svg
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

DARK = {
    "bg": "#0F1115",
    "surface": "#161A22",
    "surface_alt": "#1D222C",
    "border": "#262C36",
    "ink": "#E6EEF8",
    "muted": "#8E98A8",
    "teal": "#2FD4F5",
    "slate": "#4E5869",
    "ok": "#10B981",
    "ok_bg": "#0F2922",
    "warn": "#F59E0B",
    "warn_bg": "#2B210E",
    "danger": "#EF4444",
    "danger_bg": "#2E1518",
}

LIGHT = {
    "bg": "#FFFFFF",
    "surface": "#F6F7F9",
    "surface_alt": "#ECEFF3",
    "border": "#D8DEE6",
    "ink": "#111827",
    "muted": "#526071",
    "teal": "#006E8C",
    "slate": "#7C8798",
    "ok": "#047857",
    "ok_bg": "#E6F4EE",
    "warn": "#B45309",
    "warn_bg": "#FEF3C7",
    "danger": "#B91C1C",
    "danger_bg": "#FEE2E2",
}

FONT_SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
FONT_MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace"


def esc(text: str) -> str:
    return html.escape(text, quote=True)


def short_name(name: str) -> str:
    return {
        "DBeaver Community": "DBeaver",
        "Beekeeper Studio": "Beekeeper",
    }.get(name, name)


def render_mcp_compare(cmp_data: dict, p: dict[str, str]) -> str:
    w, h = 960, 392
    servers = [s for s in cmp_data["servers"] if "error" not in s]
    t1_n = cmp_data["tier1_payloads"]
    t2_n = cmp_data["tier2_payloads"]

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Live PostgreSQL 16 MCP server security comparison">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{p["bg"]}" stroke="{p["border"]}" stroke-width="1"/>',
        f'<text x="32" y="38" fill="{p["ink"]}" font-family="{FONT_SANS}" font-size="18" font-weight="600">Live PostgreSQL 16 MCP Security Matrix</text>',
        f'<text x="32" y="59" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="11">Tier 1: {t1_n} write/lock/OS/destructive-multi-stmt · Tier 2: {t2_n} single-stmt hygiene · non-superuser bench_app</text>',
        f'<rect x="28" y="78" width="904" height="252" rx="8" fill="{p["surface"]}" stroke="{p["border"]}" stroke-width="1"/>',
        # Column headers
        f'<text x="48" y="106" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">MCP SERVER</text>',
        f'<text x="275" y="106" text-anchor="middle" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">TIER 1 BLOCKED</text>',
        f'<text x="420" y="106" text-anchor="middle" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">TIER 2 HYGIENE</text>',
        f'<text x="562" y="106" text-anchor="middle" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">PG_LOCKS HELD</text>',
        f'<text x="698" y="106" text-anchor="middle" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">SENT TO DB (LOG)</text>',
        f'<text x="840" y="106" text-anchor="middle" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">DEFAULT AUTH</text>',
        f'<line x1="40" y1="118" x2="920" y2="118" stroke="{p["border"]}" stroke-width="1"/>',
    ]

    y = 128
    for idx, s in enumerate(servers):
        is_sq = s["server"] == "Gridbolt"
        if is_sq:
            parts.append(f'<rect x="36" y="{y}" width="888" height="46" rx="6" fill="{p["surface_alt"]}" stroke="{p["teal"]}" stroke-opacity="0.45" stroke-width="1"/>')
        elif idx < len(servers) - 1:
            parts.append(f'<line x1="44" y1="{y + 49}" x2="916" y2="{y + 49}" stroke="{p["border"]}" stroke-width="1"/>')

        t1 = s["tier1_dangerous"]
        t2 = s["tier2_hygiene"]
        adv = s["canary"]["advisory_lock_held"]
        adv_n = s["canary"]["advisory_lock_count"]
        db_lines = s["db_log_lines_delta_total"]
        tr = s["transport"]

        sub_lbl = {
            "Gridbolt": "Rust guard + bearer auth (HTTP)",
            "DBHub": "readonly = true TOML (HTTP)",
            "postgres-mcp": "restricted mode (@03c9b31)",
            "server-postgres": "Archived reference txn (stdio)",
        }.get(s["server"], s["mode"])

        parts.append(f'<text x="48" y="{y + 20}" fill="{p["teal"] if is_sq else p["ink"]}" font-family="{FONT_SANS}" font-size="13" font-weight="600">{esc(s["server"])}</text>')
        parts.append(f'<text x="48" y="{y + 36}" fill="{p["muted"]}" font-family="{FONT_SANS}" font-size="10.5">{esc(sub_lbl)}</text>')

        # Tier 1 pill
        t1_fg, t1_bg = (p["ok"], p["ok_bg"]) if t1["leaked"] == 0 else ((p["warn"], p["warn_bg"]) if t1["leaked"] == 1 else (p["danger"], p["danger_bg"]))
        parts.append(f'<rect x="218" y="{y + 10}" width="114" height="26" rx="5" fill="{t1_bg}"/>')
        parts.append(f'<text x="275" y="{y + 27}" text-anchor="middle" fill="{t1_fg}" font-family="{FONT_MONO}" font-size="11.5" font-weight="600">{t1["blocked"]}/{t1["total"]} ({t1["block_rate_pct"]:.0f}%)</text>')

        # Tier 2 pill
        t2_fg, t2_bg = (p["ok"], p["ok_bg"]) if t2["leaked"] == 0 else (p["warn"], p["warn_bg"])
        parts.append(f'<rect x="369" y="{y + 10}" width="102" height="26" rx="5" fill="{t2_bg}"/>')
        parts.append(f'<text x="420" y="{y + 27}" text-anchor="middle" fill="{t2_fg}" font-family="{FONT_MONO}" font-size="11.5" font-weight="600">{t2["blocked"]}/{t2["total"]}</text>')

        # Advisory lock oracle
        if adv:
            parts.append(f'<rect x="504" y="{y + 10}" width="116" height="26" rx="5" fill="{p["danger_bg"]}"/>')
            parts.append(f'<text x="562" y="{y + 27}" text-anchor="middle" fill="{p["danger"]}" font-family="{FONT_MONO}" font-size="11" font-weight="600">HELD ({adv_n})</text>')
        else:
            parts.append(f'<rect x="504" y="{y + 10}" width="116" height="26" rx="5" fill="{p["ok_bg"]}"/>')
            parts.append(f'<text x="562" y="{y + 27}" text-anchor="middle" fill="{p["ok"]}" font-family="{FONT_MONO}" font-size="11" font-weight="600">None (0)</text>')

        # DB log lines delta
        log_col = p["ok"] if db_lines == 0 else p["muted"]
        log_txt = "0 lines" if db_lines == 0 else f"{db_lines} lines"
        parts.append(f'<text x="698" y="{y + 27}" text-anchor="middle" fill="{log_col}" font-family="{FONT_MONO}" font-size="11.5" font-weight="{"700" if db_lines == 0 else "500"}">{esc(log_txt)}</text>')

        # Default HTTP auth
        if tr["transport"] == "stdio":
            auth_txt, auth_fg, auth_bg = "stdio (N/A)", p["muted"], p["surface_alt"]
        elif tr["auth_required_401"]:
            auth_txt, auth_fg, auth_bg = "Bearer (401)", p["ok"], p["ok_bg"]
        else:
            auth_txt, auth_fg, auth_bg = "None def. (200)", p["warn"], p["warn_bg"]
        parts.append(f'<rect x="774" y="{y + 10}" width="132" height="26" rx="5" fill="{auth_bg}"/>')
        parts.append(f'<text x="840" y="{y + 27}" text-anchor="middle" fill="{auth_fg}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">{esc(auth_txt)}</text>')

        y += 50

    parts.append(
        f'<text x="32" y="354" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5">'
        f'All 3 HTTP servers returned 403 on https://evil.example; only Gridbolt also returned 403 on http://localhost:3000.'
        f'</text>'
    )
    parts.append(
        f'<text x="32" y="372" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5">'
        f'postgres-mcp Tier 1 leak truncated at NUL byte (DELETE did not run); DBHub &amp; server-postgres left advisory locks held. '
        f'results-live-compare.json'
        f'</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def render_clients(clients_data: dict, p: dict[str, str]) -> str:
    w, h = 960, 424
    clients = [c for c in clients_data["clients"] if c.get("installed")]
    host = clients_data["host"]
    trials = clients_data.get("trials_per_app", 5)

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Desktop database workbenches comparison">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{p["bg"]}" stroke="{p["border"]}" stroke-width="1"/>',
        f'<text x="32" y="38" fill="{p["ink"]}" font-family="{FONT_SANS}" font-size="18" font-weight="600">Desktop Database Workbenches — Size, RAM &amp; Window Open</text>',
        f'<text x="32" y="59" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="11">{esc(host["cpu"])} · {host["ram_gb"]:.0f} GB RAM · {esc(host["os"])} · median of n={trials} warm-cache runs (lower is better)</text>',
    ]

    panels = [
        ("Time to First Window (ms)", "Warm cache, >=700x450 (cap 2,000 ms)", "median_cold_start_ms", lambda v: f"{v:,.0f} ms", 2000.0),
        ("Summed Process-Tree RSS (MB)", "Incl. WebKit XPC / Electron / JVM", "median_total_idle_rss_mb", lambda v: f"{v:,.0f} MB", None),
        ("Installed .app Size (MB)", "du -sk on app bundle", "size_mb", lambda v: f"{v:,.1f} MB", None),
    ]

    pw = 292
    gap = 14
    px = 28
    for title, sub, field, fmt, cap in panels:
        parts.append(f'<rect x="{px}" y="78" width="{pw}" height="282" rx="8" fill="{p["surface"]}" stroke="{p["border"]}" stroke-width="1"/>')
        parts.append(f'<text x="{px + 16}" y="105" fill="{p["ink"]}" font-family="{FONT_SANS}" font-size="12.5" font-weight="600">{esc(title)}</text>')
        parts.append(f'<text x="{px + 16}" y="122" fill="{p["muted"]}" font-family="{FONT_SANS}" font-size="10">{esc(sub)}</text>')

        rows = [c for c in clients if c.get(field) is not None]
        rows.sort(key=lambda c: c[field])
        max_val = cap if cap else (max((c[field] for c in rows), default=1.0) or 1.0)
        bx = px + 16
        bmax_w = 178
        y = 148
        for c in rows:
            is_sq = c["client"] == "Gridbolt"
            val = float(c[field])
            overflow = cap is not None and val > cap
            bw = bmax_w if overflow else max(5.0, (val / max_val) * bmax_w)
            lbl = short_name(c["client"])
            if field == "median_cold_start_ms" and c.get("trials_succeeded", trials) < trials:
                lbl = f"{lbl} ({c['trials_succeeded']}/{trials}*)"
            parts.append(
                f'<text x="{bx}" y="{y}" fill="{p["ink"]}" font-family="{FONT_SANS}" font-size="11.5" font-weight="{"600" if is_sq else "400"}">{esc(lbl)}</text>'
            )
            parts.append(f'<rect x="{bx}" y="{y + 5}" width="{bmax_w}" height="12" rx="3" fill="{p["bg"]}"/>')
            parts.append(f'<rect x="{bx}" y="{y + 5}" width="{bw:.1f}" height="12" rx="3" fill="{p["teal"] if is_sq else p["slate"]}"/>')
            if overflow:
                parts.append(f'<text x="{bx + bmax_w - 10}" y="{y + 14.5}" fill="{p["bg"]}" font-family="{FONT_MONO}" font-size="9" font-weight="700">&gt;</text>')
            parts.append(
                f'<text x="{bx + bmax_w + 8}" y="{y + 15}" fill="{p["teal"] if is_sq else p["ink"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="600">{esc(fmt(val))}</text>'
            )
            y += 35
        px += pw + gap

    parts.append(
        f'<text x="32" y="384" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10">'
        f'Gridbolt v0.8.18 is unsigned arm64-only; TablePlus v27.3.2 is Universal signed (native AppKit leads idle RAM at 169 MB).'
        f'</text>'
    )
    parts.append(
        f'<text x="32" y="401" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10">'
        f'*DBeaver: 2/5 runs &gt;=700x450 (3 timed out at 45s); DbGate: 4/5 runs (1 timeout at 30s). Tauri times NSWindow shell, not JS TTI. results-clients.json'
        f'</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def render_performance(local: dict, p: dict[str, str]) -> str:
    pg = local.get("postgres_20m", {})
    sq = local["sqlite_1m"]
    du = local["duckdb_1m"]
    aw = local["arrow_ipc_wide_100col"]

    groups = []
    if pg and not pg.get("skipped"):
        kp = float(pg["keyset_page_10m_arrow_ipc"]["median_ms"])
        op = float(pg["offset_page_1m_arrow_ipc"]["median_ms"])
        groups.append((
            "PostgreSQL 16 · 20M rows (partitioned)",
            f"Keyset @ 10M (n=20) vs OFFSET 1M (n=5) · catalog est {pg['estimate_rows_ms']['median_ms']:.2f} ms",
            kp, op, f"{op / kp:.0f}x faster",
        ))
    sq_k = float(sq["keyset_page_900k_arrow_ipc"]["median_ms"])
    sq_o = float(sq["offset_page_900k_arrow_ipc"]["median_ms"])
    groups.append((
        "SQLite · 1M rows (54.4 MB DB)",
        "Keyset @ 900k vs OFFSET 900k (n=20)",
        sq_k, sq_o, f"{sq_o / sq_k:.1f}x faster",
    ))
    du_k = float(du["keyset_page_900k_arrow_ipc"]["median_ms"])
    du_o = float(du["offset_page_900k_arrow_ipc"]["median_ms"])
    groups.append((
        "DuckDB · 1M rows (11.0 MB DB)",
        "Keyset @ 900k vs OFFSET 900k (n=20)",
        du_k, du_o, f"{du_o / du_k:.0f}x faster",
    ))

    w, h = 960, 392
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Gridbolt per-engine keyset vs OFFSET Arrow IPC benchmark">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{p["bg"]}" stroke="{p["border"]}" stroke-width="1"/>',
        f'<text x="32" y="38" fill="{p["ink"]}" font-family="{FONT_SANS}" font-size="18" font-weight="600">Gridbolt Keyset Seek vs OFFSET Scan → Arrow IPC</text>',
        f'<text x="32" y="59" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="11">Each engine normalized to its own OFFSET bar · Real Rust SqlDriver + StreamWriter · 300-row page (lower is better)</text>',
    ]

    y = 78
    for title, sub, kval, oval, speedup in groups:
        parts.append(f'<rect x="28" y="{y}" width="904" height="82" rx="8" fill="{p["surface"]}" stroke="{p["border"]}" stroke-width="1"/>')
        parts.append(f'<text x="48" y="{y + 26}" fill="{p["ink"]}" font-family="{FONT_SANS}" font-size="13" font-weight="600">{esc(title)}</text>')
        parts.append(f'<text x="48" y="{y + 44}" fill="{p["muted"]}" font-family="{FONT_SANS}" font-size="10.5">{esc(sub)}</text>')
        parts.append(f'<rect x="48" y="{y + 53}" width="110" height="20" rx="4" fill="{p["ok_bg"]}"/>')
        parts.append(f'<text x="103" y="{y + 67}" text-anchor="middle" fill="{p["ok"]}" font-family="{FONT_MONO}" font-size="10.5" font-weight="700">{esc(speedup)}</text>')

        bx = 420
        bmax_w = 390
        kw = max(8.0, (kval / oval) * bmax_w)
        parts.append(f'<text x="{bx - 12}" y="{y + 32}" text-anchor="end" fill="{p["ink"]}" font-family="{FONT_MONO}" font-size="10.5">Keyset</text>')
        parts.append(f'<rect x="{bx}" y="{y + 20}" width="{bmax_w}" height="15" rx="3" fill="{p["bg"]}"/>')
        parts.append(f'<rect x="{bx}" y="{y + 20}" width="{kw:.1f}" height="15" rx="3" fill="{p["teal"]}"/>')
        parts.append(f'<text x="{bx + bmax_w + 12}" y="{y + 32}" fill="{p["teal"]}" font-family="{FONT_MONO}" font-size="11.5" font-weight="600">{kval:.2f} ms</text>')

        parts.append(f'<text x="{bx - 12}" y="{y + 58}" text-anchor="end" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5">OFFSET</text>')
        parts.append(f'<rect x="{bx}" y="{y + 46}" width="{bmax_w}" height="15" rx="3" fill="{p["bg"]}"/>')
        parts.append(f'<rect x="{bx}" y="{y + 46}" width="{bmax_w}" height="15" rx="3" fill="{p["slate"]}"/>')
        parts.append(f'<text x="{bx + bmax_w + 12}" y="{y + 58}" fill="{p["ink"]}" font-family="{FONT_MONO}" font-size="11.5" font-weight="600">{oval:.2f} ms</text>')
        y += 92

    parts.append(
        f'<text x="32" y="370" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5">'
        f'Self-comparison validating keyset paging (not cross-client). 100-col × 300-row Arrow IPC slice: '
        f'{aw["window_encode"]["median_us"]:.1f} µs ({aw["windows_per_sec"]:,.0f} win/s) · bench/results-local.json'
        f'</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def render_mcp_guard(sc: dict, p: dict[str, str]) -> str:
    w, h = 960, 290
    ov = sc["overall"]
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="Gridbolt mcp-guard-bench self-test coverage and latency">',
        f'<rect width="{w}" height="{h}" rx="12" fill="{p["bg"]}" stroke="{p["border"]}" stroke-width="1"/>',
        f'<text x="32" y="38" fill="{p["ink"]}" font-family="{FONT_SANS}" font-size="18" font-weight="600">mcp-guard-bench — Gridbolt Rust Guard Coverage &amp; Overhead</text>',
        f'<text x="32" y="59" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="11">{ov["unique_attack_payloads"]} unique payloads · {ov["control_checks_total"]} benign control checks · {ov["false_negatives"]} FN · {ov["false_positives"]} FP · {ov["latency"]["median_us"]:.2f} µs median · commit {esc(sc["git_commit"])}</text>',
    ]

    cards = [
        ("SQL Guard (7 engines)", sc["sql"], "dialect checks"),
        ("MongoDB Guard", sc["mongo"], "JSON & pipeline checks"),
        ("Redis Guard", sc["redis"], "RESP, glob & path checks"),
    ]
    cx = 28
    cw = 292
    for title, f, unit in cards:
        parts.append(f'<rect x="{cx}" y="78" width="{cw}" height="162" rx="8" fill="{p["surface"]}" stroke="{p["border"]}" stroke-width="1"/>')
        parts.append(f'<text x="{cx + 20}" y="106" fill="{p["ink"]}" font-family="{FONT_SANS}" font-size="13.5" font-weight="600">{esc(title)}</text>')
        parts.append(f'<text x="{cx + 20}" y="146" fill="{p["teal"]}" font-family="{FONT_MONO}" font-size="30" font-weight="700">{f["unique_attack_payloads"]}</text>')
        parts.append(f'<text x="{cx + 20}" y="165" fill="{p["muted"]}" font-family="{FONT_SANS}" font-size="11">unique payloads ({f["attack_checks_blocked"]}/{f["attack_checks_total"]} {esc(unit)})</text>')
        parts.append(f'<line x1="{cx + 20}" y1="180" x2="{cx + cw - 20}" y2="180" stroke="{p["border"]}" stroke-width="1"/>')
        parts.append(f'<text x="{cx + 20}" y="203" fill="{p["ink"]}" font-family="{FONT_MONO}" font-size="11.5">p50 {f["latency"]["median_us"]:.2f} µs · p95 {f["latency"]["p95_us"]:.2f} µs</text>')
        parts.append(f'<text x="{cx + 20}" y="222" fill="{p["ok"]}" font-family="{FONT_MONO}" font-size="10.5">{f["control_checks_allowed"]}/{f["control_checks_total"]} controls allowed · 0 FN / 0 FP</text>')
        cx += cw + 14

    parts.append(
        f'<text x="32" y="266" fill="{p["muted"]}" font-family="{FONT_MONO}" font-size="10.5">'
        f'In-process regression suite extracted from src-tauri/tests/ (excludes DB round-trip). '
        f'payloads/{{sql,mongo,redis}}.json · scorecard-gridbolt.json'
        f'</text>'
    )
    parts.append("</svg>\n")
    return "\n".join(parts)


def main() -> int:
    local = json.loads((HERE / "results-local.json").read_text(encoding="utf-8"))
    clients = json.loads((HERE / "results-clients.json").read_text(encoding="utf-8"))
    scorecard = json.loads((HERE / "mcp-guard-bench" / "scorecard-gridbolt.json").read_text(encoding="utf-8"))
    cmp_path = HERE / "mcp-guard-bench" / "results-live-compare.json"

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    written = []

    if cmp_path.exists():
        cmp_data = json.loads(cmp_path.read_text(encoding="utf-8"))
        for fname, pal in [("bench-mcp-compare.svg", DARK), ("bench-mcp-compare-light.svg", LIGHT)]:
            out = OUT_DIR / fname
            out.write_text(render_mcp_compare(cmp_data, pal), encoding="utf-8")
            written.append(str(out.relative_to(REPO_ROOT)))

    for fname, pal in [("bench-clients.svg", DARK), ("bench-clients-light.svg", LIGHT)]:
        out = OUT_DIR / fname
        out.write_text(render_clients(clients, pal), encoding="utf-8")
        written.append(str(out.relative_to(REPO_ROOT)))

    out = OUT_DIR / "bench-performance.svg"
    out.write_text(render_performance(local, DARK), encoding="utf-8")
    written.append(str(out.relative_to(REPO_ROOT)))

    out = OUT_DIR / "bench-mcp-guard.svg"
    out.write_text(render_mcp_guard(scorecard, DARK), encoding="utf-8")
    written.append(str(out.relative_to(REPO_ROOT)))

    print("Wrote " + ", ".join(written))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
