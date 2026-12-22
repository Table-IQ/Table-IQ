<p align="center">
  <img src="src/assets/brand/icon-1024.png" width="84" height="84" alt="Gridbolt app icon">
</p>

<h1 align="center">Gridbolt</h1>

<p align="center">
  <strong>Fast Rust + Arrow multi-database workbench with a fail-closed AI-agent firewall.</strong><br>
  PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB &amp; Redis natively — plus 26 compatible profiles and 10 HTTP engines in one window.<br>
  MCP-ready for <strong>Claude Code · Cursor · Codex · OpenCode · Claude Desktop</strong>.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-006E8C.svg" alt="License: MIT"></a>
  <a href="#install"><img src="https://img.shields.io/badge/macOS-Apple_Silicon_(26.8_MB_DMG)-0F1115.svg" alt="macOS Apple Silicon 26.8 MB DMG"></a>
  <a href="https://github.com/gridbolt/gridbolt/releases/latest"><img src="https://img.shields.io/badge/Platforms-macOS_%C2%B7_Windows_%C2%B7_Linux-2A303A.svg" alt="Platforms: macOS, Windows, and Linux"></a>
  <a href="docs/MCP-FIREWALL.md"><img src="https://img.shields.io/badge/MCP_Guard-17_of_43_engines-047857.svg" alt="MCP Guard: 17 of 43 engines"></a>
</p>

<p align="center">
  <a href="#install"><strong>Install</strong></a> &nbsp;·&nbsp;
  <a href="https://gridbolt.github.io/gridbolt/">Website</a> &nbsp;·&nbsp;
  <a href="#see-it-in-action">Demo</a> &nbsp;·&nbsp;
  <a href="#ai-agent-firewall">MCP Firewall</a> &nbsp;·&nbsp;
  <a href="#database-support-43-total">Databases</a> &nbsp;·&nbsp;
  <a href="#benchmarks--security-proof">Benchmarks</a> &nbsp;·&nbsp;
  <a href="docs/GTM.md">GTM &amp; Plan</a> &nbsp;·&nbsp;
  <a href="docs/ROADMAP.md">Roadmap</a>
</p>

<p align="center">
  <img src="docs/brand/og-gridbolt.png" alt="Gridbolt — Fast Rust + Arrow Database Workbench & AI-Agent Firewall across PostgreSQL, MySQL, SQLite, DuckDB, SQL Server, MongoDB, Redis, ClickHouse and 35 more" width="100%">
</p>

> **In one line:** One fast, free desktop app to view and manage 43 databases — while letting AI coding assistants safely read your data without risking accidental edits or leaks.

**Gridbolt** *(formerly TableIQ)* is a native, MIT-licensed desktop workbench built with **Rust, Tauri v2, and Apache Arrow IPC**. Zero accounts, zero tab paywalls, zero telemetry.

- **43 databases in one window:** 7 native engines, 26 Postgres/MySQL-compatible profiles, and 10 read-only HTTP search/analytics/vector engines.
- **Safe MCP firewall for AI agents:** Connect **Claude Code, Cursor, Codex, OpenCode, or Claude Desktop** over loopback (`127.0.0.1:7431/mcp`) with `401` bearer auth, `403` Origin protection, and fail-closed Rust guards (**17 of 43 engines guarded today**).
- **Speed & control:** `⌘S` atomic `BEGIN … COMMIT` transaction review, persistent `IN TX` tabs, Rich Cell Drawer, 20M-row Postgres keyset paging, SSH tunnels, and BYOK AI or local Ollama.

## See It in Action

Browse `customers` with the Rich Cell Drawer, run `BEGIN; SELECT …` inside a persistent **`IN TX`** tab, watch **`2 cols masked`** PII redaction and live `WITH DELETE` / `DROP TABLE` blocks in **MCP Activity**, then approve an **`Agent Proposal`** with its non-executing `EXPLAIN` preview — real app footage, synthetic data (`538 KB`, `12.9 s`).

<p align="center">
  <img src="docs/brand/gridbolt-demo.gif" alt="Gridbolt demo: browsing the Storefront Playground customers table with Rich Cell Drawer, running a query inside a persistent IN TX tab, viewing 2 cols masked PII redaction and blocked WITH DELETE and DROP TABLE calls in MCP Activity, and approving a staged Agent Proposal UPDATE with EXPLAIN preview" width="100%">
</p>

Staged edits commit as one atomic transaction you review first:

<p align="center">
  <img src="website/public/img/staged-dark-1200.jpg" alt="Gridbolt staged edits reviewing an atomic BEGIN/UPDATE/COMMIT transaction in dark mode" width="100%">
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

Most database MCP wrappers trust a regex check. Gridbolt runs a **fail-closed multi-layer Rust firewall** right inside the desktop app:

1. **Loopback + constant-time bearer auth + `Origin` block** (`403` on browser DNS-rebinding requests).
2. **Explicit connection allowlist** — unshared databases return the same refusal whether or not they exist.
3. **Adversarial SQL / NoSQL guards** (`src-tauri/src/mcp/{guard,mongo_guard,redis_guard}.rs`) — blocks multi-statement smuggling (comments, zero-width spaces, dollar quotes), data-modifying CTEs (`WITH … DELETE RETURNING`), `COPY … TO PROGRAM`, `INTO OUTFILE`, `BULK INSERT`, full-width Unicode SQL Server procs (`ｓｐ_configure`), and DuckDB external file access (`lock_configuration = true`).
4. **Engine-native read-only enforcement & bounded slots** — Postgres/MySQL read-only transactions, disposable per-call SQL Server agent sessions, `MAX_IN_FLIGHT = 4`, `30s` deadline, `8 MB` response cap, live **MCP Activity** tab.
5. **Staged write approval (`⌘S`) & PII column redaction** — share SQL connections in **Staged approval** mode (`propose_write` / `run_query` pause with a non-executing `EXPLAIN` preview in the `Agent Proposal` bar before executing in a transaction), and mask sensitive SQL columns and nested MongoDB fields (`redact.rs`) before response serialization.

