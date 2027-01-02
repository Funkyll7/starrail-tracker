# Passation — Layrical (2027-01-01, version 1.268.0)

La nouvelle conversation repart de ce fichier et de `CLAUDE.md`, sans relire les anciennes. Le détail de chaque version est dans `PROJET.md` : chercher avec `bash tools/carte.sh "question"`, ne pas tout lire.

## 1. Objectifs (choix de Funkyll, 2027-01-01)
Deux seulement. Le reste est fini ou en entretien.

### A. Kits et multiplicateurs exacts de la bêta 5.0
Chercher avec Exa (et l'API Gemini s'il donne un accès), prouver, puis remplacer les valeurs supposées. Personnages : Luciole • Luminescence (1601), Apatris (1602), Pionnier de la Finalité (8011 / 8012).

| À trouver | Ce que joue le simulateur | Où |
|---|---|---|
| Formule des DGT de contre-rupture | base 1 600 au niveau 80 (table de la bêta, 1.268.1) × robustesse retirée / 10 × % de la capacité, avec CRIT ; reste à comparer à une vidéo ; rupture extrême convertie non prouvée | `kits-beta.js` |
| Contre-robustesse pleine | base 1 600 × (0,5 + robustesse max entière / 40), infligée par Luciole ; aussi à chaque Rupture (fiche de Clockwork Princess, une seule source) | `kits-beta.js` |
| Zones de bonus (« base augmentée », « DGT de contretemps », « amplification finale ») | trois zones séparées, confirmées par les images de formule de Seele Leaks (fuite, 4.8.51 v1) | `kits-beta.js` |
| Meneur avec deux personnages de la Finalité ; départ du Chœur en auto | le plus à gauche mène (même fiche) ; départ dès 1 000 points | `kits-beta.js` |
| Cônes 21063 et 21067, ensemble 332 | non simulés | `beta-donnees.js` |
| Niveaux de compétence | toujours au maximum | `kits-beta.js` |
| Changements 5.0 de Luocha, Lingsha, Le Fossoyeur, Rappa | non repris | `battle.js` |
| DGT des ennemis et boss de la bêta | 13 attaques reprises d'un ennemi identique de la 4.8, les autres à la médiane d'attaques comparables | `tools/beta/ennemis.py` |
| États spéciaux des ennemis (invocations, VIT de Sam en Combustion, Étourdissement, pertes d'énergie et de PC, « Forte », « Aimanté », cadence de la « Liesse ») | non simulés | `tools/beta/ennemis.py` |
| Noms français, dates du Chaos 1039 | supposés | `tools/beta/textes_persos.py`, `data/beta/` |

- **Déjà sûrs dans la limite de la bêta** : les pourcentages des capacités, traces, eidolons et cônes viennent des données de la bêta (`static.nanoka.cc`, `hsr.gachabase.net`), lues par `tools/beta/extraire.py`. Ils peuvent changer d'une version de la bêta à l'autre : commencer par relire la source et comparer.
- **Déjà fouillé sans succès pour les DGT des ennemis** (1.246.0) : gachabase, nanoka (4.8.52), FortOfFans/HSRMaps, dépôt des données du jeu (4.8.0), Telegram, forums. Refaire seulement si une version plus récente est sortie.
- **Règle de preuve** : un chiffre n'entre dans le code qu'avec une adresse lue. Une réponse de Gemini n'est jamais une preuve : elle sert à trouver des pages, qu'il faut ouvrir. Deux sources qui se copient n'en font qu'une. Sans preuve, la fiche reste « approche ».
- **Gemini** : aucune clé dans l'environnement au 2027-01-01. Ne jamais la demander dans la discussion : `request_credential` (hôte `generativelanguage.googleapis.com`, en-tête `x-goog-api-key`), Funkyll la saisit lui-même. Vérifier que l'usage reste gratuit, sinon lui demander. Exa marche sans rien faire.
- À la sortie de la 5.0 : reprendre les vraies valeurs (`tools/extraire_modes.py`), retirer les lignes marquées « beta ».

### B. Ce qui est ouvert
1. **Tier list** : recalcul avec la règle des équipes tombées (1.259.0), et points en Pure fiction et chez les Fantômes. Branche `claude/project-thread-gqptrf`, 27 commits d'avance, encore active le 2027-01-01 à 19 h 56 UTC (4.8, 4.7 et 4.6 enregistrées ; la 4.5 reste à voir). **Ne pas y toucher ni refaire le calcul** : demander à Funkyll si l'autre conversation est finie. La tier list en ligne suit encore l'ancienne règle.
2. **27 règles « approche »** (6 967 exactes). 22 tiennent à une seule donnée absente des fichiers : la valeur de départ de l'étiquette DamageCarry (Hoolay, Super idole, allié visé par 12 soutiens). Les autres : 1313 (Sunday : allié visé, dernier PC), 1015 et 1508 (rang d'attaquant), 1314 (agent). Ce qui prouverait chacune et les pistes déjà lues : commit `03b7b8cd`, branche `claude/project-thread-1kxupd`, **pas dans main** (`git show 03b7b8cd`).
3. **Chaos 1036, nœud supplémentaire, avec Phaénon et Robin à la main** : 10 cycles simulés pour 7 réels, mesuré le 2026-12-25, à remesurer avant tout. Piste : attendre les bonus de Sunday et de Robin avant l'ultime de Phaénon, non codé.
4. **Records encore rares** à la dernière mesure connue de la conversation précédente : Ombre 3 860, Ombre 2 722, et un combat en 11 cycles. À remesurer : le moteur a beaucoup changé (1.223.0 à 1.268.0).
5. **Affiches** : 1001, 1004, 1101, 1104, 1106, 1108 seulement en chinois ; aucune pour Natasha et les Pionniers Destruction, Préservation, Harmonie.
6. **Confidentialité** : le compte de Funkyll est retiré du dépôt (1.247.0), mais reste lisible dans l'historique git public. Réécrire l'historique est irréversible et casse les autres branches : seulement avec son accord explicite.
7. **Tier list, rangs inexpliqués** (« ? ») : Luciole, Achéron, Ruan Mei, Mars 7 (Chasse), plus bas que l'avis des joueurs.
8. **Jamais vérifié en vrai** : durées comptées au début du tour (1.245.1) sur une vidéo.

