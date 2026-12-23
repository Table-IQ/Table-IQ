import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { BenchmarkExplorer } from "@/components/schematics/benchmark-explorer";
import { GITHUB } from "@/lib/site";

const ROWS = [
  { label: "License", gridbolt: "MIT (free, zero CLA)", tableplus: "Proprietary ($99+/device)", dbeaver: "Apache-2.0; paid PRO", tabularis: "Apache-2.0" },
  { label: "Runtime", gridbolt: "Rust + Tauri v2 + Arrow IPC", tableplus: "Native macOS/Win/Linux", dbeaver: "Java / Eclipse RCP", tabularis: "Rust + Tauri v2" },
  { label: "Tabs & Connections", gridbolt: "Unlimited, free", tableplus: "2-tab free limit", dbeaver: "Unlimited", tabularis: "Unlimited" },
  { label: "AI-Agent Firewall", gridbolt: "Fail-closed SQL/Mongo/Redis (601 payloads), ⌘S approval, PII mask", tableplus: "Scoped MCP tokens", dbeaver: "AI Chat; MCP in add-ons", tabularis: "Read-only MCP + approval" },
  { label: "App Size / Idle RAM", gridbolt: "73.4 MB (arm64) / 248.3 MB RSS", tableplus: "466.5 MB / 169.2 MB RSS (lowest)", dbeaver: "210.9 MB / 465.6 MB RSS", tabularis: "74.2 MB / 273.2 MB RSS" },
  { label: "Staged Edits", gridbolt: "Visual BEGIN…COMMIT diff + lock check", tableplus: "SQL preview", dbeaver: "Manual commit", tabularis: "Grid editing" },
  { label: "Open Proof", gridbolt: "6-client bench + live PG16 matrix + MIT suite", tableplus: "Closed source", dbeaver: "No MCP bench", tabularis: "Plugin ecosystem" },
];

export function Comparison() {
  return (
    <SectionShell id="compare" surface="paper" label="compare-title" deferRender>
      <SectionHeading id="compare-title" title="How Gridbolt stacks up.">
        Built for developers tired of tab paywalls, JVM bloat, and giving AI coding agents unchecked database credentials.
      </SectionHeading>
      <BenchmarkExplorer />
      <div className="mt-8">
        <p className="mb-2 text-xs text-muted lg:hidden">Swipe horizontally to compare all four clients.</p>
        <div
          className="compare-table-wrap rounded-card border border-rule bg-paper"
          role="region"
          aria-labelledby="compare-table-caption"
          tabIndex={0}
        >
          <table className="w-full min-w-[54rem] border-collapse text-left text-sm">
            <caption id="compare-table-caption" className="sr-only">
              Feature and architecture comparison of Gridbolt, TablePlus, DBeaver, and Tabularis
            </caption>
            <thead className="bg-paper-3">
              <tr>
                <th scope="col" className="sticky left-0 w-[18%] bg-paper-3 px-4 py-3 font-medium" style={{ zIndex: 3 }}>Dimension</th>
                <th scope="col" className="w-[24%] bg-paper-3 px-4 py-3 font-semibold text-signal">Gridbolt</th>
                <th scope="col" className="bg-paper-3 px-4 py-3 font-medium">TablePlus</th>
                <th scope="col" className="bg-paper-3 px-4 py-3 font-medium">DBeaver</th>
                <th scope="col" className="bg-paper-3 px-4 py-3 font-medium">Tabularis</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.label} className="border-t border-rule">
                  <th scope="row" className="bg-paper-2 px-4 py-3 align-top font-medium text-ink">{row.label}</th>
                  <td className="bg-paper px-4 py-3 align-top font-medium text-ink">{row.gridbolt}</td>
                  <td className="bg-paper px-4 py-3 align-top text-ink-2">{row.tableplus}</td>
                  <td className="bg-paper px-4 py-3 align-top text-ink-2">{row.dbeaver}</td>
                  <td className="bg-paper px-4 py-3 align-top text-ink-2">{row.tabularis}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="mt-4 text-sm text-muted">
        See our open benchmark spec in <a href={`${GITHUB}/blob/main/docs/BENCHMARKS.md`} className="underline decoration-rule underline-offset-4 hover:text-ink">docs/BENCHMARKS.md</a> and exact engine compatibility in <a href={`${GITHUB}/blob/main/docs/ENGINES.md`} className="underline decoration-rule underline-offset-4 hover:text-ink">docs/ENGINES.md</a>.
      </p>
    </SectionShell>
  );
}
