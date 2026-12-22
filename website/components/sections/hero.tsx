import { ProductShot } from "@/components/blocks/product-shot";
import { HeroConduitSvg } from "@/components/schematics/hero-conduit-svg";
import { Button } from "@/components/ui/button";
import { ENGINE_STRIP, ENGINE_TOTAL } from "@/lib/engines";
import { CREATOR_NAME, CREATOR_URL, DOWNLOAD_URL, GITHUB, PREVIEW } from "@/lib/site";

export function Hero() {
  const moreCount = ENGINE_TOTAL - ENGINE_STRIP.length;
  return (
    <section aria-labelledby="hero-title" className="overflow-hidden bg-paper">
      <div className="mx-auto max-w-site px-gutter pt-6 pb-10 md:pt-12 md:pb-16">
        <div className="mx-auto max-w-4xl text-center">
          <p className="hero-rise mb-3.5 inline-flex items-center gap-2 rounded-[4px] border border-rule bg-paper-2 px-3 py-1 font-mono text-[11px] text-ink-2 sm:mb-4 sm:text-xs">
            <span className="inline-block size-1.5 rounded-full bg-signal" aria-hidden="true" />
            MIT Open Source · v{PREVIEW.version} · macOS, Windows &amp; Linux
          </p>
          <h1 id="hero-title" className="hero-rise mx-auto max-w-3xl text-display font-medium text-balance text-ink">
            The database workbench with a firewall for your coding agents.
          </h1>
          <p className="hero-rise-2 mx-auto mt-4 max-w-[640px] text-lead text-ink-2 sm:mt-5">
            One fast, free desktop app to view and manage 43 databases — while letting AI coding assistants safely read your data without risking accidental edits or leaks.
          </p>
          <div className="hero-rise-2 mt-6 flex flex-wrap items-center justify-center gap-2.5 sm:mt-7 sm:gap-3">
            <Button href={DOWNLOAD_URL}>Download v{PREVIEW.version}</Button>
            <Button href={PREVIEW.releaseUrl} variant="secondary">All Platforms</Button>
            <Button href={GITHUB} variant="text">View on GitHub</Button>
          </div>
          <p className="hero-rise-2 mx-auto mt-3.5 text-xs text-muted">
            Free &amp; MIT · macOS, Windows &amp; Linux · Zero accounts · Works with Claude Code, Cursor, Codex &amp; OpenCode · Built by <a href={CREATOR_URL} className="text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink">{CREATOR_NAME}</a>
          </p>
          <div className="hero-rise-2 mt-5 flex flex-nowrap items-center justify-start gap-2 overflow-x-auto pb-1 sm:mt-6 sm:flex-wrap sm:justify-center sm:overflow-visible sm:pb-0">
            {ENGINE_STRIP.map((e) => (
              <a
                key={e.label}
                href="#engines"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-rule bg-paper-2 px-2.5 py-1 font-mono text-xs text-ink-2 transition-colors hover:border-ink-2 hover:text-ink"
              >
                <span className="grid size-4 shrink-0 place-items-center rounded-[3px] bg-pearl">
                  <img src={e.src} alt="" width={12} height={12} className="size-3 object-contain" />
                </span>
                {e.label}
              </a>
            ))}
            <a
              href="#engines"
              className="inline-flex shrink-0 items-center rounded-[6px] border border-rule bg-paper-2 px-2.5 py-1 font-mono text-xs text-signal transition-colors hover:border-signal"
            >
              +{moreCount} more
            </a>
          </div>
        </div>
        <div className="hero-rise-3 mt-7 md:mt-10">
          <figure className="rounded-[10px] border border-rule bg-paper-2 p-1.5 shadow-2xl">
            <HeroConduitSvg />
            <ProductShot
              name="hero"
              priority
              framed={false}
              sizes="(min-width: 1440px) 1312px, 92vw"
              width={2360}
              height={1475}
              alt="Gridbolt interface showing an orders table, schema sidebar, Apache Arrow data grid and table inspector"
            />
            <figcaption className="mt-2.5 text-center text-xs text-muted">
              Gridbolt v{PREVIEW.version} preview (27.4 MB Apple Silicon DMG; Windows &amp; Linux installers on Releases). Signed Universal macOS ships in v0.9.0.
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
