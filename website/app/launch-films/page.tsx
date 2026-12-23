import Link from "next/link";
import { JsonLd } from "@/components/blocks/json-ld";
import { Film } from "@/components/sections/demo";
import { pageMeta } from "@/lib/meta";
import { APP_ID, GITHUB, SITE, graph, pub } from "@/lib/site";

const DESCRIPTION = "Watch the two Gridbolt walkthrough recordings: the everyday database client flow and the local MCP agent investigation.";
export const metadata = pageMeta("/launch-films", "Gridbolt demo films", DESCRIPTION);
const schema = graph({
  "@type": "WebPage", name: "Gridbolt demo films", url: `${SITE}/launch-films/`,
  description: DESCRIPTION, about: { "@id": APP_ID },
});

const FILMS = [
  {
    id: "walkthrough",
    title: "Guided walkthrough",
    duration: "75 seconds",
    description: "Follow real table and schema navigation, SQL entry, manual Run, optional BYOK AI, and live MCP Activity.",
    maker: "HyperFrames + Argo capture",
    src: pub("/video/tableiq-launch-walkthrough-v5.mp4"),
    poster: pub("/video/tableiq-launch-walkthrough-v5-poster.webp"),
    captions: pub("/video/tableiq-launch-walkthrough-v5.vtt"),
  },
  {
    id: "mcp",
    title: "Narrated MCP walkthrough",
    duration: "56 seconds",
    description: "Connect an agent via MCP, inspect every SQL call in Activity, and verify the returned rows manually.",
    maker: "Argo capture",
    src: pub("/video/tableiq-argo-mcp-56s.mp4"),
    poster: pub("/video/tableiq-argo-poster.webp"),
    captions: pub("/video/tableiq-argo.vtt"),
  },
];

export default function LaunchFilmsPage() {
  return (
    <div className="mx-auto max-w-site px-gutter pt-14 pb-24 md:pt-24">
      <JsonLd data={schema} />
      <div className="max-w-3xl">
        <Link href="/" className="text-sm text-muted underline underline-offset-4">Gridbolt home</Link>
        <h1 className="mt-6 text-section font-medium text-balance">Gridbolt in motion.</h1>
        <p className="mt-6 text-lead text-ink-2">Recorded from preview builds (TableIQ v0.8.15–0.8.17) on synthetic data. Updated v0.9.0 demos ship with the cross-platform release.</p>
        <nav aria-label="Choose a launch film" className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm">
          <a href="#walkthrough" className="underline underline-offset-4">Guided walkthrough</a>
          <a href="#mcp" className="underline underline-offset-4">MCP walkthrough</a>
        </nav>
      </div>
      <div className="mt-14 space-y-16">
        {FILMS.map((film) => (
          <article key={film.id} id={film.id} aria-labelledby={`${film.id}-title`} className="max-w-5xl scroll-mt-28">
            <h2 id={`${film.id}-title`} className="text-title font-semibold">{film.title}</h2>
            <p className="mt-3 max-w-prose text-ink-2">{film.description}</p>
            <p className="mt-3 text-sm text-muted">{film.duration} · {film.maker}</p>
            <div className="mt-6"><Film {...film} /></div>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 text-sm">
              <a href={film.src} download className="underline underline-offset-4">Download film</a>
              <a href={film.captions} className="underline underline-offset-4">Read captions</a>
            </div>
          </article>
        ))}
      </div>
      <p className="mt-14 max-w-prose text-sm text-muted">Explore the <a href={`${GITHUB}/blob/main/docs/BENCHMARKS.md`} className="underline underline-offset-4">benchmark spec</a> and <a href={`${GITHUB}/blob/main/docs/MCP-FIREWALL.md`} className="underline underline-offset-4">MCP firewall docs</a>.</p>
    </div>
  );
}
