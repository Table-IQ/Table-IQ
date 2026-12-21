#!/usr/bin/env bash
set -euo pipefail

installer="${1:-}"
if [[ -z "$installer" || ! -f "$installer" ]]; then
  echo "Usage: verify-windows-installer.sh <Gridbolt_*_x64-setup.exe>" >&2
  exit 1
fi

echo "==> Verifying Windows installer: $installer"
size=$(wc -c < "$installer" | tr -d ' ')
echo "--- Size: ${size} bytes"
if command -v sha256sum >/dev/null 2>&1; then
  echo "--- SHA-256: $(sha256sum "$installer" | awk '{print $1}')"
else
  echo "--- SHA-256: $(shasum -a 256 "$installer" | awk '{print $1}')"
fi

file_info="$(file "$installer")"
echo "--- file: $file_info"
grep -qiE 'PE32|Nullsoft' <<< "$file_info" || {
  echo "ERROR: Installer does not look like a Windows PE/NSIS executable." >&2
  exit 1
}

tmp="$(mktemp -d /tmp/tiq-win-verify.XXXXXX)"
trap 'rm -rf "$tmp"' EXIT

echo "==> Extracting NSIS payload with 7z"
7z x -y -o"$tmp" "$installer" >/dev/null

exe="$(find "$tmp" -maxdepth 2 -iname 'gridbolt.exe' -type f | head -n1 || true)"
if [[ -z "$exe" ]]; then
  echo "ERROR: Gridbolt.exe not found inside extracted installer:" >&2
  find "$tmp" -maxdepth 3 >&2
  exit 1
fi
echo "--- Extracted binary: $exe"
echo "--- file: $(file "$exe")"

python3 - "$exe" <<'PY'
import struct, sys

path = sys.argv[1]
with open(path, "rb") as f:
    data = f.read()

if data[:2] != b"MZ":
    raise SystemExit("ERROR: Missing MZ DOS header")
pe_off = struct.unpack_from("<I", data, 0x3C)[0]
if data[pe_off:pe_off + 4] != b"PE\x00\x00":
    raise SystemExit("ERROR: Missing PE signature")

coff_off = pe_off + 4
machine, num_sections, _, _, _, opt_size, _ = struct.unpack_from("<HHIIIHH", data, coff_off)
if machine != 0x8664:
    raise SystemExit(f"ERROR: Expected AMD64 machine (0x8664), got 0x{machine:04x}")

opt_off = coff_off + 20
magic = struct.unpack_from("<H", data, opt_off)[0]
if magic != 0x20B:
    raise SystemExit(f"ERROR: Expected PE32+ magic (0x20b), got 0x{magic:04x}")

subsystem = struct.unpack_from("<H", data, opt_off + 68)[0]
if subsystem != 2:
    raise SystemExit(f"ERROR: Expected IMAGE_SUBSYSTEM_WINDOWS_GUI (2), got {subsystem}")

sec_off = opt_off + opt_size
sections = []
for i in range(num_sections):
    raw_name = data[sec_off + i * 40:sec_off + i * 40 + 8]
    sections.append(raw_name.split(b"\x00", 1)[0].decode("ascii", errors="replace"))

if ".rsrc" not in sections:
    raise SystemExit(f"ERROR: Missing .rsrc section (found: {sections})")

print(f"--- PE check PASSED: PE32+ AMD64, WINDOWS_GUI subsystem, sections={sections}")
PY

for req in LICENSE NOTICE LICENSE-EXCEPTIONS.md; do
  if ! find "$tmp" -path "*/licenses/${req}" -type f | grep -q .; then
    echo "ERROR: Missing bundled license in installer payload: licenses/${req}" >&2
    find "$tmp" -maxdepth 4 >&2
    exit 1
  fi
done
echo "--- Bundled licenses verified inside installer payload"
echo "==> Windows installer verification PASSED"
