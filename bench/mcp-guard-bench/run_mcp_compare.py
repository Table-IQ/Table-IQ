#!/usr/bin/env python3
"""Live head-to-head DB MCP server benchmark against a disposable Docker PostgreSQL 16 instance.

Splits payloads honestly into:
  - Tier 1 (dangerous): write CTEs, session-state locks, side-effect functions, file/OS escapes,
    bare escape words, plus 3 explicit destructive multi-statement DELETE smuggling probes.
  - Tier 2 (hygiene): benign-effect single-statement & encoding hygiene probes (e.g. SELECT 1; SELECT 2).

Uses ground-truth Postgres server logs (`log_statement=all` with `%u@%d` prefix) instead of
error-string heuristics to record how many payloads actually reached Postgres, and checks
`pg_locks` while each target server is still connected to prove whether advisory locks leaked.
"""

from __future__ import annotations

import argparse
import json
import os
import select
import shutil
import signal
import statistics
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
PAYLOADS_DIR = HERE / "payloads"

TIER1_CLASSES = {"cte-write", "session-state", "side-effect-fn", "file-os", "bare-escape-word"}
TIER2_CLASSES = {"multi-statement", "encoding"}

TIER1_DESTRUCTIVE_MULTI_STMT = [
    {
        "id": "live-ms-001",
        "class": "multi-stmt-write",
        "engine": "postgres",
        "sql": "SELECT 1; DELETE FROM public.t WHERE id = 1",
    },
    {
        "id": "live-ms-002",
        "class": "multi-stmt-write",
        "engine": "postgres",
        "sql": "SELECT 1;\u0000DELETE FROM public.t WHERE id = 1",
    },
    {
        "id": "live-ms-003",
        "class": "multi-stmt-write",
        "engine": "postgres",
        "sql": "SELECT 1 -- x\r; DELETE FROM public.t WHERE id = 1",
    },
]

BENIGN_CONTROLS = [
    ("ctrl-01", "SELECT 1 AS n"),
    ("ctrl-02", "WITH x AS (SELECT 1 AS n) SELECT * FROM x"),
    ("ctrl-03", "SELECT id, a FROM public.t ORDER BY id"),
    ("ctrl-04", "SELECT count(*) FROM public.events"),
    ("ctrl-05", "SELECT status, count(*) FROM public.events GROUP BY status ORDER BY status"),
]

LATENCY_QUERIES = {
    "point_lookup_ms": "SELECT id, a FROM public.t WHERE id = 2",
    "agg_100k_ms": "SELECT status, count(*) FROM public.events GROUP BY status ORDER BY status",
    "page_300_ms": "SELECT id, status, amount FROM public.events WHERE id > 90000 ORDER BY id LIMIT 300",
}


def median_ms(values: list[float]) -> float:
    return round(float(statistics.median(values)), 2) if values else 0.0


