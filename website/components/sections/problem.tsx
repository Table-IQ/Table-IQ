import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { AiEgressSchematic } from "@/components/schematics/ai-egress-svg";
import { pub } from "@/lib/site";

export function Problem() {
  return (
    <SectionShell id="ai" surface="paper-2" label="problem-title">
      <SectionHeading id="problem-title" title="Built-in BYOK AI. Your key. Or local Ollama.">
        Generate, explain, optimize, and fix SQL with your own API key or completely offline via Ollama. Zero credit resale, zero subscription lock-in.
      </SectionHeading>
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 lg:col-span-6">
          <AiEgressSchematic />
        </div>
        <figure className="min-w-0 rounded-card border border-rule bg-paper p-3 lg:col-span-6">
          <img
            src={pub("/img/ai-native-0817.png")}
            width={2640}
            height={1640}
            loading="lazy"
            className="h-auto w-full rounded-lg border border-rule"
            alt="Gridbolt generating and running SQL from a natural-language question"
          />
          <figcaption className="mt-3 px-1 text-xs text-muted">
            Real native capture showing generated SQL alongside manually verified results on synthetic data.
          </figcaption>
        </figure>
        <div className="rounded-card border border-rule bg-paper p-5 lg:col-span-12">
          <div className="grid gap-4 text-sm text-ink-2 sm:grid-cols-3 sm:gap-6">
            <div><strong className="block font-medium text-ink">Keychain BYOK</strong>Anthropic, OpenAI, Gemini &amp; OpenRouter keys stay in your OS keychain.</div>
            <div><strong className="block font-medium text-ink">Offline Ollama</strong>Run SQL generation locally on your hardware with zero egress.</div>
            <div><strong className="block font-medium text-ink">Schema-only preview</strong>Inspect the exact schema card sent — zero row values or credentials.</div>
          </div>
        </div>
      </div>
    </SectionShell>
  );
}
