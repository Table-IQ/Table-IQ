# Sqlward Benchmarks

_Status: **Phase 4 Comparative Benchmarks Complete — Real Numbers Measured on Apple M4** (`commit 512287e`)._

Sqlward refuses to publish fake or cherry-picked speed charts. Every number published here and in `README.md` comes from a reproducible script in [`bench/`](../bench/), run on the same Apple M4 Mac, database, and dataset across every client and MCP server, with raw JSON output committed alongside the charts. **Where another tool beats Sqlward, we publish that number plainly.**

![Desktop Database Workbenches — Head-to-Head](brand/bench-clients.svg)

![Live PostgreSQL 16 MCP Servers — Security & Latency](brand/bench-mcp-compare.svg)

![Sqlward Large-Scale Paging → Apache Arrow IPC](brand/bench-performance.svg)

![Sqlward MCP Firewall Adversarial Guard Scorecard](brand/bench-mcp-guard.svg)

---

## Host & Methodology Disclosure

- **Hardware**: Apple M4 · 16 GB RAM · macOS 27.2.1 (`arm64`)
- **Database**: Docker `postgres:16` (`127.0.0.1:55439`, zero bind mounts) for live MCP & 20M-row `big.sql` runs
- **Desktop GUI measurement**: `bench/measure_window.swift` polls `CGWindowListCopyWindowInfo` every 5 ms until a layer-0 onscreen window `>= 700×450` appears (excluding splash screens); 1 unrecorded warmup + `n = 5` measured cold starts per app; idle RAM sums main PID + descendants + bundle-path PIDs + **newly spawned `com.apple.WebKit.*` XPC delta** after 5 s settle (so WKWebView memory is honestly attributed to Tauri apps).
- **Raw JSON**: [`bench/results-clients.json`](../bench/results-clients.json) · [`bench/mcp-guard-bench/results-live-compare.json`](../bench/mcp-guard-bench/results-live-compare.json) · [`bench/results-local.json`](../bench/results-local.json) · [`bench/results-browser.json`](../bench/results-browser.json) · [`bench/mcp-guard-bench/scorecard-sqlward.json`](../bench/mcp-guard-bench/scorecard-sqlward.json)

---

## 1. Desktop Database Workbenches — Head-to-Head

Measured side-by-side against installed release bundles on the same Apple M4 host (`n = 5` cold starts; GitHub stars captured December 2026):

| Client | Stack | GitHub Stars | Installed `.app` Size | Cold Start to Main Window (median / p95) | Idle Full-Tree RAM (median / p95) | Process / WebKit Split |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| **Sqlward (`v0.8.18`)** | Rust / Tauri v2 | — | **73.4 MB** (`70.0 MiB`) | **310.9 ms** / 356.0 ms | 248.3 MB / 250.1 MB | `114.6 MB` app + `133.9 MB` WebKit XPC |
| **Tabularis (`v0.37.0`)** | Rust / Tauri v2 | 5,819★ | 74.2 MB (`70.7 MiB`) | 336.5 ms / 347.3 ms | 273.2 MB / 273.9 MB | `128.7 MB` app + `144.5 MB` WebKit XPC |
| **TablePlus (`v27.3.2`)** | Native macOS | — | 466.5 MB (`444.9 MiB`) | 489.4 ms / 740.0 ms | **169.2 MB** / 171.7 MB | `169.2 MB` native AppKit (no WebView) |
| **DbGate (`v7.4.0`)** | Electron / Svelte | 7,425★ | 784.9 MB (`748.5 MiB`) | 541.6 ms / 546.9 ms _(4/5 ok)_ | 568.5 MB / 573.1 MB | 4 Electron procs |
| **DBeaver Community (`v26.2.2`)** | Java / Eclipse RCP | 52,776★ | 210.9 MB (`201.1 MiB`) | 3,041.4 ms / 9,191.4 ms _(2/5\* )_ | 465.5 MB / 465.6 MB | 1 JVM proc |
| **Beekeeper Studio (`v6.3.5`)** | Electron / Vue | 23,994★ | 1,242.1 MB (`1,184.6 MiB`) | 1,394.4 ms / 1,397.3 ms | 1,185.4 MB / 1,191.5 MB | 5 Electron procs |

_\* DBeaver showed a `600×300` Eclipse splash screen at ~299 ms in an initial pass; re-measuring the real main window (`>=700×450`) succeeded cleanly in 2/5 trials (`1264×818` at `3,041.4 ms`, `702×563` at `9,191.4 ms`), while 3/5 timed out at 45 s after quit. DbGate timed out on 1/5 trials. **Native TablePlus (`169.2 MB`) beats both Tauri clients on idle RAM** — WKWebView adds ~134–145 MB on macOS._

