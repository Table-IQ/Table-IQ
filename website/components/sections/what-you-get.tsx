import { ProductShot } from "@/components/blocks/product-shot";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";
import { ScreenTabs } from "@/components/motion/screen-tabs";

const SCREENS = [
  { id: "query", label: "Query", caption: "Multi-statement SQL editor with syntax highlighting, autocomplete, and result grids.", shot: <ProductShot name="sql" width={1600} height={1000} alt="Gridbolt SQL editor joining orders and customers with result grid below" /> },
  { id: "browse", label: "Browse", caption: "Keyset-paged Arrow grid with clickable foreign-key navigation and instant filters.", shot: <ProductShot name="hero" width={2360} height={1475} alt="Gridbolt browsing orders with schema sidebar, paged data grid and inspector" /> },
  { id: "review", label: "Stage & Review", caption: "Inspect the exact BEGIN … COMMIT transaction and optimistic locks before applying edits.", shot: <ProductShot name="staged" width={1600} height={1000} alt="Gridbolt staged cell edits with pending SQL transaction preview" /> },
  { id: "schema", label: "ERD", caption: "Follow foreign keys visually across your database schema.", shot: <ProductShot name="erd" width={1600} height={1000} alt="Gridbolt entity relationship diagram of customers, orders, order items, products and shipments" /> },
];

const POINTS = [
  { title: "Fast SQL workbench", shortcut: "⌘↵", body: "Multi-statement execution, saved queries, masked SQL history, column profiling, and instant exports." },
  { title: "Keyboard-first jump", shortcut: "⌘K", body: "Open tables, switch databases, run saved queries, and trigger actions without touching the mouse." },
  { title: "Atomic staged edits", shortcut: "⌘S", body: "Stage inserts, updates, and deletes across rows; review the exact SQL and commit inside one transaction." },
  { title: "Visual schema & ERD", shortcut: "⌘I", body: "Inspect columns, indexes, triggers, and clickable foreign-key diagrams from one inspector." },
];

export function WhatYouGet() {
  return (
    <SectionShell id="features" label="features-title">
      <SectionHeading id="features-title" title={<>Query fast.<br />Stage safely. Commit.</>}>
        Built for everyday SQL velocity — calm density, keyboard shortcuts, and explicit transaction control.
      </SectionHeading>
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
        <dl className="space-y-6 lg:col-span-4">
          {POINTS.map((p) => (
            <div key={p.title} className="border-t border-rule pt-5">
              <dt className="flex items-center justify-between gap-3 text-title font-medium">
                <span>{p.title}</span>
                <kbd className="shrink-0 rounded-pill border border-rule bg-paper-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-2">
                  {p.shortcut}
                </kbd>
              </dt>
              <dd className="mt-2 text-ink-2">{p.body}</dd>
            </div>
          ))}
        </dl>
        <div className="lg:col-span-8">
          <ScreenTabs screens={SCREENS} initial="query" />
        </div>
      </div>
    </SectionShell>
  );
}
