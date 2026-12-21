import { FeatureItem } from "@/components/blocks/items";
import { SectionHeading } from "@/components/blocks/section-heading";
import { SectionShell } from "@/components/blocks/section-shell";

const LARGE = [
  { title: "Rust core. System webview.", body: "Drivers, Arrow serialization, SSH tunnels, backups, and the MCP firewall all run natively in Rust. Uses the OS webview instead of bundling Chromium or a JVM." },
  { title: "Keyset paging at scale", body: "Estimate-first counts and keyset paging keep deep scans practical — exercised against a 20-million-row partitioned Postgres fixture and a 2M-row no-PK table." },
];
const SMALL = [
  { title: "Command palette", body: "⌘K finds tables, databases, saved queries, and every action instantly." },
  { title: "Multi-connection rail", body: "Keep multiple databases open simultaneously and switch without reconnecting." },
  { title: "SSH bastion tunnels", body: "Password, agent, or key-file auth with strict host-key verification." },
  { title: "Environment guardrails", body: "Color-coded local to production pills with commit confirmations on prod." },
  { title: "WASM plugins", body: "Sandboxed Extism/wasmtime plugins with no WASI file or socket access." },
  { title: "Backup & restore", body: "Native pg_dump, mysqldump, SQL Server, SQLite online backup, and DuckDB." },
  { title: "Role management", body: "Inspect and manage Postgres, MySQL, and SQL Server roles with SQL preview." },
  { title: "Metrics board", body: "Read-only auto-refreshing charts and tables built from validated SQL." },
  { title: "CSV & Parquet ingest", body: "Schema-previewed CSV, JSON, and Parquet import backed by Arrow." },
];

export function Toolkit() {
  return (
    <SectionShell surface="paper-2" label="toolkit-title">
      <SectionHeading id="toolkit-title" title="Everything you expect in a serious client.">
        Stacked filter rules, masked SQL logs, schema &amp; result diffs, MongoDB &amp; Redis shells, and zero bloat.
      </SectionHeading>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {LARGE.map((f) => (
          <div key={f.title} className="md:col-span-2 lg:row-span-2">
            <FeatureItem title={f.title} large>{f.body}</FeatureItem>
          </div>
        ))}
        {SMALL.map((f) => (
          <FeatureItem key={f.title} title={f.title}>{f.body}</FeatureItem>
        ))}
      </div>
    </SectionShell>
  );
}
