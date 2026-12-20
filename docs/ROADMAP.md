# Sqlward Roadmap

_Updated December 2026 · Companion: [GTM.md](GTM.md) · License: MIT_

Sqlward is evolving from the `TableIQ v0.8.17` preview codebase into the fastest, safest **MIT open-source Rust + Apache Arrow database workbench & fail-closed AI-agent firewall** across macOS, Windows, and Linux.

**Rule #1: Freeze adding new database engines.** Sqlward already covers PostgreSQL, MySQL/MariaDB, SQL Server, SQLite, DuckDB, MongoDB, Redis, ClickHouse, Turso/libSQL, Elasticsearch/OpenSearch, Meilisearch, Qdrant, ChromaDB, Weaviate, InfluxDB 3, rqlite, plus 15 verified wire-compatible profiles ([ENGINES.md](ENGINES.md)). Depth, UX, Agent Firewall, and proof win now.

---

## Phase 1A — Brand, License, Repo Cleanup & Website Reset _(DONE)_

- [x] Select uncontested name **Sqlward** (clear on GitHub, Homebrew Cask, and Google DB search).
- [x] Switch license from `AGPL-3.0-only` → **MIT** (`Copyright (c) 2026 Rudresh Narwal`), remove CLA wall.
- [x] Delete stale internal sprint logs, specs, site-plan drafts, ~50 MB of old QA screenshots, and ~32 MB of redundant videos/posters/OG copies.
- [x] Authoritative cross-model-validated **Keyed Ward** icon (`1024`/`32`/monochrome `16`), all Tauri icons (`.icns`, `.ico`, PNGs), non-clipped `og-sqlward.png` (`1280×640`) & `og.png` (`1200×630`) with exact `8 + 35 = 43` labeled engine chips.
- [x] Write authoritative [GTM.md](GTM.md), [ROADMAP.md](ROADMAP.md), [MCP-FIREWALL.md](MCP-FIREWALL.md), [BENCHMARKS.md](BENCHMARKS.md), [docs/brand/README.md](brand/README.md), and new root [README.md](../README.md).
- [x] Overhaul `website/` to **Sqlward** unified neutral theme (`#0F1115` / `#FFFFFF` + matte `#3DBFB0` / `#0B7480` + `--ok/--warn/--danger`), truthful 17-of-43 MCP copy, honest `firewall-simulator` (shipped vs `v0.9` roadmap preview), labeled engine chips, and updated `llms.txt` / SEO validation.

---

## Phase 1B — Atomic Codebase Rename & Parallel Installer Merge _(CODE DONE — ORG RENAME MANUAL)_

- [x] Docker Linux (`.deb`, `.rpm`, `.AppImage`) & Windows (`.exe` NSIS) packaging merged via PR `#58` (`feat/windows-linux-installers`, `docs/PACKAGING.md`).
- [x] Finish testing & merge `feat/windows-linux-installers` cleanly (`a4bf557`).
- [ ] Rename GitHub org & repo: `Table-IQ/Table-IQ` → **`sqlward/sqlward`** *(manual GitHub Web UI action)*.
- [x] Atomically rename Cargo package (`sqlward` / `sqlward_lib`), npm package (`sqlward`), Tauri bundle ID (`dev.sqlward.app`), installer license (`MIT`), MCP server key (`sqlward`), packaging workflows, and brand asset filenames (`src/assets/brand/sqlward-*`).
- [x] Add non-destructive config dir migration (`ai.rhobots.tableiq` → `dev.sqlward.app`), 3-tier Keychain fallback chain (`dev.sqlward.app` → `tableiq.ideolyst.com` → `ai.rhobots.tableiq`), and `sqlward-theme` / `tableiq-theme` fallback so existing preview users keep saved connections, passwords, plugins, and theme seamlessly.
- [x] Update `README.md`, `updates.rs`, `updates.ts`, and `MainShell.tsx` issue/release links to `sqlward/sqlward` *(keep `website/lib/site.ts` `SITE` on `tableiq.ideolyst.com` until `sqlward.dev` DNS is wired in Phase 5)*.

---

## Phase 2 — UX, DX & Vibe-Coder Polish

- [ ] **1-Click Built-in Playground DB**: seeded local SQLite/DuckDB storefront DB launchable from the cold-start screen in 1 click (zero credentials).
- [ ] **Auto-Detect & One-Click Import**: detect running local Docker DB containers and `.env` `DATABASE_URL`; import connection configs (non-secret metadata) from **TablePlus** (`Connections.plist`) and **DBeaver** (`data-sources.json`).
- [ ] **Layout & Toolbar Declutter**: auto-collapse right Inspector on non-table tabs (or auto-focus contextual AI/Schema); trim default title bar to 6 crisp actions + live **MCP Shield status pill**; fix narrow-window connection pill truncation.
- [ ] **Unified `⌘I` AI Drawer**: replace fragmented AI triggers with one crisp inline/drawer flow and clean auto-named query tabs; add 1-click **"Fix with AI"** directly on SQL errors.
- [ ] **Instant Local File Inspector**: drag-and-drop or double-click `.parquet`, `.csv`, `.json`, `.sqlite`, and `.duckdb` files straight into the Arrow/DuckDB grid with full SQL querying.
- [ ] **Persistent Per-Tab SQL Sessions**: pin a dedicated connection per query tab so `BEGIN`/`COMMIT`/`ROLLBACK`, `SET search_path`, and `CREATE TEMP TABLE` survive across runs, with an explicit transaction indicator.
- [ ] **Rich Cell Drawer & Copy Formats**: formatted JSONB/Markdown/UUID viewer; copy selection as **JSON**, **SQL INSERT**, **CSV**, or **TypeScript interface**.
- [ ] **1-Time Post-Wow GitHub Star Toast**: calm, non-blocking, zero-telemetry local prompt shown at most once after the user's 3rd committed `⌘S` transaction or first blocked MCP write (`[Star on GitHub]` · `[Dismiss]`, stored locally, never repeats; no mascot or in-app survey).

