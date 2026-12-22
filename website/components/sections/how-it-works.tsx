import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";

type WorkflowStep = {
  title: string;
  body: string;
};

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
    <SectionShell id="how" label="how-title" tight>
      <SectionHeading id="how-title" title="Connect. Query. Guard every write.">
        One crisp desktop workflow for both hands-on database engineering and AI-assisted coding sessions.
      </SectionHeading>
      <ol className="grid gap-4 md:grid-cols-3 md:gap-6">
        {STEPS.map((step, idx) => (
          <li key={step.title} className="border-t border-rule pt-4">
            <span className="inline-flex rounded-pill border border-rule bg-paper-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-signal tabular-nums">
              0{idx + 1}
            </span>
            <h3 className="mt-2.5 text-base font-medium text-ink">{step.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{step.body}</p>
          </li>
        ))}
      </ol>
    </SectionShell>
  );
}
