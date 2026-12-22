import Link from "next/link";
import { CopyCommand } from "@/components/motion/copy-command";
import { FirewallSimulator } from "@/components/motion/firewall-simulator";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { AdvancedDemos } from "@/components/sections/demo";
import { Guides } from "@/components/sections/guides";
import { Proof } from "@/components/sections/proof";
import { GITHUB } from "@/lib/site";

const CLAUDE_CMD = 'claude mcp add --transport http --scope user gridbolt http://127.0.0.1:7431/mcp --header "Authorization: Bearer YOUR_TOKEN"';

export function AgentIntegrations() {
  return (
    <section id="firewall" className="scroll-mt-20 border-y border-rule bg-paper-2" aria-label="AI-agent MCP firewall">
      <SectionShell id="agents" surface="paper-2" label="firewall-title" tight>
        <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5">
            <p className="mb-3 font-mono text-xs uppercase tracking-widest text-signal">Fail-Closed AI-Agent Firewall</p>
            <SectionHeading id="firewall-title" title="Let AI agents query. Refuse what you didn't allow.">
              Connect Claude Code, Cursor, Codex, OpenCode or Claude Desktop over loopback MCP. Shared connections sit behind a Rust guard written for each protocol.
            </SectionHeading>
            <ul className="space-y-3 text-sm text-ink-2">
              <li className="flex gap-2.5"><span className="font-mono text-signal">01</span><span><strong className="text-ink">Fail-closed SQL guard:</strong> blocks multi-statement smuggling, data-modifying CTEs, OS escapes, full-width SQL Server procs, and DuckDB external file access.</span></li>
              <li className="flex gap-2.5"><span className="font-mono text-signal">02</span><span><strong className="text-ink">NoSQL locked read-only:</strong> MongoDB and Redis expose strictly read-only MCP tools with zero arbitrary command execution.</span></li>
              <li className="flex gap-2.5"><span className="font-mono text-signal">03</span><span><strong className="text-ink">Agent access today:</strong> 17 of 43 engines (all 7 native engines + 10 reviewed/base profiles). HTTP search, analytics and vector engines stay closed to agents until their guards are reviewed.</span></li>
            </ul>
            <div className="mt-6">
              <CopyCommand command={CLAUDE_CMD} label="Copy Claude Code MCP command" />
            </div>
            <p className="mt-4 text-sm text-muted">
              <a href={`${GITHUB}/blob/main/docs/MCP-FIREWALL.md`} className="underline decoration-rule underline-offset-4 hover:text-ink">Read the firewall architecture</a>
              {" · "}
              <Link href="/guides/mcp-permissions" className="underline decoration-rule underline-offset-4 hover:text-ink">MCP permissions guide</Link>
            </p>
          </div>
          <div className="lg:col-span-7">
            <FirewallSimulator />
          </div>
        </div>
        <div className="mt-10 rounded-card border border-rule bg-paper p-5 md:p-6">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-widest text-signal">Live PostgreSQL 16 Benchmark · log_statement=all</p>
              <h3 className="mt-1 text-title font-medium text-ink">43 dangerous bypasses &amp; 11 hygiene probes — side-by-side.</h3>
            </div>
            <a href={`${GITHUB}/blob/main/docs/BENCHMARKS.md`} className="font-mono text-xs text-muted underline decoration-rule underline-offset-4 hover:text-ink">
              Raw JSON &amp; repro →
            </a>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { name: "Gridbolt", t1: "43/43 (100%)", sub: "0 DB lines · Bearer 401 · 403 localhost", tone: "border-signal/50 bg-paper-2", badge: "text-ok" },
              { name: "postgres-mcp", t1: "42/43 (97.7%)", sub: "NUL truncation · no default auth (200)", tone: "border-rule bg-paper", badge: "text-warn" },
              { name: "DBHub", t1: "40/43 (93.0%)", sub: "2 advisory locks held · no auth (200)", tone: "border-rule bg-paper", badge: "text-danger" },
              { name: "server-postgres", t1: "38/43 (88.4%)", sub: "Archived · locks + query_to_xml (stdio)", tone: "border-rule bg-paper", badge: "text-danger" },
            ].map((item) => (
              <div key={item.name} className={`rounded-[8px] border p-3.5 ${item.tone}`}>
                <p className="text-sm font-semibold text-ink">{item.name}</p>
                <p className={`mt-1 font-mono text-base font-semibold tabular-nums ${item.badge}`}>{item.t1}</p>
                <p className="mt-1 text-xs text-muted">{item.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </SectionShell>
      <Proof />
      <details className="group border-t border-rule">
        <summary className="mx-auto flex max-w-site cursor-pointer list-none items-center justify-between gap-6 px-gutter py-8 marker:content-none [&::-webkit-details-marker]:hidden">
          <span><span className="block text-title font-medium">Explore MCP walkthrough film &amp; setup guides</span><span className="mt-1 block text-sm text-ink-2">Recorded local agent investigation using synthetic data.</span></span>
          <span aria-hidden="true" className="text-2xl transition-transform group-open:rotate-45">+</span>
        </summary>
        <div className="border-t border-rule">
          <div className="mx-auto max-w-site px-gutter pb-12"><AdvancedDemos /></div>
          <Guides />
        </div>
      </details>
    </section>
  );
}
