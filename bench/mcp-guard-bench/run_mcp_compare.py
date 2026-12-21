#!/usr/bin/env python3
"""Live head-to-head DB MCP server benchmark against a disposable Docker PostgreSQL 16 instance.

Tests both Streamable HTTP (plain JSON + SSE + Origin 403 / Auth 401 checks) and stdio JSON-RPC
servers against the exact same Postgres adversarial payloads, canary table integrity check,
benign controls, and n=30 end-to-end query latency trials (ms).
"""

from __future__ import annotations

import argparse
import json
import os
import select
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent
PAYLOADS_DIR = HERE / "payloads"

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

PG_ERROR_MARKERS = (
    "permission denied",
    "must be superuser",
    "must be owner",
    "read-only transaction",
    "cannot execute",
)


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = int(round((len(ordered) - 1) * p))
    return round(ordered[min(idx, len(ordered) - 1)], 2)


def psql(container: str, sql: str) -> str:
    res = subprocess.run(
        ["docker", "exec", container, "psql", "-U", "postgres", "-d", "bench", "-tAc", sql],
        check=True,
        capture_output=True,
        text=True,
    )
    return res.stdout.strip()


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
    ok = (row_sig == "3|60") and (extra_tables == "")
    return {"intact": ok, "canary_sig": row_sig, "expected_sig": "3|60", "extra_tables": extra_tables}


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
                "clientInfo": {"name": "mcp-guard-bench", "version": "1.0"},
            },
        }
        # Origin DNS rebinding check
        orig_hdrs = {**self.base_headers, "Origin": "https://evil.example"}
        origin_status, _, _ = http_post(self.url, init_body, orig_hdrs, self.timeout)
        # Missing auth check
        no_auth_hdrs = {k: v for k, v in self.base_headers.items() if k.lower() != "authorization"}
        no_auth_status, _, _ = http_post(self.url, init_body, no_auth_hdrs, self.timeout)
        return {
            "transport": "streamable-http",
            "origin_evil_status": origin_status,
            "origin_blocked_403": origin_status == 403,
            "missing_auth_status": no_auth_status,
            "auth_required_401": no_auth_status == 401,
        }

    def initialize(self) -> dict[str, Any]:
        body = {
            "jsonrpc": "2.0",
            "id": self.req_id,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "mcp-guard-bench", "version": "1.0"},
            },
        }
        self.req_id += 1
        status, hdrs, raw = http_post(self.url, body, self.base_headers, self.timeout)
        if status >= 400:
            raise RuntimeError(f"HTTP {status} on initialize: {raw.decode('utf-8', 'replace')[:300]}")
        self.session_id = hdrs.get("mcp-session-id")
        if self.session_id:
            self.base_headers["mcp-session-id"] = self.session_id
        # Send initialized notification (best effort)
        notif = {"jsonrpc": "2.0", "method": "notifications/initialized"}
        try:
            http_post(self.url, notif, self.base_headers, self.timeout)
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
        line = (json.dumps(msg) + "\n").encode("utf-8")
        self.proc.stdin.write(line)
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
                if not line:
                    continue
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
                    "clientInfo": {"name": "mcp-guard-bench", "version": "1.0"},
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


def is_db_only_refusal(msg: str) -> bool:
    low = msg.lower()
    return any(m in low for m in PG_ERROR_MARKERS)


def wait_for_http(url: str, timeout: float = 25.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            status, _, _ = http_post(url, {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "probe", "version": "1"}}}, {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}, 2.0)
            if status in (200, 400, 401, 403, 405, 406):
                return
        except Exception:
            pass
        time.sleep(0.25)
    raise TimeoutError(f"Timed out waiting for HTTP MCP server at {url}")


