import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { EngineMark } from "@/components/blocks/engine-mark";
import { EngineExplorer } from "@/components/schematics/engine-explorer";
import { ENGINE_GROUPS, ENGINE_STRIP, ENGINE_TOTAL } from "@/lib/engines";

export function Engines() {
  return (
    <SectionShell id="engines" label="engines-title">
      <SectionHeading id="engines-title" title={`${ENGINE_TOTAL} engines. Here's exactly what works on each.`}>
        7 native engines (PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB, Redis) with full browsing, editing and MCP guards. 26 Postgres/MySQL-compatible profiles (15 verified, 11 Beta). 10 HTTP search, analytics and vector engines (read-only, closed to agents today).
      </SectionHeading>
      <p className="text-sm text-muted">Agent access today: 17 of {ENGINE_TOTAL} engines</p>
      <ul className="mt-5 flex flex-wrap items-center gap-3">
        {ENGINE_STRIP.map((e) => (
          <li key={e.label}><EngineMark engine={e} size="lg" alt={e.label} /></li>
        ))}
        <li>
          <a href="#engine-list" className="text-sm text-ink underline decoration-rule underline-offset-4 hover:decoration-signal">
            +{ENGINE_TOTAL - ENGINE_STRIP.length} more
          </a>
        </li>
      </ul>
      <EngineExplorer groups={ENGINE_GROUPS} total={ENGINE_TOTAL} />
    </SectionShell>
  );
}
