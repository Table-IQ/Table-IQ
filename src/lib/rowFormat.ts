import type { Engine } from "./commands";
import { quoteIdent, quoteLiteral } from "./tableScript";

export type RowFormat = "plain" | "json" | "html" | "md" | "csv" | "csv-header" | "insert" | "typescript";

export interface RowFormatOpts {
  /** Qualified table name for the INSERT statement (e.g. `public.users`). */
  table?: string;
  /** Target engine for identifier/literal quoting. Unknown → the SQL-standard
   *  `"…"` identifier form and quote-only literal escaping (current behaviour). */
  engine?: Engine;
}

/**
 * Format one row for clipboard / context-menu copy (TablePlus "Copy row as…").
 * Pure — no DOM, no async. Nulls render as `null` (JSON), `NULL` (INSERT), or
 * empty (everything else).
 */
export function buildRowAs(
  format: RowFormat,
  row: (string | null)[],
  columns: string[],
  opts: RowFormatOpts = {},
): string {
  switch (format) {
    case "plain":
      return row.map((v) => v ?? "").join("\t");

    case "json": {
      const obj: Record<string, string | null> = {};
      columns.forEach((c, i) => {
        obj[c] = row[i] ?? null;
      });
      return JSON.stringify(obj);
    }

    case "html": {
      const head = columns.map((c) => `<th>${htmlEscape(c)}</th>`).join("");
      const body = row.map((v) => `<td>${v == null ? "" : htmlEscape(v)}</td>`).join("");
      return `<table><thead><tr>${head}</tr></thead><tbody><tr>${body}</tr></tbody></table>`;
    }

    case "csv":
      return row.map((v) => (v == null ? "" : csvEscape(v))).join(",");

    case "csv-header": {
      const head = columns.map(csvEscape).join(",");
      const body = row.map((v) => (v == null ? "" : csvEscape(v))).join(",");
      return `${head}\n${body}`;
    }

    case "insert": {
      const table = opts.table ?? "table";
      // Engine-aware quoting (mirrors buildDeleteStatement): `"…"` identifiers
      // read as string literals on MySQL, and MySQL literals also need `\`
      // escaped or a stored backslash-quote can close the literal early.
      const cols = columns.map((c) => quoteIdent(c, opts.engine)).join(", ");
      const vals = row
        .map((v) => (v == null ? "NULL" : quoteLiteral(v, opts.engine)))
        .join(", ");
      return `INSERT INTO ${table} (${cols}) VALUES (${vals});`;
    }

    case "typescript": {
      const iface = toInterfaceName(opts.table);
      const lines = columns.map((col, i) => {
        const key = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(col) ? col : JSON.stringify(col);
        return `  ${key}: ${inferTsType(row[i] ?? null)};`;
      });
      return `export interface ${iface} {\n${lines.join("\n")}\n}`;
    }

    case "md":
    default: {
      const head = `| ${columns.join(" | ")} |`;
      const sep = `| ${columns.map(() => "---").join(" | ")} |`;
      const mdBody = `| ${row.map((v) => (v == null ? "" : v.replace(/\|/g, "\\|"))).join(" | ")} |`;
      return `${head}\n${sep}\n${mdBody}`;
    }
  }
}

function csvEscape(v: string): string {
  if (/[",\n\r]/.test(v)) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

function htmlEscape(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function toInterfaceName(rawTable?: string): string {
  if (!rawTable) return "Row";
  const lastPart = rawTable.split(".").pop() ?? rawTable;
  const cleaned = lastPart.replace(/["`\[\]]/g, "");
  const parts = cleaned.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (parts.length === 0) return "Row";
  const pascal = parts.map((p) => p[0].toUpperCase() + p.slice(1)).join("");
  return /^[0-9]/.test(pascal) ? `Row${pascal}` : pascal;
}

function inferTsType(value: string | null): string {
  if (value === null) return "null";
  const trimmed = value.trim();
  if (trimmed === "true" || trimmed === "false") return "boolean";
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) return "number";
  return "string";
}
