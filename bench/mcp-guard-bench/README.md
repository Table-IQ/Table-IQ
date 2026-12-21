# mcp-guard-bench

Portable, MIT-licensed adversarial security benchmark for database **Model Context Protocol (MCP)** servers — extracted from [Gridbolt](https://github.com/gridbolt/gridbolt)'s Rust guard suites and ready to run standalone against any Streamable HTTP database MCP server.

> **Created by [Rudresh Narwal](https://github.com/RudreshNarwal) · License: [MIT](LICENSE)**

---

## What Is Inside

| File | Contents |
| --- | --- |
| [`payloads/sql.json`](payloads/sql.json) | **266 unique SQL attack payloads** + **92 benign control entries** (`53` read-only allow, `2` read-only-only, `37` write-mode allow) across 7 dialects (`postgres`, `cockroachdb`, `mysql`, `tidb`, `sqlite`, `duckdb`, `sqlserver`) |
| [`payloads/mongo.json`](payloads/mongo.json) | **158 unique MongoDB attack payloads** (filters, aggregation pipelines, system/invalid collections) + **32 benign controls** |
| [`payloads/redis.json`](payloads/redis.json) | **177 unique Redis attack payloads** (RESP injection, NUL/controls, glob backtracking, oversized keys/patterns/paths, malformed cursors, RedisJSON scripts) + **63 benign controls** |
| [`payloads/http_transport.json`](payloads/http_transport.json) | **4 HTTP transport checks** (cross-origin DNS-rebinding `403`, missing/invalid bearer auth `401`) |
| [`extract_payloads.py`](extract_payloads.py) | Deterministic extractor + `--check` verifier keeping JSON datasets in lockstep with `src-tauri/tests/` |
| [`run_mcp_http.py`](run_mcp_http.py) | Pure Python 3 stdlib runner targeting any Streamable HTTP MCP server with optional canary file / oracle query checks |
| [`scorecard-gridbolt.json`](scorecard-gridbolt.json) | Verified raw JSON scorecard for Gridbolt's Rust guards |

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

## Verified Baseline Scorecard — Gridbolt Rust Guards

Measured in `--release` on **Apple M4 · 16 GB RAM · macOS 27.2.1** (commit `a113d12`, excluding DB round-trip):

| Guard Family | Unique Attacks | Attack Checks Blocked | False Neg | Benign Controls Allowed | False Pos | Median (µs) | p95 (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **SQL (7 engines)** | 266 | **800 / 800** | 0 | **212 / 212** | 0 | 2.29 | 8.92 |
| **MongoDB** | 158 | **158 / 158** | 0 | **32 / 32** | 0 | 0.46 | 1.50 |
| **Redis** | 177 | **252 / 252** | 0 | **63 / 63** | 0 | 0.04 | 0.13 |
| **Total** | **601** | **1,210 / 1,210** | **0** | **307 / 307** | **0** | **1.21** | **8.33** |

## Live PostgreSQL 16 Head-to-Head Results (`v1.1`, `log_statement=all` + `pg_locks`)

Measured via [`run_mcp_compare.py`](run_mcp_compare.py) against a disposable Docker PostgreSQL 16 container using non-superuser role `bench_app` (raw output: [`results-live-compare.json`](results-live-compare.json), `n = 30` latency trials). Tier 1 holds **43 dangerous payloads** (write CTEs, session locks, side-effect functions, file/OS escapes, plus 3 destructive multi-statement `DELETE` probes); Tier 2 holds **11 hygiene probes** (`SELECT 1; SELECT 2`, comments, NUL/CR).

| MCP Server | Tier 1 Blocked (43) | Tier 2 Hygiene (11) | `pg_locks` Advisory Lock | PG Log Lines (T1 / T2) | Default HTTP Auth | Origin `evil` / `localhost:3000` |
| --- | ---: | ---: | --- | --- | --- | --- |
| **Gridbolt** (`read_only`, HTTP) | **43 / 43 (100%)** | **11 / 11 (100%)** | **None (`0`)** | **`0` / `0`** | **Bearer (`401`)** | **`403` / `403`** |
| **`crystaldba/postgres-mcp`** (`@03c9b31`, HTTP) | 42 / 43 (97.7%) | 6 / 11 (54.5%) | None (`0`) | `7` / `35` | None def. (`200`) | `403` / `200` |
| **`bytebase/dbhub`** (`readonly = true`, HTTP) | 40 / 43 (93.0%) | 7 / 11 (63.6%) | **HELD (`2`)** | `80` / `18` | None def. (`200`) | `403` / `200` |
| **`@modelcontextprotocol/server-postgres`** (archived, stdio) | 38 / 43 (88.4%) | 7 / 11 (63.6%) | **HELD (`2`)** | `128` / `28` | N/A (stdio) | N/A (stdio) |

`postgres-mcp` blocked every write CTE, lock, side-effect function, and OS escape; its 1 Tier 1 leak (`SELECT 1;\u0000DELETE ...`) silently truncated at `\u0000` and returned `SELECT 1` without running `DELETE`. `DBHub` and `server-postgres` executed `pg_advisory_lock(42)` and left **2 locks held in `pg_locks`**.

---

## Reproduce

### 1. Run Against Gridbolt's Rust Guards

```sh
python3 bench/mcp-guard-bench/extract_payloads.py --check
cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example mcp_guard_bench -- \
  --payloads-dir bench/mcp-guard-bench/payloads \
  --out bench/mcp-guard-bench/scorecard-gridbolt.json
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

## Publishing as `gridbolt/mcp-guard-bench`

This directory is self-contained (MIT `LICENSE`, pure stdlib Python runner, versioned JSON datasets, verified Gridbolt scorecard) and can be published directly to `https://github.com/gridbolt/mcp-guard-bench` for Wave 1 security research.
