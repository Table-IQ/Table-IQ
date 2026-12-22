import { ProductShot } from "@/components/blocks/product-shot";
import { SmartDownload, SmartDownloadCaption } from "@/components/motion/smart-download";
import { Button } from "@/components/ui/button";
import { ENGINE_STRIP, ENGINE_TOTAL } from "@/lib/engines";
import { CREATOR_NAME, CREATOR_URL, GITHUB, MAC_DMG_SIZE, PREVIEW } from "@/lib/site";

export function Hero() {
  const featured = ENGINE_STRIP.slice(0, 6);
  const moreSix = ENGINE_TOTAL - 6;
  const moreThree = ENGINE_TOTAL - 3;
  return (
    <section aria-labelledby="hero-title" className="overflow-hidden bg-paper">
      <div className="mx-auto max-w-site px-gutter pt-8 pb-12 md:pt-10 md:pb-20">
        <div className="mx-auto max-w-4xl text-center">
          <p className="hero-rise mb-4 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-md border border-rule bg-paper-2 px-3 py-1 font-mono text-xs text-ink-2 sm:flex-nowrap">
            <span className="inline-block size-1.5 shrink-0 rounded-full bg-signal" aria-hidden="true" />
            <span className="whitespace-nowrap">MIT · v{PREVIEW.version} · macOS, Windows &amp; Linux</span>
            <span className="hidden whitespace-nowrap sm:inline">· Zero accounts</span>
          </p>
          <h1 id="hero-title" className="hero-rise mx-auto max-w-4xl text-display font-medium text-balance text-ink">
            The database workbench with a firewall for your coding agents.
          </h1>
          <p className="hero-rise-2 mx-auto mt-4 max-w-[40rem] text-lead text-pretty text-ink-2">
            One fast, free desktop app to view and manage 43 databases — while letting AI coding assistants safely read your data without risking accidental edits or leaks.
          </p>
          <div className="hero-rise-2 mt-6 flex flex-col items-center">
            <div className="flex flex-wrap items-center justify-center gap-4">
              <SmartDownload variant="hero" />
              <Button href={GITHUB} variant="text">Star on GitHub</Button>
            </div>
            <SmartDownloadCaption />
          </div>
          <p className="hero-rise-2 mx-auto mt-2.5 text-xs text-muted">
            Works with Claude Code, Cursor, Codex &amp; OpenCode · Built by <a href={CREATOR_URL} className="text-ink-2 underline decoration-rule underline-offset-4 hover:text-ink">{CREATOR_NAME}</a>
          </p>
          <div className="hero-rise-2 mt-4 flex flex-wrap items-center justify-center gap-2">
            {featured.map((e, i) => (
              <a
                key={e.label}
                href="#engines"
                className={`${i >= 3 ? "hidden sm:inline-flex" : "inline-flex"} shrink-0 items-center gap-1.5 rounded-md border border-rule bg-paper-2 px-2.5 py-1 font-mono text-xs text-ink-2 transition-colors hover:border-ink-2 hover:text-ink`}
              >
                <span className="grid size-4 shrink-0 place-items-center rounded-pill bg-pearl">
                  <img src={e.src} alt="" width={12} height={12} className="size-3 object-contain" />
                </span>
                {e.label}
              </a>
            ))}
            <a
              href="#engines"
              className="inline-flex shrink-0 items-center rounded-md border border-rule bg-paper-2 px-2.5 py-1 font-mono text-xs text-signal transition-colors hover:border-signal"
            >
              <span className="sm:hidden">+{moreThree} more</span>
              <span className="hidden sm:inline">+{moreSix} more</span>
            </a>
          </div>
        </div>
        <div className="hero-rise-3 mt-8 md:mt-10">
          <figure className="rounded-card border border-rule bg-paper-2 p-2 shadow-2xl">
            <ProductShot
              name="hero"
              priority
              framed={false}
              sizes="(min-width: 1240px) 1160px, 94vw"
              width={2360}
              height={1475}
              alt="Gridbolt interface showing an orders table, schema sidebar, Apache Arrow data grid and table inspector"
            />
            <figcaption className="mt-3 text-center text-xs text-muted">
              Gridbolt v{PREVIEW.version} preview ({MAC_DMG_SIZE} Apple Silicon DMG; Windows &amp; Linux installers below). Signed Universal macOS ships in v0.9.0.
            </figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
