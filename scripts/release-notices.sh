#!/bin/bash
# Collect Gridbolt's own license files plus every bundled dependency's license texts into
# one zip: the "notices" asset attached to each release. Needs node_modules (pnpm install)
# and the cargo registry (any cargo build/fetch) to be present.
set -euo pipefail

platforms="aarch64-apple-darwin,x86_64-unknown-linux-gnu,x86_64-pc-windows-msvc"
if [[ "${1:-}" == "--platforms" ]]; then
  platforms="${2:?Missing value for --platforms}"
  shift 2
fi
out=${1:?Usage: release-notices.sh [--platforms <triple,...>] <output.zip>}
mkdir -p "$(dirname "$out")"
out="$(cd "$(dirname "$out")" && pwd)/$(basename "$out")"
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
list="$work/DEPENDENCY-LICENSES.txt"

copy_licenses() { # <package dir> <dest dir>; prints how many files it copied
  local n=0 f
  if [[ ! -d "$1" ]]; then
    echo 0
    return
  fi
  mkdir -p "$2"
  for f in "$1"/LICEN[CS]E* "$1"/licen[cs]e* "$1"/COPYING* "$1"/NOTICE* "$1"/UNLICENSE*; do
    [[ -f "$f" ]] && cp "$f" "$2/" && n=$((n + 1))
  done
  [[ $n -gt 0 ]] || rmdir "$2"
  echo $n
}

cp "$root"/{LICENSE,LICENSE-EXCEPTIONS.md,LICENSING.md,NOTICE} "$work/"
mkdir -p "$work/assets"
cp "$root"/docs/brand/licenses/*.txt "$root/src/assets/engines/LICENSE-devicon" "$work/assets/"

echo "# Third-party components bundled in Gridbolt (ecosystem, name, version, declared license)" > "$list"
echo "# Rust target platforms scanned: $platforms" >> "$list"

# Rust crates compiled into the desktop binaries (deduplicated across target platforms).
IFS=',' read -r -a target_list <<< "$platforms"
crates_tsv="$work/.crates.tsv"
: > "$crates_tsv"
for target in "${target_list[@]}"; do
  target="$(echo "$target" | tr -d '[:space:]')"
  [[ -n "$target" ]] || continue
  cargo metadata --format-version 1 --locked --manifest-path "$root/src-tauri/Cargo.toml" \
      --filter-platform "$target" |
    jq -r '.packages[] | select(.source != null) | [.name, .version, (.license // "see files"), .manifest_path] | @tsv' \
    >> "$crates_tsv"
done

awk -F'\t' '!seen[$1 "\t" $2]++' "$crates_tsv" | sort -t $'\t' -k1,1 -k2,2 |
  while IFS=$'\t' read -r name version license manifest; do
    echo "cargo  $name  $version  $license" >> "$list"
    [[ $(copy_licenses "$(dirname "$manifest")" "$work/cargo/$name-$version") -gt 0 ]] ||
      echo "  (no license file shipped by the crate; declared: $license)" >> "$list"
  done
rm -f "$crates_tsv"

# npm packages in the desktop UI bundle (production dependencies only).
(cd "$root" && pnpm licenses list --prod --json) |
  jq -r 'to_entries[] | .value[] | .name as $n | .license as $l | range(0; .versions | length) as $i |
         [$n, .versions[$i], $l, .paths[$i]] | @tsv' |
  while IFS=$'\t' read -r name version license path; do
    echo "npm    $name  $version  $license" >> "$list"
    [[ $(copy_licenses "$path" "$work/npm-desktop/${name//\//__}-$version") -gt 0 ]] ||
      echo "  (no license file shipped by the package; declared: $license)" >> "$list"
  done

rm -f "$out"
(cd "$work" && zip -qr -X "$out" .)
echo "Wrote $out ($(grep -c '^cargo' "$list") crates, $(grep -c '^npm' "$list") npm packages)"
