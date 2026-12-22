import type { McpConfig, McpStatus } from "./commands";

export type McpShieldMode = "off" | "isolated" | "readonly" | "staged" | "writes";

export interface McpShieldState {
  mode: McpShieldMode;
  label: string;
  title: string;
  pendingCount: number;
}

/** Derive the compact live MCP Shield status pill shown in the TitleBar. */
export function deriveMcpShield(
  status: McpStatus | null,
  config: McpConfig | null,
  activeConnId: string | null,
  pendingCount: number,
): McpShieldState {
  if (!status?.running) {
    return {
      mode: "off",
      label: "MCP Off",
      title: status?.error ? `MCP server stopped — ${status.error}` : "MCP server stopped — click to view Activity",
      pendingCount: 0,
    };
  }
  if (pendingCount > 0) {
    const noun = pendingCount === 1 ? "proposal" : "proposals";
    return {
      mode: "staged",
      label: `MCP · ${pendingCount} pending`,
      title: `${pendingCount} pending agent write ${noun} — click to view MCP Activity`,
      pendingCount,
    };
  }
  const shared = activeConnId
    ? config?.connections.find((c) => c.id === activeConnId) ?? null
    : null;
  if (!shared) {
    return {
      mode: "isolated",
      label: "MCP Shield",
      title: "MCP server active — this connection is private (not shared with agents)",
      pendingCount: 0,
    };
  }
  if (shared.write_mode === "staged_approval") {
    return {
      mode: "staged",
      label: "MCP Staged",
      title: "Shared via MCP — writes pause for human approval",
      pendingCount: 0,
    };
  }
  if (shared.write_mode === "allow_writes" || (!shared.write_mode && shared.writes)) {
    return {
      mode: "writes",
      label: "MCP Read/Write",
      title: "Shared via MCP — direct writes enabled",
      pendingCount: 0,
    };
  }
  return {
    mode: "readonly",
    label: "MCP Read-Only",
    title: "Shared via MCP — read-only fail-closed guard active",
    pendingCount: 0,
  };
}
