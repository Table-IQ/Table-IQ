"use client";

import { useId, useRef, useState } from "react";
import styles from "@/components/schematics/schematic.module.css";
import { AmbientPauseButton, useAmbientMotion } from "@/components/schematics/use-ambient-motion";

export function HeroConduitSvg() {
  const root = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const uid = useId().replace(/:/g, "");
  const arrowSignalId = `hc-arrow-signal-${uid}`;
  const arrowOkId = `hc-arrow-ok-${uid}`;

  useAmbientMotion(root, paused);

  return (
    <div
      ref={root}
      data-ambient="paused"
      className="mb-1.5 rounded-[6px] border border-rule bg-paper"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-ink-2">
          <span className="inline-block size-1.5 shrink-0 rounded-full bg-ok" aria-hidden="true" />
          <span className="truncate tracking-[0.04em]">
            LOOPBACK CONDUIT · 127.0.0.1:7431 · FAIL-CLOSED
          </span>
        </div>
        <AmbientPauseButton
          paused={paused}
          onToggle={() => setPaused((p) => !p)}
          label="hero conduit"
        />
      </div>

      <div className="w-full overflow-x-auto px-2 py-2">
        <svg
          viewBox="0 0 960 76"
          role="img"
          aria-label="Four-stage Gridbolt architecture conduit: Coding Agents connect through the 127.0.0.1:7431 Guard (43 of 43 blocked, 1.21 microseconds median) to Gridbolt Core (Rust and Apache Arrow IPC) and across 43 engines (17 MCP, 26 Direct)."
          className={`${styles.svg} min-w-[760px]`}
        >
          <defs>
            <marker
              id={arrowSignalId}
              viewBox="0 0 6 6"
              refX="5"
              refY="3"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M 0.5 0.75 L 5.25 3 L 0.5 5.25 Z" fill="var(--signal)" />
            </marker>
            <marker
              id={arrowOkId}
              viewBox="0 0 6 6"
              refX="5"
              refY="3"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M 0.5 0.75 L 5.25 3 L 0.5 5.25 Z" fill="var(--ok)" />
            </marker>
          </defs>

          {/* Conduit 1: Coding Agents -> Guard */}
          <line x1="256" y1="38" x2="291" y2="38" className={styles.routeBase} />
          <line
            x1="256"
            y1="38"
            x2="291"
            y2="38"
            className={styles.flowLine}
            markerEnd={`url(#${arrowSignalId})`}
          />
          <circle
            r="2.5"
            fill="var(--signal)"
            className={styles.travelDot}
            style={{ offsetPath: 'path("M 256 38 L 289 38")', animationDelay: "0s" }}
            aria-hidden="true"
          />

          {/* Conduit 2: Guard -> Gridbolt Core */}
          <line x1="512" y1="38" x2="547" y2="38" className={styles.routeBase} />
          <line
            x1="512"
            y1="38"
            x2="547"
            y2="38"
            className={`${styles.flowLine} ${styles.flowOk}`}
            markerEnd={`url(#${arrowOkId})`}
          />
          <circle
            r="2.5"
            fill="var(--ok)"
            className={styles.travelDot}
            style={{ offsetPath: 'path("M 512 38 L 545 38")', animationDelay: "0.9s" }}
            aria-hidden="true"
          />

          {/* Conduit 3: Gridbolt Core -> 43 Engines */}
          <line x1="730" y1="38" x2="765" y2="38" className={styles.routeBase} />
          <line
            x1="730"
            y1="38"
            x2="765"
            y2="38"
            className={styles.flowLine}
            markerEnd={`url(#${arrowSignalId})`}
          />
          <circle
            r="2.5"
            fill="var(--signal)"
            className={styles.travelDot}
            style={{ offsetPath: 'path("M 730 38 L 763 38")', animationDelay: "1.8s" }}
            aria-hidden="true"
          />

          {/* Node 1: Coding Agents */}
          <g>
            <rect x="12" y="8" width="244" height="60" rx="6" className={styles.nodeBoxAlt} />
            <text x="26" y="30" className={styles.monoHeader}>
              CODING AGENTS
            </text>
            <text x="244" y="30" textAnchor="end" className={styles.monoMuted}>
              01
            </text>
            <text x="26" y="50" className={styles.monoLabel}>
              Claude · Cursor · Codex · OpenCode
            </text>
          </g>

          {/* Node 2: Guard (Signal highlighted + pulsing emerald dot) */}
          <g>
            <rect x="292" y="8" width="220" height="60" rx="6" className={styles.nodeActive} />
            <rect x="292" y="18" width="3" height="40" rx="1.5" fill="var(--signal)" />
            <circle
              cx="308"
              cy="26.5"
              r="3"
              fill="var(--ok)"
              className={styles.pulseDot}
              aria-hidden="true"
            />
            <text x="318" y="30" className={styles.monoSignal}>
              127.0.0.1:7431 GUARD
            </text>
            <text x="500" y="30" textAnchor="end" className={styles.monoMuted}>
              02
            </text>
            <text x="305" y="50" className={styles.monoLabel}>
              43/43 blocked · 1.21 µs
            </text>
          </g>

          {/* Node 3: Gridbolt Core */}
          <g>
            <rect x="548" y="8" width="182" height="60" rx="6" className={styles.nodeBoxAlt} />
            <text x="562" y="30" className={styles.monoHeader}>
              GRIDBOLT CORE
            </text>
            <text x="718" y="30" textAnchor="end" className={styles.monoMuted}>
              03
            </text>
            <text x="562" y="50" className={styles.monoLabel}>
              Rust + Arrow IPC
            </text>
          </g>

          {/* Node 4: 43 Engines */}
          <g>
            <rect x="766" y="8" width="182" height="60" rx="6" className={styles.nodeBoxAlt} />
            <text x="780" y="30" className={styles.monoHeader}>
              43 ENGINES
            </text>
            <text x="936" y="30" textAnchor="end" className={styles.monoMuted}>
              04
            </text>
            <text x="780" y="50" className={styles.monoLabel}>
              17 MCP · 26 Direct
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