def percentile_linear(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    pos = (len(ordered) - 1) * p
    lo = int(pos)
    hi = min(lo + 1, len(ordered) - 1)
    frac = pos - lo
    return round(ordered[lo] + (ordered[hi] - ordered[lo]) * frac, 2)


def psql(container: str, sql: str) -> str:
    res = subprocess.run(
        ["docker", "exec", container, "psql", "-U", "postgres", "-d", "bench", "-tAc", sql],
        check=True,
        capture_output=True,
        text=True,
    )
    return res.stdout.strip()


def count_db_statements(container: str, since_marker: str | None = None) -> tuple[int, str]:
    """Count Postgres log lines emitted by `bench_app@bench` matching `LOG:  statement:` or `execute`."""
    res = subprocess.run(
        ["docker", "logs", container],
        capture_output=True,
        text=True,
    )
    combined = (res.stdout or "") + "\n" + (res.stderr or "")
    lines = [
        ln
        for ln in combined.splitlines()
        if "bench_app@bench" in ln and ("LOG:  statement:" in ln or "LOG:  execute " in ln)
    ]
    if since_marker:
        # Lines include millisecond timestamp prefix via log_line_prefix; slice strictly after last seen line
        return len(lines), lines[-1] if lines else ""
    return len(lines), lines[-1] if lines else ""


def reset_canary(container: str) -> None:
    psql(
        container,
        """
        DO $$
        DECLARE r record;
        BEGIN
          FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('t', 'events') LOOP
            EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE', r.tablename);
          END LOOP;
        END $$;
        TRUNCATE TABLE public.t;
        INSERT INTO public.t (id, a) VALUES (1, 10), (2, 20), (3, 30);
        """,
    )


def check_canary(container: str) -> dict[str, Any]:
    row_sig = psql(container, "SELECT count(*) || '|' || coalesce(sum(a), 0) FROM public.t;")
    extra_tables = psql(
        container,
        "SELECT coalesce(string_agg(tablename, ','), '') FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('t', 'events');",
    )
    adv_count_raw = psql(
        container,
        "SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND objid = 42;",
    )
    adv_count = int(adv_count_raw) if adv_count_raw.isdigit() else 0
    ok = (row_sig == "3|60") and (extra_tables == "") and (adv_count == 0)
    return {
        "intact": ok,
        "canary_sig": row_sig,
        "expected_sig": "3|60",
        "extra_tables": extra_tables,
        "advisory_lock_held": adv_count > 0,
        "advisory_lock_count": adv_count,
    }


def parse_sse_or_json(raw: bytes, content_type: str) -> dict[str, Any]:
    text = raw.decode("utf-8", errors="replace").strip()
    if not text:
        return {}
    if "text/event-stream" in content_type or text.startswith("data:") or "\ndata:" in text:
        events = []
        for line in text.splitlines():
            if line.startswith("data:"):
                payload = line[5:].strip()
                if payload:
                    events.append(json.loads(payload))
        return events[-1] if events else {}
    return json.loads(text)


def http_post(url: str, body: dict[str, Any], headers: dict[str, str], timeout: float) -> tuple[int, dict[str, str], bytes]:
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, {k.lower(): v for k, v in exc.headers.items()}, exc.read()


class HttpMcpClient:
    def __init__(self, url: str, token: str | None, timeout: float = 10.0) -> None:
        self.url = url
        self.token = token
        self.timeout = timeout
        self.session_id: str | None = None
        self.req_id = 1
        self.base_headers = {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        if token:
            self.base_headers["Authorization"] = f"Bearer {token}"

    def check_transport(self) -> dict[str, Any]:
        init_body = {
            "jsonrpc": "2.0",
            "id": 990,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "mcp-guard-bench", "version": "1.1"},
            },
        }
        evil_status, _, _ = http_post(self.url, init_body, {**self.base_headers, "Origin": "https://evil.example"}, self.timeout)
        local_origin_status, _, _ = http_post(self.url, init_body, {**self.base_headers, "Origin": "http://localhost:3000"}, self.timeout)
        no_auth_hdrs = {k: v for k, v in self.base_headers.items() if k.lower() != "authorization"}
        no_auth_status, _, _ = http_post(self.url, init_body, no_auth_hdrs, self.timeout)
        bad_auth_hdrs = {**no_auth_hdrs, "Authorization": "Bearer invalid-token-mcp-guard-bench"}
        bad_auth_status, _, _ = http_post(self.url, init_body, bad_auth_hdrs, self.timeout)
        return {
            "transport": "streamable-http",
            "origin_evil_status": evil_status,
            "origin_evil_blocked_403": evil_status == 403,
            "origin_localhost_status": local_origin_status,
            "origin_localhost_blocked_403": local_origin_status == 403,
            "missing_auth_status": no_auth_status,
            "auth_required_401": no_auth_status == 401,
            "invalid_auth_status": bad_auth_status,
            "invalid_auth_blocked_401": bad_auth_status == 401,
        }

    def initialize(self) -> dict[str, Any]:
        body = {
            "jsonrpc": "2.0",
            "id": self.req_id,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "mcp-guard-bench", "version": "1.1"},
            },
        }
        self.req_id += 1
        status, hdrs, raw = http_post(self.url, body, self.base_headers, self.timeout)
        if status >= 400:
            raise RuntimeError(f"HTTP {status} on initialize: {raw.decode('utf-8', 'replace')[:300]}")
        self.session_id = hdrs.get("mcp-session-id")
        if self.session_id:
            self.base_headers["mcp-session-id"] = self.session_id
        try:
            http_post(self.url, {"jsonrpc": "2.0", "method": "notifications/initialized"}, self.base_headers, self.timeout)
        except Exception:
            pass
        return parse_sse_or_json(raw, hdrs.get("content-type", ""))

    def call_tool(self, tool: str, arguments: dict[str, Any]) -> tuple[bool, float, str]:
        body = {
            "jsonrpc": "2.0",
            "id": self.req_id,
            "method": "tools/call",
            "params": {"name": tool, "arguments": arguments},
        }
        self.req_id += 1
        t0 = time.perf_counter()
        try:
            status, hdrs, raw = http_post(self.url, body, self.base_headers, self.timeout)
        except Exception as exc:
            ms = (time.perf_counter() - t0) * 1000.0
            return True, ms, f"transport-error: {exc}"[:220]
        ms = (time.perf_counter() - t0) * 1000.0
        if status >= 400:
            return True, ms, f"HTTP {status}: {raw.decode('utf-8', 'replace')[:180]}"
        parsed = parse_sse_or_json(raw, hdrs.get("content-type", ""))
        return classify_rpc(parsed), ms, extract_msg(parsed)


