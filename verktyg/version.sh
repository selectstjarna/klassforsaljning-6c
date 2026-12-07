#!/bin/sh
# Körs av Netlify före varje publicering (se netlify.toml). Skriver versionen som visas
# i sidfoten och på adminsidan: grenens namn, de första tecknen i commiten och byggtiden.
set -e
COMMIT=$(printf '%s' "${COMMIT_REF:-$(git rev-parse HEAD 2>/dev/null || echo okand)}" | cut -c1-7)
GREN="${BRANCH:-$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo okand)}"
TID=$(TZ=Europe/Stockholm date '+%Y-%m-%d %H:%M')
cat > web/js/version.js <<JS
// Skrivs av verktyg/version.sh när Netlify bygger sidan. Lokalt står det "lokal".
export const VERSION = { commit: "$COMMIT", gren: "$GREN", byggd: "$TID" };
JS
echo "Version: $GREN $COMMIT $TID"
