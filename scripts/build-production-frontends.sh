#!/usr/bin/env bash
set -euo pipefail

# Build the four static panels into the directory layout served by the ShipBees
# Nginx vhost.  A release is not complete until all of these index.html files
# exist; backend-only releases must never switch the current symlink.
RELEASE_ROOT="${1:-$(cd "$(dirname "$0")/.." && pwd)}"

for required in "$RELEASE_ROOT/dist/index.html" \
  "$RELEASE_ROOT/portals/user-panel/package.json" \
  "$RELEASE_ROOT/portals/admin-panel/package.json" \
  "$RELEASE_ROOT/portals/franchise-panel/package.json"; do
  test -e "$required" || { echo "Missing release input: $required" >&2; exit 1; }
done

build_panel() {
  local dir="$1" install_args="$2" build_output="$3"
  (cd "$RELEASE_ROOT/$dir"; if [ ! -d node_modules ]; then npm ci $install_args; fi; npm run build)
  test -f "$RELEASE_ROOT/$dir/$build_output/index.html" || {
    echo "Build did not produce $dir/$build_output/index.html" >&2; exit 1;
  }
}

build_panel "portals/user-panel" "" "dist"
build_panel "portals/admin-panel" "--legacy-peer-deps" "build"
build_panel "portals/franchise-panel" "" "dist"

rm -rf "$RELEASE_ROOT/landing" "$RELEASE_ROOT/seller" "$RELEASE_ROOT/admin" "$RELEASE_ROOT/franchise"
mkdir -p "$RELEASE_ROOT/landing" "$RELEASE_ROOT/seller" "$RELEASE_ROOT/admin" "$RELEASE_ROOT/franchise"
cp -a "$RELEASE_ROOT/dist/." "$RELEASE_ROOT/landing/"
cp -a "$RELEASE_ROOT/portals/user-panel/dist/." "$RELEASE_ROOT/seller/"
cp -a "$RELEASE_ROOT/portals/admin-panel/build/." "$RELEASE_ROOT/admin/"
cp -a "$RELEASE_ROOT/portals/franchise-panel/dist/." "$RELEASE_ROOT/franchise/"

for panel in landing seller admin franchise; do
  test -f "$RELEASE_ROOT/$panel/index.html" || { echo "Incomplete release: $panel/index.html" >&2; exit 1; }
done
echo "ShipBees frontend artifacts ready: $RELEASE_ROOT"
