import { useCallback, useEffect, useRef, useState } from "react";
import {
  listConnections,
  mcpActivity,
  mcpStatus,
  type ConnConfig,
  type McpActivity,
  type McpStatus,
} from "../lib/commands";
import { connName, mergeActivity, MCP_ACTIVITY_CAP } from "../lib/mcpActivity";
import { formatLogTs, shouldApply } from "../lib/sqlLog";
import { oneLine } from "../lib/history";
import { logError } from "../lib/report";
import { useMcpProposals } from "../state/mcpProposalsStore";
import { useSettingsUi } from "./Settings";
import { Toolbar, ToolbarButton, ToolbarSpacer } from "./ui/Toolbar";
import { StatusDot } from "./ui/StatusBar";

const POLL_MS = 2000;

const openMcpSettings = () => useSettingsUi.getState().show("mcp");

export function McpActivityView({
  onOpenInSqlTab,
}: {
  onOpenInSqlTab?: (connId: string | null, sql: string, title?: string) => void;
} = {}) {
  const [activities, setActivities] = useState<McpActivity[]>([]);
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [conns, setConns] = useState<ConnConfig[]>([]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const { proposals, busyId, error: proposalError, approve, reject } = useMcpProposals();
  const lastSeqRef = useRef(0);
  const genRef = useRef(0);
  const statusReqRef = useRef(0);
  const settingsOpen = useSettingsUi((s) => s.open);
  const wasSettingsOpenRef = useRef(settingsOpen);

  const refreshStatus = useCallback(() => {
    const req = ++statusReqRef.current;
    mcpStatus()
      .then((s) => {
        if (shouldApply(req, statusReqRef.current)) setStatus(s);
      })
      .catch((e) => logError("mcp activity: status", e));
  }, []);

  useEffect(() => {
    listConnections()
      .then(setConns)
      .catch((e) => logError("mcp activity: connections", e));
  }, []);

  useEffect(() => {
    let stopped = false;
    let inFlight = false;
    const gen = ++genRef.current;
    const tick = () => {
      if (stopped || document.hidden || inFlight) return;
      inFlight = true;
      refreshStatus();
      mcpActivity(lastSeqRef.current)
        .then((next) => {
          if (stopped || !shouldApply(gen, genRef.current) || next.length === 0) return;
          lastSeqRef.current = next[next.length - 1].seq;
          setActivities((prev) => mergeActivity(prev, next, MCP_ACTIVITY_CAP));
        })
        .catch((e) => logError("mcp activity: poll", e))
        .finally(() => {
          inFlight = false;
        });
    };
    tick();
    const id = window.setInterval(tick, POLL_MS);
    return () => {
      stopped = true;
      genRef.current++;
      statusReqRef.current++;
      window.clearInterval(id);
    };
  }, [refreshStatus]);

  useEffect(() => {
    const wasOpen = wasSettingsOpenRef.current;
    wasSettingsOpenRef.current = settingsOpen;
    if (wasOpen && !settingsOpen) refreshStatus();
    return () => {
      statusReqRef.current++;
    };
  }, [settingsOpen, refreshStatus]);

  const toggleExpanded = (seq: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(seq)) next.delete(seq);
      else next.add(seq);
      return next;
    });

  const statusText = status?.running
    ? `Running at ${status.url}`
    : status?.error ?? "MCP server is stopped";

  return (
    <div className="flex h-full flex-col">
      <Toolbar>
        <StatusDot tone={status?.running ? "ok" : status?.error ? "danger" : "muted"} />
        <span className={status?.error && !status.running ? "text-danger" : "text-text"}>
          {statusText}
        </span>
        <ToolbarSpacer />
        <ToolbarButton label="Settings → MCP" onClick={openMcpSettings} />
      </Toolbar>
      {proposals.length > 0 && (
        <div className="border-b border-warn/40 bg-warn/10 px-3 py-2 text-xs">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="font-semibold text-warn">
              {proposals.length} Pending Agent Proposal{proposals.length === 1 ? "" : "s"}
            </span>
            {proposalError && <span className="text-danger">{proposalError}</span>}
          </div>
          <div className="space-y-2">
            {proposals.map((p) => (
              <div key={p.id} className="rounded-md border border-border bg-bg p-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                  <span>
                    <strong className="text-text">{p.conn_name}</strong> · {p.engine} · {p.client}
                    {p.reason ? ` — ${p.reason}` : ""}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {onOpenInSqlTab && (
                      <button
                        type="button"
                        className="rounded border border-border px-2 py-0.5 text-[11px] text-text hover:bg-surface-2"
                        onClick={() => onOpenInSqlTab(p.conn_id, p.sql, `Proposal: ${p.conn_name}`)}
                      >
                        Open in SQL Tab
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      className="rounded border border-border px-2 py-0.5 text-[11px] text-muted hover:bg-surface-2 hover:text-text disabled:opacity-50"
                      onClick={() => void reject(p.id)}
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyId === p.id}
                      className="rounded bg-primary px-2 py-0.5 text-[11px] font-medium text-white hover:bg-primary-hover disabled:opacity-50"
                      onClick={() => void approve(p.id)}
                    >
                      Approve
                    </button>
                  </div>
                </div>
                <pre className="max-h-[120px] overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] text-text">
                  {p.sql}
                </pre>
                {p.explain && (
                  <pre className="mt-1 max-h-[80px] overflow-auto whitespace-pre-wrap rounded bg-surface px-2 py-1 font-mono text-[10px] text-muted">
                    {p.explain}
                  </pre>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        {activities.length === 0 ? (
          <div className="p-4 text-xs text-muted">
            No MCP activity yet. Share a connection and enable the server in{" "}
            <button type="button" className="text-primary hover:underline" onClick={openMcpSettings}>
              Settings → MCP
            </button>
            , then connect an agent (Claude Code, Cursor, Codex, OpenCode, Windsurf, Zed, or Claude Desktop) — its tool calls will show up
            here.
          </div>
        ) : (
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-surface text-[10px] uppercase tracking-wider text-muted">
              <tr>
                <th className="border-b border-border px-2 py-1 text-left font-semibold">Time</th>
                <th className="border-b border-border px-2 py-1 text-left font-semibold">Client</th>
                <th className="border-b border-border px-2 py-1 text-left font-semibold">Tool</th>
                <th className="border-b border-border px-2 py-1 text-left font-semibold">Connection</th>
                <th className="border-b border-border px-2 py-1 text-left font-semibold">SQL</th>
                <th className="border-b border-border px-2 py-1 text-right font-semibold">Rows</th>
                <th className="border-b border-border px-2 py-1 text-right font-semibold">ms</th>
                <th className="border-b border-border px-2 py-1 text-left font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((a) => (
                <ActivityRow
                  key={a.seq}
                  activity={a}
                  connLabel={connName(a.conn_id, conns)}
                  expanded={expanded.has(a.seq)}
                  onToggleExpanded={() => toggleExpanded(a.seq)}
                  onOpenInSqlTab={onOpenInSqlTab}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function StatusCell({ activity: a }: { activity: McpActivity }) {
  switch (a.status) {
    case "staged":
      return (
        <span className="inline-flex items-center gap-1.5 text-warn">
          <StatusDot tone="warn" />
          Staged
        </span>
      );
    case "approved":
      return (
        <span className="inline-flex items-center gap-1.5 text-ok">
          <StatusDot tone="ok" />
          Approved
        </span>
      );
    case "rejected":
      return (
        <span className="inline-flex items-center gap-1.5 text-muted" title={a.error ?? undefined}>
          <StatusDot tone="muted" />
          Rejected
        </span>
      );
    case "blocked":
      return (
        <span className="inline-flex items-center gap-1.5 text-danger" title={a.error ?? undefined}>
          <StatusDot tone="danger" />
          Blocked
        </span>
      );
    default:
      return a.ok ? (
        <span className="inline-flex items-center gap-1.5 text-ok">
          <StatusDot tone="ok" />
          OK
        </span>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-danger" title={a.error ?? undefined}>
          <StatusDot tone="danger" />
          Error
        </span>
      );
  }
}

function ActivityRow({
  activity: a,
  connLabel,
  expanded,
  onToggleExpanded,
  onOpenInSqlTab,
}: {
  activity: McpActivity;
  connLabel: string;
  expanded: boolean;
  onToggleExpanded: () => void;
  onOpenInSqlTab?: (connId: string | null, sql: string, title?: string) => void;
}) {
  const canOpenSql = !!onOpenInSqlTab && a.sql !== null && (a.tool === "run_query" || a.tool === "propose_write");
  const maskedCols = a.masked_cols ?? 0;

  return (
    <tr className="hover:bg-surface-2">
      <td className="whitespace-nowrap border-b border-border px-2 py-1 font-mono text-muted">
        {formatLogTs(a.ts_ms * 1000)}
      </td>
      <td className="max-w-[140px] truncate border-b border-border px-2 py-1" title={a.client}>
        {a.client}
      </td>
      <td className="whitespace-nowrap border-b border-border px-2 py-1 font-mono">{a.tool}</td>
      <td className="max-w-[140px] truncate border-b border-border px-2 py-1" title={connLabel}>
        {connLabel}
      </td>
      <td className="max-w-[28rem] border-b border-border px-2 py-1 font-mono">
        {a.sql === null ? (
          <span className="text-muted">—</span>
        ) : expanded ? (
          <div className="flex flex-col items-start gap-1">
            <pre className="max-w-full whitespace-pre-wrap break-all text-[11px]">{a.sql}</pre>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="text-primary hover:underline"
                aria-expanded={true}
                aria-label={`Hide full SQL (row ${a.seq})`}
                onClick={onToggleExpanded}
              >
                Collapse
              </button>
              {canOpenSql && (
                <button
                  type="button"
                  className="text-primary hover:underline"
                  onClick={() => onOpenInSqlTab?.(a.conn_id, a.sql!, `MCP: ${a.tool}`)}
                >
                  Open in SQL Tab
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate">{oneLine(a.sql)}</span>
            {maskedCols > 0 && (
              <span className="shrink-0 rounded bg-surface-2 px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted">
                {maskedCols} col{maskedCols === 1 ? "" : "s"} masked
              </span>
            )}
            <button
              type="button"
              className="shrink-0 text-primary hover:underline"
              aria-expanded={false}
              aria-label={`Show full SQL (row ${a.seq})`}
              onClick={onToggleExpanded}
            >
              Expand
            </button>
            {canOpenSql && (
              <button
                type="button"
                className="shrink-0 text-primary hover:underline"
                onClick={() => onOpenInSqlTab?.(a.conn_id, a.sql!, `MCP: ${a.tool}`)}
              >
                Open in SQL Tab
              </button>
            )}
          </div>
        )}
      </td>
      <td className="border-b border-border px-2 py-1 text-right font-mono">{a.rows ?? "—"}</td>
      <td className="border-b border-border px-2 py-1 text-right font-mono">{a.ms}</td>
      <td className="whitespace-nowrap border-b border-border px-2 py-1">
        <StatusCell activity={a} />
      </td>
    </tr>
  );
}
