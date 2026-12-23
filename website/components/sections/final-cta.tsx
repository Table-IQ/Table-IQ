import { SectionShell } from "@/components/blocks/section-shell";
import { PlatformTable, SmartDownload } from "@/components/motion/smart-download";
import { Button } from "@/components/ui/button";
import { GITHUB, PLATFORM_STATUS, PREVIEW, pub } from "@/lib/site";

export function FinalCta() {
  return (
    <SectionShell id="download" surface="paper" label="download-title" deferRender>
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="min-w-0 lg:col-span-6">
          <img
            src={pub("/img/brand/app-icon.png")}
            alt="Gridbolt app icon"
            width={64}
            height={64}
            loading="lazy"
            decoding="async"
            className="mb-6 size-16 rounded-2xl border border-rule bg-paper-2"
          />
          <h2 id="download-title" className="text-section font-medium text-balance">
            One workbench. Fail&#8209;closed agent access.
          </h2>
          {/* Keep this availability <p> strictly first inside #download for seo.py llms.txt scraping. */}
          <p className="mt-4 max-w-[54ch] text-lead text-pretty text-ink-2">
            Download Gridbolt free under the MIT License for macOS (Apple Silicon), Windows x64, and Linux x86_64. Zero accounts, zero telemetry, unlimited tabs and connections across 43 databases &amp; profiles.
          </p>
          <p className="mt-4 text-sm text-muted">
            Latest build: v{PREVIEW.version} · {PLATFORM_STATUS}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Button href={PREVIEW.releaseUrl} variant="secondary">All Releases</Button>
            <Button href={GITHUB} variant="text">View on GitHub</Button>
          </div>
        </div>

        <div className="min-w-0 rounded-card border border-rule bg-paper-2 p-5 sm:p-6 lg:col-span-6">
          <SmartDownload variant="block" />
          <PlatformTable />
        </div>
      </div>
    </SectionShell>
  );
}
