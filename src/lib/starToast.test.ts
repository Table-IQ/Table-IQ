import { describe, expect, it } from "vitest";
import {
  dismissStarToast,
  readStarToastState,
  recordCommitSuccess,
  recordMcpFirewallEvent,
  shouldShowStarToast,
  starToastReason,
} from "./starToast";

function makeMemStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe("starToast", () => {
  it("shows after 3 committed staged edits and never again after dismissal", () => {
    const store = makeMemStorage();
    expect(shouldShowStarToast(store)).toBe(false);
    recordCommitSuccess(store);
    recordCommitSuccess(store);
    expect(shouldShowStarToast(store)).toBe(false);
    recordCommitSuccess(store);
    expect(shouldShowStarToast(store)).toBe(true);
    expect(starToastReason(readStarToastState(store))).toBe("commits");

    dismissStarToast(store);
    expect(shouldShowStarToast(store)).toBe(false);
    recordCommitSuccess(store);
    recordMcpFirewallEvent(store);
    expect(shouldShowStarToast(store)).toBe(false);
  });

  it("shows immediately on the first MCP firewall event", () => {
    const store = makeMemStorage();
    recordMcpFirewallEvent(store);
    expect(shouldShowStarToast(store)).toBe(true);
    expect(starToastReason(readStarToastState(store))).toBe("mcp");
  });
});
