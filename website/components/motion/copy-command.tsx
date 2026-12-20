"use client";

import { useState } from "react";

export function CopyCommand({ command, label = "Copy command" }: { command: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="inline-flex max-w-full items-center gap-3 rounded-lg border border-rule bg-paper-2 px-4 py-2.5 font-mono text-xs text-ink sm:text-sm">
      <span aria-hidden="true" className="select-none text-signal">$</span>
      <code className="overflow-x-auto whitespace-nowrap">{command}</code>
      <button
        type="button"
        onClick={onCopy}
        aria-label={label}
        className="shrink-0 rounded border border-rule bg-paper-3 px-2.5 py-1 font-sans text-xs font-medium text-ink transition-colors hover:border-signal hover:text-signal"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