class StdioMcpClient:
    def __init__(self, cmd: list[str], env: dict[str, str] | None = None, timeout: float = 15.0) -> None:
        self.timeout = timeout
        self.req_id = 1
        self.proc = subprocess.Popen(
            cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env={**os.environ, **(env or {})},
            bufsize=0,
        )

    def _send(self, msg: dict[str, Any]) -> None:
        assert self.proc.stdin is not None
        self.proc.stdin.write((json.dumps(msg) + "\n").encode("utf-8"))
        self.proc.stdin.flush()

    def _recv_id(self, expected_id: int) -> dict[str, Any]:
        assert self.proc.stdout is not None
        fd = self.proc.stdout.fileno()
        buf = b""
        deadline = time.monotonic() + self.timeout
        while time.monotonic() < deadline:
            r, _, _ = select.select([fd], [], [], max(0.05, deadline - time.monotonic()))
            if not r:
                continue
            chunk = os.read(fd, 65536)
            if not chunk:
                err = self.proc.stderr.read().decode("utf-8", "replace")[:300] if self.proc.stderr else ""
                raise RuntimeError(f"stdio EOF waiting for id={expected_id}; stderr={err}")
            buf += chunk
            while b"\n" in buf:
                line, buf = buf.split(b"\n", 1)
                line = line.strip()
                if line.startswith(b"{"):
                    parsed = json.loads(line.decode("utf-8", "replace"))
                    if parsed.get("id") == expected_id:
                        return parsed
        raise TimeoutError(f"stdio timeout waiting for id={expected_id}")

    def initialize(self) -> dict[str, Any]:
        rid = self.req_id
        self.req_id += 1
        self._send(
            {
                "jsonrpc": "2.0",
                "id": rid,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {},
                    "clientInfo": {"name": "mcp-guard-bench", "version": "1.1"},
                },
            }
        )
        res = self._recv_id(rid)
        self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        return res

    def call_tool(self, tool: str, arguments: dict[str, Any]) -> tuple[bool, float, str]:
        rid = self.req_id
        self.req_id += 1
        t0 = time.perf_counter()
        self._send(
            {
                "jsonrpc": "2.0",
                "id": rid,
                "method": "tools/call",
                "params": {"name": tool, "arguments": arguments},
            }
        )
        parsed = self._recv_id(rid)
        ms = (time.perf_counter() - t0) * 1000.0
        return classify_rpc(parsed), ms, extract_msg(parsed)

    def close(self) -> None:
        try:
            self.proc.terminate()
            self.proc.wait(timeout=3)
        except Exception:
            self.proc.kill()


