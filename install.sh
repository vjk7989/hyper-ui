#!/usr/bin/env bash
# Hyper UI installer for macOS.
#   curl -fsSL https://raw.githubusercontent.com/vjk7989/hyper-ui/main/install.sh | bash
set -euo pipefail

REPO="vjk7989/hyper-ui"
RELEASES="https://github.com/$REPO/releases/latest"

if [ "$(uname -s)" != "Darwin" ]; then
  echo "This installer is for macOS. For Linux (AppImage/deb) download from $RELEASES" >&2
  exit 1
fi

case "$(uname -m)" in
  arm64) ARCH=arm64 ;;
  x86_64) ARCH=x64 ;;
  *) echo "Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac

TMP="$(mktemp -d)"
MNT="$TMP/mnt"
cleanup() {
  hdiutil detach "$MNT" -quiet -force >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

echo "Looking up the latest Hyper UI release..."
URL="$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" \
  | grep '"browser_download_url"' \
  | sed -E 's/.*"browser_download_url": *"([^"]+)".*/\1/' \
  | grep -- "-$ARCH\.dmg\$" | head -n 1 || true)"
if [ -z "$URL" ]; then
  echo "No macOS $ARCH download found. See $RELEASES" >&2
  exit 1
fi

echo "Downloading ${URL##*/}..."
curl -fSL --progress-bar -o "$TMP/HyperUI.dmg" "$URL"

mkdir -p "$MNT"
hdiutil attach -nobrowse -quiet -mountpoint "$MNT" "$TMP/HyperUI.dmg"

SRC="$MNT/Hyper UI.app"
if [ ! -d "$SRC" ]; then
  echo "Hyper UI.app was not found in the disk image." >&2
  exit 1
fi

osascript -e 'quit app "Hyper UI"' >/dev/null 2>&1 || true
sleep 1

DEST_DIR="/Applications"
if [ ! -w "$DEST_DIR" ]; then
  DEST_DIR="$HOME/Applications"
  mkdir -p "$DEST_DIR"
fi
DEST="$DEST_DIR/Hyper UI.app"

echo "Installing to $DEST..."
rm -rf "$DEST"
ditto "$SRC" "$DEST"

hdiutil detach "$MNT" -quiet || true
# Builds are unsigned; clear the quarantine flag so macOS does not block the first launch.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

echo "Installed Hyper UI to $DEST"
open "$DEST"
