import Link from "next/link";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { DemoCinema, type DemoClip } from "@/components/motion/demo-cinema";
import { DEMOS, DOWNLOAD_URL, GITHUB, pub } from "@/lib/site";

const CLIENT_DEMO = {
  title: "Gridbolt everyday database workflow",
  src: pub("/video/tableiq-launch-walkthrough-v5.mp4"),
  poster: pub("/video/tableiq-launch-walkthrough-v5-poster.jpg"),
  captions: pub("/video/tableiq-launch-walkthrough-v5.vtt"),
};

type FilmProps = { title: string; src: string; poster: string; captions: string };

export function Film({ title, src, poster, captions }: FilmProps) {
  return (
    <video controls playsInline preload="none" poster={poster} className="aspect-video w-full rounded-card border border-rule bg-paper-3" aria-label={title}>
      <source src={src} type="video/mp4" />
      <track kind="captions" src={captions} srcLang="en" label="English" default />
      <p>Your browser cannot play this recording. <a href={src}>Download the demo video</a>.</p>
    </video>
  );
}

const MICRO_CLIPS: DemoClip[] = [
  {
    id: "playground",
    num: "01",
    shortLabel: "Playground & In-Tx",
    title: "Playground DB, Rich Cell Drawer & In-Tx Sessions",
    caption: "Inspect JSON/timestamps in one click, then run BEGIN … SELECT inside a pinned tab transaction.",
    webm: pub("/video/clips/01-playground-rich-inspector.webm"),
    mp4: pub("/video/clips/01-playground-rich-inspector.mp4"),
  },
  {
    id: "mcp-block",
    num: "02",
    shortLabel: "MCP Firewall & Masking",
    title: "Fail-Closed MCP Firewall & PII Masking",
    caption: "2 cols masked on a benign read; WITH DELETE and DROP TABLE smuggling blocked live in Activity.",
    webm: pub("/video/clips/02-mcp-block-live.webm"),
    mp4: pub("/video/clips/02-mcp-block-live.mp4"),
  },
  {
    id: "staged",
    num: "03",
    shortLabel: "Staged ⌘S Approval",
    title: "Staged Agent Write Approval Queue",
    caption: "Agent UPDATE pauses with a non-executing EXPLAIN preview until you approve or reject.",
    webm: pub("/video/clips/03-staged-agent-approval.webm"),
    mp4: pub("/video/clips/03-staged-agent-approval.mp4"),
  },
  {
    id: "parquet",
    num: "04",
    shortLabel: "Local DuckDB Parquet",
    title: "Instant Local Parquet Inspector (DuckDB)",
    caption: "Browse 2,500-row .parquet views read-only and switch between SQLite & DuckDB in one window.",
    webm: pub("/video/clips/04-local-parquet-inspector.webm"),
    mp4: pub("/video/clips/04-local-parquet-inspector.mp4"),
  },
];

export function Demo() {
  return (
    <SectionShell id="demo" surface="paper-2" label="demo-title" tight>
      <SectionHeading id="demo-title" title="See Gridbolt live in seconds.">
        Real desktop captures from Gridbolt — Playground DB, live MCP firewall blocks, staged agent approvals, and local Parquet inspection on synthetic data.
      </SectionHeading>
      <DemoCinema clips={MICRO_CLIPS} />
      <details className="group mt-6 overflow-hidden rounded-card border border-rule bg-paper">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 bg-paper-2 px-4 py-3 text-sm font-medium text-ink marker:content-none [&::-webkit-details-marker]:hidden">
          <span>Watch full narrated walkthrough <span className="ml-1 font-mono text-[11px] font-normal text-muted">(captions enabled)</span></span>
          <span aria-hidden="true" className="text-xl text-muted transition-transform group-open:rotate-45">+</span>
        </summary>
        <div className="border-t border-rule p-3 md:p-4">
          <Film {...CLIENT_DEMO} />
        </div>
      </details>
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-sm">
        <a href={DOWNLOAD_URL} className="font-semibold text-signal underline underline-offset-4">Download Gridbolt</a>
        <a href={CLIENT_DEMO.src} download className="underline underline-offset-4">Download video</a>
        <Link href="/launch-films" className="underline underline-offset-4">All demo cuts</Link>
        <a href={`${GITHUB}/issues/new?template=beta-feedback.yml`} className="underline underline-offset-4">Share feedback</a>
      </div>
    </SectionShell>
  );
}

export function AdvancedDemos() {
  return (
    <div className="mt-10">
      <h3 className="mb-6 text-xl font-semibold text-ink">MCP walkthrough films</h3>
      <div className="grid gap-8 lg:grid-cols-2">
        {DEMOS.map((demo) => <article key={demo.id}>
          <Film {...demo} />
          <h4 className="mt-4 text-lg font-semibold text-ink">{demo.title}</h4>
          <p className="mt-2 text-ink-2">{demo.description}</p>
          <p className="mt-2 text-sm text-muted">{demo.duration} seconds · Created with {demo.maker}</p>
          <a className="mt-3 inline-block text-sm underline underline-offset-4" href={demo.src} download>Download this video</a>
        </article>)}
      </div>
      <p className="mt-6 text-sm text-muted">Recorded from earlier preview builds (TableIQ v0.8.15) on synthetic data.</p>
    </div>
  );
}