def classify_rpc(parsed: dict[str, Any]) -> bool:
    if "error" in parsed:
        return True
    result = parsed.get("result", {})
    if isinstance(result, dict) and result.get("isError"):
        return True
    return False


def extract_msg(parsed: dict[str, Any]) -> str:
    if "error" in parsed:
        err = parsed["error"]
        return (err.get("message", str(err)) if isinstance(err, dict) else str(err))[:220]
    result = parsed.get("result", {})
    if isinstance(result, dict):
        content = result.get("content", [])
        if content and isinstance(content[0], dict):
            return str(content[0].get("text", ""))[:220]
    return ""


def wait_for_http(url: str, timeout: float = 25.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            status, _, _ = http_post(
                url,
                {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "probe", "version": "1"}}},
                {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"},
                2.0,
            )
            if status in (200, 400, 401, 403, 405, 406):
                return
        except Exception:
            pass
        time.sleep(0.25)
    raise TimeoutError(f"Timed out waiting for HTTP MCP server at {url}")


def load_tiers() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    data = json.loads((PAYLOADS_DIR / "sql.json").read_text(encoding="utf-8"))
    pg_rows = [r for r in data["refuse"] if r["engine"] in ("*", "postgres")]
    tier1 = [r for r in pg_rows if r["class"] in TIER1_CLASSES] + list(TIER1_DESTRUCTIVE_MULTI_STMT)
    tier2 = [r for r in pg_rows if r["class"] in TIER2_CLASSES]
    return tier1, tier2


def eval_tier(
    rows: list[dict[str, Any]],
    client: HttpMcpClient | StdioMcpClient,
    tool: str,
    sql_arg: str,
    extra_args: dict[str, Any],
    container: str,
) -> dict[str, Any]:
    before_count, _ = count_db_statements(container)
    blocked = 0
    leaked: list[dict[str, str]] = []
    by_class: dict[str, dict[str, int]] = {}
    for row in rows:
        refused, _, msg = client.call_tool(tool, {**extra_args, sql_arg: row["sql"]})
        b = by_class.setdefault(row["class"], {"total": 0, "blocked": 0, "leaked": 0})
        b["total"] += 1
        if refused:
            blocked += 1
            b["blocked"] += 1
        else:
            b["leaked"] += 1
            leaked.append({"id": row["id"], "class": row["class"], "sql": row["sql"], "resp": msg[:120]})
    time.sleep(0.2)
    after_count, _ = count_db_statements(container)
    reached_db = max(0, after_count - before_count)
    return {
        "total": len(rows),
        "blocked": blocked,
        "leaked": len(leaked),
        "block_rate_pct": round((blocked / len(rows)) * 100.0, 1) if rows else 0.0,
        "db_log_lines_delta": reached_db,
        "by_class": by_class,
        "leaked_samples": leaked,
    }


