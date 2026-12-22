import { describe, expect, it } from "vitest";
import type { McpConfig, McpStatus } from "./commands";
import { deriveMcpShield } from "./mcpShield";

const running: McpStatus = { running: true, port: 7431, url: "http://127.0.0.1:7431/mcp", error: null };
const stopped: McpStatus = { running: false, port: null, url: null, error: null };
const cfg = (connections: McpConfig["connections"]): McpConfig => ({
  enabled: true,
  port: 7431,
  row_cap: 500,
  connections,
});

describe("deriveMcpShield", () => {
  it("reports off when status is null or stopped", () => {
    expect(deriveMcpShield(null, null, "c1", 2)).toMatchObject({ mode: "off", label: "MCP Off", pendingCount: 0 });
    expect(deriveMcpShield(stopped, cfg([]), "c1", 0)).toMatchObject({ mode: "off", label: "MCP Off" });
  });

  it("prioritizes pending agent proposals when server is running", () => {
    expect(deriveMcpShield(running, cfg([]), "c1", 1)).toMatchObject({
      mode: "staged",
      label: "MCP · 1 pending",
      pendingCount: 1,
    });
    expect(deriveMcpShield(running, cfg([]), "c1", 3)).toMatchObject({
      mode: "staged",
      label: "MCP · 3 pending",
      pendingCount: 3,
    });
  });

  it("distinguishes private, read-only, staged approval, and direct write connections", () => {
    expect(deriveMcpShield(running, cfg([]), "c1", 0)).toMatchObject({ mode: "isolated", label: "MCP Shield" });
    expect(deriveMcpShield(running, cfg([{ id: "c1", writes: false, write_mode: "read_only" }]), "c1", 0)).toMatchObject({
      mode: "readonly",
      label: "MCP Read-Only",
    });
    expect(deriveMcpShield(running, cfg([{ id: "c1", writes: false, write_mode: "staged_approval" }]), "c1", 0)).toMatchObject({
      mode: "staged",
      label: "MCP Staged",
    });
    expect(deriveMcpShield(running, cfg([{ id: "c1", writes: true, write_mode: "allow_writes" }]), "c1", 0)).toMatchObject({
      mode: "writes",
      label: "MCP Read/Write",
    });
    expect(deriveMcpShield(running, cfg([{ id: "c1", writes: true }]), "c1", 0)).toMatchObject({
      mode: "writes",
      label: "MCP Read/Write",
    });
  });
});
