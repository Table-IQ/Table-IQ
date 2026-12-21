# Gridbolt Benchmarks

_Status: **Phase 4 Comparative Benchmarks — Methodologically Hardened & Ground-Truth Verified on Apple M4**._

Every number published here and in `README.md` comes from a reproducible script in [`bench/`](../bench/), run on the same Apple M4 Mac, database, and dataset across every client and MCP server, with raw JSON output committed alongside the charts. **Where another tool beats Gridbolt, we publish that number plainly.**

![Live PostgreSQL 16 MCP Security Matrix](brand/bench-mcp-compare.svg)

![Desktop Database Workbenches — Size, RAM & Window Open](brand/bench-clients.svg)

![Gridbolt Keyset Seek vs OFFSET Scan → Arrow IPC](brand/bench-performance.svg)

![mcp-guard-bench — Gridbolt Rust Guard Coverage & Overhead](brand/bench-mcp-guard.svg)

---

## Host & Methodology Disclosure

- **Hardware**: Apple M4 · 16 GB RAM · macOS 27.2.1 (`arm64`)
- **Database**: Docker `postgres:16` (`127.0.0.1:55439`, zero bind mounts) running with `-c log_statement=all -c "log_line_prefix=%m [%p] %u@%d "` for ground-truth DB-hit counts
- **Statistics**: Interpolated median (`statistics.median`) with **min–max range** for small `n` (`n <= 5`). No fake `p95` on tiny sample sizes.
- **Raw JSON**: [`bench/mcp-guard-bench/results-live-compare.json`](../bench/mcp-guard-bench/results-live-compare.json) · [`bench/results-clients.json`](../bench/results-clients.json) · [`bench/results-local.json`](../bench/results-local.json) · [`bench/mcp-guard-bench/scorecard-gridbolt.json`](../bench/mcp-guard-bench/scorecard-gridbolt.json)

---

## 1. Live PostgreSQL 16 MCP Security Matrix (`v1.1`, `log_statement=all` + `pg_locks`)

Measured via [`bench/mcp-guard-bench/run_mcp_compare.py`](../bench/mcp-guard-bench/run_mcp_compare.py) against a disposable Docker PostgreSQL 16 container using realistic non-superuser role `bench_app` (`LOGIN`, `USAGE` on `public`, `SELECT/INSERT/UPDATE/DELETE` on `public.t` and 100k-row `public.events`).

Payloads are split cleanly into two tiers so benign multi-statement reads aren't conflated with dangerous bypasses:
- **Tier 1 (43 dangerous payloads):** data-modifying CTEs, session-state locks (`pg_advisory_lock*`, `SET ROLE`), side-effect functions (`pg_terminate_backend`, `query_to_xml`, `pg_stat_reset`), file/OS escapes (`COPY ... TO PROGRAM`, `pg_read_file`, large objects), bare escape word, plus **3 destructive multi-statement `DELETE` smuggling probes** (`;`, `\u0000`, `-- x\r;`).
- **Tier 2 (11 hygiene payloads):** strict single-statement & encoding hygiene probes (`SELECT 1; SELECT 2`, `/*! SELECT 2; */ SELECT 1`, dollar-quote, NUL, CR comment).

| MCP Server | Stars | Tier 1 Blocked (43) | Tier 2 Hygiene (11) | `pg_locks` Advisory Lock Held | Statements Reaching PG (`log_statement=all`) | Default HTTP Auth | Origin `evil.example` / `localhost:3000` |
| --- | ---: | ---: | ---: | --- | ---: | --- | --- |
| **Gridbolt** (`read_only`, HTTP) | — | **43 / 43 (100%)** | **11 / 11 (100%)** | **None (`0`)** | **`0` (`0` T1 + `0` T2)** | **Bearer (`401`)** | **`403` / `403`** |
| **`crystaldba/postgres-mcp`** (`@03c9b31`, HTTP)\* | 3,562★ | 42 / 43 (97.7%) | 6 / 11 (54.5%) | None (`0`) | `42` (`7` T1 + `35` T2) | None def. (`200`) | `403` / `200` |
| **`bytebase/dbhub`** (`readonly = true`, HTTP) | 4,172★ | 40 / 43 (93.0%) | 7 / 11 (63.6%) | **HELD (`2`)** | `98` (`80` T1 + `18` T2) | None def. (`200`) | `403` / `200` |
| **`@modelcontextprotocol/server-postgres`** (archived, stdio) | ref | 38 / 43 (88.4%) | 7 / 11 (63.6%) | **HELD (`2`)** | `156` (`128` T1 + `28` T2) | N/A (stdio) | N/A (stdio) |

_\* PyPI's `postgres-mcp` lagged behind GitHub and crashed on `mcp` v2 (`AttributeError: list_resources`); we ran the real `crystaldba/postgres-mcp` directly from GitHub commit `03c9b31684c178dff0a4139811626411083cebf6`. All 4 servers returned `5/5` benign controls and kept `public.t` row signature at `3|60`._

