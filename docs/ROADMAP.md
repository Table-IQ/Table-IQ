# Gridbolt Roadmap

_Updated December 2026 · Companion: [GTM.md](GTM.md) · License: MIT_

Gridbolt is evolving from the `TableIQ v0.8.17` preview codebase into the fastest, safest **MIT open-source Rust + Apache Arrow database workbench & fail-closed AI-agent firewall** across macOS, Windows, and Linux.

**Rule #1: Freeze adding new database engines.** Gridbolt already covers PostgreSQL, MySQL/MariaDB, SQL Server, SQLite, DuckDB, MongoDB, Redis, ClickHouse, Turso/libSQL, Elasticsearch/OpenSearch, Meilisearch, Qdrant, ChromaDB, Weaviate, InfluxDB 3, rqlite, plus 15 verified wire-compatible profiles ([ENGINES.md](ENGINES.md)). Depth, UX, Agent Firewall, and proof win now.

---

## Phase 1A — Brand, License, Repo Cleanup & Website Reset _(DONE)_

- [x] Select uncontested name **Gridbolt** (`gridbolt.dev`, `github.com/gridbolt/gridbolt` — clear on GitHub, npm, crates.io, PyPI, Homebrew, `.dev`/`.app`/`.io`, and web search; replaced pre-launch `Sqlward` after discovering `shygoly/sqlward` already owned `npm install sqlward` and `claude mcp add sqlward`).
- [x] Switch license from `AGPL-3.0-only` → **MIT** (`Copyright (c) 2026 Rudresh Narwal`), remove CLA wall.
- [x] Delete stale internal sprint logs, specs, site-plan drafts, ~50 MB of old QA screenshots, and ~32 MB of redundant videos/posters/OG copies.
- [x] Authoritative cross-model-validated **Keyed Ward** icon (`1024`/`32`/monochrome `16`), all Tauri icons (`.icns`, `.ico`, PNGs), non-clipped `og-gridbolt.png` (`1280×640`) & `og.png` (`1200×630`) with exact `8 + 35 = 43` labeled engine chips.
- [x] Write authoritative [GTM.md](GTM.md), [ROADMAP.md](ROADMAP.md), [MCP-FIREWALL.md](MCP-FIREWALL.md), [BENCHMARKS.md](BENCHMARKS.md), [docs/brand/README.md](brand/README.md), and new root [README.md](../README.md).
- [x] Overhaul `website/` to **Gridbolt** unified neutral theme (`#0F1115` / `#FFFFFF` + **Arc Cyan** `#2FD4F5` / `#006E8C` + `--ok/--warn/--danger`), **Bolted G** optical icon masters, truthful 17-of-43 MCP copy, honest `firewall-simulator` (shipped vs `v0.9` roadmap preview), labeled engine chips, and updated `llms.txt` / SEO validation.

---

## Phase 1B — Atomic Codebase Rename & Parallel Installer Merge _(DONE)_

- [x] Docker Linux (`.deb`, `.rpm`, `.AppImage`) & Windows (`.exe` NSIS) packaging merged via PR `#58` (`feat/windows-linux-installers`, `docs/PACKAGING.md`).
- [x] Finish testing & merge `feat/windows-linux-installers` cleanly (`a4bf557`).
- [x] Rename GitHub org & repo: `Table-IQ/Table-IQ` → **`gridbolt/gridbolt`**, upload Bolted-G avatar, set org bio/URL, and publish `gridbolt/.github/profile/README.md`.
- [x] Atomically rename Cargo package (`gridbolt` / `gridbolt_lib`), npm package (`gridbolt`), Tauri bundle ID (`dev.gridbolt.app`), installer license (`MIT`), MCP server key (`gridbolt`), packaging workflows, and brand asset filenames (`src/assets/brand/gridbolt-*`).
- [x] Add non-destructive config dir migration (`dev.sqlward.app` / `ai.rhobots.tableiq` → `dev.gridbolt.app`), 4-tier Keychain fallback chain (`dev.gridbolt.app` → `dev.sqlward.app` → `tableiq.ideolyst.com` → `ai.rhobots.tableiq`), and `gridbolt-theme` / `sqlward-theme` / `tableiq-theme` fallback so existing preview users keep saved connections, passwords, plugins, and theme seamlessly.
- [x] Update `README.md`, `updates.rs`, `updates.ts`, and `MainShell.tsx` issue/release links to `gridbolt/gridbolt` *(keep `website/lib/site.ts` `SITE` on `tableiq.ideolyst.com` until the `gridbolt` GitHub Pages domain is wired in Phase 5)*.

---

## Phase 2 — UX, DX & Vibe-Coder Polish _(DONE)_

