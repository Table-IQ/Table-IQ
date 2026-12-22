import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { GITHUB } from "@/lib/site";

const ROWS = [
  { label: "License", gridbolt: "MIT (zero CLA, corporate-friendly)", tableplus: "Proprietary ($99+/device)", dbeaver: "Apache-2.0 Community; paid PRO", tabularis: "Apache-2.0" },
  { label: "Runtime & Data Path", gridbolt: "Rust + Tauri v2 + raw Apache Arrow IPC + Canvas grid", tableplus: "Native macOS/Win/Linux", dbeaver: "Java / Eclipse RCP", tabularis: "Rust + Tauri v2 + React" },
  { label: "Tabs & Connections", gridbolt: "Unlimited, free forever", tableplus: "2-tab limit on free tier", dbeaver: "Unlimited", tabularis: "Unlimited" },
  { label: "Adversarial MCP Firewall", gridbolt: "SQL + Mongo + Redis fail-closed guards, 601 payloads (1.21 µs), staged ⌘S approval, PII masking, 401/403 HTTP auth", tableplus: "Scoped MCP tokens & approvals", dbeaver: "Community AI Chat; MCP/enterprise in add-ons", tabularis: "Read-only MCP + write approval" },
  { label: "Measured Size & Idle RAM", gridbolt: "73 MB (arm64 unsigned) / 248 MB RSS incl. WebKit XPC", tableplus: "467 MB (Universal) / 169 MB RSS (lowest)", dbeaver: "211 MB / 466 MB RSS", tabularis: "74 MB / 273 MB RSS incl. WebKit" },
  { label: "Staged Atomic Edits", gridbolt: "Visual diff bar (BEGIN; ...; COMMIT;) + optimistic lock checks + prod confirm", tableplus: "SQL preview before commit", dbeaver: "Manual commit / rollback", tabularis: "Grid editing" },
  { label: "Reproducible Proof", gridbolt: "Published 6-client benchmark, live PG 16 MCP matrix & MIT mcp-guard-bench suite", tableplus: "Closed source", dbeaver: "No agent firewall bench", tabularis: "Plugin ecosystem" },
];

export function Comparison() {
  return (
    <SectionShell id="compare" surface="paper-2" label="compare-title">
      <SectionHeading id="compare-title" title="How Gridbolt stacks up.">
        Built for developers tired of tab paywalls, JVM bloat, and giving AI coding agents unchecked database credentials.
      </SectionHeading>
      <p className="mb-3 text-sm text-muted lg:hidden">Swipe horizontally to compare all four clients.</p>
      <div className="overflow-x-auto rounded-card border border-rule" role="region" aria-label="Database client comparison" tabIndex={0}>
        <table className="w-full min-w-[54rem] border-collapse text-left text-sm">
          <caption className="sr-only">Feature and architecture comparison of Gridbolt, TablePlus, DBeaver, and Tabularis</caption>
          <thead className="bg-paper-3">
            <tr>
              <th scope="col" className="w-[18%] p-4 font-medium">Dimension</th>
              <th scope="col" className="w-[24%] p-4 font-semibold text-signal">Gridbolt</th>
              <th scope="col" className="p-4 font-medium">TablePlus</th>
              <th scope="col" className="p-4 font-medium">DBeaver</th>
              <th scope="col" className="p-4 font-medium">Tabularis</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.label} className="border-t border-rule">
                <th scope="row" className="p-4 align-top font-medium">{row.label}</th>
                <td className="bg-paper p-4 align-top font-medium text-ink">{row.gridbolt}</td>
                <td className="p-4 align-top text-ink-2">{row.tableplus}</td>
                <td className="p-4 align-top text-ink-2">{row.dbeaver}</td>
                <td className="p-4 align-top text-ink-2">{row.tabularis}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-sm text-muted">
        See our open benchmark spec in <a href={`${GITHUB}/blob/main/docs/BENCHMARKS.md`} className="underline decoration-rule underline-offset-4 hover:text-ink">docs/BENCHMARKS.md</a> and exact engine compatibility in <a href={`${GITHUB}/blob/main/docs/ENGINES.md`} className="underline decoration-rule underline-offset-4 hover:text-ink">docs/ENGINES.md</a>.
      </p>
    </SectionShell>
  );
}
