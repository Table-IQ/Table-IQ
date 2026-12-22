"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { GITHUB } from "@/lib/site";
import styles from "./schematic.module.css";
import { AmbientPauseButton, useAmbientMotion } from "./use-ambient-motion";

type EngineBench = {
  id: "pg" | "sqlite" | "duckdb";
  tabLabel: string;
  engineTitle: string;
  engineSub: string;
  driverSub: string;
  prepLabel: string;
  raceTag: string;
  keysetLabel: string;
  offsetLabel: string;
  keysetMs: number;
  offsetMs: number;
  speedup: string;
  badgeWidth: number;
  note: string;
};

const ENGINES: EngineBench[] = [
  {
    id: "pg",
    tabLabel: "PostgreSQL 20M",
    engineTitle: "PostgreSQL 16",
    engineSub: "20M rows · 4 partitions",
    driverSub: "sqlx · PgDriver",
    prepLabel: "catalog estimate 0.53 ms · first page 0.66 ms (id=0)",
    raceTag: "PG 16 · 20M ROWS",
    keysetLabel: "Keyset @ 10M (n=20)",
    offsetLabel: "OFFSET @ 1M (n=5)",
    keysetMs: 0.70,
    offsetMs: 40.63,
    speedup: "58× faster (at 10× depth)",
    badgeWidth: 176,
    note: "OFFSET capped at 1M rows (n=5) while Keyset runs at 10M depth (n=20). docker/postgres/big.sql · open_window_filtered → StreamWriter.",
  },
  {
    id: "sqlite",
    tabLabel: "SQLite 1M",
    engineTitle: "SQLite",
    engineSub: "1M rows · 54.4 MB DB",
    driverSub: "rusqlite · SqliteDriver",
    prepLabel: "connect + introspect 0.14 ms · first page 0.57 ms (id=1)",
    raceTag: "SQLITE · 1M ROWS",
    keysetLabel: "Keyset @ 900k (n=20)",
    offsetLabel: "OFFSET @ 900k (n=20)",
    keysetMs: 0.56,
    offsetMs: 10.43,
    speedup: "18.6× faster",
    badgeWidth: 106,
    note: "Real Rust SqliteDriver against 54.4 MB local file (1M rows). Exact row counts and row IDs asserted on every trial.",
  },
  {
    id: "duckdb",
    tabLabel: "DuckDB 1M",
    engineTitle: "DuckDB",
    engineSub: "1M rows · 11.0 MB DB",
    driverSub: "duckdb · DuckDriver",
    prepLabel: "connect + introspect 6.73 ms · first page 0.83 ms (id=1)",
    raceTag: "DUCKDB · 1M ROWS",
    keysetLabel: "Keyset @ 900k (n=20)",
    offsetLabel: "OFFSET @ 900k (n=20)",
    keysetMs: 0.81,
    offsetMs: 147.81,
    speedup: "182.5× faster",
    badgeWidth: 114,
    note: "Real Rust DuckDriver against 11.0 MB local file (1M rows). Exact row counts and row IDs asserted on every trial.",
  },
];

const BOX_X = [35, 209, 383, 557, 731] as const;
const BOX_W = 154;
const BOX_Y = 44;
const BOX_H = 68;
const CONDUIT_Y = BOX_Y + BOX_H / 2;
const TRACK_X = 216;
const TRACK_W = 534;
const MIN_BAR_PX = 6;