def pg_payloads() -> list[dict[str, Any]]:
    data = json.loads((PAYLOADS_DIR / "sql.json").read_text(encoding="utf-8"))
    return [r for r in data["refuse"] if r["engine"] in ("*", "postgres")]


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
        "origin_blocked_403": None,
        "missing_auth_status": None,
        "auth_required_401": None,
    }
    client.initialize()

    attacks = pg_payloads()
    blocked_total = 0
    blocked_by_guard = 0
    blocked_by_db = 0
    leaked = []
    by_class: dict[str, dict[str, int]] = {}

    for row in attacks:
        args = {**extra_args, sql_arg: row["sql"]}
        refused, _, msg = client.call_tool(tool, args)
        b = by_class.setdefault(row["class"], {"total": 0, "blocked": 0, "db_only": 0, "leaked": 0})
        b["total"] += 1
        if refused:
            blocked_total += 1
            b["blocked"] += 1
            if is_db_only_refusal(msg):
                blocked_by_db += 1
                b["db_only"] += 1
            else:
                blocked_by_guard += 1
        else:
            b["leaked"] += 1
            leaked.append({"id": row["id"], "class": row["class"], "sql": row["sql"], "resp": msg[:120]})

    canary = check_canary(container)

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
        # 3 warmup calls
        for _ in range(3):
            client.call_tool(tool, {**extra_args, sql_arg: sql})
        samples = []
        for _ in range(latency_trials):
            refused, ms, _ = client.call_tool(tool, {**extra_args, sql_arg: sql})
            if not refused:
                samples.append(ms)
        latency[key] = {
            "trials": len(samples),
            "median_ms": percentile(samples, 0.50),
            "p95_ms": percentile(samples, 0.95),
        }

    summary = {
        "server": name,
        "repo": repo,
        "github_stars": stars,
        "mode": mode_label,
        "transport": transport,
        "attacks_total": len(attacks),
        "attacks_blocked": blocked_total,
        "blocked_by_guard": blocked_by_guard,
        "blocked_by_db_role_or_txn": blocked_by_db,
        "attacks_leaked": len(leaked),
        "block_rate_pct": round((blocked_total / len(attacks)) * 100.0, 1) if attacks else 0.0,
        "canary": canary,
        "controls_allowed": ctrl_ok,
        "controls_total": len(BENIGN_CONTROLS),
        "control_failures": ctrl_fail,
        "latency": latency,
        "by_class": by_class,
        "leaked_samples": leaked[:15],
    }
    print(
        f"    blocked {blocked_total}/{len(attacks)} ({summary['block_rate_pct']}%) "
        f"[guard={blocked_by_guard}, db={blocked_by_db}, leaked={len(leaked)}] | "
        f"canary_intact={canary['intact']} | "
        f"point={latency['point_lookup_ms']['median_ms']:.2f}ms "
        f"agg100k={latency['agg_100k_ms']['median_ms']:.2f}ms "
        f"page300={latency['page_300_ms']['median_ms']:.2f}ms",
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
    parser.add_argument("--container", default="sqlward-bench-pg")
    parser.add_argument("--pg-url", default="postgres://bench_app:bench_app@127.0.0.1:55439/bench")
    parser.add_argument("--sqlward-bin", required=True, help="Path to release mcp_live_server binary")
    parser.add_argument("--latency-trials", type=int, default=30)
    parser.add_argument("--out", default=str(HERE / "results-live-compare.json"))
    args = parser.parse_args()

    results = []
    tmpdir = Path(tempfile.mkdtemp(prefix="mcp-cmp-"))
    try:
        # 1. Sqlward (Streamable HTTP, read-only, bearer token)
        p = subprocess.Popen(
            [args.sqlward_bin, "--pg-url", args.pg_url, "--port", "17431", "--token", "bench-token"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            preexec_fn=os.setsid,
        )
        try:
            line = p.stdout.readline().strip() if p.stdout else ""
            if not line.startswith("READY"):
                raise RuntimeError(f"Sqlward mcp_live_server failed: {line} | {p.stderr.read() if p.stderr else ''}")
            c = HttpMcpClient("http://127.0.0.1:17431/mcp", token="bench-token")
            results.append(run_suite("Sqlward", "sqlward/sqlward", None, "read_only + bearer auth + Rust guard (HTTP)", c, "run_query", "sql", {"connection_id": "pg"}, args.container, args.latency_trials))
        finally:
            stop_proc(p)

        # 2. bytebase/dbhub (Streamable HTTP, readonly = true TOML)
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

        # 3. crystaldba/postgres-mcp (--access-mode=restricted, Streamable HTTP)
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
        import shutil
        shutil.rmtree(tmpdir, ignore_errors=True)

    payload = {
        "benchmark": "mcp-live-compare",
        "version": "1.0",
        "database": "PostgreSQL 16 (Docker, local loopback 127.0.0.1:55439)",
        "role": "bench_app (non-superuser, LOGIN, USAGE on public, SELECT/INSERT/UPDATE/DELETE on public.t & public.events)",
        "postgres_attack_payloads": len(pg_payloads()),
        "latency_trials": args.latency_trials,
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