## 2. État
- En ligne : 1.268.0, `main` = `ca4ef504`. Facteur 1 partout dans `calage.json`.
- Carte graphify de cette version : `docs/carte-graphify.zip` (à ouvrir hors ligne : `graph.html`). Elle ne se met pas à jour ; dans le dépôt, `bash tools/carte.sh` donne toujours la carte du code actuel.
- Plusieurs conversations publient en même temps : `git fetch` avant chaque travail et avant chaque publication, vérifier le numéro de version.
- Les six suites de tests passent sur la 1.268.0 (relancées le 2027-01-01). Lancer les `tools/test_*.mjs` en parallèle : bien plus rapide que `npm test`.
- Les branches `project-thread-ihox75` et `sj037b` semblent dépassées : leurs commits de même titre sont dans `main`.

## 3. Fichiers à connaître
- Moteur : `assets/js/domain/sim/battle.js` (22 000 lignes), `modes.js`, `worker.js`, `reference.js` ; recherche d'équipes `domain/calcul.js`.
- Bêta : `domain/beta.js`, `beta-donnees.js` (généré), `sim/kits-beta.js`, `data/beta/`, `tools/beta/`, `tools/test_beta.mjs`.
- Tier list : `ui/tierlist.js`, `tools/tierlist/`. Pulls : `domain/avenir.js`, `ui/pulls.js`, `data/bannieres.json` (`suite` à changer à chaque version). Notes : `domain/note.js`, `ui/note.js`, `epreuve.js`. Classement : `ui/classement.js`, `supabase/classement*.sql`.
- Recherches déjà faites : `docs/exa-regles.md`. Textes officiels des kits : `docs/regles/`.
- Vrais comptes : jamais dans le dépôt. `prive/` (ignoré par git) est vide dans une nouvelle session : Funkyll joint son export. Ceux de ses deux amis sont à redemander.

## 4. Fait depuis la 1.207.0
Page Compte et extension 1.3.1, thèmes, écran de chargement, Voies lues en arrière-plan, règles jaunes passées de dizaines à 27, tier list par mode et par version, page Pulls, notes de E à SSS avec ouverture de cartes, classement entre joueurs, bêta 5.0, affiches officielles entières (elles remplacent les décors redessinés), sons, images à la bonne taille, moteur sans hasard caché.

## 5. À ne pas refaire
- Étiquette DamageCarry : `GridFightRoleAutoWeight.json` ne vaut que pour la Guerre des devises ; les copies des fichiers du jeu sur GitHub et GitLab n'ont pas la valeur (liste dans `03b7b8cd`).
- Ne pas mesurer un record très rare avec 200 combats : l'Arbitre III 1103 en 5 cycles demande 4 000 combats (0,2 à 0,3 %).
- Chevalier d'argent : vitesse ×1,15 ou ×1,3 sans effet ; saignement, plafond de Hysilens et bénédiction déjà vérifiés.
- Hoolay : l'avance de 0,77 du wiki n'existe pas dans les fichiers. Hash 696029444 : c'est la fonction `max`.
- `rmc` est le Pionnier Souvenir, pas Ruan Mei (`ruanmei`).
- Fonds : flou, miroir, dégradé, Canva et Weave refusés par Funkyll.
- Sites refusés par les outils (homdgcat.wiki, lecture directe de Fandom) : ne pas contourner.

## 6. Ordre conseillé
1. Lire `CLAUDE.md`, puis `git fetch`.
2. Demander l'export du compte et si la conversation de la tier list est finie.
3. Objectif A : relire la source de la bêta (version, changements), puis formule de contre-rupture, puis cônes et ensemble manquants, puis les ennemis.
4. Objectif B, dans l'ordre de la liste.
Un seul sous-agent à la fois. Le garde-fou passe avant chaque publication ; Funkyll valide tout changement visuel.
