import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { LinkCard } from "@/components/ui/card";

export function Guides() {
  return (
    <SectionShell id="guides" surface="paper-2" label="guides-title">
      <SectionHeading id="guides-title" title="Guides & MCP documentation.">
        Step-by-step walkthroughs for connecting coding agents safely and verifying every guard layer.
      </SectionHeading>
      <div className="grid gap-6 md:grid-cols-2">
        <LinkCard href="/guides/postgres-investigation" title="Investigate a Postgres data issue with your agent">
          Connect Claude Code, inspect paid orders pending shipment, and verify the SQL inside Gridbolt.
        </LinkCard>
        <LinkCard href="/guides/mcp-permissions" title="Understand MCP permissions & engine controls">
          Connection allowlists, bearer auth, refused writes, and engine-specific read-only boundaries.
        </LinkCard>
      </div>
    </SectionShell>
  );
}
