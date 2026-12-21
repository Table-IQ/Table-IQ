<p align="center">
  <img src="src/assets/brand/icon-1024.png" width="84" height="84" alt="Sqlward Keyed Ward app icon">
</p>

<h1 align="center">Sqlward</h1>

<p align="center">
  <strong>Fast Rust + Arrow multi-database workbench with a fail-closed AI-agent firewall.</strong><br>
  PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB &amp; Redis natively — plus 26 compatible profiles and 10 HTTP engines in one window.<br>
  MCP-ready for <strong>Claude Code · Cursor · Codex · OpenCode · Claude Desktop</strong>.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3DBFB0.svg" alt="License: MIT"></a>
  <a href="#install"><img src="https://img.shields.io/badge/macOS-Apple_Silicon_(27.4_MB_DMG)-0F1115.svg" alt="macOS Apple Silicon 27.4 MB DMG"></a>
  <a href="docs/PACKAGING.md"><img src="https://img.shields.io/badge/Linux_%26_Windows-Docker_packaging_ready-2A303A.svg" alt="Linux and Windows packaging ready"></a>
  <a href="docs/MCP-FIREWALL.md"><img src="https://img.shields.io/badge/MCP_Guard-17_of_43_engines-047857.svg" alt="MCP Guard: 17 of 43 engines"></a>
</p>

<p align="center">
  <a href="#install"><strong>Install</strong></a> &nbsp;·&nbsp;
  <a href="#see-it-in-action">Demo</a> &nbsp;·&nbsp;
  <a href="#ai-agent-firewall">MCP Firewall</a> &nbsp;·&nbsp;
  <a href="#database-support-43-total">Databases</a> &nbsp;·&nbsp;
  <a href="#benchmarks--adversarial-guard-scorecard">Benchmarks</a> &nbsp;·&nbsp;
  <a href="docs/GTM.md">GTM &amp; Plan</a> &nbsp;·&nbsp;
  <a href="docs/ROADMAP.md">Roadmap</a>
</p>

<p align="center">
  <img src="docs/brand/og-sqlward.png" alt="Sqlward — Fast Rust + Arrow Database Workbench & AI-Agent Firewall across PostgreSQL, MySQL, SQLite, DuckDB, SQL Server, MongoDB, Redis, ClickHouse and 35 more" width="100%">
</p>

**Sqlward** *(formerly TableIQ)* is a native, MIT-licensed desktop database workbench built with **Rust, Tauri v2, Apache Arrow IPC, and a canvas-rendered data grid**. No Electron, no JVM, no tab limits, no account, and zero telemetry.

- **One window for your whole stack:** 7 native engines, 26 Postgres/MySQL-compatible products & clouds, and 10 read-only HTTP search/analytics/vector engines (**43 total**).
- **Safe MCP access for coding agents:** Connect **Claude Code, Cursor, Codex, OpenCode, or Claude Desktop** over loopback HTTP (`127.0.0.1:7431/mcp`) with constant-time bearer auth, DNS-rebinding rejection, explicit per-connection allowlists, and fail-closed Rust guards (**17 of 43 engines MCP-guarded today**).
- **Human-grade safety & speed:** Stage row edits, inserts, and deletes into an explicit `BEGIN … COMMIT` transaction review (`⌘S`) with optimistic locking, keyset paging exercised against a **20M-row PostgreSQL fixture**, SSH bastion tunneling, OS keychain secrets, and optional BYOK AI (Anthropic, OpenAI, Gemini, OpenRouter, or local Ollama).

## See It in Action

Browse a table, run a query, then watch a coding agent's read-only MCP calls land in the live **MCP Activity** tab — real app footage, synthetic data.

<p align="center">
  <img src="docs/brand/sqlward-demo.gif" alt="Sqlward demo: browsing an orders table, running a SQL query that returns two rows, and the MCP Activity tab listing an agent's list_connections, list_tables, describe_table and run_query calls" width="100%">
</p>

Staged edits commit as one atomic transaction you review first:

<p align="center">
  <img src="website/public/img/staged-dark-1200.jpg" alt="Sqlward staged edits reviewing an atomic BEGIN/UPDATE/COMMIT transaction in dark mode" width="100%">
</p>

---

## Database Support (43 Total)

