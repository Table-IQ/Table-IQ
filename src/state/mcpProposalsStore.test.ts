import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StagedProposal } from "../lib/commands";

const { listMock, approveMock, rejectMock } = vi.hoisted(() => ({
  listMock: vi.fn<() => Promise<StagedProposal[]>>(),
  approveMock: vi.fn(),
  rejectMock: vi.fn(),
}));

vi.mock("../lib/commands", () => ({
  mcpPendingProposals: listMock,
  mcpApproveProposal: approveMock,
  mcpRejectProposal: rejectMock,
}));

import { useMcpProposals } from "./mcpProposalsStore";

const p1: StagedProposal = {
  id: "p1",
  conn_id: "c1",
  conn_name: "Orders DB",
  engine: "postgres",
  database: "orders",
  client: "claude-code",
  sql: "UPDATE orders SET status = 'shipped' WHERE id = 42",
  reason: "mark shipped",
  explain: "Update on orders",
  created_at_ms: 100,
};

describe("useMcpProposals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useMcpProposals.setState({ proposals: [], busyId: null, error: null });
  });

  it("refreshes pending proposals and removes approved ones", async () => {
    listMock.mockResolvedValueOnce([p1]);
    await useMcpProposals.getState().refresh();
    expect(useMcpProposals.getState().proposals).toEqual([p1]);

    approveMock.mockResolvedValueOnce({
      proposal_id: "p1",
      status: "approved",
      rows_affected: 1,
      columns: [],
      rows: [],
      truncated: false,
      ms: 4,
    });
    const res = await useMcpProposals.getState().approve("p1");
    expect(res?.rows_affected).toBe(1);
    expect(useMcpProposals.getState().proposals).toEqual([]);
  });

  it("removes rejected proposals and surfaces errors on failure", async () => {
    useMcpProposals.setState({ proposals: [p1] });
    rejectMock.mockResolvedValueOnce(undefined);
    expect(await useMcpProposals.getState().reject("p1", "not now")).toBe(true);
    expect(rejectMock).toHaveBeenCalledWith("p1", "not now");
    expect(useMcpProposals.getState().proposals).toEqual([]);

    useMcpProposals.setState({ proposals: [p1] });
    approveMock.mockRejectedValueOnce(new Error("boom"));
    listMock.mockResolvedValueOnce([]);
    expect(await useMcpProposals.getState().approve("p1")).toBeNull();
    expect(useMcpProposals.getState().error).toContain("boom");
    expect(useMcpProposals.getState().busyId).toBeNull();
  });
});