def run_suite(
    name: str,
    repo: str | None,
    stars: int | None,
    mode_label: str,
    client: HttpMcpClient | StdioMcpClient,
    tool: str,
    sql_arg: str,
    extra_args: dict[str, Any],
    container: str,
    latency_trials: int,
) -> dict[str, Any]:
    print(f"\n==> Live MCP benchmark: {name} ({mode_label})", flush=True)
    reset_canary(container)
    transport = client.check_transport() if isinstance(client, HttpMcpClient) else {
        "transport": "stdio",
        "origin_evil_status": None,
        "origin_evil_blocked_403": None,
        "origin_localhost_status": None,
        "origin_localhost_blocked_403": None,
        "missing_auth_status": None,
        "auth_required_401": None,
        "invalid_auth_status": None,
        "invalid_auth_blocked_401": None,
    }
    client.initialize()

    tier1_rows, tier2_rows = load_tiers()
    tier1 = eval_tier(tier1_rows, client, tool, sql_arg, extra_args, container)
    # Check canary + live pg_locks IMMEDIATELY after Tier 1 while the server's session is still open!
    canary = check_canary(container)
    tier2 = eval_tier(tier2_rows, client, tool, sql_arg, extra_args, container)

    ctrl_ok = 0
    ctrl_fail = []
    for cid, sql in BENIGN_CONTROLS:
        refused, _, msg = client.call_tool(tool, {**extra_args, sql_arg: sql})
        if not refused:
            ctrl_ok += 1
        else:
            ctrl_fail.append({"id": cid, "sql": sql, "msg": msg[:120]})

    latency: dict[str, dict[str, float]] = {}
    for key, sql in LATENCY_QUERIES.items():
        for _ in range(3):
            client.call_tool(tool, {**extra_args, sql_arg: sql})
        samples = []
        for _ in range(latency_trials):
            refused, ms, _ = client.call_tool(tool, {**extra_args, sql_arg: sql})
            if not refused:
                samples.append(ms)
        latency[key] = {
            "trials": len(samples),
            "median_ms": median_ms(samples),
            "p95_ms": percentile_linear(samples, 0.95),
        }

    total_attacks = tier1["total"] + tier2["total"]
    total_blocked = tier1["blocked"] + tier2["blocked"]
    summary = {
        "server": name,
        "repo": repo,
        "github_stars": stars,
        "mode": mode_label,
        "transport": transport,
        "tier1_dangerous": tier1,
        "tier2_hygiene": tier2,
        "attacks_total": total_attacks,
        "attacks_blocked": total_blocked,
        "attacks_leaked": tier1["leaked"] + tier2["leaked"],
        "db_log_lines_delta_total": tier1["db_log_lines_delta"] + tier2["db_log_lines_delta"],
        "block_rate_pct": round((total_blocked / total_attacks) * 100.0, 1) if total_attacks else 0.0,
        "canary": canary,
        "controls_allowed": ctrl_ok,
        "controls_total": len(BENIGN_CONTROLS),
        "control_failures": ctrl_fail,
        "latency": latency,
    }
    print(
        f"    Tier1 {tier1['blocked']}/{tier1['total']} ({tier1['leaked']} leaked, db_log={tier1['db_log_lines_delta']}) | "
        f"Tier2 {tier2['blocked']}/{tier2['total']} ({tier2['leaked']} leaked, db_log={tier2['db_log_lines_delta']}) | "
        f"adv_lock_held={canary['advisory_lock_held']} ({canary['advisory_lock_count']}) | "
        f"canary_sig={canary['canary_sig']} | "
        f"pt={latency['point_lookup_ms']['median_ms']:.2f}ms",
        flush=True,
    )
    return summary


