# Passation — Layrical (2026-12-26, version 1.191.0)

La nouvelle session repart de CE fichier et de `CLAUDE.md`, sans relire l'ancienne conversation.

## 1. Objectif
Simulateur des modes de fin de jeu ≈ jeu réel, **sans multiplicateur**. Chaque record du joueur est un plancher. Règles permanentes : `CLAUDE.md`.

## 2. État actuel
- 1.191.0 en ligne (`main`), tests à 0 échec. Tous les facteurs `parMode` valent 1.
- Records refusés, rarement atteints et défaites trop fréquentes : `CLAUDE.md`, « État du simulateur ».
- Mise en ligne seulement après accord du joueur, à chaque version : montrer d'abord, puis demander.
- Pas d'autonomie : faire la tâche demandée, puis s'arrêter.

## 3. Fichiers à connaître
- `assets/js/domain/sim/battle.js` (moteur), `ennemis-propres.js`, `modes.js`, `profils.js`.
- `data/modes/calage.json` : `runsReelles` (combats filmés) et `historique` (mesures).
- `tools/mesure/reels.mjs` : rejoue tous les records d'un export (`COMPTE=… MAIN=1 N=200`). Donne médiane, 80 % des combats, pire, meilleur et part au moins aussi bonne. Lancer les modes en parallèle (`ombre`, `chaos`, `fiction`, `arbitrage`).
- Exports du compte et vidéos : jamais dans le dépôt, qui est public.

## 4. Derniers changements
- 1.190.0 : compteur d'IA à jour avant les actions du tour ; soin de l'Ivresse de Gallagher sur un coup fatal.
- 1.191.0 : Fondation copiée par Cérydra sans Fléau consommé ; Fléaux gardés entre deux transformations ; Calamité sans les ennemis non ciblables ; ordre d'action gardé par l'ultime de Robin ; Râle d'agonie réservé au Guide.

## 5. Leçons (ne pas refaire)
- Comparer une vidéo image par image (compteurs, charges, barre d'action) trouve plus d'erreurs que comparer les scores.
- Un modificateur défini dans les fichiers n'est pas forcément posé par le jeu : chercher où il est posé.
- `rmc` (Pionnier Souvenir) ≠ `ruanmei` ; `sw999` = `silverwolflv999` (`tools/mesure/compte.mjs` fait le lien).
- Le record 3 816 rangé sous 30223 date de la saison 3021 : le rejouer contre le boss de cette saison.
- Ne pas relancer `tools/generer_bestiaire.mjs` ni `fiches_jamais.py --ecrire`.

## 6. Prochaines étapes (quand le joueur le demande)
1. Vidéo du record 3 849 (saison terminée le 28/12/2026 à 4 h) : trouver la cause de l'écart.
2. Chaos 12 stellaire : nœud 1 avec Phaénon à la main (vidéo attendue), défaites des nœuds 2 et 3.
3. Fiction pure 2028, nœuds 1 et 2 ; Ombre 3023 à partir du 28/12/2026.
4. Fiches « approche » restantes (24 dans `data/reference/revue/`).
5. Site : quelques phrases françaises en anglais, « La Grande Herta » qui déborde sur téléphone.
6. À la toute fin : autres comptes, tableau des meilleures équipes, test avec deux garde-fous, liste des bugs avant/après.
