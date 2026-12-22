const MAX_TITLE_LEN = 28;
const DEFAULT_TITLE_RE = /^Query \d+$/;

const PROMPT_FILLER_RE = /^(?:please\s+)?(?:write\s+a\s+(?:sql\s+)?query\s+to|show\s+me|list|get|find)\s+/i;

/** True when `title` is still an auto-generated default like `"Query 1"`. */
export function isDefaultQueryTitle(title: string): boolean {
  return DEFAULT_TITLE_RE.test(title.trim());
}

function clampTitle(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const titled = cleaned[0].toUpperCase() + cleaned.slice(1);
  if (titled.length <= MAX_TITLE_LEN) return titled;
  return `${titled.slice(0, MAX_TITLE_LEN - 1).trimEnd()}…`;
}

function stripLeadingComments(sql: string): string {
  let s = sql;
  while (true) {
    s = s.trimStart();
    if (s.startsWith("--")) {
      const nl = s.indexOf("\n");
      s = nl === -1 ? "" : s.slice(nl + 1);
    } else if (s.startsWith("/*")) {
      const end = s.indexOf("*/");
      s = end === -1 ? "" : s.slice(end + 2);
    } else {
      return s;
    }
  }
}

function cleanObjectName(raw: string): string {
  // Drop wrapping quotes/backticks/brackets and keep only the leaf object name when schema-qualified.
  const trimmed = raw.replace(/[;,()]+$/g, "").trim();
  const parts = trimmed.split(".");
  const leaf = parts[parts.length - 1] ?? trimmed;
  return leaf.replace(/^[`"\[]|[`"\]]$/g, "");
}

/** Derive a short, readable query tab title from a natural-language AI prompt. */
export function titleFromPrompt(prompt: string): string | null {
  const stripped = prompt.replace(/\s+/g, " ").trim().replace(PROMPT_FILLER_RE, "").replace(/[?.!]+$/, "");
  return clampTitle(stripped);
}

/** Derive a concise `VERB target` title from SQL, returning `null` for blank or starter `SELECT 1;`. */
export function titleFromSql(sql: string): string | null {
  const body = stripLeadingComments(sql).trim();
  if (!body) return null;
  const compact = body.replace(/\s+/g, " ").replace(/;+$/, "").trim();
  if (/^select\s+1$/i.test(compact)) return null;

  const explainMatch = compact.match(/^explain(?:\s+analyze)?\s+([\s\S]+)$/i);
  if (explainMatch) {
    const inner = titleFromSql(explainMatch[1]);
    return inner ? clampTitle(`EXPLAIN ${inner.replace(/^[A-Z]+\s+/, "")}`) : "EXPLAIN query";
  }

  const countMatch = compact.match(/^select\s+count\s*\([^)]*\)\s+from\s+([`"\[\]a-zA-Z0-9_.]+)/i);
  if (countMatch) return clampTitle(`COUNT ${cleanObjectName(countMatch[1])}`);

  const selectMatch = compact.match(/\bfrom\s+([`"\[\]a-zA-Z0-9_.]+)/i);
  if (/^(?:select|with)\b/i.test(compact) && selectMatch) {
    return clampTitle(`SELECT ${cleanObjectName(selectMatch[1])}`);
  }

  const insertMatch = compact.match(/^insert\s+(?:into\s+)?([`"\[\]a-zA-Z0-9_.]+)/i);
  if (insertMatch) return clampTitle(`INSERT ${cleanObjectName(insertMatch[1])}`);

  const updateMatch = compact.match(/^update\s+([`"\[\]a-zA-Z0-9_.]+)/i);
  if (updateMatch) return clampTitle(`UPDATE ${cleanObjectName(updateMatch[1])}`);

  const deleteMatch = compact.match(/^delete\s+from\s+([`"\[\]a-zA-Z0-9_.]+)/i);
  if (deleteMatch) return clampTitle(`DELETE ${cleanObjectName(deleteMatch[1])}`);

  const createMatch = compact.match(/^create\s+(?:temp(?:orary)?\s+)?(?:table|view|index|function|procedure|materialized\s+view)\s+(?:if\s+not\s+exists\s+)?([`"\[\]a-zA-Z0-9_.]+)/i);
  if (createMatch) return clampTitle(`CREATE ${cleanObjectName(createMatch[1])}`);

  const dropMatch = compact.match(/^drop\s+(?:table|view|index|function|procedure)\s+(?:if\s+exists\s+)?([`"\[\]a-zA-Z0-9_.]+)/i);
  if (dropMatch) return clampTitle(`DROP ${cleanObjectName(dropMatch[1])}`);

  const alterMatch = compact.match(/^alter\s+table\s+(?:if\s+exists\s+)?([`"\[\]a-zA-Z0-9_.]+)/i);
  if (alterMatch) return clampTitle(`ALTER ${cleanObjectName(alterMatch[1])}`);

  return null;
}
