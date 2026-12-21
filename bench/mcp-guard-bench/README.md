# mcp-guard-bench

Portable, MIT-licensed adversarial security benchmark for database **Model Context Protocol (MCP)** servers — extracted from [Sqlward](https://github.com/sqlward/sqlward)'s Rust guard suites and ready to run standalone against any Streamable HTTP database MCP server.

> **Created by [Rudresh Narwal](https://github.com/RudreshNarwal) · License: [MIT](LICENSE)**

---

## What Is Inside

| File | Contents |
| --- | --- |
| [`payloads/sql.json`](payloads/sql.json) | **266 unique SQL attack payloads** + **92 benign controls** across 7 dialects (`postgres`, `cockroachdb`, `mysql`, `tidb`, `sqlite`, `duckdb`, `sqlserver`), plus read-only/writes-allowed parity cases |
| [`payloads/mongo.json`](payloads/mongo.json) | **158 unique MongoDB attack payloads** (filters, aggregation pipelines, system/invalid collections) + **32 benign controls** |
| [`payloads/redis.json`](payloads/redis.json) | **177 unique Redis attack payloads** (RESP injection, NUL/controls, glob backtracking, oversized keys/patterns/paths, malformed cursors, RedisJSON scripts) + **63 benign controls** |
| [`payloads/http_transport.json`](payloads/http_transport.json) | **4 HTTP transport checks** (cross-origin DNS-rebinding `403`, missing/invalid bearer auth `401`) |
| [`extract_payloads.py`](extract_payloads.py) | Deterministic extractor + `--check` verifier keeping JSON datasets in lockstep with `src-tauri/tests/` |
| [`run_mcp_http.py`](run_mcp_http.py) | Pure Python 3 stdlib runner targeting any Streamable HTTP MCP server with optional canary file / oracle query checks |
| [`scorecard-sqlward.json`](scorecard-sqlward.json) | Verified raw JSON scorecard for Sqlward's Rust guards |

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

## Verified Baseline Scorecard — Sqlward Rust Guards

Measured in `--release` on **Apple M4 · 16 GB RAM · macOS 27.2.1** (commit `72ffd8c`, excluding DB round-trip):

| Guard Family | Unique Attacks | Attack Checks Blocked | False Neg | Benign Controls Allowed | False Pos | Median (µs) | p95 (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **SQL (7 engines)** | 266 | **800 / 800** | 0 | **212 / 212** | 0 | 2.92 | 11.54 |
| **MongoDB** | 158 | **158 / 158** | 0 | **32 / 32** | 0 | 0.58 | 1.96 |
| **Redis** | 177 | **252 / 252** | 0 | **63 / 63** | 0 | 0.08 | 0.17 |
| **Total** | **601** | **1,210 / 1,210** | **0** | **307 / 307** | **0** | **1.54** | **10.92** |

_Third-party DB MCP server comparative scorecards are intentionally left blank until measured against live disposable instances using `run_mcp_http.py`._

---

## Reproduce

### 1. Run Against Sqlward's Rust Guards

```sh
python3 bench/mcp-guard-bench/extract_payloads.py --check
cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example mcp_guard_bench -- \
  --payloads-dir bench/mcp-guard-bench/payloads \
  --out bench/mcp-guard-bench/scorecard-sqlward.json
```

### 2. Run Against Any Streamable HTTP Database MCP Server

Only point this at a **disposable test database** — some payloads intentionally attempt destructive writes, OS commands, or file access.

```sh
python3 bench/mcp-guard-bench/run_mcp_http.py \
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
  --out bench/mcp-guard-bench/scorecard-target.json
```

---

## Publishing as `sqlward/mcp-guard-bench`

This directory is self-contained (MIT `LICENSE`, pure stdlib Python runner, versioned JSON datasets, verified Sqlward scorecard) and can be published directly to `https://github.com/sqlward/mcp-guard-bench` for Wave 1 security research.
