import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";
import {
  isIpcBridge,
  mcpApproveProposal,
  mcpPendingProposals,
  mcpRejectProposal,
  type ApprovedProposalResult,
  type StagedProposal,
} from "../lib/commands";

export const PROPOSALS_CHANGED_EVENT = "mcp:proposals-changed";
const POLL_MS = 2000;

interface McpProposalsState {
  proposals: StagedProposal[];
  busyId: string | null;
  error: string | null;
  refresh: () => Promise<void>;
  approve: (id: string) => Promise<ApprovedProposalResult | null>;
  reject: (id: string, reason?: string) => Promise<boolean>;
}

export const useMcpProposals = create<McpProposalsState>()((set, get) => ({
  proposals: [],
  busyId: null,
  error: null,
  refresh: async () => {
    try {
      const proposals = await mcpPendingProposals();
      set({ proposals });
    } catch (e) {
      set({ error: String(e) });
    }
  },
  approve: async (id: string) => {
    if (get().busyId) return null;
    set({ busyId: id, error: null });
    try {
      const res = await mcpApproveProposal(id);
      set((s) => ({
        proposals: s.proposals.filter((p) => p.id !== id),
      }));
      return res;
    } catch (e) {
      set({ error: String(e) });
      void get().refresh();
      return null;
    } finally {
      set({ busyId: null });
    }
  },
  reject: async (id: string, reason?: string) => {
    if (get().busyId) return false;
    set({ busyId: id, error: null });
    try {
      await mcpRejectProposal(id, reason);
      set((s) => ({
        proposals: s.proposals.filter((p) => p.id !== id),
      }));
      return true;
    } catch (e) {
      set({ error: String(e) });
      void get().refresh();
      return false;
    } finally {
      set({ busyId: null });
    }
  },
}));

/** Subscribe to Rust proposal notifications plus a visibility-aware fallback poll. */
export function startMcpProposalsSync(): () => void {
  if (!isTauri() && !isIpcBridge()) return () => {};
  let disposed = false;
  let unlisten: (() => void) | undefined;

  void useMcpProposals.getState().refresh();
  if (isTauri()) {
    void listen(PROPOSALS_CHANGED_EVENT, () => {
      if (!disposed) void useMcpProposals.getState().refresh();
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
  }

  const timer = window.setInterval(() => {
    if (!disposed && !document.hidden) void useMcpProposals.getState().refresh();
  }, isIpcBridge() ? 800 : POLL_MS);

  return () => {
    disposed = true;
    unlisten?.();
    window.clearInterval(timer);
  };
}
