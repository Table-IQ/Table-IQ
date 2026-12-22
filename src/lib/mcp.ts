/**
 * MCP server settings (Task 14): pure helpers behind Settings → MCP — the copy-config
 * snippets, the masked token, allowlist edits and the same bounds `McpConfig::validate`
 * enforces in Rust.
 */
import type { ConnConfig, McpConfig, McpConn, WriteMode } from "./commands";
import { AGENT_NOTE, AGENT_REV, MONGODB_AGENT_SINCE, REDIS_AGENT_SINCE, capsOf, profileOf } from "./profiles";

export type { WriteMode };

/** Default case-insensitive column/field globs masked in Rust when PII redaction is enabled. */
export const DEFAULT_PII_PATTERNS = [
  "*password*",
  "*passwd*",
  "*secret*",
  "*token*",
  "*api_key*",
  "*apikey*",
  "*ssn*",
  "*email*",
  "*phone*",
  "*mobile*",
  "*credit_card*",
  "*card_number*",
] as const;

export function effectiveWriteMode(entry: Pick<McpConn, "writes" | "write_mode"> | undefined): WriteMode {
  if (!entry) return "read_only";
  if (entry.write_mode) return entry.write_mode;
  return entry.writes ? "allow_writes" : "read_only";
}

/** Shown under every DuckDB connection in Settings → MCP: the first agent call turns
 *  external access off and locks the instance's configuration (`harden_duckdb` in
 *  `mcp/server.rs`); a reconnect or restore opens a fresh, unlocked instance. */
export const DUCKDB_SHARING_NOTE =
  "From the first agent call, file and HTTP functions (read_csv, read_parquet, …), COPY/EXPORT and Backup Database stop working on this connection. Reconnecting or restoring it lifts that until the next agent call.";

/** Shown under every MongoDB connection in Settings → MCP: agents get find, count and aggregate through a
 *  guard (`mcp/mongo_guard.rs`), never a write, so "allow writes" is not offered. */
export const MONGODB_SHARING_NOTE =
  "Read-only for agents, always: they can list collections, find, count and aggregate. JavaScript ($where, $function), $out/$merge, other databases and system collections are refused. Share it through a database user that can read only what agents should see.";

/** Shown under every Redis connection in Settings → MCP: agents get a key scan, a typed read of one key and the key
 *  count (`mcp/redis.rs`, behind `mcp/redis_guard.rs`), never a command or a write, so "allow writes" is not offered. */
export const REDIS_SHARING_NOTE =
  "Read-only for agents, always: they can scan keys, read one key (any type) and count keys, and cannot run commands. They see every key and value this connection's Redis user can read, so share it through an ACL user limited to the keys agents should see (for example ~agent:* +@read).";

export function mcpUrl(port: number): string {
  return `http://127.0.0.1:${port}/mcp`;
}

