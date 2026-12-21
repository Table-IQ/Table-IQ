import type { ConnConfig } from "./commands";
import { connNameFor, looksLikeConnUrl, parseConnUrl } from "./connUrl";

export interface EnvImportedConn {
  sourceKey: string;
  config: ConnConfig;
  /** Stored separately in the OS keychain when imported (never serialized inside `ConnConfig`). */
  password: string;
}

function humanizeEnvKey(key: string): string {
  return key
    .replace(/_(URL|URI|DSN|CONN|CONNECTION)$/i, "")
    .split("_")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function unquoteEnvValue(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

function makeEnvId(key: string, host: string, port: number, database: string): string {
  const seed = `${key}:${host}:${port}:${database}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `disc-env-${(h >>> 0).toString(16).padStart(8, "0")}`;
}

/** Parse `.env` contents and extract any database/store connection URLs (keeping passwords separate). */
export function parseEnvConnections(text: string): EnvImportedConn[] {
  const out: EnvImportedConn[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const body = trimmed.replace(/^export\s+/, "");
    const eq = body.indexOf("=");
    if (eq <= 0) continue;
    const key = body.slice(0, eq).trim();
    const val = unquoteEnvValue(body.slice(eq + 1));
    if (!key || !looksLikeConnUrl(val)) continue;
    const parsed = parseConnUrl(val);
    if (!parsed) continue;
    const label = humanizeEnvKey(key) || connNameFor(parsed) || key;
    out.push({
      sourceKey: key,
      password: parsed.password,
      config: {
        id: makeEnvId(key, parsed.host, parsed.port, parsed.database),
        name: label,
        color: null,
        engine: parsed.engine,
        host: parsed.host,
        port: parsed.port,
        database: parsed.database,
        username: parsed.username,
        sslmode: parsed.sslmode ?? "prefer",
        ssh: null,
        env: /prod/i.test(key) ? "production" : /stag/i.test(key) ? "staging" : /dev|local/i.test(key) ? "development" : null,
        profile: parsed.profile ?? null,
      },
    });
  }
  return out;
}

/** Match existing saved connections by engine + normalized host + port + database. */
export function isDuplicateConn(candidate: ConnConfig, saved: readonly ConnConfig[]): boolean {
  const host = candidate.host.trim().toLowerCase();
  const db = candidate.database.trim();
  return saved.some(
    (s) =>
      s.engine === candidate.engine &&
      s.host.trim().toLowerCase() === host &&
      s.port === candidate.port &&
      s.database.trim() === db,
  );
}
