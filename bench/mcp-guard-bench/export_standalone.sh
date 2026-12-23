#!/usr/bin/env bash
# Export bench/mcp-guard-bench as a clean, standalone MIT Git repository
# ready to push to https://github.com/gridbolt/mcp-guard-bench.
#
# Usage:
#   ./bench/mcp-guard-bench/export_standalone.sh <target-dir> [--remote <git-url>]
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <target-dir> [--remote <git-url>]" >&2
  exit 1
fi

TARGET="$1"
REMOTE=""
shift
while [[ $# -gt 0 ]]; do
  case "$1" in
    --remote)
      REMOTE="${2:?Missing URL after --remote}"
      shift 2
      ;;
    *)
      echo "Unknown argument: $1" >&2
      exit 1
      ;;
  esac
done

SRC="$(cd "$(dirname "$0")" && pwd)"
rm -rf "$TARGET"
mkdir -p "$TARGET/.github/workflows" "$TARGET/payloads" "$TARGET/assets"

cp "$SRC/LICENSE" "$TARGET/LICENSE"
cp "$SRC/README.standalone.md" "$TARGET/README.md"
cp "$SRC/run_mcp_http.py" "$TARGET/run_mcp_http.py"
cp "$SRC/run_mcp_compare.py" "$TARGET/run_mcp_compare.py"
cp "$SRC/scorecard-gridbolt.json" "$TARGET/scorecard-gridbolt.json"
cp "$SRC/results-live-compare.json" "$TARGET/results-live-compare.json"
cp "$SRC/payloads/"*.json "$TARGET/payloads/"
cp "$SRC/../../docs/brand/bench-mcp-compare.svg" "$TARGET/assets/bench-mcp-compare.svg"
cp "$SRC/../../docs/brand/bench-mcp-compare-light.svg" "$TARGET/assets/bench-mcp-compare-light.svg"
chmod +x "$TARGET/run_mcp_http.py" "$TARGET/run_mcp_compare.py"

cat > "$TARGET/.gitignore" <<'EOF'
__pycache__/
*.pyc
.DS_Store
scorecard-*.local.json
EOF

cat > "$TARGET/.github/workflows/ci.yml" <<'EOF'
name: validate
on:
  push:
    branches: [main]
  pull_request:

jobs:
  check:
    runs-on: ubuntu-22.04
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.11'
      - name: Validate JSON datasets and scorecards
        run: |
          python3 - <<'PY'
          import json, pathlib
          files = [*sorted(pathlib.Path("payloads").glob("*.json")), pathlib.Path("scorecard-gridbolt.json"), pathlib.Path("results-live-compare.json")]
          assert files, "No JSON files found"
          for f in files:
              data = json.loads(f.read_text())
              assert isinstance(data, (dict, list)), f"Unexpected root in {f}"
              print(f"OK {f} ({f.stat().st_size} B)")
          PY
      - name: Syntax-check Python runners
        run: python3 -m py_compile run_mcp_http.py run_mcp_compare.py
      - name: Check README local links and assets
        run: |
          python3 - <<'PY'
          import pathlib, re
          text = pathlib.Path("README.md").read_text(encoding="utf-8")
          targets = re.findall(r'\]\(([^)]+)\)|<(?:img|source)\b[^>]*?\b(?:src|srcset)="([^"]+)"', text)
          for a, b in targets:
              ref = (a or b).split("#")[0].strip()
              if not ref or ref.startswith(("http://", "https://", "mailto:")):
                  continue
              assert pathlib.Path(ref).exists(), f"Broken local link/asset in README: {ref}"
              print(f"OK {ref}")
          PY
EOF

(
  cd "$TARGET"
  git init -b main >/dev/null
  git add -A
  git commit -m "Initial standalone release of mcp-guard-bench (v1.1)" >/dev/null
  if [[ -n "$REMOTE" ]]; then
    git remote add origin "$REMOTE"
  fi
)

echo "Exported standalone repo to: $TARGET"
if [[ -n "$REMOTE" ]]; then
  echo "Remote configured: $REMOTE"
  echo "Push with: git -C \"$TARGET\" push -u origin main"
else
  echo "Next step (after creating gridbolt/mcp-guard-bench):"
  echo "  git -C \"$TARGET\" remote add origin git@github.com:gridbolt/mcp-guard-bench.git && git -C \"$TARGET\" push -u origin main"
fi
