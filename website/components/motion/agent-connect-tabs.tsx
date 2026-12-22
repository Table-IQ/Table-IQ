"use client";

import { type KeyboardEvent, useId, useRef, useState } from "react";
import { CopyCommand } from "@/components/motion/copy-command";

type AgentConfig =
  | {
      id: string;
      name: string;
      kind: "cli";
      hint: string;
      command: string;
      copyLabel: string;
    }
  | {
      id: string;
      name: string;
      kind: "file";
      file: string;
      snippet: string;
      copyLabel: string;
    };

const AGENT_CONFIGS: AgentConfig[] = [
  {
    id: "claude",
    name: "Claude Code",
    kind: "cli",
    hint: "Settings → MCP · copy token first",
    command:
      'claude mcp add --transport http --scope user gridbolt http://127.0.0.1:7431/mcp --header "Authorization: Bearer YOUR_TOKEN"',
    copyLabel: "Copy Claude Code MCP command",
  },
  {
    id: "cursor",
    name: "Cursor",
    kind: "file",
    file: "~/.cursor/mcp.json",
    snippet: `{
  "mcpServers": {
    "gridbolt": {
      "url": "http://127.0.0.1:7431/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN"
      }
    }
  }
}`,
    copyLabel: "Copy Cursor MCP config JSON",
  },
  {
    id: "codex",
    name: "Codex",
    kind: "file",
    file: "~/.codex/config.toml",
    snippet: `[mcp_servers.gridbolt]
url = "http://127.0.0.1:7431/mcp"
http_headers = { Authorization = "Bearer YOUR_TOKEN" }`,
    copyLabel: "Copy Codex MCP config TOML",
  },
  {
    id: "opencode",
    name: "OpenCode",
    kind: "cli",
    hint: "Settings → MCP · loopback HTTP",
    command:
      'opencode mcp add gridbolt --url http://127.0.0.1:7431/mcp --header "Authorization=Bearer YOUR_TOKEN"',
    copyLabel: "Copy OpenCode MCP command",
  },
];

export function AgentConnectTabs() {
  const [active, setActive] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();
  const current = AGENT_CONFIGS[active];

  function focusTab(nextIdx: number) {
    const wrapped = (nextIdx + AGENT_CONFIGS.length) % AGENT_CONFIGS.length;
    setActive(wrapped);
    tabRefs.current[wrapped]?.focus();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    switch (e.key) {
      case "ArrowRight":
        e.preventDefault();
        focusTab(idx + 1);
        break;
      case "ArrowLeft":
        e.preventDefault();
        focusTab(idx - 1);
        break;
      case "Home":
        e.preventDefault();
        focusTab(0);
        break;
      case "End":
        e.preventDefault();
        focusTab(AGENT_CONFIGS.length - 1);
        break;
    }
  }

  async function copyFileSnippet(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      setCopiedId(null);
    }
  }

  return (
    <div className="mt-6 rounded-[10px] border border-rule bg-paper">
      <div
        role="tablist"
        aria-label="Quick-connect MCP snippets"
        className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-rule bg-paper-2 px-2 py-1"
      >
        {AGENT_CONFIGS.map((agent, idx) => {
          const isSelected = active === idx;
          return (
            <button
              key={agent.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`${baseId}-tab-${agent.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${baseId}-panel-${agent.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActive(idx)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`tab-indicator shrink-0 whitespace-nowrap rounded-[4px] px-3 py-2 text-xs font-medium transition-colors ${
                isSelected ? "text-ink" : "text-muted hover:text-ink-2"
              }`}
            >
              {agent.name}
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel-${current.id}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${current.id}`}
        className="p-3.5"
      >
        {current.kind === "cli" ? (
          <div className="space-y-2.5">
            <CopyCommand command={current.command} label={current.copyLabel} />
            <p className="font-mono text-[11px] text-muted">{current.hint}</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-rule bg-paper-2">
            <div className="flex items-center justify-between gap-2 border-b border-rule px-3 py-1.5">
              <span className="truncate font-mono text-[11px] text-muted">{current.file}</span>
              <button
                type="button"
                onClick={() => copyFileSnippet(current.id, current.snippet)}
                aria-label={current.copyLabel}
                className="shrink-0 rounded border border-rule bg-paper-3 px-2.5 py-0.5 font-sans text-xs font-medium text-ink transition-colors hover:border-signal hover:text-signal"
              >
                {copiedId === current.id ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto px-3 py-2.5 font-mono text-xs leading-relaxed text-ink">
              <code>{current.snippet}</code>
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
