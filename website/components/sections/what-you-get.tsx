import type { ReactNode } from "react";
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
  { title: "Fast SQL workbench", shortcut: "⌘↵", body: "Multi-statement SQL, saved queries, profiling & instant exports." },
  { title: "Keyboard-first jump", shortcut: "⌘K", body: "Jump to tables, databases, queries & actions without the mouse." },
  { title: "Atomic staged edits", shortcut: "⌘S", body: "Review the exact SQL transaction before committing row changes." },
  { title: "Visual schema & ERD", shortcut: "⌘I", body: "Explore columns, indexes, triggers & foreign keys side by side." },
];

const TOOLKIT_ITEMS: { title: string; body: string; icon: ReactNode }[] = [
  {
    title: "SSH bastion tunnels",
    body: "Password, agent, or key-file auth with strict host-key verification.",
    icon: (
      <>
        <path d="M10 3 16 5.5v4.2c0 3.7-2.6 6.2-6 7.3-3.4-1.1-6-3.6-6-7.3V5.5L10 3Z" />
        <path d="m7.5 10 1.7 1.7L12.5 8.5" />
      </>
    ),
  },
  {
    title: "Environment guardrails",
    body: "Color-coded local to production pills with commit confirmations.",
    icon: (
      <>
        <path d="M10 3 17 15.5H3L10 3Z" />
        <path d="M10 8v3.5M10 13.7h.01" />
      </>
    ),
  },
  {
    title: "WASM plugins",
    body: "Sandboxed Extism plugins with no WASI file or socket access.",
    icon: (
      <>
        <path d="M10 2.8 16 6.2v7.6L10 17.2 4 13.8V6.2L10 2.8Z" />
        <path d="m4 6.2 6 3.5 6-3.5M10 9.7v7.5" />
      </>
    ),
  },
  {
    title: "Backup & restore",
    body: "Native pg_dump, mysqldump, SQL Server, SQLite, and DuckDB.",
    icon: (
      <>
        <path d="M10 4v8M7 9l3 3 3-3" />
        <path d="M4 13.5v2a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-2" />
      </>
    ),
  },
  {
    title: "Role management",
    body: "Postgres, MySQL, and SQL Server roles with SQL preview.",
    icon: (
      <>
        <circle cx="8" cy="7.5" r="2.8" />
        <path d="M3.5 16c.4-2.5 2.2-4 4.5-4s4.1 1.5 4.5 4" />
        <path d="M14 7.5a2.2 2.2 0 0 1 0 4M15.8 15.8c-.2-1.6-1-2.8-2.3-3.4" />
      </>
    ),
  },
  {
    title: "Schema & result diffs",
    body: "Compare tables, indexes, and query outputs side by side.",
    icon: (
      <>
        <rect x="3" y="4" width="6" height="12" rx="1.2" />
        <rect x="11" y="4" width="6" height="12" rx="1.2" />
        <path d="M5 8h2M5 11h2M13 8h2M13 11h2" />
      </>
    ),
  },
  {
    title: "Metrics board",
    body: "Read-only auto-refreshing charts built from validated SQL.",
    icon: (
      <>
        <path d="M3.5 16h13" />
        <path d="M6 16v-4.5M10 16V7M14 16v-7" />
      </>
    ),
  },
  {
    title: "CSV & Parquet ingest",
    body: "Schema-previewed CSV, JSON, and Parquet import via Arrow.",
    icon: (
      <>
        <path d="M10 13V4M7 7l3-3 3 3" />
        <path d="M4 13.5v2a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-2" />
      </>
    ),
  },
];

export function WhatYouGet() {
  return (
    <SectionShell id="features" surface="paper-2" label="features-title">
      <SectionHeading id="features-title" title={<>Query fast.<br />Stage safely. Commit.</>}>
        Built for everyday SQL velocity — calm density, keyboard shortcuts, and explicit transaction control.
      </SectionHeading>
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
        <dl className="grid content-start grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
          {POINTS.map((p) => (
            <div key={p.title} className="border-t border-rule pt-4">
              <dt className="flex items-center justify-between gap-3 text-base font-medium text-ink">
                <span>{p.title}</span>
                <kbd className="shrink-0 rounded-pill border border-rule bg-paper px-1.5 py-0.5 font-mono text-xs font-medium text-ink-2">
                  {p.shortcut}
                </kbd>
              </dt>
              <dd className="mt-1.5 text-sm text-ink-2">{p.body}</dd>
            </div>
          ))}
        </dl>
        <div className="lg:col-span-8">
          <ScreenTabs screens={SCREENS} initial="query" />
        </div>
      </div>
      <div className="mt-12 border-t border-rule pt-8 md:mt-16 md:pt-12">
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-medium text-ink">Production toolkit</h3>
          <p className="text-sm text-muted">Native Rust utilities — zero Chromium or JVM bloat.</p>
        </div>
        <div className="divide-y divide-rule overflow-hidden rounded-card border border-rule bg-paper sm:grid sm:grid-cols-2 sm:gap-4 sm:divide-y-0 sm:overflow-visible sm:rounded-none sm:border-0 sm:bg-transparent lg:grid-cols-4">
          {TOOLKIT_ITEMS.map((item) => (
            <div key={item.title} className="px-4 py-3 sm:rounded-card sm:border sm:border-rule sm:bg-paper sm:p-4">
              <div className="flex items-center gap-2">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="size-4 shrink-0 text-signal"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {item.icon}
                </svg>
                <h4 className="text-sm font-medium text-ink">{item.title}</h4>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{item.body}</p>
            </div>
          ))}
        </div>
      </div>
    </SectionShell>
  );
}
