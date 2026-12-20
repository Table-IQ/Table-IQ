#!/usr/bin/env bash
set -euo pipefail

mode="${1:-}"
pkg="${2:-}"

if [[ -z "$mode" || -z "$pkg" || ! -f "$pkg" ]]; then
  echo "Usage: verify-linux-install.sh <deb|rpm|appimage> <package-file>" >&2
  exit 1
fi

pkg="$(cd "$(dirname "$pkg")" && pwd)/$(basename "$pkg")"
echo "==> Verifying Linux package ($mode): $pkg"

check_desktop_and_assets() {
  local desktop_file="$1"
  local icon_root="$2"
  local license_file_list="$3"

  [[ -f "$desktop_file" ]] || { echo "ERROR: Missing .desktop file: $desktop_file" >&2; exit 1; }
  echo "--- desktop file: $desktop_file"
  cat "$desktop_file"
  desktop-file-validate "$desktop_file"
  grep -q 'application/sql' "$desktop_file" || { echo "ERROR: Missing application/sql MIME type in $desktop_file" >&2; exit 1; }
  grep -qi 'Development' "$desktop_file" || { echo "ERROR: Missing Development category in $desktop_file" >&2; exit 1; }

  local icon_count
  icon_count=$(find "$icon_root" -type f \( -name '*.png' -o -name '*.svg' \) 2>/dev/null | wc -l | tr -d ' ')
  [[ "$icon_count" -gt 0 ]] || { echo "ERROR: No icons found under $icon_root" >&2; exit 1; }
  echo "--- icons found under $icon_root: $icon_count"

  for req in LICENSE NOTICE LICENSE-EXCEPTIONS.md; do
    if ! grep -q "licenses/${req}$" <<< "$license_file_list"; then
      echo "ERROR: Missing bundled license file: licenses/$req" >&2
      echo "$license_file_list" | grep -i license || true
      exit 1
    fi
  done
  echo "--- bundled license files verified"
}

run_headless_smoke() {
  local bin="$1"
  local log_file
  log_file="$(mktemp /tmp/tiq-smoke.XXXXXX.log)"
  local cfg_dir="/tmp/tiq-smoke-cfg-$$"
  local home_dir="/tmp/tiq-smoke-home-$$"
  rm -rf "$cfg_dir" "$home_dir"
  mkdir -p "$cfg_dir" "$home_dir"
  chmod 0777 "$cfg_dir" "$home_dir" "$log_file"

  echo "==> Running headless startup smoke test (8s timeout): $bin"
  set +e
  su -s /bin/bash tester -c \
    "HOME='$home_dir' XDG_CONFIG_HOME='$home_dir/.config' XDG_DATA_HOME='$home_dir/.local/share' XDG_CACHE_HOME='$home_dir/.cache' \
     TIQ_CONFIG_DIR='$cfg_dir' WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1 \
     dbus-run-session -- xvfb-run -a timeout 8s '$bin'" >"$log_file" 2>&1
  local rc=$?
  set -e

  echo "--- smoke test exit code: $rc (124 = stayed alive until timeout)"
  if [[ -s "$log_file" ]]; then
    echo "--- smoke test log (tail 40):"
    tail -n 40 "$log_file"
  fi

  if grep -q 'panicked at' "$log_file"; then
    echo "ERROR: Rust panic detected during startup!" >&2
    rm -rf "$cfg_dir" "$home_dir" "$log_file"
    exit 1
  fi

  rm -rf "$cfg_dir" "$home_dir" "$log_file"

  if [[ "$rc" -ne 124 ]]; then
    echo "ERROR: Application exited prematurely with code $rc (expected 124 from timeout)." >&2
    exit 1
  fi
  echo "==> Headless startup smoke test PASSED"
}

check_ldd() {
  local bin="$1"
  echo "--- file: $(file "$bin")"
  local ldd_out
  ldd_out="$(ldd "$bin")"
  if grep -q 'not found' <<< "$ldd_out"; then
    echo "ERROR: Unresolved shared library dependencies for $bin:" >&2
    echo "$ldd_out" | grep 'not found' >&2
    exit 1
  fi
  echo "--- ldd: all shared libraries resolved"
}

