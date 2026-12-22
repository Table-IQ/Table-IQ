import Link from "next/link";
import { AgentConnectTabs } from "@/components/motion/agent-connect-tabs";
import { FirewallSimulator } from "@/components/motion/firewall-simulator";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { AdvancedDemos } from "@/components/sections/demo";
import { Guides } from "@/components/sections/guides";
import { Proof } from "@/components/sections/proof";
import { GITHUB } from "@/lib/site";

export function AgentIntegrations() {
  return (
    <section id="firewall" className="scroll-mt-20 border-y border-rule bg-paper-2" aria-label="AI-agent MCP firewall">
      <SectionShell id="agents" surface="paper-2" label="firewall-title" tight>
        <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="min-w-0 lg:col-span-5">
            <p className="mb-3 font-mono text-xs uppercase tracking-widest text-signal">Fail-Closed AI-Agent Firewall</p>
            <SectionHeading wide id="firewall-title" title="Let AI agents query. Refuse what you didn't allow.">
              Connect Claude Code, Cursor, Codex, OpenCode or Claude Desktop over loopback MCP. Shared connections sit behind a Rust guard written for each protocol.
            </SectionHeading>
            <ul className="space-y-2.5 text-sm text-ink-2">
              <li className="flex gap-2.5"><span className="font-mono text-signal">01</span><span><strong className="text-ink">Fail-closed SQL guard:</strong> blocks write smuggling, OS escapes, and file reads before the DB.</span></li>
              <li className="flex gap-2.5"><span className="font-mono text-signal">02</span><span><strong className="text-ink">NoSQL locked read-only:</strong> MongoDB &amp; Redis expose read-only tools — zero raw commands.</span></li>
              <li className="flex gap-2.5"><span className="font-mono text-signal">03</span><span><strong className="text-ink">17 of 43 engines open:</strong> 7 native + 10 reviewed profiles; HTTP engines stay closed today.</span></li>
            </ul>
            <AgentConnectTabs />
            <p className="mt-4 text-sm text-muted">
              <a href={`${GITHUB}/blob/main/docs/MCP-FIREWALL.md`} className="underline decoration-rule underline-offset-4 hover:text-ink">Read the firewall architecture</a>
              {" · "}
              <Link href="/guides/mcp-permissions" className="underline decoration-rule underline-offset-4 hover:text-ink">MCP permissions guide</Link>
            </p>
          </div>
          <div className="min-w-0 lg:col-span-7">
            <FirewallSimulator />
          </div>
        </div>
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
          <p className="font-mono text-xs text-ink-2">
            <span className="text-ok font-semibold">Live PG 16 benchmark:</span>{" "}
            Gridbolt <span className="font-semibold text-ink tabular-nums">43/43</span> Tier 1 blocked ·{" "}
            <span className="tabular-nums">0</span> DB log lines · Bearer 401 · Origin 403
          </p>
          <a href="#compare" className="shrink-0 font-mono text-xs text-signal underline decoration-rule underline-offset-4 hover:text-ink">
            See 4-server comparison →
          </a>
        </div>
      </SectionShell>
      <Proof />
      <details className="group border-t border-rule">
        <summary className="mx-auto flex max-w-site cursor-pointer list-none items-center justify-between gap-6 px-gutter py-5 marker:content-none [&::-webkit-details-marker]:hidden">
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
