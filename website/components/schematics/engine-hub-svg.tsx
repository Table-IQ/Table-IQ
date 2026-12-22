"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { AmbientPauseButton, useAmbientMotion } from "./use-ambient-motion";
import s from "./schematic.module.css";

export type EngineTier = "all" | "native" | "profiles" | "http";

type TierDef = {
  id: Exclude<EngineTier, "all">;
  y: number;
  title: string;
  subtitle: string;
  badge: string;
  spokeD: string;
  accent: string;
  flowClass: string;
};

const TIERS: TierDef[] = [
  {
    id: "native",
    y: 18,
    title: "7 Native Engines",
    subtitle: "Full workbench · MCP guarded",
    badge: "7 / 7 MCP",
    spokeD: "M264 114 C324 114, 326 46, 386 46",
    accent: "var(--ok)",
    flowClass: s.flowOk,
  },
  {
    id: "profiles",
    y: 86,
    title: "26 Wire & Cloud Profiles",
    subtitle: "15 verified · 11 Beta · 10 MCP-guarded",
    badge: "10 / 26 MCP",
    spokeD: "M264 114 L386 114",
    accent: "var(--signal)",
    flowClass: "",
  },
  {
    id: "http",
    y: 154,
    title: "10 HTTP Engines",
    subtitle: "Read-only · Closed to agents",
    badge: "CLOSED",
    spokeD: "M264 114 C324 114, 326 182, 386 182",
    accent: "var(--muted)",
    flowClass: "",
  },
];

