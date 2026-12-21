import { StepItem } from "@/components/blocks/items";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { Reveal } from "@/components/motion/reveal";

const STEPS = [
  { title: "Connect in seconds", body: "Paste a connection URL, open a local SQLite or DuckDB file, or tunnel over SSH with host-key verification. Phase 2 adds a 1-click Playground DB plus TablePlus & DBeaver import." },
  { title: "Browse & write SQL", body: "Open all the tabs you need with zero paywalls. Keyset paging keeps deep tables responsive, and ⌘K jumps anywhere instantly." },
  { title: "Review edits & agent calls", body: "Stage grid changes into an explicit transaction preview (⌘S). Share chosen connections over loopback MCP with read-only defaults and live Activity visibility." },
];

export function HowItWorks() {
  return (
    <SectionShell id="how" label="how-title">
      <SectionHeading id="how-title" title="Connect. Query. Guard every write.">
        One crisp desktop workflow for both hands-on database engineering and AI-assisted coding sessions.
      </SectionHeading>
      <ol className="grid gap-10 md:grid-cols-3 md:gap-8">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <Reveal delay={i * 0.08}>
              <StepItem n={i + 1} title={s.title}>{s.body}</StepItem>
            </Reveal>
          </li>
        ))}
      </ol>
    </SectionShell>
  );
}
