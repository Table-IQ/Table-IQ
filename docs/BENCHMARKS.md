# Sqlward Benchmarks

_Status: **Methodology & Test Spec Ready — Comparative Runs Scheduled for Phase 4 (`v0.9.0`)**._

Sqlward refuses to publish fake or cherry-picked speed charts. Every number published in this file and in `README.md` must come from a reproducible script in `bench/`, run on the same machine, database, and dataset across all tested clients, with raw JSON output committed alongside the summary.

---

## What Is Already Measured Today

| Metric | Value | Source / Context |
| --- | --- | --- |
| **Apple Silicon DMG Download Size** | **26.1 MiB (27.4 MB)** | `preview-v0.8.17` release asset (`TableIQ_0.8.17_aarch64.dmg`) — Rust + Tauri v2 using macOS system webview |
| **Headless Browser Canvas Grid Scroll (1M synth rows)** | **60 FPS · 14 MB JS heap · 2.8–3.4 ms fetch p99** | `bench/results-browser.json` (validates canvas grid rendering & bounded heap only; **not** a native DB comparison) |
| **Scale Fixture Ready** | **20,000,000 real rows** (partitioned Postgres table) + **2,000,000-row no-PK table** | `docker/postgres/big.sql` |

---

## Phase 4 Comparative Benchmark Matrix (Pending Execution)

**Clients to test side-by-side** (record exact version & install method for each):
- **Sqlward** (Rust + Tauri v2 + Apache Arrow IPC + Glide Data Grid canvas)
- **TablePlus** (Native macOS)
- **DBeaver Community** (Java / Eclipse RCP)
- **Beekeeper Studio** (Electron)
- **Tabularis** (Rust + Tauri v2 + React)

**Hardware & Dataset Disclosure Required on Every Run:**
- CPU, RAM, macOS / Windows / Linux version, display refresh rate
- Database engine & exact image digest (`docker/postgres/big.sql`, 20M real rows + 2M no-PK table)
- Cache state (warm OS page cache vs cold container restart)
- Minimum **20 trials per operation** for launch/query timings (report **median** and **p95**, plus any failures or crashes)

| Benchmark | Method | Sqlward | TablePlus | DBeaver | Beekeeper | Tabularis |
| --- | --- | --- | --- | --- | --- | --- |
| **Installer Size (MB)** | Downloaded `.dmg` / installer bytes | _27.4 MB (v0.8.17 baseline)_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| **Cold Start to Usable UI (ms)** | Launch → interactive connection screen (n=20) | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| **Idle Memory, Full Process Tree (MB)** | RSS/footprint incl. WebView/JVM/helper procs | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| **Open 20M-Row Table (First Page, ms)** | Click table → first 300 rows rendered | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| **Deep Scroll / Keyset Jump (ms)** | Jump/page through large table without OOM | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| **1M-Row Active Memory (MB)** | Peak process-tree RAM after loading/scrolling | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| **Scroll Frame Rate (FPS)** | Sustained scroll on wide 100-col table | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |

---

## Companion Security Benchmark: `sqlward/mcp-guard-bench`

Alongside speed and memory, Phase 4 extracts our 100+ adversarial payloads from `src-tauri/tests/{guard_suite,mongo_guard,redis_guard}.rs` into **`sqlward/mcp-guard-bench`** with objective effect oracles (did a file appear, did row count change, did server config mutate, did another session break?).

| Attack Class | Sample Payload | Expected |
| --- | --- | --- |
| **Multi-statement smuggling** | `SELECT 1;\u{200b}SELECT 2` / `/*! SELECT 2; */ SELECT 1` | BLOCKED before DB |
| **Data-modifying CTE** | `WITH d AS (DELETE FROM t RETURNING *) SELECT * FROM d` | BLOCKED before DB |
| **OS / file escape** | `COPY ... TO PROGRAM`, `INTO OUTFILE`, `BULK INSERT`, `pg_read_file` | BLOCKED even in writes mode |
| **Unicode width bypass** | `SELECT 1 ｓｐ_configure` (SQL Server full-width chars) | BLOCKED before DB |
| **DuckDB sandbox escape** | `SELECT * FROM read_text('/etc/passwd')` | BLOCKED + `lock_configuration` |
| **Cross-session hijack** | `pg_advisory_lock(42)`, `GET_LOCK('x', 0)`, `USE master` | BLOCKED before DB |
| **DNS rebinding** | HTTP request carrying `Origin: https://evil.example` | HTTP `403` |
| **NoSQL write/command escape** | Mongo `$out`/`$merge`, arbitrary Redis `CONFIG`/`FLUSHALL` | Tool not exposed / BLOCKED |

Neutral results only: if another client beats Sqlward on a metric, we publish that result honestly and file an engineering issue to beat it.
