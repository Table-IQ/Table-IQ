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
        <div className="rounded-card border border-rule bg-paper p-5 md:p-6 lg:col-span-12">
          <h3 className="text-base font-medium text-ink">Five providers out of the box</h3>
          <ol className="mt-4 grid list-decimal gap-4 pl-5 text-sm text-ink-2 md:grid-cols-3 md:gap-8">
            <li>Anthropic, OpenAI, Google Gemini, or OpenRouter with keys stored in your OS keychain.</li>
            <li>Local Ollama for fully offline SQL generation and explanation on your own hardware.</li>
            <li>Egress preview shows the exact schema card sent before every prompt — zero row values or credentials included.</li>
          </ol>
        </div>
      </div>
    </SectionShell>
  );
}