case "$mode" in
  deb)
    apt-get update
    apt-get install -y --no-install-recommends "$pkg"
    echo "--- dpkg -s table-iq / tableiq"
    pkg_name="$(dpkg-deb -f "$pkg" Package)"
    dpkg -s "$pkg_name" | grep -E '^(Package|Status|Version|Architecture|Depends|Maintainer|Description):'
    files="$(dpkg -L "$pkg_name")"
    bin="$(grep -E '^/usr/bin/.*tableiq$' <<< "$files" | head -n1 || true)"
    [[ -n "$bin" && -x "$bin" ]] || { echo "ERROR: Missing installed binary in /usr/bin" >&2; echo "$files" >&2; exit 1; }
    check_ldd "$bin"
    desktop="$(grep -E '^/usr/share/applications/.*\.desktop$' <<< "$files" | head -n1 || true)"
    check_desktop_and_assets "$desktop" "/usr/share/icons/hicolor" "$files"
    run_headless_smoke "$bin"
    echo "==> Verifying clean uninstall: apt-get purge -y $pkg_name"
    apt-get purge -y "$pkg_name"
    [[ ! -e "$bin" ]] || { echo "ERROR: Binary still present after purge: $bin" >&2; exit 1; }
    echo "==> DEB install, smoke test, and uninstall PASSED"
    ;;

  rpm)
    dnf install -y "$pkg"
    pkg_name="$(rpm -qp --queryformat '%{NAME}' "$pkg")"
    echo "--- rpm -qi $pkg_name"
    rpm -qi "$pkg_name" | head -n 20
    files="$(rpm -ql "$pkg_name")"
    bin="$(grep -E '^/usr/bin/.*tableiq$' <<< "$files" | head -n1 || true)"
    [[ -n "$bin" && -x "$bin" ]] || { echo "ERROR: Missing installed binary in /usr/bin" >&2; echo "$files" >&2; exit 1; }
    check_ldd "$bin"
    desktop="$(grep -E '^/usr/share/applications/.*\.desktop$' <<< "$files" | head -n1 || true)"
    check_desktop_and_assets "$desktop" "/usr/share/icons/hicolor" "$files"
    run_headless_smoke "$bin"
    echo "==> Verifying clean uninstall: dnf remove -y $pkg_name"
    dnf remove -y "$pkg_name"
    [[ ! -e "$bin" ]] || { echo "ERROR: Binary still present after removal: $bin" >&2; exit 1; }
    echo "==> RPM install, smoke test, and uninstall PASSED"
    ;;

  appimage)
    [[ -x "$pkg" ]] || chmod +x "$pkg"
    echo "--- file: $(file "$pkg")"
    tmp="$(mktemp -d /tmp/tiq-appimage.XXXXXX)"
    trap 'rm -rf "$tmp"' EXIT
    (cd "$tmp" && "$pkg" --appimage-extract >/dev/null)
    root="$tmp/squashfs-root"
    [[ -x "$root/AppRun" ]] || { echo "ERROR: Missing AppRun in extracted AppImage" >&2; exit 1; }
    files="$(find "$root" -type f)"
    desktop="$(find "$root" -maxdepth 2 -name '*.desktop' | head -n1 || true)"
    check_desktop_and_assets "$desktop" "$root/usr/share/icons" "$files"
    if command -v apt-get >/dev/null 2>&1; then
      echo "==> Installing desktop base libraries excluded by AppImage (no GTK3/WebKitGTK)"
      apt-get update
      apt-get install -y --no-install-recommends \
        libfontconfig1 libfreetype6 libfribidi0 libharfbuzz0b libthai0 \
        libgl1 libegl1 libasound2 \
        libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libxi6 \
        libxcursor1 libxinerama1 libxrender1 libxtst6 \
        libwayland-client0 libwayland-egl1 libxkbcommon0
    fi
    chown -R tester:tester "$tmp"
    run_headless_smoke "$root/AppRun"
    echo "==> AppImage extract and smoke test PASSED"
    ;;

  *)
    echo "Unknown mode: $mode (expected deb, rpm, or appimage)" >&2
    exit 1
    ;;
esac
