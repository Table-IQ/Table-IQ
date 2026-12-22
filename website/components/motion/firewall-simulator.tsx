"use client";

import { AnimatePresence, m } from "motion/react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import {
  type FirewallScenarioId,
  FirewallTopologySvg,
} from "@/components/schematics/firewall-topology-svg";

type Scenario = {
  id: FirewallScenarioId;
  agent: string;
  tab: string;
  verdict: "ALLOWED" | "BLOCKED" | "MASKED" | "STAGED";
  badge: string;
  sql: string;
  detail: string;
  meta: string;
  footerRight: string;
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
    badge: "READ-ONLY TX · 8 MB CAP",
    sql: "SELECT id, status, total_cents\nFROM orders\nWHERE payment_status = 'paid'\nORDER BY id DESC LIMIT 50;",
    detail:
      "Passed the fail-closed Rust guard (1.21 µs median over 601 attacks, 0 false positives on 307 benign controls) and executed inside an engine-native read-only transaction with row and 8 MB response caps.",
    meta: "Loopback 127.0.0.1:7431/mcp · logged in MCP Activity",
    footerRight: "Fail-closed · constant-time auth",
    toneClass: "text-ok",
    borderClass: "border-ok/40",
    bgClass: "bg-ok/10",
  },
  {
    id: "block",
    agent: "Cursor · MCP (shipped)",
    tab: "Blocked Bypass",
    verdict: "BLOCKED",
    badge: "0 DB LINES · REFUSED",
    sql: "WITH d AS (\n  DELETE FROM orders WHERE id > 100 RETURNING *\n)\nSELECT * FROM d;",
    detail:
      "Data-modifying CTE rejected by src-tauri/src/mcp/guard.rs before touching the pool — alongside comment smuggling, zero-width statement splits, full-width SQL Server procs, and DuckDB file escapes.",
    meta: "0 statements hit PostgreSQL · recorded in MCP Activity",
    footerRight: "Fail-closed · constant-time auth",
    toneClass: "text-danger",
    borderClass: "border-danger/40",
    bgClass: "bg-danger/10",
  },
  {
    id: "mask",
    agent: "Claude Code · MCP (shipped)",
    tab: "PII Masking",
    verdict: "MASKED",
    badge: "2 COLS MASKED · redact.rs",
    sql: "SELECT id, email, phone, status\nFROM customers\nORDER BY id DESC LIMIT 25;",
    detail:
      "Per-connection redact_pii runs an iterative case-insensitive glob matcher (src-tauri/src/mcp/redact.rs) before byte-budgeting and JSON serialization. email and phone return [MASKED]; SQL NULL stays null.",
    meta: "redact.rs · defaults include *email*, *phone*, *password*, *token*, *ssn*",
    footerRight: "Shipped · write_mode + redact.rs",
    toneClass: "text-signal",
    borderClass: "border-signal/40",
    bgClass: "bg-signal/10",
  },
  {
    id: "staged",
    agent: "Codex / Claude Code · MCP (shipped)",
    tab: "Staged ⌘S",
    verdict: "STAGED",
    badge: "AWAITING HUMAN ⌘S",
    sql: "BEGIN;\nUPDATE \"public\".\"orders\"\nSET \"status\" = 'shipped'\nWHERE \"id\" = 104;\nCOMMIT;",
    detail:
      "Valid agent writes route into Gridbolt's Agent Proposal review bar with a non-executing EXPLAIN preview for human ⌘S Approve/Reject — Database Pool stays untouched until approved. Attack payloads are always blocked before queueing.",
    meta: "per-connection write_mode · EXPLAIN preview",
    footerRight: "Shipped · write_mode + redact.rs",
    toneClass: "text-warn",
    borderClass: "border-warn/40",
    bgClass: "bg-warn/10",
  },
];

export function FirewallSimulator() {
  const [active, setActive] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();
  const current = SCENARIOS[active];

  // Safari before v26 does not auto-open closed <details> ancestors on #guides fragment jumps.
  useEffect(() => {
    const openGuides = () => {
      if (window.location.hash !== "#guides") return;
      const details = document.getElementById("guides")?.closest("details");
      if (details) details.open = true;
    };
    openGuides();
    window.addEventListener("hashchange", openGuides);
    return () => window.removeEventListener("hashchange", openGuides);
  }, []);

  function focusTab(nextIdx: number) {
    const wrapped = (nextIdx + SCENARIOS.length) % SCENARIOS.length;
    setActive(wrapped);
    tabRefs.current[wrapped]?.focus();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    switch (e.key) {
      case "ArrowRight":
        e.preventDefault();
        focusTab(idx + 1);
        break;
      case "ArrowLeft":
        e.preventDefault();
        focusTab(idx - 1);
        break;
      case "Home":
        e.preventDefault();
        focusTab(0);
        break;
      case "End":
        e.preventDefault();
        focusTab(SCENARIOS.length - 1);
        break;
    }
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-card border border-rule bg-paper">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper-2 px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-block size-2 shrink-0 rounded-full bg-signal" aria-hidden="true" />
          <span className="truncate font-mono text-xs text-ink">
            gridbolt-mcp-guard · 127.0.0.1:7431
          </span>
        </div>
        <div
          role="tablist"
          aria-label="Firewall scenarios"
          className="grid w-full grid-cols-2 gap-1.5 sm:flex sm:w-auto sm:flex-nowrap sm:items-center sm:gap-1"
        >
          {SCENARIOS.map((s, idx) => {
            const isSelected = active === idx;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`${baseId}-tab-${s.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`${baseId}-panel-${s.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActive(idx)}
                onKeyDown={(e) => handleKeyDown(e, idx)}
                className={`tab-indicator whitespace-nowrap rounded-pill px-2.5 py-2 text-center text-xs font-medium transition-colors sm:shrink-0 sm:py-1.5 ${
                  isSelected
                    ? "bg-paper text-ink"
                    : "text-ink-2 hover:text-ink"
                }`}
              >
                {s.tab}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5 md:p-6">
        <FirewallTopologySvg scenario={current.id} />

        <div
          id={`${baseId}-panel-${current.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${current.id}`}
          className="min-h-[218px]"
        >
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
                <span
                  className={`inline-flex items-center gap-2 rounded-pill border px-2.5 py-1 font-mono text-xs font-semibold tracking-wide ${current.borderClass} ${current.bgClass} ${current.toneClass}`}
                >
                  {current.verdict} · {current.badge}
                </span>
              </div>

              <pre className="overflow-x-auto rounded-md border border-rule bg-paper-2 p-4 font-mono text-xs leading-relaxed text-ink sm:text-sm">
                <code>{current.sql}</code>
              </pre>

              <p className="text-sm leading-relaxed text-ink-2">{current.detail}</p>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3 font-mono text-xs text-muted">
                <span>{current.meta}</span>
                <span className={current.toneClass}>{current.footerRight}</span>
              </div>
            </m.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
