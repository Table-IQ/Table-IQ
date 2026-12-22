/**
 * Local-only 1-time post-wow GitHub Star prompt state.
 * Zero telemetry, zero network requests — stored solely in localStorage.
 */

export const STAR_TOAST_STORAGE_KEY = "gridbolt-star-toast-v1";
export const STAR_TOAST_EVENT = "gridbolt:star-toast";
export const GITHUB_REPO_URL = "https://github.com/gridbolt/gridbolt";

export interface StarToastState {
  commits: number;
  mcpEvents: number;
  dismissed: boolean;
}

export type StarToastReason = "commits" | "mcp" | null;

const EMPTY_STATE: StarToastState = { commits: 0, mcpEvents: 0, dismissed: false };

function storage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function readStarToastState(store: Pick<Storage, "getItem"> | null = storage()): StarToastState {
  if (!store) return { ...EMPTY_STATE };
  try {
    const raw = store.getItem(STAR_TOAST_STORAGE_KEY);
    if (!raw) return { ...EMPTY_STATE };
    const parsed = JSON.parse(raw) as Partial<StarToastState>;
    return {
      commits: typeof parsed.commits === "number" && Number.isFinite(parsed.commits) ? Math.max(0, Math.floor(parsed.commits)) : 0,
      mcpEvents: typeof parsed.mcpEvents === "number" && Number.isFinite(parsed.mcpEvents) ? Math.max(0, Math.floor(parsed.mcpEvents)) : 0,
      dismissed: Boolean(parsed.dismissed),
    };
  } catch {
    return { ...EMPTY_STATE };
  }
}

function writeState(next: StarToastState, store: Pick<Storage, "setItem"> | null = storage()): void {
  if (!store) return;
  try {
    store.setItem(STAR_TOAST_STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Ignore quota / private-mode storage failures */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STAR_TOAST_EVENT));
  }
}

export function starToastReason(state: StarToastState): StarToastReason {
  if (state.dismissed) return null;
  if (state.mcpEvents >= 1) return "mcp";
  if (state.commits >= 3) return "commits";
  return null;
}

export function shouldShowStarToast(store: Pick<Storage, "getItem"> | null = storage()): boolean {
  return starToastReason(readStarToastState(store)) !== null;
}

export function recordCommitSuccess(store: Pick<Storage, "getItem" | "setItem"> | null = storage()): StarToastState {
  const curr = readStarToastState(store);
  if (curr.dismissed) return curr;
  const next = { ...curr, commits: curr.commits + 1 };
  writeState(next, store);
  return next;
}

export function recordMcpFirewallEvent(store: Pick<Storage, "getItem" | "setItem"> | null = storage()): StarToastState {
  const curr = readStarToastState(store);
  if (curr.dismissed) return curr;
  const next = { ...curr, mcpEvents: curr.mcpEvents + 1 };
  writeState(next, store);
  return next;
}

export function dismissStarToast(store: Pick<Storage, "getItem" | "setItem"> | null = storage()): StarToastState {
  const curr = readStarToastState(store);
  const next = { ...curr, dismissed: true };
  writeState(next, store);
  return next;
}
