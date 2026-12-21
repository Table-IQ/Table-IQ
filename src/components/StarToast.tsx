import { useEffect, useState } from "react";
import {
  GITHUB_REPO_URL,
  STAR_TOAST_EVENT,
  dismissStarToast,
  readStarToastState,
  starToastReason,
  type StarToastReason,
} from "../lib/starToast";
import { IconClose } from "./ui/Icon";

async function openRepoUrl(): Promise<void> {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(GITHUB_REPO_URL);
  } catch {
    window.open(GITHUB_REPO_URL, "_blank", "noopener,noreferrer");
  }
}

/**
 * Calm, local-only, 1-time GitHub Star toast triggered after a real wow moment
 * (3 committed staged edits or first handled MCP firewall proposal). Zero telemetry.
 */
export function StarToast() {
  const [reason, setReason] = useState<StarToastReason>(() => starToastReason(readStarToastState()));

  useEffect(() => {
    const sync = () => setReason(starToastReason(readStarToastState()));
    window.addEventListener(STAR_TOAST_EVENT, sync);
    return () => window.removeEventListener(STAR_TOAST_EVENT, sync);
  }, []);

  if (!reason) return null;

  const title =
    reason === "mcp"
      ? "MCP firewall just protected your database."
      : "Three clean atomic commits in the books.";
  const body =
    "If Gridbolt is saving you time, a quick GitHub star helps other developers find it. This prompt won't appear again.";

  return (
    <div
      role="status"
      className="tiq-slide-in fixed right-4 bottom-10 z-50 w-80 rounded-lg border border-border bg-bg p-3.5 shadow-[var(--shadow-pop)]"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-text">{title}</div>
          <p className="mt-1 text-[11.5px] leading-snug text-muted">{body}</p>
        </div>
        <button
          onClick={() => dismissStarToast()}
          aria-label="Dismiss"
          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-2 hover:text-text"
        >
          <IconClose size={11} />
        </button>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          onClick={() => dismissStarToast()}
          className="h-7 rounded-[var(--radius)] px-2.5 text-[11.5px] text-muted hover:bg-surface-2 hover:text-text"
        >
          Dismiss
        </button>
        <button
          onClick={() => {
            void openRepoUrl();
            dismissStarToast();
          }}
          className="h-7 rounded-[var(--radius)] bg-primary px-3 text-[11.5px] font-medium text-white hover:bg-primary-hover"
        >
          Star on GitHub
        </button>
      </div>
    </div>
  );
}
