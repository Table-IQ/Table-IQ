import { useId } from "react";
import { Button } from "@/components/ui/button";
import { DOWNLOAD_URL, GITHUB, PLATFORM_STATUS, PREVIEW, pub } from "@/lib/site";

const PLATFORM_PILLS = [
  "macOS arm64 DMG · 27.4 MB",
  "Windows x64 · .exe NSIS",
  "Linux x86_64 · .deb / .AppImage",
];

export function FinalCta() {
  const uid = useId().replace(/:/g, "");
  const gridPatternId = `cta-grid-${uid}`;

  return (
    <section
      id="download"
      aria-labelledby="download-title"
      className="relative scroll-mt-16 overflow-hidden border-t border-rule bg-paper-3 text-ink"
    >
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
        width="100%"
        height="100%"
      >
        <defs>
          <pattern id={gridPatternId} width="48" height="48" patternUnits="userSpaceOnUse">
            <path
              d="M 48 0 L 0 0 0 48"
              fill="none"
              stroke="var(--rule)"
              strokeWidth="1"
              strokeOpacity="0.48"
            />
            <path
              d="M 0 0 L 4 0 M 0 0 L 0 4"
              fill="none"
              stroke="var(--ink-2)"
              strokeWidth="1"
              strokeOpacity="0.2"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />
      </svg>

      <div className="relative mx-auto max-w-site px-gutter py-16 md:py-24">
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center lg:col-span-7">
            <img
              src={pub("/img/brand/app-icon.png")}
              alt="Gridbolt app icon"
              width={80}
              height={80}
              loading="lazy"
              className="shrink-0 rounded-2xl border border-rule bg-paper-2"
            />
            <div className="min-w-0">
              <h2 id="download-title" className="text-section font-medium text-balance">
                One workbench. Fail-closed agent access.
              </h2>
              <p className="mt-4 max-w-[60ch] text-ink-2">
                Download Gridbolt free under the MIT License for macOS (Apple Silicon), Windows x64, and Linux x86_64. Zero accounts, zero telemetry, unlimited tabs and connections across 43 databases &amp; profiles.
              </p>
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="Available preview installers">
                {PLATFORM_PILLS.map((pill) => (
                  <li
                    key={pill}
                    className="inline-flex items-center rounded-pill border border-rule bg-paper-2 px-2.5 py-1 font-mono text-xs text-ink-2"
                  >
                    {pill}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted">
                Latest build: v{PREVIEW.version} · {PLATFORM_STATUS}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:col-span-5 lg:justify-end">
            <Button href={DOWNLOAD_URL}>Download Apple Silicon DMG</Button>
            <Button href={PREVIEW.releaseUrl} variant="secondary">All Releases</Button>
            <Button href={GITHUB} variant="text">View on GitHub</Button>
          </div>
        </div>
      </div>
    </section>
  );
}
