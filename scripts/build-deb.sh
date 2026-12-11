#!/usr/bin/env bash
#
# Build the OpenLens-NG deb package for linux/amd64 (x86_64).
#
# The build runs inside the container image that carries the low-glibc Debian
# toolchain and the pre-baked node_modules (see docs/architecture/decisions and
# INIT.md for details). Electron itself is downloaded per build from the mirror.
#
# Output: open-lens/dist/open-lens_<version>_amd64.deb
#
# Environment overrides:
#   LENS_DEB_IMAGE      builder image (default: openlens-deb:latest)
#   LENS_DEB_CONTAINER  temporary container name (default: lens-deb-build)
#   ELECTRON_MIRROR     Electron download mirror
#   SHARP_DIST_BASE_URL optional mirror for sharp's libvips
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OPENLENS="$ROOT/open-lens"
VERSION="$(node -p "require('${OPENLENS}/package.json').version")"
IMAGE="${LENS_DEB_IMAGE:-openlens-deb:latest}"
CONTAINER="${LENS_DEB_CONTAINER:-lens-deb-build}"
ELECTRON_MIRROR="${ELECTRON_MIRROR:-https://npmmirror.com/mirrors/electron/}"
SHARP_DIST_BASE_URL="${SHARP_DIST_BASE_URL:-https://npmmirror.com/mirrors/sharp-libvips/v8.14.2/}"

ELECTRON_VERSION="$(node -p "require('${ROOT}/node_modules/electron/package.json').version")"
PTY_OUT="$ROOT/.cache/pty/pty-electron-${ELECTRON_VERSION}-x64.node"

echo "==> building OpenLens-NG ${VERSION} deb (linux/amd64)"

if ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "error: docker image '$IMAGE' not found." >&2
  echo "       The image must contain a pre-baked /repo with node_modules (see INIT.md)." >&2
  exit 1
fi

if [[ ! -f "$PTY_OUT" ]]; then
  echo "==> building node-pty for Electron ${ELECTRON_VERSION} (x64)"
  "$ROOT/scripts/build-pty-x64.sh" "$PTY_OUT"
fi

docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CONTAINER" -v "$ROOT":/src "$IMAGE" sleep infinity >/dev/null
trap 'docker rm -f "$CONTAINER" >/dev/null 2>&1 || true' EXIT

echo "==> syncing sources into the builder"
docker exec "$CONTAINER" bash -c '
  set -e
  if ! command -v rsync >/dev/null; then
    apt-get update -qq
    apt-get install -y -qq rsync >/dev/null
  fi
  rsync -a --delete \
    --exclude .git \
    --exclude node_modules \
    --exclude open-lens/dist \
    --exclude .cache \
    /src/ /repo/
'

echo "==> installing dependencies"
docker exec "$CONTAINER" bash -c 'cd /repo && npm install --legacy-peer-deps --engine-strict=false'

echo "==> installing Electron ${ELECTRON_VERSION} and sharp"
docker exec -e "ELECTRON_MIRROR=${ELECTRON_MIRROR}" "$CONTAINER" bash -c '
  cd /repo/node_modules/electron && node install.js
'
docker exec -e "SHARP_DIST_BASE_URL=${SHARP_DIST_BASE_URL}" "$CONTAINER" bash -c '
  cd /repo/packages/generate-tray-icons/node_modules/sharp && npm run install
'

echo "==> building applications (39 packages)"
docker exec -e LENS_SKIP_DOWNLOAD_BINARIES=true "$CONTAINER" bash -c 'cd /repo && npm run build'

echo "==> cleaning dev-only artifacts and swapping in the x64 native module"
docker exec "$CONTAINER" bash -c '
  find /repo/open-lens/static/build -name "*.hot-update.*" -delete
'
docker cp "$PTY_OUT" "$CONTAINER:/repo/node_modules/node-pty/build/Release/pty.node"

echo "==> packaging with electron-builder (linux dir, x64)"
docker exec -e "ELECTRON_MIRROR=${ELECTRON_MIRROR}" "$CONTAINER" bash -c '
  cd /repo/open-lens && npx electron-builder --linux dir --x64
'

echo "==> assembling the deb (dpkg-deb)"
docker exec -e "VERSION=${VERSION}" "$CONTAINER" bash -c '
  set -e
  rm -rf /tmp/debroot
  mkdir -p /tmp/debroot/DEBIAN /tmp/debroot/opt \
    /tmp/debroot/usr/bin \
    /tmp/debroot/usr/share/applications \
    /tmp/debroot/usr/share/icons/hicolor/512x512/apps

  cp -a /repo/open-lens/dist/linux-unpacked /tmp/debroot/opt/OpenLens
  ln -snf /opt/OpenLens/open-lens /tmp/debroot/usr/bin/open-lens

  sed "s/__VERSION__/${VERSION}/" /src/build/deb/control.template > /tmp/debroot/DEBIAN/control
  cp /src/build/deb/postinst /tmp/debroot/DEBIAN/postinst
  chmod 755 /tmp/debroot/DEBIAN/postinst
  cp /src/build/deb/open-lens.desktop /tmp/debroot/usr/share/applications/open-lens.desktop
  cp /src/build/deb/open-lens.png /tmp/debroot/usr/share/icons/hicolor/512x512/apps/open-lens.png

  cd /tmp
  dpkg-deb --build --root-owner-group debroot "/repo/open-lens/dist/open-lens_${VERSION}_amd64.deb"
'

echo "==> verifying the package contents"
docker exec -e "VERSION=${VERSION}" "$CONTAINER" bash -c '
  set -e
  cd /tmp && rm -rf verify && mkdir verify && cd verify
  ar p "/repo/open-lens/dist/open-lens_${VERSION}_amd64.deb" data.tar.xz | tar xJ

  python3 - <<PY
data = open("opt/OpenLens/resources/app.asar", "rb").read()
assert data.count("${VERSION}".encode()) > 0, "version string missing from asar"
assert data.count(b"bundledKubectlVersion") == 0, "stale kubectl bundling config leaked into asar"
assert data.count(b".hot-update") == 0, "hot-update artifacts leaked into asar"
print("asar checks passed")
PY

  # Every bare require("X") in packaged JS must resolve to a package actually
  # present in the asar (nodeExternals keeps third-party packages external, so
  # an over-eager files-exclusion would crash the packaged app at startup).
  node /src/build/deb/verify-bare-require.js opt/OpenLens/resources/app.asar /repo/node_modules

  # The bundled lens-k8s-proxy Go binary was replaced by the in-process Node
  # auth proxy - no extraResources are expected any more.
  [ ! -e opt/OpenLens/resources/x64 ] || { echo "unexpected extra resources"; exit 1; }
  [ "$(od -An -t x1 -j 18 -N 2 opt/OpenLens/resources/app.asar.unpacked/node_modules/node-pty/build/Release/pty.node | tr -d " ")" = "3e00" ] || { echo "pty.node is not x86-64"; exit 1; }
  [ "$(strings opt/OpenLens/open-lens | grep -o "GLIBC_[0-9.]*" | sort -V | tail -1)" = "GLIBC_2.25" ] || { echo "unexpected glibc requirement"; exit 1; }
  echo "deb checks passed"
'

echo "==> copying the package back to the host"
docker cp "$CONTAINER:/repo/open-lens/dist/open-lens_${VERSION}_amd64.deb" "$OPENLENS/dist/"

ls -la "$OPENLENS/dist/open-lens_${VERSION}_amd64.deb"
shasum -a 256 "$OPENLENS/dist/open-lens_${VERSION}_amd64.deb"