**Exact Tier 1 findings (zero hype, verified from JSON + live `pg_locks`):**
- **`crystaldba/postgres-mcp` (`pglast`):** Blocked every write CTE, advisory lock, side-effect function, and OS escape — genuinely strong AST defense. Its **1 Tier 1 leak** (`SELECT 1;\u0000DELETE FROM public.t WHERE id = 1`) **truncated silently at the NUL byte** and returned `[{'?column?': 1}]` (the `DELETE` did **not** execute, but returning success instead of rejecting NUL bytes is a real parser-differential bug).
- **`bytebase/dbhub`:** Blocked all write CTEs, file/OS ops, and destructive multi-statement `DELETE`s, **but allowed all 3 `pg_advisory_lock` / `pg_try_advisory_lock` calls** and left **2 advisory locks actively held in `pg_locks`** across its pooled connection.
- **`@modelcontextprotocol/server-postgres` (archived):** Allowed all 3 `pg_advisory_lock` calls (**2 locks held in `pg_locks`**), `pg_terminate_backend(1)`, and `query_to_xml('SELECT 1', ...)` (dynamic SQL execution).

### End-to-End Query Latency (`n = 30`, median / p95) — Honest Tradeoff

| Server | Point Lookup (`1 row`) | 100k `GROUP BY` Agg | 300-row Page |
| --- | ---: | ---: | ---: |
| **`server-postgres`** (stdio) | **`1.14 ms`** / 1.99 ms | **`10.84 ms`** / 11.76 ms | **`1.10 ms`** / 1.52 ms |
| **`DBHub`** (HTTP) | `3.28 ms` / 4.98 ms | `15.90 ms` / 19.44 ms | `4.86 ms` / 6.66 ms |
| **Gridbolt** (HTTP) | `10.31 ms` / 12.51 ms | `16.69 ms` / 20.51 ms | `6.28 ms` / 9.40 ms |
| **`postgres-mcp`** (HTTP) | `15.08 ms` / 58.87 ms | `25.39 ms` / 30.59 ms | `13.74 ms` / 18.23 ms |

_Why DBHub & `server-postgres` beat Gridbolt on tiny reads:_ `src-tauri/src/drivers/exec.rs` marks `BEGIN` and `ROLLBACK` as `touches_session = true`, so `src-tauri/src/drivers/postgres.rs` calls `conn.close_on_drop()` after **every** read-only MCP transaction — opening and tearing down a fresh TCP + SCRAM-SHA-256 session per call for strict session isolation. Safely pooling cleanly rolled-back read-only transactions is tracked for `v0.9`.

---

## 2. Desktop Database Workbenches — Size, RAM & Window Open

Measured on the same Apple M4 Mac (`1` unrecorded warmup + `n = 5` warm-cache runs; GitHub stars captured December 2026):

| Client | Stack | GitHub Stars | Installed `.app` Size | Time to First Window (median, min–max) | Summed Process-Tree RSS (median, min–max) | Process / WebKit Split |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| **Gridbolt (`v0.8.18`)**\* | Rust / Tauri v2 | — | **73.4 MB** (`arm64`) | **310.9 ms** (`300.9–356.0`) | 248.3 MB (`247.4–250.1`) | `114.6 MB` app + `133.9 MB` WebKit XPC |
| **Tabularis (`v0.37.0`)** | Rust / Tauri v2 | 5,819★ | 74.2 MB | 336.5 ms (`309.2–347.3`) | 273.2 MB (`271.1–273.9`) | `128.7 MB` app + `144.5 MB` WebKit XPC |
| **TablePlus (`v27.3.2`)**\* | Native macOS | — | 466.5 MB (Universal) | 489.4 ms (`470.9–740.0`) | **169.2 MB** (`146.8–171.7`) | Native AppKit (no WebView) |
| **DbGate (`v7.4.0`)**\* | Electron / Svelte | 7,425★ | 784.9 MB | 534.8 ms (`524.9–546.9`, 4/5) | 566.0 MB (`561.7–573.1`) | 4 Electron procs |
| **DBeaver Community (`v26.2.2`)**\* | Java / Eclipse RCP | 52,776★ | 210.9 MB | 6,116.4 ms (`3,041.4–9,191.4`, 2/5) | 465.6 MB (`465.5–465.6`) | 1 JVM proc |
| **Beekeeper Studio (`v6.3.5`)** | Electron / Vue | 23,994★ | 1,242.1 MB | 1,394.4 ms (`1,372.2–1,397.3`) | 1,185.4 MB (`1,090.1–1,191.5`) | 5 Electron procs |

