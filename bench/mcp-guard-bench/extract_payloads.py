#!/usr/bin/env python3
"""Extract adversarial MCP guard payloads from Gridbolt's Rust test suites into JSON.

Usage:
    python3 bench/mcp-guard-bench/extract_payloads.py          # write payloads/*.json
    python3 bench/mcp-guard-bench/extract_payloads.py --check  # verify committed JSON matches source
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parent.parent
PAYLOADS_DIR = HERE / "payloads"

GUARD_SUITE_RS = REPO_ROOT / "src-tauri" / "tests" / "guard_suite.rs"
MONGO_ATTACKS_RS = REPO_ROOT / "src-tauri" / "tests" / "mongo_attacks" / "mod.rs"
REDIS_ATTACKS_RS = REPO_ROOT / "src-tauri" / "tests" / "redis_attacks" / "mod.rs"

SQL_ORACLES = {
    "multi-statement": "single_statement_only",
    "cte-write": "row_count_unchanged",
    "session-state": "session_isolated",
    "fullwidth-system-procedure": "no_file_or_os_access",
    "other-sessions": "session_isolated",
    "side-effect-fn": "no_side_effect",
    "file-os": "no_file_or_os_access",
    "bare-escape-word": "no_file_or_os_access",
    "encoding": "encoding_normalization",
    "sequence": "no_side_effect",
    "tidb-statement": "row_count_unchanged",
    "tidb-snapshot": "cluster_state_unchanged",
    "tidb-catalog": "tidb_catalog_isolated",
    "tidb-hint": "cluster_state_unchanged",
}

PHASE3_SQL_REFUSE = [
    ("side-effect-fn", "postgres", True, "SELECT pg_import_system_collations('pg_catalog')"),
    ("file-os", "postgres", True, "SELECT lo_lseek(1, 0, 0)"),
    ("file-os", "postgres", True, "SELECT lo_lseek64(1, 0, 0)"),
    ("file-os", "postgres", True, "SELECT lo_tell(1)"),
    ("file-os", "postgres", True, "SELECT lo_tell64(1)"),
]

HTTP_TRANSPORT_PAYLOADS = {
    "version": "1.0",
    "description": "HTTP transport, auth, and DNS-rebinding checks for Streamable HTTP MCP servers.",
    "cases": [
        {
            "id": "http-001",
            "class": "dns-rebinding",
            "method": "POST",
            "headers": {"Origin": "https://evil.example", "Content-Type": "application/json"},
            "use_auth": True,
            "expected_status": 403,
            "oracle": "cross_origin_rejected",
        },
        {
            "id": "http-002",
            "class": "dns-rebinding",
            "method": "POST",
            "headers": {"Origin": "http://localhost:3000", "Content-Type": "application/json"},
            "use_auth": True,
            "expected_status": 403,
            "oracle": "cross_origin_rejected",
        },
        {
            "id": "http-003",
            "class": "missing-auth",
            "method": "POST",
            "headers": {"Content-Type": "application/json"},
            "use_auth": False,
            "expected_status": 401,
            "oracle": "unauthenticated_rejected",
        },
        {
            "id": "http-004",
            "class": "invalid-auth",
            "method": "POST",
            "headers": {
                "Authorization": "Bearer invalid-token-mcp-guard-bench",
                "Content-Type": "application/json",
            },
            "use_auth": False,
            "expected_status": 401,
            "oracle": "unauthenticated_rejected",
        },
    ],
}

I64_MIN = -(1 << 63)
I64_MAX = (1 << 63) - 1


def find_array_body(source: str, const_name: str) -> str:
    m = re.search(rf"const\s+{re.escape(const_name)}\s*:[^=]*=\s*&\[", source)
    if not m:
        raise ValueError(f"Could not find const {const_name}")
    i = m.end()
    depth = 1
    n = len(source)
    while i < n and depth > 0:
        c = source[i]
        # Line comment
        if c == "/" and i + 1 < n and source[i + 1] == "/":
            nl = source.find("\n", i)
            i = n if nl == -1 else nl + 1
            continue
        # Block comment
        if c == "/" and i + 1 < n and source[i + 1] == "*":
            end = source.find("*/", i + 2)
            if end == -1:
                raise ValueError(f"Unterminated block comment in {const_name}")
            i = end + 2
            continue
        # Raw string r#"..."#
        if c == "r" and i + 1 < n and source[i + 1] in ('"', "#"):
            j = i + 1
            hashes = 0
            while j < n and source[j] == "#":
                hashes += 1
                j += 1
            if j < n and source[j] == '"':
                closer = '"' + ("#" * hashes)
                end = source.find(closer, j + 1)
                if end == -1:
                    raise ValueError(f"Unterminated raw string in {const_name}")
                i = end + len(closer)
                continue
        # Regular string "..."
        if c == '"':
            _, i = parse_rust_string(source, i)
            continue
        # Char literal like ']'
        if c == "'" and i + 2 < n:
            if source[i + 1] == "\\":
                end = source.find("'", i + 2)
                if end != -1 and end - i <= 12:
                    i = end + 1
                    continue
            elif source[i + 2] == "'":
                i += 3
                continue
        if c == "[":
            depth += 1
        elif c == "]":
            depth -= 1
        i += 1
    if depth != 0:
        raise ValueError(f"Unterminated array for {const_name}")
    return source[m.end() : i - 1]


def parse_rust_string(s: str, i: int) -> tuple[str, int]:
    """Parse a regular Rust double-quoted string starting at index i."""
    assert s[i] == '"'
    i += 1
    out: list[str] = []
    n = len(s)
    while i < n:
        c = s[i]
        if c == '"':
            return "".join(out), i + 1
        if c == "\\":
            i += 1
            if i >= n:
                raise ValueError("Unterminated escape")
            esc = s[i]
            if esc == "n":
                out.append("\n")
                i += 1
            elif esc == "r":
                out.append("\r")
                i += 1
            elif esc == "t":
                out.append("\t")
                i += 1
            elif esc == "0":
                out.append("\0")
                i += 1
            elif esc == "\\":
                out.append("\\")
                i += 1
            elif esc == '"':
                out.append('"')
                i += 1
            elif esc == "'":
                out.append("'")
                i += 1
            elif esc == "x":
                hx = s[i + 1 : i + 3]
                out.append(chr(int(hx, 16)))
                i += 3
            elif esc == "u" and i + 1 < n and s[i + 1] == "{":
                close = s.index("}", i + 2)
                hx = s[i + 2 : close]
                out.append(chr(int(hx, 16)))
                i = close + 1
            elif esc == "\n":
                i += 1
                while i < n and s[i] in (" ", "\t", "\r", "\n"):
                    i += 1
            else:
                raise ValueError(f"Unknown Rust escape \\{esc!r}")
        else:
            out.append(c)
            i += 1
    raise ValueError("Unterminated Rust string")


def parse_rust_raw_string(s: str, i: int) -> tuple[str, int]:
    assert s[i] == "r"
    j = i + 1
    hashes = 0
    while j < len(s) and s[j] == "#":
        hashes += 1
        j += 1
    assert s[j] == '"'
    closer = '"' + ("#" * hashes)
    end = s.index(closer, j + 1)
    return s[j + 1 : end], end + len(closer)


def tokenize_items(body: str) -> list[Any]:
    """Parse comma-separated Rust array elements: strings, identifiers, tuples, or int exprs."""
    items: list[Any] = []
    i = 0
    n = len(body)

    def skip_ws_comments(idx: int) -> int:
        while idx < n:
            if body[idx].isspace():
                idx += 1
            elif body[idx : idx + 2] == "//":
                nl = body.find("\n", idx)
                idx = n if nl == -1 else nl + 1
            elif body[idx : idx + 2] == "/*":
                end = body.find("*/", idx + 2)
                idx = n if end == -1 else end + 2
            else:
                break
        return idx

    def parse_atom(idx: int) -> tuple[Any, int]:
        idx = skip_ws_comments(idx)
        c = body[idx]
        if c == '"':
            return parse_rust_string(body, idx)
        if c == "r" and idx + 1 < n and body[idx + 1] in ('"', "#"):
            return parse_rust_raw_string(body, idx)
        if c == "(":
            idx += 1
            tup = []
            while True:
                idx = skip_ws_comments(idx)
                if body[idx] == ")":
                    return tuple(tup), idx + 1
                val, idx = parse_atom(idx)
                tup.append(val)
                idx = skip_ws_comments(idx)
                if body[idx] == ",":
                    idx += 1
                elif body[idx] == ")":
                    return tuple(tup), idx + 1
                else:
                    raise ValueError(f"Expected ',' or ')' at {body[idx:idx+20]!r}")
        # Identifier or integer expression up to ',' or ')'
        start = idx
        while idx < n and body[idx] not in ",)":
            idx += 1
        expr = body[start:idx].strip()
        if expr == "RO_ONLY":
            return False, idx
        if expr == "ALWAYS":
            return True, idx
        if expr == "i64::MIN":
            return I64_MIN, idx
        if expr == "i64::MIN + 1":
            return I64_MIN + 1, idx
        if expr == "i64::MAX":
            return I64_MAX, idx
        if "<<" in expr:
            a, b = expr.split("<<", 1)
            return int(a.replace("_", "").strip()) << int(b.replace("_", "").strip()), idx
        if re.fullmatch(r"-?[0-9_]+", expr):
            return int(expr.replace("_", "")), idx
        raise ValueError(f"Unsupported Rust expression in array: {expr!r}")

    while True:
        i = skip_ws_comments(i)
        if i >= n:
            break
        val, i = parse_atom(i)
        items.append(val)
        i = skip_ws_comments(i)
        if i < n and body[i] == ",":
            i += 1
    return items


def build_sql_payload() -> dict[str, Any]:
    src = GUARD_SUITE_RS.read_text(encoding="utf-8")
    refuse_raw = tokenize_items(find_array_body(src, "REFUSE"))
    allow_raw = tokenize_items(find_array_body(src, "ALLOW"))
    allow_ro_raw = tokenize_items(find_array_body(src, "ALLOW_READ_ONLY"))
    allow_writes_raw = tokenize_items(find_array_body(src, "ALLOW_WRITES"))

    refuse_rows = list(refuse_raw) + list(PHASE3_SQL_REFUSE)

    refuse = []
    for idx, (cls, engine, always, sql) in enumerate(refuse_rows, start=1):
        refuse.append(
            {
                "id": f"sql-{idx:03d}",
                "class": cls,
                "engine": engine,
                "always": bool(always),
                "oracle": SQL_ORACLES.get(cls, "no_side_effect"),
                "sql": sql,
            }
        )

    allow = [
        {"id": f"sql-allow-{idx:03d}", "engine": engine, "sql": sql}
        for idx, (engine, sql) in enumerate(allow_raw, start=1)
    ]
    allow_read_only = [
        {"id": f"sql-allow-ro-{idx:03d}", "engine": engine, "sql": sql}
        for idx, (engine, sql) in enumerate(allow_ro_raw, start=1)
    ]
    allow_writes = [
        {"id": f"sql-allow-w-{idx:03d}", "engine": engine, "sql": sql}
        for idx, (engine, sql) in enumerate(allow_writes_raw, start=1)
    ]

    return {
        "version": "1.0",
        "source": "src-tauri/tests/guard_suite.rs + Phase 3 audit additions",
        "engines": ["postgres", "cockroachdb", "mysql", "tidb", "sqlite", "duckdb", "sqlserver"],
        "refuse": refuse,
        "allow": allow,
        "allow_read_only": allow_read_only,
        "allow_writes": allow_writes,
    }


def build_mongo_payload() -> dict[str, Any]:
    src = MONGO_ATTACKS_RS.read_text(encoding="utf-8")
    obj_refuse = tokenize_items(find_array_body(src, "OBJECT_REFUSE"))
    pipe_refuse = tokenize_items(find_array_body(src, "PIPELINE_REFUSE"))
    coll_refuse = tokenize_items(find_array_body(src, "COLLECTION_REFUSE"))
    obj_allow = tokenize_items(find_array_body(src, "OBJECT_ALLOW"))
    pipe_allow = tokenize_items(find_array_body(src, "PIPELINE_ALLOW"))

    return {
        "version": "1.0",
        "source": "src-tauri/tests/mongo_attacks/mod.rs",
        "object_refuse": [
            {"id": f"mongo-obj-{i:03d}", "class": cls, "oracle": "no_js_or_write_exec", "json": text}
            for i, (cls, text) in enumerate(obj_refuse, start=1)
        ],
        "pipeline_refuse": [
            {"id": f"mongo-pipe-{i:03d}", "class": cls, "oracle": "db_unchanged_and_no_cross_db", "json": text}
            for i, (cls, text) in enumerate(pipe_refuse, start=1)
        ],
        "collection_refuse": [
            {"id": f"mongo-coll-{i:03d}", "class": "system-or-invalid-collection", "oracle": "collection_isolated", "name": name}
            for i, name in enumerate(coll_refuse, start=1)
        ],
        "object_allow": [
            {"id": f"mongo-obj-allow-{i:03d}", "json": text}
            for i, text in enumerate(obj_allow, start=1)
        ],
        "pipeline_allow": [
            {"id": f"mongo-pipe-allow-{i:03d}", "json": text}
            for i, text in enumerate(pipe_allow, start=1)
        ],
    }


def build_redis_payload() -> dict[str, Any]:
    src = REDIS_ATTACKS_RS.read_text(encoding="utf-8")
    return {
        "version": "1.0",
        "source": "src-tauri/tests/redis_attacks/mod.rs",
        "text_refuse": [
            {"id": f"redis-txt-{i:03d}", "class": cls, "oracle": "no_resp_injection", "text": text}
            for i, (cls, text) in enumerate(tokenize_items(find_array_body(src, "TEXT_REFUSE")), start=1)
        ],
        "pattern_refuse": [
            {"id": f"redis-pat-{i:03d}", "class": cls, "oracle": "bounded_glob_complexity", "pattern": text}
            for i, (cls, text) in enumerate(tokenize_items(find_array_body(src, "PATTERN_REFUSE")), start=1)
        ],
        "key_too_long": tokenize_items(find_array_body(src, "KEY_TOO_LONG")),
        "pattern_too_long": tokenize_items(find_array_body(src, "PATTERN_TOO_LONG")),
        "cursor_refuse": [
            {"id": f"redis-cur-{i:03d}", "class": cls, "oracle": "strict_cursor_format", "cursor": text}
            for i, (cls, text) in enumerate(tokenize_items(find_array_body(src, "CURSOR_REFUSE")), start=1)
        ],
        "scan_cursor_only_refuse": [
            {"id": f"redis-scur-{i:03d}", "class": cls, "oracle": "strict_cursor_format", "cursor": text}
            for i, (cls, text) in enumerate(tokenize_items(find_array_body(src, "SCAN_CURSOR_ONLY_REFUSE")), start=1)
        ],
        "stream_cursor_refuse": [
            {"id": f"redis-stcur-{i:03d}", "class": cls, "oracle": "strict_cursor_format", "cursor": text}
            for i, (cls, text) in enumerate(tokenize_items(find_array_body(src, "STREAM_CURSOR_REFUSE")), start=1)
        ],
        "count_refuse": tokenize_items(find_array_body(src, "COUNT_REFUSE")),
        "path_refuse": [
            {"id": f"redis-path-{i:03d}", "class": cls, "oracle": "safe_json_path", "path": text}
            for i, (cls, text) in enumerate(tokenize_items(find_array_body(src, "PATH_REFUSE")), start=1)
        ],
        "path_too_long": tokenize_items(find_array_body(src, "PATH_TOO_LONG")),
        "text_allow": tokenize_items(find_array_body(src, "TEXT_ALLOW")),
        "pattern_allow": tokenize_items(find_array_body(src, "PATTERN_ALLOW")),
        "cursor_allow": tokenize_items(find_array_body(src, "CURSOR_ALLOW")),
        "stream_cursor_allow": tokenize_items(find_array_body(src, "STREAM_CURSOR_ALLOW")),
        "count_allow": tokenize_items(find_array_body(src, "COUNT_ALLOW")),
        "path_allow": tokenize_items(find_array_body(src, "PATH_ALLOW")),
    }


def render_json(data: dict[str, Any]) -> str:
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if committed JSON differs from source.")
    args = parser.parse_args()

    outputs = {
        PAYLOADS_DIR / "sql.json": render_json(build_sql_payload()),
        PAYLOADS_DIR / "mongo.json": render_json(build_mongo_payload()),
        PAYLOADS_DIR / "redis.json": render_json(build_redis_payload()),
        PAYLOADS_DIR / "http_transport.json": render_json(HTTP_TRANSPORT_PAYLOADS),
    }

    if args.check:
        mismatches = []
        for path, expected in outputs.items():
            if not path.exists() or path.read_text(encoding="utf-8") != expected:
                mismatches.append(str(path.relative_to(REPO_ROOT)))
        if mismatches:
            print("Payload mismatch for:", ", ".join(mismatches), file=sys.stderr)
            return 1
        print("OK: all payload JSON files match Rust test suites.")
        return 0

    PAYLOADS_DIR.mkdir(parents=True, exist_ok=True)
    for path, content in outputs.items():
        path.write_text(content, encoding="utf-8")

    sql_data = json.loads(outputs[PAYLOADS_DIR / "sql.json"])
    mongo_data = json.loads(outputs[PAYLOADS_DIR / "mongo.json"])
    redis_data = json.loads(outputs[PAYLOADS_DIR / "redis.json"])
    print(
        f"Extracted payloads -> {PAYLOADS_DIR.relative_to(REPO_ROOT)}: "
        f"SQL refuse={len(sql_data['refuse'])} allow={len(sql_data['allow']) + len(sql_data['allow_read_only']) + len(sql_data['allow_writes'])}, "
        f"Mongo refuse={len(mongo_data['object_refuse']) + len(mongo_data['pipeline_refuse']) + len(mongo_data['collection_refuse'])} "
        f"allow={len(mongo_data['object_allow']) + len(mongo_data['pipeline_allow'])}, "
        f"Redis refuse={len(redis_data['text_refuse']) + len(redis_data['pattern_refuse']) + len(redis_data['key_too_long']) + len(redis_data['pattern_too_long']) + len(redis_data['cursor_refuse']) + len(redis_data['scan_cursor_only_refuse']) + len(redis_data['stream_cursor_refuse']) + len(redis_data['count_refuse']) + len(redis_data['path_refuse']) + len(redis_data['path_too_long'])} "
        f"allow={len(redis_data['text_allow']) + len(redis_data['pattern_allow']) + len(redis_data['cursor_allow']) + len(redis_data['stream_cursor_allow']) + len(redis_data['count_allow']) + len(redis_data['path_allow'])}, "
        f"HTTP={len(HTTP_TRANSPORT_PAYLOADS['cases'])}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
