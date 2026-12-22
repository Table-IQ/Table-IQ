export interface UuidInfo {
  version: number;
  label: string;
  variant: string;
  embeddedIso: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-([0-9a-f])[0-9a-f]{3}-([0-9a-f])[0-9a-f]{3}-[0-9a-f]{12}$/i;

const UUID_LABELS: Record<number, string> = {
  1: "v1 time/node",
  2: "v2 DCE",
  3: "v3 MD5",
  4: "v4 random",
  5: "v5 SHA-1",
  6: "v6 reordered",
  7: "v7 time-ordered",
  8: "v8 custom",
};

/** Parse a canonical 36-char UUID, including RFC variant and UUIDv7 embedded Unix ms timestamp. */
export function inspectUuid(value: string): UuidInfo | null {
  const s = value.trim();
  const m = UUID_RE.exec(s);
  if (!m) return null;
  const version = parseInt(m[1], 16);
  const variantNibble = parseInt(m[2], 16);
  const variant =
    (variantNibble & 0x8) === 0
      ? "NCS"
      : (variantNibble & 0xc) === 0x8
        ? "RFC 4122"
        : (variantNibble & 0xe) === 0xc
          ? "Microsoft"
          : "Future";
  let embeddedIso: string | null = null;
  if (version === 7) {
    const hex48 = s.slice(0, 8) + s.slice(9, 13);
    const ms = parseInt(hex48, 16);
    if (Number.isFinite(ms)) {
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) embeddedIso = d.toISOString();
    }
  }
  return {
    version,
    label: UUID_LABELS[version] ?? `v${version}`,
    variant,
    embeddedIso,
  };
}

export interface TimestampInfo {
  local: string;
  relative: string;
}

const TS_VALUE_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/i;

function formatRelative(diffMs: number): string {
  const absSec = Math.round(Math.abs(diffMs) / 1000);
  if (absSec < 45) return "just now";
  const future = diffMs > 0;
  const wrap = (n: number, unit: string) => (future ? `in ${n}${unit}` : `${n}${unit} ago`);
  if (absSec < 3600) return wrap(Math.round(absSec / 60), "m");
  if (absSec < 86_400) return wrap(Math.round(absSec / 3600), "h");
  if (absSec < 86_400 * 30) return wrap(Math.round(absSec / 86_400), "d");
  if (absSec < 86_400 * 365) return wrap(Math.round(absSec / (86_400 * 30)), "mo");
  return wrap(Math.round(absSec / (86_400 * 365)), "y");
}

/** Detect ISO-8601 or SQL timestamps and return readable local + relative display strings. */
export function inspectTimestamp(value: string, type: string, nowMs = Date.now()): TimestampInfo | null {
  const s = value.trim();
  const isTsType = /(?:time|date|stamp)/i.test(type);
  const m = TS_VALUE_RE.exec(s);
  if (!m) return null;
  // Require timezone or explicit temporal column type when matching bare space-separated timestamps.
  if (!isTsType && !s.includes("T") && !m[8]) return null;
  const normalized = s.replace(" ", "T");
  const d = new Date(m[8] ? normalized : `${normalized}Z`);
  if (Number.isNaN(d.getTime())) return null;
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
  return { local, relative: formatRelative(d.getTime() - nowMs) };
}

/** Return line count and compact summary for collapsible JSON inspection. */
export function jsonPreviewMeta(displayed: string): { lines: number; summary: string } {
  const lines = displayed.split("\n").length;
  const t = displayed.trim();
  if (t.startsWith("{")) {
    const keys = (displayed.match(/^\s{2}"[^"]*"\s*:/gm) ?? []).length;
    return { lines, summary: keys > 0 ? `{ ${keys} ${keys === 1 ? "key" : "keys"} }` : "{ … }" };
  }
  if (t.startsWith("[")) {
    const items = (displayed.match(/^\s{2}(?:\{|\[|"|-?\d|true|false|null)/gm) ?? []).length;
    return { lines, summary: items > 0 ? `[ ${items} ${items === 1 ? "item" : "items"} ]` : "[ … ]" };
  }
  return { lines, summary: `${lines} lines` };
}

/** True when a multi-line value carries enough Markdown syntax to offer Preview/Raw mode. */
export function looksLikeMarkdown(value: string): boolean {
  if (!value.includes("\n") || value.length < 24) return false;
  let score = 0;
  if (/^#{1,4}\s+\S/m.test(value)) score++;
  if (/^[-*]\s+\S/m.test(value)) score++;
  if (/^\d+\.\s+\S/m.test(value)) score++;
  if (/```/.test(value)) score++;
  if (/\[[^\]]+\]\(https?:\/\/[^)\s]+\)/.test(value)) score++;
  if (/\*\*[^*\n]+\*\*/.test(value)) score++;
  return score >= 2;
}

export type InlineSpan =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "em"; text: string };

export type MdBlock =
  | { kind: "heading"; level: 1 | 2 | 3 | 4; spans: InlineSpan[] }
  | { kind: "code"; text: string }
  | { kind: "ul"; items: InlineSpan[][] }
  | { kind: "ol"; items: InlineSpan[][] }
  | { kind: "p"; spans: InlineSpan[] };

function parseInline(text: string): InlineSpan[] {
  const spans: InlineSpan[] = [];
  const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) spans.push({ kind: "text", text: text.slice(last, m.index) });
    if (m[1] !== undefined) spans.push({ kind: "code", text: m[1] });
    else if (m[2] !== undefined) spans.push({ kind: "strong", text: m[2] });
    else if (m[3] !== undefined) spans.push({ kind: "em", text: m[3] });
    last = re.lastIndex;
  }
  if (last < text.length) spans.push({ kind: "text", text: text.slice(last) });
  return spans;
}

/** Lightweight XSS-proof Markdown parser returning structured blocks for plain React rendering. */
export function parseSafeMarkdown(value: string): MdBlock[] {
  const lines = value.replace(/\r\n/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.trimStart().startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ kind: "code", text: codeLines.join("\n") });
      continue;
    }
    const h = /^(#{1,4})\s+(.+)$/.exec(line);
    if (h) {
      blocks.push({ kind: "heading", level: h[1].length as 1 | 2 | 3 | 4, spans: parseInline(h[2].trim()) });
      i++;
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: InlineSpan[][] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^[-*]\s+/, "")));
        i++;
      }
      blocks.push({ kind: "ul", items });
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: InlineSpan[][] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(parseInline(lines[i].replace(/^\d+\.\s+/, "")));
        i++;
      }
      blocks.push({ kind: "ol", items });
      continue;
    }
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trimStart().startsWith("```") &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i])
    ) {
      pLines.push(lines[i]);
      i++;
    }
    blocks.push({ kind: "p", spans: parseInline(pLines.join(" ")) });
  }
  return blocks;
}
