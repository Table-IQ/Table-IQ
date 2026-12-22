"use client";

import { useId, useRef, useState } from "react";
import styles from "./schematic.module.css";
import { AmbientPauseButton, useAmbientMotion } from "./use-ambient-motion";

export type FirewallScenarioId = "allow" | "block" | "mask" | "staged";

type ScenarioVisual = {
  caption: string;
  perimeterBadge: string;
  perimeterTone: string;
  guardPill: string;
  guardTone: string;
  guardStroke: string;
  dbTag: string;
  dbTagTone: string;
  dbStroke: string;
  dbActive: boolean;
  branchMode: "redact" | "proposal";
  branchTag: string;
  branchTagTone: string;
  branchStroke: string;
  branchActive: boolean;
  ariaLabel: string;
};

const SCENARIO_VISUALS: Record<FirewallScenarioId, ScenarioVisual> = {
  allow: {
    caption: "LOOPBACK · READ-ONLY TX",
    perimeterBadge: "READ-ONLY TX",
    perimeterTone: "var(--ok)",
    guardPill: "ALLOWED",
    guardTone: "var(--ok)",
    guardStroke: "var(--ok)",
    dbTag: "ACTIVE · TX ROLLBACK",
    dbTagTone: "var(--ok)",
    dbStroke: "var(--ok)",
    dbActive: true,
    branchMode: "redact",
    branchTag: "PRE-SERIALIZATION",
    branchTagTone: "var(--muted)",
    branchStroke: "var(--rule)",
    branchActive: false,
    ariaLabel:
      "Firewall topology for Allowed Read: Coding Agent sends a request over loopback 127.0.0.1:7431 through the Rust Guard Gate (guard.rs, 1.21 microseconds median) into the Database Pool inside a read-only transaction with an 8 MB response cap, returning rows back to the agent.",
  },
  block: {
    caption: "LOOPBACK · ATTACK REFUSED",
    perimeterBadge: "0 DB LINES",
    perimeterTone: "var(--danger)",
    guardPill: "BLOCKED · 0 DB",
    guardTone: "var(--danger)",
    guardStroke: "var(--danger)",
    dbTag: "UNTOUCHED · LOCKED",
    dbTagTone: "var(--muted)",
    dbStroke: "var(--rule)",
    dbActive: false,
    branchMode: "redact",
    branchTag: "PRE-SERIALIZATION",
    branchTagTone: "var(--muted)",
    branchStroke: "var(--rule)",
    branchActive: false,
    ariaLabel:
      "Firewall topology for Blocked Bypass: An attack payload from Coding Agent hits a red X barrier at the left edge of the Rust Guard Gate (guard.rs). Zero SQL statements reach the Database Pool, which remains untouched and locked.",
  },
  mask: {
    caption: "LOOPBACK · PII REDACTION",
    perimeterBadge: "2 COLS MASKED",
    perimeterTone: "var(--signal)",
    guardPill: "MASKING · 2 COLS",
    guardTone: "var(--signal)",
    guardStroke: "var(--signal)",
    dbTag: "ROWS FETCHED",
    dbTagTone: "var(--signal)",
    dbStroke: "var(--signal)",
    dbActive: true,
    branchMode: "redact",
    branchTag: "MASKING ACTIVE",
    branchTagTone: "var(--signal)",
    branchStroke: "var(--signal)",
    branchActive: true,
    ariaLabel:
      "Firewall topology for PII Masking: A query flows from Coding Agent through the Rust Guard Gate to the Database Pool, routes down through redact.rs Glob Masker to replace email and phone columns with [MASKED] before serialization, and returns masked rows to the agent.",
  },
  staged: {
    caption: "LOOPBACK · STAGED APPROVAL",
    perimeterBadge: "AWAITING HUMAN ⌘S",
    perimeterTone: "var(--warn)",
    guardPill: "STAGED · ⌘S",
    guardTone: "var(--warn)",
    guardStroke: "var(--warn)",
    dbTag: "UNTOUCHED · NO EXEC",
    dbTagTone: "var(--muted)",
    dbStroke: "var(--rule)",
    dbActive: false,
    branchMode: "proposal",
    branchTag: "AWAITING HUMAN ⌘S",
    branchTagTone: "var(--warn)",
    branchStroke: "var(--warn)",
    branchActive: true,
    ariaLabel:
      "Firewall topology for Staged Approval: A write request from Coding Agent passes guard checks and diverts down into the Proposal Queue with an EXPLAIN preview awaiting human Cmd+S Approve or Reject. The Database Pool remains untouched with no execution.",
  },
};

