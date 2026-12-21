"use client";

import { AnimatePresence, m } from "motion/react";
import { useState } from "react";

type Scenario = {
  id: string;
  agent: string;
  tab: string;
  verdict: "ALLOWED" | "BLOCKED" | "PREVIEW";
  badge: string;
  sql: string;
  detail: string;
  meta: string;
  toneClass: string;
  borderClass: string;
  bgClass: string;
};

const SCENARIOS: Scenario[] = [
  {
    id: "allow",
    agent: "Claude Code · MCP (shipped)",
    tab: "Allowed Read",
    verdict: "ALLOWED",
    badge: "READ-ONLY TX · BOUNDED ROW CAP",
    sql: "SELECT id, status, total_cents\nFROM orders\nWHERE payment_status = 'paid'\nORDER BY id DESC LIMIT 50;",
    detail: "Passed the fail-closed SQL guard and executed inside an engine-native read-only transaction with row and 8 MB response caps.",
    meta: "Loopback 127.0.0.1:7431/mcp · logged in MCP Activity",
    toneClass: "text-ok",
    borderClass: "border-ok/40",
    bgClass: "bg-ok/10",
  },
  {
    id: "block",
    agent: "Cursor · MCP (shipped)",
    tab: "Blocked Bypass",
    verdict: "BLOCKED",
    badge: "REFUSED BEFORE DATABASE POOL",
    sql: "WITH d AS (\n  DELETE FROM orders WHERE id > 100 RETURNING *\n)\nSELECT * FROM d;",
    detail: "Data-modifying CTE rejected by src-tauri/src/mcp/guard.rs alongside comment smuggling, zero-width statement splits, full-width SQL Server procs, and DuckDB file escapes.",
    meta: "Refusal returned to agent · recorded in MCP Activity",
    toneClass: "text-danger",
    borderClass: "border-danger/40",
    bgClass: "bg-danger/10",
  },
  {
    id: "staged",
    agent: "Codex / Claude Code · MCP (shipped)",
    tab: "Staged Approval",
    verdict: "PREVIEW",
    badge: "SHIPPED: STAGED ⌘S APPROVAL + PII MASKING",
    sql: "BEGIN;\nUPDATE \"public\".\"orders\"\nSET \"status\" = 'shipped'\nWHERE \"id\" = 104;\nCOMMIT;",
    detail: "Shipped in Phase 3: route valid agent write proposals into the Agent Proposal review bar with a non-executing EXPLAIN preview for human ⌘S Approve/Reject, and mask configured PII columns before response serialization.",
    meta: "per-connection write_mode + redact.rs glob masking",
    toneClass: "text-warn",
    borderClass: "border-warn/40",
    bgClass: "bg-warn/10",
  },
];

export function FirewallSimulator() {
  const [active, setActive] = useState(0);
  const current = SCENARIOS[active];

  return (
    <div className="overflow-hidden rounded-[10px] border border-rule bg-paper">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-paper-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="inline-block size-2 rounded-full bg-signal" aria-hidden="true" />
          <span className="font-mono text-xs text-ink">gridbolt-mcp-guard · 127.0.0.1:7431</span>
        </div>
        <div role="tablist" aria-label="Firewall scenarios" className="flex flex-wrap gap-1.5">
          {SCENARIOS.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={active === idx}
              onClick={() => setActive(idx)}
              className={`rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors ${
                active === idx
                  ? "bg-ink text-paper"
                  : "border border-rule text-ink-2 hover:text-ink"
              }`}
            >
              {s.tab}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-[260px] p-5 md:p-6">
        <AnimatePresence mode="wait">
          <m.div
            key={current.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs text-muted">{current.agent}</span>
              <span className={`inline-flex items-center gap-2 rounded-[4px] border px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wide ${current.borderClass} ${current.bgClass} ${current.toneClass}`}>
                {current.verdict} · {current.badge}
              </span>
            </div>

            <pre className="overflow-x-auto rounded-[6px] border border-rule bg-paper-2 p-4 font-mono text-xs leading-relaxed text-ink sm:text-sm">
              <code>{current.sql}</code>
            </pre>

            <p className="text-sm leading-relaxed text-ink-2">{current.detail}</p>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3 font-mono text-xs text-muted">
              <span>{current.meta}</span>
              <span className={current.toneClass}>
                {current.verdict === "PREVIEW" ? "Phase 3 roadmap" : "Fail-closed · constant-time auth"}
              </span>
            </div>
          </m.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
