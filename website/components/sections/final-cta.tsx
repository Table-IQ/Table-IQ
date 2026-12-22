import { SectionShell } from "@/components/blocks/section-shell";
import { Button } from "@/components/ui/button";
import { DOWNLOAD_URL, GITHUB, PLATFORM_STATUS, PREVIEW, pub } from "@/lib/site";

export function FinalCta() {
  return (
    <SectionShell id="download" surface="paper-3" label="download-title" tight>
      <div className="grid items-center gap-8 md:grid-cols-12">
        <img src={pub("/img/brand/app-icon.png")} alt="Gridbolt app icon" width={80} height={80} loading="lazy" className="rounded-2xl md:col-span-1" />
        <div className="md:col-span-7">
          <h2 id="download-title" className="text-section font-medium">One workbench. Fail-closed agent access.</h2>
          <p className="mt-4 text-ink-2">Download Gridbolt free under the MIT License. Zero accounts, zero telemetry, unlimited tabs and connections across 43 databases &amp; profiles.</p>
          <p className="mt-3 text-sm text-muted">Latest build: v{PREVIEW.version} · {PLATFORM_STATUS}</p>
        </div>
        <div className="flex flex-wrap gap-4 md:col-span-4 md:justify-end">
          <Button href={DOWNLOAD_URL}>Download for Apple Silicon</Button>
          <Button href={GITHUB} variant="secondary">View on GitHub</Button>
        </div>
      </div>
    </SectionShell>
  );
}