export function FirewallTopologySvg({ scenario }: { scenario: FirewallScenarioId }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, "");

  useAmbientMotion(rootRef, paused);

  const v = SCENARIO_VISUALS[scenario];
  const guardClipId = `${uid}-guard-clip`;
  const arrowOkId = `${uid}-arrow-ok`;
  const arrowDangerId = `${uid}-arrow-danger`;
  const arrowSignalId = `${uid}-arrow-signal`;
  const arrowWarnId = `${uid}-arrow-warn`;
  const arrowMutedId = `${uid}-arrow-muted`;

  const reqAccent =
    scenario === "allow"
      ? "var(--ok)"
      : scenario === "block"
        ? "var(--danger)"
        : scenario === "mask"
          ? "var(--signal)"
          : "var(--warn)";

  const reqMarker =
    scenario === "allow"
      ? arrowOkId
      : scenario === "block"
        ? arrowDangerId
        : scenario === "mask"
          ? arrowSignalId
          : arrowWarnId;

  const flowToneClass =
    scenario === "allow"
      ? styles.flowOk
      : scenario === "block"
        ? styles.flowDanger
        : scenario === "staged"
          ? styles.flowWarn
          : "";

  const isMask = scenario === "mask";
  const isAllow = scenario === "allow";
  const isBlock = scenario === "block";
  const isStaged = scenario === "staged";

  return (
    <div ref={rootRef} data-ambient="paused" className={styles.frame}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper-2 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className="inline-block size-2 shrink-0 rounded-full"
            style={{ backgroundColor: reqAccent }}
          />
          <span className="truncate font-mono text-[10px] font-medium tracking-[0.08em] text-muted">
            {v.caption}
          </span>
        </div>
        <AmbientPauseButton
          paused={paused}
          onToggle={() => setPaused((p) => !p)}
          label="firewall topology"
        />
      </div>

      <div className="flex items-center justify-between border-b border-rule bg-paper px-3.5 py-1.5 text-[11px] font-mono text-muted sm:hidden">
        <span>Swipe diagram →</span>
      </div>
      <div className="overflow-x-auto">
      <div className="min-w-[540px]">
      <svg
        viewBox="0 0 720 212"
        role="img"
        aria-label={v.ariaLabel}
        className={styles.svg}
      >
        <defs>
          <clipPath id={guardClipId}>
            <rect x="223" y="55" width="172" height="108" rx="7" />
          </clipPath>

          {[
            { id: arrowOkId, color: "var(--ok)" },
            { id: arrowDangerId, color: "var(--danger)" },
            { id: arrowSignalId, color: "var(--signal)" },
            { id: arrowWarnId, color: "var(--warn)" },
            { id: arrowMutedId, color: "var(--muted)" },
          ].map((m) => (
            <marker
              key={m.id}
              id={m.id}
              viewBox="0 0 8 8"
              refX="6.5"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M1 1.4 6.5 4 1 6.6" fill="none" stroke={m.color} strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
            </marker>
          ))}
        </defs>

        {/* Subtle structural backdrop */}
        <rect x="0" y="0" width="720" height="212" fill="var(--paper)" />

        {/* Loopback dashed perimeter */}
        <rect
          x="194"
          y="16"
          width="510"
          height="182"
          rx="10"
          className={styles.perimeter}
        />

        {/* Perimeter top-left label pill */}
        <rect
          x="208"
          y="7"
          width="268"
          height="18"
          rx="4"
          fill="var(--paper)"
          stroke="var(--rule)"
          strokeWidth="1"
        />
        <text
          x="342"
          y="19"
          textAnchor="middle"
          style={{
            fontFamily: "var(--font-plex), ui-monospace, monospace",
            fontSize: "9px",
            fontWeight: 500,
            fill: "var(--ink-2)",
          }}
        >
          127.0.0.1:7431 · Bearer 401 · Origin 403
        </text>

        {/* Perimeter top-right dynamic status pill */}
        <rect
          x="536"
          y="7"
          width="152"
          height="18"
          rx="4"
          fill="var(--paper)"
          stroke={v.perimeterTone}
          strokeWidth="1"
        />
        <rect
          x="536"
          y="7"
          width="152"
          height="18"
          rx="4"
          fill={v.perimeterTone}
          fillOpacity={isBlock ? 0.14 : 0.1}
        />
        <circle
          cx="550"
          cy="16"
          r="2.8"
          fill={v.perimeterTone}
          className={isBlock || isStaged ? styles.pulseDot : styles.blinkDot}
        />
        <text
          x="618"
          y="19"
          textAnchor="middle"
          style={{
            fontFamily: "var(--font-plex), ui-monospace, monospace",
            fontSize: "9px",
            fontWeight: 600,
            letterSpacing: "0.04em",
            fill: v.perimeterTone,
          }}
        >
          {v.perimeterBadge}
        </text>

        {/* ============================================================
            CONNECTORS: AGENT <-> PERIMETER <-> GUARD
           ============================================================ */}
        {/* Base tracks */}
        <line x1="138" y1="102" x2="220" y2="102" className={styles.routeBase} />
        <line x1="222" y1="118" x2="140" y2="118" className={styles.routeBase} strokeOpacity={isBlock ? 0.45 : 0.9} />

        {/* Label above incoming line */}
        <text
          x="166"
          y="93"
          textAnchor="middle"
          style={{
            fontFamily: "var(--font-plex), ui-monospace, monospace",
            fontSize: "8.8px",
            fill: isBlock ? "var(--danger)" : "var(--muted)",
          }}
        >
          {isBlock ? "ATTACK" : "MCP REQ"}
        </text>

        {/* Active incoming request flow */}
        {isBlock ? (
          <>
            <path
              d="M 138 102 L 200 102"
              className={`${styles.flowLine} ${styles.flowDanger}`}
              markerEnd={`url(#${arrowDangerId})`}
            />
            <circle
              r="3.2"
              fill="var(--danger)"
              className={`${styles.travelDot} ${styles.travelDotFast}`}
              style={{ offsetPath: "path('M 138 102 L 198 102')" }}
            />
            <text
              x="166"
              y="133"
              textAnchor="middle"
              style={{
                fontFamily: "var(--font-plex), ui-monospace, monospace",
                fontSize: "8.8px",
                fontWeight: 600,
                fill: "var(--danger)",
              }}
            >
              REFUSED
            </text>
          </>
        ) : (
          <>
            <path
              d="M 138 102 L 220 102"
              className={`${styles.flowLine} ${flowToneClass}`}
              markerEnd={`url(#${reqMarker})`}
            />
            <circle
              r="3.2"
              fill={reqAccent}
              className={styles.travelDot}
              style={{ offsetPath: "path('M 138 102 L 220 102')" }}
            />
            {/* Return line to agent */}
            <path
              d="M 222 118 L 140 118"
              className={`${styles.flowLine} ${flowToneClass}`}
              markerEnd={`url(#${reqMarker})`}
            />
            <circle
              r="3"
              fill={reqAccent}
              className={styles.travelDot}
              style={{
                offsetPath: "path('M 222 118 L 140 118')",
                animationDelay: isMask ? "1.9s" : isStaged ? "1.5s" : "1.7s",
              }}
            />
            <text
              x="166"
              y="133"
              textAnchor="middle"
              style={{
                fontFamily: "var(--font-plex), ui-monospace, monospace",
                fontSize: "8.8px",
                fontWeight: 500,
                fill: reqAccent,
              }}
            >
              {isAllow ? "ROWS OK" : isMask ? "MASKED" : "QUEUED"}
            </text>
          </>
        )}

        {/* ============================================================
            CONNECTORS: GUARD <-> DATABASE POOL (TOP BRANCH)
           ============================================================ */}
        {/* Base tracks */}
        <line
          x1="396"
          y1="66"
          x2="466"
          y2="66"
          className={styles.routeBase}
          strokeOpacity={isAllow || isMask ? 0.9 : 0.4}
          strokeDasharray={isAllow || isMask ? undefined : "3 3"}
        />
        <line
          x1="468"
          y1="82"
          x2="398"
          y2="82"
          className={styles.routeBase}
          strokeOpacity={isAllow ? 0.9 : 0.25}
          strokeDasharray={isAllow ? undefined : "3 3"}
        />

        {isAllow && (
          <>
            <path
              d="M 396 66 L 466 66"
              className={`${styles.flowLine} ${styles.flowOk}`}
              markerEnd={`url(#${arrowOkId})`}
            />
            <circle
              r="3.2"
              fill="var(--ok)"
              className={styles.travelDot}
              style={{
                offsetPath: "path('M 396 66 L 466 66')",
                animationDelay: "0.6s",
              }}
            />
            <path
              d="M 468 82 L 398 82"
              className={`${styles.flowLine} ${styles.flowOk}`}
              markerEnd={`url(#${arrowOkId})`}
            />
            <circle
              r="3"
              fill="var(--ok)"
              className={styles.travelDot}
              style={{
                offsetPath: "path('M 468 82 L 398 82')",
                animationDelay: "1.2s",
              }}
            />
            <text
              x="432"
              y="56"
              textAnchor="middle"
              style={{
                fontFamily: "var(--font-plex), ui-monospace, monospace",
                fontSize: "8.8px",
                fontWeight: 500,
                fill: "var(--ok)",
              }}
            >
              READ TX
            </text>
          </>
        )}

        {isMask && (
          <>
            <path
              d="M 396 66 L 466 66"
              className={styles.flowLine}
              markerEnd={`url(#${arrowSignalId})`}
            />
            <circle
              r="3.2"
              fill="var(--signal)"
              className={styles.travelDot}
              style={{
                offsetPath: "path('M 396 66 L 466 66')",
                animationDelay: "0.55s",
              }}
            />
            <text
              x="432"
              y="56"
              textAnchor="middle"
              style={{
                fontFamily: "var(--font-plex), ui-monospace, monospace",
                fontSize: "8.8px",
                fontWeight: 500,
                fill: "var(--signal)",
              }}
            >
              SELECT
            </text>
          </>
        )}

        {(isBlock || isStaged) && (
          <>
            <text
              x="432"
              y="56"
              textAnchor="middle"
              style={{
                fontFamily: "var(--font-plex), ui-monospace, monospace",
                fontSize: "8.8px",
                fill: "var(--muted)",
              }}
            >
              {isBlock ? "LOCKED" : "NO EXEC"}
            </text>
            {/* Tiny barrier lock chip on closed DB path */}
            <rect
              x="423"
              y="66"
              width="18"
              height="16"
              rx="3"
              fill="var(--paper-2)"
              stroke={isBlock ? "var(--danger)" : "var(--rule)"}
              strokeWidth="1"
            />
            <path
              d="M429 73 v-2 a3 3 0 0 1 6 0 v2"
              fill="none"
              stroke={isBlock ? "var(--danger)" : "var(--muted)"}
              strokeWidth="1.15"
            />
            <rect
              x="427.5"
              y="73"
              width="9"
              height="6"
              rx="1.2"
              fill={isBlock ? "var(--danger)" : "var(--muted)"}
              fillOpacity={0.25}
              stroke={isBlock ? "var(--danger)" : "var(--muted)"}
              strokeWidth="1"
            />
          </>
        )}

        {/* ============================================================
            CONNECTOR: DATABASE POOL -> REDACT.RS (VERTICAL, MASK MODE)
           ============================================================ */}
        <line
          x1="578"
          y1="94"
          x2="578"
          y2="122"
          className={styles.routeBase}
          strokeOpacity={isMask ? 0.95 : 0.35}
          strokeDasharray={isMask ? undefined : "3 3"}
        />
        {isMask && (
          <>
            <path
              d="M 578 94 L 578 122"
              className={styles.flowLine}
              markerEnd={`url(#${arrowSignalId})`}
            />
            <circle
              r="3"
              fill="var(--signal)"
              className={styles.travelDot}
              style={{
                offsetPath: "path('M 578 94 L 578 122')",
                animationDelay: "1.05s",
              }}
            />
            <rect
              x="588"
              y="101"
              width="92"
              height="16"
              rx="3"
              fill="var(--paper)"
              stroke="var(--signal)"
              strokeWidth="1"
            />
            <text
              x="634"
              y="112"
              textAnchor="middle"
              style={{
                fontFamily: "var(--font-plex), ui-monospace, monospace",
                fontSize: "8.5px",
                fontWeight: 500,
                fill: "var(--signal)",
              }}
            >
              email · phone
            </text>
          </>
        )}

        {/* ============================================================
            CONNECTORS: GUARD <-> BRANCH NODE (BOTTOM BRANCH)
           ============================================================ */}
        <line
          x1="396"
          y1="146"
          x2="468"
          y2="146"
          className={styles.routeBase}
          strokeOpacity={isMask || isStaged ? 0.95 : 0.3}
          strokeDasharray={isMask || isStaged ? undefined : "3 3"}
        />

        {isMask && (
          <>
            <path
              d="M 468 146 L 398 146"
              className={styles.flowLine}
              markerEnd={`url(#${arrowSignalId})`}
            />
            <circle
              r="3"
              fill="var(--signal)"
              className={styles.travelDot}
              style={{
                offsetPath: "path('M 468 146 L 398 146')",
                animationDelay: "1.45s",
              }}
            />
            <text
              x="432"
              y="137"
              textAnchor="middle"
              style={{
                fontFamily: "var(--font-plex), ui-monospace, monospace",
                fontSize: "8.8px",
                fontWeight: 500,
                fill: "var(--signal)",
              }}
            >
              [MASKED]
            </text>
          </>
        )}

        {isStaged && (
          <>
            <path
              d="M 396 146 L 466 146"
              className={`${styles.flowLine} ${styles.flowWarn}`}
              markerEnd={`url(#${arrowWarnId})`}
            />
            <circle
              r="3.2"
              fill="var(--warn)"
              className={styles.travelDot}
              style={{
                offsetPath: "path('M 396 146 L 466 146')",
                animationDelay: "0.7s",
              }}
            />
            <text
              x="432"
              y="137"
              textAnchor="middle"
              style={{
                fontFamily: "var(--font-plex), ui-monospace, monospace",
                fontSize: "8.8px",
                fontWeight: 600,
                fill: "var(--warn)",
              }}
            >
              PROPOSE
            </text>
          </>
        )}

        {/* ============================================================
            NODE 1: CODING AGENT
           ============================================================ */}
        <g>
          <rect
            x="12"
            y="67"
            width="126"
            height="84"
            rx="8"
            className={styles.nodeBox}
          />
          <circle cx="26" cy="84" r="2.8" fill={reqAccent} />
          <text x="34" y="87" className={styles.monoHeader}>
            MCP CLIENT
          </text>
          <text x="24" y="106" className={styles.monoTitle}>
            Coding Agent
          </text>
          <text x="24" y="124" className={styles.monoMuted}>
            Claude · Cursor
          </text>
          <text x="24" y="138" className={styles.monoMuted}>
            Codex · OpenCode
          </text>
        </g>

        {/* ============================================================
            NODE 2: RUST GUARD GATE
           ============================================================ */}
        <g>
          <rect
            x="222"
            y="54"
            width="174"
            height="110"
            rx="8"
            fill="var(--paper)"
            stroke={v.guardStroke}
            strokeWidth="1.4"
          />

          {/* Animated vertical scan band inside guard bounds */}
          <g clipPath={`url(#${guardClipId})`}>
            <g className={`${styles.scanBar} ${styles.scanX}`}>
              <rect
                x="226"
                y="55"
                width="20"
                height="108"
                fill={reqAccent}
                fillOpacity="0.09"
              />
              <line
                x1="246"
                y1="55"
                x2="246"
                y2="163"
                stroke={reqAccent}
                strokeWidth="1.1"
                strokeOpacity="0.55"
              />
            </g>
          </g>

          <text x="236" y="73" className={styles.monoHeader}>
            RUST GUARD GATE
          </text>
          {/* Minimal shield glyph */}
          <path
            d="M376 64 l6 2.2 v4.1 c0 3.6 -2.5 6.4 -6 7.7 c-3.5 -1.3 -6 -4.1 -6 -7.7 v-4.1 Z"
            fill={v.guardTone}
            fillOpacity={0.14}
            stroke={v.guardTone}
            strokeWidth="1.15"
          />
          <text x="236" y="94" className={styles.monoTitle}>
            Rust Guard Gate
          </text>
          <text x="236" y="111" className={styles.monoLabel}>
            guard.rs · 1.21 µs
          </text>
          <text x="236" y="125" className={styles.monoMuted}>
            601 attacks · 0 FP
          </text>

          {/* Dynamic shield status pill */}
          <rect
            x="236"
            y="135"
            width="146"
            height="19"
            rx="4"
            fill={v.guardTone}
            fillOpacity={0.12}
            stroke={v.guardTone}
            strokeWidth="1"
          />
          <circle
            cx="248"
            cy="144.5"
            r="2.8"
            fill={v.guardTone}
            className={isBlock ? styles.pulseDot : undefined}
          />
          <text
            x="314"
            y="147.8"
            textAnchor="middle"
            style={{
              fontFamily: "var(--font-plex), ui-monospace, monospace",
              fontSize: "9px",
              fontWeight: 600,
              letterSpacing: "0.05em",
              fill: v.guardTone,
            }}
          >
            {v.guardPill}
          </text>
        </g>

        {/* Red X barrier on left edge of Guard during `block` scenario */}
        {isBlock && (
          <g>
            <line
              x1="214"
              y1="68"
              x2="214"
              y2="146"
              stroke="var(--danger)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle
              cx="214"
              cy="102"
              r="11"
              fill="var(--paper)"
              stroke="var(--danger)"
              strokeWidth="1.6"
            />
            <circle
              cx="214"
              cy="102"
              r="11"
              fill="var(--danger)"
              fillOpacity="0.16"
            />
            <path
              d="M210 98 L218 106 M218 98 L210 106"
              stroke="var(--danger)"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* ============================================================
            NODE 3: DATABASE POOL (TOP RIGHT)
           ============================================================ */}
        <g opacity={v.dbActive ? 1 : 0.72}>
          <rect
            x="468"
            y="34"
            width="220"
            height="60"
            rx="8"
            fill={v.dbActive ? "var(--paper)" : "var(--paper-2)"}
            stroke={v.dbStroke}
            strokeWidth={v.dbActive ? "1.35" : "1.1"}
          />
          <circle
            cx="482"
            cy="49"
            r="2.6"
            fill={v.dbTagTone}
            className={v.dbActive ? styles.blinkDot : undefined}
          />
          <text
            x="490"
            y="52"
            style={{
              fontFamily: "var(--font-plex), ui-monospace, monospace",
              fontSize: "8.8px",
              fontWeight: 500,
              letterSpacing: "0.06em",
              fill: v.dbTagTone,
            }}
          >
            {v.dbTag}
          </text>
          <text x="480" y="69" className={styles.monoTitle}>
            Database Pool
          </text>
          <text x="480" y="84" className={styles.monoMuted}>
            Read-Only Tx · 8 MB cap
          </text>

          {/* Compact cylinder icon */}
          <g transform="translate(658, 52)">
            <ellipse
              cx="8"
              cy="4"
              rx="7"
              ry="3"
              fill={v.dbActive ? v.dbTagTone : "var(--muted)"}
              fillOpacity="0.16"
              stroke={v.dbActive ? v.dbTagTone : "var(--muted)"}
              strokeWidth="1.1"
            />
            <path
              d="M1 4 v12 c0 1.7 3.1 3 7 3 s7 -1.3 7 -3 v-12"
              fill="none"
              stroke={v.dbActive ? v.dbTagTone : "var(--muted)"}
              strokeWidth="1.1"
            />
            <path
              d="M1 10 c0 1.7 3.1 3 7 3 s7 -1.3 7 -3"
              fill="none"
              stroke={v.dbActive ? v.dbTagTone : "var(--muted)"}
              strokeWidth="1"
              strokeOpacity="0.7"
            />
          </g>
        </g>

        {/* ============================================================
            NODE 4: ADAPTIVE BRANCH (REDACT.RS OR PROPOSAL QUEUE ⌘S)
           ============================================================ */}
        <g opacity={v.branchActive ? 1 : 0.72}>
          <rect
            x="468"
            y="124"
            width="220"
            height="60"
            rx="8"
            fill={v.branchActive ? "var(--paper)" : "var(--paper-2)"}
            stroke={v.branchStroke}
            strokeWidth={v.branchActive ? "1.35" : "1.1"}
          />
          <circle
            cx="482"
            cy="139"
            r="2.6"
            fill={v.branchTagTone}
            className={v.branchActive ? styles.pulseDot : undefined}
          />
          <text
            x="490"
            y="142"
            style={{
              fontFamily: "var(--font-plex), ui-monospace, monospace",
              fontSize: "8.8px",
              fontWeight: 500,
              letterSpacing: "0.06em",
              fill: v.branchTagTone,
            }}
          >
            {v.branchTag}
          </text>

          {v.branchMode === "proposal" ? (
            <>
              <text x="480" y="159" className={styles.monoTitle}>
                Proposal Queue (⌘S)
              </text>
              <text x="480" y="174" className={styles.monoMuted}>
                EXPLAIN + Approve / Reject
              </text>
              {/* Review inbox / check glyph */}
              <g transform="translate(657, 143)">
                <rect
                  x="0"
                  y="0"
                  width="18"
                  height="18"
                  rx="4"
                  fill="var(--warn)"
                  fillOpacity="0.16"
                  stroke="var(--warn)"
                  strokeWidth="1.15"
                />
                <path
                  d="M4.8 9.2 l2.8 2.8 5.6 -5.8"
                  fill="none"
                  stroke="var(--warn)"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            </>
          ) : (
            <>
              <text x="480" y="159" className={styles.monoTitle}>
                redact.rs Glob Masker
              </text>
              <text x="480" y="174" className={styles.monoMuted}>
                email · phone → [MASKED]
              </text>
              {/* Mask pill glyph */}
              <g transform="translate(657, 143)">
                <rect
                  x="0"
                  y="0"
                  width="18"
                  height="18"
                  rx="4"
                  fill={isMask ? "var(--signal)" : "var(--muted)"}
                  fillOpacity={isMask ? 0.16 : 0.12}
                  stroke={isMask ? "var(--signal)" : "var(--muted)"}
                  strokeWidth="1.1"
                />
                <line
                  x1="4.5"
                  y1="9"
                  x2="13.5"
                  y2="9"
                  stroke={isMask ? "var(--signal)" : "var(--muted)"}
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeDasharray="2 2"
                />
              </g>
            </>
          )}
        </g>
      </svg>
      </div>
      </div>
    </div>
  );
}
