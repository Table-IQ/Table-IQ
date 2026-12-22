import type { ReactNode } from "react";
import { Reveal } from "@/components/motion/reveal";

export function SectionHeading({ id, title, children, wide = false }: { id: string; title: ReactNode; children?: ReactNode; wide?: boolean }) {
  return (
    <Reveal className={`mb-8 grid gap-4 md:mb-12 ${wide ? "" : "lg:grid-cols-2 lg:items-end lg:gap-16"}`}>
      <h2 id={id} className="text-section font-medium text-balance">{title}</h2>
      {children ? <p className="max-w-xl text-lead text-pretty text-ink-2">{children}</p> : null}
    </Reveal>
  );
}
