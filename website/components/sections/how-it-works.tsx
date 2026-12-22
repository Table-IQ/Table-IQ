import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { WorkflowCards, type WorkflowStep } from "@/components/schematics/workflow-cards-svg";

const STEPS: WorkflowStep[] = [
  {
    title: "Connect in seconds",
    body: "Paste a URL, import from TablePlus or DBeaver, launch a Playground DB, or tunnel over SSH.",
  },
  {
    title: "Browse & write SQL",
    body: "Unlimited tabs, pinned In Tx sessions, Rich Cell Drawer for JSON, and instant ⌘K jump.",
  },
  {
    title: "Review edits & agent calls",
    body: "Preview BEGIN … COMMIT diffs (⌘S). Share databases over MCP with read-only defaults & PII masking.",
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
