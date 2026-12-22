import { describe, expect, it } from "vitest";
import { inspectorVisibleForTab } from "./inspectorLayout";

describe("inspectorVisibleForTab", () => {
  it("respects tableWanted on table tabs", () => {
    expect(inspectorVisibleForTab("table", true)).toBe(true);
    expect(inspectorVisibleForTab("table", false)).toBe(false);
  });

  it("auto-collapses on non-table tabs and empty workspace", () => {
    for (const kind of [undefined, "query", "erd", "users", "metrics", "mcp"] as const) {
      expect(inspectorVisibleForTab(kind, true)).toBe(false);
      expect(inspectorVisibleForTab(kind, false)).toBe(false);
    }
  });
});