### Quick Connect (Claude Code)

Enable **Settings → MCP**, check only the connections you want to share (leave **Allow writes** unchecked), copy your token, and run:

```sh
claude mcp add --transport http --scope user gridbolt \
  http://127.0.0.1:7431/mcp \
  --header "Authorization: Bearer YOUR_TOKEN"
```

OpenCode:

```sh
opencode mcp add gridbolt --url http://127.0.0.1:7431/mcp \
  --header "Authorization=Bearer YOUR_TOKEN"
```

Cursor, Codex, Windsurf, Zed, and Claude Desktop configs: [docs/MCP-FIREWALL.md](docs/MCP-FIREWALL.md).

*(Note: Gridbolt uses MCP server key `gridbolt` and automatically migrates saved connections, plugins, and OS keychain credentials from prior `TableIQ` preview builds with non-destructive fallback reads.)*

---

## Benchmarks &amp; Security Proof

Measured on **Apple M4 · 16 GB RAM · macOS 27.2.1** against disposable Docker PostgreSQL 16. Full methodology, raw JSON, and where other tools win (TablePlus idle RAM, stdio latency) live in [docs/BENCHMARKS.md](docs/BENCHMARKS.md), [bench/mcp-guard-bench/README.md](bench/mcp-guard-bench/README.md), and the standalone repo [`gridbolt/mcp-guard-bench`](https://github.com/gridbolt/mcp-guard-bench).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/bench-mcp-compare.svg">
    <img src="docs/brand/bench-mcp-compare-light.svg" alt="Live PostgreSQL 16 MCP server security matrix comparing Gridbolt, DBHub, postgres-mcp, and server-postgres" width="100%">
  </picture>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/bench-clients.svg">
    <img src="docs/brand/bench-clients-light.svg" alt="Desktop database workbench comparison of window-open time, summed process-tree RSS, and installed app size across Gridbolt, Tabularis, TablePlus, DbGate, Beekeeper Studio, and DBeaver" width="100%">
  </picture>
</p>

- **Live PostgreSQL 16 MCP security (`log_statement=all` + `pg_locks`):** Gridbolt blocked **43/43 Tier 1** dangerous payloads and **11/11 Tier 2** single-statement hygiene probes with **0 SQL statements reaching Postgres** and **`401` bearer auth / `403` Origin** (incl. `localhost:3000`). `bytebase/dbhub` and archived `server-postgres` left **2 advisory locks held in `pg_locks`**; `crystaldba/postgres-mcp` (`@03c9b31`) truncated a `\u0000` `DELETE` payload to `SELECT 1` without refusing it.
- **Workbenches (`n=5` warm-cache runs):** `Gridbolt.app v0.8.18` (unsigned `arm64`) measured **311 ms** to first window / **73.4 MB** `.app` / **248 MB** summed RSS (incl. `134 MB` WKWebView XPC). Native Universal `TablePlus` leads idle RAM (**169 MB**).
- **Large-scale Arrow IPC &amp; guard overhead:** [docs/BENCHMARKS.md](docs/BENCHMARKS.md) covers **20M-row Postgres keyset vs OFFSET (`0.70 ms` vs `40.63 ms`)**, 1M SQLite &amp; DuckDB, and the **601-payload MIT guard suite (`1.21 µs` median)**.

---

## Install

- **macOS (Apple Silicon):** Download the **26.8 MB** DMG (`v0.8.19` preview; historical `Gridbolt.app v0.8.18` measured `73.4 MB` on disk) from the [latest release](https://github.com/gridbolt/gridbolt/releases/latest) *(unsigned preview today; signed Universal macOS via Access Labs Private Limited Developer ID ships in `v0.9.0`)*.
- **Windows (`x64`, `.exe` NSIS) & Linux (`x86_64`, `.deb` / `.rpm` / `.AppImage`):** Download the **`v0.8.19` preview** installers from the [latest release](https://github.com/gridbolt/gridbolt/releases/latest). To reproduce or verify builds cleanly inside Docker, see [docs/PACKAGING.md](docs/PACKAGING.md) and the commands below.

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
| [bench/mcp-guard-bench/README.md](bench/mcp-guard-bench/README.md) | Standalone 601-payload adversarial MCP benchmark suite ([`gridbolt/mcp-guard-bench`](https://github.com/gridbolt/mcp-guard-bench)) |
| [NETWORK.md](NETWORK.md) | Complete inventory of outbound & loopback network connections |
| [docs/PACKAGING.md](docs/PACKAGING.md) | Docker Linux & Windows installer build/verify guide |
| [docs/GTM.md](docs/GTM.md) | Live 14-step master status table & 3-wave launch plan |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phases 1A–6 engineering roadmap |
| [docs/brand/README.md](docs/brand/README.md) | **Gridbolt** brand ideology, icons & palette |
| [SECURITY.md](SECURITY.md) | Vulnerability reporting & security boundaries |

---

## License & Author

MIT License — Copyright (c) 2026 [Rudresh Narwal](https://github.com/RudreshNarwal). Zero CLA required. Third-party icons, fonts, and dependencies keep their upstream notices ([LICENSE-EXCEPTIONS.md](LICENSE-EXCEPTIONS.md)).

Previously published `TableIQ` preview tags under Apache-2.0 or AGPL-3.0-only retain the original licenses attached to those tags.
