#!/bin/sh
# Assemble the direct-download runtime. Homebrew source archives omit these tools.
set -eu

destination="$1"
cache="$2"
mkdir -p "$destination" "$cache"
destination="$(cd "$destination" && pwd)"
cache="$(cd "$cache" && pwd)"
scratch="$(mktemp -d "${TMPDIR:-/tmp}/immersed-tools.XXXXXX")"
trap 'rm -rf "$scratch"' EXIT
trap 'exit 130' HUP INT TERM

fetch() {
  name="$1"
  checksum="$2"
  url="$3"
  if ! (cd "$cache" && printf '%s  %s\n' "$checksum" "$name" | shasum -a 256 -c --status) 2>/dev/null; then
    curl -fLsS --retry 2 --connect-timeout 15 --max-time 180 -o "$scratch/$name" "$url"
    (cd "$scratch" && printf '%s  %s\n' "$checksum" "$name" | shasum -a 256 -c)
    mv "$scratch/$name" "$cache/$name"
  fi
}

fetch node.tar.gz ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd \
  https://nodejs.org/dist/v24.22.3/node-v24.22.3-darwin-arm64.tar.gz
fetch python.tar.gz 296f0903cccda15a5c9d3d8393cd2204718aeffd9b095a00f812d75c7b1c0967 \
  https://github.com/astral-sh/python-build-standalone/releases/download/20261124/cpython-3.13.18%2B20261124-aarch64-apple-darwin-install_only_stripped.tar.gz
fetch yt_dlp-2026.11.23-py3-none-any.whl e9188e0c559905f7ee05acc1ba0b6fb3f310e7565bf6dea5f62b5300e0775e35 \
  https://files.pythonhosted.org/packages/30/1e/f4bf64ca733135e609696c6df77a6c22c6d4909b6e293e4563ae51ea335c/yt_dlp-2026.11.23-py3-none-any.whl
fetch yt_dlp_ejs-0.8.0-py3-none-any.whl 79300e5fca7f937a1eeede11f0456862c1b41107ce1d726871e0207424f4bdb4 \
  https://files.pythonhosted.org/packages/e3/bd/520769863744b669440a924271a6159ddd82ad5ae26b4ac4d4b69e9f8d44/yt_dlp_ejs-0.8.0-py3-none-any.whl
fetch ffmpeg-8.1.3.tar.xz 7138d28c96d9d3e3af4ee3d8cad72741f8ffb40da90c1112235dea3ecd3178a3 \
  https://ffmpeg.org/releases/ffmpeg-8.1.3.tar.xz

mkdir -p "$destination/bin" "$destination/licenses" "$scratch/node"
tar -xzf "$cache/node.tar.gz" -C "$scratch/node" --strip-components 1
cp "$scratch/node/bin/node" "$destination/bin/node"
cp "$scratch/node/LICENSE" "$destination/licenses/Node-LICENSE"
tar -xzf "$cache/python.tar.gz" -C "$destination"
"$destination/python/bin/python3.13" -m pip install --disable-pip-version-check \
  --no-index --no-deps --no-compile "$cache"/yt_dlp-2026.11.23-py3-none-any.whl "$cache"/yt_dlp_ejs-0.8.0-py3-none-any.whl
rm -f "$destination/python/bin/yt-dlp"
cat > "$destination/bin/yt-dlp" <<'WRAPPER'
#!/bin/sh
tools="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
exec "$tools/python/bin/python3.13" -m yt_dlp --js-runtimes "node:$tools/bin/node" "$@"
WRAPPER
chmod 755 "$destination/bin/yt-dlp"

tar -xJf "$cache/ffmpeg-8.1.3.tar.xz" -C "$scratch"
(
  cd "$scratch/ffmpeg-8.1.3"
  export MACOSX_DEPLOYMENT_TARGET=13.0
  ./configure --disable-autodetect --disable-doc --disable-debug --disable-ffplay \
    --enable-securetransport --enable-videotoolbox --enable-audiotoolbox
  make -j "$(sysctl -n hw.ncpu)" ffmpeg ffprobe
  cp ffmpeg ffprobe "$destination/bin/"
  cp COPYING.LGPLv2.1 "$destination/licenses/FFmpeg-LGPL-2.1"
  cp ffbuild/config.log "$cache/ffmpeg-config.log"
)
