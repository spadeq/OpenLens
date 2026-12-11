#!/usr/bin/env bash
# Build the macOS app bundle (Apple Silicon only) for OpenLens-NG.
#
# Usage: PATH="$HOME/local/node22/bin:$PATH" bash scripts/build-mac-app.sh
#
# Prerequisites on this machine:
#   - Node 22 (PATH above), npm 9.6.7 via `npx -y npm@9.6.7`
#   - node_modules installed (npm install --legacy-peer-deps --ignore-scripts,
#     then electron install.js / sharp install / electron-rebuild as usual)
#   - open-lens/binaries/client/darwin/arm64/lens-k8s-proxy (ensure-binaries)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/open-lens"

# 1. Tray icons: plain `webpack` runs bypass the postbuild hook, so
#    static/build/tray can be empty after a manual rebuild - which makes the
#    app crash on startup (tray runnable throws). Always ensure they exist.
if [ ! -f static/build/tray/trayIconTemplate.png ]; then
  echo "==> regenerating tray icons"
  npm run build:tray-icons
fi

# 2. node-pty runtime files must be arm64: the N-API pty.node and the
#    spawn-helper that node-pty 1.x invokes from lib/unixTerminal.js.
PTY=node_modules/node-pty/build/Release
if [ -f "$PTY/spawn-helper" ] && ! file "$PTY/spawn-helper" | grep -q "arm64"; then
  echo "==> restoring arm64 node-pty runtime files"
  cp node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper "$PTY/spawn-helper"
fi
if [ -f "$PTY/pty.node" ] && ! file "$PTY/pty.node" | grep -q "arm64"; then
  echo "==> rebuilding node-pty for arm64"
  (cd node_modules/node-pty && npx node-gyp rebuild --target="$(node -p "require('$ROOT/node_modules/electron/package.json').version")" --dist-url=https://electronjs.org/headers)
fi

# 3. Pack the app (asar + Electron.app shell). electron-builder finds the
#    icon at build/icon.icns; hardenedRuntime + entitlements are already set
#    in package.json build.mac.
echo "==> packing OpenLens.app (arm64)"
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dir --arm64 --publish never

# 4. Re-sign ad-hoc: electron-builder modifies the bundle (Info.plist, extra
#    files), which invalidates Electron's original ad-hoc signature; macOS
#    on Apple Silicon refuses to run arm64 binaries with broken signatures.
APP=dist/mac-arm64/OpenLens.app
echo "==> ad-hoc signing $APP"
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"

echo "==> done: $APP (open it with: open $APP)"
