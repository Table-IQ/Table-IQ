import { useEffect, useState } from "react";
import {
  discoverLocalConnections,
  parseDbeaverConnections,
  saveConnection,
  type ConnConfig,
  type DiscoveredConnection,
} from "../lib/commands";
import { isDuplicateConn, parseEnvConnections } from "../lib/envImport";
import { EngineIcon, engineLabel } from "./ui/EngineIcon";
import { IconClose, IconImport, IconRefresh } from "./ui/Icon";

interface CandidateRow {
  id: string;
  source: string;
  detail: string;
  config: ConnConfig;
  password?: string;
  duplicate: boolean;
}

export function DiscoverModal({
  saved,
  onImported,
  onClose,
}: {
  saved: readonly ConnConfig[];
  onImported: (count: number) => void;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<CandidateRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const mergeRows = (incoming: CandidateRow[]) => {
    setRows((prev) => {
      const seen = new Set(prev.map((r) => `${r.source}:${r.config.engine}:${r.config.host}:${r.config.port}:${r.config.database}`));
      const next = [...prev];
      const autoSelect: string[] = [];
      for (const row of incoming) {
        const key = `${row.source}:${row.config.engine}:${row.config.host}:${row.config.port}:${row.config.database}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(row);
        if (!row.duplicate) autoSelect.push(row.id);
      }
      if (autoSelect.length > 0) {
        setSelected((s) => {
          const copy = new Set(s);
          for (const id of autoSelect) copy.add(id);
          return copy;
        });
      }
      return next;
    });
  };

  const scan = async () => {
    setLoading(true);
    setError(null);
    try {
      const found: DiscoveredConnection[] = await discoverLocalConnections();
      const mapped: CandidateRow[] = found.map((item) => ({
        id: item.config.id,
        source: item.source,
        detail: item.detail,
        config: item.config,
        duplicate: isDuplicateConn(item.config, saved),
      }));
      setRows(mapped);
      setSelected(new Set(mapped.filter((r) => !r.duplicate).map((r) => r.id)));
    } catch (e) {
      setError(`Scan failed: ${e}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void scan();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const copy = new Set(prev);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return copy;
    });
  };

  const onEnvFile = async (file: File) => {
    setError(null);
    const text = await file.text();
    const parsed = parseEnvConnections(text);
    if (parsed.length === 0) {
      setError(`No database URLs found in ${file.name}.`);
      return;
    }
    mergeRows(
      parsed.map((item) => ({
        id: item.config.id,
        source: ".env",
        detail: `${item.sourceKey} · ${item.config.host}:${item.config.port}`,
        config: item.config,
        password: item.password || undefined,
        duplicate: isDuplicateConn(item.config, saved),
      })),
    );
  };

  const onDbeaverFile = async (file: File) => {
    setError(null);
    try {
      const found = await parseDbeaverConnections(await file.text());
      if (found.length === 0) {
        setError(`No supported connections found in ${file.name}.`);
        return;
      }
      mergeRows(
        found.map((item) => ({
          id: item.config.id,
          source: "DBeaver",
          detail: item.detail,
          config: item.config,
          duplicate: isDuplicateConn(item.config, saved),
        })),
      );
    } catch (e) {
      setError(String(e));
    }
  };

  const doImport = async () => {
    const chosen = rows.filter((r) => selected.has(r.id));
    if (chosen.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      for (const item of chosen) {
        await saveConnection(item.config, item.password);
      }
      onImported(chosen.length);
      onClose();
    } catch (e) {
      setError(`Import failed: ${e}`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="tiq-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Auto-detect and import connections"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-[580px] max-w-full flex-col rounded-xl border border-border bg-bg shadow-[var(--shadow-pop)]"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-[14px] font-semibold text-text">Auto-Detect &amp; Import</h2>
            <p className="text-[11.5px] text-muted">
              Scan local Docker containers, TablePlus, DBeaver, or load a <span className="font-mono">.env</span> file. Non-secret metadata only; <span className="font-mono">.env</span> passwords go straight to the OS keychain.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-text"
          >
            <IconClose size={14} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface/60 px-5 py-2.5 text-[11.5px]">
          <button
            onClick={() => void scan()}
            disabled={loading}
            className="inline-flex h-7 items-center gap-1.5 rounded-[var(--radius)] border border-border bg-bg px-2.5 text-text hover:bg-surface-2 disabled:opacity-50"
          >
            <IconRefresh size={11} className={loading ? "animate-spin" : ""} />
            Re-scan
          </button>
          <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius)] border border-border bg-bg px-2.5 text-text hover:bg-surface-2">
            <IconImport size={11} />
            Load .env file
            <input
              type="file"
              accept=".env,.env.*,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onEnvFile(f);
                e.currentTarget.value = "";
              }}
            />
          </label>
          <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius)] border border-border bg-bg px-2.5 text-text hover:bg-surface-2">
            <IconImport size={11} />
            Load DBeaver JSON
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onDbeaverFile(f);
                e.currentTarget.value = "";
              }}
            />
          </label>
        </div>

        <div className="min-h-[160px] flex-1 overflow-auto p-4">
          {loading ? (
            <div className="flex h-36 items-center justify-center gap-2 text-[12px] text-muted">
              <IconRefresh size={13} className="animate-spin" />
              Checking Docker, TablePlus &amp; DBeaver…
            </div>
          ) : rows.length === 0 ? (
            <div className="flex h-36 flex-col items-center justify-center gap-1 text-center text-[12px] text-muted">
              <div>No local database containers or client configs detected automatically.</div>
              <div className="text-[11px] text-muted-2">
                Try loading a <span className="font-mono">.env</span> file or DBeaver <span className="font-mono">data-sources.json</span> above.
              </div>
            </div>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {rows.map((row) => (
                <li key={row.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-[var(--radius)] border border-border bg-surface/40 px-3 py-2 hover:bg-surface">
                    <input
                      type="checkbox"
                      checked={selected.has(row.id)}
                      onChange={() => toggle(row.id)}
                      className="h-3.5 w-3.5 accent-primary"
                    />
                    <EngineIcon engine={row.config.engine} profile={row.config.profile} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[12.5px] font-medium text-text">{row.config.name}</span>
                        <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-muted">
                          {row.source}
                        </span>
                        <span className="text-[10.5px] text-muted-2">
                          {engineLabel(row.config.engine, row.config.profile)}
                        </span>
                        {row.duplicate && (
                          <span className="rounded bg-warn/15 px-1.5 py-0.5 text-[10px] text-warn">
                            Already saved
                          </span>
                        )}
                      </div>
                      <div className="truncate font-mono text-[11px] text-muted">{row.detail}</div>
                    </div>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {error && <div className="mt-3 rounded-md bg-danger/10 px-3 py-2 text-[11.5px] text-danger">{error}</div>}
        </div>

        <div className="flex items-center justify-between border-t border-border px-5 py-3">
          <span className="text-[11px] text-muted">
            {selected.size} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="h-8 rounded-[var(--radius)] border border-border px-3 text-[12px] text-muted hover:text-text"
            >
              Cancel
            </button>
            <button
              onClick={() => void doImport()}
              disabled={selected.size === 0 || importing}
              className="h-8 rounded-[var(--radius)] bg-primary px-3.5 text-[12px] font-medium text-white hover:bg-primary-hover disabled:opacity-50"
            >
              {importing ? "Importing…" : `Import ${selected.size || ""}`.trim()}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