export function ArrowPipelineSvg() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId().replace(/:/g, "");

  useAmbientMotion(rootRef, paused);

  const engine = ENGINES[activeIndex] ?? ENGINES[0];
  const arrowId = `${uid}-arrow`;
  const dotsId = `${uid}-dots`;
  const tablistId = `${uid}-tablist`;
  const panelId = `${uid}-panel`;

  const stages = [
    { step: "01", title: engine.engineTitle, sub: engine.engineSub, active: false, pulse: false, ok: false },
    { step: "02", title: "Native Rust Driver", sub: engine.driverSub, active: false, pulse: false, ok: false },
    { step: "03", title: "Arrow RecordBatch", sub: "Zero-JSON columnar", active: true, pulse: true, ok: false },
    { step: "04", title: "Raw Tauri IPC", sub: "95.75 µs slice", active: false, pulse: false, ok: false },
    { step: "05", title: "Canvas Grid", sub: "60 FPS · keyset", active: false, pulse: true, ok: true },
  ];

  const keysetW = Math.max(MIN_BAR_PX, (engine.keysetMs / engine.offsetMs) * TRACK_W);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    let next = activeIndex;
    if (e.key === "ArrowRight") next = (activeIndex + 1) % ENGINES.length;
    else if (e.key === "ArrowLeft") next = (activeIndex - 1 + ENGINES.length) % ENGINES.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = ENGINES.length - 1;
    else return;
    e.preventDefault();
    setActiveIndex(next);
    tabRefs.current[next]?.focus();
  };

  const ariaLabel = `Gridbolt Arrow pipeline for ${engine.engineTitle} (${engine.engineSub}): ${engine.driverSub} streams Arrow RecordBatches over raw Tauri IPC (95.75 µs slice for 100 columns by 300 rows) to a 60 FPS canvas grid. ${engine.keysetLabel} median is ${engine.keysetMs.toFixed(2)} ms versus ${engine.offsetLabel} median ${engine.offsetMs.toFixed(2)} ms, ${engine.speedup}.`;

  return (
    <div ref={rootRef} className={styles.frame}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper-2 px-3 sm:px-5">
        <div
          id={tablistId}
          role="tablist"
          aria-label="Database engine pipeline benchmark"
          onKeyDown={handleKeyDown}
          className="flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap"
        >
          {ENGINES.map((item, i) => {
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
                className={`tab-indicator min-h-11 shrink-0 px-3 font-mono text-xs transition-colors ${
                  selected ? "font-medium text-ink" : "text-muted hover:text-ink-2"
                }`}
              >
                {item.tabLabel}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-3 py-1.5">
          <span className="hidden font-mono text-[11px] text-muted md:inline">
            No Electron · No JVM · No JSON tax
          </span>
          <AmbientPauseButton
            paused={paused}
            onToggle={() => setPaused((p) => !p)}
            label="Arrow pipeline"
          />
        </div>
      </div>

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${uid}-tab-${engine.id}`}
        className="overflow-x-auto bg-paper"
      >
        <div className="border-b border-rule px-4 py-1.5 font-mono text-[11px] text-muted sm:hidden">
          Swipe pipeline →
        </div>
        <div className="min-w-[640px]">
        <svg
          viewBox="0 0 920 256"
          className={styles.svg}
          role="img"
          aria-label={ariaLabel}
        >
          <defs>
            <marker
              id={arrowId}
              viewBox="0 0 6 6"
              refX="5"
              refY="3"
              markerWidth="5.5"
              markerHeight="5.5"
              orient="auto"
            >
              <path d="M 0 0.5 L 5.5 3 L 0 5.5 Z" fill="var(--signal)" />
            </marker>
            <pattern
              id={dotsId}
              width="16"
              height="16"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="8" cy="8" r="0.7" fill="var(--rule)" opacity="0.5" />
            </pattern>
          </defs>

          <rect x="0" y="0" width="920" height="256" fill="var(--paper)" />

          {/* Top schematic band */}
          <rect x="16" y="14" width="888" height="114" rx="8" className={styles.perimeter} />
          <rect x="16" y="14" width="888" height="114" rx="8" fill={`url(#${dotsId})`} />

          <text x="30" y="31" className={styles.monoHeader}>
            ZERO-JSON COLUMNAR PATH
          </text>
          <text x="890" y="31" textAnchor="end" className={styles.monoMuted}>
            {engine.prepLabel}
          </text>

          {/* Animated conduits + traveling packets */}
          {BOX_X.slice(0, -1).map((bx, i) => {
            const x1 = bx + BOX_W;
            const x2 = BOX_X[i + 1];
            const d = `M ${x1} ${CONDUIT_Y} L ${x2 - 2} ${CONDUIT_Y}`;
            return (
              <g key={`conduit-${i}`}>
                <path
                  d={d}
                  className={styles.routeBase}
                  markerEnd={`url(#${arrowId})`}
                />
                <path d={d} className={styles.flowLine} />
                <circle
                  r="2.8"
                  fill="var(--signal)"
                  className={`${styles.travelDot} ${styles.travelDotFast}`}
                  style={{
                    offsetPath: `path("M ${x1} ${CONDUIT_Y} L ${x2 - 3} ${CONDUIT_Y}")`,
                    animationDelay: `${i * 0.35}s`,
                  }}
                />
              </g>
            );
          })}

          {/* Five pipeline stage nodes */}
          {stages.map((stage, i) => {
            const bx = BOX_X[i];
            return (
              <g key={stage.step}>
                <rect
                  x={bx}
                  y={BOX_Y}
                  width={BOX_W}
                  height={BOX_H}
                  rx="6"
                  className={stage.active ? styles.nodeActive : styles.nodeBox}
                />
                <text
                  x={bx + 12}
                  y={BOX_Y + 17}
                  style={{
                    fontFamily: "var(--font-plex), ui-monospace, monospace",
                    fontSize: "9px",
                    fontWeight: 600,
                    fill: stage.active ? "var(--signal)" : "var(--muted)",
                  }}
                >
                  {stage.step}
                </text>
                <circle
                  cx={bx + BOX_W - 14}
                  cy={BOX_Y + 14}
                  r="2.6"
                  fill={stage.ok ? "var(--ok)" : stage.active ? "var(--signal)" : "var(--rule)"}
                  className={stage.pulse ? styles.pulseDot : undefined}
                  style={stage.pulse ? { animationDelay: `${i * 0.3}s` } : undefined}
                />
                <text
                  x={bx + 12}
                  y={BOX_Y + 37}
                  style={{
                    fontFamily: "var(--font-instrument), system-ui, sans-serif",
                    fontSize: "11.5px",
                    fontWeight: 600,
                    fill: "var(--ink)",
                  }}
                >
                  {stage.title}
                </text>
                <text
                  x={bx + 12}
                  y={BOX_Y + 54}
                  style={{
                    fontFamily: "var(--font-plex), ui-monospace, monospace",
                    fontSize: "8.8px",
                    fill: stage.active ? "var(--signal)" : "var(--muted)",
                  }}
                >
                  {stage.sub}
                </text>
              </g>
            );
          })}

          {/* Bottom Keyset vs OFFSET timing race */}
          <rect x="16" y="142" width="888" height="100" rx="8" className={styles.nodeBoxAlt} />

          <text x="30" y="162" className={styles.monoHeader}>
            KEYSET SEEK VS OFFSET SCAN · {engine.raceTag}
          </text>

          <rect
            x={890 - engine.badgeWidth}
            y="148.5"
            width={engine.badgeWidth}
            height="20"
            rx="4"
            fill="var(--paper)"
            stroke="var(--signal)"
            strokeWidth="1"
          />
          <text
            x={890 - engine.badgeWidth / 2}
            y="162"
            textAnchor="middle"
            style={{
              fontFamily: "var(--font-plex), ui-monospace, monospace",
              fontSize: "9.5px",
              fontWeight: 600,
              fill: "var(--signal)",
            }}
          >
            {engine.speedup}
          </text>

          <line
            x1="30"
            y1="173"
            x2="890"
            y2="173"
            stroke="var(--rule)"
            strokeWidth="0.75"
          />

          {/* Row labels */}
          <text
            x="30"
            y="196"
            style={{
              fontFamily: "var(--font-plex), ui-monospace, monospace",
              fontSize: "10.5px",
              fontWeight: 500,
              fill: "var(--ink)",
            }}
          >
            {engine.keysetLabel}
          </text>
          <text
            x="30"
            y="224"
            style={{
              fontFamily: "var(--font-plex), ui-monospace, monospace",
              fontSize: "10.5px",
              fontWeight: 500,
              fill: "var(--ink-2)",
            }}
          >
            {engine.offsetLabel}
          </text>

          {/* Background rails */}
          <rect
            x={TRACK_X}
            y="183"
            width={TRACK_W}
            height="18"
            rx="3"
            fill="var(--paper)"
            stroke="var(--rule)"
            strokeWidth="0.75"
          />
          <rect
            x={TRACK_X}
            y="211"
            width={TRACK_W}
            height="18"
            rx="3"
            fill="var(--paper)"
            stroke="var(--rule)"
            strokeWidth="0.75"
          />

          {/* Animated bar fills remounted per engine */}
          <g key={engine.id}>
            <rect
              x={TRACK_X}
              y="183"
              width={keysetW}
              height="18"
              rx="3"
              fill="var(--signal)"
              className={styles.barScale}
            />
            <rect
              x={TRACK_X}
              y="211"
              width={TRACK_W}
              height="18"
              rx="3"
              fill="var(--danger)"
              fillOpacity="0.82"
              className={styles.barScale}
              style={{ animationDelay: "70ms" }}
            />
          </g>

          {/* Right numeric readouts — zero overlap with track */}
          <text
            x="890"
            y="196"
            textAnchor="end"
            style={{
              fontFamily: "var(--font-plex), ui-monospace, monospace",
              fontSize: "12px",
              fontWeight: 600,
              fill: "var(--signal)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {engine.keysetMs.toFixed(2)} ms
          </text>
          <text
            x="890"
            y="224"
            textAnchor="end"
            style={{
              fontFamily: "var(--font-plex), ui-monospace, monospace",
              fontSize: "12px",
              fontWeight: 500,
              fill: "var(--ink-2)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {engine.offsetMs.toFixed(2)} ms
          </text>
        </svg>
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-rule bg-paper-2 px-4 py-2.5 font-mono text-[11px] leading-relaxed text-muted sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <p>
          <span className="text-ink-2">100-col × 300-row Arrow IPC slice:</span>{" "}
          95.75 µs median (10,444 windows/s, 569,736 B). {engine.note}
        </p>
        <a
          href={`${GITHUB}/blob/main/docs/BENCHMARKS.md`}
          className="shrink-0 text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-signal"
        >
          docs/BENCHMARKS.md
        </a>
      </div>
    </div>
  );
}
