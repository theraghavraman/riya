#!/bin/bash
# Builds Riya for the desktop and Android apps and copies it to packaging/app.
# Run from anywhere after `npm ci` and `npm run puzzles:import` in the repository root.
# The apps load Riya from the root of a private address, so the build has no
# /riya prefix, no offline-cache worker and no "Install" links, and its invite
# links point to the public website so friends can open them.
set -eu
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

export NEXT_PUBLIC_BASE_PATH=""
export NEXT_PUBLIC_APP_SHELL="app"
export NEXT_PUBLIC_INVITE_BASE="${NEXT_PUBLIC_INVITE_BASE:-https://theraghavraman.github.io/riya/play/online/}"
# GPL: the About page must link the exact source of everything inside the app.
: "${NEXT_PUBLIC_PROJECT_SOURCE_URL:?Set NEXT_PUBLIC_PROJECT_SOURCE_URL to the source archive of this commit}"
: "${NEXT_PUBLIC_ENGINE_SOURCE_URL:?Set NEXT_PUBLIC_ENGINE_SOURCE_URL (see SOURCE_PUBLICATION.md)}"
: "${NEXT_PUBLIC_VARIANT_SOURCE_URL:?Set NEXT_PUBLIC_VARIANT_SOURCE_URL (see SOURCE_PUBLICATION.md)}"
unset NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_P2P_TEST_RELAY

npm run build
rm -rf packaging/app
cp -R out packaging/app
# The website's offline worker and search-engine files have no use inside an app.
rm -f packaging/app/sw.js packaging/app/robots.txt packaging/app/sitemap.xml
echo "App files: $(du -sh packaging/app | cut -f1) in packaging/app"
