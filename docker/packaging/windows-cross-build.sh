#!/usr/bin/env bash
set -euo pipefail

SRC_DIR="${SRC_DIR:-/src}"
WORK_DIR="${WORK_DIR:-/work}"
OUT_DIR="${OUT_DIR:-/out/windows}"
SKIP_CHECKS="${SKIP_CHECKS:-0}"

mkdir -p "$WORK_DIR" "$OUT_DIR" "$XWIN_CACHE_DIR"

echo "==> Syncing source from $SRC_DIR to $WORK_DIR"
rsync -a --delete \
  --exclude 'node_modules' \
  --exclude 'dist' \
  --exclude 'dist-packages' \
  --exclude 'src-tauri/target' \
  --exclude 'website' \
  --exclude '.git' \
  --exclude '.DS_Store' \
  "$SRC_DIR"/ "$WORK_DIR"/

cd "$WORK_DIR"

pnpm config set store-dir /pnpm-store

echo "==> Installing frontend dependencies"
pnpm install --frozen-lockfile

if [[ "$SKIP_CHECKS" != "1" ]]; then
  echo "==> Cross-checking Windows Rust unit tests (--no-run) and clippy"
  cargo xwin test --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --locked --lib --no-run
  cargo xwin clippy --manifest-path src-tauri/Cargo.toml --target x86_64-pc-windows-msvc --all-targets --locked -- -D warnings
fi

echo "==> Building Windows NSIS installer via cargo-xwin (x86_64-pc-windows-msvc)"
pnpm tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis

echo "==> Collecting Windows artifacts into $OUT_DIR"
rm -f "$OUT_DIR"/*.exe "$OUT_DIR"/SHA256SUMS.txt
rel_dir="$WORK_DIR/src-tauri/target/x86_64-pc-windows-msvc/release"
nsis_dir="$rel_dir/bundle/nsis"

for exe in "$nsis_dir/"*.exe; do
  if [[ -f "$exe" ]]; then
    cp -v "$exe" "$OUT_DIR/"
  fi
done
if [[ -f "$rel_dir/gridbolt.exe" ]]; then
  cp -v "$rel_dir/gridbolt.exe" "$OUT_DIR/Gridbolt.exe"
elif [[ -f "$rel_dir/Gridbolt.exe" ]]; then
  cp -v "$rel_dir/Gridbolt.exe" "$OUT_DIR/Gridbolt.exe"
fi

(
  cd "$OUT_DIR"
  sha256sum -- *.exe > SHA256SUMS.txt
  cat SHA256SUMS.txt
)

setup_exe="$(ls "$OUT_DIR"/*-setup.exe 2>/dev/null | head -n1 || true)"
if [[ -z "$setup_exe" ]]; then
  echo "ERROR: No NSIS installer (*-setup.exe) was produced in $OUT_DIR" >&2
  exit 1
fi

/usr/local/bin/verify-windows-installer.sh "$setup_exe"