| Layer | Engines | Browse & Edit | MCP Firewall Today |
| --- | --- | --- | --- |
| **7 Native Engines** | **PostgreSQL**, **MySQL**, **SQL Server**, **SQLite**, **DuckDB**, **MongoDB**, **Redis** | Full browse, query/shell, staged atomic edits (SQL ERD, backup/restore, roles where supported) | **All 7 guarded** (`guard.rs`, `mongo_guard.rs`, `redis_guard.rs`; Mongo & Redis strictly read-only) |
| **26 Wire-Compatible & Cloud Profiles** | 15 verified (MariaDB, TiDB, CockroachDB, TimescaleDB, YugabyteDB, Dolt, Vitess, QuestDB, Materialize, RisingWave, StarRocks, OceanBase, PolarDB-X, GreatSQL, openGauss) + 11 Beta (Neon, Supabase, PlanetScale, RDS/Aurora, AlloyDB, Redshift, Azure, Cloud SQL, SelectDB, Doris\*, Manticore\*) | Grid edits on 19 transactional profiles; 7 read-only | **10 guarded** (base/reviewed profiles; TiDB snapshot read-only) |
| **10 HTTP Engines** | **ClickHouse**, **Turso / libSQL**, **Elasticsearch**, **OpenSearch**, **rqlite**, **Meilisearch**, **Qdrant**, **InfluxDB 3**, **Chroma**, **Weaviate** | Fast read-only inspection in the same window | Closed to agents until reviewed |

\* Apache Doris and Manticore Search currently fail hard smoke checks; see the exact compatibility matrix in [docs/ENGINES.md](docs/ENGINES.md).

---

## AI-Agent Firewall

Most database MCP wrappers trust a regex check. Sqlward runs a **fail-closed multi-layer Rust firewall** right inside the desktop app:

1. **Loopback + constant-time bearer auth + `Origin` block** (`403` on browser DNS-rebinding requests).
2. **Explicit connection allowlist** — unshared databases return the same refusal whether or not they exist.
3. **Adversarial SQL / NoSQL guards** (`src-tauri/src/mcp/{guard,mongo_guard,redis_guard}.rs`) — blocks multi-statement smuggling (comments, zero-width spaces, dollar quotes), data-modifying CTEs (`WITH … DELETE RETURNING`), `COPY … TO PROGRAM`, `INTO OUTFILE`, `BULK INSERT`, full-width Unicode SQL Server procs (`ｓｐ_configure`), and DuckDB external file access (`lock_configuration = true`).
4. **Engine-native read-only enforcement & bounded slots** — Postgres/MySQL read-only transactions, disposable per-call SQL Server agent sessions, `MAX_IN_FLIGHT = 4`, `30s` deadline, `8 MB` response cap, live **MCP Activity** tab.
5. **Staged write approval (`⌘S`) & PII column redaction** — share SQL connections in **Staged approval** mode (`propose_write` / `run_query` pause with a non-executing `EXPLAIN` preview in the `Agent Proposal` bar before executing in a transaction), and mask sensitive SQL columns and nested MongoDB fields (`redact.rs`) before response serialization.

### Quick Connect (Claude Code)

Enable **Settings → MCP**, check only the connections you want to share (leave **Allow writes** unchecked), copy your token, and run:

```sh
claude mcp add --transport http --scope user sqlward \
  http://127.0.0.1:7431/mcp \
  --header "Authorization: Bearer YOUR_TOKEN"
```

OpenCode:

```sh
opencode mcp add sqlward --url http://127.0.0.1:7431/mcp \
  --header "Authorization=Bearer YOUR_TOKEN"
```

Cursor, Codex, Windsurf, Zed, and Claude Desktop configs: [docs/MCP-FIREWALL.md](docs/MCP-FIREWALL.md).

*(Note: Sqlward uses MCP server key `sqlward` and automatically migrates saved connections, plugins, and OS keychain credentials from prior `TableIQ` preview builds with non-destructive fallback reads.)*

---

## Benchmarks & Adversarial Guard Scorecard

Measured head-to-head on **Apple M4 · 16 GB RAM · macOS 27.2.1** (`commit 512287e`, disposable Docker PostgreSQL 16). Full tables, honest tradeoffs, methodology, and raw JSON live in [docs/BENCHMARKS.md](docs/BENCHMARKS.md) and [bench/mcp-guard-bench/README.md](bench/mcp-guard-bench/README.md).

