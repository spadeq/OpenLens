#!/usr/bin/env bash
#
# Patches the local electron dist bundle (node_modules/electron/dist) for a
# nicer macOS dev experience:
#
# - the menu-bar/dock app name shows "OpenLens" instead of "Electron"
#   (Info.plist CFBundleName / CFBundleDisplayName; the bundle directory and
#   executable stay "Electron(.app)" so the electron npm package keeps
#   resolving it),
# - the dock/menu-bar icon is the OpenLens aperture icon,
# - the bundle is re-signed (ad-hoc) because macOS deletes a half-signed
#   bundle as "malware" on launch.
#
# Re-run after EVERY electron dist reinstall (npm install reifies the
# electron package and wipes dist/, including these patches).
#
# Usage: bash scripts/patch-electron-dev-macos.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="$ROOT/node_modules/electron/dist/Electron.app"
PLIST="$APP/Contents/Info.plist"
ICON_SRC="$ROOT/open-lens/build/icon.icns"
ICON_DST="$APP/Contents/Resources/electron.icns"
NAME="OpenLens"

[ -d "$APP" ] || { echo "error: $APP not found - install electron first" >&2; exit 1; }

# 1. app name in the macOS menu bar / dock tooltip
/usr/libexec/PlistBuddy -c "Set :CFBundleName $NAME" "$PLIST" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleName string $NAME" "$PLIST"

if /usr/libexec/PlistBuddy -c "Print :CFBundleDisplayName" "$PLIST" >/dev/null 2>&1; then
  /usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName $NAME" "$PLIST"
else
  /usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string $NAME" "$PLIST"
fi

# 2. dock icon (swapping the icns invalidates the signature)
if [ -f "$ICON_SRC" ]; then
  cp "$ICON_SRC" "$ICON_DST"
fi

# 3. ad-hoc re-sign, otherwise macOS treats the bundle as tampered malware
codesign --force --deep --sign - "$APP" >/dev/null 2>&1

# 4. make sure the executable pointer is intact
printf 'Electron.app/Contents/MacOS/Electron' > "$ROOT/node_modules/electron/dist/path.txt"

echo "electron dist patched (name=$NAME, icon swapped, ad-hoc signed)"