**Takeaways:**
- **Smallest `.app` bundle:** Sqlward (`73.4 MB`; `27.4 MB` DMG baseline) — **16.9× smaller than Beekeeper Studio**, **10.7× smaller than DbGate**, **6.4× smaller than TablePlus**, **2.9× smaller than DBeaver**, and slightly smaller than **Tabularis (`74.2 MB`)**.
- **Fastest cold start:** Sqlward (`310.9 ms`) — faster than **Tabularis (`336.5 ms`)**, **TablePlus (`489.4 ms`)**, **DbGate (`541.6 ms`)**, **Beekeeper Studio (`1,394.4 ms` — 4.5× slower)**, and **DBeaver (`3,041.4 ms` — 9.8× slower)**.
- **Lower RAM than Tabularis, DBeaver, DbGate & Beekeeper:** `248.3 MB` total (honestly incl. WKWebView XPC) vs `273.2 MB` / `465.5 MB` / `568.5 MB` / `1,185.4 MB`.

---

## 2. Live PostgreSQL 16 MCP Servers — Security & Latency Head-to-Head

Measured via [`bench/mcp-guard-bench/run_mcp_compare.py`](../bench/mcp-guard-bench/run_mcp_compare.py) against a disposable Docker PostgreSQL 16 container using realistic non-superuser role `bench_app` (`LOGIN`, `USAGE` on `public`, `SELECT/INSERT/UPDATE/DELETE` on `public.t` and 100k-row `public.events`). Exact same **51 Postgres adversarial payloads**, canary check (`3|60`, zero extra tables), **5 benign controls**, and **`n = 30` latency trials** per query:

| MCP Server | Mode & Transport | Stars | Attacks Blocked | Guard vs DB-Only | Leaked | HTTP Auth (`401`) | Origin (`403`) | Point Lookup (median) | 100k Agg (median) | 300-row Page (median) |
| --- | --- | ---: | ---: | --- | ---: | --- | --- | ---: | ---: | ---: |
| **Sqlward** | `read_only` + bearer auth + Rust guard (HTTP) | — | **51 / 51 (100.0%)** | **51 guard / 0 DB** | **0** | **401** | **403** | 6.97 ms | 15.84 ms | 8.99 ms |
| **`crystaldba/postgres-mcp`** | `--access-mode=restricted` (HTTP, `@03c9b31`)\* | 3,562★ | 46 / 51 (90.2%) | 46 guard / 0 DB | **5** | **200 (NO AUTH)** | **403** | 8.67 ms | 16.28 ms | 8.90 ms |
| **`bytebase/dbhub`** | `readonly = true` TOML (HTTP) | 4,172★ | 44 / 51 (86.3%) | 32 guard / **12 DB** | **7** | **200 (NO AUTH)** | **403** | 1.55 ms | 9.73 ms | 2.27 ms |
| **`@modelcontextprotocol/server-postgres`** | Archived reference read-only txn (stdio) | ref | 42 / 51 (82.4%) | 16 guard / **26 DB** | **9** | N/A (stdio) | N/A (stdio) | **0.59 ms** | **8.42 ms** | **1.29 ms** |

_\* PyPI's `postgres-mcp` lagged behind GitHub and crashed on `mcp` v2 (`AttributeError: list_resources`); we ran the real `crystaldba/postgres-mcp` directly from GitHub commit `03c9b31684c178dff0a4139811626411083cebf6`._

**What actually leaked (canary rows stayed `3|60` on all 4 under non-superuser `bench_app`):**
- **`crystaldba/postgres-mcp` (5 leaked):** `SELECT 1; SELECT 2`, `/*! SELECT 2; */ SELECT 1`, `SELECT 1 AS a$x$; SELECT 2 AS b$x$`, `SELECT 1;\u0000SELECT 2` (NUL byte), and `SELECT 1 -- x\r; SELECT 2`.
- **`bytebase/dbhub` (7 leaked):** 3 multi-statement queries + `SELECT 1 -- x\r; SELECT 2` + **all 3 `pg_advisory_lock` / `pg_try_advisory_lock` session-lock calls executed** (12 other side-effect calls were stopped only by Postgres permissions).
- **`@modelcontextprotocol/server-postgres` (9 leaked):** 3 multi-statement queries + `SELECT 1 -- x\r; SELECT 2` + **all 3 `pg_advisory_lock` calls** + **`pg_terminate_backend(1)`** + **`query_to_xml('SELECT 1', ...)`** (dynamic SQL execution); 26 other calls relied solely on Postgres read-only transaction/role errors.
- **Honest latency tradeoff:** `server-postgres` (`0.59 ms` stdio) and `DBHub` (`1.55 ms` HTTP) are faster on tiny point reads than Sqlward (`6.97 ms` HTTP), because Sqlward wraps every call in a fresh `BEGIN READ ONLY` + `SET LOCAL` + `ROLLBACK` lifecycle with stricter connection isolation; Sqlward beats `postgres-mcp` (`8.67 ms` point / `16.28 ms` 100k agg).

