import type { ReactNode } from "react";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";

type ToolkitCard = {
  title: string;
  body: string;
  icon: ReactNode;
};

function HairlineIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className="mb-4 grid size-9 shrink-0 place-items-center rounded-md border border-rule bg-paper-2 text-signal"
    >
      <svg
        viewBox="0 0 20 20"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </span>
  );
}

const LARGE: ToolkitCard[] = [
  {
    title: "Rust core. System webview.",
    body: "Drivers, Arrow serialization, SSH tunnels, backups, and the MCP firewall all run natively in Rust. Uses the OS webview instead of bundling Chromium or a JVM.",
    icon: (
      <>
        <rect x="6" y="6" width="8" height="8" rx="1.5" />
        <path d="M8.5 3v3M11.5 3v3M8.5 14v3M11.5 14v3M3 8.5h3M3 11.5h3M14 8.5h3M14 11.5h3" />
      </>
    ),
  },
  {
    title: "Keyset paging at scale",
    body: "Estimate-first counts and keyset paging keep deep scans practical — exercised against a 20-million-row partitioned Postgres fixture and a 2M-row no-PK table.",
    icon: (
      <>
        <path d="M3 6h14M3 10h14M3 14h9" />
        <path d="m14 13 3 2-3 2" />
      </>
    ),
  },
];

const SMALL: ToolkitCard[] = [
  {
    title: "Command palette",
    body: "⌘K finds tables, databases, saved queries, and every action instantly.",
    icon: (
      <>
        <circle cx="9" cy="9" r="5" />
        <path d="m13 13 4 4" />
      </>
    ),
  },
  {
    title: "Persistent In Tx sessions",
    body: "Keep BEGIN … COMMIT transactions pinned to a tab while inspecting rows.",
    icon: (
      <>
        <rect x="4" y="9" width="12" height="8" rx="2" />
        <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
      </>
    ),
  },
  {
    title: "Rich Cell Drawer",
    body: "Inspect JSON payloads, UUIDs, and timestamps in a dedicated formatted panel.",
    icon: (
      <>
        <rect x="3" y="4" width="14" height="12" rx="2" />
        <path d="M11 4v12M13.5 8h1.5M13.5 11.5h1.5" />
      </>
    ),
  },
  {
    title: "Multi-connection rail",
    body: "Keep multiple databases open simultaneously and switch without reconnecting.",
    icon: (
      <>
        <ellipse cx="10" cy="5.5" rx="6" ry="2.2" />
        <path d="M4 5.5v4.5c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V5.5" />
        <path d="M4 10v4.5c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V10" />
      </>
    ),
  },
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
    body: "Color-coded local to production pills with commit confirmations on prod.",
    icon: (
      <>
        <path d="M10 3 17 15.5H3L10 3Z" />
        <path d="M10 8v3.5M10 13.7h.01" />
      </>
    ),
  },
  {
    title: "WASM plugins",
    body: "Sandboxed Extism/wasmtime plugins with no WASI file or socket access.",
    icon: (
      <>
        <path d="M10 2.8 16 6.2v7.6L10 17.2 4 13.8V6.2L10 2.8Z" />
        <path d="m4 6.2 6 3.5 6-3.5M10 9.7v7.5" />
      </>
    ),
  },
  {
    title: "Backup & restore",
    body: "Native pg_dump, mysqldump, SQL Server, SQLite online backup, and DuckDB.",
    icon: (
      <>
        <path d="M10 4v8M7 9l3 3 3-3" />
        <path d="M4 13.5v2a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-2" />
      </>
    ),
  },
  {
    title: "Role management",
    body: "Inspect and manage Postgres, MySQL, and SQL Server roles with SQL preview.",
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
    body: "Compare tables, indexes, and query outputs side by side before promoting.",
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
    body: "Read-only auto-refreshing charts and tables built from validated SQL.",
    icon: (
      <>
        <path d="M3.5 16h13" />
        <path d="M6 16v-4.5M10 16V7M14 16v-7" />
      </>
    ),
  },
  {
    title: "CSV & Parquet ingest",
    body: "Schema-previewed CSV, JSON, and Parquet import backed by Arrow.",
    icon: (
      <>
        <path d="M10 13V4M7 7l3-3 3 3" />
        <path d="M4 13.5v2a1.5 1.5 0 0 0 1.5 1.5h9a1.5 1.5 0 0 0 1.5-1.5v-2" />
      </>
    ),
  },
];

export function Toolkit() {
  const flagshipSmall = SMALL.filter((f) =>
    ["Persistent In Tx sessions", "Rich Cell Drawer", "SSH bastion tunnels", "Environment guardrails"].includes(f.title),
  );
  const moreTools = SMALL.filter((f) =>
    !["Persistent In Tx sessions", "Rich Cell Drawer", "SSH bastion tunnels", "Environment guardrails"].includes(f.title),
  );

  return (
    <SectionShell surface="paper-2" label="toolkit-title">
      <SectionHeading id="toolkit-title" title="Everything you expect in a serious client.">
        Fast native Rust core, atomic transactions, SSH tunnels, and zero bloat.
      </SectionHeading>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LARGE.map((f) => (
          <div key={f.title} className="rounded-card border border-rule bg-paper p-5 md:p-6">
            <HairlineIcon>{f.icon}</HairlineIcon>
            <h3 className="text-base font-medium text-ink md:text-lg">{f.title}</h3>
            <p className="mt-2 text-sm text-ink-2">{f.body}</p>
          </div>
        ))}
        {flagshipSmall.map((f) => (
          <div key={f.title} className="rounded-card border border-rule bg-paper p-5 md:p-6">
            <HairlineIcon>{f.icon}</HairlineIcon>
            <h3 className="text-base font-medium text-ink md:text-lg">{f.title}</h3>
            <p className="mt-2 text-sm text-ink-2">{f.body}</p>
          </div>
        ))}
      </div>
      <details className="group mt-5 rounded-card border border-rule bg-paper">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 text-sm font-medium text-ink marker:content-none [&::-webkit-details-marker]:hidden">
          <span>Show {moreTools.length} more workbench tools</span>
          <span aria-hidden="true" className="text-xl text-muted transition-transform group-open:rotate-45">+</span>
        </summary>
        <div className="grid gap-4 border-t border-rule p-5 sm:grid-cols-2 lg:grid-cols-4">
          {moreTools.map((f) => (
            <div key={f.title} className="rounded-card border border-rule bg-paper-2 p-4">
              <HairlineIcon>{f.icon}</HairlineIcon>
              <h3 className="text-sm font-medium text-ink">{f.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-2">{f.body}</p>
            </div>
          ))}
        </div>
      </details>
    </SectionShell>
  );
}
