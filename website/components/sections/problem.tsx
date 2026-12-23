import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { AiEgressSchematic } from "@/components/schematics/ai-egress-svg";
import { pub } from "@/lib/site";

export function Problem() {
  return (
    <SectionShell id="ai" surface="paper-2" label="problem-title" deferRender>
      <SectionHeading id="problem-title" title="Built-in BYOK AI. Your key. Or local Ollama.">
        Generate, explain, optimize, and fix SQL with your own API key or completely offline via Ollama. Zero credit resale, zero subscription lock-in.
      </SectionHeading>
      <div className="grid gap-8 lg:grid-cols-12 lg:items-stretch">
        <div className="min-w-0 lg:col-span-6">
          <AiEgressSchematic />
        </div>
        <figure className="flex min-w-0 flex-col rounded-card border border-rule bg-paper p-3 lg:col-span-6">
          <picture className="my-auto block">
            <source
              type="image/webp"
              srcSet={`${pub("/img/ai-native-0817-800.webp")} 800w, ${pub("/img/ai-native-0817-1200.webp")} 1200w, ${pub("/img/ai-native-0817-1600.webp")} 1600w`}
              sizes="(min-width: 1024px) 580px, 94vw"
            />
            <img
              src={pub("/img/ai-native-0817-1200.jpg")}
              srcSet={`${pub("/img/ai-native-0817-800.jpg")} 800w, ${pub("/img/ai-native-0817-1200.jpg")} 1200w, ${pub("/img/ai-native-0817-1600.jpg")} 1600w`}
              sizes="(min-width: 1024px) 580px, 94vw"
              width={1600}
              height={994}
              loading="lazy"
              decoding="async"
              className="h-auto w-full rounded-md border border-rule"
              alt="Gridbolt generating and running SQL from a natural-language question"
            />
          </picture>
          <figcaption className="mt-3 px-1 text-xs text-muted">
            Real native capture showing generated SQL alongside manually verified results on synthetic data.
          </figcaption>
        </figure>
        <div className="mt-4 border-t border-rule pt-6 lg:col-span-12">
          <div className="grid gap-6 text-sm text-ink-2 sm:grid-cols-3 md:gap-8">
            <div><strong className="mb-1 block text-base font-medium text-ink">Keychain BYOK</strong>Anthropic, OpenAI, Gemini &amp; OpenRouter keys stay in your OS keychain.</div>
            <div><strong className="mb-1 block text-base font-medium text-ink">Offline Ollama</strong>Run SQL generation locally on your hardware with zero egress.</div>
            <div><strong className="mb-1 block text-base font-medium text-ink">Schema-only preview</strong>Inspect the exact schema card sent — zero row values or credentials.</div>
          </div>
        </div>
      </div>
    </SectionShell>
  );
}
