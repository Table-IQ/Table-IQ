"use client";

import { useState } from "react";

type EngineTier = "all" | "native" | "profiles" | "http";

const TIERS: {
  id: Exclude<EngineTier, "all">;
  count: number;
  title: string;
  mcpBadge: string;
  caption: string;
  activeBorder: string;
  badgeTone: string;
}[] = [
  {
    id: "native",
    count: 7,
    title: "Native Engines",
    mcpBadge: "7 / 7 MCP",
    caption: "Direct Rust drivers + staged edits",
    activeBorder: "border-ok bg-paper-2",
    badgeTone: "border-ok/40 text-ok",
  },
  {
    id: "profiles",
    count: 26,
    title: "Wire & Cloud Profiles",
    mcpBadge: "10 / 26 MCP",
    caption: "Postgres & MySQL compatible",
    activeBorder: "border-signal bg-paper-2",
    badgeTone: "border-signal/40 text-signal",
  },
  {
    id: "http",
    count: 10,
    title: "HTTP Engines",
    mcpBadge: "CLOSED",
    caption: "Search, analytics & vector",
    activeBorder: "border-ink-2 bg-paper-2",
    badgeTone: "border-rule text-muted",
  },
];

// Plain serializable shapes so client components never import `@/lib/engines` (which uses `node:fs`).
export type EngineItem = {
  label: string;
  src?: string;
  monogram?: string;
  color?: string;
  beta: boolean;
};

export type EngineGroupData = {
  title: string;
  note: string;
  engines: EngineItem[];
};

const GROUP_TIER: Record<string, Exclude<EngineTier, "all">> = {
  "Full SQL client": "native",
  "Document and key-value": "native",
  "Postgres compatible": "profiles",
  "MySQL compatible": "profiles",
  "Managed cloud": "profiles",
  "Search, analytics and vector": "http",
};

const TIER_NOTES: Partial<Record<EngineTier, string>> = {
  native: "Showing Full SQL client & Document/KV groups (7 native engines + MariaDB profile).",
  profiles: "Showing Postgres compatible, MySQL compatible & Managed cloud (MariaDB is listed under Full SQL client).",
  http: "Showing Search, analytics and vector engines (read-only over HTTP, closed to agents today).",
};

function ClientEngineMark({ engine }: { engine: EngineItem }) {
  if (!engine.src) {
    return (
      <span
        aria-hidden="true"
        className="grid size-4 shrink-0 place-items-center rounded-[3px] text-[9px] font-semibold text-pearl"
        style={{ background: engine.color }}
      >
        {engine.monogram}
      </span>
    );
  }
  return (
    <span className="grid size-4 shrink-0 place-items-center rounded-[3px] bg-pearl">
      <img
        src={engine.src}
        alt=""
        width={12}
        height={12}
        loading="lazy"
        decoding="async"
        className="size-3 object-contain"
      />
    </span>
  );
}

export function EngineExplorer({
  groups,
  total,
}: {
  groups: EngineGroupData[];
  total: number;
}) {
  const [filter, setFilter] = useState<string>("all");

  const activeTier: EngineTier =
    filter === "all"
      ? "all"
      : filter.startsWith("tier:")
        ? (filter.slice(5) as EngineTier)
        : (GROUP_TIER[filter] ?? "all");

  function handleTierSelect(tier: EngineTier) {
    setFilter(tier === "all" ? "all" : `tier:${tier}`);
  }

  function isGroupVisible(title: string) {
    if (filter === "all") return true;
    if (filter.startsWith("tier:")) {
      return GROUP_TIER[title] === filter.slice(5);
    }
    return title === filter;
  }

  const tierNote = filter.startsWith("tier:") ? TIER_NOTES[activeTier] : undefined;

  return (
    <div className="mt-6 space-y-5">
      <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label="Engine capability tiers">
        {TIERS.map((tier) => {
          const active = activeTier === tier.id;
          return (
            <button
              key={tier.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleTierSelect(active ? "all" : tier.id)}
              className={`rounded-card border p-4 text-left transition-colors ${
                active ? tier.activeBorder : "border-rule bg-paper hover:border-ink-2"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                  {tier.count} <span className="font-sans font-medium">{tier.title}</span>
                </span>
                <span className={`shrink-0 rounded-pill border bg-paper-2 px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums ${tier.badgeTone}`}>
                  {tier.mcpBadge}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">{tier.caption}</p>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-4 lg:flex-nowrap">
        <div role="group" aria-label="Filter supported engines" className="flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0 lg:flex-nowrap">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`min-h-9 shrink-0 whitespace-nowrap rounded-md border px-2.5 font-mono text-xs font-medium transition-colors ${
              filter === "all"
                ? "border-signal bg-paper-2 text-ink underline decoration-signal decoration-2 underline-offset-4"
                : "border-rule bg-paper text-ink-2 hover:border-ink-2 hover:text-ink"
            }`}
          >
            All {total}
          </button>
          {groups.map((g) => {
            const active = filter === g.title || (filter.startsWith("tier:") && GROUP_TIER[g.title] === filter.slice(5));
            return (
              <button
                key={g.title}
                type="button"
                onClick={() => setFilter(filter === g.title ? "all" : g.title)}
                className={`min-h-9 shrink-0 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-signal bg-paper-2 text-ink underline decoration-signal decoration-2 underline-offset-4"
                    : "border-rule bg-paper text-ink-2 hover:border-ink-2 hover:text-ink"
                }`}
              >
                {g.title}
                <span className="ml-1 font-mono text-xs text-muted tabular-nums">
                  {g.engines.length}
                </span>
              </button>
            );
          })}
        </div>

        <span className="shrink-0 whitespace-nowrap rounded-md border border-ok/50 bg-paper-2 px-2.5 py-1.5 font-mono text-xs font-medium text-ok tabular-nums">
          MCP: 17 / {total}
        </span>
      </div>

      {tierNote ? (
        <p className="font-mono text-xs text-muted">{tierNote}</p>
      ) : null}

      {/* All 6 groups stay in SSR HTML inside #engine-list so crawlers and seo.py index all 43 engines. */}
      <div id="engine-list" className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => {
          const visible = isGroupVisible(g.title);
          return (
            <section
              key={g.title}
              hidden={!visible}
              aria-label={g.title}
              className="rounded-card border border-rule bg-paper p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-medium text-ink">{g.title}</h3>
                <span className="shrink-0 rounded-pill border border-rule bg-paper-2 px-2 py-0.5 font-mono text-xs text-muted tabular-nums">
                  {g.engines.length}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">{g.note}</p>
              <ul className="mt-4 flex flex-wrap gap-2">
                {g.engines.map((e) => (
                  <li key={e.label} className="inline-flex items-center gap-1.5 rounded-md border border-rule bg-paper-2 px-2.5 py-1 text-xs text-ink-2">
                    <ClientEngineMark engine={e} />
                    <span>{e.label}</span>
                    {e.beta ? (
                      <span className="rounded-pill border border-rule bg-paper px-1 py-px font-mono text-xs text-muted">
                        Beta
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
