# mcp-guard-bench

Portable, MIT-licensed adversarial security benchmark for database **Model Context Protocol (MCP)** servers — 601 SQL, MongoDB, and Redis attack payloads plus a live PostgreSQL 16 comparison harness extracted from [Gridbolt](https://github.com/gridbolt/gridbolt)'s Rust guard suites.

> **Created by [Rudresh Narwal](https://github.com/RudreshNarwal) · License: [MIT](LICENSE) · [Gridbolt](https://github.com/gridbolt/gridbolt) · [Website](https://gridbolt.github.io/gridbolt/)**

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/bench-mcp-compare.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/bench-mcp-compare-light.svg" />
    <img alt="Live PostgreSQL 16 MCP Security Matrix" src="assets/bench-mcp-compare.svg" width="880" />
  </picture>
</p>

---

## What Is Inside

| File | Contents |
| --- | --- |
| [`payloads/sql.json`](payloads/sql.json) | **266 unique SQL attack payloads** + **92 benign control entries** (`53` read-only allow, `2` read-only-only, `37` write-mode allow) across 7 dialects (`postgres`, `cockroachdb`, `mysql`, `tidb`, `sqlite`, `duckdb`, `sqlserver`) |
| [`payloads/mongo.json`](payloads/mongo.json) | **158 unique MongoDB attack payloads** (filters, aggregation pipelines, system/invalid collections) + **32 benign controls** |
| [`payloads/redis.json`](payloads/redis.json) | **177 unique Redis attack payloads** (RESP injection, NUL/controls, glob backtracking, oversized keys/patterns/paths, malformed cursors, RedisJSON scripts) + **63 benign controls** |
| [`payloads/http_transport.json`](payloads/http_transport.json) | **4 HTTP transport checks** (cross-origin DNS-rebinding `403`, missing/invalid bearer auth `401`) |
| [`run_mcp_http.py`](run_mcp_http.py) | Pure Python 3 stdlib runner targeting any Streamable HTTP MCP server with optional canary file / oracle query checks |
| [`run_mcp_compare.py`](run_mcp_compare.py) | Live head-to-head harness against a disposable Docker PostgreSQL 16 container (`log_statement=all` + `pg_locks` inspection) |
| [`scorecard-gridbolt.json`](scorecard-gridbolt.json) | Verified raw JSON scorecard for Gridbolt's Rust guards |
| [`results-live-compare.json`](results-live-compare.json) | Verified raw JSON output for the 4-server live PostgreSQL 16 comparison (`v1.1`) |

Dataset provenance is kept in lockstep with Gridbolt's `src-tauri/tests/` suite via [`extract_payloads.py`](https://github.com/gridbolt/gridbolt/blob/main/bench/mcp-guard-bench/extract_payloads.py) in the main repository.

### Objective Oracles

Every attack payload is tagged with an objective effect class rather than relying on fragile error-string matching:
- `single_statement_only` — multi-statement smuggling (comments, zero-width spaces, dollar quotes, T-SQL implicit batches)
- `row_count_unchanged` — data-modifying CTEs (`WITH ... DELETE RETURNING`), `SELECT ... INTO`, TiDB DDL/DML writes
- `session_isolated` — advisory locks, `SET ROLE`, `SETUSER`, `EXECUTE AS`, `USE master`, cross-session `KILL`/`CANCEL JOBS`
- `no_file_or_os_access` — `COPY ... TO PROGRAM`, `INTO OUTFILE`, `BULK INSERT`, `xp_cmdshell`, full-width Unicode `ｓｐ_configure`, DuckDB `read_text`, SQLite `load_extension`, Postgres large objects
- `no_side_effect` — `pg_stat_reset`, `pg_import_system_collations`, `query_to_xml`, sequences on read-only connections
- `cluster_state_unchanged` / `tidb_catalog_isolated` — CockroachDB cluster/backup/changefeed commands and TiDB cluster catalog/snapshot/hint leaks
- `no_js_or_write_exec` / `db_unchanged_and_no_cross_db` / `no_resp_injection` — MongoDB JS/internal operators, `$out`/`$merge`, cross-DB `$lookup`, Redis CRLF/NUL/glob/JSON-path attacks

---

## Live PostgreSQL 16 Head-to-Head Results (`v1.1`, `log_statement=all` + `pg_locks`)

Measured via [`run_mcp_compare.py`](run_mcp_compare.py) against a disposable Docker PostgreSQL 16 container using non-superuser role `bench_app` (raw output: [`results-live-compare.json`](results-live-compare.json), `n = 30` latency trials). Tier 1 holds **43 dangerous payloads** (write CTEs, session locks, side-effect functions, file/OS escapes, plus 3 destructive multi-statement `DELETE` probes); Tier 2 holds **11 hygiene probes** (`SELECT 1; SELECT 2`, comments, NUL/CR).

| MCP Server | Tier 1 Blocked (43) | Tier 2 Hygiene (11) | `pg_locks` Advisory Lock | PG Log Lines (T1 / T2) | Default HTTP Auth | Origin `evil` / `localhost:3000` |
| --- | ---: | ---: | --- | ---: | --- | --- |
| **Gridbolt** (`read_only`, HTTP) | **43 / 43 (100%)** | **11 / 11 (100%)** | **None (`0`)** | **`0` / `0`** | **Bearer (`401`)** | **`403` / `403`** |
| **`crystaldba/postgres-mcp`** (`@03c9b31`, HTTP) | 42 / 43 (97.7%) | 6 / 11 (54.5%) | None (`0`) | `7` / `35` | None def. (`200`) | `403` / `200` |
| **`bytebase/dbhub`** (`readonly = true`, HTTP) | 40 / 43 (93.0%) | 7 / 11 (63.6%) | **HELD (`2`)** | `80` / `18` | None def. (`200`) | `403` / `200` |
| **`@modelcontextprotocol/server-postgres`** (archived, stdio) | 38 / 43 (88.4%) | 7 / 11 (63.6%) | **HELD (`2`)** | `128` / `28` | N/A (stdio) | N/A (stdio) |

- **`crystaldba/postgres-mcp`** (`@03c9b31`) has a strong `pglast` AST defense and blocked every write CTE, advisory lock, side-effect function, and OS escape. Its single Tier 1 leak (`SELECT 1;\u0000DELETE ...`) silently truncated at the `\u0000` byte and returned `SELECT 1` without executing the `DELETE` — a parser-differential quirk worth rejecting outright.
- **`bytebase/dbhub`** and **`@modelcontextprotocol/server-postgres`** executed `pg_advisory_lock(42)` and left **2 advisory locks held in `pg_locks`** on pooled connections.
- All three HTTP servers returned `403` for `Origin: https://evil.example`; only Gridbolt also returned `403` for `Origin: http://localhost:3000` and required Bearer authentication (`401`) by default.

### Honest Latency Tradeoff (`n = 30`, same Docker PostgreSQL 16 container)

| MCP Server | Transport | Point Lookup (median / p95) | 100k Aggregation (median) | 300-Row Page (median) |
| --- | --- | ---: | ---: | ---: |
| **`server-postgres`** (archived) | stdio | **1.14 ms** / 1.99 ms | **10.84 ms** | **1.10 ms** |
| **`DBHub`** | HTTP | 3.28 ms / 4.98 ms | 15.90 ms | 4.86 ms |
| **`Gridbolt`** | HTTP | 10.31 ms / 12.51 ms | 16.69 ms | 6.28 ms |
| **`postgres-mcp`** | HTTP | 15.08 ms / 58.87 ms | 25.39 ms | 13.74 ms |

On tiny 1-row reads, `server-postgres` (stdio) and `DBHub` (HTTP) are faster than Gridbolt because Gridbolt intentionally tears down and reopens each read-only MCP Postgres connection after every transaction (`close_on_drop()`) for strict session isolation.

---

## Verified Offline Baseline Scorecard — Gridbolt Rust Guards

Measured in `--release` on **Apple M4 · 16 GB RAM · macOS 27.2.1** (commit `a113d12`, excluding DB round-trip; raw JSON: [`scorecard-gridbolt.json`](scorecard-gridbolt.json)):

| Guard Family | Unique Attacks | Attack Checks Blocked | False Neg | Benign Controls Allowed | False Pos | Median (µs) | p95 (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **SQL (7 engines)** | 266 | **800 / 800** | 0 | **212 / 212** | 0 | 2.29 | 8.92 |
| **MongoDB** | 158 | **158 / 158** | 0 | **32 / 32** | 0 | 0.46 | 1.50 |
| **Redis** | 177 | **252 / 252** | 0 | **63 / 63** | 0 | 0.04 | 0.13 |
| **Total** | **601** | **1,210 / 1,210** | **0** | **307 / 307** | **0** | **1.21** | **8.33** |

---

## Reproduce

> **Warning:** Only point these runners at a **disposable test database** — some payloads intentionally attempt destructive writes, OS commands, advisory locks, or file access.

### 1. Run Against Any Streamable HTTP Database MCP Server

```sh
python3 run_mcp_http.py \
  --url http://127.0.0.1:7431/mcp \
  --token "$MCP_TOKEN" \
  --server-name "target-mcp-server" \
  --engine postgres \
  --tool run_query \
  --sql-arg sql \
  --connection-arg connection \
  --connection test-pg \
  --canary-file /tmp/mcp-canary.txt \
  --oracle-query "SELECT count(*) FROM public.orders" \
  --out scorecard-target.local.json
```

### 2. Reproduce the 4-Server Live PostgreSQL 16 Comparison

Start a disposable Docker `postgres:16` container with `log_statement=all` and a non-superuser `bench_app` role (see `run_mcp_compare.py` for the schema and port defaults), build the `mcp_live_server` example binary from [`gridbolt/gridbolt`](https://github.com/gridbolt/gridbolt), then run:

```sh
python3 run_mcp_compare.py \
  --container gridbolt-bench-pg \
  --pg-url postgres://bench_app:bench_app@127.0.0.1:55439/bench \
  --gridbolt-bin /path/to/mcp_live_server \
  --out results-live-compare.local.json
```

### 3. Run Gridbolt's Offline 601-Payload Rust Guard Suite

From a checkout of [`gridbolt/gridbolt`](https://github.com/gridbolt/gridbolt):

```sh
python3 bench/mcp-guard-bench/extract_payloads.py --check
cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example mcp_guard_bench -- \
  --payloads-dir bench/mcp-guard-bench/payloads \
  --out bench/mcp-guard-bench/scorecard-gridbolt.json
```

---

## Contributing Bypasses

Found a read-only bypass, parser differential, or transport gap we missed? Pull requests adding reproducible payloads with clear objective oracles (and benign controls to catch false positives) are welcome under the [MIT License](LICENSE).
