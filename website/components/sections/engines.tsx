import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { EngineExplorer } from "@/components/schematics/engine-explorer";
import { ENGINE_GROUPS, ENGINE_TOTAL } from "@/lib/engines";

export function Engines() {
  return (
    <SectionShell id="engines" label="engines-title" deferRender>
      <SectionHeading id="engines-title" title={`${ENGINE_TOTAL} engines. Here's exactly what works on each.`}>
        7 native engines, 26 Postgres/MySQL profiles, and 10 read-only HTTP engines. 17 of {ENGINE_TOTAL} open to AI agents today.
      </SectionHeading>
      <EngineExplorer groups={ENGINE_GROUPS} total={ENGINE_TOTAL} />
    </SectionShell>
  );
}