export function EngineHubSvg({
  activeTier,
  onSelectTier,
  total,
}: {
  activeTier: EngineTier;
  onSelectTier: (tier: EngineTier) => void;
  total: number;
}) {
  const [paused, setPaused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, "");

  useAmbientMotion(rootRef, paused);

  function handleTierActivate(tier: Exclude<EngineTier, "all">) {
    onSelectTier(activeTier === tier ? "all" : tier);
  }

  function handleKeyDown(e: KeyboardEvent<SVGGElement>, tier: Exclude<EngineTier, "all">) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleTierActivate(tier);
    }
  }

  const markerOk = `${uid}-ok`;
  const markerSig = `${uid}-sig`;
  const markerMuted = `${uid}-mut`;

  return (
    <div ref={rootRef} data-ambient="paused" className="overflow-hidden rounded-card border border-rule bg-paper">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper-2 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
            Routing hub · {total} engines
          </span>
          <span className="hidden text-rule sm:inline" aria-hidden="true">·</span>
          <span className="hidden text-xs text-ink-2 sm:inline">Click a tier to filter list below</span>
        </div>
        <AmbientPauseButton
          paused={paused}
          onToggle={() => setPaused((p) => !p)}
          label="engine hub"
        />
      </div>

      <div className="overflow-x-auto p-3 md:p-5">
        <div className="min-w-[620px]">
        <svg
          viewBox="0 0 880 228"
          className={s.svg}
          aria-label={`Gridbolt Core routing hub connecting ${total} engines across 7 native engines, 26 wire and cloud profiles, and 10 HTTP engines`}
        >
          <defs>
            <marker id={markerOk} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M0 1 L7 4 L0 7 Z" fill="var(--ok)" />
            </marker>
            <marker id={markerSig} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M0 1 L7 4 L0 7 Z" fill="var(--signal)" />
            </marker>
            <marker id={markerMuted} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M0 1 L7 4 L0 7 Z" fill="var(--muted)" />
            </marker>
          </defs>

          {/* Subtle architectural frame lines */}
          <rect x="8" y="8" width="864" height="212" rx="10" className={s.perimeter} />

          {/* Spokes from central hub */}
          {TIERS.map((tier) => {
            const isActive = activeTier === "all" || activeTier === tier.id;
            const isExact = activeTier === tier.id;
            const markerId =
              tier.id === "native" ? markerOk : tier.id === "profiles" ? markerSig : markerMuted;
            return (
              <g key={tier.id} opacity={isActive ? 1 : 0.25}>
                <path
                  d={tier.spokeD}
                  stroke={isExact ? tier.accent : "var(--rule)"}
                  strokeWidth={isExact ? 1.6 : 1.25}
                  fill="none"
                />
                {tier.id !== "http" ? (
                  <>
                    <path
                      d={tier.spokeD}
                      className={`${s.flowLine} ${tier.flowClass}`}
                      markerEnd={`url(#${markerId})`}
                    />
                    <circle
                      r="3.2"
                      fill={tier.accent}
                      className={tier.id === "native" ? s.travelDotFast : s.travelDot}
                      style={{ offsetPath: `path('${tier.spokeD}')` }}
                    />
                  </>
                ) : (
                  <path
                    d={tier.spokeD}
                    stroke="var(--muted)"
                    strokeWidth="1.25"
                    strokeDasharray="3 5"
                    fill="none"
                    markerEnd={`url(#${markerId})`}
                  />
                )}
              </g>
            );
          })}

          {/* Central Hub Node */}
          <g transform="translate(28 52)">
            <rect x="0" y="0" width="236" height="124" rx="8" fill="var(--paper)" stroke="var(--signal)" strokeWidth="1.35" />
            <rect x="0" y="0" width="236" height="26" rx="7" fill="var(--paper-2)" />
            <line x1="0" y1="26" x2="236" y2="26" stroke="var(--rule)" />
            <circle cx="14" cy="13" r="3.2" fill="var(--signal)" className={s.pulseDot} />
            <text x="25" y="16.5" className={s.monoHeader} style={{ fill: "var(--ink-2)" }}>
              SINGLE DESKTOP BINARY
            </text>

            <text x="18" y="54" className={s.monoTitle} style={{ fontSize: "17px" }}>
              Gridbolt Core
            </text>
            <text x="18" y="72" className={s.monoSignal} style={{ fontSize: "10.5px" }}>
              Rust + Arrow IPC
            </text>

            <line x1="18" y1="84" x2="218" y2="84" stroke="var(--rule)" />
            <text x="18" y="102" className={s.monoLabel} style={{ fontSize: "10px" }}>
              MCP Firewall · 17 / {total} guarded
            </text>
            <text x="18" y="114" className={s.monoMuted}>
              Fail-closed AST policy + OS keychain
            </text>
          </g>

          {/* Clickable Tier Boxes */}
          {TIERS.map((tier) => {
            const isSelected = activeTier === tier.id;
            const isDimmed = activeTier !== "all" && !isSelected;
            return (
              <g
                key={tier.id}
                role="button"
                tabIndex={0}
                aria-label={`${isSelected ? "Clear filter:" : "Filter to"} ${tier.title}`}
                onClick={() => handleTierActivate(tier.id)}
                onKeyDown={(e) => handleKeyDown(e, tier.id)}
                className="cursor-pointer outline-none [&:focus-visible_.hub-focus]:opacity-100"
                opacity={isDimmed ? 0.55 : 1}
              >
                <rect
                  x="386"
                  y={tier.y - 3}
                  width="468"
                  height="62"
                  rx="10"
                  fill="none"
                  stroke="var(--signal)"
                  strokeWidth="2"
                  className="hub-focus opacity-0"
                />
                <rect
                  x="390"
                  y={tier.y}
                  width="460"
                  height="56"
                  rx="8"
                  fill={isSelected ? "var(--paper-2)" : "var(--paper)"}
                  stroke={isSelected ? tier.accent : "var(--rule)"}
                  strokeWidth={isSelected ? 1.6 : 1.15}
                />
                <rect
                  x="390"
                  y={tier.y}
                  width="5"
                  height="56"
                  rx="2"
                  fill={isSelected || activeTier === "all" ? tier.accent : "var(--rule)"}
                />

                <text x="412" y={tier.y + 25} className={s.monoTitle} style={{ fontSize: "14px" }}>
                  {tier.title}
                </text>
                <text x="412" y={tier.y + 42} className={s.monoMuted} style={{ fontSize: "10px" }}>
                  {tier.subtitle}
                </text>

                {/* Right MCP / status chip */}
                <rect
                  x="728"
                  y={tier.y + 16}
                  width="106"
                  height="24"
                  rx="4"
                  fill="var(--paper-2)"
                  stroke={tier.id === "http" ? "var(--rule)" : tier.accent}
                  strokeWidth="1"
                />
                <text
                  x="781"
                  y={tier.y + 31.5}
                  textAnchor="middle"
                  className={s.monoLabel}
                  style={{
                    fill: tier.id === "http" ? "var(--muted)" : tier.accent,
                    fontSize: "9.5px",
                    fontWeight: 600,
                  }}
                >
                  {tier.badge}
                </text>
              </g>
            );
          })}
        </svg>
        </div>
      </div>
    </div>
  );
}
