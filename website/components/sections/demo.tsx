import Link from "next/link";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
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

const MICRO_CLIPS = [
  {
    id: "playground",
    title: "Playground DB, Rich Cell Drawer & In-Tx Sessions",
    caption: "Inspect JSON/timestamps in one click, then run BEGIN … SELECT inside a pinned tab transaction.",
    webm: pub("/video/clips/01-playground-rich-inspector.webm"),
    mp4: pub("/video/clips/01-playground-rich-inspector.mp4"),
  },
  {
    id: "mcp-block",
    title: "Fail-Closed MCP Firewall & PII Masking",
    caption: "2 cols masked on a benign read; WITH DELETE and DROP TABLE smuggling blocked live in Activity.",
    webm: pub("/video/clips/02-mcp-block-live.webm"),
    mp4: pub("/video/clips/02-mcp-block-live.mp4"),
  },
  {
    id: "staged",
    title: "Staged Agent Write Approval Queue",
    caption: "Agent UPDATE pauses with a non-executing EXPLAIN preview until you approve or reject.",
    webm: pub("/video/clips/03-staged-agent-approval.webm"),
    mp4: pub("/video/clips/03-staged-agent-approval.mp4"),
  },
  {
    id: "parquet",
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
      <div className="mb-10 grid gap-5 md:grid-cols-2">
        {MICRO_CLIPS.map((clip) => (
          <figure key={clip.id} className="overflow-hidden rounded-card border border-rule bg-paper">
            <video autoPlay loop muted playsInline preload="metadata" className="aspect-[16/9.5] w-full bg-paper-3 object-cover" aria-label={clip.title}>
              <source src={clip.webm} type="video/webm" />
              <source src={clip.mp4} type="video/mp4" />
            </video>
            <figcaption className="border-t border-rule px-4 py-3">
              <p className="text-sm font-medium text-ink">{clip.title}</p>
              <p className="mt-1 text-xs text-ink-2">{clip.caption}</p>
            </figcaption>
          </figure>
        ))}
      </div>
      <Film {...CLIENT_DEMO} />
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
