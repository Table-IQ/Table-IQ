import { ProductShot } from "@/components/blocks/product-shot";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { pub } from "@/lib/site";

export function Proof() {
  return (
    <SectionShell id="mcp-preview" surface="paper-3" label="proof-title" tight>
      <SectionHeading id="proof-title" title="Every agent call, visible and auditable.">
        Inspect redacted SQL, row counts, latency, client label, and exact guard refusals right inside the workbench.
      </SectionHeading>
      <ul className="mb-8 grid gap-6 text-ink-2 md:grid-cols-3">
        <li><strong className="block font-medium text-ink">Explicit allowlists.</strong> Share only selected connections in Settings → MCP. Unshared databases stay invisible.</li>
        <li><strong className="block font-medium text-ink">Inspect recent calls.</strong> Open MCP Activity from the toolbar or <kbd>⌘K</kbd> to see every tool call live.</li>
        <li><strong className="block font-medium text-ink">Verify outcomes.</strong> Distinguish successful reads, timeouts, and fail-closed write refusals instantly.</li>
      </ul>
      <figure className="rounded-card border border-rule bg-paper p-3 md:p-4">
        <ProductShot name="mcp" sizes="100vw" width={2360} height={688} alt="Gridbolt MCP Activity tab displaying read queries and a blocked UPDATE statement" />
        <figcaption className="mt-4 max-w-3xl px-1 text-sm text-ink-2">
          In-memory ring of the last 1,000 calls with redacted SQL (capped at 4 KiB). No full result sets retained.
        </figcaption>
      </figure>
      <a href={pub("/video/tableiq-argo-mcp-56s.mp4")} className="mt-6 inline-flex min-h-11 items-center font-semibold text-signal underline decoration-rule underline-offset-4 hover:text-ink">Watch the 56-second MCP walkthrough</a>
    </SectionShell>
  );
}
