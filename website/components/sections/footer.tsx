import Link from "next/link";
import { BrandLogo } from "@/components/blocks/brand-logo";
import { CREATOR_NAME, CREATOR_URL, GITHUB } from "@/lib/site";

export function Footer() {
  return (
    <footer className="border-t border-rule bg-paper">
      <div className="mx-auto grid max-w-site gap-10 px-gutter py-14 md:grid-cols-2">
        <div>
          <Link href="/" aria-label="Gridbolt home" className="inline-block"><BrandLogo /></Link>
          <p className="mt-4 text-ink-2">Fast Rust + Apache Arrow database workbench &amp; fail-closed AI-agent firewall.</p>
        </div>
        <div className="flex flex-col gap-6 md:items-end">
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-2">
            <a href={GITHUB} className="hover:text-ink">GitHub</a>
            <a href={`${GITHUB}/discussions`} className="hover:text-ink">Discussions</a>
            <Link href="/#firewall" className="hover:text-ink">MCP Firewall</Link>
            <Link href="/#architecture" className="hover:text-ink">Architecture</Link>
            <Link href="/#compare" className="hover:text-ink">Compare</Link>
            <Link href="/#engines" className="hover:text-ink">Engines</Link>
            <Link href="/license" className="hover:text-ink">MIT License</Link>
          </nav>
          <p className="text-sm text-muted">
            Created by <a href={CREATOR_URL} className="underline decoration-rule underline-offset-4 hover:text-ink">{CREATOR_NAME}</a> · © 2026 · Open source under <Link href="/license" className="underline decoration-rule underline-offset-4 hover:text-ink">MIT</Link>.
          </p>
        </div>
      </div>
    </footer>
  );
}
