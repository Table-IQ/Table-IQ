"use client";

import { useId, useRef, useState } from "react";
import { AmbientPauseButton, useAmbientMotion } from "./use-ambient-motion";
import s from "./schematic.module.css";

export type WorkflowStep = {
  title: string;
  body: string;
};

function ConnectSvg() {
  const uid = useId().replace(/:/g, "");
  const arrowId = `${uid}-arrow`;

  return (
    <svg viewBox="0 0 320 112" className={s.svg} aria-hidden="true">
      <defs>
        <marker
          id={arrowId}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M0 1 L7 4 L0 7 Z" fill="var(--signal)" />
        </marker>
      </defs>

      <rect x="1" y="1" width="318" height="110" rx="8" fill="var(--paper-2)" stroke="var(--rule)" />
      <text x="12" y="16" className={s.monoHeader}>IMPORT</text>
      <text x="148" y="16" className={s.monoHeader} textAnchor="middle">TUNNEL</text>
      <text x="308" y="16" className={s.monoHeader} textAnchor="end">KEYCHAIN</text>

      {/* Source pills */}
      {[
        { y: 26, label: "URL" },
        { y: 46, label: "TablePlus" },
        { y: 66, label: "DBeaver" },
        { y: 86, label: "Playground" },
      ].map((src) => (
        <g key={src.label}>
          <rect x="12" y={src.y} width="72" height="16" rx="3" className={s.nodeBox} />
          <text x="48" y={src.y + 11.2} textAnchor="middle" className={s.monoMuted} style={{ fill: "var(--ink-2)" }}>
            {src.label}
          </text>
          <path
            d={`M84 ${src.y + 8} C100 ${src.y + 8}, 102 62, 118 62`}
            className={`${s.routeBase}`}
          />
          <path
            d={`M84 ${src.y + 8} C100 ${src.y + 8}, 102 62, 118 62`}
            className={`${s.flowLine} ${s.flowLineSlow}`}
          />
        </g>
      ))}

      {/* SSH Lock node */}
      <rect x="118" y="34" width="60" height="56" rx="6" className={s.nodeActive} />
      <g transform="translate(138 43)" fill="none" stroke="var(--signal)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 9V6.5a5 5 0 0 1 10 0V9" />
        <rect x="3" y="9" width="14" height="10" rx="2" fill="var(--paper-2)" />
        <circle cx="10" cy="14" r="1.2" fill="var(--signal)" stroke="none" />
      </g>
      <text x="148" y="76" textAnchor="middle" className={s.monoSignal}>SSH Lock</text>
      <text x="148" y="85" textAnchor="middle" className={s.monoMuted}>host-key</text>

      {/* Route to OS Keychain */}
      <path d="M178 62 L214 62" className={s.routeBase} />
      <path d="M178 62 L214 62" className={s.flowLine} markerEnd={`url(#${arrowId})`} />

      {/* OS Keychain node */}
      <rect x="218" y="34" width="90" height="56" rx="6" className={s.nodeBox} />
      <g transform="translate(230 45)" fill="none" stroke="var(--ok)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="6.5" cy="7" r="4" />
        <path d="M10.5 7 H19 M16 7 V10 M19 7 V9.5" />
      </g>
      <circle cx="294" cy="48" r="3" fill="var(--ok)" className={s.pulseDot} />
      <text x="263" y="72" textAnchor="middle" className={s.monoLabel}>OS Keychain</text>
      <text x="263" y="83" textAnchor="middle" className={s.monoMuted}>encrypted local</text>
    </svg>
  );
}

function QueryInTxSvg() {
  const uid = useId().replace(/:/g, "");
  const clipId = `${uid}-clip`;

  return (
    <svg viewBox="0 0 320 112" className={s.svg} aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <rect x="12" y="42" width="184" height="58" rx="4" />
        </clipPath>
      </defs>

      <rect x="1" y="1" width="318" height="110" rx="8" fill="var(--paper-2)" stroke="var(--rule)" />

      {/* Tab bar */}
      <rect x="12" y="12" width="70" height="22" rx="4" className={s.nodeActive} />
      <text x="20" y="26.5" className={s.monoLabel} style={{ fill: "var(--ink)" }}>orders.sql</text>

      <rect x="86" y="12" width="72" height="22" rx="4" className={s.nodeBox} />
      <text x="95" y="26.5" className={s.monoMuted}>metrics.sql</text>

      <rect x="162" y="12" width="22" height="22" rx="4" className={s.nodeBox} />
      <text x="173" y="27" textAnchor="middle" className={s.monoLabel}>+</text>

      {/* Active In Tx badge */}
      <rect x="242" y="12" width="66" height="22" rx="11" fill="var(--paper)" stroke="var(--ok)" strokeWidth="1.2" />
      <circle cx="256" cy="23" r="3" fill="var(--ok)" className={s.pulseDot} />
      <text x="265" y="26.5" className={s.monoLabel} style={{ fill: "var(--ok)", fontWeight: 600 }}>In Tx</text>

      {/* SQL editor pane */}
      <rect x="12" y="42" width="184" height="58" rx="5" className={s.nodeBox} />
      <g clipPath={`url(#${clipId})`}>
        <rect x="12" y="59" width="184" height="13" fill="var(--signal)" fillOpacity="0.08" className={s.scanBar} />
        <text x="20" y="55" className={s.monoSignal}>BEGIN;</text>
        <text x="20" y="69" className={s.monoLabel}>SELECT id, meta</text>
        <text x="20" y="82" className={s.monoMuted}>FROM orders WHERE</text>
        <text x="20" y="94" className={s.monoMuted}>status = &apos;pending&apos;;</text>
        <rect x="124" y="86" width="5" height="9" fill="var(--signal)" className={s.blinkDot} />
      </g>

      {/* Flow connector to Rich Cell Drawer */}
      <path d="M196 71 L208 71" className={s.routeBase} />
      <path d="M196 71 L208 71" className={s.flowLine} />

      {/* Rich Cell JSON Drawer */}
      <rect x="210" y="42" width="98" height="58" rx="5" className={s.nodeBox} />
      <rect x="210" y="42" width="98" height="15" rx="4" fill="var(--paper-3)" />
      <line x1="210" y1="57" x2="308" y2="57" stroke="var(--rule)" />
      <text x="218" y="52.5" className={s.monoHeader}>CELL · JSON</text>
      <text x="218" y="69" className={s.monoMuted}>{"{"}</text>
      <text x="224" y="79" className={s.monoLabel} style={{ fill: "var(--signal)", fontSize: "8.8px" }}>&quot;id&quot;: &quot;ord_9a&quot;</text>
      <text x="224" y="88" className={s.monoMuted} style={{ fontSize: "8.8px" }}>&quot;tier&quot;: &quot;pro&quot;</text>
      <text x="218" y="96" className={s.monoMuted}>{"}"}</text>
    </svg>
  );
}

