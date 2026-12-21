#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/dist-packages"
target="${1:-all}"
shift || true

platform_flag=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --platform)
      platform_flag="$2"
      shift 2
      ;;
    --platform=*)
      platform_flag="${1#--platform=}"
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

platform_args=()
if [[ -n "$platform_flag" ]]; then
  platform_args=(--platform "$platform_flag")
fi

mkdir -p "$OUT/linux" "$OUT/windows"

build_and_test_linux() {
  local plat_suffix="${platform_flag:-native}"
  plat_suffix="${plat_suffix//\//-}"
  local build_img="gridbolt-linux-build:${plat_suffix}"
  local deb_ubuntu_img="gridbolt-test-ubuntu22:${plat_suffix}"
  local deb_debian_img="gridbolt-test-debian12:${plat_suffix}"
  local rpm_fedora_img="gridbolt-test-fedora40:${plat_suffix}"

  echo "==> Building Docker image: $build_img"
  docker build ${platform_args[@]+"${platform_args[@]}"} -f "$ROOT/docker/packaging/Dockerfile.linux-build" -t "$build_img" "$ROOT"

  echo "==> Running Linux build & tests inside Docker"
  docker run --rm ${platform_args[@]+"${platform_args[@]}"} \
    -v "$ROOT:/src:ro" \
    -v "$OUT:/out" \
    -v "gridbolt-linux-target-${plat_suffix}:/work/src-tauri/target" \
    -v "gridbolt-linux-cargo-reg:/home/builder/.cargo/registry" \
    -v "gridbolt-linux-cargo-git:/home/builder/.cargo/git" \
    -v "gridbolt-linux-pnpm-store:/home/builder/.local/share/pnpm/store" \
    -v "gridbolt-linux-tauri-cache:/home/builder/.cache/tauri" \
    "$build_img"

  local deb rpm appimage
  deb="$(ls "$OUT/linux/"*.deb 2>/dev/null | head -n1 || true)"
  rpm="$(ls "$OUT/linux/"*.rpm 2>/dev/null | head -n1 || true)"
  appimage="$(ls "$OUT/linux/"*.AppImage 2>/dev/null | head -n1 || true)"

  [[ -n "$deb" ]] || { echo "ERROR: Missing .deb in $OUT/linux" >&2; exit 1; }
  [[ -n "$rpm" ]] || { echo "ERROR: Missing .rpm in $OUT/linux" >&2; exit 1; }
  [[ -n "$appimage" ]] || { echo "ERROR: Missing .AppImage in $OUT/linux" >&2; exit 1; }

  echo "==> Building clean runtime test images"
  docker build ${platform_args[@]+"${platform_args[@]}"} --build-arg BASE_IMAGE=ubuntu:22.04 \
    -f "$ROOT/docker/packaging/Dockerfile.linux-test-deb" -t "$deb_ubuntu_img" "$ROOT"
  docker build ${platform_args[@]+"${platform_args[@]}"} --build-arg BASE_IMAGE=debian:12 \
    -f "$ROOT/docker/packaging/Dockerfile.linux-test-deb" -t "$deb_debian_img" "$ROOT"
  docker build ${platform_args[@]+"${platform_args[@]}"} --build-arg BASE_IMAGE=fedora:40 \
    -f "$ROOT/docker/packaging/Dockerfile.linux-test-rpm" -t "$rpm_fedora_img" "$ROOT"

  echo "==> Testing .deb on clean ubuntu:22.04"
  docker run --rm ${platform_args[@]+"${platform_args[@]}"} -v "$OUT/linux:/pkg:ro" "$deb_ubuntu_img" deb "/pkg/$(basename "$deb")"

  echo "==> Testing .deb on clean debian:12"
  docker run --rm ${platform_args[@]+"${platform_args[@]}"} -v "$OUT/linux:/pkg:ro" "$deb_debian_img" deb "/pkg/$(basename "$deb")"

  echo "==> Testing .rpm on clean fedora:40"
  docker run --rm ${platform_args[@]+"${platform_args[@]}"} -v "$OUT/linux:/pkg:ro" "$rpm_fedora_img" rpm "/pkg/$(basename "$rpm")"

  echo "==> Testing .AppImage on clean ubuntu:22.04"
  docker run --rm ${platform_args[@]+"${platform_args[@]}"} -v "$OUT/linux:/pkg:ro" "$deb_ubuntu_img" appimage "/pkg/$(basename "$appimage")"
}

build_and_test_windows() {
  local build_img="gridbolt-windows-cross:latest"

  echo "==> Building Docker image: $build_img"
  docker build -f "$ROOT/docker/packaging/Dockerfile.windows-cross" -t "$build_img" "$ROOT"

  echo "==> Cross-building and verifying Windows NSIS installer inside Docker"
  docker run --rm \
    -v "$ROOT:/src:ro" \
    -v "$OUT:/out" \
    -v "gridbolt-win-target:/work/src-tauri/target" \
    -v "gridbolt-win-cargo-reg:/usr/local/cargo/registry" \
    -v "gridbolt-win-cargo-git:/usr/local/cargo/git" \
    -v "gridbolt-win-xwin-cache:/cache/xwin" \
    -v "gridbolt-win-pnpm-store:/pnpm-store" \
    "$build_img"
}

case "$target" in
  linux)
    build_and_test_linux
    ;;
  windows)
    build_and_test_windows
    ;;
  all)
    build_and_test_linux
    build_and_test_windows
    ;;
  *)
    echo "Usage: docker-build-test.sh <linux|windows|all> [--platform linux/amd64|linux/arm64]" >&2
    exit 1
    ;;
esac
