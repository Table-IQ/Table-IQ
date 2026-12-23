import type { ReactNode } from "react";

const surfaces = {
  paper: "bg-paper text-ink",
  "paper-2": "bg-paper-2 text-ink",
  band: "bg-band text-band-ink",
};

// Owns width, vertical rhythm, single top rule and surface so sections never copy spacing.
export function SectionShell({ id, surface = "paper", children, tight = false, deferRender = false, label }: { id?: string; surface?: keyof typeof surfaces; children: ReactNode; tight?: boolean; deferRender?: boolean; label?: string }) {
  return (
    <section id={id} aria-labelledby={label} className={`${surfaces[surface]} ${deferRender ? "cv-defer " : ""}scroll-mt-16 border-t border-rule`}>
      <div className={`mx-auto max-w-site px-gutter ${tight ? "py-10 md:py-14" : "py-12 md:py-20"}`}>{children}</div>
    </section>
  );
}
