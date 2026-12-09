#!/usr/bin/env bash
#
# Cross-compile node-pty for the x86_64 Linux Electron runtime.
#
# The deb package targets linux/amd64 (Kylin V10 SP1 desktop), while development
# happens on macOS arm64. node-pty is a native module, so it has to be rebuilt
# against Electron's headers for the target ABI. That build must happen on a
# glibc-old-enough container (Debian 11 bullseye, glibc 2.31).
#
# Usage:
#   scripts/build-pty-x64.sh [output-file]
#
# Default output: .cache/pty/pty-electron-<electron-version>-x64.node
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="${LENS_PTY_IMAGE:-node20bullseye:amd64}"

if [[ ! -d "$ROOT/node_modules/node-pty" ]]; then
  echo "error: node-pty is not installed at $ROOT/node_modules/node-pty (run npm install first)" >&2
  exit 1
fi

ELECTRON_VERSION="$(node -p "require('${ROOT}/node_modules/electron/package.json').version")"
OUT="${1:-$ROOT/.cache/pty/pty-electron-${ELECTRON_VERSION}-x64.node}"

mkdir -p "$(dirname "$OUT")"

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "error: docker image '$IMAGE' not found. Set LENS_PTY_IMAGE to a linux/amd64 image with node 20." >&2
  exit 1
fi

echo "building node-pty for Electron ${ELECTRON_VERSION} (linux/x64) using ${IMAGE}..."

docker run --rm --platform linux/amd64 \
  -v "$ROOT":/src:ro \
  -v "$(dirname "$OUT")":/out \
  "$IMAGE" \
  bash -c '
    set -e
    cp -r /src/node_modules/node-pty /tmp/npty
    cd /tmp/npty
    rm -rf build
    npx --yes node-gyp rebuild \
      --target='"$ELECTRON_VERSION"' \
      --dist-url=https://electronjs.org/headers
    cp build/Release/pty.node "/out/'"$(basename "$OUT")"'"
  '

echo "wrote $OUT"
