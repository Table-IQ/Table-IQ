# Gridbolt MCP Firewall — Architecture & Setup

Gridbolt ships a local, **fail-closed Model Context Protocol (MCP) server** inside the Rust backend so coding agents like **Claude Code**, **Cursor**, **Codex**, **Windsurf**, and **Claude Desktop** can inspect schemas and query only the connections you explicitly share — without bypassing guardrails.

> **Endpoint:** `http://127.0.0.1:7431/mcp` (configurable port, loopback only)
> **Auth:** Constant-time-verified `Authorization: Bearer <token>` stored in the OS keychain
> **Origin Check:** Any request carrying an `Origin` header is rejected (`403`) to prevent browser DNS-rebinding attacks.

---

## Defense-in-Depth Layers

| Layer | Implementation | What It Prevents |
| --- | --- | --- |
| **1. Loopback + Auth + Origin Gate** | `src-tauri/src/mcp/server.rs` | Blocks LAN access, browser DNS rebinding, and unauthenticated local calls. |
| **2. Explicit Per-Connection Allowlist** | Settings → MCP | Unshared connections return the same refusal whether or not they exist. |
| **3. Bounded Concurrency & Timeouts** | `MAX_IN_FLIGHT = 4`, `30s` deadline, `8 MB` cap | Stops runaway agents from exhausting pools or flooding context windows. Timed-out queries hold their semaphore slot until terminated. |
| **4. Fail-Closed Adversarial SQL Guard** | `src-tauri/src/mcp/guard.rs` | Rejects multi-statement smuggling (comments, zero-width spaces, dollar quotes), data-modifying CTEs (`WITH ... DELETE RETURNING`), transaction escapes, server-file ops (`COPY ... TO PROGRAM`, `INTO OUTFILE`, `BULK INSERT`), dynamic/OS procs (`xp_*`, `sp_configure`, full-width Unicode `ｓｐ_configure`), and cluster-escape functions. |
| **5. Engine-Native Read-Only Enforcement** | `postgres.rs`, `mysql.rs`, `sqlite.rs`, `duckdb.rs`, `sqlserver.rs` | PostgreSQL/MySQL use read-only transactions; SQLite/DuckDB/SQL Server use rollback wrappers; SQL Server allocates a disposable per-call agent session; DuckDB locks `enable_external_access = false` and `lock_configuration = true`; TiDB enforces read-only snapshots plus system-table allowlists. |
| **6. NoSQL Read-Only Guards** | `src-tauri/src/mcp/mongo_guard.rs`, `redis_guard.rs` | Exposes strictly read-only MongoDB (`mongo_find`, `mongo_count`, `mongo_aggregate`, `mongo_list_collections`) and Redis (`redis_scan`, `redis_get`, `redis_dbsize`) tools — no arbitrary Redis commands or writes regardless of user toggles. |
| **7. Advisory Privilege Warnings** | `mcp_role_warnings` | Flags elevated Postgres/MySQL/SQL Server roles directly in MCP Settings. |
| **8. Live MCP Activity Ring** | In-memory ring (1,000 events, redacted SQL capped at 4 KiB) | Shows client label, tool, connection, timing, row count, and exact error/refusal for every call. |

Every refusal and edge case is pinned by our adversarial suites in `src-tauri/tests/`:
- `guard_suite.rs` (SQL across Postgres, CockroachDB, MySQL, TiDB, SQLite, DuckDB, SQL Server)
- `mongo_guard.rs` + `mongo_attacks/`
- `redis_guard.rs` + `redis_attacks/`
- `mcp_live.rs`, `mongo_mcp_live.rs`, `redis_mcp_live.rs`

Run them locally from `src-tauri/`:

```sh
cargo test --test guard_suite --test mongo_guard --test redis_guard
```

### Portable Benchmark: `bench/mcp-guard-bench/`

All **601 unique SQL, MongoDB, and Redis adversarial payloads** (plus **4 HTTP transport checks**) are exported into the standalone MIT package [`bench/mcp-guard-bench/`](../bench/mcp-guard-bench/README.md) (ready to publish as `gridbolt/mcp-guard-bench`). On Apple M4 (`--release`, `commit 72ffd8c`), Gridbolt blocks **1,210 / 1,210** attack checks (**0 false negatives**) and allows **307 / 307** benign controls (**0 false positives**) at **1.54 µs median / 10.92 µs p95** guard check latency (see [`scorecard-gridbolt.json`](../bench/mcp-guard-bench/scorecard-gridbolt.json)).

---

## Supported Tools by Engine