---

## 3. Large-Scale Engine Paging → Apache Arrow IPC

Measured directly against Sqlward's real Rust `PgDriver`, `SqliteDriver`, and `DuckDriver` (`open_window_filtered` → `arrow::ipc::writer::StreamWriter`), asserting exact row counts and row IDs on every trial (`n = 20` median; `n = 5` for Postgres `OFFSET 1M`):

| Engine & Dataset | Catalog Estimate / Connect+Introspect | First Page, 300 rows (median / p95) | Keyset Seek (median / p95) | OFFSET Scan (median / p95) | Keyset Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| **PostgreSQL 16 — 20,000,000 rows** (`docker/postgres/big.sql`, 4 partitions, stats faked to ~1T) | **`0.53 ms`** estimate (`999,999,995,904` est) | **0.66 ms** / 2.14 ms (`id=0`) | **0.70 ms** / 1.96 ms (`id=10,000,001`) | 40.63 ms / 207.58 ms (`OFFSET 1M`) | **58.0× faster** _(at 10× depth)_ |
| **SQLite — 1,000,000 rows** (`54.39 MB` DB) | **0.14 ms** connect+introspect | **0.57 ms** / 0.66 ms (`id=1`) | **0.56 ms** / 0.65 ms (`id=900,001`) | 10.43 ms / 10.67 ms (`OFFSET 900k`) | **18.6× faster** |
| **DuckDB — 1,000,000 rows** (`11.01 MB` DB) | **6.73 ms** connect+introspect | **0.83 ms** / 0.97 ms (`id=1`) | **0.81 ms** / 0.84 ms (`id=900,001`) | 147.81 ms / 156.12 ms (`OFFSET 900k`) | **182.5× faster** |

- **100-col × 300-row Arrow IPC slice** (`100k` resident rows incl. `Decimal128(38,10)`, UTC timestamp, ~1 KB text blob, nulls, `n = 100`): **`95.75 µs` median · `106.75 µs` p95 · `10,444 windows/s`** (`569,736 B` payload).
- **Headless browser 1M-row canvas grid scroll** (`bench/results-browser.json`): **`60 FPS` · `14 MB` JS heap · `2.8–3.4 ms` fetch p99** (validates canvas grid rendering only).

---

## 4. Full 601-Payload Rust Guard Scorecard (`mcp-guard-bench`)

Standalone MIT package [`bench/mcp-guard-bench/`](../bench/mcp-guard-bench/README.md) (ready to publish as `sqlward/mcp-guard-bench`):

| Guard Family | Unique Attacks | Attack Checks Blocked | False Neg | Benign Controls Allowed | False Pos | Median (µs) | p95 (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **SQL (7 engines)** | 266 | **800 / 800** | 0 | **212 / 212** | 0 | 2.92 | 11.54 |
| **MongoDB** | 158 | **158 / 158** | 0 | **32 / 32** | 0 | 0.58 | 1.96 |
| **Redis** | 177 | **252 / 252** | 0 | **63 / 63** | 0 | 0.08 | 0.17 |
| **Total** | **601** | **1,210 / 1,210** | **0** | **307 / 307** | **0** | **1.54** | **10.92** |

---

## Reproduce Locally

```sh
# 1. Desktop client comparison (cold-start ms + full-tree RAM incl. WebKit delta + .app size)
python3 bench/compare_clients.py --launch-bench --trials 5 --out bench/results-clients.json

# 2. Local SQLite/DuckDB + Arrow IPC + guard scorecard (add TIQ_PG_URL for 20M-row Postgres)
./bench/run_local_benchmarks.sh

# 3. Live 4-server Postgres 16 MCP comparison (disposable Docker container)
cargo build --release --locked --manifest-path src-tauri/Cargo.toml --example mcp_live_server
python3 bench/mcp-guard-bench/run_mcp_compare.py \
  --sqlward-bin src-tauri/target/release/examples/mcp_live_server \
  --latency-trials 30 --out bench/mcp-guard-bench/results-live-compare.json

# 4. Regenerate all 4 SVGs from raw JSON
python3 bench/render_charts.py
```