/** Claude Code: `claude mcp add` over Streamable HTTP with the bearer header. */
export function claudeCodeCommand(port: number, token: string): string {
  // A copied command is shell code, even though today's generated tokens are hex.
  const header = `Authorization: Bearer ${token}`.replace(/'/g, "'\\''");
  return `claude mcp add --transport http --scope user gridbolt ${mcpUrl(port)} --header '${header}'`;
}

/** Codex CLI, app and IDE extension share ~/.codex/config.toml. Native HTTP needs
 *  no Node bridge. JSON string quoting is valid for these TOML basic strings. */
export function codexConfig(port: number, token: string): string {
  return `[mcp_servers.gridbolt]\nurl = ${JSON.stringify(mcpUrl(port))}\nhttp_headers = { Authorization = ${JSON.stringify(`Bearer ${token}`)} }`;
}

/** OpenCode 2 moved named servers under mcp.servers; keep an explicit V1 option
 *  instead of silently emitting the obsolete shape to current installations. */
export function openCodeConfig(port: number, token: string, version: "v1" | "v2" = "v2"): string {
  const server = {
    type: "remote",
    url: mcpUrl(port),
    oauth: false,
    headers: { Authorization: `Bearer ${token}` },
  };
  return JSON.stringify({
    $schema: "https://opencode.ai/config.json",
    mcp: version === "v2" ? { servers: { gridbolt: server } } : { gridbolt: server },
  }, null, 2);
}

/** Claude Desktop (`claude_desktop_config.json`) reaches an HTTP server through the
 *  `mcp-remote` bridge. The header goes through an env var so the space in
 *  `Bearer <token>` survives argument splitting. */
export function claudeDesktopConfig(port: number, token: string): string {
  const cfg = {
    mcpServers: {
      gridbolt: {
        command: "npx",
        args: ["-y", "mcp-remote", mcpUrl(port), "--allow-http", "--header", "Authorization:${AUTH_HEADER}"],
        env: { AUTH_HEADER: `Bearer ${token}` },
      },
    },
  };
  return JSON.stringify(cfg, null, 2);
}

/** Cursor (`~/.cursor/mcp.json`): native Streamable HTTP with bearer header. */
export function cursorConfig(port: number, token: string): string {
  return JSON.stringify({
    mcpServers: {
      gridbolt: {
        url: mcpUrl(port),
        headers: { Authorization: `Bearer ${token}` },
      },
    },
  }, null, 2);
}

/** Windsurf (`~/.codeium/windsurf/mcp_config.json`): `serverUrl` with bearer header. */
export function windsurfConfig(port: number, token: string): string {
  return JSON.stringify({
    mcpServers: {
      gridbolt: {
        serverUrl: mcpUrl(port),
        headers: { Authorization: `Bearer ${token}` },
      },
    },
  }, null, 2);
}

/** Zed (`settings.json` `context_servers`): bridges local HTTP via `mcp-remote`. */
export function zedConfig(port: number, token: string): string {
  return JSON.stringify({
    context_servers: {
      gridbolt: {
        command: {
          path: "npx",
          args: ["-y", "mcp-remote", mcpUrl(port), "--allow-http", "--header", "Authorization:${AUTH_HEADER}"],
          env: { AUTH_HEADER: `Bearer ${token}` },
        },
      },
    },
  }, null, 2);
}

/** Dots plus the last four characters — enough to tell tokens apart, never enough to use. */
export function maskToken(token: string): string {
  if (!token) return "";
  return "•".repeat(12) + (token.length > 8 ? token.slice(-4) : "");
}

/** Share (read-only, PII masking on by default) or unshare a connection. */
export function setShared(cfg: McpConfig, id: string, shared: boolean): McpConfig {
  const rest = cfg.connections.filter((c) => c.id !== id);
  const had = cfg.connections.find((c) => c.id === id);
  return {
    ...cfg,
    connections: shared
      ? [
          ...rest,
          had ?? {
            id,
            writes: false,
            write_mode: "read_only",
            rev: AGENT_REV,
            redact_pii: true,
            pii_patterns: [],
          },
        ]
      : rest,
  };
}

/** Allow or forbid direct writes on an already-shared connection. */
export function setWrites(cfg: McpConfig, id: string, writes: boolean): McpConfig {
  return setWriteMode(cfg, id, writes ? "allow_writes" : "read_only");
}

/** Set the explicit write policy (`read_only` | `staged_approval` | `allow_writes`), keeping legacy `writes` in sync. */
export function setWriteMode(cfg: McpConfig, id: string, mode: WriteMode): McpConfig {
  return {
    ...cfg,
    connections: cfg.connections.map((c) =>
      c.id === id ? { ...c, write_mode: mode, writes: mode === "allow_writes" } : c,
    ),
  };
}

/** Toggle per-connection Rust PII column/field redaction on a shared connection. */
export function setRedactPii(cfg: McpConfig, id: string, redact_pii: boolean): McpConfig {
  return {
    ...cfg,
    connections: cfg.connections.map((c) => (c.id === id ? { ...c, redact_pii } : c)),
  };
}

/** Update custom case-insensitive glob patterns merged with `DEFAULT_PII_PATTERNS`. */
export function setPiiPatterns(cfg: McpConfig, id: string, patterns: string[]): McpConfig {
  const cleaned = patterns.map((p) => p.trim()).filter(Boolean);
  return {
    ...cfg,
    connections: cfg.connections.map((c) => (c.id === id ? { ...c, pii_patterns: cleaned } : c)),
  };
}

export interface McpRowState {
  /** False for a compatible product or a profile this build lacks: the server refuses both. */
  shareable: boolean;
  shared: boolean;
  writes: boolean;
  /** Whether write policies apply: not for MongoDB, Redis, or TiDB, whose agent tools only read. */
  writable: boolean;
  writeMode: WriteMode;
  redactPii: boolean;
  piiPatterns: string[];
  /** True for SQL and MongoDB connections where row/document redaction applies. */
  supportsRedaction: boolean;
  /** Why it cannot be shared; null when it can. */
  note: string | null;
}

/** A connection's row in Settings → MCP, from its SAVED profile and its allowlist entry.
 *  What cannot be shared reads unshared whatever the allowlist still holds — the server
 *  refuses it either way (`agent_block_reasons` in `profiles.rs`), and the panel drops the
 *  entry (`pruneUnshareable`). */
export function mcpRowState(conn: Pick<ConnConfig, "engine" | "profile">, shared: McpConn | undefined): McpRowState {
  const supportsRedaction = conn.engine !== "redis";
  if (capsOf(conn.engine, conn.profile).agents) {
    // An entry from before the product opened to agents reads unshared: sharing it again confirms it.
    const live = shared && !entryStale(conn, shared);
    const writable = conn.engine !== "mongodb" && conn.engine !== "redis" && conn.profile !== "tidb";
    const writeMode: WriteMode = writable && live ? effectiveWriteMode(shared) : "read_only";
    return {
      shareable: true,
      shared: !!live,
      writes: writeMode === "allow_writes",
      writable,
      writeMode,
      redactPii: !!live && !!shared?.redact_pii,
      piiPatterns: live ? (shared?.pii_patterns ?? []) : [],
      supportsRedaction,
      note: conn.profile === "tidb" ? "Always read-only for agents. Queries use a snapshot at query start. DDL protection depends on the SQL guard: use a SELECT-only database role." : null,
    };
  }
  const p = profileOf(conn.engine, conn.profile);
  const note = p
    ? `Not available over MCP yet: ${AGENT_NOTE}`
    : conn.engine === "clickhouse"
      ? "Not available over MCP yet: Gridbolt's agent guard has not been reviewed for ClickHouse."
      : conn.engine === "libsql"
        ? "Not available over MCP yet: Gridbolt's agent guard has not been reviewed for Turso / libSQL."
        : conn.engine === "elasticsearch"
          ? "Not available over MCP yet: Gridbolt's agent guard has not been reviewed for Elasticsearch."
          : conn.engine === "rqlite"
            ? "Not available over MCP yet: Gridbolt's agent guard has not been reviewed for rqlite."
            : conn.engine === "meilisearch" || conn.engine === "qdrant" || conn.engine === "chroma" || conn.engine === "weaviate" || conn.engine === "influxdb"
              ? `Not available over MCP yet: Gridbolt's agent guard has not been reviewed for ${conn.engine === "qdrant" ? "Qdrant" : conn.engine === "chroma" ? "ChromaDB" : conn.engine === "weaviate" ? "Weaviate" : conn.engine === "influxdb" ? "InfluxDB" : "Meilisearch"}.`
              : `Not available over MCP: this connection's profile (${conn.profile}) was saved by a newer Gridbolt. Update Gridbolt to manage it.`;
  return {
    shareable: false,
    shared: false,
    writes: false,
    writable: false,
    writeMode: "read_only",
    redactPii: false,
    piiPatterns: [],
    supportsRedaction: false,
    note,
  };
}

/** The entry was confirmed before the saved profile's product opened to agents (`reconfirm_block`
 *  in `profiles.rs`). A product the server only reveals at connect is caught there, not here. */
function entryStale(conn: Pick<ConnConfig, "engine" | "profile">, entry: McpConn): boolean {
  const since =
    conn.engine === "mongodb"
      ? MONGODB_AGENT_SINCE
      : conn.engine === "redis"
        ? REDIS_AGENT_SINCE
        : (profileOf(conn.engine, conn.profile)?.agentSince ?? 0);
  return since > (entry.rev ?? 0);
}

/** `cfg` without the allowlist entries of saved connections that can no longer be shared (a
 *  product detected since, a profile this build lacks) and of ones confirmed before their
 *  product opened to agents. The first renders unchecked and disabled, so it could not be
 *  removed by hand — and a build that opens the product to MCP would bring it back, writes
 *  included; the second must be shared again to be confirmed. The same object when nothing is stale. */
export function pruneUnshareable(cfg: McpConfig, saved: readonly Pick<ConnConfig, "id" | "engine" | "profile">[]): McpConfig {
  const by = new Map(saved.map((c) => [c.id, c]));
  const stale = (e: McpConn) => {
    const c = by.get(e.id);
    return !!c && (!capsOf(c.engine, c.profile).agents || entryStale(c, e));
  };
  const connections = cfg.connections.filter((e) => !stale(e)).map((e) => by.get(e.id)?.profile === "tidb" && (e.writes || e.write_mode && e.write_mode !== "read_only") ? { ...e, writes: false, write_mode: "read_only" as const } : e);
  return connections.length === cfg.connections.length && connections.every((e, i) => e === cfg.connections[i]) ? cfg : { ...cfg, connections };
}

export function validPort(n: number): boolean {
  return Number.isInteger(n) && n >= 1024 && n <= 65535;
}

export function validRowCap(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 10000;
}

const MCP_ENGINES = new Set(["postgres", "mysql", "sqlite", "duckdb", "sqlserver", "mongodb", "redis"]);

/** MCP serves SQL connections (the SQL tools), MongoDB ones (the read-only mongo_* tools) and Redis ones (the
 *  read-only redis_* tools). */
export function isMcpEngine(engine: string): boolean {
  return MCP_ENGINES.has(engine);
}

/** The line under "Shared connections" when no row is listed. Connections of an engine MCP does not serve are not
 *  listed, so "No connections saved yet." would be untrue while some are saved. */
export function mcpEmptyNote(saved: readonly Pick<ConnConfig, "engine">[]): string {
  return saved.some((c) => !isMcpEngine(c.engine))
    ? "None of your saved connections can be shared with agents: only Postgres, MySQL, SQL Server, SQLite, DuckDB, MongoDB and Redis connections are served."
    : "No connections saved yet.";
}
