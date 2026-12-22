import { SectionShell } from "@/components/blocks/section-shell";
import { ArrowPipeline } from "@/components/motion/arrow-pipeline";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { ENGINE_TOTAL } from "@/lib/engines";
import { GITHUB } from "@/lib/site";

const STATS = [
  { value: String(ENGINE_TOTAL), label: "databases & cloud profiles" },
  { value: "73.4 MB", label: "arm64 .app (27.4 MB DMG)" },
  { value: "0.70 ms", label: "20M-row Postgres keyset → Arrow IPC" },
  { value: "1.21 µs", label: "Rust MCP guard (601 payloads)" },
];

export function WhyUs() {
  return (
    <div className="border-y border-rule">
      <SectionShell id="architecture" surface="paper" label="why-title">
        <Reveal className="grid gap-10 lg:grid-cols-2 lg:gap-8">
          <h2 id="why-title" className="text-section font-medium text-balance text-ink">
            Engineered in Rust.<br />Streamed with Arrow.<br />MIT open source.
          </h2>
          <div className="space-y-4 text-lead text-ink-2">
            <p>
              Native Rust and Apache Arrow replace Electron and JVM overhead — opening in 311 ms with zero tab paywalls, completely free under MIT.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button href={`${GITHUB}/blob/main/docs/BENCHMARKS.md`} variant="secondary">
                Benchmark methodology
              </Button>
              <Button href="/license" variant="secondary">
                MIT License
              </Button>
            </div>
          </div>
        </Reveal>
        <ArrowPipeline />
        <div className="mt-10 grid grid-cols-2 gap-5 sm:gap-8 md:mt-14 lg:grid-cols-4">
          {STATS.map((stat) => (
            <div key={stat.label} className="border-t border-rule pt-5">
              <p className="text-section font-medium text-ink tabular-nums">{stat.value}</p>
              <p className="mt-2 text-muted">{stat.label}</p>
            </div>
          ))}
        </div>
      </SectionShell>
    </div>
  );
}
