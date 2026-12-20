#!/usr/bin/env bash
set -euo pipefail

SRC_DIR="${SRC_DIR:-/src}"
WORK_DIR="${WORK_DIR:-/work}"
OUT_DIR="${OUT_DIR:-/out/linux}"
BUNDLES="${TAURI_BUNDLES:-deb,rpm,appimage}"
SKIP_TESTS="${SKIP_TESTS:-0}"

mkdir -p "$WORK_DIR" "$OUT_DIR"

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

pnpm config set store-dir "$HOME/.local/share/pnpm/store"

echo "==> Installing frontend dependencies"
pnpm install --frozen-lockfile

if [[ "$SKIP_TESTS" != "1" ]]; then
  echo "==> Typechecking and running frontend tests"
  pnpm exec tsc --noEmit
  pnpm test

  echo "==> Running Rust lib tests and clippy"
  (
    cd src-tauri
    cargo test --locked --lib
    cargo clippy --locked --all-targets -- -D warnings
  )
fi

echo "==> Building Tauri Linux bundles ($BUNDLES)"
pnpm tauri build --bundles "$BUNDLES"

echo "==> Collecting packages into $OUT_DIR"
rm -f "$OUT_DIR"/*.deb "$OUT_DIR"/*.rpm "$OUT_DIR"/*.AppImage "$OUT_DIR"/SHA256SUMS.txt
bundle_root="$WORK_DIR/src-tauri/target/release/bundle"

for pattern in "$bundle_root/deb/"*.deb "$bundle_root/rpm/"*.rpm "$bundle_root/appimage/"*.AppImage; do
  if [[ -f "$pattern" ]]; then
    cp -v "$pattern" "$OUT_DIR/"
  fi
done

ls -lh "$OUT_DIR"
(
  cd "$OUT_DIR"
  sha256sum -- *.deb *.rpm *.AppImage 2>/dev/null > SHA256SUMS.txt || true
  if [[ -s SHA256SUMS.txt ]]; then
    cat SHA256SUMS.txt
  else
    echo "ERROR: No Linux package artifacts were produced." >&2
    exit 1
  fi
)
