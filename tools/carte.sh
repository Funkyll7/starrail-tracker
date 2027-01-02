#!/bin/bash
# Interroge la carte graphify du dépôt, à jour à chaque appel (sans modèle, une dizaine de secondes si le code a changé).
#   bash tools/carte.sh "question"            lignes du code et des documents liées à la question
#   bash tools/carte.sh section "titre"       autre commande graphify : section, explain, path
# La carte reste dans graphify-out/ (hors du dépôt). Si l'outil ne s'installe pas : un message, jamais d'échec.
cd "$(dirname "$0")/.." || exit 0
g() { uvx -q --from graphifyy==0.9.140 graphify "$@"; }
indisponible() { echo "Carte indisponible ($1) : chercher avec grep." >&2; exit 0; }
g --help >/dev/null 2>&1 || indisponible "installation de graphify impossible"
etat=$( (git rev-parse HEAD; git diff HEAD; git ls-files -o --exclude-standard) | sha256sum)
if [ "$etat" != "$(cat graphify-out/.etat 2>/dev/null)" ]; then
  g update . >/tmp/carte.log 2>&1 && [ -s graphify-out/graph.json ] || indisponible "voir /tmp/carte.log"
  echo "$etat" > graphify-out/.etat
fi
case "$1" in
  "") echo "Carte à jour." ;;
  section|explain|path) g "$@" ;;
  *) g query "$@" ;;
esac
exit 0