- **Fastest cold start & smallest `.app` among 6 clients:** **310.9 ms** / **73.4 MB** (`Sqlward.app v0.8.18`) vs Tabularis (`336.5 ms` / `74.2 MB`), TablePlus (`489.4 ms` / `466.5 MB`), DbGate (`541.6 ms` / `784.9 MB`), Beekeeper Studio (`1,394.4 ms` / `1,242.1 MB`), and DBeaver (`3,041.4 ms` / `210.9 MB`). Native TablePlus leads idle RAM (`169.2 MB` vs Sqlward's `248.3 MB` incl. WKWebView XPC).
- **Only DB MCP server blocking 51/51 live Postgres attacks before the DB:** **Sqlward 51/51 (100%, HTTP `401` auth)** vs `crystaldba/postgres-mcp` (`46/51`, 5 leaked, no HTTP auth), `bytebase/dbhub` (`44/51`, 7 leaked, no HTTP auth), and archived `server-postgres` (`42/51`, 9 leaked). Full 601-payload SQL/Mongo/Redis guard suite: **1,210/1,210 blocked, 0 FN/FP, 1.54 µs median**.
- **20M-row Postgres (`big.sql`, stats faked to ~1T) → Arrow IPC:** **`0.53 ms`** estimate, **`0.66 ms`** first page, **`0.70 ms`** keyset seek @ row 10M vs `40.63 ms` `OFFSET 1M` (**58.0× faster**). SQLite 1M: `0.56 ms` vs `10.43 ms` (**18.6×**); DuckDB 1M: `0.81 ms` vs `147.81 ms` (**182.5×**).

<p align="center">
  <img src="docs/brand/bench-clients.svg" alt="Head-to-head desktop database workbench benchmark comparing Sqlward, Tabularis, TablePlus, DbGate, Beekeeper Studio, and DBeaver" width="100%">
</p>

<p align="center">
  <img src="docs/brand/bench-mcp-compare.svg" alt="Live PostgreSQL 16 MCP server security and latency comparison across Sqlward, DBHub, postgres-mcp, and server-postgres" width="100%">
</p>

<p align="center">
  <img src="docs/brand/bench-performance.svg" alt="Sqlward large-scale keyset vs OFFSET Arrow IPC benchmark across 20M-row Postgres, 1M-row SQLite, and 1M-row DuckDB" width="100%">
</p>

---

## Install

- **macOS (Apple Silicon):** Download the **26.1 MiB (27.4 MB)** DMG *(measured on `v0.8.17`)* from the [latest release](https://github.com/sqlward/sqlward/releases/latest) *(unsigned preview today; signed Universal macOS via Access Labs Private Limited Developer ID ships in `v0.9.0`)*.
- **Linux (`.deb`, `.rpm`, `.AppImage`) & Windows (`.exe` NSIS):** Docker packaging is complete and under test — see [docs/PACKAGING.md](docs/PACKAGING.md) and the commands below.

---

## Development

Prerequisites: Node 22, pnpm, Rust (stable), and [Tauri v2 prerequisites](https://tauri.app/start/prerequisites/).

```sh
pnpm i
pnpm tauri dev
```

`pnpm tauri dev` builds the Rust backend and opens the app window against a live Vite dev server. `pnpm dev` alone serves just the frontend, with the Rust IPC layer mocked in `src/lib/commands.ts` (no database needed) — useful for pure UI work.

To build and verify Linux (`.deb`, `.rpm`, `.AppImage`) and Windows (`.exe` NSIS) installers cleanly inside Docker without touching host toolchains, see [docs/PACKAGING.md](docs/PACKAGING.md):

```sh
scripts/docker-build-test.sh linux
scripts/docker-build-test.sh windows
```

### Tests

```sh
pnpm exec tsc --noEmit && pnpm test
cd src-tauri && cargo test --test guard_suite --test mongo_guard --test redis_guard
```

Live integration suites (`tests/*_live.rs`, `tests/profile_live.rs`) self-skip unless their `TIQ_*_URL` environment variable is set; compose fixtures live under `docker/`.

---

## Documentation

| Doc | Contents |
| --- | --- |
| [docs/ENGINES.md](docs/ENGINES.md) | Full 43-engine compatibility & verification matrix |
| [docs/MCP-FIREWALL.md](docs/MCP-FIREWALL.md) | Guard architecture, engine limits & agent setup |
| [docs/BENCHMARKS.md](docs/BENCHMARKS.md) | Measured local benchmarks, SVG charts & reproduction guide |
| [bench/mcp-guard-bench/README.md](bench/mcp-guard-bench/README.md) | Standalone 601-payload adversarial MCP benchmark suite |
| [docs/PACKAGING.md](docs/PACKAGING.md) | Docker Linux & Windows installer build/verify guide |
| [docs/GTM.md](docs/GTM.md) | Live 14-step master status table & 3-wave launch plan |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phases 1A–6 engineering roadmap |
| [docs/brand/README.md](docs/brand/README.md) | **The Keyed Ward** brand ideology, icons & palette |
| [SECURITY.md](SECURITY.md) | Vulnerability reporting & security boundaries |

---

## License & Author

MIT License — Copyright (c) 2026 [Rudresh Narwal](https://github.com/RudreshNarwal). Zero CLA required. Third-party icons, fonts, and dependencies keep their upstream notices ([LICENSE-EXCEPTIONS.md](LICENSE-EXCEPTIONS.md)).

Previously published `TableIQ` preview tags under Apache-2.0 or AGPL-3.0-only retain the original licenses attached to those tags.
