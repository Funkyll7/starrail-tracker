# Page Pulls : reprise (en pause le 2026-12-31, règle « 2 travaux à la fois »)

## Fait
- `assets/js/domain/avenir.js` (banc d'essai, classement), `chercherPulls` dans `calcul.js`, `avec` dans `sim/worker.js`.
- `assets/js/ui/pulls.js`, CSS, menu (ordinateur) et tuile dans Infos du jeu (téléphone), `data/bannieres.json` (sources dedans).
- `sim/reference.js` et `domain/roles.js` : sortis de `tools/tierlist/` (même résultat vérifié que la version de la branche `claude/project-thread-gqptrf`, S5 compris).
- Essai Node : `tools/mesure/pulls.mjs`.

## Reste
1. Fusionner `main` (bêta 5.0 : 1601 `luminescence`, 1602 `apatris`, 8011 `mcfinalite` ; `persosBeta()`, `estBeta()` de `domain/beta.js`). Leur équipement a un cône signature et 26 améliorations : le ramener à la même règle que les autres avant de les classer, et marquer leur gain « provisoire » (formule de contre-rupture approchée).
2. Vérifier pourquoi aucun personnage ne gagne en Pure fiction (compte déjà au maximum, ou défaut).
3. Personnage à 0 qui aide quand même un attaquant : le dire (`pourquoi`).
4. Aller au bout d'un calcul dans le navigateur (45 s = 14 % sur 4 cœurs, page visible), relever la durée, regarder les écrans (téléphone, ordinateur, anglais).
5. Traductions `data/en/ui.json`, tests (`repartir`, `classer`, `rollsDuCompte`, bannières), `modulepreload`, version, PROJET.md, bilan au coordinateur, mise en ligne.

## Résultats de l'essai (data/compte.json, 37 absents, E0, cône accessible, 20 améliorations)
Colonnes : gain après le tri, après le réglage, sur combats neufs (± erreur type), attaquants aidés. Les absents non listés sont à 0.
```
chaos base 1656 combats 59680 ms 35.3 ms/combat persos 58 absents 37
chaos tri 3022 combats 77665 ms
chaos fin 8901 combats 204053 ms
chaos avw              16.4 16.6 14.0 ±1.5 hysilens 57, aha 30, silverwolflv999 30
chaos sparxie          8.7 8.7 7.7 ±0.7 hysilens 57, aha 16, silverwolflv999 16
chaos robinest         20.7 20.7 6.7 ±0.8 hysilens 47, blackswan 36, kafka 36, aha 13
chaos ashveil          3.3 5.4 6.1 ±1.1 aha 10, silverwolflv999 10, hysilens 8
chaos huohuo           4.0 4.2 4.3 ±1.6 hysilens 41, blackswan 10, kafka 10
chaos mcelation        5.2 6.4 3.1 ±1.8 hysilens 56, aha 14, silverwolflv999 14
chaos perle            2.6 1.6 1.1 ±1.5 hysilens 34, kafka 30, blackswan 6
chaos sparkle          2.3 2.4 0.3 ±1.4 aha 5, silverwolflv999 5
chaos hyacine          2.5 0.2 -1.4 ±1.5 hysilens 31
fiction base 1261 combats 78453 ms 61.2 ms/combat persos 58 absents 37
fiction tri 3108 combats 174395 ms
fiction fin 6782 combats 299907 ms
ombre base 1087 combats 218579 ms 199.9 ms/combat persos 58 absents 37
ombre tri 3084 combats 183583 ms
ombre fin 7676 combats 336309 ms
ombre avw              27.5 29.8 27.7 ±1.3 hysilens 47, aha 45, silverwolflv999 45, danhengpermansorterrae 20
ombre sparxie          21.8 20.0 15.0 ±0.9 hysilens 65, aha 33, silverwolflv999 33, danhengpermansorterrae 32
ombre perle            18.0 15.6 12.8 ±1.5 hysilens 49, aha 36, silverwolflv999 36
ombre himekonova       0.0 11.3 10.0 ±5.5 
ombre lingsha          0.0 0.9 1.6 ±1.1 hysilens 51
arbitrage base 1965 combats 70193 ms 34.5 ms/combat persos 58 absents 37
arbitrage tri 4552 combats 100680 ms
arbitrage fin 11457 combats 247123 ms
arbitrage perle            13.8 14.1 12.9 ±0.6 aha 34, silverwolflv999 34, hysilens 34, danhengpermansorterrae 34
arbitrage huohuo           4.5 3.8 5.6 ±0.6 hysilens 40, danhengpermansorterrae 26, aha 11, silverwolflv999 11
```
