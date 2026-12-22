import Link from "next/link";
import { BrandLogo } from "@/components/blocks/brand-logo";
import { CREATOR_NAME, CREATOR_URL, GITHUB, PREVIEW } from "@/lib/site";

export function Footer() {
  return (
    <footer className="border-t border-rule bg-paper">
      <div className="mx-auto grid max-w-site gap-10 px-gutter py-12 md:grid-cols-12 md:py-16">
        <div className="md:col-span-5">
          <Link href="/" aria-label="Gridbolt home" className="inline-block"><BrandLogo /></Link>
          <p className="mt-4 max-w-sm text-pretty text-ink-2">Fast Rust + Apache Arrow database workbench &amp; fail-closed AI-agent firewall.</p>
          <p className="mt-6 text-sm text-muted">
            Created by <a href={CREATOR_URL} className="underline decoration-rule underline-offset-4 hover:text-ink">{CREATOR_NAME}</a> · © 2026 · Open source under <Link href="/license" className="underline decoration-rule underline-offset-4 hover:text-ink">MIT</Link>.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-10 gap-y-8 text-sm sm:grid-cols-3 md:col-span-7 md:justify-self-end">
          <div>
            <p className="font-medium text-ink">Product</p>
            <ul className="mt-3 space-y-2 text-ink-2">
              <li><Link href="/#firewall" className="hover:text-ink">MCP Firewall</Link></li>
              <li><Link href="/#architecture" className="hover:text-ink">Architecture</Link></li>
              <li><Link href="/#compare" className="hover:text-ink">Compare</Link></li>
              <li><Link href="/#engines" className="hover:text-ink">Engines</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-medium text-ink">Project</p>
            <ul className="mt-3 space-y-2 text-ink-2">
              <li><a href={GITHUB} className="hover:text-ink">GitHub</a></li>
              <li><a href={`${GITHUB}/discussions`} className="hover:text-ink">Discussions</a></li>
              <li><a href={PREVIEW.releaseUrl} className="hover:text-ink">Releases</a></li>
              <li><Link href="/#updates" className="hover:text-ink">Release digest</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-medium text-ink">Legal</p>
            <ul className="mt-3 space-y-2 text-ink-2">
              <li><Link href="/license" className="hover:text-ink">MIT License</Link></li>
              <li><Link href="/privacy" className="hover:text-ink">Privacy</Link></li>
            </ul>
          </div>
        </nav>
      </div>
    </footer>
  );
}