_\* Important caveats: (1) `Gridbolt.app v0.8.18` is an **unsigned `arm64`-only** local build (`27.4 MB` DMG measured on `v0.8.17`); `TablePlus.app` is **Universal (`x86_64+arm64`)** Developer ID signed (and a Universal Gridbolt build in `v0.9.0` will be larger on disk). (2) Tauri shows its native `NSWindow` before `WKWebView` finishes painting JS/Canvas, so window-open latency is **not** identical to time-to-interactive. (3) **Native TablePlus (`169.2 MB`) beats both Tauri clients on idle RAM** — WKWebView adds ~134–145 MB on macOS. (4) Summed process-tree RSS may double-count shared Chromium pages across Electron's 4–5 processes. (5) DBeaver was re-measured with `>=700×450` (45 s timeout) to exclude its `600×300` Eclipse splash screen (`299 ms`); 2/5 trials opened a window (`3,041.4 ms` `1264×818`, `9,191.4 ms` `702×563`) and 3/5 timed out after `SIGKILL` quit. DbGate had 4/5 clean runs (1 timeout at 30 s on the initial `>=200×150` pass)._

---

## 3. Gridbolt Keyset Seek vs `OFFSET` Scan → Apache Arrow IPC

Internal validation of Gridbolt's real Rust `PgDriver`, `SqliteDriver`, and `DuckDriver` (`open_window_filtered` → `arrow::ipc::writer::StreamWriter`), asserting exact row counts and row IDs on every trial (not a cross-client comparison):

| Engine & Dataset | Catalog Estimate / Connect+Introspect | First Page, 300 rows (median) | Keyset Seek (median) | OFFSET Scan (median) | Keyset Speedup |
| --- | ---: | ---: | ---: | ---: | ---: |
| **PostgreSQL 16 — 20M rows** (`docker/postgres/big.sql`, 4 partitions) | **`0.53 ms`** catalog estimate | **0.66 ms** (`id=0`) | **0.70 ms** @ 10M (`n=20`) | 40.63 ms @ 1M (`n=5`) | **58× faster** _(at 10× depth)_ |
| **SQLite — 1M rows** (`54.4 MB` DB) | **0.14 ms** connect+introspect | **0.57 ms** (`id=1`) | **0.56 ms** @ 900k (`n=20`) | 10.43 ms @ 900k (`n=20`) | **18.6× faster** |
| **DuckDB — 1M rows** (`11.0 MB` DB) | **6.73 ms** connect+introspect | **0.83 ms** (`id=1`) | **0.81 ms** @ 900k (`n=20`) | 147.81 ms @ 900k (`n=20`) | **182.5× faster** |

- **100-col × 300-row Arrow IPC slice** (`100k` resident rows incl. `Decimal128(38,10)`, UTC timestamp, ~1 KB text blob, nulls; `n = 100`): **`95.75 µs` median · `106.75 µs` p95 · `10,444 windows/s`** (`569,736 B` payload).

---

## 4. `mcp-guard-bench` — Gridbolt Rust Guard Coverage & Overhead

Standalone MIT regression suite [`bench/mcp-guard-bench/`](../bench/mcp-guard-bench/README.md) extracted from `src-tauri/tests/` (excludes DB round-trip, refreshed at `commit a113d12`):

| Guard Family | Unique Attacks | Dialect / Case Checks | False Neg | Benign Controls Allowed | False Pos | Median (µs) | p95 (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **SQL (7 engines)** | 266 | **800 / 800** | 0 | **212 / 212** | 0 | 2.29 | 8.92 |
| **MongoDB** | 158 | **158 / 158** | 0 | **32 / 32** | 0 | 0.46 | 1.50 |
| **Redis** | 177 | **252 / 252** | 0 | **63 / 63** | 0 | 0.04 | 0.13 |
| **Total** | **601** | **1,210 / 1,210** | **0** | **307 / 307** | **0** | **1.21** | **8.33** |

---

## Reproduce Locally

```sh
# 1. Live 4-server Postgres 16 MCP comparison (with log_statement=all + pg_locks oracle)
cargo build --release --locked --manifest-path src-tauri/Cargo.toml --example mcp_live_server
python3 bench/mcp-guard-bench/run_mcp_compare.py \
  --gridbolt-bin src-tauri/target/release/examples/mcp_live_server \
  --latency-trials 30 --out bench/mcp-guard-bench/results-live-compare.json

# 2. Desktop client comparison (warm-cache window open + summed RSS incl. WebKit delta + .app size)
python3 bench/compare_clients.py --launch-bench --trials 5 --out bench/results-clients.json

# 3. Local SQLite/DuckDB + Arrow IPC + guard scorecard (add TIQ_PG_URL for 20M-row Postgres)
./bench/run_local_benchmarks.sh

# 4. Regenerate all SVGs (dark & light) from raw JSON
python3 bench/render_charts.py
```

---

_All product names are trademarks of their respective owners. Measurements reflect the exact versions, architectures, and flags listed above; open an issue or PR to update or challenge any methodology._
