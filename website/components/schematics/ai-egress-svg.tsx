"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { AmbientPauseButton, useAmbientMotion } from "./use-ambient-motion";
import s from "./schematic.module.css";

type EgressMode = "cloud" | "ollama";

const MODES: { id: EgressMode; label: string; summary: string }[] = [
  {
    id: "cloud",
    label: "Cloud BYOK",
    summary:
      "Only the sanitized schema card (table names, columns, types) crosses the egress boundary to your chosen provider. Row values and OS keychain credentials stay blocked inside Gridbolt.",
  },
  {
    id: "ollama",
    label: "Local Ollama",
    summary:
      "The local boundary expands around 127.0.0.1:11434. Prompts and completions loop strictly inside your machine with zero external egress and cloud providers disconnected.",
  },
];

export function AiEgressSchematic() {
  const [mode, setMode] = useState<EgressMode>("cloud");
  const [paused, setPaused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const uid = useId().replace(/:/g, "");

  useAmbientMotion(rootRef, paused);

  const arrowSignalId = `${uid}-sig`;
  const arrowOkId = `${uid}-ok`;
  const arrowDangerId = `${uid}-dng`;

  const isCloud = mode === "cloud";
  const activeMeta = MODES.find((m) => m.id === mode) ?? MODES[0];

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const last = MODES.length - 1;
    const next = {
      ArrowRight: i === last ? 0 : i + 1,
      ArrowLeft: i === 0 ? last : i - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    tabRefs.current[next]?.focus();
    setMode(MODES[next].id);
  }

  return (
    <div ref={rootRef} data-ambient="paused" className="overflow-hidden rounded-card border border-rule bg-paper">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-paper-2 px-4 py-2">
        <div role="tablist" aria-label="AI egress mode" className="flex flex-nowrap items-center gap-1 overflow-x-auto">
          {MODES.map((m, i) => {
            const selected = m.id === mode;
            return (
              <button
                key={m.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                id={`egress-tab-${m.id}`}
                role="tab"
                type="button"
                aria-selected={selected}
                aria-controls={`egress-panel-${m.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setMode(m.id)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={`tab-indicator min-h-9 shrink-0 whitespace-nowrap px-3 font-mono text-xs font-medium transition-colors ${
                  selected ? "text-ink" : "text-muted hover:text-ink-2"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
        <AmbientPauseButton
          paused={paused}
          onToggle={() => setPaused((p) => !p)}
          label="AI egress"
        />
      </div>

      <div className="p-3 md:p-4">
        <svg
          viewBox="0 0 560 272"
          className={s.svg}
          role="img"
          aria-label={
            isCloud
              ? "Cloud BYOK egress boundary: only the schema card crosses to the cloud provider while database row values and keychain secrets are blocked locally."
              : "Local Ollama egress boundary: Gridbolt loops strictly to 127.0.0.1:11434 inside the local machine with zero external egress and cloud providers disconnected."
          }
        >
          <defs>
            <marker id={arrowSignalId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M0 1 L7 4 L0 7 Z" fill="var(--signal)" />
            </marker>
            <marker id={arrowOkId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M0 1 L7 4 L0 7 Z" fill="var(--ok)" />
            </marker>
            <marker id={arrowDangerId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M0 1 L7 4 L0 7 Z" fill="var(--danger)" />
            </marker>
          </defs>

          {isCloud ? (
            <g>
              {/* Local machine dashed perimeter */}
              <rect x="12" y="16" width="318" height="222" rx="10" className={s.perimeter} />
              <text x="26" y="34" className={s.monoHeader}>LOCAL MACHINE</text>
              <rect x="218" y="23" width="98" height="16" rx="3" fill="var(--paper)" stroke="var(--rule)" />
              <text x="267" y="34" textAnchor="middle" className={s.monoMuted} style={{ fill: "var(--ink-2)", fontSize: "8.5px" }}>
                Gridbolt Core
              </text>

              {/* Egress wall */}
              <line x1="348" y1="22" x2="348" y2="232" stroke="var(--rule)" strokeWidth="1.5" strokeDasharray="3 4" />
              <rect x="331" y="218" width="34" height="14" rx="2" fill="var(--paper)" stroke="var(--rule)" />
              <text x="348" y="228" textAnchor="middle" className={s.monoMuted} style={{ fontSize: "7.5px" }}>
                WALL
              </text>

              {/* Row 1: Schema Card (ALLOW) */}
              <rect x="28" y="54" width="166" height="46" rx="6" className={s.nodeActive} />
              <circle cx="43" cy="77" r="3.5" fill="var(--signal)" className={s.pulseDot} />
              <text x="55" y="73" className={s.monoTitle} style={{ fontSize: "11.5px" }}>Schema Card</text>
              <text x="55" y="88" className={s.monoMuted}>tables · columns · types</text>

              <path d="M194 77 L384 77" className={s.routeBase} />
              <path d="M194 77 L384 77" className={s.flowLine} markerEnd={`url(#${arrowSignalId})`} />
              <circle
                r="3.2"
                fill="var(--signal)"
                className={s.travelDot}
                style={{ offsetPath: "path('M194 77 L384 77')" }}
              />
              <rect x="242" y="59" width="68" height="14" rx="3" fill="var(--paper)" stroke="var(--signal)" strokeWidth="0.9" />
              <text x="276" y="69" textAnchor="middle" className={s.monoSignal} style={{ fontSize: "8px" }}>
                ALLOWED
              </text>

              {/* Row 2: DB Row Values (BLOCKED) */}
              <rect x="28" y="114" width="166" height="46" rx="6" className={s.nodeBox} />
              <circle cx="43" cy="137" r="3.5" fill="var(--danger)" />
              <text x="55" y="133" className={s.monoTitle} style={{ fontSize: "11.5px" }}>DB Row Values</text>
              <text x="55" y="148" className={s.monoMuted}>emails · balances · rows</text>

              <path d="M194 137 L294 137" stroke="var(--danger)" strokeWidth="1.25" strokeDasharray="3 3" strokeOpacity="0.6" markerEnd={`url(#${arrowDangerId})`} />
              <g transform="translate(308 137)">
                <rect x="-12" y="-12" width="24" height="24" rx="5" fill="var(--paper)" stroke="var(--danger)" strokeWidth="1.35" />
                <path d="M-4.5 -4.5 L4.5 4.5 M4.5 -4.5 L-4.5 4.5" stroke="var(--danger)" strokeWidth="1.8" strokeLinecap="round" />
              </g>
              <text x="308" y="160" textAnchor="middle" className={s.monoMuted} style={{ fill: "var(--danger)", fontSize: "8px", fontWeight: 600 }}>
                BLOCKED
              </text>

              {/* Row 3: OS Keychain Creds (BLOCKED) */}
              <rect x="28" y="174" width="166" height="46" rx="6" className={s.nodeBox} />
              <circle cx="43" cy="197" r="3.5" fill="var(--danger)" />
              <text x="55" y="193" className={s.monoTitle} style={{ fontSize: "11.5px" }}>OS Keychain Creds</text>
              <text x="55" y="208" className={s.monoMuted}>passwords · SSH keys</text>

              <path d="M194 197 L294 197" stroke="var(--danger)" strokeWidth="1.25" strokeDasharray="3 3" strokeOpacity="0.6" markerEnd={`url(#${arrowDangerId})`} />
              <g transform="translate(308 197)">
                <rect x="-12" y="-12" width="24" height="24" rx="5" fill="var(--paper)" stroke="var(--danger)" strokeWidth="1.35" />
                <path d="M-4.5 -4.5 L4.5 4.5 M4.5 -4.5 L-4.5 4.5" stroke="var(--danger)" strokeWidth="1.8" strokeLinecap="round" />
              </g>
              <text x="308" y="220" textAnchor="middle" className={s.monoMuted} style={{ fill: "var(--danger)", fontSize: "8px", fontWeight: 600 }}>
                BLOCKED
              </text>

              {/* Right: Cloud BYOK Provider box */}
              <rect x="388" y="42" width="158" height="170" rx="8" className={s.nodeBox} />
              <text x="404" y="64" className={s.monoHeader}>CLOUD BYOK</text>
              <text x="404" y="84" className={s.monoTitle} style={{ fontSize: "12.5px" }}>Your Provider</text>
              <line x1="404" y1="96" x2="530" y2="96" stroke="var(--rule)" />
              {["Anthropic", "OpenAI", "Google Gemini", "OpenRouter"].map((name, idx) => (
                <g key={name} transform={`translate(404 ${112 + idx * 21})`}>
                  <rect x="0" y="-10" width="126" height="17" rx="3" fill="var(--paper-2)" stroke="var(--rule)" strokeWidth="0.9" />
                  <text x="8" y="2" className={s.monoLabel} style={{ fontSize: "9.5px" }}>{name}</text>
                </g>
              ))}
              <text x="467" y="202" textAnchor="middle" className={s.monoMuted} style={{ fontSize: "8.2px" }}>
                Zero credit resale
              </text>

              {/* Bottom caption strip */}
              <text x="280" y="258" textAnchor="middle" className={s.monoMuted}>
                Egress preview shows exact schema card before every prompt
              </text>
            </g>
          ) : (
            <g>
              {/* Expanded local perimeter including Ollama */}
              <rect
                x="12"
                y="16"
                width="378"
                height="222"
                rx="10"
                fill="var(--paper-2)"
                fillOpacity="0.6"
                stroke="var(--ok)"
                strokeWidth="1.35"
                strokeDasharray="5 4"
              />
              <text x="26" y="34" className={s.monoHeader} style={{ fill: "var(--ok)" }}>
                LOCAL MACHINE (AIR-GAPPED)
              </text>
              <rect x="220" y="22" width="156" height="18" rx="9" fill="var(--paper)" stroke="var(--ok)" strokeWidth="1.15" />
              <circle cx="233" cy="31" r="3" fill="var(--ok)" className={s.pulseDot} />
              <text x="303" y="34" textAnchor="middle" className={s.monoHeader} style={{ fill: "var(--ok)", fontSize: "8px" }}>
                ZERO EXTERNAL EGRESS
              </text>

              {/* Gridbolt node */}
              <rect x="28" y="54" width="144" height="104" rx="7" className={s.nodeBox} />
              <text x="42" y="74" className={s.monoHeader}>DESKTOP APP</text>
              <text x="42" y="94" className={s.monoTitle} style={{ fontSize: "12.5px" }}>Gridbolt</text>
              <line x1="42" y1="104" x2="158" y2="104" stroke="var(--rule)" />
              <text x="42" y="121" className={s.monoMuted}>• Schema card</text>
              <text x="42" y="135" className={s.monoMuted}>• Row values (sealed)</text>
              <text x="42" y="149" className={s.monoMuted}>• Keychain (sealed)</text>

              {/* Loopback forward & return arcs strictly inside local machine */}
              <path d="M172 88 C196 88, 200 88, 224 88" className={s.routeBase} />
              <path d="M172 88 C196 88, 200 88, 224 88" className={`${s.flowLine} ${s.flowOk}`} markerEnd={`url(#${arrowOkId})`} />
              <circle
                r="3"
                fill="var(--ok)"
                className={s.travelDot}
                style={{ offsetPath: "path('M172 88 L224 88')" }}
              />
              <text x="198" y="80" textAnchor="middle" className={s.monoMuted} style={{ fill: "var(--ok)", fontSize: "7.8px" }}>
                prompt
              </text>

              <path d="M224 126 C200 126, 196 126, 172 126" className={s.routeBase} />
              <path d="M224 126 C200 126, 196 126, 172 126" className={`${s.flowLineRev} ${s.flowOk}`} markerEnd={`url(#${arrowOkId})`} />
              <circle
                r="3"
                fill="var(--ok)"
                className={s.travelDotSlow}
                style={{ offsetPath: "path('M224 126 L172 126')" }}
              />
              <text x="198" y="140" textAnchor="middle" className={s.monoMuted} style={{ fill: "var(--ok)", fontSize: "7.8px" }}>
                SQL
              </text>

              {/* Local Ollama node */}
              <rect x="228" y="54" width="146" height="104" rx="7" fill="var(--paper)" stroke="var(--ok)" strokeWidth="1.35" />
              <text x="242" y="74" className={s.monoHeader} style={{ fill: "var(--ok)" }}>LOCAL LOOPBACK</text>
              <text x="242" y="94" className={s.monoTitle} style={{ fontSize: "12.5px" }}>Ollama</text>
              <line x1="242" y1="104" x2="360" y2="104" stroke="var(--rule)" />
              <text x="242" y="121" className={s.monoLabel} style={{ fill: "var(--ok)", fontSize: "9.5px" }}>
                127.0.0.1:11434
              </text>
              <text x="242" y="136" className={s.monoMuted}>On your own GPU / CPU</text>
              <text x="242" y="149" className={s.monoMuted}>Works fully offline</text>

              {/* Local security note pill inside machine */}
              <rect x="28" y="176" width="346" height="44" rx="6" fill="var(--paper)" stroke="var(--rule)" />
              <text x="44" y="195" className={s.monoLabel} style={{ fill: "var(--ink)" }}>
                Loopback-only traffic
              </text>
              <text x="44" y="210" className={s.monoMuted}>
                No API key · No prompts leave your machine
              </text>

              {/* External Cloud Providers box (dimmed & disconnected) */}
              <g opacity="0.42">
                <rect x="418" y="48" width="128" height="164" rx="8" fill="var(--paper)" stroke="var(--rule)" strokeWidth="1.2" strokeDasharray="4 4" />
                <text x="482" y="74" textAnchor="middle" className={s.monoHeader}>EXTERNAL CLOUD</text>
                <rect x="434" y="88" width="96" height="20" rx="4" fill="var(--paper-2)" stroke="var(--rule)" />
                <text x="482" y="101.5" textAnchor="middle" className={s.monoMuted} style={{ fontSize: "8.2px", fontWeight: 600 }}>
                  DISCONNECTED
                </text>
                <text x="482" y="132" textAnchor="middle" className={s.monoMuted}>Anthropic</text>
                <text x="482" y="149" textAnchor="middle" className={s.monoMuted}>OpenAI</text>
                <text x="482" y="166" textAnchor="middle" className={s.monoMuted}>Gemini</text>
                <text x="482" y="183" textAnchor="middle" className={s.monoMuted}>OpenRouter</text>
              </g>

              {/* Severed connector between local box and cloud */}
              <line x1="390" y1="126" x2="418" y2="126" stroke="var(--rule)" strokeWidth="1" strokeDasharray="2 3" />
              <circle cx="404" cy="126" r="7" fill="var(--paper)" stroke="var(--muted)" strokeWidth="1" />
              <path d="M401 123 L407 129 M407 123 L401 129" stroke="var(--muted)" strokeWidth="1.25" strokeLinecap="round" />

              <text x="280" y="258" textAnchor="middle" className={s.monoMuted}>
                Switch between Cloud BYOK and local Ollama anytime in Settings
              </text>
            </g>
          )}
        </svg>
      </div>

      <div
        id={`egress-panel-${activeMeta.id}`}
        role="tabpanel"
        aria-labelledby={`egress-tab-${activeMeta.id}`}
        className="border-t border-rule bg-paper-2 px-4 py-3 text-xs leading-relaxed text-ink-2"
      >
        <strong className="font-mono font-medium text-ink">{activeMeta.label}:</strong>{" "}
        {activeMeta.summary}
      </div>
    </div>
  );
}