| Engine | MCP Tools | Write Mode |
| --- | --- | --- |
| **PostgreSQL, MySQL/MariaDB, SQLite, DuckDB, SQL Server** | `list_connections`, `list_databases`, `list_tables`, `describe_table`, `run_query`, `propose_write` | Read-only by default, **Staged approval**, or guarded **Allow writes** per connection |
| **CockroachDB** | Same SQL tools with CockroachDB-specific `crdb_internal`/storage/changefeed denials | Read-only by default |
| **TiDB** | Same SQL tools with snapshot read-only wrapper + `TIDB_ONLY_TABLES` allowlist | Always read-only |
| **MongoDB** | `mongo_list_collections`, `mongo_find`, `mongo_count`, `mongo_aggregate` | Always read-only |
| **Redis** | `redis_scan`, `redis_get`, `redis_dbsize` | Always read-only |

---

## Quick Setup (Coding Agents)

1. Open **Settings → MCP**, enable the server, and check **only** the test/staging connections you want to share (keep **Allow writes** unchecked).
2. Copy your token from **Settings → MCP** (never commit tokens to git).
3. Register Gridbolt in your agent:

### Claude Code
```sh
claude mcp add --transport http --scope user gridbolt \
  http://127.0.0.1:7431/mcp \
  --header "Authorization: Bearer YOUR_TOKEN"
```

### Cursor (`~/.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "gridbolt": {
      "url": "http://127.0.0.1:7431/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN"
      }
    }
  }
}
```

### Windsurf (`~/.codeium/windsurf/mcp_config.json`)
```json
{
  "mcpServers": {
    "gridbolt": {
      "serverUrl": "http://127.0.0.1:7431/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN"
      }
    }
  }
}
```

### Zed (`settings.json`) & Claude Desktop (`claude_desktop_config.json`)
Generate exact `npx mcp-remote` snippets (with `AUTH_HEADER` env injection) directly in **Settings → MCP**.

### Codex (`~/.codex/config.toml`)
```toml
[mcp_servers.gridbolt]
url = "http://127.0.0.1:7431/mcp"
http_headers = { Authorization = "Bearer YOUR_TOKEN" }
```

### OpenCode 2 (`~/.config/opencode/opencode.json`)
Copy-ready `mcp.servers.gridbolt` snippet (and legacy OpenCode 1 shape) is available directly in **Settings → MCP**.

---

## Firewall Controls (Shipped in Phase 3)

1. **Staged Write Approval Queue (`write_mode: "staged_approval"`)**: Share any SQL connection (except TiDB, which stays read-only) in **Staged approval** mode. Agent calls to `propose_write` — and valid DML/DDL writes sent to `run_query` — are validated against the escape guard first, attach a non-executing `EXPLAIN` preview (Postgres/MySQL/SQLite DML), and pause outside `QUERY_SLOTS` inside Gridbolt's **`Agent Proposal` review bar** (`StagedReview`, **`⌘S` Approve / Reject**) and **MCP Activity** tab. Attack/escape payloads are always blocked before queueing.
2. **Per-Connection PII Column/Field Redaction (`redact_pii` + `pii_patterns`)**: Enabled by default on newly shared SQL and MongoDB connections. Uses an iterative case-insensitive glob matcher (`src-tauri/src/mcp/redact.rs`, defaults: `*password*`, `*passwd*`, `*secret*`, `*token*`, `*api_key*`, `*apikey*`, `*ssn*`, `*email*`, `*phone*`, `*mobile*`, `*credit_card*`, `*card_number*` + up to 64 custom globs) *before* byte-budgeting and JSON serialization, returning `masked_columns` / `masked_fields` and showing **`N cols masked`** badges in **MCP Activity**. SQL `NULL` / JSON `null` values stay `null`.
3. **1-Click Agent Setup & Live "Test Guard"**: Copy-ready configs for all 8 clients (**Claude Code**, **Cursor**, **Codex**, **Windsurf**, **Zed**, **OpenCode 2 / 1**, **Claude Desktop**), **"Open in SQL Tab"** on Activity rows and proposals, and a live **"Test Guard"** button firing 3 real adversarial probes through the Rust guard (no database touched).
4. **Catalog Volatile-Function Audits**: Live CI tests in `src-tauri/tests/guard_live.rs` enumerate high-risk `pg_catalog.pg_proc` (`provolatile = 'v'`) families and SQL Server `sys.all_objects` procedures against `guard_sql(..., true)`.

---

## Important Security Boundaries

- **Use least-privilege database roles.** Dynamic SQL (`DO` / `EXEC('...')`), stored routines, synonyms, and superuser extensions/FDWs are ultimately enforced by the database role, not a syntax scanner alone.
- **External LLM egress.** A local `127.0.0.1` MCP endpoint prevents external network access to Gridbolt itself, *not* what your coding agent forwards to its cloud LLM provider.
- **Activity ring is ephemeral.** MCP Activity stores bounded redacted metadata in memory (no full result archives, no tamper-evident disk audit log).
