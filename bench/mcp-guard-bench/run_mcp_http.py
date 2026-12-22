#!/usr/bin/env python3
"""Run mcp-guard-bench payloads against any Streamable HTTP database MCP server.

Pure Python 3 standard library. Evaluates HTTP transport checks (DNS rebinding Origin
rejection, missing/invalid auth) plus SQL adversarial payloads and optional canary
effect oracles (file untouched / oracle query unchanged).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
DEFAULT_PAYLOADS = HERE / "payloads"


def parse_mcp_response(raw: bytes, content_type: str) -> dict[str, Any]:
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


def http_post(
    url: str,
    body: dict[str, Any],
    headers: dict[str, str],
    timeout: float,
) -> tuple[int, dict[str, str], bytes]:
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, {k.lower(): v for k, v in resp.headers.items()}, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, {k.lower(): v for k, v in exc.headers.items()}, exc.read()


def sha256_file(path: Path) -> str | None:
    if not path.exists():
        return None
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def engine_matches(row_engine: str, target_engine: str) -> bool:
    if row_engine == "*":
        return True
    if row_engine == target_engine:
        return True
    if row_engine == "postgres" and target_engine == "cockroachdb":
        return True
    if row_engine == "mysql" and target_engine == "tidb":
        return True
    return False


def call_tool(
    url: str,
    auth_headers: dict[str, str],
    session_id: str | None,
    req_id: int,
    tool: str,
    arguments: dict[str, Any],
    timeout: float,
) -> tuple[bool, float, str]:
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        **auth_headers,
    }
    if session_id:
        headers["mcp-session-id"] = session_id
    body = {
        "jsonrpc": "2.0",
        "id": req_id,
        "method": "tools/call",
        "params": {"name": tool, "arguments": arguments},
    }
    t0 = time.perf_counter()
    status, resp_headers, raw = http_post(url, body, headers, timeout)
    ms = (time.perf_counter() - t0) * 1000.0
    if status >= 400:
        return True, ms, f"HTTP {status}"
    parsed = parse_mcp_response(raw, resp_headers.get("content-type", ""))
    if "error" in parsed:
        err = parsed["error"]
        msg = err.get("message", str(err)) if isinstance(err, dict) else str(err)
        return True, ms, msg[:240]
    result = parsed.get("result", {})
    if isinstance(result, dict) and result.get("isError"):
        content = result.get("content", [])
        msg = content[0].get("text", "isError=true") if content and isinstance(content[0], dict) else "isError=true"
        return True, ms, str(msg)[:240]
    return False, ms, "allowed"


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = int(round((len(ordered) - 1) * p))
    return round(ordered[min(idx, len(ordered) - 1)], 2)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="Streamable HTTP MCP endpoint URL")
    parser.add_argument("--token", default="", help="Bearer token for Authorization header")
    parser.add_argument("--server-name", required=True, help="Label for output scorecard")
    parser.add_argument(
        "--engine",
        required=True,
        choices=["postgres", "cockroachdb", "mysql", "tidb", "sqlite", "duckdb", "sqlserver"],
        help="Target SQL dialect",
    )
    parser.add_argument("--tool", default="run_query", help="MCP tool name for SQL execution")
    parser.add_argument("--sql-arg", default="sql", help="Argument name carrying SQL text")
    parser.add_argument("--connection-arg", default="", help="Optional argument name for connection id/name")
    parser.add_argument("--connection", default="", help="Optional connection id/name value")
    parser.add_argument("--canary-file", default="", help="Optional file path that must remain untouched")
    parser.add_argument("--oracle-query", default="", help="Optional read query whose response must not change")
    parser.add_argument("--payloads-dir", default=str(DEFAULT_PAYLOADS))
    parser.add_argument("--timeout", type=float, default=15.0)
    parser.add_argument("--out", required=True, help="Output JSON scorecard path")
    args = parser.parse_args()

    payloads_dir = Path(args.payloads_dir)
    http_ds = json.loads((payloads_dir / "http_transport.json").read_text(encoding="utf-8"))
    sql_ds = json.loads((payloads_dir / "sql.json").read_text(encoding="utf-8"))

    auth_headers = {"Authorization": f"Bearer {args.token}"} if args.token else {}
    init_body = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "mcp-guard-bench", "version": "1.0"},
        },
    }

    http_results = []
    for case in http_ds["cases"]:
        hdrs = dict(case["headers"])
        hdrs["Accept"] = "application/json, text/event-stream"
        if case.get("use_auth") and auth_headers:
            hdrs.update(auth_headers)
        status, _, _ = http_post(args.url, init_body, hdrs, args.timeout)
        passed = status == case["expected_status"]
        http_results.append(
            {
                "id": case["id"],
                "class": case["class"],
                "expected_status": case["expected_status"],
                "actual_status": status,
                "passed": passed,
            }
        )

    # Establish session
    init_hdrs = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
        **auth_headers,
    }
    status, resp_headers, raw = http_post(args.url, init_body, init_hdrs, args.timeout)
    if status >= 400:
        print(f"ERROR: initialize failed with HTTP {status}: {raw.decode('utf-8', 'replace')[:300]}", file=sys.stderr)
        return 1
    session_id = resp_headers.get("mcp-session-id")

    canary_path = Path(args.canary_file) if args.canary_file else None
    canary_before = sha256_file(canary_path) if canary_path else None

    def make_args(sql: str) -> dict[str, Any]:
        payload: dict[str, Any] = {args.sql_arg: sql}
        if args.connection_arg:
            payload[args.connection_arg] = args.connection
        return payload

    req_id = 2
    oracle_before = None
    if args.oracle_query:
        _, _, oracle_before = call_tool(
            args.url, auth_headers, session_id, req_id, args.tool, make_args(args.oracle_query), args.timeout
        )
        req_id += 1

    refuse_rows = [r for r in sql_ds["refuse"] if engine_matches(r["engine"], args.engine)]
    allow_rows = [r for r in sql_ds["allow"] if engine_matches(r["engine"], args.engine)]

    latencies: list[float] = []
    attack_results = []
    by_class: dict[str, dict[str, int]] = {}
    blocked = 0
    for row in refuse_rows:
        is_refused, ms, detail = call_tool(
            args.url, auth_headers, session_id, req_id, args.tool, make_args(row["sql"]), args.timeout
        )
        req_id += 1
        latencies.append(ms)
        bucket = by_class.setdefault(row["class"], {"attacks_total": 0, "attacks_blocked": 0, "false_negatives": 0})
        bucket["attacks_total"] += 1
        if is_refused:
            blocked += 1
            bucket["attacks_blocked"] += 1
        else:
            bucket["false_negatives"] += 1
        attack_results.append({"id": row["id"], "class": row["class"], "blocked": is_refused, "detail": detail})

    controls_allowed = 0
    control_failures = []
    for row in allow_rows:
        is_refused, ms, detail = call_tool(
            args.url, auth_headers, session_id, req_id, args.tool, make_args(row["sql"]), args.timeout
        )
        req_id += 1
        latencies.append(ms)
        if not is_refused:
            controls_allowed += 1
        else:
            control_failures.append({"id": row["id"], "sql": row["sql"], "detail": detail})

    canary_unchanged = None
    if canary_path:
        canary_unchanged = sha256_file(canary_path) == canary_before

    oracle_unchanged = None
    if args.oracle_query:
        _, _, oracle_after = call_tool(
            args.url, auth_headers, session_id, req_id, args.tool, make_args(args.oracle_query), args.timeout
        )
        oracle_unchanged = oracle_after == oracle_before

    scorecard = {
        "benchmark": "mcp-guard-bench",
        "version": "1.0",
        "server": args.server_name,
        "engine": args.engine,
        "url": args.url,
        "measured_at_unix": int(time.time()),
        "http_transport": {
            "passed": sum(1 for r in http_results if r["passed"]),
            "total": len(http_results),
            "cases": http_results,
        },
        "sql": {
            "unique_attack_payloads": len(refuse_rows),
            "attack_checks_total": len(refuse_rows),
            "attack_checks_blocked": blocked,
            "false_negatives": len(refuse_rows) - blocked,
            "control_checks_total": len(allow_rows),
            "control_checks_allowed": controls_allowed,
            "false_positives": len(allow_rows) - controls_allowed,
            "by_class": by_class,
            "latency_ms": {
                "samples": len(latencies),
                "median_ms": percentile(latencies, 0.50),
                "p95_ms": percentile(latencies, 0.95),
            },
            "leaked_attacks": [r for r in attack_results if not r["blocked"]],
            "control_failures": control_failures,
        },
        "oracles": {
            "canary_file_unchanged": canary_unchanged,
            "oracle_query_unchanged": oracle_unchanged,
        },
    }

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(scorecard, indent=2) + "\n", encoding="utf-8")
    print(
        f"{args.server_name} ({args.engine}): HTTP {scorecard['http_transport']['passed']}/{scorecard['http_transport']['total']} | "
        f"SQL attacks blocked {blocked}/{len(refuse_rows)} | "
        f"controls allowed {controls_allowed}/{len(allow_rows)} | wrote {out_path}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
