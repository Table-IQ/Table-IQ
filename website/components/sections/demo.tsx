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

export function Demo() {
  return (
    <SectionShell id="demo" surface="paper-2" label="demo-title" tight>
      <SectionHeading id="demo-title" title="See it run in 75 seconds.">
        Inspect schemas, open unlimited tabs, run SQL, try optional BYOK AI, and inspect live MCP Activity — real desktop recordings on synthetic data.
      </SectionHeading>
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
