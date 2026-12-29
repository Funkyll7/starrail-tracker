# Passation — Layrical (29/12/2026, soir)

Réponds en français, court. Lis `CLAUDE.md` (ses règles priment), puis ce fichier. `docs/passation-2026-12-29.md` garde le détail des fonds (ce que veut le joueur, ce qui est refusé, étapes 1 à 5) : lis sa partie 2. Ne relis pas les anciennes conversations.

## 1. État
- **En ligne** (`main`) : 1.206.0. Rien n'a été publié ce soir.
- **Branche à reprendre** : `claude/dazzling-sagan-2wqhvk` (contient tout `claude/busy-faraday-e5m4s4`).

```bash
git fetch origin claude/dazzling-sagan-2wqhvk && git checkout claude/dazzling-sagan-2wqhvk
```

- **Outils** : Exa, Google Drive et Supabase connectés. graphify et ponytail s'installent au démarrage (script de l'environnement « Default », approuvé par le joueur) : vérifier `graphify --version` et `claude plugin list`, et lui dire si `/ponytail` marche. GitHub : `gh` fonctionne ; l'erreur du plugin GitHub est sans effet.
- **À redemander au joueur** (jamais dans le dépôt) : l'export de son compte (`compte_3.json`), le zip graphify, et les trois `fonds-depart-*.zip` s'il les a.

## 2. Fonds des personnages
**Aucun fond terminé.** Les 101 images de départ (affiche posée, partie gardée, décor à dessiner) sont faites ; le dessin venait de commencer.

Deux façons de reprendre, même résultat :
- sans les zips : la commande refait tout (images de départ en environ 25 min) ;
- avec les zips : les décompresser dans un même dossier `fonds-depart`, puis, après la création de l'environnement Python par le script, `python tools/fonds_persos/restaurer.py <fonds-depart> <travail>`. Le script saute les personnages qui ont déjà leur image de départ. Il faut Pillow pour `restaurer.py`.

```bash
bash tools/fonds_persos/reprendre.sh <dossier de travail>
```

En arrière-plan, limite de 2 h par commande : la relancer, elle reprend. Le dessin prend environ 4 h.

**À corriger AVANT de dessiner** (contrôle à l'œil de la partie gardée, planches `garde-0.jpg` et `garde-1.jpg` ; ce qui est gardé restera tel quel dans le fond final) :
- nom, logo ou lettres gardés : 1001 (et visage gris), 1108, 1109 (et silhouette grise), 1201, 1202, 1504 (croissant en haut à gauche) ;
- personnage pâle gardé sur le côté : 1013 (à droite) ; petit reste à gauche : 1106 ;
- bord carré ou bloc gardé à côté du personnage : 1314, 1402, 1502, 1507, 1509, et à vérifier 1505, 1307, 1401 ;
- 1101 : toute l'image est gardée, c'est voulu (image fournie par le joueur).
Corriger dans `depart.py` (`BOITE`, `SEUL`) ou `lot.py` (`D`), effacer `dep/<id>*`, relancer. Les autres sont bonnes à ce stade ; revoir chaque image une fois dessinée.

**Modèle validé** : Cipher (décor net jusqu'aux bords). Le joueur a aussi des captures de Phaénon, Hysilens et Achéron. Ne publier aucun fond sans son accord explicite.

## 3. Simulateur : choix de l'auto-combat (codé, NON publié)
- `puissanceIA` dans `battle.js` : VIT/100 × ATQ × (1 + TC × DC), source wiki Auto-Battle, note 1 (relue avec Exa). Remplace la puissance égale et l'ordre écrit à la main dans `tirePorteur`, `sundayTarget`, `bronyaCible`, `perleCanon`. Détails et témoignages : `docs/exa-regles.md`.
- Tous les records rejoués avant et après (200 combats, `COMPTE=… N=200 node tools/mesure/reels.mjs`) : aucun ne recule. Médianes : Chaos 1037 dernier étage 18 → 15 cycles (réel 11, 3 % des combats dans les deux cas) ; l'autre record du même étage 5 → 4 (réel 6) ; Ombre 3023 nœud 3, 3 710 → 3 753 (réel 3 802, 7,5 % → 10 %).
- `npm test` : 0 échec.
- **Toujours rares** : 3 860 (0,5 %), 29 680 en Fiction (0,5 %), 2 722 (2 %), 27 320 en Fiction (2,5 %), Chaos 11 cycles (3 %). 3 816 (Phaénon, Robin) dépasse le maximum en auto (3 808) : remesurer avec `MAIN=1` (joués à la main) avant de conclure.
- Reste incertain : valeur de départ de l'étiquette DamageCarry (`ReadInfo None`) ; piste de la Voie. `perleCanon` : la part de puissance « InTeamRatio » est lue d'après son nom.

**À faire** : `MAIN=1` ; fiches de revue (Hoolay `203401401-404`, Super idole `5014010…` ; Karma `203501201-204` dit à tort « porteur comptant double » : le jeu choisit un allié SANS étiquette, BattleEvent 20023, déjà joué ainsi) avec leur traduction ; version 1.208.0 ; garde-fou indépendant. **Attention** : la 1.207.0 (fonds) est sur la même branche avec les images floues refusées. Pour publier le simulateur avant les fonds, il faut l'en séparer.

## 4. Ensuite
Partie 3 de `docs/passation-2026-12-29.md` : autres règles jaunes (Marée noire, dé, Points, Immortel), 7 vidéos (tableau « Layrical - 7 vidéos à filmer » dans le Drive), records rares, tests manquants, extension.

Fichiers du jeu : `git clone --depth 1 --filter=blob:none --no-checkout https://github.com/DimbreathBot/turnbasedgamedata /home/user/dimbreathbot/turnbasedgamedata`, puis `git config gc.auto 0` et `git show HEAD:<chemin>`. Éviter `git grep` sur tout le dépôt : trop lent.