---

## Phase 3 — Unfair AI-Agent Firewall Differentiators

- [ ] **MCP Staged Write Approval Queue**: add a `Staged Approval` mode per shared connection. Agent writes (`propose_write` or staged `run_query`) dry-run/explain and land directly inside the existing **Staged Changes diff bar** with an `Agent Proposal` badge; humans click **Approve (`⌘S`)** or **Reject** and the agent receives the structured verdict.
- [ ] **"Open in SQL Tab"** action directly on every **MCP Activity** row for instant human inspection.
- [ ] **Per-Connection PII Column Redaction**: configurable redaction patterns (defaults: `*password*`, `*secret*`, `*token*`, `*ssn*`, `email`, `phone` + custom globs/regex) enforced in Rust *before* rows serialize to MCP responses; display `"N cols masked"` badges in **MCP Activity**.
- [ ] **1-Click Agent Setup & Live "Test Guard"**: one-click copy/install snippets for **Claude Code (`claude mcp add`)**, **Cursor**, **Codex**, **Windsurf**, and **Zed**, plus a **"Test Guard"** button that fires a harmless blocked attack probe so users watch the firewall catch it live.
- [ ] **CI Volatile-Function Audit**: enumerate Postgres `pg_proc WHERE provolatile = 'v'` and SQL Server `sp_%`/`xp_%` in CI against the guard denylist/reviewed allowlist so server upgrades cannot sneak in unreviewed side effects.

---

## Phase 4 — Proof Artifacts & Benchmarks

- [ ] Populate [BENCHMARKS.md](BENCHMARKS.md) with reproducible scripts (`bench/`) comparing **Sqlward** vs DBeaver, TablePlus, Beekeeper Studio, and Tabularis (Cold Start, Idle RAM, 20M-row Postgres open, Scroll FPS); embed SVG charts directly in `README.md` and `website/`.
- [ ] Extract `src-tauri/tests/{guard_suite,mongo_guard,redis_guard}.rs` payloads into standalone open-source repo **`sqlward/mcp-guard-bench`** and publish the comparative DB MCP server security scorecard.

---

## Phase 5 — Signed Cross-Platform `v0.9.0` & Package Managers

- [ ] Configure **Access Labs Private Limited** Apple Developer ID signing & notarization secrets in `.github/workflows/release.yml` and ship Universal macOS (`arm64` + `x86_64`) build.
- [ ] Verify Windows (NSIS/MSI) and Linux (AppImage/deb) installers from the same `v0.9.0` release tag.
- [ ] Launch **`sqlward/homebrew-tap`** (`brew install --cask sqlward/tap/sqlward`) + Winget manifest + automated release updates.
- [ ] **Short-Form Proof Clips (<15s)**: re-capture 1 crisp `<15s` (`<3.5 MB`) hero GIF (`docs/brand/sqlward-demo.gif`) for `README.md` on signed `v0.9.0`, plus **4 focused 5–12s silent MP4/WebM micro-clips** (frame-1 dark UI, zero intro logo: 20M-row Arrow scroll, live MCP `WITH DELETE` block, `⌘S` Staged Agent Approval, multi-DB + `.parquet` drag-drop) for `website/` (`<video autoplay loop muted playsinline>`), GitHub Releases, and Wave 1–3 X/Reddit/HN posts (never commit multiple heavy GIFs to git).
- [ ] Point `sqlward.dev` DNS to Cloudflare Workers and update `SITE` canonical URLs across `website/`.

---

## Phase 6 — 3-Wave Launch & Compounding

- [x] Close stale platform verification issues (`#48`, `#49`, `#50`), enable GitHub Discussions, and update repo description + 14 topics.
- [ ] Add 5 scoped `good first issue` tickets and upload `docs/brand/og-sqlward.png` as custom GitHub Social Preview after org/repo rename.
- [ ] **Wave 1**: `sqlward/mcp-guard-bench` security research post (HN, `r/PostgreSQL`, `r/ClaudeCode`, `r/mcp`, `r/netsec`, `r/rust`).
- [ ] **Wave 2**: Rust + Apache Arrow IPC 20M-row benchmark deep-dive (`r/rust`, `r/PostgreSQL`, `r/Database`, Lobste.rs, X).
- [ ] **Wave 3**: `Show HN` for `v0.9.0` + `r/macapps`, `r/selfhosted`, `r/opensource`, `r/LocalLLaMA` + directories (`awesome-mcp-servers`, `awesome-rust`, `awesome-tauri`, Smithery, Glama, AlternativeTo, OpenAlternative).
