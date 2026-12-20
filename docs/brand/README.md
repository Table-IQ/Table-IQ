# Sqlward Brand Ideology & Identity Guide

Authoritative identity specification for **Sqlward** — refined via cross-model critique (Gemini Neon XHigh proposer + Claude Opus independent evaluator).

## 1. Brand Thesis: From Passive Observer to Fail-Closed Boundary

Old `TableIQ` ("Witness Q") was a passive observability metaphor (*"see every query"*). **Sqlward** replaces that with **explicit consent and fail-closed boundaries**. In locksmithing, a **ward** is the physical ridge inside a lock that admits only a matching key and mechanically rejects everything else.

> **Sqlward is a native desktop workbench for the databases a team actually runs.** PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB and Redis are supported natively, and 26 Postgres/MySQL-compatible products plus 10 read-only HTTP search, analytics and vector engines sit in the same window. Its local MCP server lets coding agents query **only** the connections you explicitly share. Every request passes a Rust guard written for that protocol. Reads run inside engine-native read-only transactions where supported, writes stay off until enabled, and anything the guard does not recognise is refused rather than guessed. Human grid edits stage as a diff and commit atomically on `⌘S`. We publish what each engine can and cannot do — including the ones that fail.

- **Name resolution:** Keep **`Sqlward`** as a crisp proper noun (just as `TablePlus` ships MongoDB and Redis). 31 of 43 supported targets speak SQL or a SQL dialect, and SQL is where the hardest agent bypasses live. Always pair the name with the honest category line **multi-database workbench & AI-agent firewall** — never call MongoDB or Redis "SQL."

## 2. Icon System: "The Keyed Ward"

The previous glowing cyan shield icon was rejected because it reads like a VPN/antivirus app and collapses at 16 px. **The Keyed Ward** is a single unified geometric form on a `12×12` integer grid: two 180°-symmetric opposing lock-wards forming a sharp **`S` + 3 tabular data strata**, framing a sharp square **Ward Teal** center bolt.

**Three optical masters (never scale one file blindly across sizes):**

| Master | File | Grid & Spec |
| --- | --- | --- |
| **1024 px macOS / app tile** | `src/assets/brand/icon-tile.svg` → `icon-1024.png` | `824×824` squircle (`rx=185`) on flat `#0F1115`, single `2px` top specular hairline (`9%` white), zero radial glow, zero cyber grid. `1u = 46px` (`#E6EEF8`), sharp square bolt (`rx=0.13u`, `#3DBFB0`). |
| **32 px UI mark** | `src/assets/brand/glyph.svg`, `tableiq-mark-{white,ink}.svg` | `16×16` viewBox with `2px` inset (`1u = 1px`), sharp `rx=0` bolt (`#3DBFB0` dark / `#0B7480` light). |
| **16 px favicon** | `website/public/favicon.svg` | **Monochrome solid middle bar** (no `1px` gaps that blur into a muddy `5` at `1×`), `#E6EEF8` on `#0F1115` `rx=3` tile. |

**Strict usage rules:**
- **The bolt never changes color** for runtime state. Live firewall status belongs in the app titlebar MCP pill (`--ok` / `--warn` / `--danger`), never by turning the logo red.
- **Wordmark:** Single-ink monochrome **`Sqlward`** (`Instrument Sans` 600, tracking `-0.03em`). No two-tone `Sql`/`ward` split.
- Minimum mark size: `16 px` (`favicon.svg`). Minimum horizontal lockup width: `96 px`. Clear space: `¼` mark height.

## 3. Theme & Color System (App-Matched Neutrals + Non-Stock Ward Teal)

**Rule 0:** Desktop app tokens in `src/index.css` stay untouched. Marketing, OG cards, and docs align to the app's neutral grounds and **reuse** the app's exact `--ok / --warn / --danger` values:

| Token | Light Mode | Dark Mode | WCAG & Rule |
| --- | --- | --- | --- |
| `--bg` | `#FFFFFF` | `#0F1115` | Exact desktop grid ground (no blue wash, no navy fog) |
| `--surface` | `#F5F5F5` | `#161A21` | Cards, code blocks, dark engine chips |
| `--border` | `#D2D3D6` | `#2A303A` | `1px` hairline rules |
| `--text` | `#202124` (16.1:1) | `#E6EEF8` (16.15:1) | Headlines, body, monochrome primary CTAs |
| `--text-2` | `#45484D` (9.18:1) | `#B1C0D2` (10.2:1) | Secondary text, captions, metadata |
| `--brand` | `#0B7480` (5.49:1) | `#3DBFB0` (8.35:1) | **Icon bolt + max 1 micro-accent per viewport.** Never CTA buttons, never body links. |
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

- `src/assets/brand/` — Keyed Ward SVG masters & `icon-1024.png`
- `src-tauri/icons/` — macOS `.icns`, Windows `.ico`, and desktop PNG set
- `docs/brand/og-sqlward.png` — `1280×640` GitHub social preview & README banner (8 labeled engine chips + `+35 more` = `43`)
- `website/public/img/og.png` — `1200×630` web OpenGraph card
- `website/public/img/brand/` — `sqlward-*.svg` and `app-icon.png`
- `website/public/favicon.svg` — `16px` monochrome optical master
