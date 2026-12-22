import { StatItem } from "@/components/blocks/items";
import { SectionShell } from "@/components/blocks/section-shell";
import { ArrowPipeline } from "@/components/motion/arrow-pipeline";
import { Reveal } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { ENGINE_TOTAL } from "@/lib/engines";
import { GITHUB } from "@/lib/site";

export function WhyUs() {
  return (
    <SectionShell id="architecture" surface="band" label="why-title">
      <Reveal className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        <h2 id="why-title" className="text-section font-medium text-balance">Engineered in Rust.<br />Streamed with Arrow.<br />MIT open source.</h2>
        <div className="space-y-4 text-lead text-band-muted">
          <p>Native Rust drivers talk straight to your database, pack rows into Apache Arrow RecordBatches, and push raw IPC bytes to a canvas-rendered grid. No Electron runtime, no JVM startup tax, no base64 JSON bottleneck.</p>
          <p>Every database engine, unlimited tabs, SSH tunnels, staged edits, BYOK AI, and the adversarial MCP firewall stay completely free under the MIT License.</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button href={`${GITHUB}/blob/main/docs/BENCHMARKS.md`} variant="inverse">Benchmark methodology</Button>
            <Button href="/license" variant="inverse">MIT License</Button>
          </div>
        </div>
      </Reveal>
      <ArrowPipeline />
      <div className="mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        <StatItem value={String(ENGINE_TOTAL)} label="databases & cloud profiles" />
        <StatItem value="73 MB" label="arm64 .app (27 MB DMG, v0.8.17)" />
        <StatItem value="0.70 ms" label="20M-row Postgres keyset → Arrow IPC" />
        <StatItem value="1.21 µs" label="Rust MCP guard (601 payloads)" />
      </div>
    </SectionShell>
  );
}