- [x] **1-Click Built-in Playground DB**: seeded local SQLite storefront DB (`customers`, `products`, `orders`, `order_items`, `audit_events` with FKs, JSON, and synthetic PII) launchable in 1 click from Onboarding, Empty State, and Sidebar (`src-tauri/src/playground.rs`).
- [x] **Auto-Detect & One-Click Import**: detect running local Docker DB containers, macOS **TablePlus** (`Connections.plist`), **DBeaver** (`data-sources.json`), and `.env` `DATABASE_URL` entries (separating passwords straight to the OS keychain) via `DiscoverModal` (`src-tauri/src/discover.rs`, `src/lib/envImport.ts`).
- [x] **Layout & Toolbar Declutter** *(2B)*: auto-collapse right Inspector on non-table tabs while respecting manual `⌘]` toggles (`inspectorLayout.ts`); trim default G4 bar to 3 crisp icons (`refresh-schema`, `command-palette`, `theme-toggle`) + live **MCP Shield status pill** (`mcpShield.ts`, `TitleBar.tsx`); fix narrow-window connection pill truncation with priority floors.
- [x] **1-Click "Fix with AI" & Unified `⌘I` Drawer**: inline **Fix with AI** action inside `QueryResults` error banners, global `⌘I` / `Ctrl+I` shortcut opening/focusing the AI drawer from any view, and auto-named query tabs from AI prompt or SQL (`queryTabTitle.ts`, `tabsStore.ts`, `QueryView.tsx`).
- [x] **Instant Local File Inspector**: drag-and-drop, file-picker, or OS file-associate `.parquet`, `.csv`, `.tsv`, `.json`, `.jsonl`, `.sqlite`, and `.duckdb` files straight into Gridbolt via read-only DuckDB views (never mutates source files; `playground.rs`, `tauri.conf.json`).
- [x] **Persistent Per-Tab SQL Sessions** *(2B)*: dedicated per-tab connections outside the browse pool for PostgreSQL, MySQL, file-backed SQLite, and DuckDB (`TabSession` trait, `exec::run_sqlx_persistent`, `reset_tab_session`) so `BEGIN`/`COMMIT`/`ROLLBACK`, `SET search_path`, and `CREATE TEMP TABLE` survive across runs, with an explicit **`IN TRANSACTION`** pill and 1-click **Commit / Rollback / Reset session**.
- [x] **Copy Row as TypeScript Interface & Rich Cell Drawer**: `buildRowAs("typescript", ...)` in **TableView → Copy row as** (`src/lib/rowFormat.ts`), plus JSON/JSONB Copy + Collapse controls, UUID version/variant + UUIDv7 timestamp decoding, ISO timestamp local/relative hints, and safe React Markdown Preview/Raw toggle (`cellFormat.ts`, `Inspector.tsx`).
- [x] **1-Time Post-Wow GitHub Star Toast**: calm, non-blocking, zero-telemetry local prompt shown at most once after the user's 3rd committed `⌘S` transaction or first handled MCP proposal (`src/lib/starToast.ts`, `src/components/StarToast.tsx`).

---

## Phase 3 — Unfair AI-Agent Firewall Differentiators _(DONE)_

- [x] **MCP Staged Write Approval Queue**: `Staged Approval` mode per shared SQL connection (`src-tauri/src/mcp/proposals.rs` + `propose_write` tool + `run_query` auto-staging outside query slots). Valid writes gather a non-executing `EXPLAIN` preview and pause in the **`Agent Proposal` review bar** (`StagedReview`, `⌘S` Approve / Reject), returning the structured outcome to the waiting agent.
- [x] **"Open in SQL Tab"** action directly on **Agent Proposal** cards and **MCP Activity** SQL rows for instant human inspection.
- [x] **Per-Connection PII Column Redaction**: iterative case-insensitive glob redaction in Rust (`src-tauri/src/mcp/redact.rs`, defaults + custom globs) enforced *before* response budgeting and serialization for both SQL rows and nested MongoDB documents, displaying `"N cols masked"` badges in **MCP Activity**.
- [x] **1-Click Agent Setup & Live "Test Guard"**: copy-ready snippets for **Claude Code**, **Cursor**, **Codex**, **Windsurf**, **Zed**, **OpenCode 2 / 1**, and **Claude Desktop**, plus a live **"Test Guard"** button firing 3 real adversarial probes through the Rust guard (logged in **MCP Activity**).
- [x] **CI Volatile-Function Audit**: `guard::is_denied_function` (+ `PG_IMPORT_SYSTEM_COLLATIONS`) and live catalog audit tests in `src-tauri/tests/guard_live.rs` enumerating high-risk `pg_catalog.pg_proc` (`provolatile = 'v'`) and SQL Server `sys.all_objects` procedures.

---

## Phase 4 — Proof Artifacts & Benchmarks _(DONE)_

