#!/bin/sh
set -eu
source_dir="$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)"
output="${1:?Usage: sh desktop/portable/build.sh OUTPUT_DIRECTORY linux|win32}"
target="${2:?Choose linux or win32}"
electron=45.5.0
case "$target" in
  linux) digest=36b44cd0c3d355ee74557bea2353e4539f96e1a09733a52a052bd093134a6142 ;;
  win32) digest=20155c8b8aa5b1f575f3757bdf21490e0bac2f19a65a26ce9ba99bcf9f2c69bd ;;
  *) exit 2 ;;
esac
name="electron-v$electron-$target-x64.zip"
mkdir -p "$output"
output="$(cd "$output" && pwd)"
cache="${IMMERSED_ELECTRON_CACHE:-$output/electron-cache}"
mkdir -p "$cache"
cache="$(cd "$cache" && pwd)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/immersed-portable.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT
trap 'exit 130' HUP INT TERM
checksum() { printf '%s  %s\n' "$digest" "$1" | shasum -a 256 -c --status; }
if [ ! -f "$cache/$name" ] || ! checksum "$cache/$name"; then
  curl -fsSL --retry 2 --connect-timeout 15 --max-time 180 -o "$scratch/$name" "https://github.com/electron/electron/releases/download/v$electron/$name"
  checksum "$scratch/$name"
  mv "$scratch/$name" "$cache/$name"
fi
version="$(node -p 'require(process.argv[1]).version' "$source_dir/package.json")"
platform="$target"
if [ "$target" = win32 ]; then platform=windows; fi
base="immersed-$version-$platform-x64"
bundle="$scratch/$base"
unzip -q "$cache/$name" -d "$bundle"
runtime="$bundle/resources/app"
mkdir -p "$runtime"
rm -f "$bundle/resources/default_app.asar"
for entry in desktop server src assets scripts licenses; do
  rsync -a --exclude node_modules --exclude __pycache__ --exclude .hallmark --exclude .DS_Store "$source_dir/$entry" "$runtime/"
done
cp "$source_dir/dictionary.json" "$source_dir/LICENSE" "$source_dir/THIRD_PARTY.md" "$runtime/"
cp "$source_dir/docs/WINDOWS-LINUX.md" "$bundle/README.txt"
node -e 'require("node:fs").writeFileSync(process.argv[1],JSON.stringify({name:"immersed",productName:"Immersed",version:process.argv[2],main:"desktop/portable/main.cjs"}))' "$runtime/package.json" "$version"
(cd "$runtime/desktop" && npm ci --ignore-scripts --no-audit --no-fund --omit=dev)
if [ "$target" = win32 ]; then
  mv "$bundle/electron.exe" "$bundle/Immersed.exe"
  asset="$base.zip"
  (cd "$scratch" && zip -q -r "$scratch/$asset" "$base")
else
  mv "$bundle/electron" "$bundle/immersed"
  asset="$base.tar.gz"
  COPYFILE_DISABLE=1 tar -czf "$scratch/$asset" -C "$scratch" "$base"
fi
mv "$scratch/$asset" "$output/$asset"
(cd "$output" && shasum -a 256 "$asset" > "$asset.sha256")
printf 'Built %s/%s\n' "$output" "$asset"
