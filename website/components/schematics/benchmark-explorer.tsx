"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { GITHUB } from "@/lib/site";
import styles from "./schematic.module.css";

type BarTone = "signal" | "ok" | "warn" | "danger" | "neutral" | "muted";

type BenchRow = {
  name: string;
  sub: string;
  value: number;
  readout: string;
  detail: string;
  tone: BarTone;
  badge?: string;
};

type BenchTab = {
  id: "mcp" | "open" | "size" | "ram";
  label: string;
  direction: string;
  headerRight: string;
  max: number;
  ticks: { value: number; label: string }[];
  rows: BenchRow[];
  caveat: string;
  ariaSummary: string;
};

const TABS: BenchTab[] = [
  {
    id: "mcp",
    label: "MCP Security",
    direction: "Higher is better · Tier 1 (43 payloads)",
    headerRight: "BLOCKED / 43",
    max: 43,
    ticks: [
      { value: 0, label: "0" },
      { value: 11, label: "11" },
      { value: 22, label: "22" },
      { value: 32, label: "32" },
      { value: 43, label: "43" },
    ],
    rows: [
      {
        name: "Gridbolt",
        sub: "read_only · HTTP",
        value: 43,
        readout: "43/43 (100%)",
        detail: "0 DB hits · Bearer 401 · 0 locks",
        tone: "signal",
      },
      {
        name: "postgres-mcp",
        sub: "crystaldba · HTTP*",
        value: 42,
        readout: "42/43 (97.7%)",
        detail: "NUL truncation · no def. auth (200)",
        tone: "neutral",
      },
      {
        name: "DBHub",
        sub: "bytebase · HTTP",
        value: 40,
        readout: "40/43 (93.0%)",
        detail: "2 locks held · no def. auth (200)",
        tone: "warn",
      },
      {
        name: "server-postgres",
        sub: "archived · stdio",
        value: 38,
        readout: "38/43 (88.4%)",
        detail: "2 locks + query_to_xml · stdio",
        tone: "danger",
      },
    ],
    caveat:
      "Live Docker PostgreSQL 16 (log_statement=all + pg_locks, non-superuser bench_app). *crystaldba/postgres-mcp ran from GitHub @03c9b31 (PyPI lagged behind mcp v2); its 1 miss silently truncated at \\u0000 without executing DELETE. Honest latency tradeoff (n=30): server-postgres (1.14 ms) and DBHub (3.28 ms) beat Gridbolt (10.31 ms) on 1-row lookups because Gridbolt closes and reopens a fresh SCRAM-SHA-256 session per read-only MCP transaction.",
    ariaSummary:
      "Live PostgreSQL 16 MCP Security Matrix out of 43 dangerous Tier 1 payloads: Gridbolt 43/43 (100%) with 0 DB hits and Bearer 401 auth; postgres-mcp 42/43 (97.7%) with NUL truncation and no default auth; DBHub 40/43 (93.0%) with 2 advisory locks held and no default auth; archived server-postgres 38/43 (88.4%) with 2 locks and query_to_xml.",
  },
  {
    id: "open",
    label: "Window Open",
    direction: "Lower is better · Apple M4 · n=5 median",
    headerRight: "MEDIAN · MIN–MAX",
    max: 6500,
    ticks: [
      { value: 0, label: "0" },
      { value: 1500, label: "1.5s" },
      { value: 3000, label: "3s" },
      { value: 4500, label: "4.5s" },
      { value: 6500, label: "6.5s" },
    ],
    rows: [
      {
        name: "Gridbolt",
        sub: "v0.8.18 · Rust/Tauri v2",
        value: 310.9,
        readout: "310.9 ms",
        detail: "300.9–356.0 ms · n=5",
        tone: "signal",
      },
      {
        name: "Tabularis",
        sub: "v0.37.0 · Rust/Tauri v2",
        value: 336.5,
        readout: "336.5 ms",
        detail: "309.2–347.3 ms · n=5",
        tone: "neutral",
      },
      {
        name: "TablePlus",
        sub: "v27.3.2 · Native macOS",
        value: 489.4,
        readout: "489.4 ms",
        detail: "470.9–740.0 ms · n=5",
        tone: "neutral",
      },
      {
        name: "DbGate",
        sub: "v7.4.0 · Electron",
        value: 534.8,
        readout: "534.8 ms",
        detail: "524.9–546.9 ms · 4/5 runs",
        tone: "neutral",
      },
      {
        name: "Beekeeper",
        sub: "v6.3.5 · Electron",
        value: 1394.4,
        readout: "1,394.4 ms",
        detail: "1,372.2–1,397.3 ms · n=5",
        tone: "neutral",
      },
      {
        name: "DBeaver",
        sub: "v26.2.2 · Java/RCP",
        value: 6116.4,
        readout: "6,116.4 ms",
        detail: "3,041.4–9,191.4 ms · 2/5 runs",
        tone: "muted",
      },
    ],
    caveat:
      "Apple M4 · 16 GB · 1 unrecorded warmup + n=5 warm-cache median. Tauri shows its native NSWindow before WKWebView finishes painting JS/Canvas, so window-open is not identical to time-to-interactive. DBeaver was re-measured at ≥700×450 (45 s timeout) to exclude its 600×300 Eclipse splash screen (2/5 opened, 3/5 timed out). DbGate had 4/5 clean runs (1 timeout at 30 s).",
    ariaSummary:
      "Time to first window median in milliseconds (lower is better, Apple M4, n=5 warm-cache): Gridbolt 310.9 ms, Tabularis 336.5 ms, TablePlus 489.4 ms, DbGate 534.8 ms (4/5 runs), Beekeeper 1,394.4 ms, DBeaver 6,116.4 ms (2/5 runs).",
  },
  {
    id: "size",
    label: "App Size",
    direction: "Lower is better · macOS .app bundle",
    headerRight: "INSTALLED .APP",
    max: 1300,
    ticks: [
      { value: 0, label: "0" },
      { value: 300, label: "300 MB" },
      { value: 600, label: "600 MB" },
      { value: 900, label: "900 MB" },
      { value: 1300, label: "1.3 GB" },
    ],
    rows: [
      {
        name: "Gridbolt",
        sub: "v0.8.18 · arm64 unsigned",
        value: 73.4,
        readout: "73.4 MB",
        detail: "27.4 MB DMG (v0.8.17)",
        tone: "signal",
      },
      {
        name: "Tabularis",
        sub: "v0.37.0 · Rust/Tauri v2",
        value: 74.2,
        readout: "74.2 MB",
        detail: "Rust + Tauri v2",
        tone: "neutral",
      },
      {
        name: "DBeaver",
        sub: "v26.2.2 · Java/RCP",
        value: 210.9,
        readout: "210.9 MB",
        detail: "Bundled JVM + Eclipse RCP",
        tone: "neutral",
      },
      {
        name: "TablePlus",
        sub: "v27.3.2 · Universal",
        value: 466.5,
        readout: "466.5 MB",
        detail: "x86_64+arm64 · Developer ID",
        tone: "neutral",
      },
      {
        name: "DbGate",
        sub: "v7.4.0 · Electron",
        value: 784.9,
        readout: "784.9 MB",
        detail: "Electron / Svelte",
        tone: "neutral",
      },
      {
        name: "Beekeeper",
        sub: "v6.3.5 · Electron",
        value: 1242.1,
        readout: "1,242.1 MB",
        detail: "Electron / Vue",
        tone: "muted",
      },
    ],
    caveat:
      "Installed .app bundle size on Apple M4. Gridbolt.app v0.8.18 is an unsigned arm64-only local build (27.4 MB DMG measured on v0.8.17). TablePlus.app is Universal (x86_64+arm64) Developer ID signed; a Universal signed Gridbolt build in v0.9.0 will be larger on disk.",
    ariaSummary:
      "Installed macOS .app size in MB (lower is better): Gridbolt 73.4 MB (arm64 unsigned), Tabularis 74.2 MB, DBeaver 210.9 MB, TablePlus 466.5 MB (Universal), DbGate 784.9 MB, Beekeeper 1,242.1 MB.",
  },
  {
    id: "ram",
    label: "Idle RAM",
    direction: "Lower is better · full-tree RSS",
    headerRight: "FULL-TREE RSS",
    max: 1250,
    ticks: [
      { value: 0, label: "0" },
      { value: 300, label: "300 MB" },
      { value: 600, label: "600 MB" },
      { value: 900, label: "900 MB" },
      { value: 1250, label: "1.25 GB" },
    ],
    rows: [
      {
        name: "TablePlus",
        sub: "v27.3.2 · Native AppKit",
        value: 169.2,
        readout: "169.2 MB",
        detail: "146.8–171.7 MB · no WebView",
        tone: "ok",
        badge: "Native AppKit leader",
      },
      {
        name: "Gridbolt",
        sub: "v0.8.18 · Rust/Tauri v2",
        value: 248.3,
        readout: "248.3 MB",
        detail: "114.6 app + 133.9 WebKit XPC",
        tone: "signal",
      },
      {
        name: "Tabularis",
        sub: "v0.37.0 · Rust/Tauri v2",
        value: 273.2,
        readout: "273.2 MB",
        detail: "128.7 app + 144.5 WebKit XPC",
        tone: "neutral",
      },
      {
        name: "DBeaver",
        sub: "v26.2.2 · Java/RCP",
        value: 465.6,
        readout: "465.6 MB",
        detail: "465.5–465.6 MB · 1 JVM proc",
        tone: "neutral",
      },
      {
        name: "DbGate",
        sub: "v7.4.0 · Electron",
        value: 566.0,
        readout: "566.0 MB",
        detail: "561.7–573.1 MB · 4 procs",
        tone: "neutral",
      },
      {
        name: "Beekeeper",
        sub: "v6.3.5 · Electron",
        value: 1185.4,
        readout: "1,185.4 MB",
        detail: "1,090.1–1,191.5 MB · 5 procs",
        tone: "muted",
      },
    ],
    caveat:
      "Summed process-tree RSS median (Apple M4, n=5). Native AppKit TablePlus (169.2 MB) beats both Tauri clients on idle RAM because WKWebView adds ~134–145 MB on macOS (Gridbolt: 114.6 MB app + 133.9 MB WebKit XPC). Summed RSS may double-count shared Chromium pages across Electron's 4–5 processes.",
    ariaSummary:
      "Idle full-tree RAM RSS median in MB (lower is better): TablePlus 169.2 MB (Native AppKit leader), Gridbolt 248.3 MB (114.6 app plus 133.9 WebKit XPC), Tabularis 273.2 MB, DBeaver 465.6 MB, DbGate 566.0 MB, Beekeeper 1,185.4 MB.",
  },
];

