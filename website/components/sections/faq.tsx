import Link from "next/link";
import { SectionShell } from "@/components/blocks/section-shell";
import { AccordionItem } from "@/components/ui/accordion";
import { FAQ, type Faq } from "@/lib/site";

function Answer({ item }: { item: Faq }) {
  if (!item.link) return <p>{item.a}</p>;
  const [before, after] = item.a.split(item.link.text);
  return <p>{before}<Link href={item.link.href} className="text-ink underline decoration-rule underline-offset-4">{item.link.text}</Link>{after}</p>;
}

export function FaqSection() {
  return (
    <SectionShell id="faq" surface="paper-2" label="faq-title" deferRender>
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
        <h2 id="faq-title" className="text-section font-medium lg:col-span-4">Before you connect.</h2>
        <div className="faq lg:col-span-8">
          {FAQ.map((item) => (
            <AccordionItem key={item.q} title={item.q}><Answer item={item} /></AccordionItem>
          ))}
        </div>
      </div>
    </SectionShell>
  );
}