function GuardApproveSvg() {
  const uid = useId().replace(/:/g, "");
  const clipId = `${uid}-shield`;
  const arrowId = `${uid}-arrow`;

  return (
    <svg viewBox="0 0 320 112" className={s.svg} aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <path d="M261 28 L294 38 V62 C294 78 278 88 261 95 C244 88 228 78 228 62 V38 Z" />
        </clipPath>
        <marker
          id={arrowId}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="5"
          markerHeight="5"
          orient="auto"
        >
          <path d="M0 1 L7 4 L0 7 Z" fill="var(--ok)" />
        </marker>
      </defs>

      <rect x="1" y="1" width="318" height="110" rx="8" fill="var(--paper-2)" stroke="var(--rule)" />
      <text x="12" y="16" className={s.monoHeader}>STAGED DIFF</text>
      <text x="150" y="16" className={s.monoLabel} style={{ fill: "var(--ink-2)" }}>⌘S</text>
      <text x="308" y="16" className={s.monoHeader} textAnchor="end">GUARD</text>

      {/* Staged Diff card */}
      <rect x="12" y="24" width="166" height="76" rx="6" className={s.nodeBox} />
      <text x="22" y="39" className={s.monoSignal}>BEGIN;</text>

      <rect x="20" y="45" width="150" height="16" rx="2" fill="var(--danger)" fillOpacity="0.12" />
      <text x="25" y="56" className={s.monoLabel} style={{ fill: "var(--danger)", fontSize: "9.2px" }}>
        - status = &apos;hold&apos;
      </text>

      <rect x="20" y="64" width="150" height="16" rx="2" fill="var(--ok)" fillOpacity="0.12" />
      <text x="25" y="75" className={s.monoLabel} style={{ fill: "var(--ok)", fontSize: "9.2px" }}>
        + status = &apos;paid&apos;
      </text>

      <text x="22" y="92" className={s.monoLabel} style={{ fill: "var(--ink)" }}>COMMIT;</text>
      <rect x="132" y="84" width="38" height="12" rx="2" fill="var(--paper-2)" stroke="var(--rule)" />
      <text x="151" y="93" textAnchor="middle" className={s.monoMuted} style={{ fontSize: "8px" }}>1 row</text>

      {/* Connector to MCP Shield */}
      <path d="M178 62 L218 62" className={s.routeBase} />
      <path d="M178 62 L218 62" className={`${s.flowLine} ${s.flowOk}`} markerEnd={`url(#${arrowId})`} />

      {/* MCP Shield Badge */}
      <path
        d="M261 28 L294 38 V62 C294 78 278 88 261 95 C244 88 228 78 228 62 V38 Z"
        fill="var(--paper)"
        stroke="var(--ok)"
        strokeWidth="1.35"
      />
      <g clipPath={`url(#${clipId})`}>
        <rect x="224" y="28" width="74" height="10" fill="var(--ok)" fillOpacity="0.16" className={s.scanY} />
      </g>
      <path
        d="M251 56 L258 63 L272 48"
        fill="none"
        stroke="var(--ok)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text x="261" y="76" textAnchor="middle" className={s.monoHeader} style={{ fill: "var(--ok)", fontSize: "8px" }}>
        MCP
      </text>
      <text x="261" y="86" textAnchor="middle" className={s.monoMuted} style={{ fontSize: "7.5px" }}>
        SHIELD
      </text>
    </svg>
  );
}

const VISUALS = [ConnectSvg, QueryInTxSvg, GuardApproveSvg];

export function WorkflowCards({ steps }: { steps: WorkflowStep[] }) {
  const [paused, setPaused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useAmbientMotion(rootRef, paused);

  return (
    <div ref={rootRef} data-ambient="paused">
      <div className="mb-4 flex items-center justify-between gap-4 border-b border-rule pb-3">
        <span className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
          Workflow schematic · 01 → 03
        </span>
        <AmbientPauseButton
          paused={paused}
          onToggle={() => setPaused((p) => !p)}
          label="workflow"
        />
      </div>

      <ol className="grid gap-6 md:grid-cols-3 md:gap-6">
        {steps.map((step, i) => {
          const Graphic = VISUALS[i] ?? ConnectSvg;
          return (
            <li
              key={step.title}
              className="flex flex-col rounded-card border border-rule bg-paper p-5"
            >
              <div className="mb-5">
                <Graphic />
              </div>
              <div className="border-t border-rule pt-4">
                <span className="font-mono text-sm text-signal tabular-nums">
                  0{i + 1}
                </span>
                <h3 className="mt-2.5 text-title font-medium">{step.title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-ink-2">
                  {step.body}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