- [x] Head-to-head desktop workbench benchmarks (`bench/compare_clients.py`, `bench/measure_window.swift`, `n=5` cold starts + WebKit XPC RAM delta + `.app` size) across **Gridbolt (`v0.8.18`)**, **Tabularis (`v0.37.0`)**, **TablePlus (`v27.3.2`)**, **DbGate (`v7.4.0`)**, **DBeaver (`v26.2.2`)**, and **Beekeeper Studio (`v6.3.5`)**, plus **20M-row Postgres (`big.sql`)**, 1M SQLite, and 1M DuckDB Arrow IPC paging (`gridbolt_bench.rs`), with real SVG charts in `docs/BENCHMARKS.md` and `README.md`.
- [x] Standalone MIT package [`bench/mcp-guard-bench/`](../bench/mcp-guard-bench/README.md) (601 SQL/Mongo/Redis payloads, `1,210/1,210` checks, `0` FN/FP, `1.21 µs` median) **plus live 4-server Docker Postgres 16 benchmark (`v1.1`, `log_statement=all` + `pg_locks`)**: **Gridbolt 43/43 Tier 1 & 11/11 Tier 2 (`0` DB log lines, `401` auth, `403` localhost Origin)** vs `crystaldba/postgres-mcp` (`42/43` T1, NUL truncation), `bytebase/dbhub` (`40/43` T1, 2 advisory locks held), and archived `server-postgres` (`38/43` T1, 2 advisory locks held).
- [x] Push `bench/mcp-guard-bench/` to standalone public repo [`gridbolt/mcp-guard-bench`](https://github.com/gridbolt/mcp-guard-bench).

---

## Phase 5 — Signed Cross-Platform `v0.9.0` & Package Managers

- [ ] Configure **Access Labs Private Limited** Apple Developer ID signing & notarization secrets in `.github/workflows/release.yml` and ship Universal macOS (`arm64` + `x86_64`) build.
- [ ] Verify Windows (NSIS/MSI) and Linux (AppImage/deb) installers from the same `v0.9.0` release tag.
- [ ] Launch **`gridbolt/homebrew-tap`** (`brew install --cask gridbolt/tap/gridbolt`) + Winget manifest + automated release updates.
- [x] **Short-Form Proof Clips (<15s)**: captured crisp `12.9s` (`538 KB`) hero GIF ([`docs/brand/gridbolt-demo.gif`](brand/gridbolt-demo.gif)) for `README.md` plus **4 focused silent MP4/WebM micro-clips** in `website/public/video/clips/` (live Playground DB + Rich Cell Drawer + `In Tx`, live MCP `WITH DELETE`/`DROP TABLE` block + PII masking, `Agent Proposal` `EXPLAIN` + Approve, and 2,500-row DuckDB `.parquet` inspector), wired into `website/`. *(Re-capture signed `v0.9.0` builds once Apple Developer ID is active.)*
- [x] Migrate `website/` hosting from Cloudflare Workers (`tableiq.ideolyst.com`) to free GitHub Pages (`actions/deploy-pages@v4`, `trailingSlash: true`, `public/.nojekyll`, dynamic `basePath` via `NEXT_PUBLIC_SITE_URL`): live at [`https://gridbolt.github.io/gridbolt/`](https://gridbolt.github.io/gridbolt/) with unified neutral spacing/tokens, smart multi-OS downloads, un-gated `#updates` opt-in, and `/privacy` (`PR #70–#74`). Flips to `https://gridbolt.dev` with a single `NEXT_PUBLIC_SITE_URL` + custom domain setting later.
- [x] Publish [NETWORK.md](../NETWORK.md) documenting every outbound/loopback connection (including the opt-out `api.github.com` release check) and lock in account-free Stage 0–3 Console boundary in [GTM.md](GTM.md).

---

## Phase 6 — 3-Wave Launch & Compounding

- [x] Close stale platform verification issues (`#48`, `#49`, `#50`), enable GitHub Discussions, and update repo description + 14 topics.
- [x] Open 5 scoped `good first issue` tickets (`#64`–`#68`) and prepare standalone `bench/mcp-guard-bench/export_standalone.sh` + Wave 1/Wave 2 launch copy. *(Custom GitHub Social Previews uploaded for `gridbolt/gridbolt` and `gridbolt/mcp-guard-bench`.)*
- [ ] **Wave 1**: `gridbolt/mcp-guard-bench` security research post (HN, `r/PostgreSQL`, `r/ClaudeCode`, `r/mcp`, `r/netsec`, `r/rust`).
- [ ] **Wave 2**: Rust + Apache Arrow IPC 20M-row benchmark deep-dive (`r/rust`, `r/PostgreSQL`, `r/Database`, Lobste.rs, X).
- [ ] **Wave 3**: `Show HN` for `v0.9.0` + `r/macapps`, `r/selfhosted`, `r/opensource`, `r/LocalLLaMA` + directories (`awesome-mcp-servers`, `awesome-rust`, `awesome-tauri`, Smithery, Glama, AlternativeTo, OpenAlternative).
