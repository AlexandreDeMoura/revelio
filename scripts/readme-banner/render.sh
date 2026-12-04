#!/usr/bin/env bash
# Renders banner.html to docs/images/hero.png (1920×840), the banner at the top of the README.
# Needs macOS (for the New York font) and a Chromium: set CHROME, or install one with `npx playwright install chromium`.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:-$here/../../docs/images/hero.png}"
chrome="${CHROME:-$(ls -d "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell 2>/dev/null | tail -1)}"
if [ -z "$chrome" ]; then echo "No Chromium found. Set CHROME to its path." >&2; exit 1; fi
"$chrome" --headless --hide-scrollbars --force-device-scale-factor=1 --allow-file-access-from-files \
  --window-size=1920,840 --screenshot="$out" "file://$here/banner.html" 2>/dev/null
echo "Wrote $out"
