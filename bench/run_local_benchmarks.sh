#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TRIALS="${TRIALS:-20}"

echo "==> 1/4 Verifying mcp-guard-bench payloads match Rust test suites..."
python3 bench/mcp-guard-bench/extract_payloads.py --check

echo "==> 2/4 Running mcp-guard-bench against Gridbolt Rust guards..."
cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example mcp_guard_bench -- \
  --payloads-dir bench/mcp-guard-bench/payloads \
  --out bench/mcp-guard-bench/scorecard-gridbolt.json

echo "==> 3/4 Running Gridbolt local Rust + Arrow IPC benchmarks (trials=$TRIALS)..."
cargo run --release --locked --manifest-path src-tauri/Cargo.toml --example gridbolt_bench -- \
  --trials "$TRIALS" \
  --out bench/results-local.json

echo "==> 4/4 Rendering SVG charts (keeping existing launch benchmarks unless REFRESH_CLIENTS=1)..."
if [ ! -f bench/results-clients.json ] || [ "${REFRESH_CLIENTS:-0}" = "1" ]; then
  python3 bench/compare_clients.py --footprint-only --out bench/results-clients.json
else
  echo "    Keeping existing bench/results-clients.json (set REFRESH_CLIENTS=1 to overwrite with footprint-only)"
fi
python3 bench/render_charts.py

echo "Done."
