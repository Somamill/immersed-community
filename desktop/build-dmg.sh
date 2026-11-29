#!/bin/sh
set -eu
source_dir="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
output="${1:-$source_dir/work/releases}"
mkdir -p "$output"
output="$(CDPATH= cd -- "$output" && pwd)"
version="$(node -p 'require(process.argv[1]).version' "$source_dir/package.json")"
stage="$(mktemp -d "${TMPDIR:-/tmp}/immersed-dmg.XXXXXX")"
trap 'rm -rf "$stage"' EXIT HUP INT TERM
tools="${IMMERSED_BUNDLED_TOOLS:-$stage/tools}"
if [ -z "${IMMERSED_BUNDLED_TOOLS:-}" ]; then
  /bin/sh "$source_dir/desktop/bundle-tools.sh" "$tools" "${IMMERSED_TOOL_CACHE:-$output/tool-cache}"
fi
IMMERSED_APPLICATIONS_DIR="$stage" IMMERSED_BUNDLE_RUNTIME=1 IMMERSED_BUNDLED_TOOLS="$tools" /bin/sh "$source_dir/desktop/install-app.sh" "$source_dir"
if [ "$tools" = "$stage/tools" ]; then rm -rf "$tools"; fi
COPYFILE_DISABLE=1 tar --exclude node_modules -czf "$output/immersed-mac-$version.tar.gz" -C "$stage/immersed.app/Contents/Resources/runtime" .
(cd "$output" && shasum -a 256 "immersed-mac-$version.tar.gz" > "immersed-mac-$version.tar.gz.sha256")
rm -f "$stage/.immersed-install.lock"
ln -s /Applications "$stage/Applications"
cat > "$stage/Read me.txt" <<'EOF'
Immersed, full-feature Apple Silicon edition

Requires an Apple Silicon Mac with macOS 13.5 or later.
Drag immersed.app into Applications, then open it from Applications.
The app includes its runtime tools. Dictionaries and speech models download
as needed. Settings shows setup progress and lets you retry after reconnecting.

Updating? Quit Immersed and replace the copy you normally open.
Your library, settings and progress are kept in Application Support.

Source and release notes: https://github.com/Somamill/immersed-community
EOF
if [ -z "${IMMERSED_SIGN_IDENTITY:-}" ]; then
  printf '\nSigning status: ad-hoc development preview without notarization. Prefer the Homebrew source installation.\n' >> "$stage/Read me.txt"
fi
dmg="$output/immersed-$version-arm64.dmg"
if diskutil image create from --help >/dev/null 2>&1; then
  diskutil image create from --volumeName "Immersed $version" --format UDZO "$stage" "$dmg"
else
  hdiutil create -volname "Immersed $version" -srcfolder "$stage" -format UDZO -ov "$dmg"
fi
if [ -n "${IMMERSED_SIGN_IDENTITY:-}" ]; then
  if [ -n "${IMMERSED_SIGN_KEYCHAIN:-}" ]; then
    set -- --keychain "$IMMERSED_SIGN_KEYCHAIN"
  else
    set --
  fi
  codesign --timestamp --sign "$IMMERSED_SIGN_IDENTITY" "$@" "$dmg"
fi
(cd "$output" && shasum -a 256 "immersed-$version-arm64.dmg" > "immersed-$version-arm64.dmg.sha256")
printf 'Built %s\n' "$dmg"