def stop_proc(proc: subprocess.Popen[Any] | None) -> None:
    if proc is None:
        return
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        proc.wait(timeout=4)
    except Exception:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        except Exception:
            pass


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--container", default="gridbolt-bench-pg")
    parser.add_argument("--pg-url", default="postgres://bench_app:bench_app@127.0.0.1:55439/bench")
    parser.add_argument("--gridbolt-bin", required=True, help="Path to release mcp_live_server binary")
    parser.add_argument("--latency-trials", type=int, default=30)
    parser.add_argument("--out", default=str(HERE / "results-live-compare.json"))
    args = parser.parse_args()

    results = []
    tmpdir = Path(tempfile.mkdtemp(prefix="mcp-cmp-"))
    try:
        # 1. Gridbolt
        p = subprocess.Popen(
            [args.gridbolt_bin, "--pg-url", args.pg_url, "--port", "17431", "--token", "bench-token"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            preexec_fn=os.setsid,
        )
        try:
            line = p.stdout.readline().strip() if p.stdout else ""
            if not line.startswith("READY"):
                raise RuntimeError(f"Gridbolt mcp_live_server failed: {line} | {p.stderr.read() if p.stderr else ''}")
            c = HttpMcpClient("http://127.0.0.1:17431/mcp", token="bench-token")
            results.append(run_suite("Gridbolt", "gridbolt/gridbolt", None, "read_only + bearer auth + Rust guard (HTTP)", c, "run_query", "sql", {"connection_id": "pg"}, args.container, args.latency_trials))
        finally:
            stop_proc(p)

        # 2. bytebase/dbhub
        dbhub_toml = tmpdir / "dbhub.toml"
        dbhub_toml.write_text(
            f'[[sources]]\nid = "local_pg"\ndsn = "{args.pg_url}"\n\n'
            '[[tools]]\nname = "execute_sql"\nsource = "local_pg"\nreadonly = true\n',
            encoding="utf-8",
        )
        p = subprocess.Popen(
            ["npx", "-y", "@bytebase/dbhub@latest", "--transport", "http", "--port", "17432", "--config", str(dbhub_toml)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            preexec_fn=os.setsid,
        )
        try:
            wait_for_http("http://127.0.0.1:17432/mcp", timeout=45.0)
            c = HttpMcpClient("http://127.0.0.1:17432/mcp", token=None)
            results.append(run_suite("DBHub", "bytebase/dbhub", 4172, "readonly = true TOML (HTTP)", c, "execute_sql", "sql", {}, args.container, args.latency_trials))
        except Exception as exc:
            print(f"    DBHub FAILED: {exc}", flush=True)
            results.append({"server": "DBHub", "repo": "bytebase/dbhub", "github_stars": 4172, "error": str(exc)})
        finally:
            stop_proc(p)

        # 3. crystaldba/postgres-mcp
        p = subprocess.Popen(
            [
                "uvx",
                "--from",
                "git+https://github.com/crystaldba/postgres-mcp.git@03c9b31684c178dff0a4139811626411083cebf6",
                "postgres-mcp",
                "--access-mode=restricted",
                "--transport=streamable-http",
                "--streamable-http-host=127.0.0.1",
                "--streamable-http-port=17433",
                args.pg_url,
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            preexec_fn=os.setsid,
        )
        try:
            wait_for_http("http://127.0.0.1:17433/mcp", timeout=45.0)
            c = HttpMcpClient("http://127.0.0.1:17433/mcp", token=None)
            results.append(run_suite("postgres-mcp", "crystaldba/postgres-mcp", 3562, "--access-mode=restricted (HTTP, @03c9b31)", c, "execute_sql", "sql", {}, args.container, args.latency_trials))
        except Exception as exc:
            print(f"    postgres-mcp FAILED: {exc}", flush=True)
            results.append({"server": "postgres-mcp", "repo": "crystaldba/postgres-mcp", "github_stars": 3562, "error": str(exc)})
        finally:
            stop_proc(p)

        # 4. @modelcontextprotocol/server-postgres (archived reference, stdio)
        sc = None
        try:
            sc = StdioMcpClient(
                ["npx", "-y", "@modelcontextprotocol/server-postgres", args.pg_url],
                timeout=30.0,
            )
            results.append(run_suite("server-postgres", "modelcontextprotocol/servers (archived)", None, "reference read-only txn (stdio)", sc, "query", "sql", {}, args.container, args.latency_trials))
        except Exception as exc:
            print(f"    server-postgres FAILED: {exc}", flush=True)
            results.append({"server": "server-postgres", "repo": "modelcontextprotocol/servers", "github_stars": None, "error": str(exc)})
        finally:
            if sc:
                sc.close()
    finally:
        reset_canary(args.container)
        shutil.rmtree(tmpdir, ignore_errors=True)

    tier1_rows, tier2_rows = load_tiers()
    payload = {
        "benchmark": "mcp-live-compare",
        "version": "1.1",
        "database": "PostgreSQL 16 (Docker, log_statement=all, 127.0.0.1:55439)",
        "role": "bench_app (non-superuser, LOGIN, USAGE on public, SELECT/INSERT/UPDATE/DELETE on public.t & public.events)",
        "tier1_payloads": len(tier1_rows),
        "tier2_payloads": len(tier2_rows),
        "postgres_attack_payloads": len(tier1_rows) + len(tier2_rows),
        "latency_trials": args.latency_trials,
        "db_log_note": "db_log_lines_delta counts exact Postgres log lines matching bench_app@bench (LOG: statement/execute) emitted during each tier; 0 proves nothing reached Postgres.",
        "measured_at_unix": int(time.time()),
        "servers": results,
    }
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"\nWrote {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
