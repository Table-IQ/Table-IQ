import Link from "next/link";
import { SectionShell } from "@/components/blocks/section-shell";
import { OptinForm } from "@/components/motion/optin-form";
import { Button } from "@/components/ui/button";
import { GITHUB, OPTIN } from "@/lib/site";

export function Updates() {
  return (
    <SectionShell id="updates" surface="paper-2" tight label="updates-title" deferRender>
      <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-16">
        <div className="lg:col-span-5">
          <h2 id="updates-title" className="text-3xl font-medium text-balance text-ink">
            Get the security &amp; release digest.
          </h2>
          <p className="mt-4 text-base text-pretty text-ink-2">
            One email per release: new mcp-guard-bench findings, guard bypasses closed, and major builds. Un-gated — zero account required to download or run Gridbolt.
          </p>
        </div>

        {OPTIN.endpoint ? (
          <OptinForm />
        ) : (
          <div className="rounded-card border border-rule bg-paper p-6 lg:col-span-7">
            <p className="text-sm font-medium text-ink">Follow releases with zero tracking</p>
            <p className="mt-1.5 text-sm text-ink-2">
              Subscribe directly via GitHub Releases, Atom RSS, or signal early interest for Team MCP Governance in Discussions.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button href={`${GITHUB}/subscription`} variant="secondary">Watch on GitHub</Button>
              <Button href={`${GITHUB}/releases.atom`} variant="secondary">Release RSS</Button>
              <Button href={`${GITHUB}/discussions/new?category=ideas&title=Team%20MCP%20governance`} variant="text">Team governance →</Button>
            </div>
            <p className="mt-4 text-xs text-muted">
              No cookies, no accounts, no analytics. Read our{" "}
              <Link href="/privacy" className="underline decoration-rule underline-offset-4 hover:text-ink">
                privacy policy
              </Link>.
            </p>
          </div>
        )}
      </div>
    </SectionShell>
  );
}