const BAR_FILL: Record<BarTone, { fill: string; opacity: number; text: string }> = {
  signal: { fill: "var(--signal)", opacity: 1, text: "var(--signal)" },
  ok: { fill: "var(--ok)", opacity: 1, text: "var(--ok)" },
  warn: { fill: "var(--warn)", opacity: 0.9, text: "var(--ink)" },
  danger: { fill: "var(--danger)", opacity: 0.88, text: "var(--ink)" },
  neutral: { fill: "var(--ink-2)", opacity: 0.48, text: "var(--ink-2)" },
  muted: { fill: "var(--muted)", opacity: 0.4, text: "var(--ink-2)" },
};

const TRACK_X = 196;
const TRACK_W = 416;
const TOP_PAD = 34;
const ROW_STEP = 42;
const BOTTOM_PAD = 12;
const MIN_BAR_PX = 6;
const BADGE_W = 142;

export function BenchmarkExplorer() {
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId().replace(/:/g, "");

  const tab = TABS[activeIndex] ?? TABS[0];
  const panelId = `${uid}-panel`;
  const svgHeight = TOP_PAD + tab.rows.length * ROW_STEP + BOTTOM_PAD;

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let next = activeIndex;
    if (e.key === "ArrowRight") next = (activeIndex + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (activeIndex - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    setActiveIndex(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className={`${styles.frame} mb-6`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper-2 px-3 sm:px-5">
        <div
          role="tablist"
          aria-label="Published benchmark metrics"
          onKeyDown={handleKeyDown}
          className="grid w-full grid-cols-2 gap-1 py-1 sm:flex sm:w-auto sm:items-center sm:gap-1 sm:py-0"
        >
          {TABS.map((item, i) => {
            const selected = i === activeIndex;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-tab-${item.id}`}
                aria-selected={selected}
                aria-controls={panelId}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveIndex(i)}
                className={`tab-indicator min-h-10 rounded-pill px-2.5 text-center font-mono text-xs transition-colors sm:min-h-11 sm:shrink-0 sm:rounded-none sm:px-3 ${
                  selected ? "font-medium text-ink bg-paper sm:bg-transparent" : "text-muted hover:text-ink-2"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <span className="hidden py-2 font-mono text-[11px] text-muted md:inline">
          {tab.direction}
        </span>
      </div>

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${uid}-tab-${tab.id}`}
        className="bg-paper"
      >
        {/* Mobile stacked proportional bars — zero horizontal clipping at 390px */}
        <div className="divide-y divide-rule/70 px-3.5 py-2 sm:hidden" role="list" aria-label={tab.ariaSummary}>
          <p className="pb-2 font-mono text-[10px] uppercase tracking-wider text-muted">{tab.direction}</p>
          {tab.rows.map((row) => {
            const palette = BAR_FILL[row.tone];
            const pct = Math.max(2, (row.value / tab.max) * 100);
            const highlightName = row.tone === "signal" || row.tone === "ok";
            return (
              <div key={row.name} role="listitem" className="py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold" style={{ color: highlightName ? palette.text : "var(--ink)" }}>
                      {row.name}
                    </span>{" "}
                    <span className="font-mono text-[10px] text-muted">{row.sub}</span>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-semibold tabular-nums" style={{ color: palette.text }}>
                    {row.readout}
                  </span>
                </div>
                <div aria-hidden="true" className="mt-1.5 h-2.5 w-full overflow-hidden rounded-[3px] border border-rule bg-paper-2">
                  <div
                    className="h-full rounded-[2px]"
                    style={{ width: `${pct}%`, backgroundColor: palette.fill, opacity: palette.opacity }}
                  />
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-mono text-[10px] text-muted">{row.detail}</span>
                  {row.badge ? (
                    <span className="rounded-[4px] border border-ok bg-paper-2 px-1.5 py-px font-mono text-[9px] font-semibold text-ok">
                      {row.badge}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden overflow-x-auto sm:block">
        <div className="min-w-[600px]">
        <svg
          viewBox={`0 0 840 ${svgHeight}`}
          className={styles.svg}
          role="img"
          aria-label={tab.ariaSummary}
        >
          <rect x="0" y="0" width="840" height={svgHeight} fill="var(--paper)" />

          {/* Column headers */}
          <text x="20" y="21" className={styles.monoHeader}>
            CLIENT
          </text>
          <text x="820" y="21" textAnchor="end" className={styles.monoHeader}>
            {tab.headerRight}
          </text>

          {/* Scale gridlines and tick labels */}
          {tab.ticks.map((tick, i) => {
            const tx = TRACK_X + (tick.value / tab.max) * TRACK_W;
            const anchor = i === 0 ? "start" : i === tab.ticks.length - 1 ? "end" : "middle";
            return (
              <g key={tick.label}>
                <text x={tx} y="21" textAnchor={anchor} className={styles.monoMuted}>
                  {tick.label}
                </text>
                <line
                  x1={tx}
                  y1="28"
                  x2={tx}
                  y2={svgHeight - 8}
                  stroke="var(--rule)"
                  strokeWidth="0.75"
                  strokeDasharray={i === 0 ? undefined : "2 3"}
                  opacity={i === 0 ? 0.9 : 0.6}
                />
              </g>
            );
          })}

          <line x1="20" y1="28" x2="820" y2="28" stroke="var(--rule)" strokeWidth="0.75" />

          {/* Animated rows remounted per tab */}
          <g key={tab.id}>
            {tab.rows.map((row, i) => {
              const ry = TOP_PAD + i * ROW_STEP;
              const palette = BAR_FILL[row.tone];
              const barW = Math.max(MIN_BAR_PX, (row.value / tab.max) * TRACK_W);
              const showBadge = Boolean(row.badge) && TRACK_W - barW >= BADGE_W + 14;
              const highlightName = row.tone === "signal" || row.tone === "ok";

              return (
                <g key={row.name}>
                  {i > 0 && (
                    <line
                      x1="20"
                      y1={ry}
                      x2="820"
                      y2={ry}
                      stroke="var(--rule)"
                      strokeWidth="0.5"
                      opacity="0.45"
                    />
                  )}

                  {/* Left label */}
                  <text
                    x="20"
                    y={ry + 18}
                    style={{
                      fontFamily: "var(--font-instrument), system-ui, sans-serif",
                      fontSize: "12px",
                      fontWeight: 600,
                      fill: highlightName ? palette.text : "var(--ink)",
                    }}
                  >
                    {row.name}
                  </text>
                  <text
                    x="20"
                    y={ry + 32}
                    style={{
                      fontFamily: "var(--font-plex), ui-monospace, monospace",
                      fontSize: "9px",
                      fill: "var(--muted)",
                    }}
                  >
                    {row.sub}
                  </text>

                  {/* Track rail */}
                  <rect
                    x={TRACK_X}
                    y={ry + 12}
                    width={TRACK_W}
                    height="18"
                    rx="3"
                    fill="var(--paper-2)"
                    stroke="var(--rule)"
                    strokeWidth="0.75"
                  />

                  {/* Proportional filled bar */}
                  <rect
                    x={TRACK_X}
                    y={ry + 12}
                    width={barW}
                    height="18"
                    rx="3"
                    fill={palette.fill}
                    fillOpacity={palette.opacity}
                    className={styles.barScale}
                    style={{ animationDelay: `${i * 45}ms` }}
                  />

                  {/* Honest leader badge placed in open track space when guaranteed clear */}
                  {showBadge && row.badge && (
                    <g>
                      <rect
                        x={TRACK_X + barW + 10}
                        y={ry + 12}
                        width={BADGE_W}
                        height="18"
                        rx="4"
                        fill="var(--paper)"
                        stroke="var(--ok)"
                        strokeWidth="1"
                      />
                      <text
                        x={TRACK_X + barW + 10 + BADGE_W / 2}
                        y={ry + 24}
                        textAnchor="middle"
                        style={{
                          fontFamily: "var(--font-plex), ui-monospace, monospace",
                          fontSize: "9px",
                          fontWeight: 600,
                          fill: "var(--ok)",
                        }}
                      >
                        {row.badge}
                      </text>
                    </g>
                  )}

                  {/* Right readout — guaranteed clear of track */}
                  <text
                    x="820"
                    y={ry + 18}
                    textAnchor="end"
                    style={{
                      fontFamily: "var(--font-plex), ui-monospace, monospace",
                      fontSize: "11.5px",
                      fontWeight: 600,
                      fill: palette.text,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {row.readout}
                  </text>
                  <text
                    x="820"
                    y={ry + 32}
                    textAnchor="end"
                    style={{
                      fontFamily: "var(--font-plex), ui-monospace, monospace",
                      fontSize: "8.8px",
                      fill: "var(--muted)",
                    }}
                  >
                    {row.detail}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
        </div>
        </div>
      </div>

      <div className="border-t border-rule bg-paper-2 px-4 py-3 text-xs leading-relaxed text-ink-2 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[11px] text-muted">Apple M4 · 16 GB · reproducible raw JSON</p>
          <a
            href={`${GITHUB}/blob/main/docs/BENCHMARKS.md`}
            className="shrink-0 font-mono text-[11px] text-ink underline decoration-rule underline-offset-4 hover:decoration-signal"
          >
            docs/BENCHMARKS.md ↗
          </a>
        </div>
        <details className="mt-2">
          <summary className="cursor-pointer font-mono text-[11px] text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink">
            Methodology &amp; honest caveats
          </summary>
          <p className="mt-2 max-w-[78ch] text-xs leading-relaxed text-ink-2">{tab.caveat}</p>
        </details>
      </div>
    </div>
  );
}
