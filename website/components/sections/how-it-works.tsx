import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { WorkflowCards, type WorkflowStep } from "@/components/schematics/workflow-cards-svg";

const STEPS: WorkflowStep[] = [
  {
    title: "Connect in seconds",
    body: "Paste a connection URL, import directly from TablePlus or DBeaver, spin up a 1-click Playground DB, open a local SQLite or DuckDB file, or tunnel over SSH with host-key verification.",
  },
  {
    title: "Browse & write SQL",
    body: "Open all the tabs you need with zero paywalls, keep transactions pinned with In Tx sessions, inspect JSON and timestamps in the Rich Cell Drawer, and jump anywhere with ⌘K.",
  },
  {
    title: "Review edits & agent calls",
    body: "Stage grid changes into an explicit BEGIN … COMMIT preview (⌘S). Share chosen connections over loopback MCP with read-only defaults, PII masking, and live Activity visibility.",
  },
];

export function HowItWorks() {
  return (
    <SectionShell id="how" label="how-title">
      <SectionHeading id="how-title" title="Connect. Query. Guard every write.">
        One crisp desktop workflow for both hands-on database engineering and AI-assisted coding sessions.
      </SectionHeading>
      <WorkflowCards steps={STEPS} />
    </SectionShell>
  );
}
