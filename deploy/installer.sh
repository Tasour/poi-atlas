#!/usr/bin/env bash
# Installe le poste de pilotage : service utilisateur + raccourci Omarchy.
set -euo pipefail

PROJET="${1:-$HOME/Projects/poi-atlas}"
UNITE="$HOME/.config/systemd/user/poi-atlas.service"

mkdir -p "$(dirname "$UNITE")"
sed "s|%h/Projects/poi-atlas|$PROJET|" "$PROJET/deploy/poi-atlas.service" > "$UNITE"

systemctl --user daemon-reload
systemctl --user enable --now poi-atlas.service

# le raccourci pointe sur l'application locale, pas sur le site publié
if command -v omarchy >/dev/null; then
  omarchy webapp remove "poi-atlas" >/dev/null 2>&1 || true
  omarchy webapp install "poi-atlas" "http://127.0.0.1:4173/app/console/" \
    "$PROJET/app/icon-192.png" >/dev/null
fi

echo "poste de pilotage : http://127.0.0.1:4173/app/console/"
echo "service : systemctl --user status poi-atlas"
