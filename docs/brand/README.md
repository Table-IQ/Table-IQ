# Gridbolt Brand Ideology & Identity Guide

Authoritative identity specification for **Gridbolt** — selected via blinded multi-model bakeoff (Gemini Neon + Claude Opus proposers, live registry/WHOIS/RDAP verification, Gemini Neon XHigh blind judge).

## 1. Brand Thesis: Grid + Bolt (Fail-Closed Speed Across 43 Engines)

Old `TableIQ` ("Witness Q") collided with `tableiq.io`, and pre-launch candidate `Sqlward` collided with an existing Rust SQL-guardrail/MCP project (`shygoly/sqlward`, which already owned `npm install sqlward` and `claude mcp add sqlward`). **Gridbolt** unifies both halves of the product cleanly across all 43 SQL, NoSQL, KV, and vector engines: **Grid** (one native Apache Arrow data-grid workbench for your whole stack) and **Bolt** (a fail-closed *deadbolt* MCP firewall plus 311 ms cold-start / 1.21 µs *lightning* Rust speed).

> **Gridbolt is a native desktop workbench for the databases a team actually runs.** PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB and Redis are supported natively, and 26 Postgres/MySQL-compatible products plus 10 read-only HTTP search, analytics and vector engines sit in the same window. Its local MCP server lets coding agents query **only** the connections you explicitly share. Every request passes a Rust guard written for that protocol. Reads run inside engine-native read-only transactions where supported, writes stay off until enabled, and anything the guard does not recognise is refused rather than guessed. Human grid edits stage as a diff and commit atomically on `⌘S`. We publish what each engine can and cannot do — including the ones that fail.

- **Name resolution:** **`Gridbolt`** (`gridbolt.dev`, `github.com/gridbolt/gridbolt`, `brew install --cask gridbolt`) stays completely engine-agnostic — never boxing out MongoDB, Redis, Elasticsearch, Qdrant, or ClickHouse. Pair the name with the concise category line **multi-database workbench & AI-agent firewall**.

## 2. Icon System: "Bolted G" (3 Optical Masters)

The previous glowing cyan shield icon read like a VPN/antivirus app, and the interim `Sqlward` Keyed Ward icon formed a blocky `S` silhouette. **Bolted G** (scored **95/100** in a blinded multi-model visual bakeoff) builds an unmistakable modular **`G`** from four titanium/ink grid rails with an open upper-right throat, locked by a beveled **Arc Cyan** L-bolt crossbar and lower-right leg.

**Three optical masters (never scale one file blindly across sizes):**

| Master | File | Grid & Spec |
| --- | --- | --- |
| **1024 px macOS / app tile** | `src/assets/brand/icon-tile.svg` → `icon-1024.png` | `824×824` Apple HIG squircle (`rx=185`) with `#1B212C` → `#0B0E13` vertical depth, whisper-quiet micro-grid hairlines, crisp top rim, machined titanium rails, and Arc Cyan L-bolt (`#7CEEFF` → `#2FD4F5` → `#0DA7CE`). |
| **32 px UI mark** | `src/assets/brand/glyph.svg`, `gridbolt-mark-{white,ink}.svg` | Borderless `32×32` integer grid (`2px` kerfs, zero outer box stroke on light): `#E6EEF8` + `#2FD4F5` (dark) / `#202124` + `#006E8C` (light). |
| **16 px favicon** | `website/public/favicon.svg` | Pixel-aligned `16×16` optical master (`1px` margin, `2px` rails, `1px` modular kerfs) on `#0F1115` `rx=3` tile with `#2FD4F5` L-bolt. |

**Strict usage rules:**
- **The bolt never changes color** for runtime state. Live firewall status belongs in the app titlebar MCP pill (`--ok` / `--warn` / `--danger`), never by turning the logo red.
- **Wordmark:** Single-ink monochrome **`Gridbolt`** (`Instrument Sans` 600, tracking `-0.03em`). No two-tone `Grid`/`bolt` split.
- Minimum mark size: `16 px` (`favicon.svg`). Minimum horizontal lockup width: `96 px`. Clear space: `¼` mark height.

## 3. Theme & Color System (App-Matched Neutrals + Arc Cyan)

**Rule 0:** Desktop app tokens in `src/index.css` stay untouched. Marketing, OG cards, and docs align to the app's neutral grounds and **reuse** the app's exact `--ok / --warn / --danger` values:

| Token | Light Mode | Dark Mode | WCAG & Rule |
| --- | --- | --- | --- |
| `--bg` | `#FFFFFF` | `#0F1115` | Exact desktop grid ground (no blue wash, no navy fog) |
| `--surface` | `#F5F5F5` | `#161A21` | Cards, code blocks, dark engine chips |
| `--border` | `#D2D3D6` | `#2A303A` | `1px` hairline rules |
| `--text` | `#202124` (16.1:1) | `#E6EEF8` (16.15:1) | Headlines, body, monochrome primary CTAs |
| `--text-2` | `#45484D` (9.18:1) | `#B1C0D2` (10.2:1) | Secondary text, captions, metadata |
| `--brand` | `#006E8C` (5.82:1 AA) | `#2FD4F5` (10.67:1 AAA) | **Arc Cyan** — icon bolt, hero benchmark bars & restrained micro-accents. Cleanly retired Ward Teal. |
| `--ok / --warn / --danger` | `#047857 / #9A5408 / #B91C1C` | `#34D399 / #FBBF24 / #F87171` | Firewall `ALLOWED` / `STAGED / PREVIEW` / `BLOCKED` |
| AI Violet | `#7C3AED` | `#A78BFA` | **Strictly in-app BYOK AI only** — never on logo or marketing |

Radii: `4px` (`pill` / `<kbd>`), `6px` (`md` / chips / inner frame), `10px` (`card` / outer frame).

## 4. Typography & Voice

- **In-app:** native OS fonts (`SF Pro` / `SF Mono`), `12px` chrome, `12.5px` / `24px` monospace grid rows. Never `700` in chrome.
- **Marketing & OG:** `Instrument Sans` (`400`/`500`/`600`) + `IBM Plex Mono` (`400`/`500`, `tabular-nums`).
- **Voice:**
  - Specific and verifiable (`26.1 MiB / 27.4 MB Apple Silicon DMG`, `17 of 43 engines MCP-guarded today`, `20M-row Postgres scale fixture`).
  - Zero hype or invented benchmarks (no `~0 ms`, no `0.5s recognition`, no unshipped features disguised as live).

## 5. Active Assets

- `src/assets/brand/` — Gridbolt SVG masters & `icon-1024.png`
- `src-tauri/icons/` — macOS `.icns`, Windows `.ico`, and desktop PNG set
- `docs/brand/og-gridbolt.png` — `1280×640` GitHub social preview & README banner (8 labeled engine chips + `+35 more` = `43`)
- `website/public/img/og.png` — `1200×630` web OpenGraph card
- `website/public/img/brand/` — `gridbolt-*.svg` and `app-icon.png`
- `website/public/favicon.svg` — `16px` monochrome optical master
