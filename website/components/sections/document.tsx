import { readFileSync } from "node:fs";
import path from "node:path";
import { pub } from "@/lib/site";

// Guides and licensing keep their supplied security and legal wording verbatim (decisions D-05).
// The fragment is our own repository content, read at build time, never user input.
export function DocumentSection({ fragment }: { fragment: string }) {
  const raw = readFileSync(path.join(process.cwd(), "content", `${fragment}.html`), "utf8");
  const html = raw.replace(/\b(href|src)="\/(?!\/)([^"]*)"/g, (_, attr: string, rest: string) => `${attr}="${pub(`/${rest}`)}"`);
  return (
    <div className="mx-auto max-w-site px-gutter py-16 md:py-24">
      <article className="document" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
