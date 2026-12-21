# Sqlward Benchmarks

_Status: **Phase 4 Local & Adversarial Harness Complete — Real Numbers Measured on Apple M4** (`commit 72ffd8c`)._

Sqlward refuses to publish fake or cherry-picked speed charts. Every number published in this file and in `README.md` comes from a reproducible script in [`bench/`](../bench/), with raw JSON output committed alongside the charts. Metrics for clients not installed on this host (or needing a live 20M-row Postgres Docker instance) are explicitly left unpopulated until measured on the same machine.

![Sqlward Local Benchmarks & macOS App Footprint](brand/bench-performance.svg)

![Sqlward MCP Firewall Adversarial Guard Scorecard](brand/bench-mcp-guard.svg)

---

## Host & Methodology Disclosure

- **Hardware**: Apple M4 · 16 GB RAM · macOS 27.2.1 (`aarch64`)
- **Commit**: `72ffd8c` (Rust `--release` profile: `opt-level = 3`, `codegen-units = 1`, `lto = "thin"`)
- **Trials**: `n = 20` per DB operation (`n = 100` for wide Arrow IPC slice); median and p95 reported
- **Raw outputs**: [`bench/results-local.json`](../bench/results-local.json) · [`bench/results-clients.json`](../bench/results-clients.json) · [`bench/results-browser.json`](../bench/results-browser.json) · [`bench/mcp-guard-bench/scorecard-sqlward.json`](../bench/mcp-guard-bench/scorecard-sqlward.json)

---

## 1. Local 1M-Row Driver & Apache Arrow IPC Measurements

Measured directly against Sqlward's real Rust `SqliteDriver` and `DuckDriver` (`open_window_filtered` → `arrow::ipc::writer::StreamWriter`), asserting `batch.num_rows() == 300`, row-1 first id `"1"`, and deep-page first id `"900001"` on every trial.

| Benchmark | Rows / Shape | Connect + Introspect (median / p95) | First Page, 300 rows (median / p95) | Keyset Seek @ 900k (median / p95) | OFFSET Scan @ 900k (median / p95) | Keyset Speedup | Process RSS |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **SQLite (`SqliteDriver`)** | 1,000,000 rows (`54.39 MB` DB) | **0.13 ms** / 0.19 ms | **0.56 ms** / 0.63 ms | **0.54 ms** / 0.64 ms | 10.38 ms / 10.53 ms | **19.2× faster** | 20.8 MB |
| **DuckDB (`DuckDriver`)** | 1,000,000 rows (`11.01 MB` DB) | **6.71 ms** / 7.16 ms | **0.82 ms** / 0.99 ms | **0.80 ms** / 0.84 ms | 148.73 ms / 151.14 ms | **185.9× faster** | 413.6 MB\* |

\* In-process DuckDB buffer pool inside the same benchmark process after seeding and querying 1M rows.

### Wide Viewport Serialization & Canvas Scroll

| Metric | Value | Source |
| --- | --- | --- |
| **100-col × 300-row Arrow IPC slice** (`100k` resident rows incl. `Decimal128(38,10)`, UTC timestamp, ~1 KB text blob, nulls) | **78.04 µs median · 101.00 µs p95 · 12,814 windows/s** (`569,736 B` payload) | `bench/results-local.json` (`n = 100`) |
| **Headless Browser Canvas Grid Scroll** (1M synth rows, validates canvas rendering & bounded heap only — **not** a native DB comparison) | **60 FPS · 14 MB JS heap · 2.8–3.4 ms fetch p99** | `bench/results-browser.json` |
| **Apple Silicon DMG Download Size** | **26.1 MiB (27.4 MB)** | `preview-v0.8.17` release asset (`TableIQ_0.8.17_aarch64.dmg`) |

---

## 2. macOS Client Footprint & Comparative Matrix

Installed `.app` bundle sizes measured with `du -sk` on `/Applications` via `bench/compare_clients.py --footprint-only`:

| Benchmark | Sqlward | TablePlus | DBeaver Community | Beekeeper Studio | Tabularis |
| --- | --- | --- | --- | --- | --- |
| **Installed `.app` Size (MB)** | **73.4 MB** (`TableIQ.app v0.8.17`\* · 70.0 MiB) | 466.5 MB (`v27.3.2` · 444.9 MiB) | 210.8 MB (`v26.2.2` · 201.1 MiB) | _Not installed on test host_ | _Not installed on test host_ |
| **Installer Size (MB)** | _27.4 MB DMG (`v0.8.17` baseline)_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| **Cold Start to Usable UI (ms)** | _Run `--launch-bench`_ | _Run `--launch-bench`_ | _Run `--launch-bench`_ | _Not installed_ | _Not installed_ |
| **Idle Memory, Full Process Tree (MB)** | _Run `--launch-bench`_ | _Run `--launch-bench`_ | _Run `--launch-bench`_ | _Not installed_ | _Not installed_ |
| **Open 20M-Row Postgres Table (`big.sql`)** | _Set `TIQ_PG_URL`_ | _TBD_ | _TBD_ | _Not installed_ | _Not installed_ |

\* Installed bundle on this host is the pre-rename `TableIQ.app v0.8.17` preview (same Rust/Tauri v2 codebase). Compared on-disk, it is **2.9× smaller than DBeaver Community** and **6.4× smaller than TablePlus**.

---

## 3. Companion Security Benchmark: `mcp-guard-bench`

All **601 unique SQL, MongoDB, and Redis adversarial payloads** (plus **4 HTTP transport checks** in `http_transport.json`) are extracted into [`bench/mcp-guard-bench/`](../bench/mcp-guard-bench/README.md) with objective effect oracles, ready to publish as **`sqlward/mcp-guard-bench`**.

| Guard Family | Unique Attacks | Attack Checks Blocked | False Neg | Benign Controls Allowed | False Pos | Median (µs) | p95 (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **SQL (7 engines)** | 266 | **800 / 800** | 0 | **212 / 212** | 0 | 2.92 | 11.54 |
| **MongoDB** | 158 | **158 / 158** | 0 | **32 / 32** | 0 | 0.58 | 1.96 |
| **Redis** | 177 | **252 / 252** | 0 | **63 / 63** | 0 | 0.08 | 0.17 |
| **Total** | **601** | **1,210 / 1,210** | **0** | **307 / 307** | **0** | **1.54** | **10.92** |

_Rust guard latency measures in-process syntax/structure checks only and excludes database round-trip time._

---

## Reproduce Locally

```sh
# 1. Verify payload parity, run mcp-guard-bench, run 1M-row SQLite/DuckDB + 100-col Arrow IPC,
#    measure /Applications footprints, and regenerate SVG charts:
./bench/run_local_benchmarks.sh

# 2. Optional: include 20M-row PostgreSQL fixture (docker/postgres/big.sql):
TIQ_PG_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres \
  cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example sqlward_bench -- --trials 20

# 3. Optional: launch installed GUI apps and sample cold-start + full process-tree RSS:
python3 bench/compare_clients.py --launch-bench --trials 3

# 4. Run mcp-guard-bench against any Streamable HTTP DB MCP server (disposable DB only):
python3 bench/mcp-guard-bench/run_mcp_http.py \
  --url http://127.0.0.1:7431/mcp --token "$MCP_TOKEN" \
  --server-name target-mcp --engine postgres --out /tmp/scorecard-target.json
```

Neutral results only: if another client beats Sqlward on any metric during comparative Wave 2 runs, we publish that result honestly and file an engineering issue to beat it.
