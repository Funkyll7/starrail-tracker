# PROJET.md — carte du projet FunkyllRail

> **À tenir à jour.** Toute modification qui change un fichier, une donnée ou une
> décision listée ici met ce document à jour dans le même commit.

## 1. En une phrase

Un site statique (GitHub Pages, modules ES, aucun build) qui garde le compte
Honkai: Star Rail (navigateur et compte en ligne, jamais dans le dépôt), simule le Nœud 2 de l'Ombre
apocalyptique 4.7 et dit quelles sous-stats farmer pour atteindre un score.

## 2. Arborescence

```
index.html                  coquille ; la liste `modulepreload` sert AUSSI au pré-cache de sw.js
manifest.webmanifest        PWA (installable)
sw.js                       cache hors ligne : réseau d'abord pour html/js/css/json ; attend SKIP_WAITING (§7 bis)
version.json                version en ligne + nouveautés (jamais mis en cache)
assets/css/style.css        toute la mise en forme (thème sombre or / bleu nuit)
assets/img/                 favicon.svg, icônes PNG (générées par PIL, cf. §8)
assets/js/
  config.js                 dépôt, clés localStorage, UID par défaut, URL Mihomo, boss
  main.js                   démarrage, menu du haut (Accueil, Personnages, Base, Réglages), pages des modes, lien compte ↔ synchro
  core/dom.js               h() / remplir() / dialogue / toast / formats FR
  core/maj.js               mises à jour du site : version.json + service worker en attente
  ui/maj.js                 bandeau « Mettre à jour », fenêtre des nouveautés, mot d'accueil
  domain/
    compte.js               modèle du compte + FUSION (cf. §4)
    sync.js                 écriture GitHub (Contents API), import via Actions
    mihomo.js               import UID : appel, lecture du JSON, fusion avec l'existant
    calcul.js               promesses vers le Web Worker (repli fil principal)
    sim/
      battle.js             LE SIMULATEUR (portage de tools/battle.py) + effets de sets/cônes
      profils.js            perso → stats du simulateur ; ÉQUIPEMENT HYPOTHÉTIQUE (cf. §5 bis)
      sets.js               catalogue des sets (4p, types 2p, planaires) et de leurs effets
      catalogue-cones.js    cônes Souvenir / Harmonie / Abondance aux effets VÉRIFIÉS
      kits-auto.js          GÉNÉRÉ : kit générique de chacun des 101 persos du jeu (cf. §5 ter)
      eidolons-jeu.js       GÉNÉRÉ : niveaux relevés par E3/E5 + effets chiffrés des E1/2/4/6 (cf. §5 quater)
      eidolons.js           nv() (paramètre au niveau atteint), E(), effets génériques, couverture
      palier.js             optimiseur « quels rolls pour tel score »
      optimiseur.js         « tout essayer » : cônes possédés → sets → rolls
      recherche.js          « Top 3 » : toutes les équipes du compte × bonus, puis équipement
      worker.js             exécute battle/palier/optimiseur hors du fil principal
  ui/
    commun.js               éléments, bonus, badges, champs, histogramme, barre de progression
    accueil.js              accueil (3 modes + Arbitrage d'anomalie en « boss final ») et page de chaque mode
    personnages.js          onglet Personnages (persos / cônes) et fiche plein écran façon jeu
    persos.js               blocs réutilisés : import UID, cônes possédés, saisie du panneau, reliques, traces
    equipes.js              Fantômes de l'apocalypse > Équipes (simulation, comparaison, combat détaillé)
    runs.js                 Fantômes de l'apocalypse > Runs (bilan, comparaison au simulateur)
    palier.js               Fantômes de l'apocalypse > Palier (optimiseur, liste de farm)
    top3.js                 Fantômes de l'apocalypse > Top 3 (les 3 meilleures possibilités du compte)
    reglages.js             onglet Réglages (jeton, sauvegardes, calage)
data/
  boss/as-4.7-noeud2.json   mécaniques, ensemble calé
  reference/                GÉNÉRÉ par tools/extraire_donnees.py (données du jeu 4.7, en français) :
    persos.json             101 persos : base niv. 80, compétences (texte + valeurs), traces, eidolons
    cones.json              174 cônes : base niv. 80, passif S1→S5, bonus de stats
    sets.json               64 sets : textes 2p/4p, bonus de stats
prive/                      vrais comptes et vrais records, ignoré par git (facultatif, lu par les tests)
tools/
  extraire_donnees.py       données du jeu (StarRailRes) → data/reference/ + kits-auto.js + eidolons-jeu.js
  battle.py                 ANCIENNE référence Python (figée au 2026-11-29 ; le JS fait foi depuis)
  calibrate.py              calage (H, K, Hh) sur les runs réelles (référence Python)
  calibrate.mjs             recalage en JS, en simulant COMME LE SITE (stats et sets du compte)
  test_sim.mjs              le JS retombe-t-il sur les runs réelles ?
  test_domaine.mjs          import Mihomo, fusion, Poétesse, rolls
package.json                uniquement `"type": "module"` pour Node (tests) — pas de dépendance
```

## 3. Conventions

- **Français** partout : interface, commentaires, messages de commit écrits par le site.
- **Aucune dépendance, aucun build.** Un fichier modifié + `git push` = en ligne.
- Tout texte venu de l'extérieur (API, notes) passe par `textContent` (`h()`), jamais `innerHTML`.
- `remplir(el, …)` plutôt que `el.append(…)` quand un enfant peut être `null` : `append(null)` écrit « null ».
- Unités : le **compte** stocke ce que le jeu affiche (51,5 pour 51,5 %) ; le **simulateur**
  travaille en fractions (0,515). La conversion est dans `domain/sim/profils.js`, nulle part ailleurs.

## 4. Données : le compte (format de l'export du site)

```jsonc
{
  "version": 1, "maj": "ISO", "source": "site starrail-tracker",
  "joueur": { "uid", "pseudo", "niveau", "maj" },
  "personnages": {            // clé = kit du simulateur s'il existe, sinon nom normalisé
    "castorice": {
      "id", "gameId", "nom", "kit", "kitForce", "element", "voie", "rarete", "niveau", "eidolon",
      "cone": { "nom", "id" (catalogue, si reconnu), "s", "niveau" },
      "sets": [{ "nom", "n" }],
      "stats": { "hp", "atk", "def", "spd", "cr", "cd", "dmg", "brk", "err", "ehr", "res" },
      "base": { "hp", "atk", "def", "spd" },          // perso + cône, pour convertir les %
      "reliques": [{ "slot": 1-6, "nom", "set", "niveau", "main": { "k", "v" }, "subs": [{ "k", "v", "n" }] }],
      "source": "uid | manuel | captures | liste | uid+manuel", "importeLe", "notes", "maj"
    }
  },
  "equipes": [{ "id", "nom", "mode", "noeud", "membres": [ids], "buff": "force|innervation|momentum", "notes", "maj" }],
  "runs":    [{ "id", "date", "mode", "noeud", "equipe", "membres", "buff", "score", "av", "p1", "notes", "maj" }],
  "palier":  { "objectifTotal", "scoreNoeud1", "confiance", "equipe", "maj" },
  "cones":   [{ "id": "<id du catalogue>", "s": 1-5, "n": exemplaires }],   // cônes POSSÉDÉS
  "conesMaj": "ISO"                                                           // la liste se fusionne en bloc
}
```

Clés de sous-stats : `hp hp_pct atk atk_pct def def_pct spd cr cd brk ehr res err heal dmg_<élément>`.

**Fusion** (`compte.js › fusionner`) : entité par entité (un perso, une équipe, une run,
le joueur, le palier), la date `maj` la plus récente gagne. Une suppression écrit une
pierre tombale `{ id, supprime: true, maj }` — sans elle, l'autre appareil
réintroduirait l'entité. Le site relit toujours le dépôt avant sa première écriture
et refusionne en cas de conflit 409/422.

## 5. Le simulateur

- `battle.js` est un **portage fidèle** de `tools/battle.py`. **Toute modification de
  logique se fait des deux côtés**, puis `node tools/test_sim.mjs`.
- Inconnues du boss calées sur les runs réelles (`calage.ensemble` du JSON du boss) :
  `H` (PV effectifs par phase), `K` (cumuls de bulle retirés par attaque), `Hh` (soin du
  Parfum). On simule les trois jeux et on regroupe : la dispersion entre eux fait partie
  de l'incertitude affichée.
- Score : `4000 − AV` si le boss tombe (deux phases), sinon `2000 × avancement`.
- Bonus conditionnels ajoutés par `profils.js` : Poétesse 4p (+32 % CRIT sous 95 VIT,
  +20 % sous 110), cône de Tribbie « Ça n'arrête pas de danser ! » (avance 14 + 2×S %),
  Acheron +18 % CRIT (repris du calage Python).
- Ajouter un perso : un kit dans `battle.js` (`make/turn/ult`) + ses valeurs par défaut
  dans `DEFAUTS`, le même kit dans `battle.py`, son nom et son id de jeu dans
  `profils.js`, ses sous-stats utiles dans `palier.js › UTILES`.

### Vérification (2026-11-29, après eidolons)

| Run réelle | AV réel | Simulé (médiane, p10–p90) |
| --- | --- | --- |
| Castorice / Pionnier / Tribbie / Luocha, Force | 1255 (record) | 1393 (1104–1556) |
| Castorice / Sunday / Pionnier / Luocha, Force | 1632 | 1564 (1324–1765) |
| Castorice / Pionnier / Tribbie / Luocha, Innervation | 1385 | 1394 (1176–1553) |

Recalage du 29/11 au soir (Mem en vraie unité + effets complets des sets) : ensemble
d'origine × (PV 3,5 ; bulle 2,25), erreur 121 (`tools/calibrate.mjs`).

Python et JS donnent les mêmes médianes à quelques AV près (seul le générateur
aléatoire diffère).

## 5 bis. Équipement hypothétique : le principe « delta »

Constat du 2026-11-29 : en ajoutant au modèle les effets de sets que le panneau
n'affiche pas (Demeure des os +28 % DGT CRIT, Héros 4p +6 % VIT…), l'ajustement aux
runs réelles se dégradait fortement (erreur 33 → 113 même après recalage). Le +6 %
VIT du Héros sur le Pionnier fait à lui seul −180 AV pour une équipe et +120 pour
l'autre : effet de seuil sur l'ordre des tours.

**Révisé le 2026-11-29 (soir) : effets COMPLETS.** Avec Mem en vraie unité, l'aggro et
les kits exacts, le recalage tient avec tous les effets d'équipement simulés (erreur 121,
cf. §5). C'était nécessaire : les équipes hors calage (Kafka, Cygne noir, Hysilens…)
perdaient sinon leurs effets de sets (Prisonnier, Rives enivrantes, Entreprise…).
Aujourd'hui `statsPourSim` simule les effets de l'équipement porté ; une hypothèse
remplace simplement l'équipement (stats du panneau recalculées comme ci-dessous).
Ce qui suit décrit l'ancien principe (gardé pour l'historique et pour les stats).

Ancienne décision : le modèle reste calé sur l'équipement RÉEL, et tout changement est simulé
comme une DIFFÉRENCE (`profils.js › equipementHypothetique` + `statsPourSim(…, hypo)`) :
- stats du panneau recalculées : base du cône (ΔPV/ATQ/DÉF de base × (1 + % totaux)),
  % des sets et du cône retirés pour l'ancien, ajoutés pour le nouveau ;
- effets non affichés : `effets(nouveau) − effets(ancien)`, sommés par type. Avec
  l'équipement actuel, tout s'annule : on retombe EXACTEMENT sur le modèle calé
  (testé dans `test_domaine.mjs`).
- Effets « directs », déjà dans le modèle calé : Poétesse 4p, Sacerdos 4p de Sunday,
  cône signature de Castorice (`fleur`), cône de Tribbie (`danse`).
Limite assumée : si le cône ou le planaire actuel n'est pas renseigné (ou hors
catalogue), ses effets ne peuvent pas être retirés ; l'interface le signale.

## 5 ter. Données du jeu et qualité des kits

Source : github.com/Mar-7th/StarRailRes, dossier `index_new/fr` (+ `en`), version 4.7
(le jeu de données de l'API Mihomo). `tools/extraire_donnees.py` (mode d'emploi en
tête du fichier) produit `data/reference/` et `kits-auto.js`. À relancer à chaque
version du jeu.

Trois niveaux de modèle (`profils.js › niveauSim`), affichés dans le site :
- **fidèle** : kit codé à la main et relu ligne à ligne sur les données 4.7 —
  Castorice, Pionnier Souvenir, Tribbie, Luocha, Sunday, Feixiao, Ruan Mei, Robin,
  Aventurine, Gallagher, Acheron (+ Jiaoqiu, Pela, Cygne noir, Moze, La Grande Herta,
  Himeko : multiplicateurs relus, mécaniques encore simplifiées), Bronya, Luciole ;
- **générique** (`creerKitAuto`) : multiplicateurs, cibles, coût en PV, soins,
  boucliers et énergie lus dans les textes officiels ; PAS de buffs, malus, ATQ de
  suivi, transformations ni talents. Un perso générique est sous-estimé ;
- aucun : pas de stats relevées → jamais simulé (on n'invente pas un perso).

Relecture du 2026-11-29 (écarts corrigés) : Feixiao (ATQ de suivi du talent, +48 % ATQ,
+36 % DGT CRIT ult/suivi, 3 points au départ, efficacité de Rupture ×2 hors Rupture,
ultime exclu du comptage), Tribbie (DGT de zone PAR cible, cumuls +72 %, suivi 1 fois
par allié, attaque normale en éventail), Luocha (soin automatique à 50 % PV sans tour),
Castorice (+10 % DGT d'équipe à l'invocation, VIT +40 % à PV ≥ 50 %), Pionnier (avance
30 %), Ruan Mei (VIT +10 % équipe, bonus de DGT selon l'effet de Rupture, +5 énergie),
Robin (ATQ du Concerto, +2 énergie par attaque, avance 25 %), Aventurine (+15 % DGT CRIT,
boucliers de départ), Gallagher (Coup de fouet, avance 100 %), Acheron (5 points).
Ajouts suivants (même jour) : points de compétence partagés, réserve de PV d'Aile du
néant (500 %), puis recalage H × 2,2, K × 2 (erreur 77). Erreur structurelle corrigée : l'EFFET de Rupture était utilisé comme EFFICACITÉ de
Rupture (robustesse retirée). Après corrections, boss recalé : H × 2,5, K × 2
(`calage.facteurs` ; erreur 39, record dans la plage simulée).

### Suivi de précision (à tenir à jour, perso par perso)

Moteur — modélisé : ordre des tours à l'AV, énergie (attaque 20, compétence 30, ultime 5,
coup reçu 10, RÉG), **points de compétence** (3 au départ, 5 max ; les soutiens en
gardent 1 pour le DPS), boucliers, surcharge, soins, réserve de PV d'Aile du néant,
robustesse et efficacité de Rupture, bulle / Parfum / Rupture du boss, avance d'action.
Moteur — modélisé aussi (29/11) : DGT de rupture (formule du jeu, niv. 80) et
super-rupture, DGT sur la durée (tic au tour de l'ennemi, détonation), **eidolons E0 à
E6** de chaque perso (§5 quater).
Moteur — aussi (29/11, soir) : **aggro** (attaques uniques tirées selon l'aggro du jeu :
Préservation 150, Destruction 125…), limite de PC variable (Archer 7), alliés « en Retrait »
(Khaslana), contres sur attaque ennemie (Clara), transfert de DGT (Fu Xuan), gel du boss,
unités invoquées qui jouent (Draco spiritus, compte à rebours de Khaslana). Attaques de zone
du boss : DGT par cible fixes (plus répartis sur les seuls alliés présents).
Moteur — PAS encore : chances d'application des malus (toujours appliqués), valeurs
exactes de robustesse par capacité (valeurs standard du jeu : 10/20/30, 10 en zone),
attaques exactes du boss (estimées).

| Perso | Modèle | Ce qui manque encore |
| --- | --- | --- |
Colonne « Eidolons » : ✓ = E1 à E6 toutes prises en compte (celles sans effet dans ce
combat — résistance aux effets, ennemi vaincu… — sont notées « sans effet »).

| Perso | Modèle | Eidolons | Ce qui manque encore |
| --- | --- | --- | --- |
| Castorice | fidèle | ✓ (E2 : Ardeur, E6 : rebonds, faiblesse ignorée) | durée réelle des cumuls du talent (toujours 3) |
| Pionnier Souvenir + Mem | fidèle | ✓ | Mem est une vraie unité (PV, VIT 130, tours, charge par l'énergie, visé par le boss, disparaît à 0 PV) ; PV de Mem qui remplissent la bulle : hypothèse |
| Tribbie | fidèle | ✓ | — |
| Luocha | fidèle | ✓ (E4 : DGT du boss −12 %) | — |
| Sunday | fidèle | ✓ (E6 : 3 cumuls de CRIT, CRIT > 100 % → DGT CRIT) | énergie rendue par l'ultime aux cibles à énergie |
| Feixiao | fidèle | ✓ | choix exact Éclair / Hache selon la Rupture (90 % retenu) |
| Ruan Mei | approché | ✓ | Floraison incomplète |
| Robin | fidèle | ✓ (E1 n'est plus supposée acquise) | +25 % DGT CRIT des ATQ de suivi pendant le Concerto |
| Aventurine | approché | ✓ | Paris aveugles (estimés) |
| Gallagher | approché | ✓ (E2 sans effet) | bonus de soins selon l'effet de Rupture |
| Achéron | approché | ✓ | Étreinte écarlate cumul par cumul |
| Kafka | fidèle (renforcée) | ✓ | — |
| Cygne noir | fidèle (renforcée) | ✓ (E2 sans effet : bras à PV partagés) | — |
| Jiaoqiu, Pela | approché | ✓ | rotation générique de la Nihilité |
| Moze | approché | ✓ | Proie et ATQ de suivi déclenchées par les alliés |
| La Grande Herta | approché | ✓ (E1 : 37 cumuls retenus) | Interprétation cumul par cumul |
| Himeko | approché | ✓ (talent ajouté : Charge sur Rupture) | — |
| Bronya | fidèle | ✓ (E4 : boss rarement faible au vent) | — |
| Luciole | approché | ✓ | — |
| Seele | fidèle (renforcée par défaut) | ✓ (E2 : 2 cumuls de VIT, E6 : papillons) | talent « élimination » sans objet (on ne tue que le boss) |
| Clara | fidèle | ✓ | aggro de l'ultime « très augmentée » prise à ×6 (non chiffrée par le jeu) |
| Archer | fidèle | ✓ | — |
| Hysilens | fidèle | ✓ | chances d'app. non relevées par les captures (Violon des perles à 0) |
| Dan Heng • PT | fidèle | ✓ | durée des boucliers (rafraîchis en continu) |
| Phaénon / Khaslana | approché | ✓ | découpage des 8 tours supplémentaires (lecture Prydwen : 1 tour à 60 % de la VIT de base, coupé en 8) |
| Fu Xuan, Bailu, Hanya, Gepard | fidèle | ✓ | Gepard : RÉS aux effets du boss supposée à 40 % pour le gel |
| Luka, Hook, Natasha | fidèle | ✓ | Saignement plafonné à 338 % ATQ (règle du jeu pour les boss) |
| Guinaifen, Sampo, Serval, Asta, Tingyun, Lynx | fidèle | ✓ | chances d'application : base × (1 + chances d'app.) × (1 − 40 %), RÉS du boss supposée |
| Aglaé + Costumière, Dan Heng • IL, Yanqing, Welt (renforcé), March 7th (Chasse), Qingque, Sushang, Arlan, Dan Heng, Xueyi | fidèle | ✓ | Qingque : tuiles tirées au hasard ; Xueyi : Karma = robustesse retirée / 10 ; ralentissements appliqués à la VIT du boss |
| Herta, Saber, Topaz, Jing Yuan, Blade, Yukong, Jingliu, Huohuo, Yunli, Lingsha, Pérégrine, Argenti, Dr Ratio, Sparkle, Micha, Jade, Louve d'argent, le Fossoyeur, Rappa, le Dahlia, Mydei, Anaxa, Cipher, Hyacine, Cérydra, Nocterna, Ashveil, March 7th (Préservation), Pionnier Destruction / Préservation / Harmonie, Blade Mortenax, Rin Tohsaka, Gilgamesh | fidèle | ✓ | versions renforcées par défaut quand elles existent ; invocations en vraies unités (Compti, Seigneur de la foudre, Fuyuan, Ica, Nox) |
| Cyrène, Himeko • Nova, Robin • Estivaria | fidèle | ✓ | Cyrène : Odes des 13 Héritiers chryséens. Himeko • Nova : protocole selon le Compagnon (Pionnier / Dan Heng / Sunday → Verdict, March 7th / Welt → Anéantissement, d'après Icy Veins) ; un Compagnon n'utilise le soutien que pour changer de protocole. Robin • Estivaria : les 3 Gazouilleurs forment une seule entrée de l'ordre d'action, comme dans le jeu ; le 2e cumul d'ultime de l'E6 n'est pas simulé |
| Voie de l'Allégresse : Sparxie, Yao Guang, Perle, Evanescia, Louve d'argent Niv. 999, Aiôn ★ Aha, Aventurine • Croisette, Pionnier·ère (Allégresse) | approché | ✓ | moteur commun (§5 sexies) : Panache, Banger absolu (cumuls de 2 tours), Aha sur la frise, Moment d'Aha dans l'ordre des ID ; non simulés : Dette d'Allégresse d'Aiôn (effet non décrit), Taquinerie (Ascension), E2 d'Aiôn ; Butin « Giga épée » pris à 20 % des DGT du Butin ; Elation stat des persos non possédés = valeurs par défaut |
| kit générique | plus utilisé | — | tous les persos du jeu ont maintenant un kit écrit à la main ; le kit générique reste en secours pour un perso sorti après les données |

Prochaines étapes, dans l'ordre : (1) ~~moteur : DGT de rupture + super-rupture, DoT~~
(fait) ; ~~eidolons~~ (fait) ; (2) kits exacts des persos du compte (Phainon, Archer, Seele, Kafka, Hysilens, Clara,
Fu Xuan, Dan Heng • PT, Aha…) ; (3) le reste du jeu.

Limite connue : le remplissage de la bulle par les coups du boss n'est calé que sur
des équipes Castorice (qui se vident elles-mêmes leurs PV). Les équipes sans perte de
PV volontaire sont donc les moins sûres du modèle.

## 5 septies. Base de données du jeu : modes PvE, cônes, sets, traces

- **Modes PvE** (`data/modes/`, `tools/extraire_modes.py`, données brutes 4.7 de
  DimbreathBot/TurnBasedGameData) : Mémoire du chaos, Fiction pure, Ombre apocalyptique,
  Arbitrage d'anomalie (toutes les saisons, avec dates), Calices / Ombres stagnantes /
  Cavernes / Échos (niveau d'équilibre max). Buffs de saison et au choix, objectifs, ennemis
  par vague avec PV, ATQ, DÉF, VIT, robustesse (÷ 3 : unités internes), faiblesses, RÉS.
  Vérifié : Guide de la putréfaction (nœud 2) → VIT 190,08 et robustesse 800, comme le
  simulateur ; objectif 6600 points. Les objectifs de l'Arbitrage ne sont pas extraits (leur
  table manque). Onglet « Base » pour tout consulter.
- **Cônes et sets** (`equipement-jeu.js`, `tools/extraire_equipement.py`) : les 174 cônes et
  64 sets. Stats du panneau exactes à chaque superposition ; effets conditionnels lus phrase
  par phrase dans le texte du jeu (stat la plus proche de la valeur, portée équipe ou porteur,
  cumuls max, seuils VIT / CRIT / ATQ / Rupture / RÉS), conditions supposées remplies
  (plafond, marqué ≈). Les entrées vérifiées à la main (33 cônes, 29 sets) gardent la
  priorité. Le simulateur comprend les nouveaux types : ATQ / PV / DÉF / VIT %, Rupture, RÉG,
  chances d'app., Allégresse, DÉF ignorée, PÉN de RÉS, vulnérabilité, DGT par type de capacité
  (ATQ normale, compétence, ultime, suivi, DoT, comidégâts, rupture), pour le porteur ou toute
  l'équipe. L'optimiseur essaie tous les cônes de la voie et les 4p générés qui concernent le
  perso (élément, voie, DoT, suivi, Rupture, mnémesprit, Allégresse…).
- **Traces** (`traces-jeu.js`, `tools/extraire_traces.mjs`) : dans la fiche d'un perso, A2 /
  A4 / A6 / trace spéciale et les 10 traces mineures se cochent une par une (fiche du perso, avec
  leurs dépendances comme en jeu) ; l'import par UID relève l'arbre réel (`skill_trees` de Mihomo →
  `traces` et `tracesPanneau`), et chaque trace mineure cochée ou décochée par rapport à l'import
  ajoute ou retire son bonus du panneau (`ajusterMineures`, exact). Les persos à version renforcée
  ont deux arbres identiques dans les données : on ne compte plus que l'arbre renforcé (avant, leurs
  traces mineures étaient comptées deux fois quand on les retirait). Traces majeures : 277 sur 284
  codées (`TRACES_BRANCHEES`), dont 20 prêtes mais sans occasion sur ce boss (contrôle, malus
  dissipables, ennemi vaincu : `RAISON_SANS_EFFET`, affiché sur la fiche) ; 7 dont la condition ne
  peut pas arriver ici (`TRACES_SANS_EFFET` : personne ne tombe à terre, aucun bonus ennemi
  dissipable, aucun ennemi qui entre en combat, 50 % d'énergie au départ). Moteur de malus alliés
  prêt (`malusAllie` / `dissiper` : RÉS aux effets, au contrôle, aux DoT, blocage, immunité).
  Dette d'Allégresse (Aiôn ★ Aha) : 25 % des PV perdus occupent les PV max, 10 % conservés au
  changement de phase (E6 : 20 % au moins) — d'après le texte du jeu et Prydwen / Hoyobuild.
  Aggro : « augmentée » ×3, « réduite » ×0,5 (convention des kits, le jeu ne chiffre pas). En branchant, plusieurs effets qui
  manquaient au moteur ont été ajoutés (Sanctifié de Luocha, Respiration inerte de Ruan Mei,
  CRIT selon la DÉF d'Aventurine, Brûlure / Magma / Repère de Himeko, A4 de la Grande Herta,
  Plume nocturne / Vengeance de Moze, Rupture de Luciole, PV max de Bailu, DÉF de Bronya…).
- **Cônes et sets à condition** (2026-11-30) : les conditions ne sont plus « supposées
  remplies » mais suivies pendant le combat (`lcPred`, `lcCondHit`, hooks lcApresCoup /
  lcAttaque / lcPerte / lcFinTour dans battle.js) : PV du porteur ou de la cible, cible
  ralentie / à DÉF réduite / sous Brûlure-Saignement / Stupéfaction-Faille, en Rupture,
  Faiblesses, alliés sous bouclier, invocation ou mnémesprit présents, N premiers tours,
  cumuls (boxe, Duran, Japper, Grand duc, Longévité, Aide), DGT additionnels (Temps,
  Ombre cachée, Nous nous reverrons, C'est moi !), soins, boucliers, aggro, DGT subis.
  Restent non comptés : éliminer un ennemi, retirer un bonus ennemi, bonus de soins pendant
  l'ultime (Conversation post-op), boucliers +20 % du Chevalier du palais.

## 5 sexies. Voie de l'Allégresse (comidégâts, Panache, Aha)

- Comidégâts = 7535,107 (niv. 80) × multiplicateur × CRIT × (1 + Allégresse) × Panache ×
  (1 + « s'égaient ») × DÉF × RÉS × vulnérabilité × (multiplicateurs du boss). Pas de bonus de
  DGT ni d'ATQ. Panache = 1 + 5P / (P + 240), P = Panache comptabilisé, ou Banger absolu du
  porteur pour les comidégâts « sous Banger absolu ». Dans `hit()` : option `elation: P`.
- Aha est une unité de la frise (non ciblable) : VIT = 80 + VIT triées des persos de
  l'Allégresse ÷ 5, ÷ 10, ÷ 20, ÷ 40. Son tour = Moment d'Aha : comicompétences dans l'ordre
  des ID (Perle 104, Yao Guang 116, Pionnier 120, Sparxie 144, Evanescia 146, Aventurine •
  Croisette 156, Louve d'argent Niv. 999 999, Aiôn ★ Aha en dernier), puis chacun gagne
  P de Banger absolu (cumul de 2 tours du porteur) et le Panache revient au nombre de persos de
  l'Allégresse. Départ : Panache = ce nombre, 20 Banger chacun. Les comicompétences qui
  infligent des DGT comptent comme des attaques (1 par comicompétence).
- Ascension de l'Allégresse (Facettes d'Aiôn ★ Aha, 3 tours) : effets chiffrés de chaque kit
  (Sparxie ×2,2 et DÉF −20 %, Belle aubaine ×1,4, Banger de Perle 75 max, DÉF −24 %
  d'Evanescia, DGT CRIT +40 % de Louve 999, ultime du Pionnier à tous). La Taquinerie et les
  multiplicateurs « par tranche de Taquinerie » ne sont pas simulés.
- Les PV de l'équipe : la Répulsion de Perle (1 Banger = 200, bloque 60 % des DGT) passe avant
  les boucliers, donc freine aussi la bulle du boss.

## 5 quater. Eidolons (E0 à E6, n'importe quel compte)

Le site devant servir à d'autres joueurs, chaque perso est simulé avec SON eidolon
(saisie ou import UID), et l'on peut simuler n'importe quel rang.

1. **E3 / E5 — niveaux de compétence.** `eidolons-jeu.js › NIVEAUX` liste, pour chaque
   perso, les compétences que le jeu relève (`level_up_skills`) avec leurs paramètres
   au niveau max sans eidolon et avec. Dans les kits, chaque constante du jeu passe par
   `nv(unité, valeur, type)` : la valeur est retrouvée dans la table et remplacée par sa
   valeur relevée si l'eidolon est atteinte. Exact pour les DGT comme pour les buffs.
   Les kits génériques passent leurs multiplicateurs par la même fonction.
2. **E1, E2, E4, E6 — kits écrits à la main** : chaque effet est codé dans battle.js
   (`E(unité, n)`), y compris les tours supplémentaires, les DGT du boss réduits, les
   cumuls, les durées prolongées.
3. **Kits génériques** : `EFFETS_GENERIQUES` lit dans les textes les effets chiffrés
   simples (VIT, CRIT, DGT CRIT, DGT, ATQ, DÉF ignorée, PÉN / réduction de RÉS,
   vulnérabilité, énergie). Conditions supposées remplies : marqué « ≈ » dans la fiche.
4. **Scénario « et si »** (`ui/scenario.js`, onglets Équipes / Palier / Top 3) : eidolons
   du compte, même rang pour tous (E0 = sans eidolon) ou perso par perso. Le compte
   n'est jamais modifié ; seule la copie envoyée aux calculs l'est. Les runs réelles
   sont toujours comparées aux eidolons du compte.

Exemple (Kafka / Cygne noir / Robin / Luocha, Élan, moyenne) : tous E0 2616 pts ·
compte (Kafka E2, Robin E2) 2927 · tous E6 3154. Le test `test_domaine.mjs` vérifie
E0 < compte < E6 et des valeurs exactes (Kafka E3 : compétence 160 % → 176 %).

## 6. Les optimiseurs

### 6.1 Tout essayer (`domain/sim/optimiseur.js`)

Du moins cher au plus cher, chaque étape partant de la précédente :
1. **cônes possédés** (`compte.cones`) de la voie de chaque perso, attribués
   gloutonnement en respectant le nombre d'exemplaires ;
2. **assortiments** : cavernes (4p utiles au kit + toutes les paires 2+2 des types
   utiles) avec le planaire actuel, planaires avec la caverne actuelle, puis les 2×2
   meilleurs croisements ;
3. **rolls** (§6.2) s'il manque encore des points.
Critère UNIQUE (demande du joueur, 2026-11-29) : le score MOYEN, c'est-à-dire l'AV ;
gain ≥ 8 points. TOUT est testé et peut être retenu, y compris ce qui ralentit un perso
(ex. : plus de soins contre moins de VIT pour Luocha). Deux badges, purement informatifs :
- **⚠ fragile** : le gain n'est pas positif sous CHACUN des trois calages du boss ;
- **⏱ timing** : l'option réduit la RÉG, l'énergie reçue, ou la VIT (sauf si ça garde
  un bonus de CRIT de Poétesse). Le simulateur lance chaque
  ultime dès qu'il est prêt : un ultime retardé peut « gagner », mais en jeu il suffit
  de retenir l'ultime (ex. : retirer Lushaka du Pionnier, +124 « gagnés » ainsi).

### 6.2 Top 3 (`domain/sim/recherche.js`, onglet Top 3)

Vivier = persos avec un modèle ET des stats relevées (32 au 2026-11-29).
1. jusqu'à 18 persos : liste complète (toutes les équipes × 3 bonus) ; au-delà :
   **recherche locale** — une équipe de départ par DPS (+ les équipes du Nœud 2
   enregistrées), puis on essaie tous les remplacements d'un membre, tant que ça
   progresse ; les 40 meilleures équipes visitées sont réévaluées sous les 3 bonus.
   Réparti sur plusieurs workers (`calcul.js › chercherTop3`) ;
2. affinage : les 15 meilleures, 120 combats ;
3. équipement : les 6 meilleures passent par `optimiserTout` (cônes + sets, pas de
   rolls) ; classement final sur l'AV.
≈ 50 s sur 2 cœurs. Les persos non modélisés ne peuvent pas être testés (liste à
l'écran).

### 6.3 Les rolls (`domain/sim/palier.js`)

Glouton : à chaque étape, on essaie +2, +4 et +6 rolls de chaque sous-stat utile de
chaque perso, et on garde le meilleur gain **par roll** au quantile visé (médiane pour
« 1 run sur 2 », etc.), la moyenne servant de départage. Le temps de victoire avance
par paliers (un tour de plus ou de moins) : d'où les essais à +4 et +6. Toutes les
évaluations rejouent les mêmes graines (nombres aléatoires communs).

Un roll = la valeur MOYENNE d'un roll 5★ (90 % du max) : PV %/ATQ % 3,888 ;
DÉF % 4,86 ; VIT 2,3 ; CRIT 2,916 ; DGT CRIT / Rupture 5,832. Les % de PV/ATQ/DÉF se
convertissent avec `base` (exacte après import UID, estimée à 45 % du panneau sinon).

Le catalogue des cônes ne contient que des effets vérifiés (sources en bas du
fichier). Valeurs par superposition `[S1…S5]` ; une seule case = seule S1 connue
(badge « S1* »). Ajouter un cône : une entrée dans `CONES` avec un `motif` FR/EN.

## 7. Import UID

`https://api.mihomo.me/sr_info_parsed/{uid}?lang=fr` — vitrine du profil uniquement.
Pourcentages en fractions ; `attributes` = base perso + cône, `additions` = tout le
reste ; stat finale = somme des deux. Les bonus 2p et 4p d'un set arrivent en deux
lignes (on garde le max). Le Pionnier a les ids 8001–8008 (Souvenir : 8007/8008) et
un nom qui peut être le pseudo du joueur : on se fie à l'id.

Le CORS de l'API n'a pas pu être vérifié depuis l'environnement de développement :
d'où le secours (collage). Le workflow « Import UID », qui écrivait la vitrine dans ce dépôt public, est retiré.

## 7 bis. Mises à jour du site

En ligne : **https://funkyll7.github.io/starrail-tracker/** (GitHub Pages, branche
`gh-pages`). `.github/workflows/publier-site.yml` recopie `main` sur `gh-pages` à chaque
push : on ne travaille que sur `main`.

Une version = trois chiffres tenus ensemble : `APP_VERSION` (config.js), `VERSION` de
sw.js (`funkyllrail-<version>`) et `version.json` (version, date, notes, historique).
`node tools/nouvelle_version.mjs 1.16.0 "Nouveauté…" …` les monte d'un coup ; npm test
refuse un commit où ils divergent.

Côté navigateur (core/maj.js) : au démarrage, au retour sur l'onglet, au retour du réseau
et toutes les 30 min, on lit `version.json` sans cache et on demande `reg.update()`.
Une mise à jour est disponible si version.json annonce plus que `APP_VERSION`, OU si un
nouveau sw.js attend (`waiting`). Un bandeau le dit (Nouveautés · Mettre à jour · Plus
tard pour cet onglet) ; rien n'est imposé, une simulation peut tourner. « Mettre à
jour » : SKIP_WAITING au worker en attente, `controllerchange`, anciens caches supprimés,
rechargement avec `?v=` (effacé de l'adresse ensuite). Au chargement suivant, un toast
« Site mis à jour : version X · Voir les nouveautés » (dernière version vue en
localStorage). Réglages → « Version du site » : version installée, vérification
manuelle, historique. Le compte n'est jamais touché (localStorage + dépôt, pas le cache).

Le code étant servi « réseau d'abord », un simple rechargement donne déjà le nouveau
code ; le bandeau sert surtout aux onglets restés ouverts et à l'appli installée (PWA).

## 8. Décisions et journal

- **2026-11-29** — création. Formule de DÉF des attaques du boss corrigée (la version
  Python d'origine l'avait inversée) ; calage resté dans le bruit après correction.
- **2026-11-29** — dépôt public (choix de l'utilisateur, comme Funkylldex) ; saisie
  manuelle + import UID ; périmètre v1 : compte, équipes, runs, palier Nœud 2.
- Icônes : générées par un petit script PIL (étoile dorée, rail bleu) ; le SVG est la
  référence.

- **2026-11-29** — données du jeu 4.7 extraites ; kits relus et corrigés ; kits
  génériques pour tous les autres persos ; recherche locale sur tout le compte ;
  kit officiel affiché dans chaque fiche (cf. §5 ter).
- **2026-11-29** — affichage en POINTS partout (médiane, « bonne run » = 1 sur 10,
  chance d'atteindre la cible) ; l'AV ne reste que dans les runs saisies et le journal
  d'un combat.
- **2026-11-29** — onglet Top 3 ; choix au seul AV (les badges fragile / timing
  n'excluent plus rien).
- **2026-11-29** — comparateur d'assortiments, catalogue de cônes, inventaire
  « Mes cônes », optimiseur « tout essayer », principe delta (§5 bis), garde-fous
  fragile / timing. Luocha : caverne 2p ATQ + 2p VIT (dit par le joueur), planaire et
  cône à renseigner.

- **2026-12-02** — version 1.21.0 : refonte de la navigation d'après les maquettes Figma
  (Accueil, Personnages, Fiche perso). Accueil : Mémoire du chaos, Fiction pure, Fantômes de
  l'apocalypse, puis l'Arbitrage d'anomalie en dessous comme boss final (emblèmes originaux, pas
  les logos du jeu ; saison en cours et temps restant d'après data/modes, heure du serveur
  Europe). Menu du haut : Accueil, Personnages, Base, Réglages ; Équipes / Palier / Top 3 / Runs
  passent dans la page des Fantômes de l'apocalypse (les anciennes adresses ?onglet=equipes…
  redirigent). Personnages : tuiles persos / cônes, filtres par élément, fiche plein écran avec
  onglets Détails (niveau 1-80, élévation), Cône (changer, niveau, élévation, S1-S5, effet au
  rang choisi), Reliques, Traces, Eidolons (constellation). Simulation : `panneauCourant`
  recalcule le panneau quand niveau, élévation ou cône changent (croissance des stats de base
  du jeu : data/reference + domain/sim/croissance-jeu.js ; l'import relève l'élévation et fige
  `panneau`). Vérifié : la base recalculée de Castorice niv. 80 tombe sur celle de l'import
  (2900 PV).

- **2026-12-01 (nuit)** — **Objectif atteint** : Nœud 2 à 2849 (Castorice / Pionnier Souvenir /
  Tribbie / Luocha, Force, boss vaincu, AV 1151) + Nœud 1 à 3752 = 6601 ≥ 6600, 3 étoiles (12/12).
  Run ajoutée au calage (record, donc « chanceuse ») ; elle tombe juste sous le p10 simulé (1180) :
  le simulateur reste un peu pessimiste pour cette équipe en Force (médiane 1370 contre 1151 et
  1255 en jeu) et un peu optimiste pour l'équipe Sunday. Recalage testé (H×4,4, K×2,75) : erreur
  à peine meilleure et plus de runs hors plage, donc facteurs inchangés.

- **2026-12-01 (soir)** — version 1.20.0 : traces mineures nœud par nœud (10 par perso, avec
  dépendances), import de l'arbre de traces réel, correction du double comptage des persos à
  version renforcée, Dette d'Allégresse d'Aiôn ★ Aha simulée, bouclier de March 7th (Préservation)
  qui expire (A4), moteur de malus alliés et 20 traces de plus codées. Estimation Nœud 2 avec la
  Dette : Castorice / Tribbie / Luocha / Aha, Élan médiane 3233 (100 % ≥ 2929), Force 2973 (66 %)
  (à confirmer par une vraie run : l'effet de la Dette sur le score est déduit des textes).

- **2026-11-30 (soir)** — version 1.19.0 : kits complets de Cyrène (Odes des 13 Héritiers
  chryséens, Ode à l'Ego, Histoire, Avenir des mnémesprits), Himeko • Nova (soutien utilisé par
  les coéquipiers, protocoles Verdict / Anéantissement, soutiens gratuits, compétence sans DGT
  qui prend le tour) et Robin • Estivaria (entrain par soin / bouclier, Accord d'emprunt, Rythme,
  Invité d'honneur, ultime pendant la Liesse, technique, E1). 38 traces de plus branchées
  (282 / 284 couvertes). Estimation Nœud 2 inchangée : Castorice / Tribbie / Luocha / Aha,
  médiane 2867, 39 % ≥ 2929 (Élan).

- **2026-11-30 (matin, suite)** — version 1.16.0 : base finalisée — cônes et sets à
  condition suivis en combat, 186 traces majeures désactivables (+26 sans effet), mécaniques
  manquantes ajoutées en chemin ; boss recalé (H×4, K×2,25 ; erreur 135) après l'ajout de la
  trace Sanctifié de Luocha. Énergie de départ unifiée ensuite : 50 % de l'énergie max + bonus
  « au début du combat » pour tous les kits (Tribbie, Sunday, Luocha, Ruan Mei, Gallagher,
  Aventurine, Robin, Grande Herta, Jiaoqiu, Pela, Nocterna, Pionnier Destruction corrigés) ;
  le calage reste le meilleur à H×4, K×2,25 (erreur 139).
- **2026-11-30 (matin)** — version 1.15.0 : système de mise à jour (§7 bis), sur le
  principe demandé « comme l'appli agenda » (bandeau, un clic, nouveautés). Le code de
  l'agenda n'étant pas accessible d'ici, le mécanisme a été conçu pour ce site. Traces
  branchées en plus (`T()`) : Robin A2, Achéron A4, Aventurine A4, Feixiao A4, Gallagher A4,
  Ruan Mei A6, Bronya A6, Archer A6, Seele A6, Dan Heng • PT A4 (effets vérifiés dans le bon sens).
- **2026-11-30 (nuit)** — Base de données (§5 septies) : modes PvE 4.7 avec ennemis et
  buffs, les 174 cônes et 64 sets avec effets lus dans le jeu et utilisés par le simulateur,
  traces désactivables. Allégresse par défaut des persos de l'Allégresse = leurs traces
  mineures (Sparxie 28 %, Evanescia 18 %, Yao Guang / Perle / Louve 999 / Aventurine 10 %,
  Aha 0 %). Moteur : DÉF ignorée et vulnérabilité générique comptées aussi pour les DGT de
  rupture. Calage inchangé.
- **2026-11-30 (fin)** — Voie de l'Allégresse simulée (§5 sexies) : moteur commun et kits des
  8 persos (Sparxie, Yao Guang, Perle, Evanescia, Louve d'argent Niv. 999, Aiôn ★ Aha,
  Aventurine • Croisette, Pionnier·ère Allégresse). Tous les persos du jeu ont un kit écrit à
  la main. Corrections du moteur : la PÉN de RÉS ajoutée par les kits après le calcul (Rin,
  Gilgamesh E6, Blade Mortenax E1, Cérydra, Ashveil E6, Hyacine E6, Sparkle, Lingsha E6) était
  ignorée ; Sparkle E2 écrasait la DÉF ignorée ; les options d'un coup sont copiées (plus de
  bonus qui s'accumulent d'un coup à l'autre). Calage inchangé (équipes Castorice). Import :
  stat d'Allégresse lue depuis Mihomo quand elle est présente.
- **2026-11-30 (suite)** — kits exacts de tous les autres persos hors Allégresse (37 kits) :
  faiblesses implantées (Louve d'argent, Anaxa, le Dahlia), DGT de rupture extrême regroupés
  (Luciole, Pérégrine, Rappa, Dahlia, Pionnier Harmonie), PC « acteur » (Rin), limite de PC
  variable (Archer, Sparkle, Rin), invocations ciblables génériques.
- **2026-11-30** — kits exacts de 10 persos du compte (Aglaé et la Costumière, mnémesprit
  visé et invoqué comme Mem ; Dan Heng • IL et ses Écailles sacrées ; Yanqing ; Welt ;
  March 7th Chasse et son Maître ; Qingque et ses tuiles ; Sushang ; Arlan ; Dan Heng ; Xueyi).
- **2026-11-29 (nuit, fin)** — kits exacts de Guinaifen, Sampo, Serval, Asta, Tingyun, Lynx
  (persos du compte sans stats relevées : prêts dès qu'on saisit leurs stats). Soins
  continus génériques. Formule des comidégâts documentée (§5 ter) pour une prochaine étape.
- **2026-11-29 (nuit, suite)** — kits exacts de Luka, Hook, Natasha. Les persos de
  l'Allégresse ne sont plus simulés par le kit générique (il leur donnait 0 DGT) ; ils sont
  listés « non simulés » avec la raison.
- **2026-11-29 (nuit)** — Mem devient une vraie invocation liée au Pionnier (remarque du
  joueur : comme Ica de Hyacine ou Fuyuan de Lingsha). Sets reconnus en plus : Prisonnier,
  Aigle, Exploratrice, Ermite, Brigade de fer, Rives enivrantes, Izumo, Entreprise. Effets
  d'équipement complets (§5 bis) ; boss recalé.
- **2026-11-29 (soir)** — kits exacts : Seele, Clara, Archer, Hysilens, Dan Heng • PT,
  Phaénon / Khaslana, Fu Xuan, Bailu, Hanya, Gepard. Constat du modèle : sur ce boss, les
  boucliers, la réduction de DGT et le Retrait (Khaslana) freinent le remplissage de la bulle,
  donc le Parfum ; les équipes DoT (Kafka / Cygne noir / Hysilens) passent devant.
- **2026-11-29** — eidolons E0 à E6 dans la simulation (§5 quater) + scénario « et si »
  pour un site ouvert à tous ; Kafka et Cygne noir en kits exacts sur le moteur de DoT ;
  talent de Himeko ; Charbons ardents de Jiaoqiu en Brûlure. Robin E1 et Pionnier E6
  n'étaient plus « supposées » : elles dépendent maintenant de l'eidolon réelle.

- **2026-12-02** — version 1.22.0 : modes de fin de jeu simulés sur les vrais niveaux.
  * **Techniques hors combat** (`TECHNIQUES`, `choisirTechniques` dans battle.js) : 94 persos ;
    budget de points de technique 5 (+3 avec Phaénon / Himeko • Nova), coûts 2 / 0 ; règles de
    non-cumul retenues (demande explicite : « certaines techniques ne se stackent pas ») :
    une seule **attaque d'entrée** (le perso qui frappe l'ennemi), une seule **dimension**
    (« 1 effet de dimension à la fois », texte du jeu), un seul **état d'exploration** sur les
    ennemis (Hébété, Terrifié, Banni…) ; les **soutiens** se cumulent. Case « Lancée avant
    chaque combat » dans l'onglet Traces de la fiche (`perso.technique`).
  * **Moteur de rencontre** (mode `P.rencontre` de Battle) : vrais ennemis (data/modes/ennemis.json :
    PV, ATQ, DÉF, VIT, RÉS, robustesse, Faiblesses ; capacites.json : multiplicateurs, élément,
    énergie donnée, ciblage, texte ; séquence d'IA AISkillSequence), 5 ennemis sur le terrain et
    renforts, vagues, cycles (150 puis 100 AV). Les emplacements « boss / L / R » des kits
    désignent la cible principale (élite d'abord) et ses voisins. DGT avec la formule du jeu
    (DÉF par niveau, RÉS par élément, 0,9 hors Rupture), robustesse par ennemi, effets de
    Rupture par élément (Saignement, Brûlure, Gel, Stupéfaction, Cisaillement, Intrication,
    Emprisonnement). Attaques ennemies : ATQ × multiplicateur (DÉF de la cible), DGT d'atrophie
    en % des PV max, attaques « réparties » partagées entre les cibles.
  * **Scores** : Mémoire du chaos / Arbitrage en cycles ; Fiction pure 8 000 (vague 1, Agrégat
    fictif −5 % par ennemi vaincu) + 16 000 + 16 000 selon les PV retirés à l'ennemi lié (3 %
    par ennemi vaincu) ; Ombre : jauge de 2 000 AV, 1 000 points par phase, AV restante si le
    boss tombe, Protection inébranlable (−50 % / +100 % en Rupture) et ultimes à la Rupture.
  * **Simuler** (onglet Saison de chaque mode, `ui/simmode.js`) : Normale ou Stellaire (nœud
    supplémentaire / « Désespérance »), meilleures équipes disjointes (montée de colline depuis
    une équipe par DPS, puis meilleure combinaison), variations p10 / médiane / p90 et étoiles.
  * **Calage** (data/modes/calage.json) : ×3,6 sur les DGT en général (PV réels 29,7 M du boss
    du Nœud 2 / 8,2 M effectifs du moteur dédié), ×36 en Ombre (calé sur les 4 runs réelles,
    écart moyen ≈ 250 points). Provisoire : à recaler avec des résultats réels des autres modes.

- **2026-12-02** — IA des ennemis (recherche demandée : « comment ça marche ou comment les gens
  pensent que ça marche »). Ce qui est établi (wiki HSR, page Aggro ; données du jeu) et repris :
  * cible unique : tirage au prorata de l'**aggro** (base par Voie : Destruction 5, Préservation 6,
    Harmonie / Nihilité / Abondance 4, Chasse / Érudition 3 ; modificateurs : Clara +500 %,
    Gepard +300 %, Seele / Sushang / Dan Heng −50 %, Yanqing −60 %, cônes Dance at Sunset +500 %,
    Landau +200 %…) ; **diffusion** : la cible + ses voisins ; **zone** : toute l'équipe ;
    **rebond** / aléatoire : chances égales, sans aggro ;
  * **Verrouillage** (« Lock On ») : l'action suivante vise la cible verrouillée, sans aggro
    (34 capacités du jeu le font ; « Commandement de la Nihilité » : tous les ennemis) ;
  * **Provocation** : prime sur l'aggro et le verrouillage (déjà dans le moteur) ;
  * **choix de la capacité** : séquence AISkillSequence du jeu jouée en boucle (les recharges
    AI_CD / AI_ICD valent 1 partout : pas d'information) ;
  * technique de Clara : +500 % d'aggro pendant 2 tours (l'entrée « +500 % » sans source de la page).
  Point ouvert : le wiki dit que les élites agissent « en général » deux fois par tour ; non
  appliqué (rien dans les données ne dit lesquelles).

- **2026-12-02** — version 1.23.0 : vagues d'ennemis affichées façon écran d'informations du jeu
  (carte par ennemi : portrait, « Niv. », badge Élite / Boss, icônes de Faiblesse, barre de PV et
  de robustesse ; le tableau complet reste dans « Statistiques détaillées »). Portraits : modèle
  d'URL `data/images.json → monstres` (MonsterMiddleIcon du jeu, icône relevée dans
  MonsterTemplateConfig par tools/extraire_modes.py) ; StarRailRes n'en publie pas et la source
  n'a pas pu être vérifiée d'ici : si l'image ne charge pas, une silhouette aux couleurs des
  Faiblesses la remplace.

- **2026-12-02** — version 1.24.0 : moteur de rencontre plus proche du jeu.
  * **Phases des boss** : nombre de phases = plus haute phase des capacités (PhaseList du jeu :
    287 boss à 2 phases, 15 à 3) ; chaque phase = barre de PV pleine, robustesse rétablie,
    capacités de la phase en cours seulement. L'Ombre n'a plus de « 2 vagues » artificielles.
  * **Malus ennemis sur les alliés** (texte + paramètres [multiplicateur, chance, durée, DoT]) :
    Gel (tour perdu, puis action avancée de 50 %), Emprisonnement (retard 30 %, VIT −10 %),
    Entrave (retard 20 %), Faille du vent / Saignement (% PV max) / Brûlure / Stupéfaction au
    début du tour de l'allié ; RÉS aux effets / au contrôle, dissipables (Luocha, Sunday…).
  * **Énergie d'élimination** : +10 au perso qui élimine un ennemi (règle du jeu).
  * Calage de l'Ombre refait : ×42 (écart moyen ≈ 210 points sur les 4 runs).
  * Passifs d'ennemis : 138 passifs utilisés, presque tous propres à un boss et sans chiffres
    dans le texte (« un certain nombre », « légèrement ») ; à brancher boss par boss.
- **2026-12-02** — portraits des ennemis : MonsterMiddleIcon du jeu copiés en WebP 188 × 256
  (tools/extraire_sprites.py, depuis les textures du jeu), 158 / 166 ; les 8 plus récents
  (Protoplasme de Rampant des profondeurs ×3, Comédiologue, Sentinelle d'Astropolis, Agrégat
  fictif, 8015030, 8033020) gardent la silhouette.

- **2026-12-02** — version 1.25.0 : calage sur les résultats réels et passifs lisibles.
  * **Captures du joueur** (mode stellaire) : Mémoire du chaos « Loi du plus fort » 2 / 3 / 7
    cycles (33 restants sur 45), Fiction pure « Fiction devenue réalité » 21 520 / 30 120 / 40 000.
    Équipes jouées non connues : calage avec les meilleures équipes trouvées par la recherche.
    Facteurs : MdC ×25, Fiction pure ×12, Ombre ×42, Arbitrage ×25 (en attendant un résultat).
  * **Mode stellaire** : bénédiction de l'étage sur les 3 nœuds, réserve de 45 cycles partagée,
    objectifs du nœud supplémentaire. Bénédiction « +5 Panache à chaque ultime / tour d'Aha à
    20 Panache au début de chaque cycle » appliquée.
  * **Fiction pure** : l'Agrégat fictif (vague 1) ne se frappe pas, il perd 5 % par ennemi vaincu.
  * **Invocations** : capacités « Invoque X » et passifs « Ajoute X à l'ordre d'action … invoque
    A ou B » (une invocation au tour du boss) ; l'invocation prend le niveau le plus proche de
    l'invocateur dans les données, terrain limité à 5.
  * **Passifs lisibles** : « action supplémentaire à chaque tour » (2 actions), « agit
    immédiatement » quand un allié de son équipe tombe, « réduit les DGT subis hors Rupture »
    (1er paramètre). Élites : pas de règle générale « 2 actions » (rien dans les données ; leur
    VIT médiane de 158 au niv. 90+ les fait déjà agir plus souvent).

- **2026-12-02** — version 1.25.1 : Fiction pure « Fever » (4.7) et calage sur les équipes réelles.
  * Ferveur combative : jauge de valeur de combat (+2 par obtention de Panache, 1 Panache par
    ennemi éliminé), à 100 : tour d'Aha à 20 Panache fixes, DGT subis +50 %, VIT d'Aha +40,
    jusqu'au Moment d'Aha suivant ; bénédictions Fan de devinettes (mnémesprits : +2 Panache par
    attaque, +50 % en Ferveur), Délire (+1 Panache par ATQ normale / compétence, +50 %),
    Euphorie (+30 % comidégâts, VIT d'Aha +20). Seuil 100 et durée : règles des saisons
    précédentes (non chiffrées pour 4.7). Choix automatique : Fan si l'équipe a un mnémesprit.
  * Calage Fiction pure ×6 sur les équipes réelles du joueur : 23 180 / 22 370 / 40 000 simulés
    pour 21 520 / 30 120 / 40 000 réels.

- **2026-12-02** — version 1.25.2 : Mémoire du chaos calée sur les équipes réelles (Kafka / Hysilens /
  Black Swan / Gallagher ; Louve d'argent Niv. 999 / Aha / Yao Guang / Aventurine ; Phaénon /
  Robin / Sunday / Dan Heng • PT) : ×12 donne 2 / 3 / 7 cycles en médiane, exactement le réel.
  Arbitrage provisoirement ×12 (même logique de cycles).

- **2026-12-02** — version 1.26.0 : particularités d'Arbitrage d'anomalie, avec leurs chiffres lus dans
  le texte du jeu (`lireParticularites`) : Bain de sang, Restes corrompus, Écailles,
  Inébranlable, Anéantissement, Interférence, Confinement, Enrager, Blocage, Perforation,
  Ténacité, Stabilité, Inversion, Absorption d'énergie, Armure tenace, L'union fait la force,
  Provocation, Équilibre, Diminution (énergie seulement), Fracture, Perfectionnement éternel,
  Brise-élan, Tempérament, Affûtage. Calage Arbitrage ×12 sur les captures « Niveau caché » :
  Cavalier I et Échec et mat justes, Cavalier II / III trop faciles (niveau de corruption 4 absent
  des données, mécaniques propres des boss).

- **2026-12-02** — version 1.27.0 : Corrosion de la Voracité (niveaux de corruption 1 à 4),
  data/modes/corruption.json : règles du wiki HSR (résurrection au 1er coup fatal avec PV max
  ajustés, DGT −200 % sur les PV, PV max −50 % de la perte, seuils 60 / 30 / 40 %, résurrections
  répétées aux niveaux 3-4 ; niveau 3 interpolé ; Allégresse ×2 sur la réduction, hypothèse) et
  niveaux corrompus relevés (captures + guides) : MdC 1036 nœud supplémentaire niv. 3, Fiction
  pure 2028 nœud supplémentaire niv. 3 (un Agent K-N1 / Comédiologue sur deux), Arbitrage
  « Niveau caché » Cavalier II et Échec et mat niv. 4. Les fichiers du jeu donnent les buffs
  « GluttonyAbility » LV1-5 mais pas quels niveaux ils touchent. Recalage MdC ×16, Arbitrage ×15.

- **2026-12-02** — version 1.28.0 : cônes indépendants des persos.
  * Personnages → « Cônes de lumière » devient un écran à part : les 174 cônes, on touche une
    carte pour la cocher (possédé), superposition S1-S5 et nombre d'exemplaires ; filtres par
    Voie, « possédés seulement », recherche. Les cônes portés lors de l'import sont cochés d'office
    (`Compte.inventaireCones`).
  * Fiche perso, onglet Cône : plus d'association ; il liste les cônes cochés de sa Voie qu'il
    essaiera en simulation (le cône de l'import reste la base de calcul des stats du panneau).
  * Simuler (modes) : après le choix des équipes, chaque perso essaie tous les cônes cochés de sa
    Voie et « aucun », garde le meilleur ; un exemplaire ne sert qu'une fois par combat
    (`attribuerCones`). Le cône retenu s'affiche sous chaque portrait. Ombre (top 3, palier) :
    même inventaire.
  * Note de recherche plus fine (AV épargnée en moyenne au lieu des cycles entiers).
  * Diminution (Arbitrage) : régénération d'énergie hors de son tour réduite pendant 2 tours.
  * Attention calage : les facteurs ont été calés alors que seuls 9 persos avaient un cône connu ;
    une fois l'inventaire coché, il faudra recaler avec les mêmes résultats réels.

- **2026-12-02** — version 1.29.0 : mécaniques propres aux boss de la saison (data/modes/boss.json,
  chaque valeur avec sa source ; ce que le jeu ne chiffre pas est marqué « hypothèse »).
  * Yabuli (Cavalier I, MdC 1036) : Barrière hémato-encéphalique sous 70 % des PV (guide
    hsrtierlist), DGT subis −98 % et barrière = 20 % des PV max (paramètres 0,98 / 0,2 du jeu ; sens
    de 0,2 supposé), robustesse figée ; dissipée → Rupture immédiate (wiki) ; les comidégâts ne sont
    pas réduits (le jeu dit « efficacité considérablement accrue », sans chiffre). Phase 2 : PV
    max +100 % (wiki). Ses Germes sont maintenant dans ennemis.json (SummonIDList).
  * Murata Graphia (Cavalier II) : Rancune enflammée — DGT de feu au début du tour ; si un PC est
    dispo, Extinction des feux (1 PC, 33 % de dissiper, sinon DGT de feu, le tour continue), sinon
    Résilience (tour passé). 0,3 × ATQ, 33 % et 2 tours = lecture des paramètres (hypothèse).
  * Personnel bananacadémique (Cavalier III) : entre avec ses 4 représentants (SummonIDList), PV
    partagés, noyau non ciblable (hypothèse : noyau « TheaterCore » sans robustesse) ; Canal de
    cours / de récréation (bascule quand un représentant est attaqué, capacités réservées à un canal,
    retour en cours) ; phase 2 : Gala de fin d'année (VIT 100, retardé de 15 % par Rupture d'un
    représentant — paramètres 100 / 0,15, hypothèse) qui dissipe Ruptures et contrôles, repasse tout
    en cours et lance le Rapport (−1 PC, vol d'énergie).
  * Vol d'énergie / de PC des capacités ennemies (« réduit leur énergie » : montant entier du jeu,
    ex. 15 ; sinon 10 % de l'énergie d'ultime, hypothèse).
  * Changement de phase : le surplus de l'action en cours est perdu (pas reporté sur la nouvelle
    barre).
  * Écailles, Perfectionnement, Brise-élan, Provocation : un cumul par attaque, plus par coup.
  * extraire_modes.py : champ `invocations` (SummonIDList) pour chaque ennemi (2842 → 4073 fiches).
  * Résultats réels : MdC 2 / 3 / 8 (réel 2 / 3 / 7), Fiction pure inchangée, Arbitrage
    Cav I 2 (réel ≤ 2), Cav II 3 (5-6), Cav III 1 (5-6), Échec et mat 3 (2). Cav II / III restent
    trop rapides : à revoir après le recalage avec les cônes cochés.

- **2026-12-02** — version 1.30.0 : effets exclusifs « au compte » et alliés à terre.
  * Le jeu n'en compte que trois (recherche du motif « Après avoir obtenu X ou lorsque X est dans
    l'équipe » dans les textes FR) : Castorice, Aiôn ★ Aha, Louve d'argent Niv. 999. Ils sont
    actifs dès que le perso est sur le compte (`globauxDuCompte`, fixé à chaque calcul par le
    worker), même hors de l'équipe.
    - Castorice — Cocon lunaire : une fois par combat, les alliés qui subissent un coup fatal
      pendant cette action ne tombent pas ; au début de leur tour suivant, ils tombent si leurs PV
      n'ont pas augmenté et qu'ils n'ont pas reçu de bouclier. Hypothèse : en Cocon, un nouveau coup
      ne les met pas à terre avant ce jugement.
    - Aiôn ★ Aha : la VIT de base du Moment d'Aha passe de 80 à 94 (VIT de base d'Aiôn).
    - Louve d'argent Niv. 999 — Pare-feu : après un contrôle ennemi sur un allié, tous les alliés
      sont immunisés aux contrôles ennemis pendant 1 tour, une fois par vague.
  * Mode rencontre : les alliés peuvent maintenant tomber à terre (avant : PV bloqués à 1 et
    surcharge, hérité du modèle de l'Ombre). Aile du néant garde son effet ; le Bain de sang passe
    par le Cocon lunaire. L'objectif « aucun personnage à terre » devient réellement simulé.
  * Traces innées de l'Allégresse : d'après les textes du jeu, elles s'activent pendant l'Ascension
    de l'Allégresse (ultime d'Aiôn ★ Aha en combat), pas à la simple possession d'Aiôn ; c'est déjà
    simulé (`s.facettes`).
  * Résultats réels inchangés (MdC 2 / 3 / 8, FP 23180 / 22367 / 40000, Arbitrage 2 / 3 / 1 / 3),
    aucun allié à terre sur les équipes du joueur, comme en jeu.

- **2026-12-02** — version 1.31.0 : téléphone et défilement.
  * Plus de défilement horizontal sur téléphone : la grille de la page (`.vue`) ne s'élargit plus
    sur un contenu large (colonne `minmax(0, 1fr)`), segments et sous-onglets passent à la ligne,
    listes déroulantes et tableaux bornés à l'écran, tuiles plus petites sous 560 px. Vérifié à
    360 px de large (Chrome sans interface) sur toutes les pages, la fiche perso et l'écran des cônes.
  * Cocher ou régler un cône ne ramène plus en haut : un nouveau rendu de page (synchro, fermeture
    de fiche) garde la position ; et la relecture du dépôt après un envoi ne redessine plus la page
    pour un simple changement d'ordre des clés (`Compte.adopter`).
  * Traces innées de l'Allégresse : actives pendant les Facettes d'Aiôn ★ Aha, et en permanence si
    Aiôn est sur le terrain et E2 ou plus (hypothèse, d'après le texte « active les Traces innées de
    tous les personnages Allégresse » et les fuites de l'E2). Ex. : Score caché de Louve d'argent
    Niv. 999 au-delà de la limite.
  * Personnel bananacadémique : les 5 ennemis sont ciblables (confirmé par le joueur).

- **2026-12-02** — version 1.32.0 : fiche de tous les boss de la saison et nouvelles mécaniques.
  * Sources : textes et paramètres du jeu (MonsterSkillConfig), statuts ennemis du jeu
    (MonsterStatusConfig, récupéré du dépôt de données), wiki HSR, guides (game8, allthings, icy-veins,
    jovixie, hsrtierlist). Constat utile : quand le wiki chiffre un effet, il reprend exactement les
    paramètres du jeu (ex. Juge de l'Oubli [0,5, 2, 0,5, 0,2]) ; les paramètres non documentés restent
    des hypothèses.
  * data/modes/boss.json : une fiche par boss actuel (MdC 1036, Fiction pure 2028, Ombre 3022,
    Arbitrage) : mécanique résumée, « simule » (oui / partiel / non) et « aRelever » (valeurs à lire
    en jeu).
  * Juge de l'Oubli (lu dans le texte du jeu) : en Rupture, DGT subis +50 %, action retardée de
    200 %, 20 % de ses PV max en DGT à lui-même ; −60 de robustesse par Phasianus vaincu et quand
    Broyage / Scie touche une cible avec bouclier.
  * Voleur de flammes : 8 cumuls de −5 % de DGT subis, −1 par Réceptacle vaincu ; invoque un
    Réceptacle à chaque Tempête de la mort / Destin déclinant.
  * Gepard : Barrière sur un allié (annule tous les DGT sauf DoT jusqu'à la prochaine attaque reçue).
  * Arbitrage, Échec et mat : bénédiction du Roi aussi en Normal (hsrtierlist) — Joie suprême
    (+30 Panache au 1er ultime de chaque perso) pour une équipe de l'Allégresse, sinon Baiser de fin
    (+25 % d'énergie à tous au 1er tour, DGT de compétence et d'ultime +40 %). Affichée sur la carte.
  * Résultats réels : MdC 2 / 3 / 7 (réel 2 / 3 / 7, exact), Fiction pure inchangée, Arbitrage
    Cav I 2 (≤ 2), Échec et mat 2 (2) ; Cav II 3 et Cav III 1 restent trop rapides (5-6 en vrai).

- **2026-12-02** — version 1.33.0 : niveaux de compétence réglables et cônes en attente.
  * Fiche perso → Traces : niveau de l'ATQ normale (1-6), de la compétence, de l'ultime, du talent et
    de la comicompétence (1-10), du mnémesprit (1-6), avec le bonus des eidolons 3 / 5 affiché. Avant,
    la simulation supposait toujours le niveau max. L'import par UID remplit ces niveaux (`skills` de
    Mihomo, bonus des eidolons retiré).
  * tools/extraire_niveaux_comp.py → domain/sim/niveaux-comp.js : paramètres de chaque compétence à
    tous les niveaux (StarRailRes). `nv()` rend la valeur au niveau choisi (+ eidolons) ; la
    comicompétence est mise à l'échelle par le rapport de son 1er paramètre (les kits de l'Allégresse
    écrivent leurs multiplicateurs en dur).
  * Conversation post-opératoire : soins prodigués +12-24 % pendant l'ultime. Retour aux ténèbres :
    après un coup critique, chance fixe de dissiper un bonus ennemi (la Barrière de Gepard est le seul
    bonus ennemi dissipable simulé).
  * Salle de l'oubli : les 15 niveaux de Belobog et les 6 du Xianzhou se simulent (95 moitiés
    vérifiées) avec les stats et capacités de chaque ennemi, de base, élite et boss (4073 fiches,
    2 sans capacité dans les données du jeu).

- **2026-12-02** — version 1.34.0 : cycles écoulés.
  * Les cycles affichés sont maintenant ceux du jeu : cycles ÉCOULÉS (finir pendant le 1er cycle =
    0 cycle), confirmé par le joueur. Avant, le simulateur comptait le cycle en cours (1 pour le
    1er), d'où un calage trop généreux d'un cycle. Une défaite compte toute la limite.
  * Recalage avec les mêmes résultats réels : Mémoire du chaos ×13 (2 / 3 / 7, exact), Arbitrage ×8
    (Cavalier I 1 pour ≤ 2, Échec et mat 2 pour 2 ; Cavaliers II et III encore trop rapides).
    Fiction pure et Ombre (en points) inchangées.

- **2026-12-02** — version 1.35.0 : Arbitrage, mécaniques de Murata et du Personnel bananacadémique.
  * Murata Graphia : Rancune enflammée selon le jeu (chance de base 200 %, 1 tour, 200 % ATQ de feu
    au début du tour ; Extinction des feux 1 PC, 33 % puis +30 % par échec ; sans PC, Résilience des
    flammes : tour passé, DGT subis −70 %). Avant, un tour passé redonnait un tour immédiat (bug).
    Peinture d'horreurs oniriques : 2 Rejetons, Royaume supra-humain (PV max +5 %, DGT +10 % par
    cumul, à 2 cumuls l'invocation agit tout de suite ; à l'extinction, 1 % des PV max de Murata et
    +1 PC). Ordre d'IA par phase (hypothèse). Ses invocations tombent avec elle et n'ont plus la
    Corrosion de la Voracité.
  * Rejeton du théophage : Festin sacrificiel (vole 50 % de l'ATQ, plafond 1000), 1/6 rendu par
    attaque reçue, dissipé après 6 attaques, une Rupture ou sa mort ; celui qui dissipe gagne 50 % de
    l'ATQ volée pendant 3 tours.
  * Personnel bananacadémique : hors du terrain, 5 représentants dans l'ordre du wiki (2
    Bananassistants), Ôdiapason avancé de 60 %. Canal de cours / récréation de chaque représentant
    (énergie, PC, avance d'action, ATQ, Soutien scolaire, Ralenti). Gala de fin d'année à la VIT du
    Personnel ; Rapport chiffré par le wiki (ATQ des singes +20 %, énergie −20 %, −1 PC, 200 % + 200 %,
    Ralenti, Brûlure). Les PV partagés ne comptent plus deux fois dans la barre totale.
  * Cavalier III, vague 1 : Matriarche (Gestation, Incubation, Frénésie −50 % de DGT subis, jusqu'à 4
    Enfants du vide avec Œil du Maelström, La pluie est née pour tomber tant qu'ils vivent, DGT aux
    voisins à la mort d'un Enfant) ; Serpentes volans (5 Tourbillons, Contre de couple à chaque
    attaque d'un perso, Vortex renforcé par les cumuls restants).
  * Chaos en milieu de partie (événement de combat de l'Arbitrage) : à partir du cycle 3, DGT finaux
    de l'équipe +50 % par cycle, cumulable.
  * Résultats réels inchangés à ×8 : Cav I 1 (≤ 2), Échec et mat 2 (2), Cav II 3 (5-6), Cav III 1
    (5-6). Les mécaniques ne suffisent pas : l'écart est propre aux équipes (voir calage.json).

- **2026-12-02** — version 1.36.0 : vérification des kits des équipes de Phaénon et d'Achéron.
  * Ciblage des ennemis par Voie : déjà en place (aggro des fichiers du jeu, 75 Chasse / Érudition,
    100 Harmonie / Nihilité / Abondance, 125 Destruction, 150 Préservation), tirage au prorata.
  * Phaénon (textes du jeu) : Calamité en mode rencontre : les vrais ennemis du terrain agissent (avant, le modèle de boss
    générique de l'Ombre jouait à leur place et remettait la cible hors Rupture avec 800 de
    robustesse), Fléaux = nombre d'ennemis, +1 Calcinâme par ennemi. Frappes aléatoires de Fondation
    et du contre sur tous les ennemis du terrain. E1 : +1,5 % de VIT héritée par ennemi vaincu (84 %
    max). E6 : 6 Flammes divines au départ (+1 de la trace).
  * Achéron : Rêve flétri gagné à chaque capacité d'un allié qui applique un malus (Stupéfaction de
    Kafka, Arcanes / Épiphanie / DÉF réduite de Cygne noir, Ivresse et Coup de fouet de Gallagher) —
    avant, seuls sa compétence et Pela / Jiaoqiu le chargeaient. Ultime : chaque Lame de pluie touche
    aussi tous les ennemis (60 %), comme le total du jeu (372 % sur la cible, 300 % sur les autres) ;
    Âme de tonnerre +30 % / +60 % / +90 % lame après lame.
  * DGT additionnels de Robin (Concerto) et de la zone de Tribbie en mode rencontre : formule des
    vrais ennemis (RÉS, Rupture, calage). Avant, la formule du boss de l'Ombre (×0,5 hors Rupture,
    sans calage) les rendait presque nuls.
  * Conséquence : les équipes de Phaénon et d'Achéron sont plus fortes qu'avant dans tous les modes
    (MdC Phaénon 3 cycles pour 7 réels, Fiction pure Achéron 40 000 pour 30 120). L'ancien calage
    tenait en partie grâce aux bugs ; recalage à faire avec l'inventaire de cônes.

- **2026-12-02** — version 1.36.1 : le Draco spiritus de Dan Heng • PT agit bien pendant Khaslana
  (confirmé en jeu par le joueur) : retour au comportement d'avant la 1.36.0.

- **2026-12-02** — version 1.37.0 : vérification de l'empilement des bonus, DGT perdus avec moins de 3 ennemis.
  * Formule vérifiée (wiki HSR « Damage » et « Elation DMG ») : base × multiplicateur × CRIT ×
    (1 + somme des bonus de DGT) × DÉF (réductions et DÉF ignorée additionnées) × RÉS (PÉN
    additionnées) × (1 + somme des vulnérabilités) × réductions de DGT (multipliées entre elles) ×
    0,9 hors Rupture. Comidégâts : 7 535 au niv. 80 × multiplicateur × CRIT × (1 + Allégresse) ×
    (1 + 5 × Panache / (Panache + 240)) × (1 + s'égaient) × DÉF × RÉS × vulnérabilité, sans bonus de
    DGT ni ATQ. Le simulateur suit déjà cet ordre : rien à changer dans l'empilement.
  * Deux vraies erreurs trouvées en mode rencontre : les DGT « répartis de manière équitable entre
    tous les ennemis » étaient coupés en 3 parts même avec 1 ou 2 ennemis (1/3 ou 2/3 perdus :
    Louve d'argent Niv. 999, Dahlia, frappe finale et Fondation de Khaslana…) ; les coups à cible
    unique tirés vers un emplacement vide (rebonds, cibles aléatoires) étaient perdus.
  * Multiplicateurs recalés : Mémoire du chaos ×13 → ×8, Fiction pure ×6 → ×4, Arbitrage ×8 → ×4.

- **2026-12-02** — version 1.38.0 : durée des cycles selon le mode.
  * Mémoire du chaos : 150 VA puis 100 VA, et chaque nouvelle vague remet le cycle en cours à 150 VA
    (sans changer son numéro). Fiction pure : 150 puis 100, sans remise à zéro. Arbitrage d'anomalie :
    1er cycle de 300 VA, gardé d'une vague à l'autre, puis 100 VA. Avant, tous les modes comptaient
    150 puis 100 en continu : le simulateur comptait trop de cycles en Mémoire du chaos et en Arbitrage.
  * Limite de cycles suivie cycle par cycle (plus d'AV fixe).
  * Multiplicateurs recalés : Mémoire du chaos ×6, Arbitrage ×3, Fiction pure ×4.

- **2026-12-02** — version 1.38.1 : cônes de Phaénon et de Sunday, DoT de Rupture.
  * Compte : Phaénon porte Thus Burns the Dawn S1 et Sunday A Grounded Ascent S1 (confirmé par le joueur).
  * VIT de BASE augmentée par le cône (Thus Burns the Dawn +12) : 106 pour Phaénon, ce qui raccourcit
    la transformation en Khaslana. Soleil ardent (DGT +60 %) seulement pendant Khaslana, plus en permanence.
  * DoT posés par la Rupture (Saignement, Brûlure, Stupéfaction, Faille du vent) : ce sont des DGT de
    rupture, sans les bonus de DGT du perso (avant : multipliés par ses +X % DGT, jusqu'à ×3).

- **2026-12-02** — version 1.38.2 : stats de l'équipe de Phaénon relevées sur les captures.
  * Phaénon : Capitaine des mers déchaînées (4 pièces supposées) + Arène rutilante, base exacte
    (perso + cône : ATQ 1270, VIT 106). Sunday : Supplice du prêtre + Lushaka, base exacte. Robin VIT 120.
    Stats affichées identiques à celles déjà enregistrées (ATQ, CRIT, VIT).
  * Le set « Supplice du prêtre » (nom français) est reconnu comme Épreuve revécue du sacerdos.
  * Sans multiplicateur, l'équipe de Phaénon (données complètes) met 15 cycles en Mémoire du chaos
    pour 7 en vrai : écart ×2 environ, contre ×6 pour les équipes dont les cônes / eidolons manquent.

- **2026-12-02** — version 1.38.3 : import de la vitrine (UID masqué) par GitHub Actions.
  * 8 persos mis à jour depuis Mihomo : Kafka, Ruan Mei (Messager 4 pièces), Dan Heng • PT, Feixiao
    (E0, Exploration de la mer stellaire S5), Aha (E1, L'Odyssée de Champi S5, Actrice des songes
    étoilés 4 pièces), Hook, Natasha, March 7th (Imaginaire). Aha et March 7th rattachés à leur fiche
    existante (pas de doublon).
  * Le lien HoYoLAB (carnet de combat) ne se lit pas sans session HoYoLAB : à la place, faire tourner
    les persos dans la vitrine du profil (8 à la fois) puis relancer l'import UID.

- **2026-12-02** — version 1.39.0 : fiches HoYoLAB du compte (77 captures).
  * Eidolons et niveaux de toute la liste « Mes personnages » ; cône (superposition, niveau), stats du
    panneau et base (perso + cône) pour 52 fiches détaillées. 7 persos ajoutés : Cérydra, Jade, Dr Ratio,
    Pérégrine (Fugue), Herta, Micha, Yukong. Sunday E0, Louve d'argent Niv. 999 E2, Yao Guang E1.
  * Niveaux de compétence relevés puis ramenés SANS les bonus d'eidolon (le simulateur les rajoute) :
    Louve d'argent Niv. 999 compétence 7, Gallagher ultime 8, Welt 2/3/3/3, Dr Ratio 4/6/6/8, Bailu 1/1/1/1…
    Le Pionnier·ère Souvenir (rmc) n'a pas d'identifiant de jeu dans la fiche : ses niveaux (tous au max)
    ne sont pas écrits.
  * Import Mihomo : la foudre s'appelle « thunder_dmg » chez Mihomo ; elle n'était pas lue (Kafka
    passe de 24 % à 62,9 % de DGT foudre, comme sur son panneau).
  * Écart connu (test_sim) : Castorice / Sunday / Pionnier·ère / Luocha en Ombre (nœud 2) : AV médiane
    simulée 1544 → 1397 pour 1632 en vrai, donc le simulateur devient trop OPTIMISTE (AV plus basse =
    meilleur ; corrigé en 1.40.0, la première rédaction disait l'inverse). Cause : la régén. d'énergie
    du Pionnier·ère (+24,4 %) et les soins de Luocha (+34,5 %), désormais connus, accélèrent l'équipe.
  * Les sets de reliques ne figurent pas sur les captures : ceux enregistrés restent inchangés.

- **2026-12-02** — version 1.40.0 : builds par perso, source des stats simulées.
  * domain/sim/builds.js : « Mes reliques » (panneau réel), « Guide » (guides.js, généré ; vide pour
    l'instant) et builds perso (perso.builds, perso.buildChoisi). Un build = stats du panneau AVEC ses
    sets + sets + cône ; « sans bonus de sets » = panneau − bonus de panneau des sets (base sur laquelle
    les autres sets sont essayés). Le build « Guide » est ramené au cône que le perso porte vraiment.
  * Fiche perso, onglet Builds : choisir, copier, modifier (stats, 4p ou 2p+2p, planaire, cône parmi les
    siens), supprimer ; tableau avec / sans bonus de sets mis à jour pendant la saisie.
  * Bloc « Simulé avec » (Équipes, Palier, Top 3 et simulations des modes) : stats « mes reliques »,
    « guides » ou « build choisi sur chaque fiche », en plus des eidolons simulées. Rien n'est écrit
    dans le compte : seule la copie envoyée au calcul change.
  * Inventaire de cônes : un exemplaire par perso qui le porte (L'Odyssée de Champi sur Aha et Yao Guang
    = 2). Cônes vérifiés reconnus par leur nom français (Victoire éclair, Timing parfait…) et par
    l'identifiant du jeu : six cônes portés n'étaient pas reconnus (leurs effets n'étaient pas simulés).
  * Correction de 1.39.0 : avec les vraies stats, Castorice / Sunday / Pionnier·ère / Luocha est simulée
    trop VITE (AV ≈ 1320 contre 1632 en vrai), pas trop lentement.

- **2026-12-02** — version 1.41.0 : builds « Guide » (47 persos).
  * data/reference/guides.json : pour chaque perso, premier set de reliques, planaire et cône du guide
    Icy Veins (« Best Builds »), première stat principale de chaque emplacement, et le tableau
    « Recommended Endgame Stats » recopié tel quel. tools/generer_guides.mjs en tire guides.js :
    base perso + cône (niv. 80), traces mineures, stats principales 5★ +15, bonus de panneau des sets
    et du cône ; une stat visée par le guide vaut max(calcul, cible). Règles de lecture dans le fichier.
  * Build « Guide » ramené au cône que le perso porte (base et bonus du cône échangés) : Kafka avec
    Juste de la patience au lieu d'Avant que le tutoriel ne commence.
  * Lectures douteuses marquées « à vérifier » (affichées sur la fiche) : Achéron, Arlan, Dan Heng,
    Robin, Sushang.
  * Pas encore de guide (pages Icy Veins refusées pendant la collecte) : Aha, Dan Heng • IL, Herta,
    Himeko, March 7th (Chasse), Micha, Pela, Ruan Mei, Serval, Tingyun, Xueyi, Pionnier·ère Souvenir.

- **2026-12-02** — version 1.42.0 : sets, planaires et cônes essayés dans chaque simulation de mode.
  * domain/sim/equipement.js : pour chaque perso d'une équipe trouvée (coéquipiers fixés, mêmes combats) :
    tri de chaque configuration de reliques (4p des sets utiles au kit, 2p+2p des bonus utiles), de
    chaque planaire et de chaque cône possédé de sa Voie (2 combats) → 3 reliques × 3 planaires → 5 sets
    × 5 meilleurs cônes = 25 équipements (3 combats) → 5 gardés. Puis : cônes attribués par gain
    décroissant, un exemplaire par perso ; chaque perso revérifie ses 5 équipements avec ceux de ses
    coéquipiers ; jamais pire que l'équipement enregistré. Simulation finale à 24 combats.
  * Sets essayés seulement si les sets actuels sont connus (sinon leurs bonus, déjà dans le panneau, ne
    peuvent pas être retirés) : « sets non essayés » sous le perso. Les cônes sont toujours essayés.
  * calcul.js : simulerMode répartit les parties (1 worker chacune), puis les persos (1 tâche chacun)
    sur min(8, cœurs − 1) workers ; le tri s'arrête à 25 s (BUDGET_MODE_MS). Mesuré ici sur 1 cœur :
    Mémoire du chaos ≈ 7 à 11 s, Fiction ≈ 6 s, Ombre ≈ 4 s, Arbitrage ≈ 7 s, Chaos stellaire ≈ 18 s.
  * modes.js : meilleuresEquipes découpée (chercherPartieMode, combinerEquipesMode, optimiserMembreMode,
    finirMode) ; même résultat sur un seul fil quand les workers manquent. attribuerCones est conservée.
  * Le calage (parMode) date d'avant l'optimisation d'équipement et les vraies stats : à refaire.

- **2026-12-02** — version 1.43.0 : sets de reliques relevés sur les captures HoYoLAB.
  * HoYoLAB n'affiche pas le nom des sets : chaque pièce (6 emplacements, 58 fiches) est comparée aux
    images du jeu (StarRailRes icon/relic, écart quadratique sur le masque de l'icône, petite recherche
    d'échelle et de décalage ; emplacements vides repérés par la couleur du bandeau). Écart net entre
    1re et 2e correspondance ; contrôles : les 6 persos importés par UID (Aha, Dan Heng • PT, Kafka,
    Ruan Mei, Feixiao, March 7th) et 8 persos déjà saisis retombent sur les mêmes sets ; bonus de DGT
    du panneau cohérents (Herta +10 % glace du Chasseur 2p…). Deux cas revus à l'œil (Sampo pieds
    = Championne de boxe, Natasha corde = Station de scellement).
  * compte.json : `sets` (bonus actifs, 2p dès 2 pièces, 4p dès 4) et `piecesRelevees` (set, stat
    principale, niveau, rareté ; sous-stats non relevées). `sansReliques` pour les 9 persos sans pièce.
  * plat() lit les stats principales relevées (tête manquante = 0 PV plat, pièces +0…).
  * equipement.js : les sets sont essayés dès que les pièces sont relevées, même sans bonus actif.

### 1.44.0 — Multiplicateurs : chasse aux écarts par kit (2026-12-02)

Diagnostic à ×1 (`/tmp/maj/diag.mjs`, DGT par coup et par source) : l'écart n'était pas global mais propre aux équipes. Corrections, toutes tirées des textes du jeu ou des données :

- **DoT en mode rencontre** (`battle.js`) : les clés de DoT « x:boss / x:L / x:R » sont ramenées à l'ennemi réel (Proxy sur `s.dots`), sinon les kits ne retrouvaient jamais leurs DoT (Hysilens posait toujours vent + brûlure, cumuls de Faille perdus). Les DoT frappent l'ennemi où ils sont posés (`d.ennemi`), `detoner(f, cible)` compare par ennemi, `nbDotsSur()` (Prisonnier, nombre de malus).
- **Cygne noir** : Arcanes propres à chaque ennemi (cumuls, tic à son tour, 180 % aux voisins, cumuls divisés par 2 hors Épiphanie) ; Épiphanie = +25 % de DGT subis pendant le tour de l'ennemi (vulnérabilité), suivie par ennemi (`e.epi`).
- **Hysilens** : zone limitée à 8 DGT **par ennemi**, compteur remis à zéro au début de son tour et après chaque attaque alliée (avant : 8 au total) ; DGT de zone à 80 % pleins même sur détonation ; E1 = 2e instance du même état (jusqu'à 8 états par ennemi) ; détonation de l'ultime sur tous les ennemis.
- **Kafka** (kit renforcé, Prydwen) : E2 +33 % ; E1 après chacune de ses attaques, en vulnérabilité ; compétence 75 % sur la cible et 50 % sur les adjacents ; suivi sur sa cible seulement.
- **Cônes** : Érosion de *Juste de la patience* (DoT de foudre 60 % ATQ) ; Envoûtement du cône de Hysilens en « DoT subis » (vulnérabilité). `vuln_add` ajouté à `hit()`.
- **Soigneurs** : `reserveSoin(low)` — sous 50 % de PV, le soin prend un PC même si les DPS en manquent (Gallagher ne soignait jamais dans l'équipe DoT).
- **Arbitrage** : `extraire_modes.py` lit aussi `InfiniteEliteGroup` (absent jusqu'ici) → PV ×4 à ×13 et ATQ ×1,1 des 244 ennemis de l'Arbitrage (avant ×1).

Résultats à ×1 → nouveau calage (`calage.json`) : Mémoire du chaos ×6 → ×2 (2 / 2 / 8 cycles pour 2 / 3 / 7), Fiction pure ×4 → ×2 (85 135 pour 91 640), Arbitrage ×3 (Cav II perd encore, Cav III 4 pour 5-6), Ombre ×42 inchangé (mécaniques de saison de l'Ombre absentes du mode rencontre).

### 1.44.1 — Brasérosaure de la Troupe Chocmar (2026-12-02)

L'IA générique faisait tourner toutes ses capacités offensives, dont Grillade (620 % sur toute l'équipe) **et** Accident de cuisine (600 %, qui frappe en jeu sa propre équipe) : l'équipe DoT du Cavalier II mourait vers 440 VA. `boss.json` : entrée `four` (seuil 6) ; `encCoup` : +1 Chauffage par attaque subie (une fois par action) ou DoT subi, action immédiate (Allumage) au seuil hors charge ; `iaNommee` : fin de charge = Grillade si < 6 cumuls, sinon Accident de cuisine sur sa propre équipe. Cavalier II à ×3 : plus aucun allié à terre, avancement 15 % → 81 % (perd encore aux cycles, Murata 2 phases non atteint à temps). DÉF −30 % de l'Accident non simulée.

### 1.44.2 — Ombre nœud 1 : Lavage vapeur et Pommy (2026-12-02)

`boss.json` « Le conducteur martyr » : `lavage` (wiki Fandom : +30 % de DGT, 2 / 4 cumuls à −44 % / −22 % en phase 1 / 2, sortie 10 % PV max ; Pommy 80 charges, 1 par Panache) ; `pommyCharge()` appelé par `gainPanache()`. Lavage en 1re action de rotation (hypothèse : le wiki dit seulement « périodiquement »). Non simulés : ATQ normale du Pommy (Panache), Escadron Aurora (immunités, Faiblesse protégée). Effet à ×1 faible (870 → 982 points pour 3 752) : calage Ombre ×42 inchangé.

### 1.45.0 — Bénédictions de l'Ombre (2026-12-02)

Cause trouvée d'une grosse part de l'écart de l'Ombre : en mode rencontre, la bénédiction choisie par nœud n'était jamais appliquée (`installerRencontre` remettait `s.buff` à `cfg.buff`, jamais rempli). `moitiesDe` attache `buffsNoeud` (liste n° du nœud dans `saison.buffsAuChoix`) ; `simulerMoitie` essaie chaque bénédiction simulée et garde la meilleure (`r.buffOmbre`). Ajouts au moteur : « chute » (DGT de compétence et d'ultime +50 %, +10 Panache par ultime) et « heure » (Allégresse +10/20/30/60 % selon le nombre de persos de l'Allégresse). Nœud 1 à ×1 : 982 → 2 429 points (réel 3 752 ; ~×2,5 suffirait). Nœud 2 (Guide de la putréfaction) : l'équipe Castorice meurt vers 340 VA en mode rencontre (le boss n'y a pas son modèle : Rêve de mort, Bulle, Parfum) → calage Ombre ×42 gardé tant que ce nœud n'est pas fait.

### 1.46.0 — Ombre nœud 2 sans multiplicateur (2026-12-02)

`simulerMoitie` (ombre) : si la moitié contient le Guide de la putréfaction, `ombreGuide()` joue le modèle dédié du moteur (`simulate`, mode boss) avec H = PV du jeu (29 696 933), K = 5 (dernier paramètre de « Rêve de mort imminente », hypothèse), Hh = 5 % (non publié). Wiki Fandom vérifié : réduction 90 %, Bulle 0,2 % par 1 % de PV perdu, sortie du Parfum = 15 % PV max, bras −3 %. Résultat à ×1 : Castorice / Mem / Tribbie / Luocha 2 418 (réel 2 745-2 849, records), Castorice / Sunday / Mem / Luocha 2 337 (réel 2 368). Calage Ombre ×42 → ×2,5 (ne joue plus que sur le nœud 1).

Piste ouverte : le modèle boss est juste à ×1, alors que le mode rencontre demande ×2 à ×3 partout (MdC 2, Fiction 2, Arbitrage 3, Ombre nœud 1 2,5) → chercher un écart propre au mode rencontre.

### 1.47.0 — Recherche sans limite (2026-12-03)

Demande : « va jusqu'au bout pour trouver la meilleure des meilleures teams ». `BUDGET_MODE_MS` = Infinity, `chercherPartieMode` sans budget d'évaluations ni limite de pas (montée jusqu'à l'optimum local de chaque départ), 100 candidats par partie (40 avant), `TOP` = Infinity (tous les sets et cônes retenus au tri croisés). Durée mesurée sur 1 cœur (Mémoire du chaos) : ~7 min (avant ~17 s) ; divisée par le nombre de cœurs dans le navigateur.

### 1.48.0 — Salle de l'oubli façon jeu (2026-12-03)

Nouveau `assets/js/ui/salle.js` (onglet par défaut du mode « Salle de l'oubli », ex-Mémoire du chaos ; l'ancienne page reste sous « Données ») : navigation verticale Mémoire du chaos / Xianzhou (saison 900) / Belobog (saison 100), menu déroulant doré des saisons datées, chemin de cristaux (CSS clip-path, hauteur en sinus) avec numéro et 3 étoiles = objectifs atteints par la dernière simulation de l'étage. Fiche d'étage en voile plein écran : roster du compte (clic = place sélectionnée ou première libre), effet, objectifs, « Configuration de l'équipe » avec `selectStats()` (nouveau dans scenario.js), une ligne par moitié (tête du boss > élite > plus gros PV, niveau, Types recommandés, 4 places), « Simuler mes équipes » (`simulerMoitie`, 12 combats par moitié) et la recherche automatique existante (`blocSimulation`) repliée. Le message « la simulation de ce mode n'existe pas encore » (faux) est retiré.

### 1.49.0 — Fiction pure façon jeu (2026-12-03)

`salle.js` généralisé (`MODES_JEU` : chaos → cristaux, fiction → oiseaux de papier en clip-path, scène dorée). Fiction pure : section « Fiction pure » (étages 1-4 de la saison choisie, menu des saisons) et « Nœud stellaire » (étage 99, présenté comme réinitialisé chaque semaine d'après l'utilisateur). Score total sous chaque oiseau, étoiles sur les points (« Obtenir X points »). Onglet par défaut « Fiction pure », ancienne page sous « Données ». Fiction pure et Fantômes de l'apocalypse rangés sous « Trésors de lumière » sur l'accueil.

### 1.50.0 — Fantômes de l'apocalypse façon jeu (2026-12-03)

`salle.js` : `dessinerOmbre()` (portraits des deux boss en grand, emblème, temps restant, cartes de nœud blanches avec score médian simulé et équipe placée, barre des difficultés 01-04 avec score total et étoiles). Clic sur un nœud → `fiche()` commune (2 nœuds, points, bénédiction choisie automatiquement par `simulerMoitie`). Sous-onglet « Fantômes » par défaut du mode.

### 1.51.0 — Arbitrage d'anomalie façon jeu (2026-12-03)

`salle.js` : `dessinerArbitrage()` (sol en damier en perspective CSS, portrait du boss d'Échec et mat en fond, Cavaliers ♞ et Échec et mat ♚ cliquables avec leurs étoiles, totaux ✦ /9 et ✧ /3). Saisons sans dates dans les données : la plus récente (id max) par défaut. Fiche commune : particularités du niveau affichées, étoiles « en X cycles ou moins » (`auPlus`). Sous-onglet « Échiquier » par défaut.

### 1.52.0 — Prise en main sur téléphone (2026-12-03)

Bloc `@media (max-width: 760px)` en fin de style.css, ordinateur inchangé. Captures 390 × 844 vérifiées (Salle de l'oubli, Fiction pure, Fantômes, Arbitrage, fiche d'étage). Fiche : `.fiche-jeu` en colonne plein écran (100dvh, défilement unique), panneau en premier, roster ensuite (`scrollIntoView` quand une place est choisie), aide « Touche une place puis un perso » en tête du roster, places 58 px, bouton Simuler pleine largeur ≥ 44 px. Sous-onglets sur une ligne défilante. Arbitrage en grille 2 colonnes (roi en haut), fond du boss atténué ; Fantômes : boss atténués, cartes pleine largeur, difficultés 2 × 2.

### 1.53.0 — Graphismes des modes (2026-12-03)

Dessins originaux en SVG dans `salle.js` (`SVG_CRISTAL` ×3 variantes à facettes, `SVG_OISEAU` origami, `SVG_CAVALIER` pièce cornue aux yeux rouges, `SVG_ROI` à halo, `SVG_CAGE`), insérés par `svg()` (chaînes constantes). Décors CSS : `.moc-tunnel` (anneaux + conic-gradient en rotation lente, coupée si « réduire les animations »), `.pf-planete` (planète + orbite) et cage dorée en Fiction pure, lueurs rouge/bleue en Arbitrage. Tailles réduites sous 760 px.

### 1.54.0 — Décors du jeu (2026-12-03)

`tools/extraire_decors.py` : chemins lus dans les tables du jeu (ChallengeMazeGroupExtra / ChallengeGroupConfig pour la Mémoire du chaos, ChallengeStoryGroupExtra pour la Fiction pure, ChallengeBossGroupConfig pour l'Ombre, ChallengePeakGroupConfig pour l'Arbitrage) et images de umaichanuwu/StarRailTextures (spriteoutput), réduites en WebP dans `assets/img/decors/` (67 images, 4,9 Mo) ; `data/decors.json` = saison → image. Le dépôt de textures est plus ancien que le jeu 4.7 : sans l'image exacte d'une saison, la plus récente du même genre (ex. bannière d'Arbitrage 4007 pour la saison 11). `salle.js` : `fondJeu()` en fond de scène (voile sombre pour la lisibilité), `iconeJeu()` dans la navigation (Mémoire du chaos / Xianzhou / Belobog, Fiction pure) et en emblème (Ombre, Arbitrage). Les décors CSS/SVG restent en repli sans image.

### 1.55.0 — Figures officielles (2026-12-03)

`tools/extraire_figures.py` : cristal (ChallengeTierceUpdatePicture), oiseau de papier (ChallengeStoryTierceUpdatePicture, + pixels clairs) et cavalier (ChallengePeakPanelBanner) détourés par OpenCV GrabCut → `assets/img/decors/figure_*.webp` (~60 Ko), référencés dans `data/decors.json.figures`. `salle.js` : `figure()` (image officielle, SVG en repli). CSS : cristal teinté bleu pour la Mémoire du chaos (hue-rotate) avec rotations par étage, oiseaux inclinés, Échec et mat = cavalier teinté bleu et plus grand. Mobile : plateau de l'Arbitrage en 3 colonnes, Échec et mat centré au-dessus.

### 1.55.3
- Mémoires de Xianzhou / Belobog : les étages n'ont pas de champ « etage » ; le numéro vient désormais de « Niv. N » (cristaux, tri, titre). 1.55.2 avait été publiée sans le correctif.

### 1.56.0
- Nœud stellaire = difficulté renforcée du dernier étage, pas un mode à part : section « Nœud stellaire » retirée de la Fiction pure, cristal ★ retiré partout ; curseur « Nœud stellaire » dans la fiche du dernier étage (MoC, PF, AS). Activé, la fiche utilise moitiesDe(…, "stellaire") : objectifs, réserve de cycles/points et moitié supplémentaire du nœud ; résultats rangés sous une clé distincte (|s).

### 1.56.1
- Fiche d'étage (PC) : la grille ne bornait pas la hauteur de ses colonnes, donc ni le panneau ni la liste ne défilaient. max-height 92vh + min-height 0 sur .fiche-roster et .salle-panneau ; grid-auto-rows max-content pour garder les portraits carrés.

### 1.56.2
- blocSimulation(ctx, mode, saison, etage, forcee) : avec forcee, le segment Normale/Stellaire est masqué et la difficulté imposée ; la fiche d'étage passe celle du curseur « Nœud stellaire ». L'onglet Données garde le segment.

### 1.57.0
- equipement.js TOP = 3 : croisement final 3 meilleurs sets × 3 meilleurs cônes (au lieu de 9 sets × tous les cônes). Mesure Fiction pure (compte de data/compte.json, équipes fixées) : 733 → 520 évaluations pour 8 persos, ~3,7 s → ~2,9 s ; la recherche d'équipes (~134 s) reste l'essentiel du temps.

### 1.57.1
- Régression de 1.56.1 sur mobile : min-height 0 laissait le panneau (flex colonne) rétrécir à 400 px, la liste des persos recouvrait « Simuler ». flex-shrink 0 sur .salle-panneau et .fiche-roster dans le bloc mobile.

### 1.58.0 — corrections de la revue des kits
- MoC (Rencontre.lireBenediction) : DGT +x % par type d'attaque (basic/ult/fua), DGT CRIT de l'ultime (1032), Turbulence mémorielle (frappes ajoutées par action du bon type, cumul max, DGT réels au début de chaque cycle sur un ennemi aléatoire en % des PV max ; % [sbire, élite, boss] = [0,12 ; 0,02 ; 0,012] tirés de MazeBuff ParamList 3030145/46/50, ordre des rangs supposé), Tempête purificatrice (1034 : Chasse/Érudition aléatoire avancée de 100 % et DGT +80 % 1 tour), Tourbillon euphorique (1035 : comidégâts 100 % du perso en position 1 pendant le Moment d'Aha, s'il n'est pas de l'Allégresse). cfg.buffId transmis.
- Ombre : Empire de la richesse, Terre de fertilité, Génie littéraire, Félicité rayonnante.
- Arbitrage : Le Marteau et l'Enclume codé (soin/bouclier d'un allié → DGT subis −25 %, PÉN +20 % 2 tours ; bouclier détecté quand il grossit) ; la bénédiction du Roi est choisie par simulation (Joie suprême seulement avec l'Allégresse).
- Fiction pure Fever : bénédiction choisie par simulation (Fan seulement avec mnémesprit, Euphorie seulement avec l'Allégresse). Note : départage par AV restante quand une moitié plafonne à 40 000.
- appliqueSi(s, src, base, cible) : RÉS aux effets réelle de la cible en rencontre (données du jeu), 40 % seulement pour le boss du modèle simple. Arcanes de Black Swan (talent, trace, E6) : chance de base par cible.
- Énergie non fixe × (1 + régén.) : Gallagher E1, Moze E1, Jiaoqiu trace, Tribbie (départ + 1,5/cible), Robin talent, Sunday départ, Dahlia talent. Commentaire Luciole corrigé.

### 1.59.0
- UI : base.js (Données des modes + Base) : .base-selecteurs en grille, .donnees-entete (nom + pastilles cycles / points / niveau / nœud supplémentaire), .donnees-objectifs (★, ✦ pour l'objectif spécial, « Pas plus de 0 personnage à terre » → « Aucun personnage à terre »), moitiés côte à côte (.donnees-moities.deux), faiblesses conseillées en icônes, étage par défaut = dernier étage hors nœud 99. Réglages : .reglages-grille + pastille d'état GitHub + aide des sauvegardes. Accueil : cartes sur l'image de la saison (data/decors.json, repli = dernière image du mode). Menu des saisons ancré à gauche (Arbitrage, mobile).
- Gallagher : soin du talent (Ivresse) × (1 + bonus de soins) ; compétence 1600 × (1 + bonus de soins) sans le ×1,4 hérité de la toute première version (il doublait le bonus de soins).
- Calage, état F = 1 après 1.58 : MoC 30 cycles vs 12 réels (Kafka : morts en vague 1), PF 54 400 vs 91 640, AA aucune victoire (Cavalier I : vague 1 en 230 AV, puis Yabuli bloque l'équipe), AS n1 2429 vs 3752. Déficit de DGT global ×2–3 en mode rencontre : il faut l'écran « Statistiques de combat » (DGT par perso) d'un combat réel pour le localiser.

### 1.60.0 — ultimes « dès que prêts »
- Trouvé grâce à la vidéo du joueur (MoC 1036 nœud 1 stellaire, Kafka · Hysilens · Black Swan · Gallagher) : en jeu, l'ultime de Hysilens part ~10 s après sa compétence et celui de Kafka juste après, pendant le tour ennemi ; le simulateur ne lançait un ultime qu'au tour de son propriétaire (énergie pleine à 63 AV, ultime à 115 AV). Battle.ultsPrets() : après chaque action (alliée, ennemie, boss), tout allié à énergie pleine lance son ultime (les conditions propres à chaque kit restent dans ult()).
- Relevés vidéo, vague 1 (≈ 1 cycle en jeu) : ≈ 7,75 M de DGT cumulés (Hysilens compétence 452 k, ultime 1,01 M ; Kafka ultime 982 k, compétences 232–574 k ; tours ennemis avec DoT 276–570 k). Simulateur après correctif : 7,05 M à 143 AV, vague 1 finie entre 143 et 187 AV.
- Écarts à F = 1 : MoC 30 → 21 cycles (réel 12 ; Kafka 12 → 4, réel 2), PF 54 400 → 60 989 (réel 91 640), AS n1 2429 → 2711 (réel 3752), AA toujours aucune victoire.
- Boss AS nœud 2 (modèle simplifié) recalé : H × 4,5, K × 1,5 par rapport à ensembleOrigine (erreur 181, records dans la plage).

### 1.60.1
- calage.json parMode : chaos 2 → 1,5 et fiction 2 → 1,5 (à ×1,5 : MoC 12 cycles = réel 12 ; PF 92 027 ≈ réel 91 640). Ombre (nœud 1) 2,5 et Arbitrage 3 inchangés : AS n1 3147 à ×2 (réel 3752) ; Arbitrage aucune victoire même sans plafond (Cavalier I : morts en phase Yabuli, ~8 M de DGT / 250 AV contre 11–16 M en jeu).
- Yabuli : la jauge de Barrière hémato-encéphalique (20 % des PV max, hypothèse) encaisse les DGT normalement ; la réduction de 98 % protège les PV derrière elle. Avant, la jauge était réduite de 98 % (≈ ×50 de PV effectifs).
- Pistes restantes : AS n1 (Aha · Louve Niv. 999 · Yao Guang · Dan Heng PT), Arbitrage (phase 2 de Yabuli « PV max +100 % » à confirmer sur les Cavaliers, Germes, survie), Castorice en PF (12 k contre 21,5 k réel).

### 1.60.2
- Vidéo de victoire (MoC 1036 nœud 1 stellaire, 2 cycles) : Hoolay porte « Arcanes ×99 ». Texte de la version renforcée : Arcanes « peut excéder la limite de cumuls ; les cumuls en excédent sont dissipés après avoir infligé des DGT ». Le multiplicateur compte maintenant tous les cumuls (le plafond 50 n'est appliqué qu'après le tic), en rencontre et dans le modèle boss.
- Kafka · Hysilens · Black Swan · Gallagher : 577 → ~520 AV ; à F = 1 : 4 cycles (réel 2). La phase Hoolay reste ~2× plus lente qu'en jeu (Hoolay a une IA générique : Folie lunaire, Colère, meute à modéliser).
- calage : fiction 1,5 → 1,25 (91 257 ≈ 91 640 ; mais Achéron plafonne à 40 000 contre 30 120 réel et Castorice fait 11 k contre 21,5 k : erreurs par équipe qui se compensent). chaos reste 1,5.

### 1.61.0 — Hoolay
- boss.json « Mukhtar guerrier borissien Hoolay » : meute (VIT fixe 105, agit dès l'apparition ; avant : un loup invoqué à CHAQUE tour de Hoolay, VIT 264) et folie (Soif de sang partagée, Folie lunaire à 6 : VIT +40 % Hoolay / +30 % loups, compte à rebours VIT fixe 105, meute retardée ; Colère 3 → 8 = Reflet sanglant, ramenée à 0 par les persos = robustesse −60 et Colère 4 ; Hoolay quitte la Folie en Rupture ; loups en Folie : 2 actions par tour pendant la Folie de Hoolay ; Dévore-lune en Folie : soin 40 % PV max). Sources : paramètres du jeu (Folie lunaire [0,4, 4, 6, 0,8], Hurlement à la lune [8, 3, 180, 4, 0,25]) recoupés avec le wiki fandom (Hoolay, Status Effect, Howling Casket). Reflet sanglant retiré de la rotation (uniquement par la Colère). Non chiffré, non modélisé : légère hausse de VIT de Hoolay par loup.
- Moteur : jetons d'ordre d'action (enc.jetons) ; bossData lu avant les passifs ; VIT en Folie conservée après Emprisonnement / Enrager.
- Vidéo de victoire (relevé des compteurs « Dégâts totaux ») : phase 1 de Hoolay ≈ 8 M cumulés (Hoolay + loups) en ~1 cycle, 13 événements > 370 k. Simulateur : mêmes ordres de grandeur par événement (350 k–1,2 M), mais ~2× moins d'événements par AV sur la vague 2 → Kafka 4 cycles à F = 1 (réel 2). Piste : fréquence des tours (VIT réelle des persos / des ennemis, actions supplémentaires) sur la vague 2.

### 1.61.1 — Kafka
- Talent (texte du jeu, version renforcée) : l'ATQ de suivi vise « la cible principale » de l'attaque du coéquipier ; avant, toujours l'ennemi central (« boss »). Trace « Épines » : DoT de CETTE cible déclenchés à 80 % sans être retirés (detoner). Stupéfaction posée sur cette cible.
- E1 (Prydwen, version renforcée : « When using an attack, 100% base chance… target takes 30% more DoT for 2 turns ») : appliqué par ennemi touché (chance de base contre la RÉS aux effets), décompté au tour de la cible ; avant, un drapeau global valable pour tous les ennemis. Kafka · Hysilens · Black Swan · Gallagher : ~520 → ~560 AV à F = 1 (le global surestimait).

### 1.61.2
- Vidéo (Hoolay, passage phase 1 → 2) : avant, Arcanes ×61 + 11 autres malus (Stupéfaction, Faille du vent, Brûlure, Saignement…) ; juste après, Arcanes ×25 seulement. Rencontre : au changement de phase, DoT et malus de la cible supprimés (Kafka E1, Épiphanie compris), Arcanes ramenées à floor(min(50, n) / 2). Avant, tous les DoT restaient. Kafka · Hysilens · Black Swan · Gallagher : ~560 → ~590 AV à F = 1.

### 1.61.3 — invocations et lecture de la vidéo de victoire
- Rencontre.invoquer(nom, par) : d'abord les invocations propres à l'invocateur (SummonIDList extrait au même niveau / difficulté / élite) ; avant, le même nom au niveau le plus proche, n'importe quelle rencontre (Dévore-lune à 90 781 PV d'une autre rencontre au lieu de 453 905).
- Folie lunaire : Hoolay agit immédiatement à l'entrée (bannière « Action supplémentaire » et deux icônes de Hoolay en tête de l'ordre d'action sur la vidéo ; wiki, version (Complete)).
- Lecture des repères de cycle de la vidéo de victoire (sablier 34 → 33 → 32 dans l'ordre d'action) : la vague 1 finit vers la fin du cycle 1 (≈ 150 AV) et le combat se termine dans le 4e cycle (≈ 420 AV). L'écran de fin affiche « Nœud 1 : Cycle 2 », qui est le RECORD du nœud (total 45 − 2 − 3 − 7 = 33 restants), pas cette run. Le jeu compte les cycles UTILISÉS (finir dans le 4e = 3) : cette run = 3 cycles (≈ 420 AV). Le simulateur compte de la même façon (cycles écoulés) et donne 4 à F = 1 (537–575 AV, fin dans le 5e cycle) : écart ≈ ×1,3 sur cette run typique (×2 sur le record). Le calage MoC/PF est fait sur des records (meilleures runs), d'où une partie du multiplicateur : à revoir avec des runs typiques.

### 1.61.4 — nouvelle vague en Salle de l'oubli
- Wiki fandom (Forgotten Hall) : « the Action Value elapsed will be reset to its initial value upon the start of a new wave or battle » ; HoYoLAB : le 1er cycle de chaque vague dure 150 AV. Le simulateur redonnait déjà 150 AV au cycle en cours, mais laissait les alliés à leur AV du moment : ils repartent maintenant d'un tour complet (10000 / VIT), sauf le Moment d'Aha (wiki « Aha Instant ») et Khaslana.
- Run vidéo (Kafka) : vague 1 ≈ 150–160 AV, vague 2 ≈ 320 AV (150 + 100 + ~70) → 3 cycles utilisés. Simulateur F = 1 : vague 1 ≈ 175–185, vague 2 ≈ 370 → 4 cycles. Écart ≈ ×1,15 sur cette run. Équipe Phaénon (nœud 3) : 12 cycles simulés à F = 1 contre 7 réels → prochaine cible.

### 1.61.5 — Hoolay (suite), Louve Niv. 999, analyse de la vague 1
- Meute (wiki fandom Hoolay) : « one summoned Wolftrooper has their action advanced forward by 85% (Phase 1 & 2), and the other … by 77% (Phase 2) » → 1 loup avancé de 85 % en phase 1, 2 loups (85 % / 77 %) en phase 2 (boss.json meute.avance).
- Louve Niv. 999 (effet de compte) : la vidéo montre « Malus dissipé : Emprisonnement » avec Pare-feu → le contrôle qui vient d'être posé est retiré (VIT rendue).
- Bug corrigé : Colère de Hoolay ramenée à 0 → casser(e, a, null) → DGT de rupture NaN. Élément de l'attaquant transmis.
- Comparaison vidéo (Kafka · Hysilens · Black Swan · Gallagher, nœud 1 stellaire) : vague 1 — mêmes nombres de tours alliés (Kafka 3, Hysilens 2, Black Swan 2, Gallagher 3) et d'ennemis (~7), même débit (≈ 50 k DGT / AV en jeu, 49 k simulé). Phase 2 de Hoolay ≈ 170 AV des deux côtés. L'écart restant est la phase 1 de Hoolay : ≈ 150 AV en jeu (53 k / AV) contre ≈ 200 AV simulés (35 k / AV) — en jeu, Hoolay perd 39 % de PV dans les ~70 premières AV et entre en Folie lunaire plus tôt (≈ 85 AV après le début de la vague contre ≈ 115).

### 1.62.0 — Aha sans Allégresse, VIT de Hoolay par loup
- Bénédiction 1036 « Aha obtient 1 tour supplémentaire au début de chaque cycle » : le simulateur ne créait Aha que si l'équipe avait un perso de l'Allégresse. Wiki fandom (Aha Instant) : « If there are no units capable of using Elation Skills when Aha takes action, Aha will use "Let There Be Laughter" ». rireSansAllegresse() : 5 coups de comidégâts quantiques sur des ennemis aléatoires, Panache fixe 20, sans réactions d'attaque (vidéo : total = 5 × 29 368). Multiplicateur par coup non publié → 635 %, MESURÉ sur la vidéo (le simulateur redonne 29 385 sur la même cible). À remplacer si la valeur est publiée.
- Hoolay : VIT +5 % par loup présent (fuite HomDGCat de la 2.5 relayée par Dexerto et Game Rant ; le jeu dit « légèrement ») — boss.json folie.vitParLoup, hoolayVit() recalcule à chaque invocation, mort de loup, entrée / sortie de Folie et Rupture. À confirmer en jeu.
- À F = 1 : équipe Kafka 3 cycles (= la run typique de la vidéo ; record 2), Louve 999 5 (réel 3), Phaénon 10 (réel 7). Prochaine cible : équipes Louve 999 et Phaénon.

### 1.63.0 — Traces et eidolons façon jeu
- Onglet Traces : arbre dessiné comme l'écran du jeu. Emblème de la voie au centre sur l'illustration du perso, compétences en couronne avec leur niveau x/max (bonus d'eidolon compris), traces majeures sur l'anneau du milieu et les 10 mineures sur l'orbite extérieure, reliées à leur prérequis (lignes dorées si débloquées). Forme lue dans le jeu : tools/extraire_arbres.py → data/reference/arbres.json (ancres PointNN, prérequis, icônes StarRailRes). Toucher une trace la coche / décoche avec la même règle que la liste (regleTraces() dans persos.js) ; toucher une compétence affiche son texte et son sélecteur de niveau, la technique sa case « lancée avant le combat ». La liste détaillée d'avant reste dessous (repliable), synchronisée dans les deux sens.
- Onglet Eidolons : six éclats en losange taillés dans l'illustration, numérotés 1 à 6 avec leur nom, verrouillés en gris (3 × 2 sur téléphone, 6 en ligne en zigzag sur grand écran). Même règle de clic qu'avant ; la liste des textes garde ses marques de couverture et gagne l'icône de chaque eidolon.

### 1.64.0 — Vrais éclats d'eidolon, eidolons d'affinité, retirer un perso
- Écran Eidolons : les six illustrations d'éclat du jeu (ui3d/rank/…/{id}_Rank_{1-6}.png, forme d'éclat comprise), extraites par tools/extraire_eidolons.py en WebP 340 px dans assets/img/eidolons/ (92 persos, ~6 Mo, chargées seulement à l'ouverture de l'onglet ; liste dans data/eidolons-img.json). Verrouillés en gris, débloqués avec un liseré doré. Les persos plus récents que le dépôt de textures gardent le losange taillé dans le portrait, maintenant recentré sur le haut du portrait (visage).
- Eidolons d'affinité « Ex » (jeu 4.7, AvatarExRankConfig) : tools/extraire_ex.py → data/reference/ex-eidolons.json (nom et texte FR du jeu, paramètres). 7e éclat violet pour Achéron, Jing Yuan et Dan Heng • IL, coché à part du rang (champ perso exEidolon, transmis à la simulation en st.exEidolon).
- Simulation, Achéron Ex « Regard omniscient » (params 3 / 1 / 1 / 0,8) : après l'attaque d'un coéquipier sur la cible principale tant qu'Achéron a du Rêve flétri (Étreinte écarlate non suivie cible par cible), ATQ de suivi 300 % à tous + 6 × 80 % aléatoires, comptée comme DGT d'ultime (pas d'ATQ de suivi), trace Abîme comprise ; +1 Rêve flétri ; 1 fois par tour, remise à zéro au début du tour d'Achéron. Robustesse retirée non publiée : 10 par ennemi supposés. Mesure AS nœud 2, Achéron/Jiaoqiu/Pela/Aventurine : score médian 193 → 263. Jing Yuan et Dan Heng • IL Ex : texte seulement, non simulés.
- Fiche perso : bouton « Retirer » (pied de fiche, avec confirmation) qui enlève le perso du compte (pierre tombale, comme l'ancien éditeur).

### 1.65.0 — Page Savoir (revue jeu / simulateur) et premières corrections
- Page « Savoir » (assets/js/ui/savoir.js) : Mécaniques du jeu, Bestiaire, Kits des persos, Mes croix ✗. Chaque fiche (data/reference/revue/{persos,ennemis}/<id>.json, mecaniques.json, index par tools/index_revue.mjs qui vérifie aussi la forme) liste les capacités : texte du jeu, ce que fait le simulateur, statut (exact / approché / absent / écart / info), note, source. Rendu commun dans revue.js ; onglet « Kit » dans la fiche perso. Une case par capacité pose une croix rouge ✗ « faux, différent du jeu » avec une note facultative : stockée dans le compte (signalements, clé « perso:<id>:<capacité> », « ennemi:… », « meca:… »), fusionnée par date comme le reste.
- Fiches écrites par des relectures parallèles (modèle Sonnet) qui lisent le texte du jeu, les tables brutes, le code et le web ; écarts détaillés hors dépôt, corrigés au fur et à mesure.
- Ennemis : la table MonsterSkillConfig omet DamageType sur une partie des coups ; extraire_modes.py lit alors l'élément dans le texte des coups actifs (« Inflige des DGT physiques… »). 38 coups corrigés, dont les attaques physiques du Voleur de flammes (Mémoire du chaos 1037) et d'Asat Pramad que le simulateur écartait (elem null).
- Hoolay : ordre des coups du fichier d'IA du jeu (phase 1 Lame, Tranchant, Lame, Décimation ; phase 2 Ravage, Tranchant, Lame, Tranchant, Lame, Décimation) et Ravage de la terre (retard de 20 % de tous les persos + 30 % ATQ foudre à tous).
- Kafka : une seule ATQ de suivi par attaque d'un coéquipier (avant : une par coup, une attaque en plusieurs coups vidait les 2 activations) ; activation rendue après l'ultime seulement avec la trace A6.
- Luciole (version renforcée) : rupture extrême 100 % / 150 % aux seuils 150 % / 300 % (avant 35 % / 50 %) ; l'efficacité de Rupture de l'attaque renforcée compte aussi contre une cible en Rupture.
- Mesure Mémoire du chaos 1036 stellaire à F = 1 : Kafka 4 cycles (réel 3), Louve Niv. 999 5 (réel 3), Phaénon 10 (réel 7).

### 1.66.0 — Revue complète des kits, IA des ennemis du jeu, calage MdC 1,25
- Revue : 58 fiches de persos (tous ceux du compte), 96 ennemis (20 boss de boss.json + 76 ennemis des saisons actuelles), 75 règles générales (data/reference/revue/). Chaque écart « faux / absent » a été corrigé quand le texte du jeu tranche (journal hors dépôt : /home/claude/revue/corrections/<id>.md ; fiches mises à jour : statut exact + note « Corrigé le 2026-12-14 »). Restent « à confirmer en jeu » : énergie de compétence d'Asta, Sampo, Qingque ; énergie des suivis de Jade et Herta ; Jugement de Welt ; Micha (compétence) ; Luocha (zone) ; Castorice (ultime à 50 % en Rupture) ; Aha (Dette d'Allégresse, E2).
- Principales corrections : Sunday (compétence et E1 : 2 tours de la cible pour tout DPS), Pela (Exposé : ultime seulement, 2 tours ennemis), Jiaoqiu (cumuls un à un, zone +15 % DGT d'ultime, coût 100), Aventurine (Paris aux attaques subies, ultime), Ruan Mei (VIT d'équipe via changerVit : n'efface plus les avances de départ), Tribbie (suivi après tout ultime allié, +5 énergie), Castorice (talent en cumuls), Achéron / Feixiao / Phaénon / Louve Niv. 999 (ultime dès qu'il est chargé, hors de leur tour), Cérydra (Coup de main), Jade, Ratio, Xueyi E4, Moze, Herta, Himeko, Fu Xuan, DHPT, Welt, Dan Heng (perte de VIT permanente), Sushang, Gepard, Bronya, Tingyun, Hysilens, Luciole, Seele, Luka, March, Arlan… Allégresse : les comicompétences utilisaient les valeurs du niveau 1 (×2 corrigé pour Aha, Sparxie, Yao Guang, Évanescia, Louve Niv. 999, Pionnier Allégresse, Perle). Avances « dans son propre tour » (fwd annulé par la remise de l'AV) passées par avanceBasique.
- Règles : sortie de Gel = action suivante avancée de 50 % (avant : retardée) ; Intrication jusqu'à 5 cumuls.
- Ennemis : interpréteur des fichiers d'IA du jeu (tools/extraire_ia.py → data/modes/ia.json, assets/js/domain/sim/ia-ennemi.js) pour les ennemis sans ordre saisi dans boss.json : 145 fichiers sur 185 jouables, 2 153 entrées d'ennemis sur 4 073 ; les autres (conditions OneMore, FlopSide…) gardent l'ancienne boucle. Valeurs initiales des variables d'IA devinées (posées par des passifs absents des fichiers). Coups « 3 cibles consécutives » : cible « balayage » (8 capacités).
- Corrosion de la Voracité : valeurs du jeu (ExcelOutput/StageMonsterInvasionParam : seuil = 1 − part à supprimer, PV au retour ennemi / boss, retours max) ; niv. 3 boss 1,44 (avant 1,26 interpolé). Vérifié : niv. 3 barre unique = +60 % de PV, comme relevé en jeu.
- Calage : Mémoire du chaos 1,5 → 1,25. MdC 1036 stellaire : à F = 1 Kafka 4 / Louve Niv. 999 3 / Phaénon 13 (réel 3 / 3 / 7) ; à 1,25 : 2 / 2 / 11. Fiction pure 2028 nœud 4 à F = 1 : Castorice 7 600 pts (réel 21 520), Achéron 23 448 (30 120), Louve 40 000 (40 000). Ombre à F = 1 (nœud 1) : Aha 3 271 (3 752). Arbitrage : encore loin (6 cycles contre ≤ 2).
- Pistes pour les multiplicateurs restants : voir § 9 et la page Savoir (écarts « approché » restants). L'écart est maintenant concentré sur deux équipes (Phaénon / Sunday / Robin, Castorice / Pionnier / Tribbie) et sur l'arbitrage : à comparer coup par coup avec une vidéo, comme pour Kafka.

### 1.66.1 — Correctif d'affichage des fiches
- revue.js : les morceaux absents (note, source, champ de note) étaient passés à Element.append(), qui écrit « null » ; filtrés.

### 1.66.2 — Valeurs retenues pour les points à vérifier
- Jade : +10 énergie par ATQ de suivi ; Herta : +5. Fiches « Savoir » des points incertains passées en « approché » avec la valeur retenue.

### 1.67.0 — Revue des 4 modes, IA ennemie passe 2, écarts lourds
- Savoir : sous-onglet « Modes de jeu » (data/reference/revue/modes/{chaos,fiction,ombre,arbitrage}.json, clé « mode:<id>:<capacité> » pour les croix).
- Mémoire du chaos (1036 / 1037) : règles vérifiées sur les tables (cycles 150 puis 100, 30 / 45 au stellaire, vagues, niveaux, PV, buffs). 1036 « Loi du plus fort » : +5 Panache par ultime, tour d'Aha à chaque cycle (pas de bonus d'ATQ normale) ; 1037 « Écho des ténèbres » : ATQ normale +50 %, frappes, DGT réels par cycle (12 / 2 / 1,2 % à confirmer). Corrosion ciblée selon StageInvasionConfig (étage 11 et stellaire 1037 ajoutés, Envoyée spectrale non corrompue). Étoiles « cycles restants » : réserve commune moins la somme des moitiés (salle.js, simmode.js).
- Fiction pure (2028 Fever) : points conformes (400 / ennemi en vague 1, 40 par 0,25 % de la cible liée, 40 000 par nœud). Corrigé : +3 jauge par ennemi touché (Délire, Fan), Aha et Trêve des combats (15 comidégâts imaginaires à chaque Moment d'Aha, multiplicateur 3,5 lu dans ParamList à vérifier) pour toute équipe Fever, comidégâts du tour supplémentaire à 50 %, bonus de Ferveur dans les catégories additives. Facteur 1,25 → 1.
- Ombre (3022) : score = 4 000 − AV (vérifié sur les 4 runs). Nœud 2 : vrais PV (29 696 933 par phase) et Bulle K 10 / 12 / 14 → plus aucun facteur propre au boss (records marqués « chanceuse » dans le test). Braises destructrices appliquées en mode rencontre. Facteur 2,5 → 1,1 (nœud 1 : Escadron Aurora et Faiblesse protégée non simulés).
- Arbitrage : règles conformes (6 cycles, 1er de 300, Chaos au cycle 3, saison 11, Corrosion niv. 4) ; saison 10 : Nuit d'extase et Serment du navigateur ajoutés. L'écart (×2-3) n'est pas dans les règles : PV de phase 2 de Yabuli (×2 venu du wiki) et actions par tour d'Asat Pramad à relever en jeu. Facteur 3 inchangé.
- IA des ennemis, passe 2 : champ Inverse de ByIsContainModifier lu (123 cas), valeurs initiales réelles (CustomValues du monstre, OnStart des passifs), OneMore = action supplémentaire ; 170 fichiers sur 185 jouables, 2 506 entrées sur 4 073 pilotées.
- Écarts lourds corrigés : Cygne noir E1 (Arcanes = RÉS −25 %) et E4, Achéron (Chemin de la réalisation), Castorice (rebonds des Ailes, E3), Tribbie (formule de la zone, A4), Luocha (soin auto avec A2 / E2), Sunday (CRIT en tours de la cible), Pérégrine, Feixiao E4, Aventurine E4, Moze non ciblable, Aha A4 ; pas de suivi pendant le Retrait.
- Mesures à F = 1 : MdC 1036 stellaire Kafka 4 / Louve 3 / Phaénon 13 (réel 2-3 / 3 / 7) ; Fiction 2028 : 112 065 (réel 91 640 ; Castorice 32 065 pour 21 520, Achéron 40 000 pour 30 120) — la Trêve à 3,5 est probablement trop forte ; Ombre : nœud 1 3 298 (3 752), nœud 2 2 681 (2 849 / 2 745).

### 1.68.0 — Réglages du joueur (multiplicateurs, stats, règles)
- Onglet Kit de la fiche perso : panneau « Mes réglages du simulateur » (assets/js/ui/reglages-joueur.js), stocké dans p.surcharge et enregistré avec la fiche (donc synchronisé). Trois blocs : multiplicateur de DGT par type (ATQ normale, compétence, ultime, ATQ de suivi, DoT, comidégâts, tous) ; stats ajoutées (ATQ %, VIT, taux / DGT CRIT, bonus DGT, régén. d'énergie, effet de Rupture, chance d'application) ; règles « quand … alors … ».
- Moteur : assets/js/domain/sim/regles-joueur.js. Déclencheurs : début du combat (au premier tour allié), début de son tour, après son ultime (mom()), après sa compétence, après l'attaque d'un allié (une fois par action), quand un ennemi le touche (apresAttaqueEnnemie), début de chaque vague. Effets : énergie, avance d'action %, DGT infligés + % (k tours), VIT + % (k tours, retirée à l'expiration), DGT additionnels % ATQ sur la cible principale, DÉF ennemie − % (k tours, toute l'équipe), PC. Durées comptées au début des tours du porteur ; garde anti-boucle (5 niveaux). Stats appliquées dans profils.js (appliquerStats), multiplicateur dans hit() (multJoueur), bonus temporaires dans hit() (bonusRegles).
- Prochaine étape prévue : rendre modifiables les chiffres propres à chaque capacité (% ATQ, énergie, robustesse, durée) depuis les fiches Savoir, kit par kit.

### 1.69.0 — Chiffres des capacités modifiables (niveau 1 des réglages)
- regles-joueur.js : PJ(a, "cle", défaut) (importé dans battle.js sous ce nom, P étant déjà pris par les paramètres d'Allégresse) renvoie p.surcharge.params[cle] si le joueur l'a réglé, sinon le défaut (l'expression d'origine, donc rien ne change tant qu'on ne touche à rien ; un mnémesprit lit les réglages de son invocateur).
- Fiches de revue : capacites[].params = [{ cle, lib, defaut, unite }] ; revue.js affiche un champ par paramètre (valeur du joueur en doré, vide = défaut), dans l'onglet Kit (enregistré avec la fiche) et dans Savoir > Kits (enregistré tout de suite dans le compte ; perso retrouvé par id du jeu ou par nom).
- 291 paramètres exposés : Kafka, Cygne noir, Achéron, Pela, Jiaoqiu, Gallagher, Aventurine, Louve Niv. 999, Aha, Yao Guang (155) ; Phaénon / Khaslana, Sunday, Robin, DHPT, Castorice / Aile du néant, Pionnier Souvenir / Mem, Tribbie, Luocha, Ruan Mei, Cérydra (136). Clés « <capacité>.<mult|energie|duree|avance|valeur…> ». Défaut affiché = chiffre de base du code (niveau max sans eidolon) : la simulation, elle, garde le calcul par niveau tant que le champ est vide.
- Mesure inchangée (MdC 1036 à F = 1 : 4 / 3 / 13), tests propres.

### 1.70.0 — Tous les chiffres modifiables, simulation en moins de 20 s
- Paramètres PJ() exposés pour les 58 persos du compte (≈ 1 060 au total ; lots C et D : 388 + 385).
- Vitesse (mesure : niveau de Mémoire du chaos, 2 cœurs, avant 51,5 s à 1 worker / plusieurs minutes en recherche complète ; après 18 s page comprise) :
  - modes.js chercherPartieMode : criblage des départs en 1 combat, recherche locale en 1 combat avec voisins limités aux 18 persos les plus prometteurs (meilleure note des équipes où ils sont passés), départs les meilleurs d'abord, arrêt à `fin`, confirmation des 12 meilleures en 4 combats. Une partie seule en node : 402 s → 56 s sans limite, meilleure équipe trouvée meilleure qu'avant.
  - calcul.js simulerMode : budget total BUDGET_MODE_MS = 17,5 s (équipes 60 %, équipement jusqu'à 90 %, simulation finale) ; chaque partie répartie sur plusieurs workers (un départ sur n, champ parts) ; tous les cœurs utilisés (le fil principal attend) ; aperçu en direct (progres.mieux → simmode.js « En cours — meilleures équipes trouvées »).
  - equipement.js optimiserMembre : tri à tour de rôle cône / relique / planaire ; temps écoulé → pas de croisement, meilleur de chaque liste ; chaque perso reçoit une tranche du temps restant (optimiserMembreMode `tranche`).
- Profil (node --cpu-prof) : hit() ≈ 22 % du temps propre, le reste éparpillé ; pas d'optimisation locale faite (fichier modifié en parallèle).

### 1.71.0 — Bestiaire complet, effets des ennemis
- tools/generer_bestiaire.mjs : 570 fiches générées (666 ennemis distincts dans le bestiaire, 245 « Autres ennemis (mondes) »), les 96 relues à la main gardées.
- assets/js/domain/sim/effets-ennemi.js : effets non-DGT des capacités ennemies lus dans le texte FR + params (MonsterSkillConfig n'a pas de champ structuré ; ConfigAbility a des valeurs hachées non décodées) : retard d'action (15 capacités), DÉF − (3), ralenti en passif (4), soin d'équipe (3), ATQ + sur soi (3) / un allié (1), Enchevêtrement = entrave ; chance × (1 − RÉS aux effets), durées en tours de la cible. ≈ 1 260 phrases d'effets non appliquées (indiquées dans les fiches).
- IA : UseSequencedSkill interprété (1 407 entrées d'ennemis), FigureBoss (AIFlag 1 deviné) : 172 IA sur 185.
- Persos hors compte : 23 fiches de plus à ce stade (relecture + corrections + PJ), travail en cours.
- Mesures inchangées (MdC 20 cycles pour 12 réels, Fiction 112 032 pour 91 640).

### 1.72.0 — Persos hors compte (lots 1 et 3)
- Relecture + corrections + chiffres modifiables (PJ) : March 7th, Louve d'argent, Saber, Topaz et Compti, Jing Yuan, Blade, Jingliu, Dan Heng • IL, Huohuo, Yunli, Lingsha ; Sparxie, Perle, Ashveil, Evanescia, Blade Mortenax, Rin Tohsaka, Gilgamesh, Himeko • Nova, Robin • Estivaria, Aventurine • Croisette, Pionniers Destruction / Préservation / Harmonie / Allégresse (fiches des ids impairs = copies des pairs). Journal : /home/claude/revue/corrections/<id>.md (hors dépôt).
- Eidolons d'affinité simulés (st.exEidolon) : Jing Yuan (plafond 30 frappes, +6 / +12 conservées 4 tours, +240 % DGT des frappes du Seigneur) et Dan Heng • IL (5 PC alliés → attaque de 6 frappes à 500 %, +240 % DGT 3 tours, +1 Écaille, plafond 4). À vérifier en jeu (voir § À vérifier).
- Restent : Argenti, Sparkle, Le Fossoyeur, Rappa, Le Dahlia, Mydei, Anaxa, Cipher, Hyacine, Nocterna, Cyrène (lot bloqué sur une autorisation d'accès web).
- Mesure MdC inchangée (4 / 3 / 13 à F = 1).

### 1.73.0 — Derniers persos hors compte (99 / 99)
- Relecture + corrections + chiffres modifiables : Argenti, Sparkle, Le Fossoyeur, Rappa, Le Dahlia, Mydei, Anaxa, Cipher, Hyacine, Nocterna, Cyrène (≈ 395 paramètres). Tous les persos du jeu ont maintenant leur fiche dans Savoir.
- À vérifier en jeu (ajouté) : robustesses (Argenti ultime renforcé, Rappa, Mydei, Anaxa, Nocterna 30, Cyrène Menuet), Sparkle (durée de la compétence), Dahlia (E1, partenaire de danse, bouclier A2), Mydei E1, Cipher E6, Hyacine (Ica permanent), Nocterna (E1, E4, technique), Cyrène (E4, DÉF −20 % de l'E6, Odes de Cérydra et DHPT).

### 1.74.0 — recherche approfondie en moins d'une minute
- À côté de « Simuler » : **Rapide (20 s)** ou **Approfondie (≈ 1 min)**. L'approfondie a un budget de 55 s et essaie 30 voisins par membre au lieu de 18.
- Coupure en AV pendant la recherche (chaos, arbitrage, ombre ; pas fiction) : dès qu'une équipe gagne, un essai qui dépasse son AV moyenne + 10 % + 30 s'arrête (il ne peut plus faire mieux). Idem pour l'équipement, par rapport à l'équipement actuel. Jamais pendant la simulation finale.
- Mesures (2 cœurs, page comprise) : approfondie ≈ 41 s sur les 4 modes ; rapide ≈ 17 s. Chaos 12 : la rapide trouvait une équipe à 9 cycles, l'approfondie à 1–2.

### 1.75.0 — recherche approfondie complète, 4 à 14 fois plus rapide
- **Approfondie = tout tester** : chaque perso du compte essayé à chaque place (plus de voisinage limité), puis tous les sets de reliques, planaires et cônes de chaque perso croisés (plus de tranche de temps). Seul un garde-fou à 3 min reste contre un blocage.
- **Correction** : la coupure en AV de la 1.74.0 n'agissait pas en Mémoire du chaos (runRencontre prenait la limite des cycles et ignorait limiteAV). Réparée, elle coupe maintenant aussi l'Ombre « Guide de la putréfaction » (moteur `simulate`, nouvelle `limite`), la Fiction pure une fois les 40 000 points atteints (seule l'AV départage alors), et les essais de bénédiction (Ombre, Fever, Roi) : la bénédiction suivante doit finir plus tôt que la meilleure.
- **Abandon progressif** (recherche seulement, jamais la simulation finale) : chaque combat relève sa trajectoire (avancée = part des PV ennemis retirés, à chaque changement). Aux instants 15, 25, 40, 60 et 80 % de l'AV de la meilleure équipe, un essai sous le tiers de l'avancée de celle-ci au même instant s'arrête. Réglages testés : « moitié » écartait à tort une équipe de l'Ombre qui rattrape son retard ; un point de contrôle à 8 % dégradait la Fiction.
- Petites optimisations du moteur : cache de `nv()` à deux niveaux, index des persos par nom (`get`), `nbDotsSur` sans tableaux, regex du Proxy des DoT évitée, `choisirCible` sans liste inutile.
- Mesures, une partie, 1 cœur, tous les persos à chaque place, mêmes meilleures équipes qu'avant :

  | Partie | Avant | Après |
  |---|---|---|
  | Chaos 1036 étage 12 | 106 s | 7,5 s |
  | Chaos 1037 (2 parties) | — | 8 s et 10 s |
  | Ombre 3023 (2 parties) | 92 s et 230 s | 19 s et 29 s |
  | Fiction 2028 (2 parties) | — | 21 s et 20 s |
  | Arbitrage | — | 19 s |

- Page complète en approfondie (2 cœurs) : chaos 21 s, arbitrage 26 s, fiction 36 s, ombre 47 s (équipes 31 s, équipement 12 s, finale 3 s). Le temps se divise avec les cœurs (une partie peut être répartie sur plusieurs workers). La rapide profite aussi de la coupure : Chaos 12 trouve maintenant une équipe à 2 cycles (9 avant).
- Correction de la note 1.74.0 : les « 41 s sur les 4 modes » étaient 4 mesures du chaos (le script de test ne changeait pas de mode).

### 1.76.0 — gagner partout d'abord, et la Stellaire à 3 nœuds partout
- **Priorité : gagner tous les nœuds.** La combinaison des équipes sans doublon (combinerEquipesMode) classe d'abord par nombre de nœuds gagnés, puis seulement par la somme des notes. Gagné = victoire (chaos, arbitrage), boss vaincu (ombre, > 2 000 points), 40 000 points (fiction). La recherche est exacte, avec élagage par borne.
- **Répartition entre nœuds** (modes.js reequilibrages, dans les workers) : si un nœud reste perdu alors qu'il gagne avec certaines équipes, on lance des recherches ciblées. 1er tour : ce nœud sans les persos des autres. 2e tour : les autres nœuds sans les persos de sa meilleure équipe gagnante. 3e tour : idem avec la suivante. Les équipes connues et permises servent d'amorces, pour avoir tout de suite une référence. Quand aucune équipe ne gagne, la meilleure défaite sert de référence à l'abandon. Un nœud sans équipe compatible est cherché ainsi au lieu du repli glouton sur le fil principal, qui bloquait la page 11 s.
- Exemple, Ombre 3023 Stellaire : avant, nœud 3 perdu (Phainon/Aventurine/Cérydra/Pela). Après : 3 nœuds gagnés, 3 719 / 2 407 / 3 101 points. Approfondie en 83 s sur 2 cœurs (équipes 37 s, répartition 29 s) ; rapide en 18 s.
- **Stellaire = les 2 nœuds de l'étage + le nœud supplémentaire** (3 équipes) :
  - Données (Base / page du mode) : l'étage 99 ne figure plus dans la liste des étages. Un choix Normale / « Stellaire (3 nœuds) » affiche les nœuds 1 et 2 puis le nœud 3 (cycles, objectifs, effet, ennemis). La simulation suit ce choix.
  - Fantômes : interrupteur « Stellaire (3 nœuds) » sur la vue d'ensemble (cartes Nœud 1, 2, 3).
  - Libellés : « Nœud n » au lieu de « Moitié n ».
- La durée de la répartition entre nœuds s'affiche avec les autres phases.

### 1.77.0 — objectif : toutes les étoiles, et comment y arriver sans nouveau perso
- **Étoiles de l'étage** (modes.js `objectifsEtage`, `etoilesDe`) :
  - Normale : 3 objectifs.
  - Stellaire : les 3 du nœud supplémentaire, qui portent sur les 3 nœuds, + l'objectif spécial (4e étoile), lu dans `objectifSpecial`. Par exemple « 33 cycles ou plus restants » (chaos), « 99 000 points » (fiction), « 10 200 points » (ombre).
  - Cycles partagés (réserve 30 / 45) et points additionnés. Les candidats gardent leur estimation (`est` : victoire, cycles, points, KO, AV).
- **Combinaison** : on maximise d'abord le nombre d'étoiles de l'étage, puis les nœuds gagnés, puis la somme des notes. La recherche est exhaustive sur les 60 meilleurs candidats par nœud quand il y en a 3. S'il manque une étoile, la répartition relance chaque nœud sans les persos des autres (tour 0), puis libère les persos clés des nœuds perdus (tours 1-2). Arrêt dès toutes les étoiles (`complet`).
- **Améliorations sans nouveau perso** (`ameliorerEtage`, lancé dans le worker de la simulation finale quand une étoile manque) :
  - Équipes et équipement trouvés fixés. À chaque pas, chaque levier est essayé sur chaque perso de chaque nœud : niveau 80 (perso et cône), traces majeures, compétences au max, +5 jets d'une sous-stat de relique (jet moyen 5★ : CRIT 2,916 %, DGT CRIT 5,832 %, ATQ / PV 3,888 %, DÉF 4,86 %, VIT 2,3, Rupture 5,832 %, chances 3,888 %), au plus 2 fois par stat et par perso.
  - Tri en 2 combats, puis les 6 meilleurs en n combats. Un pas doit rapporter une étoile, un cycle, ≥ 1,5 % d'AV sur le nœud ou ≥ 1 % de points.
  - Rapide : n = 4, 6 pas ; approfondie : n = 8, 10 pas.
- Exemple Chaos 1037 Stellaire (rapide, 2 cœurs) : 2/4 étoiles avec le compte, 27 → 24 cycles avec 6 améliorations, toujours 2/4 ; le simulateur l'affiche.
- Simulation rapide plus longue quand une étoile manque (≈ 27 s au lieu de 18 s : répartition + améliorations).

### 1.78.0 — IA des boss : ce qui manquait
- **Audit** : sur les ennemis des saisons en cours (chaos 1037, fiction 2028, ombre 3023, arbitrage), tous ont un fichier d'IA, mais 14 IA de boss / élites testaient des prédicats que l'interpréteur ne savait pas évaluer (valeur par défaut). Deux agents ont lu les ConfigAbility du jeu pour savoir qui pose / retire chaque modificateur.
- **Extraction** (tools/extraire_ia.py) de 3 prédicats jusque-là « inconnus » :
  - `ByTargetAliveState` → `{vivant, place, inverse}` : l'allié à la place n de la formation, comptée depuis la gauche, ou depuis la droite si HighestFirst. Sert aux balayages gauche / droit du Rockeur rebelle et de l'Avant-garde.
  - `ByCompareModifierValue` → `{couches}`.
  - `ByTargetListAny` → `{liste, listeMod, sans}`.
- **Interpréteur** (ia-ennemi.js) : évalue ces trois prédicats, avec ctx.vivant / couches / listeMod.
- **Contexte du simulateur** (battle.js iaDuJeu) :
  - marqueurs de phase `…_Phase1/2` lus sur e.phase (Zandar) ;
  - OneMore aussi sur ModifierOwnerEntity (Demoiselle des vagues) ;
  - Dévoration en cours (Rejeton) ;
  - victimes « Ate » (devorePar).
- **États posés par les compétences** (`ETATS_IA`) :
  - Sam : Combustion secondaire, de Skill04 jusqu'à la Rupture ;
  - Murata : Skill06 chargé à l'entrée en phase 2, consommé par Skill06 ou annulé par la Rupture ;
  - Rôdeur brûlant : Skill01 jusqu'à la Rupture, puis une attaque de recharge ;
  - Rockeur rebelle : marque de niveau, de Skill03 jusqu'à Skill04 ou la Rupture ;
  - Démon corrodé : charge complète après 3 Skill03, consommée par Skill05 ;
  - Projection de la mort : Crépuscule, de Skill04 jusqu'à Skill05 ou la Rupture.
- **Laissés à faux, et pourquoi** :
  - Ombre en décomposition : la branche « Accelerate » est du code mort (AIFlag 7 jamais posé).
  - Entité transcendantale : MuteDirtyHP n'est posé par aucune configuration.
  - Avant-garde : 314070 est un crochet propre à Castorice.
  - Envoyée spectrale : Mandat en attente, qui dépend de l'état Réverbération / Forte réverbération, non simulé.
  - Guide de la putréfaction : joué par son modèle dédié.
- **Incertains** : seuil de passage de phase de Zandar (valeur dynamique non résolue) ; Sam qui perd la Combustion aux drapeaux 3-4 ; énergie de fusion de Sam non suivie.
- Mémoire du chaos du 14 décembre (1037 « Écho des ténèbres », jusqu'au 25 janvier) : déjà extraite. Le dernier dépôt de données du jeu (1er décembre) ne change que BattleTargetConfig.

### 1.79.0 — valeurs incertaines vérifiées sur le web (2026-12-15)
Recherche faite à deux (un agent Sonnet pour les persos, moi pour les modes). Sources accessibles : prydwen, icy-veins, mobalytics, namu.wiki, guides ; fandom, hakush et yatta refusent l'accès.

**Corrigé**
- **Archer** : la compétence coûte **2 PC** (prydwen, mobalytics, eneba), 1 avant. Paramètre `comp.pc`, fiche 1015 mise à jour.
- **Ex de Jing Yuan** : « DGT de Jing Yuan +240 % » (fandom cité par la recherche, gamerant, huskyboost : 4 tours, relancé au début du combat et à chaque action du Seigneur). Appliqué dans hit() à toutes ses attaques, frappes du Seigneur comprises. Avant : frappes du Seigneur seulement.
- **Asat Pramad (Arbitrage)** (namu.wiki, Échec et mat 4.7) :
  - PV des 3 phases : 16 768 365 / 16 768 365 / 31 859 894, soit `pvPhases` [1, 1, 1,9] ;
  - barre de Voracité : +6 707 346 = 40 % de P1 (`pvVorace` 0,4 ; Désespérance +34 618 560 pour 86,5 M).
- **Sam** : Énergie de fusion, 5 attaques consommant des PC qui le touchent en Combustion secondaire → fin de la Combustion (guides 2.0). Approximation : 1 par action. Le +50 % de DGT subis à la sortie n'est pas simulé (durée inconnue).
- **Robustesse (prydwen)** :
  - Rappa, ATQ renforcée, adjacents 5 par frappe (2,5 avant) : total 25 sur la cible + 15 sur les adjacents ;
  - Mydei, ultime 20 sur la cible (30 avant) + 20 sur les adjacents.

**Confirmé**
- Énergie : ATQ de suivi de Jade 10, Herta 5, Dr Ratio 5 (E4 15), Xueyi 2 par coup ; compétence de Qingque 30.
- Kits :
  - Misha : compétence +1 coup, ultime 3 à 10 coups de 60 % ;
  - Sparkle : buff de compétence 2 tours ;
  - Dahlia : E1 25 % de la robustesse max, min 10, max 300 ;
  - Cipher : E6 +350 % / 16 % ;
  - Cyrène : E4 6 % × 24 cumuls, Menuet 10 de robustesse ;
  - Rin : E1 seuil 30, E6 PÉN de RÉS +20 % ;
  - Gilgamesh : E1 +40 énergie.
- Ex de Dan Heng • IL : 5 PC → 6 frappes à 500 % ATQ, +240 % DGT 3 tours.
- Castorice : la règle « ultime à 50 % en Rupture » n'est pas active dans le sim (chemin `free` jamais appelé). Ultime à Nouvelle pousse pleine, comme le jeu.
- Corrosion de la Voracité : PV max à 100 % à la relève puis réduits par la « suppression » (50 % de la perte de PV) ; les niveaux 3-4 relèvent tant que le seuil n'est pas franchi. Cohérent avec l'observation « 50 % puis 25 % ». **Pas de baisse de DÉF** dans les sources.
- Trêve des combats (Fiction 4.7) : 15 instances, +1 Mot d'esprit par ennemi vaincu, Courage déferlant (DGT subis +50 %, VIT +40 pendant l'Instant Aha). Conforme au sim. Multiplicateur par instance introuvable : TREVE_MULT 3,5 reste à relever en jeu.

**Toujours introuvable / ambigu**
- Énergie de compétence d'Asta et de Sampo : « 6 », sans dire si c'est par coup (sim 6 × 5).
- Qingque : compétence à 4 tuiles.
- Welt « Jugement » : 120 % du multiplicateur de compétence, sans dire si c'est par coup ou au total (sim : total).
- Luocha : zone 2 tours ; le sim met 3 à la technique, décompte au début de son tour, à relire.
- Robustesse :
  - Misha : ultime par coup (sim 5) ;
  - Anaxa : compétence (prydwen 10, par coup ?, sim 5) ;
  - Argenti : rebonds de l'ultime renforcé.
- Dahlia : A2 réactivé aussi par un bouclier reçu (pas de fonction de bouclier commune dans le sim).
- Hyacine : disparition d'Ica.
- Cyrène E6 : source incohérente.
- Rin E6 : +18 gemmes / tour supplémentaire ; Perle, Evanescia, Sparxie, Pionnier Allégresse A6, Himeko • Nova A6, Nocterna (Evernight ?) : non relus.
- Seuil de phase de Zandar.
- Multiplicateur voracité « ×2,16 » pour les boss à plusieurs phases (Zeta, Telegram) contre 1,8 dans corruption.json : à confirmer.

### 1.80.0 — les « introuvables » tranchés par les fichiers du jeu (2026-12-15 soir)
Méthode : lecture directe du dépôt de données du jeu.
- ExcelOutput : AvatarSkillConfig(LD), AvatarRankConfig(LD), AvatarSkillTreeConfig(LD), MonsterSkillConfig, MazeBuff, BattleEventConfig, StageMonsterInvasionParam.
- ConfigAbility : attaques, robustesse, part d'énergie.
- Nouvel outil `tools/brut_kit.py` : résumé des aptitudes d'un perso.
- Les valeurs dynamiques sont des hachages de noms (`#Skill02_P1_DamagePercentage`, `Stance_One`, `Stance_All`, `Arg01_StanceRatio`, `#SkillP01_P3_LifeTime`…), retrouvés par le hachage stable du jeu (script /tmp/maj/hash.py).
- Robustesse : ShowStanceList = [cible, tous, adjacents] × 3.
- Un agent Sonnet a traité les persos récents.

**Corrigé**
- **Welt (renforcé) « Jugement »** (Avatar_Advanced_Welt_SkillTree02) : au 1er coup reçu par chaque ennemi pendant l'ATQ normale / la compétence, 1 instance = 80 % / 120 % du multiplicateur **d'un coup**, sur cet ennemi. Avant : 120 % du total des 5 coups, sur le boss seulement (≈ 5 fois trop). E1 : 80 % du multiplicateur d'un coup (avant : du total).
- **Anaxa** : compétence 10 de robustesse par frappe (5 avant).
- **Misha** : ultime 10 sur la 1re frappe, puis 5 par rebond (5 partout avant).
- **Nocterna (Evernight)** :
  - Évanouissement des rêves 30 + 20 sur les autres cibles (10 avant) ;
  - E1 selon le nombre d'ennemis : 120 / 125 / 130 / 150 % pour 4+ / 3 / 2 / 1 (125 fixe avant).
- **Rin E6** : +24 Puissance minérale en plus des 12 de la trace (avant : 24 à la place, et seulement avec la trace).
- **Pionnier Allégresse A6** : +2 Banger une seule fois (marqueur « Replace »), plus de cumul.
- **Qingque** : compétence possible main pleine. La tuile piochée est gardée, une tuile de la série la moins tenue est défaussée (avant : pioche perdue).
- **Zandar** (MoC 1037, étage 11, nœud 1) : ses 2 « phases » sont des formes sur une seule barre de PV. Avant : 2 barres de PV, soit le double.
  - Forme évolutive : le Système d'évolution génère une créature titanique (Hoplite) ; après « Axiome Mythos » P1 = 4 unités générées ou mnémesprits invoqués → Forme argumentative.
  - Forme argumentative : créatures de la Marée noire ; après « Logos ALG » P2 = 10 éliminations → « Solution : Résultante du moteur premier », puis retour en Forme évolutive.
  - VIT du Système d'évolution : non lue (90 supposé ; BattleEvent 20024 / 20028 sans VIT).
  - Avancée (pvTotal) bornée à 0 pour les ennemis à formes.
- **Voracité, DGT d'Allégresse** : suppression des PV max ×4 (Zeta, formule tirée des données : « / 4 avec l'Allégresse ») au lieu de ×2 supposé.

**Confirmé**
- Trêve des combats : 3,5 = DamagePercentage de chacune des 15 frappes (FantasticStory_BaseAbility_2210_BeforeFever → BattleEvent 30505, Skill01_P1_HitCount / Skill01_P2_DamagePercentage).
- Énergie de compétence d'Asta et de Sampo : 6 par frappe (SPHitRatio 1 sur chaque frappe, rebonds compris), donc 30.
- Luocha : zone 2 tours (#SkillP01_P3_LifeTime = 2) ; le sim décompte 3 au début de ses tours, ce qui revient au même.
- Robustesse : Argenti ultime renforcé 20 sur tous + 5 par rebond ; Mydei ultime 20 + 20 ; Rappa 25 + 15.
- Perle E1 : valeurs d'Allégresse.
- Sparxie : 1 PC, Frisson équivaut à un PC.
- Himeko • Nova A6 : +0,3 de multiplicateur, additif.
- Cyrène E6 : 1re Ode à l'Ego.
- Hyacine : Ica ne disparaît que tuée (PV à 0) ; perte de 4 % : PV actuels ou max, indéterminé.

**Restent non modélisés** (connus, mais pas encore codés)
- Dahlia A2 réactivé par un bouclier reçu : pas de fonction de bouclier commune dans le sim.
- Perle E1 : survie 2 fois à 50 % des PV.
- Evanescia : excédent d'énergie en Ascension (60 au niveau 1, 240 au niveau 2 ; niveau du mode inconnu).
- Nocterna : E4 et technique.
- Voracité « ×2,16 » pour les boss à plusieurs phases (Zeta) contre 1,8 dans les données (StageMonsterInvasionParam P5) : non tranché.

### 1.80.1 — derniers points connus codés
- Perle E1 : coup fatal annulé, l'allié revient à 50 % des PV max, 2 fois par combat.
- Nocterna :
  - E4 : efficacité de Rupture des mnémesprits +25 % (Nox +25 % de plus) ;
  - technique : buff de DGT CRIT de la compétence aux mnémesprits pendant 2 tours.
- Dahlia A2 : réactivée aussi quand un coéquipier lui accorde un bouclier (détecté par la hausse de son bouclier entre deux actions).

### 1.81.0 — audit des kits, boss et modes contre les fichiers du jeu (2026-12-16)
Les 94 kits ont été relus par 4 agents Sonnet, un worktree chacun (branches audit1-4), et les boss / modes par un 5e (audit5). Méthode : /tmp/maj/GUIDE_AUDIT.md, `tools/brut_kit.py`, `tools/audit_kits.py`. Seuls les écarts prouvés par les données sont corrigés, en citant la source.

**Persos**
- **Robustesse** :
  - Louve d'argent : ultime renforcé 20 (30 avant) ; le −3 % de RÉS de l'A6 d'origine n'est plus appliqué en version renforcée.
  - Saber : frappe de zone de l'ultime 40 (20 avant).
  - Luka : ATQ renforcée 4/3/3/10.
  - Yunli : Sens de l'éradication 5 par frappe (3 avant).
  - Dahlia : compétence 10 + 10 (20 + … avant).
  - Phaénon : ATQ de Khaslana 30/20, finale de l'ultime 20, Fondation 20, contre 5.
  - Yao Guang : comicompétence 5 × 5 (0 avant).
  - Sampo : compétence 10 puis 5 par rebond.
  - La Grande Herta : compétence renforcée 5 / 10 / 5.
  - Dan Heng PT : suivi du Draco renforcé 20 (moins sûr).
  - Aiôn : ultime 5 × 5 (0 avant).
  - Welt : frappes 2-5 de la compétence 10 (5 avant).
  - Dan Heng IL : adjacents 20 / 10 / 20 (0 avant).
  - Cipher : ultime 10 + 20 sur la cible et les adjacents.
  - Cyrène : 1er coup de l'ATQ renforcée 5 (10 avant).
  - Cygne noir : compétence 20 sur la cible + 10 sur les adjacents (10 avant).
  - Rin : les coups d'Archer dans l'attaque conjointe ne retirent plus de robustesse.
- **Énergie / PC** :
  - Saber, Libération : 30 d'énergie et +1 PC.
  - Welt : le bonus d'énergie de l'ultime vient seulement de la trace A4 / A6.
  - Qingque et Robin Estivaria : compétence 0 d'énergie (pas de SPBase ; ModifySPNew × SPBase comme Bronya, dont le SPBase vaut 30).
  - Pionnier Harmonie : compétence 6 par instance.
  - Hysilens : +1 PC de la zone seulement avec l'A2.
  - Gilgamesh : compétence sans PC (BPNeed −1).
  - March (Chasse) : suivi d'E2 +5 d'énergie (déduit).
- **Valeurs** :
  - Yukong : recharge du talent par tour (1 sur 2) ; technique ; E2 ajouté.
  - Bailu : Revigoration de l'ultime +1 tour, plafond 2.
  - Aventurine : bouclier de l'A6 7,2 % DÉF + 96.
  - Sunday : l'ultime consomme aussi la technique.
  - Seele E6 renforcée : 30 % / 3 tours.
  - Sushang : ultime 2 tours ; A4 +2,5 % par cumul (10 max).
  - Guinaifen : 2,18208.
  - Xueyi E4 : 2 tours.
  - Cygne noir E4 renforcée : −20 %.
  - Cérydra A6 : VIT 3 tours.
  - Sparkle E5 : 6,48 %.
  - Boothill E5 : 33 % et 77 / 132 / 187 %.
  - Cyrène talent : suit le niveau.

**Boss et modes**
- **Corruption de la Voracité** : niveaux lus dans StageInvasionConfig (StageID = EventID des tables Challenge*, InvasionID = niveau, drapeaux 1/0 = quelles occurrences d'un monstre).
  - Fiction 2028 : étage III (niveau 2) ajouté ; nœud supplémentaire, 1re occurrence de chaque nom.
  - Ombre 3023 : étages 3-4 (niveaux 2-3), Escadron Aurora seulement (invoqué, sans effet en simulation).
  - Arbitrage 11 : Cavalier II (Murata, Rejeton), Échec et mat / Désespérance (Asat, Asat Décadence, 2e Comédiologue) seulement. Avant : tous les ennemis.
  - Nouveau champ `instances` lu dans `creer`.
- **Murata, Rancune enflammée** (Monster_W5_Painter_00_Ability, noms de paramètres retrouvés par hachage) :
  - chance d'Extinction 33 % + 67 % × échecs / 2 (opérateurs 03 / 05 déduits) ;
  - échec : −30 % des PV max du perso ;
  - réussite : +30 % des PV max.
- **Confirmés** :
  - Voleur de flammes : réduction de DGT 8 cumuls × 5 % ;
  - Yabuli : réduction de 98 % ;
  - Conducteur martyr ;
  - Turbulence mémorielle ;
  - bénédictions Fever ;
  - barème de la Fiction (8000 / 16000) ;
  - Ombre en × 2000.

**Restent indéterminés / non modélisés** (détail dans les rapports) :
- Robustesse : 10 frappes aléatoires de Saber, Lames de pluie d'Acheron, sw999, coup de grâce d'Himeko • Nova, frappe aléatoire de Lingsha.
- Énergie : ultime de Welt (5 ou 10) ; Jade (par ennemi ?).
- Mécaniques : Fugue (2e Rupture), Bailu (sauvetage), Khaslana (8 tours), Hysilens E6, Cygne noir E2 / E6 renforcées.
- Boss et modes :
  - Yabuli : seuil de la barrière ;
  - Personnel bananacadémique ;
  - non relus : Asat Pramad, Matriarche, Serpentes volans, Brasérosaure, Hoolay, particularités de l'Arbitrage, bénédictions d'Ombre.

Écarts sim / réel après l'audit (F = 1) :
- Mémoire du chaos 1036 : Kafka 4 (réel 2-3), SW999 3 (3), Phainon 12 (7).
- Fiction 2028 : Castorice 32 032 (21 520), Achéron 40 000 (30 120).
- Ombre 3023 : nœud 1 3 538 (3 752), nœud 2 2 651 (2 849), Sunday 2 529 (2 368).

### 1.82.0 — écarts avec les vraies parties : Phaénon (2026-12-16)
**Contexte** : Mémoire du chaos 1036, nœud 3 (Serpentes volans + Envoyée, puis Juge de l'Oubli) ; Phaénon / Robin / Sunday / Dan Heng PT ; 7 cycles en vrai. Diagnostic : journal du 1er combat (`journaliser()` exporté par modes.js, réservé au diagnostic) et DGT par acteur.

**Choix de Khaslana (décision du joueur)** : la Calamité partait dès 2 Fléaux ou moins.
- Elle ne part plus qu'à 3 ennemis vivants ou plus. À 1-2 ennemis, l'ATQ renforcée donne autant ou plus de Fléaux (+2) et plus de DGT.
- Elle ne part jamais quand un ennemi est en Rupture : agir tout de suite le fait sortir de Rupture, robustesse pleine. Remarque du joueur : l'auto-combat le fait, il reprend la main pour l'éviter.
- Résultat : 14 → 11 cycles. Seuils testés :
  - à partir de 1 ennemi : 14 cycles (13 hors Rupture) ;
  - à partir de 2 ennemis : 12 cycles (12 hors Rupture) ;
  - à partir de 3 ennemis : 11 cycles.

**Durée de la transformation (fichiers du jeu)** :
- L'ultime crée 8 BattleEvent 11408. VIT = ratio × BaseSpeed de Phaénon.
- Chacun reçoit un retard initial BE_Index / (X + max(1, BE_Count − 1)) : Avatar_Phainon_00_Skill03_BattleEvent, SetActionDelay. X n'est pas transmis par CreateBattleEvent, donc vaut 0.
- Le 8e tour arrive donc au bout d'un tour entier : 7 intervalles, et non 8.
- La VIT de base de 106 de la fiche est juste : 94 + 12 du cône « Ainsi s'embrase l'aurore » (EquipmentSkillConfig 23044 : BaseSpeed +12). De même pour Aglaé : 102 + 12 (cône 23036).
- Vérifié sans changement :
  - Flammes divines gagnées aussi quand un ennemi cible Phaénon (texte du talent : « une autre unité ») ;
  - multiplicateurs de Fondation (11,7 = 4 × 4 × 45 % + 450 %) ;
  - Juge de l'Oubli à 2 barres de PV (OnLimboWaitHeal → SetMonsterPhase) ;
  - Voracité niv. 3 sur Serpentes volans, Juge et Phasianus (StageInvasionConfig 30126123 ; les invocations ne sont pas corrompues dans le simulateur).

**Écarts restants (F = 1)** :
- Mémoire du chaos 1036 :
  - Phaénon 11 (réel 7) ;
  - Kafka 4 (réel 2-3), surtout sur Hoolay en vague 2 (boss relu par l'audit en cours) ;
  - SW999 3 (3).
- Fiction 2028 : la simulation donne PLUS que le réel.
  - Castorice : 32 032 contre 21 520 ;
  - Achéron : 40 000 contre 30 120 ;
  - SW999 : 40 000 (40 000).
- Ombre 3023 : inchangé (3 538 / 2 651 / 2 529 contre 3 752 / 2 849 / 2 368).

### 1.82.1 — Khaslana suit l'IA d'auto-combat du jeu (2026-12-16)
Demande du joueur : les simulations sont des combats automatiques, Phaénon doit jouer comme l'auto-combat du jeu, sans les choix optimisés de la 1.82.0. Le joueur avait seulement repris la main en vrai.

**Lu dans le jeu** (Config/ConfigAI/ComplexSkillAIGlobalGroup/Avatar/Avatar_Phainon_00_ComplexSkillAI.json) :
- Fondation (Skill22) : +1000 dès que Skill22_Energy ≥ 3,5, donc 4 Fléaux.
- Calamité (Skill21) :
  - +100 à 3 ennemis sélectionnables ou plus ;
  - à égalité avec l'ATQ renforcée (Skill11) en dessous ;
  - écartée sous 10 % de PV (score final 0,01).
- À égalité, le joueur a vu l'auto-combat lancer la Calamité, même sur un boss en Rupture : la simulation fait pareil.

**Gardé de la 1.82.0** : la durée de la transformation lue dans le jeu (7 intervalles).

**Résultat** : Mémoire du chaos 1036, nœud 3, Phaénon 14 cycles en auto-combat (réel 7, où le joueur a repris la main).

**À faire** : le jeu fournit une IA d'auto-combat pour 106 personnages (même dossier). Comparer chaque kit du simulateur à la sienne.

### 1.83.0 — audit des boss et modes restants (2026-12-16)
Agent Sonnet unique, branche audit6, fusionnée.

**Corrections**
- **Matriarche** (Monster_W4_Unicorn_01_Ability) :
  - réduction de la Frénésie 0,5 → 0,3 (MuteSpeed, AllDamageTypeResistance = Skill03_P6) ;
  - enfants invoqués à 50 % de leurs PV (Skill03_P2_InitHP) ;
  - retard d'invocation de 25 % (SummonMonster.DelayRatio) : nouvelle fonction `enfantDuVide()`.
- **Ordres d'IA lus dans les ConfigAI du jeu** :
  - Matriarche : Rejet, Pleurs, Rejet, Gestation ;
  - Serpentes volans : Crachat, Avertissement, Fouet, Avertissement ;
  - Brasérosaure : Coup de cuillère, Flammes, Flammes, Coup de cuillère (Allumage seulement au seuil de chaleur) ;
  - Rejeton : Dévoration, Festin (Festin pendant une Dévoration → Banquet des bêtes).
- **Saber** : 10 frappes aléatoires de l'ultime à 2 de robustesse (Stance_One 20 × 1/10).

**Confirmés sans changement**
- Asat Pramad : PV, faiblesses, RES, robustesse 400 / 360 / 400, multiplicateurs.
- Les 9 bénédictions d'Ombre et les bénédictions du Roi.
- Paramètres de la Fièvre (MazeBuff).
- Score d'Ombre (StrongChallenge_Scoring_Ability).
- Énergie : ultime de Welt 5 (inférence) ; Jade sans énergie par ennemi.
- Paramètres de la Voracité.
- Barrière de Yabuli à 70 % (phase 2, PV entre 10 et 70 %).

**Non tranché**
- Voracité multi-barres ×2,16 contre ×1,8.
- Asat Pramad : pvPhases [1, 1, 1,9] et pvVorace 0,4 (observations namu) ; Scud non modélisé.
- Hoolay : VIT par loup 0,05 (la valeur du jeu 0 est probable, pas prouvée).
- Matriarche : nombre d'enfants de la Parturition ; DEF −30 % des enfants.
- Four infernal du Brasérosaure.
- Seuil et durée de la Fièvre (fichiers absents du clone).
- Robustesse des coups aléatoires d'Acheron, Lingsha et Himeko • Nova.
- Personnel bananacadémique.
- Effets des compétences des ennemis normaux (non traité).

**Écarts réels après fusion (F = 1)**
- Mémoire du chaos 1036 : Kafka 4 (réel 2-3), SW999 3 (3), Phaénon 13 en auto-combat (réel 7, en manuel).
- Ombre 3023 : inchangée.

### 1.83.1 — relecture de l'équipe Phaénon et du nœud 3 de la Mémoire du chaos 1036 (2026-12-16)
Demande du joueur : relire, dans les fichiers du jeu, ses 4 persos, leurs 4 cônes et les ennemis des 2 vagues, pour trouver l'écart (simulation 14 cycles en auto-combat, réel 7).

**Corrigé : barre d'action de Phaénon**
- Pendant la transformation, elle est gelée (MAvatar_Phainon_00_Ultra_ActionBarManager : LockActionDelayChange).
- Elle n'est remise à zéro que s'il se transforme pendant son propre tour (ResetActionDelay si CurrentTurnOwner).
- Transformé pendant le tour d'un allié, il retrouve à la fin le retard qu'il avait. Avant : toujours un tour complet.
- Sans effet sur ce combat : dans la simulation, toutes les transformations ont lieu pendant son tour. Le journal le signale désormais.

**Vérifié conforme au jeu**
- **Cônes** (EquipmentSkillConfig) :
  - Ainsi s'embrase l'aurore : VIT de base +12, DÉF ignorée 18 %, Soleil ardent +60 % ;
  - Lumières nocturnes : Cadence ATQ +48 % et DGT d'équipe +24 % ;
  - Ascension terrestre : Hymne 3 × 15 % ;
  - Une route à jamais paisible S2 : DGT +14 % sous bouclier.
- **Coups de Khaslana décomposés** (ATQ 6 815, DGT +232 %, CRIT ×5,15, DÉF 0,515 avec 18 % ignorés, RÉS −24 %) : sur 486 coups, la Bénédiction de Sunday, le Sacrifice et le bouclier sont actifs à chaque coup ; le Concerto de Robin sur 343.
- **Flammes divines** :
  - aucune n'est reçue des autres pendant Khaslana (OnListenBeforeSkillUse exige l'absence de MAvatar_Phainon_00_Ultra), comme dans la simulation ;
  - le trop-plein va dans CurOverflowSpecialSP.
- **Calamité** : contre 40 % + 20 % par Calcinâme, 4 × 30 %.
- **Ennemis** (MonsterTemplate HPBase × HardLevelGroup 3 niveau 95 [375,4385] × EliteGroup 168 [7,7]) : PV identiques au simulateur.
  - Juge 7 258 991 (2 barres) ;
  - Serpentes volans 4 301 624 ;
  - Envoyée 3 226 218 ;
  - Phasianus 672 129.
- **Juge de l'Oubli** :
  - 2 barres de PV (ChangePhaseController, sauf gabarits 4064013 / 4064014) ;
  - au changement de barre : invocations tuées, action immédiate.
  - Les Phasianus vaincus ne retirent que de la robustesse (SummonDeathrattle : DamageStance seulement). La perte de PV vient de la Rupture (20 % des PV max, ByMaxHP).

**Pas trouvé de cause unique**
- Dans la simulation, 31 des 37 attaques ennemies tombent pendant Khaslana.
- Cinq transformations sur environ 1 300 AV, environ 3 M de DGT chacune.

**Non modélisé** : Réverbération / Forte réverbération de l'Envoyée (cibles qui ne peuvent plus agir). Ce manque rend la simulation plus facile, pas plus lente.

### 1.83.2 — Hymne d'Ascension terrestre sur la bonne cible (2026-12-16)
**Bug** : les cônes et sets qui donnent un bonus à « la cible de la capacité » donnaient ce bonus à l'allié qui avait le plus d'ATQ.
- Dans l'équipe du joueur, c'était Robin (4 208 ATQ), et non Phaénon que Sunday soutient.
- Hymne perdu : +45 % de DGT.
- Le bonus suit maintenant la cible des capacités du porteur (`sundayTarget` : le DPS principal).

**Effet** : Mémoire du chaos 1036, nœud 3, Phaénon de 14 à 12 cycles. Total de la Mémoire du chaos 21 → 18 (réel 12).

**Relevé du joueur** (2026-12-16) :
- Fondation environ 1,4 M, Calamité environ 400 k ;
- le bon nombre de transformations ;
- les bonus restent figés pendant Khaslana. C'est déjà le cas dans la simulation : bonus des persos et minuteurs d'équipe inchangés du 1er au 8e tour.

**Simulation après correction** :
- Fondation 0,6 à 0,9 M (1,2 M une fois), Calamité 0,1 à 0,25 M.
- Coup type : ATQ 6 815 × 0,45, DGT ×3,77, CRIT ×5,15, DÉF 0,515, RÉS 1,24 → 38 k.

**Écart restant d'environ ×1,6, pistes** :
- bonus absents au moment de la transformation : compétence de Sunday dans environ 60 % des coups, Feu interne souvent absent ;
- en jeu, la Fondation part peut-être sur un Juge en Rupture : ×1,5 au lieu de ×0,5 hors Rupture.

### 1.83.3 — bonus de Phaénon figés dès la transformation (2026-12-16)
**Bug** : quand Phaénon se transformait à la fin de son propre tour, la fin de ce tour décomptait encore ses bonus et la compétence de Sunday (g.sun). La Bénédiction de Sunday disparaissait avant le 1er coup de Khaslana.
- Relevé du joueur : les bonus restent figés pendant toute la transformation.
- Correction : `tourAllie` ne décompte plus rien pour Phaénon le tour où il devient Khaslana.

**Mémoire du chaos 1036, nœud 3** :
- auto-combat : 12 → 11 cycles ;
- total de la Mémoire du chaos 18 → 17 (réel 12).

**Façon de jouer du joueur, testée sans changer l'auto-combat** (variantes retirées du code) :
- pas de Calamité sur un ennemi en Rupture : 10 cycles ;
- plus attente de la compétence et de l'ultime de Sunday et du Concerto de Robin avant l'ultime : 10 cycles ;
- plus attente de la compétence de Robin : 11 cycles (l'attente coûte plus qu'elle ne rapporte).

**Réel** : 7 cycles. Écart restant d'environ ×1,5 sur les dégâts de Khaslana. En Rupture, le Juge prend « très cher » (joueur) : déjà ×1,5 dans la simulation (Jugement accéléré).

### 1.84.0 — images instantanées, fiche mobile, équipes lisibles (2026-12-16)
**Aperçu « En cours » de la simulation** : il montrait la meilleure équipe de chaque nœud prise à part, avec des persos en double.
- Calcul (`calcul.js`, `apercuSansDoublon`) :
  - chaque nœud garde les équipes vues pendant la recherche : `surMieux` envoie aussi les 6 meilleurs départs et l'estimation `estDe` ;
  - une combinaison SANS perso en double est choisie, priorité : étoiles, puis nœud rempli, puis nœuds gagnés, puis note.
- Affichage par nœud : cycles ou points, et pour chaque perso son cône et ses sets actuels. Étoiles estimées et total en tête.

**Résultat final** (`simmode.js`) :
- bandeau « ★★☆☆ 2 / 4 étoiles », puis « N cycles utilisés au total sur 45 (R restants) » ;
- cycles de chaque nœud en tête de carte ;
- une fiche par perso : portrait, nom, cône Sx avec icône, sets avec icônes (`ficheMembre`, `bilanEtoiles`).

**Images** : elles étaient chargées depuis raw.githubusercontent.com (PNG jusqu'à 2048 px, `loading="lazy"`), d'où l'apparition en retard au défilement.
- `tools/images_locales.py` → `assets/img/jeu/` : 1 731 WebP réduits à la taille d'affichage (36,8 Mo, contre plus de 450 Mo de PNG).
  - icônes de persos 192 px ;
  - portraits 860 px ;
  - aperçus de persos et cônes ;
  - icônes de cônes, sets, éléments, voies et eidolons.
- `images.js` :
  - URL locale d'abord ; si une image manque, celle de StarRailRes ;
  - plus de chargement différé ;
  - `prechargerImages` remplit le cache en arrière-plan quand le navigateur est libre (icônes toujours ; portraits sauf économie de données ou réseau lent).
- `sw.js` : cache `funkyllrail-images-1` à part, gardé d'une version à l'autre (avant, chaque mise à jour vidait les images).
- Mobile : plus de `backdrop-filter`, recalculé à chaque défilement (en-tête, voile de la fiche d'étage, navigation de salle). Fonds plus opaques ; `contain: layout paint` sur les tuiles.

**Fiche perso sur mobile** :
- **Fond vide** : la règle mobile de la fiche d'étage (`.fiche-fermer { position: sticky }`) s'appliquait aussi au bouton de la fiche perso. Il prenait la 1re rangée de la grille : scène, portrait et nom à 0 px de haut. Les règles sont maintenant limitées à `.fiche-jeu > .fiche-fermer`.
- **Fiche trop large** (440 px sur un écran de 360) : colonne `minmax(0, 1fr)`, `min-width: 0`, rail de 7 onglets resserré (« Kit » était caché), pied qui passe à la ligne.
- **Stats sur une seule ligne qui débordait** : la règle de la fiche d'étage est limitée à `label.fiche-stats`.

Vérifié dans Chromium headless à 360 × 780 et 1280 × 800.

### 1.84.1 — bandeau de mise à jour propre (2026-12-16)
Capture du joueur : le bandeau « Une nouvelle version du site est prête » et la notification « Site mis à jour » avaient un fond `--bg-inset` (5 % de blanc). Le texte de la page passait à travers, et la notification s'affichait sur le bandeau.
- La règle `.maj-bandeau ~ .toasts` ne marchait pas : le bandeau est ajouté en tête du body.

**Correction** :
- fonds opaques (#17161d), coins de 16 px, ombre, petite entrée animée ;
- icône dans une pastille ;
- texte et bouton ✕ sur la 1re ligne ; « Voir les nouveautés » et « Mettre à jour » sur une ligne d'actions (`.maj-actions`, `maj.js`) ;
- notifications remontées au-dessus du bandeau (`body:has(.maj-bandeau:not([hidden])) .toasts`).

Vérifié à 360 px.

### 1.85.0 — l'application s'appelle Astrolabe (2026-12-16)
Choix du joueur parmi 5 noms et 5 logos (planche « Nouveaux logos et noms de l'application », artefact Design) : **Astrolabe**, avec le logo détaillé.
- **Logo** : anneau doré, cercle en pointillés, orbite bleue inclinée, étoile à quatre branches et point central, sur bleu nuit.
  - `assets/img/logo-astrolabe.svg` = `favicon.svg` ;
  - `icon-192.png`, `icon-512.png` (coins arrondis) ;
  - `icon-maskable-512.png` (fond bord à bord, dessin à 78 % dans la zone sûre) ;
  - `apple-touch-icon.png` 180 px (bord à bord, iOS arrondit lui-même) ;
  - rendus avec `rsvg-convert`.
- **Textes** :
  - titre de page « Astrolabe — simulateur d'équipes pour Honkai: Star Rail » ;
  - en-tête « Astrolabe » ;
  - manifest : name / short_name, fond #0f1a33 ;
  - `apple-mobile-web-app-title` et `application-name` ;
  - README.
- **Inchangés exprès** : clés de stockage et noms de caches internes (`funkyllrail-…`), pour ne pas perdre le compte, les réglages ni le cache des navigateurs.
- `sw.js` : cache d'images passé à `funkyllrail-images-2`. favicon et icônes gardent leur nom mais changent de contenu, et l'ancien cache les aurait servis indéfiniment.

**Nom déjà porté par d'autres applis** (recherche du 2026-12-16), toutes hors jeu vidéo :
- AstrolabeNav / Nightsky Astrolabe : navigation aux étoiles, iOS ;
- Astrolabe : trajectoire du soleil pour photographes, iOS ;
- Astrolabe : carte du ciel, iOS, 2026 ;
- un cadran de montre Garmin ;
- un prototype itch.io.

Rien trouvé autour de Honkai: Star Rail ni des simulateurs de jeu. Le dépôt de marque (INPI / EUIPO) n'a pas été vérifié.

### 1.85.1 — l'application s'appelle Layrical (2026-12-16)
Choix du joueur : **Layrical** remplace Astrolabe (nom déjà utilisé par plusieurs applis d'astronomie). Le logo détaillé de l'astrolabe est conservé.
- Changé : titre de page, en-tête, `apple-mobile-web-app-title`, `application-name`, `name` / `short_name` du manifeste, README.
- Clés internes `funkyllrail-*` inchangées (stockage et caches du joueur conservés).
- Recherche web « Layrical » : aucun résultat sous ce nom exact (résultats voisins : Layali, LAYR, Layer). Une recherche web ne prouve pas l'absence de marque : vérifier INPI / EUIPO avant une publication sur les stores.

### 1.86.0 — fiche d'étage plus compacte, recherche placée dans les nœuds (2026-12-16)
Demande du joueur (capture téléphone, Écho des ténèbres étage 12).
- Téléphone : le bonus de l'étage passe derrière un bouton « ✦ Bonus de l'étage » qui l'ouvre dans une fenêtre (texte complet toujours affiché sur grand écran).
- Téléphone : nœuds compacts (tête du boss, niveau, nom sur une ligne, types à droite, 4 places en dessous), titre « Objectifs » masqué → les 2 ou 3 nœuds tiennent sur un écran (vérifié en 360 × 740).
- La recherche n'est plus cachée dans un volet : deux boutons « Simuler · rapide » et « Simuler · approfondi » sous les nœuds. Le choix du scénario de stats et le détail (cônes, reliques, améliorations) restent dans « Détail » / « Options de la recherche ».
- Pendant la recherche, les meilleures équipes trouvées vont directement dans les places de chaque nœud, avec les cycles (ou points) du nœud ; plus de cartes à part. À la fin, les équipes finales restent placées, les cycles par nœud et les étoiles des objectifs s'affichent.
- Le bouton de la simulation de ses propres équipes s'appelle « Tester mes équipes ».
- simmode.js : `blocSimulation(..., opts)` avec `compact`, `surApercu`, `surFin` ; `resultatSim()` exporté. Page « Modes » (base.js) inchangée.

### 1.87.0 — interface compacte sur téléphone, logos officiels (2026-12-16)
Maquettes avant / après validées par le joueur (artefact Design « Layrical — interface compacte et icônes officielles »).
- Téléphone : en-tête réduit à une ligne (logo 22 px) ; menu principal en barre fixe en bas, avec les icônes officielles du téléphone du jeu (VersionHighlightsIcon, AvatarIcon, DataBankIcon, BookIcon, SettingsIcon).
- Téléphone : encadré d'un mode sur 2 lignes (retour, insigne, titre, sous-onglets) ; cartes de l'accueil 2× moins hautes ; choix Chaos / Xianzhou / Belobog en pastilles basses.
- Logos officiels (StarRailTextures 4.3, assets/img/icones/) à la place des dessins maison : insignes des modes (challengetierce IconChallenge / IconChallengeStory / IconChallengeBoss, challengepeak ImgChallengePeakNormalBossIcon), Roi de l'Arbitrage (ImgChallengePeakHardBossIcon), onglets de la fiche perso (IconAvatarDetail / LightCone / Relic / Paths / Rank, TeamIcon, TeachIcon). Les dessins SVG restent en repli si une image manque.
- Logo Layrical conservé (un logo HoYoverse ferait passer le site pour officiel).
- Fiction pure : bulle de mémoire unique masquée ; sous-onglet « Étages » au lieu de répéter le nom du mode (idem Salle de l'oubli).
- Fantômes : cases des nœuds sombres au lieu de blanches.
- Les icônes en masque CSS sont référencées en `../img/icones/` (une url() dans une variable CSS se résout depuis style.css).

### 1.87.1 — chargement en pourcentage, Stats et Stellaire sur une ligne (2026-12-16)
Demandes du joueur (capture de la fiche Écho des ténèbres 12 pendant une recherche).
- Recherche depuis la fiche d'étage : un seul pourcentage global (équipes 0–60 %, répartition 60–70 %, équipement 70–88 %, simulation finale 88–99 % qui avance doucement) et des phrases qui tournent toutes les 2,5 s (« Composition des équipes… », « Essai des sets de reliques… », « Combats de vérification… »). Plus de compteurs « fait / total » ni de nom d'étape technique.
- Le bandeau de chargement est collé en haut de la fiche (à gauche du ✕) et reste visible même en bas de la liste des persos ; il disparaît à la fin.
- Le texte « En cours — meilleures équipes… » sous les boutons est retiré (les persos s'affichent déjà dans les nœuds).
- Correction : un « null » s'affichait sous les boutons Simuler avant la première recherche.
- Menu Stats : « mes reliques » au lieu de « mes reliques (panneau réel) » (builds.js). Dans la fiche, « Stats » à gauche et l'interrupteur « Stellaire » à droite sur la même ligne (le titre dit déjà « 3 nœuds »).
- Le reste des pages (bloc Simulation de la page Modes) garde l'ancienne barre détaillée.

### 1.88.0 — répartition entre nœuds : la recherche retrouve l'équipe du joueur (2026-12-16)
Signalé par le joueur : 3 étoiles en vrai sur la Mémoire du chaos « Loi du plus fort » stellaire (2 / 3 / 7 cycles), alors que la recherche approfondie n'en donnait que 2 (28 cycles : Louve 999 au nœud 1, Phaénon + Luocha au nœud 2 en 22 cycles, Kafka au nœud 3).
- Avec les équipes exactes du joueur, le simulateur donne 13 cycles (2 / 2 / 9) : 3 étoiles. Le défaut était dans la recherche, pas dans les combats.
- Cause 1 : chaque nœud ne gardait pour la répartition que ses 60 meilleures équipes, presque toutes construites autour de Louve 999 / Aha / Yao Guang. Ce trio pris par un nœud, les autres n'avaient plus d'équipe sans lui. → `diversifier()` (modes.js) : au plus 10 équipes par perso dans les 60 retenues.
- Cause 2 : une équipe bien plus lente que la meilleure du nœud était coupée en cours de combat (coupure à +10 % de la meilleure) et jugée perdante, même si c'était la seule place possible pour ses persos. Et le départ de chaque DPS prenait des soutiens « à la suite » (Phaénon / Lynx / Robin / Ruan Mei).
  → Croisement (calcul.js) avant la répartition : sur chaque nœud on rejoue les 8 meilleures équipes des autres nœuds, la meilleure équipe de chaque perso, et chaque DPS entouré des meilleurs soutiens et de la meilleure survie du nœud (`amorcesParCarry`). La coupure de ce croisement est fixe : le nombre de cycles au-delà duquel l'étage ne peut plus viser l'objectif de cycles restants le plus exigeant (hors objectif spécial). Les amorces jouées restent dans la liste rendue même hors des 100 premières.
- Cause 3 : les notes venaient de 1 à 4 combats (Kafka sans soigneur gagnait l'essai, perdait une fois sur trois ensuite). → Avant l'équipement, chaque équipe retenue est rejouée en 8 combats ; si sa note baisse, la répartition est refaite (2 tours au plus).
- Résultat (recherche approfondie, 94 s) : 16 cycles (p10 15, p90 18), 2 étoiles ; Phaénon / Tribbie / Dan Heng PT / Sunday 10, Kafka / Hysilens / Gallagher / Cygne noir 5, Louve 999 / Aha / Yao Guang / Robin 1. Les améliorations proposées mènent à 3 étoiles (13 cycles). Écart restant avec le réel (12) : Phaénon 9-10 en auto-combat contre 7 en jeu en manuel (voir 1.83.x).
- Prochaine étape : équipes les plus jouées par perso relevées sur Prydwen (data/reference/prydwen.json) comme amorces de la recherche, et tiers par mode.

### 1.89.0 — équipes les plus jouées (Prydwen) comme départs de la recherche (2026-12-16)
Idée du joueur : se servir de Prydwen pour savoir quels persos et quelles équipes sont fortes, et ne rien oublier.
- data/reference/prydwen.json (relevé du 2026-12-16) : pour 46 persos du compte, les 10 premières « Common Teams » de leur page (membres, taux d'utilisation, cycles moyens, cycles E2) ; tiers Mémoire du chaos de la tier list (mise à jour du 16/12/2026) pour les 59 persos. Fiction pure et Ombre : pas de tiers dans le texte des pages (null). Persos absents de nos ids gardés en « ?Nom ». Non vérifié : Mars 7 Imaginaire relié à « March 7th • The Hunt », Tingyun • Fugue relié à `fugue` ; pas de page trouvée pour Dan Heng • Imbibitor Lunae. 11 persos sans équipe sur Prydwen (Himeko, Luka, Hanya, Hook, Yanqing, Sampo, Sushang, Serval, Dan Heng, Misha, Yukong).
- `amorcesReference()` (modes.js) : chaque équipe dont le compte a les 4 persos devient un départ de la recherche de chaque nœud ; au croisement, celles dont il a 3 persos sont complétées par les meilleurs soutiens / survie du nœud.
- Mémoire du chaos 1036 stellaire, recherche approfondie : 12 cycles (p10 11, p90 15), 4 étoiles sur 4 — Phaénon / Sunday / Robin / Tribbie 6, Louve 999 / Aha / Yao Guang / Luocha, Hysilens / Cygne noir / Kafka / Dan Heng PT 5 (réel du joueur : 12, 3 étoiles). Recherche rapide : 16 cycles, 2 étoiles (3e à un cycle).
- Les tiers ne servent pas encore à la recherche (pistes : ordre des départs, voisins prioritaires).

### 1.90.0 — force des persos par mode (Prydwen) dans la recherche (2026-12-16)
Demande du joueur : utiliser les tier lists de Prydwen par mode pour la vitesse et la pertinence de la recherche, sans rien oublier. Mars 7 Imaginaire = « March 7th • The Hunt » (confirmé par le joueur).
- La page de la tier list ne livre que l'onglet Mémoire du chaos dans son texte (Fiction pure et Ombre se chargent au clic ; navigateur non disponible). On prend donc la donnée dont Prydwen tire ces tiers : pages Analytics « Character usage over time », moyenne des 2 dernières phases (taux d'utilisation, score moyen par perso), mises à jour le 03/12/2026 — Fiction pure 4.7.1 « Fiction Made Truth », Ombre 4.7.1 + 4.6.1. Enregistré dans data/reference/prydwen.json → `analytique.pf` / `analytique.as` (scores sous le seuil d'affichage : `score` null, `sousSeuil` « <23000 » / « <3100 »). Mémoire du chaos : le tableau d'analyse n'a pas de noms, on garde les tiers de la tier list.
- simmode.js `forcesMode()` : force 0–1 par perso et par mode (Fiction pure / Ombre : score normalisé, sous le seuil = 0,1 ; Mémoire du chaos / Arbitrage : T0 1 … T5 0,1), passée à la recherche (`forces`).
- modes.js chercherPartieMode : départs triés du DPS le plus fort au plus faible ; voisins à priorité égale départagés par la force ; en recherche rapide, les départs dont le DPS a une force ≤ 0,12 sont sautés (rien n'est sauté en approfondie, et un perso sauté comme départ reste essayable comme voisin).
- Mesures : Mémoire du chaos 1036 stellaire — rapide 16 cycles en 42 s, approfondie 12 cycles / 4 étoiles en 106 s (inchangé) ; Fiction pure « Fiction devenue réalité » étage 4 rapide : 80 000 points en 23 s, sans erreur.

### 1.90.1 — un nœud n'est plus laissé sans équipe (2026-12-16)
- Bug de 1.88.0 : la vérification en 8 combats refaisait la répartition sans repli ; elle pouvait laisser un nœud sans équipe (Écho des ténèbres stellaire, recherche rapide : nœud 3 vide, « défaite », 50 cycles). Une répartition refaite qui laisse un nœud vide est maintenant ignorée, et le repli glouton passe après la vérification. Même recherche : 25 cycles, les 3 nœuds gagnés.
- Mesure Écho des ténèbres stellaire (12 combats par équipe) — persos à terre :
  - nœud 1 (Messager de la mort : Cauchemar de l'Essaim) : Kafka / Hysilens / Cygne noir / Tribbie perd 3 fois sur 4 (4 KO) ; avec Gallagher, gagne en 5 cycles mais 1 KO en médiane ; Louve 999 / Aha / Yao Guang / Robin 1 cycle, 0 KO ; Phaénon / Sunday / Dan Heng PT 8 cycles, 0 KO ;
  - nœud 2 (Le Donateur) : aucun KO pour toutes les équipes testées (Louve 2, Kafka 7, Phaénon 12-13) ;
  - nœud 3 (Roi Pom-Pom en alliage) : Louve 999 sans survie 3 cycles mais des KO dans 5 combats sur 12 ; Kafka + Gallagher 10, Phaénon 15-17, 0 KO.
  - Meilleure répartition sans KO trouvée : 20-23 cycles (2 étoiles). Le joueur a fait 3 étoiles en jeu (≤ 15 cycles, 0 KO) : équipes et cycles réels demandés pour caler cet étage.

### 1.91.0 — le maximum d'étoiles d'abord, persos à terre compris (2026-12-16)
Demande du joueur : viser le nombre d'étoiles maximum, pas le minimum de cycles (Écho des ténèbres stellaire : 1 étoile avec des persos à terre, alors qu'il a fait 3 étoiles en jeu).
- La répartition comptait déjà les étoiles en premier, mais : (1) la note de chaque équipe ne regardait que la vitesse, donc la recherche de chaque nœud préférait des équipes rapides où quelqu'un tombe ; (2) les persos à terre venaient de 1 combat d'essai.
- noteMoitie (Mémoire du chaos, Arbitrage) : chaque perso à terre (médiane) retire 200 d'AV épargnée (≈ 2 cycles), sans descendre sous la barre de victoire.
- Vérification en 8 combats (calcul.js) : note ET estimation (persos à terre, cycles) remplacées par celles des 8 combats ; nouvelle répartition si l'une change.
- Mesures : Écho des ténèbres stellaire — rapide 25 cycles, 2 étoiles (dont « personne à terre ») ; approfondie 17 cycles, 2 étoiles, 3 avec les améliorations proposées (Louve 999 taux CRIT ou Cygne noir chances d'app. → 15 cycles). Loi du plus fort stellaire — approfondie 12 cycles, 4 étoiles (inchangé).

### 1.92.0 — comptes Layrical : connexion Discord (Supabase) (2026-12-16)
Plan du § 8 bis, étape 1. Choix du joueur : nouveau projet Supabase, connexion Discord (Google à ajouter ensuite).
- Projet Supabase « layrical » (organisation Funkyll7's Org, plan gratuit, région West EU — Irlande) : https://puikvqesbkcsvawskeyo.supabase.co. Clé publique (publishable) dans nuage.js ; la clé secrète n'est nulle part dans le site.
- Table `public.comptes (user_id uuid pk → auth.users on delete cascade, data jsonb, maj timestamptz)`, RLS activée, 4 règles (lire / créer / modifier / supprimer) « auth.uid() = user_id ». Créée par le joueur dans le SQL Editor (« Success. No rows returned »).
- Application Discord « Layrical » (portail développeur Discord), redirection `https://puikvqesbkcsvawskeyo.supabase.co/auth/v1/callback` ; fournisseur Discord activé dans Supabase (identifiant et secret collés par le joueur). URL Configuration : Site URL https://funkyll7.github.io/starrail-tracker/, Redirect URLs https://funkyll7.github.io/starrail-tracker/**.
- assets/js/domain/nuage.js (`NuageSync`, même interface que GitHubSync) : supabase-js 2 chargé depuis jsDelivr seulement si une session existe ou au retour de Discord (flux PKCE, `?code=` retiré de l'adresse) ; à la connexion, le compte en ligne est fusionné au local (Compte.adopter) puis renvoyé ; ensuite chaque modification part après 2,5 s (upsert).
- main.js : la synchro active est Supabase dès qu'on est connecté, sinon GitHub (jeton) comme avant ; pastille « compte ✓ ». Réglages : carte « Mon compte Layrical » (Se connecter avec Discord / Se déconnecter).
- Non testé de bout en bout depuis le bac à sable (pas d'accès réseau à Supabase ni à jsDelivr) : premier essai à faire par le joueur sur le site en ligne.
- Reste : Google ; données publiques chargées pour tout le monde (data/compte.json du dépôt = compte du joueur) à revoir quand d'autres joueurs se connectent ; étape 2 (fonction Edge HoYoLAB).

### 1.93.0 — compte vide par défaut, admin réservé à Funkyll, synchro GitHub retirée (2026-12-16)
Le joueur s'est connecté avec Discord (« Connecté en tant que funky1. Tout est enregistré dans ton compte. »). Demandes : chaque visiteur part de zéro, seul son compte a les droits d'admin (calage et revue du simulateur), et la synchro GitHub ne sert plus.
- compte.js : data/compte.json n'est plus chargé (c'était le compte de Funkyll pour tout le monde). Une fois (clé `srt.base-vide-1`) : la copie locale du compte de Funkyll (joueur.uid masqué) chez un visiteur non connecté est effacée ; le vrai compte est dans Supabase. Le fichier reste dans le dépôt.
- Admin : table `public.admins (user_id → auth.users)`, RLS « chacun ne voit que sa ligne » ; `NuageSync.lireAdmin()`, `ctx.estAdmin()`. Réservé à l'admin : croix ✗ de la revue (revue.js), onglet « Mes croix ✗ » (savoir.js), carte « Boss simulé » / calage (réglages). Contrôle côté site seulement : ces données restent propres à chaque compte, rien de partagé n'est modifiable par un autre joueur.
- Synchro GitHub : plus utilisée ni affichée (main.js `SANS_SYNC`, réglages `AFFICHER_GITHUB = false`) ; le code de GitHubSync reste. L'import UID par GitHub Actions reste désactivé sans jeton.

### 1.93.1 — photo de profil Discord dans l'en-tête (2026-12-16)
- Connecté : la pastille d'état (en haut à droite, après « Réglages ») affiche la photo de profil Discord (`user_metadata.avatar_url`), anneau vert / orange (envoi) / rouge (erreur) ; texte « compte ✓ » si l'image ne charge pas. Non connecté : pastille texte comme avant.
- Table `public.admins` créée par le joueur (SQL de 1.93.0) : son compte est admin.

### 1.94.0 — liaison HoYoLAB (fonction Edge Supabase) (2026-12-16)
Plan du § 8 bis, étape 2.
- supabase/functions/hoyolab/index.ts (à déployer dans le projet layrical, nom « hoyolab », vérification JWT activée) : actions etat / lier / delier / lire (persos = avatar/info?need_wiki=true, index, chaos = challenge, fiction = challenge_story, ombre = challenge_boss, arbitrage = challenge_peak ; schedule_type 1 = saison en cours, 2 = précédente). En-tête DS (sel international), serveur d'après le 1er chiffre de l'UID (7 → prod_official_eur). « lier » vérifie les cookies sur `index` avant d'enregistrer.
- Cookies ltuid_v2 / ltoken_v2 chiffrés AES-GCM (clé dérivée du secret HOYO_CLE de la fonction) dans `public.hoyolab_liens` (supabase/hoyolab.sql) : RLS sans aucune règle, seule la fonction (service_role) y accède.
- Site : `NuageSync.hoyolab()` (functions.invoke) ; Réglages, carte « Compte HoYoLAB » (connecté seulement) : lier (UID, ltuid_v2, ltoken_v2 en champ masqué), « Lire mes persos » (nombre lu ; données brutes dans window.__hoyolab pour écrire l'import), délier.
- Prochaine étape : import des persos (format HoYoLAB → compte) et des runs réelles.

### 1.94.1 — nom réel de la fonction HoYoLAB (2026-12-16)
- La fonction Edge a été déployée sous le nom proposé par Supabase, « clever-function » (code de supabase/functions/hoyolab/index.ts). Le site appelait « hoyolab » → « Failed to send a request to the Edge Function ». Nom mis dans `SUPABASE.fonctionHoyolab` (nuage.js).

### 1.95.0 — extension Layrical : lier HoYoLAB en un clic (2026-12-16)
Demande du joueur : récupérer les cookies sans copier-coller. Un site ne peut pas lire les cookies d'un autre site (et ltoken_v2 est HttpOnly) ; seule une extension avec le droit `cookies` sur hoyolab.com le peut.
- extension/ (Manifest V3) : `pont.js` injecté seulement sur funkyll7.github.io/starrail-tracker/ (pose `data-layrical-ext`, relaie les postMessage du site) ; `fond.js` lit ltuid_v2 / ltoken_v2 (www, racine et act.hoyolab.com) et les envoie avec le jeton de session du joueur à la fonction (clever-function, action « lier ») ; messages acceptés seulement depuis le site Layrical ; les cookies ne passent jamais par la page. `manifest.firefox.json` (background scripts, id lien-hoyolab@layrical, Firefox et Firefox Android ≥ 121). tools/extension.sh → dist/layrical-extension-chrome.zip et -firefox.zip (dist/ ignoré par git).
- Fonction (supabase/functions/hoyolab/index.ts, à redéployer) : « lier » sans UID → UID Star Rail lu sur la fiche de jeu HoYoLAB (getGameRecordCard, game_id 6).
- Réglages, carte Compte HoYoLAB : « Lier avec l'extension » si elle est installée, sinon conseil de l'installer ; le copier-coller des cookies passe dans « Sans extension ». Aide : F12 = bouton panique sur Opera GX → Ctrl+Maj+I.
- Mobile : Firefox Android (extension à publier sur addons.mozilla.org, non listée possible) ; iPhone : pas de voie simple ; un lien fait sur ordinateur sert sur tous les appareils (il est dans le compte).

### 1.95.1 — l'extension se télécharge depuis le site (2026-12-16)
- assets/extension/layrical-extension-chrome.zip et -firefox.zip (copiés par tools/extension.sh, à relancer après chaque changement de extension/) ; Réglages → Compte HoYoLAB : boutons de téléchargement et étapes d'installation (mode développeur ; Firefox : module temporaire en attendant la publication).

### 1.95.2 — fenêtre d'installation de l'extension, espacements (2026-12-16)
- Clic sur un bouton de téléchargement : fenêtre « Installer l'extension Layrical », étapes numérotées pour le navigateur détecté (Opera GX / Opera / Edge / Brave / Chrome : page d'extensions à copier, mode développeur, charger le dossier ; Firefox : about:debugging, module temporaire). Le bouton principal propose la version du navigateur détecté.
- Carte Compte HoYoLAB : espacements réguliers (grille, 14 px entre blocs, volets séparés par un filet).

### 1.96.0 — onglet « Lier HoYoLAB » et import complet des persos (2026-12-16)
- Nouvel onglet « Lier HoYoLAB » après Réglages (icône ActivityIcon du téléphone du jeu) : connexion Discord demandée d'abord, puis la carte Compte HoYoLAB (déplacée depuis Réglages) : téléchargement de l'extension, lien en un clic, saisie manuelle en option. Une fois lié, l'onglet affiche le pseudo du jeu et, en petit, l'UID (`ctx.majOngletHoyolab`, données dans compte.joueur : uid, pseudo, niveau, hoyolab). Barre du bas mobile : 6 onglets.
- Fonction (à redéployer) : « lier » lit la fiche de jeu HoYoLAB (getGameRecordCard) et renvoie uid, pseudo et niveau du compte Star Rail.
- Signalé par le joueur : « Lire mes persos » ne lisait pas stats, eidolons, cônes… (il ne faisait que compter). → « Importer mes persos » : assets/js/domain/hoyolab.js `convertirHoyolab()` convertit avatar/info au format de l'import de vitrine (convertirPerso de mihomo.js) : niveau, eidolons (rank), cône (equip : id, nom, superposition, niveau), reliques et ornements (pos, set d'après l'id de pièce → data/reference/sets.json, stat principale, sous-stats et nombre de jets), traces (skills.point_id → arbre), panneau = valeurs finales `properties` (noms français de `property_info`, « % » → stats en pourcentage). Puis fusion comme la vitrine (fusionImport / retrouver). Stats au nom non reconnu : ignorées et listées, jamais inventées.
- Format HoYoLAB écrit d'après les modèles de genshin.py, pas encore vu en vrai : à vérifier sur le premier import du joueur.

### 1.97.0 — tous les persos du jeu ajoutables à la main (2026-12-16)
Demande du joueur : pour les nouveaux comptes, tous les persos cliquables et ajoutables à la main, comme les cônes.
- Personnages : interrupteur « Possédés seulement » (décoché d'office si le compte n'a aucun perso). Décoché, la grille montre aussi les persos du jeu absents du compte (data/reference/persos.json, 94 entrées : Pionnier une fois par Voie, ids pairs 80xx écartés, nom du kit à la place de {NICKNAME}), grisés avec un « + ».
- Clic : le perso est ajouté (niveau 80, E0, sans cône ; stats = stats de base du jeu au niveau 80, taux CRIT 5 %, DGT CRIT 50 %) puis sa fiche s'ouvre pour régler eidolon, niveau, cône et stats. Reconnu comme déjà possédé par gameId, id ou kit.

### 1.97.1 — images du Pionnier dans la liste des persos à ajouter (2026-12-16)
- Les tuiles « + » du Pionnier n'avaient pas d'image : idPerso (images.js) ne trouve le Pionnier que par sa Voie, que la tuile ne passait pas. La tuile passe la Voie, et idPerso se sert maintenant de l'identifiant du jeu (`gameId`) quand il est connu (persos ajoutés à la main, imports). Vérifié : les 5 Pionniers (Destruction, Préservation, Harmonie, Souvenir, Allégresse) ont leur image.

### 1.98.0 — persos liés : March 7th et Pionnier (2026-12-16)
Précision du joueur : March 7th Préservation et March 7th Chasse partagent leur niveau comme le Pionnier (en avoir une, c'est avoir l'autre) ; l'extension (HoYoLAB) ne lisait pas March 7th Préservation.
- assets/js/domain/groupes.js : groupes [1001, 1224] et [8001, 8003, 8005, 8007, 8009] (Pionnière = id pair, même entrée) ; liste des persos du jeu, `nouveauPerso`, `possede`, `aCompleter` (membres manquants d'un groupe déjà présent, au niveau le plus haut du groupe, stats de base du jeu). Noms des membres : ceux du kit (« March 7th (Préservation) », « March 7th (Chasse) », « Pionnier (Destruction) »…).
- Ajout à la main (Personnages) : cliquer March 7th ou un Pionnier ajoute tout le groupe. Import HoYoLAB et import de vitrine : les membres manquants des groupes présents sont ajoutés après l'import.

### 1.98.1 — les deux March 7th importées avec leurs eidolons (2026-12-16)
Demande du joueur : trouver un moyen d'avoir les eidolons (de March 7th Préservation, absente après l'import).
- genshin.py n'utilise qu'un appel pour les persos Star Rail (`avatar/info?need_wiki=true`) ; il renvoie chaque March 7th avec ses propres eidolons. Cause réelle : `retrouver()` (mihomo.js) rapprochait aussi par le nom ; les deux s'appellent « March 7th » → la 2e écrasait la 1re. Deux persos à l'identifiant de jeu différent ne sont plus jamais rapprochés (ni par id du site, ni par nom).
- convertirPerso : nom du kit pour March 7th (Préservation / Chasse) et le Pionnier (HoYoLAB donne le pseudo du joueur comme nom du Pionnier).
- Pionnier : HoYoLAB ne renvoie que la Voie active. Pour les eidolons d'une autre Voie : changer de Voie en jeu puis réimporter (les imports se cumulent), ou les régler dans la fiche.

### 1.98.2 — Pionnier : état de chaque Voie après l'import (2026-12-16)
Recherche demandée par le joueur (toutes les Voies du Pionnier) : aucune source ne les donne d'un coup. genshin.py n'a qu'un appel persos (avatar/info) et son modèle de réponse n'a aucun champ multi-Voie ; la vitrine (Mihomo/Enka) montre aussi la seule Voie active ; les eidolons du Pionnier viennent d'objets (« Ombres ») propres à chaque compte, donc pas calculables.
- Solution retenue : une Voie à la fois, cumulée (les imports ne touchent pas aux autres Voies). Après « Importer mes persos », liste des Voies du Pionnier : lue maintenant (E…), dernier import le …, ou jamais importée (changer de Voie en jeu puis réimporter, ou régler dans la fiche).

### 1.98.3 — persos liés « non lus », eidolons de March 7th (2026-12-16)
Demandes du joueur : icône « non lu » et ni stats, ni eidolons, ni traces sur les Voies du Pionnier pas encore lues ; March 7th importée en E0 alors qu'il pense l'avoir E6.
- groupes.js `persoNonLu` : un membre de groupe ajouté automatiquement (autre Voie du Pionnier, autre March 7th) n'a ni stats, ni base, ni eidolon (null), ni traces, et porte `nonLu: true` (le perso cliqué à la main garde les stats de base). Tuile : badge gris « non lu », portrait grisé. Un import (fusionImport) remet `nonLu: false`.
- Eidolons HoYoLAB : `rank` si présent, sinon nombre d'eidolons débloqués dans `ranks[].is_unlocked` (vérifié sur des données d'essai : E6 et E2 lues).
- Après l'import : ligne « March 7th (Préservation) : lue, E… / pas renvoyée par HoYoLAB » pour chacune ; liste des Voies du Pionnier (une Voie « non lue » n'est plus présentée comme importée).
- Limite : une March 7th ajoutée avant 1.98.1 (fusion par le nom) ou par 1.98.0 garde son E0 tant que HoYoLAB ne la renvoie pas ; un nouvel import la corrige si elle est renvoyée.

### 1.98.4 — anciennes fiches liées passées « non lues » (2026-12-16)
- Capture du joueur après import : « March 7th (Chasse) » E6 (lue), « March 7th » E0 = fiche de March 7th Préservation créée par 1.98.0 (stats de base, E0), jamais mise à jour → HoYoLAB ne l'a apparemment pas renvoyée.
- `corrigerAnciensAjouts` (groupes.js), à l'ouverture de Personnages : une fiche de perso lié (March 7th, Pionnier) source « manuel », jamais importée, sans cône, taux CRIT 5 % / DGT CRIT 50 % et E0 → « non lue » (stats, base et eidolon vidés, nom du kit). Une fiche saisie ou complétée à la main n'est pas touchée.
- À confirmer avec le joueur : la ligne « March 7th (Préservation) : … » affichée après l'import (renvoyée ou non par HoYoLAB).

### 1.98.5 — doublons de persos après l'import HoYoLAB (2026-12-16)
Signalé par le joueur : le cône de Louve d'argent Niv. 999 (« Terrain de jeu universel ») compté deux fois.
- Cause : l'ancienne fiche « Silver Wolf LV.999 » (id silverwolflv999, sans kit ni identifiant de jeu, comme 27 anciennes fiches) n'était pas reconnue par l'import HoYoLAB (« Louve d'argent Niv. 999 », id sw999) → deuxième fiche, deuxième exemplaire porté du cône.
- `retrouver()` rapproche aussi par kit ; `kitDe()` retrouve le kit des anciennes fiches par identifiant de jeu, nom ou id (les 27 se résolvent).
- `doublons()` (mihomo.js), à l'ouverture de Personnages : fiches du même kit sans identifiants de jeu contradictoires → on garde la plus récemment importée, on y reporte notes et kit forcé, l'autre est retirée (message affiché). Pionnier / Pionnière (identifiants différents) jamais fusionnés. Aucun doublon dans l'ancien compte de référence.

### 1.98.6 — erreurs passagères de l'hébergeur (2026-12-16)
- Capture du joueur : « Impossible de charger les données : data/modes/arbitrage.json : 503 » (GitHub Pages indisponible un instant, pendant les mises en ligne rapprochées ; le fichier est intact).
- base.js `charger` : sur 5xx, 2 nouveaux essais (1 s puis 3 s) ; un échec n'est plus gardé en mémoire (le prochain affichage réessaie). sw.js : sur 5xx, la dernière copie en cache est servie si elle existe.

### 1.99.0 — 4e étoile du mode Stellaire, portrait d'Asat Pramad (2026-12-16)
- Fiche d'étage en Stellaire : 4 objectifs (objectifsEtage : les 3 des nœuds + l'objectif spécial « Obtenir 3 étoiles et gagner avec 33 cycles ou plus restants »). La 4e étoile utilise l'étoile officielle du mode à 3 nœuds (textures du jeu : spriteoutput/ui/abyss/tierce/ChallengeTierceModeStarColor → assets/img/icones/etoile-stellaire.webp, halo ChallengeTierceModeStarLight gardé), grisée tant qu'elle n'est pas obtenue, fond irisé. Carte des étages : 4e étoile ajoutée sous le dernier étage quand l'interrupteur Stellaire est activé.
- Asat Pramad, Seigneur du Samvartasthâyi (Roi de l'Arbitrage, Monster_8015030, sans portrait extrait) : illustration officielle fournie par le joueur, affichée depuis le wiki Fandom FR (`MONSTRES_WIKI` dans images.js, sans copie : le réseau du bac à sable ne joint pas static.wikia.nocookie.net), en no-referrer ; cadrage sur le haut dans les portraits ronds.

### 1.99.1 — Site adapté aux grands écrans (2026-12-16)
- Largeur du site : `--largeur-site: clamp(1100px, 90vw, 1760px)` (en-tête et vues) au lieu de 1100 px fixes ; police de base 17,5 px dès 1800 px de large, 19 px dès 2300 px.
- Écrans ≥ 1200 × 820 : les scènes des modes (salle, Fantômes, Arbitrage) prennent la hauteur disponible (100vh − 300 px) au lieu de 460-560 px. Mobile et petits écrans inchangés.

### 1.100.0 — Cristaux agrandis, fonds Fantômes/Arbitrage, aperçu continu, équipement et bénédictions dans la fiche (2026-12-16)
- Salle de l'oubli / Fiction pure : cristaux et oiseaux grossissent pour remplir la scène (zoom 1 → 1,9 calculé par ResizeObserver selon largeur et hauteur, `ajusterTailleCristaux`) ; 12 étages : deux rangées de 6 quand ça les rend nettement plus grands.
- Fantômes : les saisons sans bannière dans les textures (3018+, textures 4.3) prenaient la bannière 3017 (autre boss). Repli : fond officiel générique du mode `ChallengeBossBuffBg` (dunes, aurore) + sablier officiel `ChallengeBossQuestHourglass1` derrière l'emblème, dans la scène et la tuile d'accueil ; boss fondus vers le bas.
- Arbitrage : saisons 8-11 prenaient la bannière 4007 (autre boss). Repli : `AbyssAlternationBgNew` (fond cosmique officiel) et le boss actuel (Asat Pramad) au premier plan (`fond-generique`). tools/extraire_decors.py fait de même.
- Tuiles de cônes : nom et étoiles toujours sous l'image (le réglage S1 × 1 des possédés ne les fait plus remonter).
- Aperçu en direct : republié pendant toutes les recherches d'équipes (croisement, rééquilibrages : `suivi`) et après chaque répartition (`apercuDe`), plus seulement pendant la 1re phase (≈ 40 %). Fiche : un nœud vide dans l'aperçu est vidé (sinon un perso déplacé restait en double).
- Fin de recherche dans la fiche : sous chaque nœud, le cône (Sx) et les sets de reliques/planaires de chaque perso (`equipementEquipe`), et la bénédiction à choisir (Fantômes : 1 parmi 3 du nœud ; Fiction pure Fever ; Arbitrage : bénédiction du Roi) avec son texte (`bonus` dans finirMode).

### 1.101.0 — Cônes de l'historique des vœux (2026-12-16)
- HoYoLAB ne renvoie que le cône porté par chaque perso (pas d'inventaire). Nouvelle carte « Tous tes cônes (historique des vœux) » dans l'onglet Lier HoYoLAB (sans compte Layrical requis) : 1) « Copier la commande PC » → `iex (irm '…/assets/outils/voeux-ps1.txt')` (script ASCII, lit Player.log pour trouver le jeu puis le dernier lien getGachaLog dans webCaches/…/data_2, le copie ; rien n'est envoyé) ; 2) « Coller et importer » lit le presse-papiers (ou le champ) et importe.
- domain/voeux.js : lireLienVoeux (lien du jeu → API getGachaLog, paramètres authkey gardés), lireHistorique (bannières 11, 12, 1, 2, puis 21/22 collaboration via getLdGachaLog ; pages de 20 avec end_id, pause 300 ms, reprise sur retcode -110, -101 = lien expiré), conesDesVoeux (4★/5★, item_id à 5 chiffres → coneParIdJeu ; superposition estimée : n doublons → S min(5, n), au-delà 2e exemplaire), fusionnerCones (n'abaisse jamais).
- Lecture : via l'extension Layrical 1.1.0 (nouveau message « voeux », hôtes public-operation-hkrpg(-sg) autorisés, chemin get(Ld)GachaLog seulement) ; sinon fetch direct depuis la page ; si HoYoverse refuse (CORS), message pour installer / mettre à jour l'extension.
- Non couverts par l'historique : cônes de boutique, passe de combat, événements (à cocher à la main).

### 1.101.1 — Historique des vœux gardé dans le compte (2026-12-16)
- Le jeu ne montre que 6 mois de vœux. Chaque import ajoute les vœux 4★/5★ (id, item_id, rang, bannière, date, nom) à `compte.data.voeux` (union par id : `unionVoeux`, aussi dans `fusionner` pour la synchro) ; les cônes sont recomptés sur tout l'historique gardé. La carte affiche l'historique gardé (nombre, dates) et rappelle de réimporter au moins tous les 5 mois.

### 1.102.0 — Étoiles en jeu (HoYoLAB) et meilleure simulation (2026-12-16)
- domain/performances.js : clé `mode|saison|niveau(|s)`. `etoilesDepuisHoyolab` : challenge / challenge_story / challenge_boss (all_floor_detail : maze_id, star_num, extra_star_num, is_tierce, round_num, scores des nœuds ; étage retrouvé par maze_id, sinon par schedule_id + numéro du nom, romain ou chiffres) et challenge_peak (challenge_peak_records : mob_records / boss_record, hard_mode → |s). `meilleureQue` (étoiles, puis cycles ou points), `perfDeResultat`.
- Compte : `data.jeu` (étoiles en jeu, la plus récente gagne à la fusion) et `data.meilleures` (meilleure simulation, la meilleure gagne), `enregistrerEtoilesJeu`, `enregistrerMeilleure`.
- Import : bouton « Importer mes étoiles en jeu » (Lier HoYoLAB) et automatiquement après « Importer mes persos » ; saison en cours + précédente pour chaque mode (`importerEtoilesJeu`). Fonction Supabase : arbitrage avec schedule_type 1 / 3 (à redéployer).
- Carte des étages : étoiles cochées d'après le jeu si importées (sinon la simulation) ; 4e étoile Stellaire d'après extra_star_num. Fiche : bloc « En jeu » + « Meilleure simulation » (étoiles, cycles/points, date, profondeur, équipes, bouton « Replacer ces équipes »). Chaque recherche automatique ou test à la main qui bat le record est gardé (toast).

### 1.102.1 — Portrait de Yabuli (2026-12-16)
- Yabuli, sang de la déchéance divine (Monster_5034010, sans portrait extrait) : image du wiki Fandom EN fournie par le joueur, dans `MONSTRES_WIKI` (affichée depuis son adresse, no-referrer).

### 1.102.2 — Plus de places vides pendant la recherche (2026-12-16)
- Les tâches de recherche d'équipes sont entrelacées par nœud (nœud 1, 2, 3, puis 2e part…) : tous les nœuds démarrent ensemble.
- chercherPartieMode : aperçu envoyé dès le criblage (chaque nouveau meilleur départ), plus seulement à sa fin (long en approfondie).
- Fiche : un nœud pas encore cherché garde son équipe (moins les persos placés ailleurs par l'aperçu) et affiche « recherche en cours… ». Test Fiction pure stellaire approfondie : les 3 nœuds remplis avant 20 %.

### 1.102.3 — Étoiles en jeu réglables à la main (Xianzhou, Belobog) (2026-12-16)
- HoYoLAB (challenge) ne renvoie que la Mémoire du chaos (saison en cours / précédente) : pas les Mémoires permanentes de Xianzhou et Belobog. Fiche : les 3 étoiles « En jeu » sont cliquables (source « manuel », aussi pour corriger un import) ; carte des Mémoires permanentes : bouton « Tout marquer 3★ en jeu ».

### 1.102.4 — Emplacement de la 4e étoile toujours visible (2026-12-16)
- Carte des étages (Mémoire du chaos, Fiction pure) et difficultés des Fantômes : le dernier étage montre toujours l'emplacement de la 4e étoile Stellaire (étoile officielle grisée si non obtenue, allumée d'après l'import HoYoLAB ou la simulation stellaire), même interrupteur Stellaire éteint.

### 1.102.5 — 4e étoile alignée (2026-12-16)
- Étoiles des cristaux / oiseaux : alignées au centre verticalement, groupe de 4 recentré sous le numéro, l'étoile officielle ne rétrécit plus (flex: none) dans les cristaux agrandis.

### 1.103.0 — Arbitrage : les 3 Cavaliers ensemble, sans perso réutilisé (2026-12-16)
- Règle du jeu (guides 4.x : 3 équipes distinctes pour les Cavaliers, persos non réutilisables entre eux, Roi au choix libre ; Roi renforcé si les Cavaliers ne sont pas battus) : cliquer sur un Cavalier ouvre une fiche « Les 3 Cavaliers » à 3 nœuds (niveau synthétique `cavaliers` dans dessinerArbitrage) ; la recherche les combine sans doublon comme les nœuds des autres modes.
- modes.js : moitiesDe(niv.cavaliers) → une partie par Cavalier (ses vagues, objectifs, cycles) ; objectifsEtage → 9 objectifs portant `noeud` et `cyclesMax` ; etoilesDe évalue un tel objectif sur son seul nœud.
- Fiche du Roi : rappel « simulé avec les 3 Cavaliers battus ».
- calcul.js : moins de cœurs que de tâches → chaque vague de tâches a sa part du temps (le 3e nœud n'attend plus toute la recherche). Test 2 cœurs : 3 Cavaliers remplis à 20 %, 9 objectifs, 12 persos équipés.

### 1.103.1 — Aperçu : plus de nœud vide quand ses équipes sont prises ailleurs (2026-12-16)
- apercuSansDoublon : listes plus longues (18 par nœud à 3 nœuds, 30 à 2) et, si un nœud reste vide alors qu'il a des équipes, sa meilleure équipe compatible parmi toutes celles vues (étoiles recalculées). Cas vu sur les 3 Cavaliers : Cavalier (II) vide, ses meilleures équipes partageant des persos avec les deux autres.
- Fiche : « victoire dès le 1er cycle » au lieu de « 0 cycle ».

### 1.104.0 — Arbitrage : battre les 3 Cavaliers avant les étoiles (2026-12-16)
- combinerEquipesMode : Arbitrage à plusieurs nœuds → chaque Cavalier gagné vaut 1e12 (plus que toutes les étoiles, 1e9 chacune) ; apercuSansDoublon idem (objectifs à `noeud`). Un Cavalier perdu = Roi renforcé en jeu.
- calcul.js : après la vérification à 8 combats, si un nœud est perdu, jusqu'à 2 tours de recherches ciblées (reequilibrages, 6 s en rapide / 30 s en approfondie), vérification des nouvelles équipes, nouvelle répartition gardée seulement si elle gagne au moins autant de nœuds.
- Meilleure simulation : nombre de nœuds gagnés gardé (`gagnes`) et prioritaire sur les étoiles dans meilleureQue.
- Fiche du Roi : alerte rouge si un Cavalier n'est pas battu (étoiles en jeu, sinon meilleure simulation des 3 Cavaliers).
- « victoire dès le 1er cycle » aussi pour le résultat automatique d'un nœud.
- Constat (compte de test, rapide, 2 cœurs) : le Cavalier (II) n'est gagné qu'avec le noyau Loup argenté 999 / Aha / Yao Guang, aussi le seul gagnant du (I) ; l'équipe Phaénon gagne en essai mais perd sur 8 combats.

### 1.105.0 — Comparer la simulation aux runs du jeu ; Fiction pure recalée (2026-12-16)
- Import HoYoLAB des étoiles : chaque nœud garde l'équipe jouée (ids du jeu) et son score (Fiction pure, Fantômes) ou ses cycles (Arbitrage). Fiche : « Tes équipes en jeu » + bouton « Les simuler pour comparer » (replace les équipes et lance « Tester mes équipes ») ; chaque nœud affiche alors « jeu X (simulé ±N %) ».
- Calage : Fiction pure ×1 → ×0,8 (+27 % mesuré). Constats consignés dans calage.json (historique) : Fantômes 3023 stellaire, nœud 3 très surestimé ; Arbitrage Niveau caché, Cav II sous-estimé (Achéron perd à 76-87 %), Cav III et Roi surestimés. Pas de facteur global qui colle : à recaler nœud par nœud avec les comparaisons.

### 1.105.1 — Équipes du jeu retrouvées aussi par le nom (2026-12-17)
- Fiche, « Tes équipes en jeu » : id du jeu → perso du compte par gameId, sinon par nom (FR / EN de data/reference/persos.json) pour les fiches créées avant les gameId. Test : équipes replacées dans les places ; la simulation de comparaison se lance quand les 4 places de chaque nœud sont remplies.

### 1.106.0 — Arbitrage recalé sur les vraies équipes du joueur ; échanges entre nœuds (2026-12-17)
- Calage Arbitrage ×3 → ×2,5 (équipes réelles : Cav I Louve Niv. 999 / Aha / Yao Guang / Aventurine ; Cav II Kafka / Hysilens / Black Swan / Gallagher, 5 cycles, 1 étoile ; Cav III Phaénon / Robin / Dan Heng • PT / Sunday, 5 cycles ; Roi 2 cycles). À ×2,5 sur 24 combats : Cav II gagné 96 % en 3 cycles, Cav III 71 % en 4, Roi 2 cycles (= réel).
- Rattrapage d'un nœud perdu, tour 0 « échanges » : le nœud perdu essaie les équipes (gagnantes) des autres nœuds, les autres nœuds essaient les siennes, et chaque nœud qui céderait son équipe cherche une remplaçante sans elle (amorces : équipes de référence Prydwen compatibles + ses candidats). Puis recherches ciblées (reequilibrages), 3 tours au plus.
- Constat : en recherche approfondie, la répartition du joueur est retrouvée (Cav I Louve, Cav II DoT, Cav III Phaénon / Robin / Sunday / Dan Heng • PT) ; en rapide (2 cœurs) le Cav III reste à Phaénon perdant (essais à 1 combat).

### 1.107.0 — Aide d'Aha contre la Voracité ; Arbitrage : pas de bénédiction pour les Cavaliers (2026-12-17)
- Aide d'Aha (événement 4.6, MazeBuff 3034011-3034013) : dans toute étape corrompue par la Voracité, tous les alliés gagnent ATQ / DÉF / PV max / VIT plats et DGT CRIT (niv. 3 : +300 / +240 / +600 / +12 / +30 %). modes.js AIDE_AHA, battle.js (constructeur), niveau réglable dans la fiche (compte.data.joueur.aideAha, 3 par défaut), passé dans DATA (simmode, fiche).
- Revue Arbitrage : « aide-aha » et « bonus-cavaliers » (aucune bénédiction pour les Cavaliers dans ChallengePeakConfig ; seul Échec et mat en a) en vert, avec sources. Anéantissement (soins −70 %, Cavalier III) déjà simulé.
- Mesure : Arbitrage à F = 1 avec l'aide toujours trop faible (équipes Allégresse et Phaénon) ; facteur 2,5 gardé, piste notée dans calage.json.
- Fiction pure confiée à un agent (revue complète sur les données du jeu, objectif : plus de multiplicateur).

### 1.108.0 — Fiction pure : règles du mode lues dans le jeu (2026-12-17)
- Revue Fiction pure : vagues (3 par moitié, mort de l'élite liée / Agrégat 8003060 = purge de l'équipe sombre, +5 de jauge et 3 % des PV max en DGT réels à une élite par mort), renforts (5 ennemis sur le terrain, PV / ATQ propres à chaque vague : nœud 4 PV +4 / +9 / +42, ATQ 0 / +5 % / +12 %), Panache (+2 de jauge par changement, y compris consommation d'Aha), Trêve (15 instances de 3,5, cible au hasard à chaque instance), Ferveur (seuil 100, 100 VA, jauge relancée de +5 par mort pendant la Ferveur, max 30) : toutes en « exact » avec leurs sources (StageInfiniteWaveConfig, StageConfig, FantasticStoryHard / FantasticStory abilities, MazeBuff 3031221-3031224, BattleEvent 30501 / 30505). 50 entrées d'ennemis (renfort / lié / agrégé) vérifiées.
- Code : battle.js (Trêve, Ferveur, ahaInstant ne retire plus la VIT +40 de la Ferveur, PV / ATQ de vague dans Rencontre.creer, purge à la mort, zones sur 5 ennemis), modes.js vaguesInfo, extraire_modes.py infos_vagues, fiction.json vaguesInfo.
- Mesure : à F = 1, 7 600 / 18 732 / 33 209 (réel 21 520 / 30 120 / 40 000). L'ancien ×0,8 compensait des règles absentes (PV de vague, +5 par mort) ; F passe à 2,3 (92 788 pour 91 640). Déficit global de DGT restant, du même ordre que l'Arbitrage (×2,5) : cause commune à chercher.
- Reste : saison précédente (2027), capacités propres des ennemis.

### 1.109.0 — Arbitrage : vraie limite de combat (800 AV), Yabuli et effets d'étage selon le jeu (2026-12-17)
- Cause principale de l'écart : limite de combat de l'Arbitrage calculée avec un 1er cycle de 150 AV (650 AV pour 6 cycles) au lieu de 300 (800 AV) ; toute victoire entre 650 et 800 AV comptait perdue (Cavalier II « 5 cycles »). Mémoire du chaos et Fiction pure (1er cycle 150) non concernées.
- battle.js : Bain de sang (bouclier d'abord, mnémesprits inclus sauf Servant de Castorice, coup fatal), Restes corrompus à l'entrée en combat, Interférence une fois par attaque et par cible ; Yabuli selon le jeu (bouclier 0,65 × PV max sous 70 %, DGT hors Allégresse −75 %, dissipation 0,35 × (1 − charge) × PV max, Germe tué −2 % PV max, Déséquilibre homéostasique VIT 66 / 40). boss.json Yabuli mis à jour.
- Revue : comptage-cycles, s11-bain-sang, s11-restes en exact (BattleTargetConfig 3001-3005, MazeBuff 3033058 / 3033093 / 94 / 25 / 26, abilities). Restent approchés : Yabuli (contrôleur de réduction flottante), Joie suprême (Mécanoïde épéiste, BattleEvent 60061, non simulé), Marteau et Enclume, Asat, Murata, Bananacadémique.
- Mesures à F = 1 (24 combats) : Cav I 100 % en 3 cycles (réel ≤ 2), Cav II 92 % en 5 (réel 5, exact), Cav III perdu à 79 % (réel 5), Roi 4 cycles (réel 2). Calage 2,5 → 1,5 : Cav I 2, Cav II 4, Cav III 44-54 % en 5-6, Roi 3.
- calage.json : entrée Fiction pure déplacée de runsReelles vers historique.

### 1.110.0 — Chevalier d'argent (Fantômes, nœud stellaire) : modèle dédié d'après le jeu (2026-12-17)
- battle.js (chevIA, chevCapacite, chevInvoquer, chevFacteur, chevRupture, chevPhase, chevCible…) et boss.json « chevalier » : IA Monster_W2_Argenti_00_AI_IF (AIFlag / SAIFlag, OneMore), statues Lance / Bouclier / Honneur avec délais et faiblesses des compétences, partage des DGT (20 % statue / 80 % Chevalier, retiré en Rupture de la statue), Protection (5 ennemis vivants), armure (−50 % hors Rupture, +100 % en Rupture, action ≥ 150 %), Frénésie douce, Égide stellaire, état de défense, Balayage, Destin inéluctable ; statues hors du total des PV pour les points.
- Mesures nœud stellaire 3022 à F = 1 (réel 2 709) : Kafka / Hysilens / Black Swan / Gallagher 3 192 → 3 423 ; Phaénon / Robin / Sunday / Dan Heng • PT 2 780 → 2 985 ; Louve 999 / Aha / Yao Guang / Aventurine 3 816 → 3 770. Pas encore plus proche du jeu : équipe réelle du joueur inconnue ; hypothèses ouvertes (réduction du Chevalier sur les 80 % partagés : testée, 3 423 → 3 273 ; ciblage des statues ; bonus de DÉF de la Protection, bouclier des statues, DGT à la mort des Lances, compétences 21-24 non lues). Revue « noeud99 » en approche.

### 1.110.1 — Chevalier d'argent : les DoT des statues ne passent pas au boss (2026-12-17)
- encCoup : partage 20 / 80 désactivé pour les DGT sur la durée (constat du joueur ; le partage du jeu est déclenché par les coups). Nœud 3 (Hysilens / Kafka / Ruan Mei / Dan Heng • PT) à F = 1 : 3 440 → 3 346 (réel 2 709). Journal : la Rupture du Chevalier (≈ 296 AV) lui retire ≈ 34 % des PV totaux en ≈ 110 AV (vulnérabilité +100 %, ultimes activés par Braises destructrices) ; reste à trouver ce qui rend la Rupture plus rare ou moins rentable en jeu (dernière passe).

### 1.110.2 — Chevalier d'argent : DoT de nouveau partagés (vérifié dans le jeu) (2026-12-17)
- Annule 1.110.1 : vérification des fichiers du jeu, OnBeforeBeingHitAll se déclenche aussi pour les DoT (36 capacités du jeu y filtrent explicitement AttackTypes [DOT]) et le partage du Chevalier (WMMonster_W2_Argenti_00_IF_DamageSplit_Ohters) n'a pas ce filtre : les DoT sur les statues passent bien à 80 % au boss.

- **2026-12-17 (soir)** — version 1.110.3 : vidéos du joueur sur le nœud 3 de l'Ombre (Hysilens / Kafka / Ruan Mei / Dan Heng • PT), lues image par image. Chronologie réelle dans `data/modes/calage.json` (`runsReelles`) : phase 1 = 714 AV, phase 2 = 538 AV, fin à 709 restantes ; PV du boss 82 % à ~285 AV puis plateau (77 % à 484 AV), rupture vers ~500 AV, 77 → 31 % en ~80 AV. Simulation à F = 1 sur 12 graines : 987 AV consommées (732-1 159) contre 1 291 en jeu (3 050 points contre 2 709). **Écarts à corriger lors de la dernière passe** : (1) le Bouclier (posture « Moisson dorée », 4 statues + provocation) arrive à ~275 AV en jeu (boss 86 %) contre 422 AV en sim (55 %) → vérifier la cadence d'actions du boss avant la 2e posture (1re action vue à ~15 AV en jeu contre 51 en sim, actions supplémentaires `om()`), (2) la sim brise le boss à ~314 AV, le joueur à ~500 AV → la barre de robustesse n'est pas atteignable pendant statues / provocation (attaques forcées sur l'unité provocatrice), à modéliser. Aucun changement de code.

- **2026-12-18** — écart n°1 (Bouclier trop tardif) testé sans correction : l'IA du Chevalier vient bien des fichiers du jeu (SAIFlag = compteur, aucune condition de PV) ; vitesse du boss ×1,15 / ×1,3 → temps total inchangé (885-944 AV contre 935) ; Bouclier au 4e tour à la place de la Piété → plus rapide encore (879). La Rupture à ~314 AV retarde le tour du boss (Bouclier à 422 au lieu de ~339) : le vrai levier reste la Rupture trop précoce (barre de robustesse non atteignable pendant statues / provocation). Prochaine piste : relever les tours du boss image par image sur la vidéo (bannières de posture) avant de toucher au code.
- **2026-12-18 (suite)** — Chevalier d'argent : (1) l'identifiant `rmc` est le Pionnier Souvenir (Mem), PAS Ruan Mei (`ruanmei`) ; les mesures « 987 AV » étaient avec `rmc`, celles de 1.110.0 (3 440 pts, ≈ 560 AV) avec `ruanmei` (à F = 1 : 572 AV / 3 440 pts, 635 AV / 3 369 pts avec le correctif ci-dessous). Si l'équipe réelle est bien avec le Pionnier (« RMC » en jargon), tout colle ; si c'est Ruan Mei, l'écart reste ×2 (premier tour du boss à 14 AV, Rupture à ≈ 231 AV, Bouclier après la Rupture). (2) Correctif battle.js (encCoup) : les 80 % partagés vers le Chevalier subissent ses atténuations (Protection inébranlable −50 % hors Rupture / +100 % en Rupture, défense, Égide, Frénésie) ; avec `rmc` : 1 306 AV et 2 672 pts (réel 1 291 AV / 2 709), phase 1 ≈ 754 AV (réel 714). Drapeau de test `SANS_RED_PART`. (3) Skill15 : chaque statue du Bouclier provoque un allié (MCommon_CTRL_Taunt_ArgentiTotem_02_IF, TargetSelectRestrict = la statue) → chevCible renvoie une statue du Bouclier tant qu'il en reste ; drapeau de test `SANS_PROVOC` ; sans effet sur ce nœud (la Rupture arrive avant le Bouclier). Protect n'est posé que par Skill11 (vérifié : aucune autre capacité ne l'ajoute). (4) Hoolay : le facteur « VIT par loup » 0,05 venait d'une autre variante (203401608) ; la compétence 203401008 de Hoolay du MdC 1036 donne [0 ; 0,15 ; 0,33] → 0 ; VIT des loups 0,3 et du chef 0,4 confirmées par MonsterSkillConfig ; 75 / 25 de l'invocation = seulement le boss de l'Univers simulé (MonsterType_W2_LycanKing_RLBoss, hachage 1131341059) : 50 / 50 pour le MdC. Non résolus (valeurs fournies par l'évènement de combat, introuvables dans ConfigAbility) : P3-P6_LycanXXDelay, compte à rebours 105, avances 0,85 / 0,77.
- **2026-12-18 (Fiction pure)** — mesures à F = 1 (script /tmp/pfreel2.mjs) : réel 21 520 / 30 120 / 40 000 ; sim ×(1 + PV de vague) 6 400 / 20 510 / 31 752 ; sans bonus de PV tout plafonne à 40 000 ; avec ×(1 + 0,3 × PV) 24 000 / 31 958 / 40 000 (95 958 au total). Le facteur 2,3 ressemble donc à un bonus de PV de vague mal calculé. À vérifier dans MFantasticStory_Wave_Ability_0001 (BattleEvent, absent du disque) avant d'agir ; crochet de test `globalThis.KPV` dans battle.js (creer).
- **2026-12-22** — dépôt Config lisible via `git -C /home/claude/data-jeu/tbgd/repo show HEAD:Config/...`. (1) Hoolay : BattleEventConfig 20008 (Invocation de la meute) = Vitesse 105, PV de base 90, ATQ de base 100 (confirme 105) ; SkillP03 [0 ; 0,15 ; 0,33] : 0,15 → avance de 85 % (confirme 0,85) ; les DelayRatio P3-P6 de CreateBattleEvent 20008 viennent de hachages sans nom retrouvé (766341499, -1421474481, 134234511, -987810501) → 0,77 non confirmé (0,33 donnerait 0,67) ; DPS non modifié (Kafka 4 / 3 / Phaénon 10 pour 2 / 3 / 7). La valeur 0 de « VIT par loup » (premier paramètre de SkillP03) reste une lecture non prouvée. (2) Phaénon : le hachage 696029444 est une variable de la formule SetActionDelay de Avatar_Phainon_00_Skill03_BattleEvent (avec 608586940 et 1979030979), sans nom ni valeur retrouvés ; durée de 8 tours inchangée. BattleEvent 60061 = Mécanoïde épéiste de l'Arbitrage (côté allié, ParamList [0,08 ; 0,3 ; 8 ; 0 ; 0,3], DGT massifs sur tous + Mise au tapis d'Asat Pramad + action immédiate des alliés) : non branché. (3) Ombre nœud 3 : rien dans StrongChallengeEX_* ni MCommon_SuperArmor (SetResilience « A » = réaction de coup, pas la robustesse) ne retarde la baisse de robustesse ; écart laissé aux builds. (4) Fiction pure : OnListenInsertAbilityFinish (FantasticStory_Wave_Ability_0001, tirage d'un ennemi au hasard) ajouté après chaque ultime (ATQ de suivi non comptés), drapeau `SANS_INSERT_BUFF` ; total à F = 1 : 103 244 → ≈ 101 800-104 200 (réel 91 640), Castorice 21 785 (réel 21 520).

- **2026-12-22 (Fiction pure — cause trouvée)** — le déficit ×2,3 venait du bonus de vague : `FantasticStory_Wave_Ability.json` (récupéré avec `git show HEAD:Config/ConfigAbility/BattleEvent/...` dans /home/claude/data-jeu/tbgd/repo ; le dossier Config est bien dans ce clone git) applique HPAddedRatio / AttackAddedRatio à UN ennemi tiré au hasard (Retarget ByRandom) à la création et à chaque entrée d'ennemi, pas à tous. Modèle `buffAleaVague` par défaut (battle.js ; `KBUF=tous|0.5` pour comparer), facteur Fiction 2,3 → 1,0 : total 103 244 contre 91 640 réels. Reste : tirage supplémentaire à chaque capacité insérée (OnListenInsertAbilityFinish). **Leçon : le clone git contient tout le dossier Config (git show HEAD:Config/...), utile pour Phainon (hash 696029444), Hoolay P3-P6 et l'Arbitrage.**

- **2026-12-22 (hashs résolus)** — `BE_Index` / `BE_Count` (formule SetActionDelay de Phainon Skill03_BattleEvent) résolus par hachage exhaustif des chaînes de Config (/tmp/strs.txt, /tmp/maj/hash.py) ; 696029444 reste inconnu. **Hoolay** : les « DelayRatio P3 à P6 » (hashs 766341499, -1421474481, 134234511, -987810501 = `P3_Lycan01Delay`…`P6_Lycan04Delay`) sont lus par `ConfigCharacter/Monster/Monster_W2_LycanKing_00_RLBoss_Config.json` comme `SkillParam` de `SkillP03`, index 2, 3, 4, 5 ; pour 203401008 (Chaos 1036) `SkillP03` = [0 ; 0,15 ; 0,33] donc P3 = 0,33 et P4 à P6 absents (le wiki donne 85 % / 77 % d'avance : 0,77 reste non reproductible depuis les fichiers). Pour retrouver un nom de hash : `git grep -h -o` des chaînes de Config + ExcelOutput, puis `h()` de /tmp/maj/hash.py.

- **2026-12-22 (Chevalier nœud 3 : sensibilité aux dégâts)** — équipe Hysilens / Kafka / Ruan Mei (`ruanmei`) / Dan Heng • PT, 12 graines, facteur de dégâts F : F = 1 → ~644 AV ; 0,6 → 1 358 AV ; 0,5 → 1 480 ; 0,4 → 1 642. Le réel (1 291 AV, 2 709 pts) correspond à **F ≈ 0,65** : les dégâts alliés de la sim sont ~35 % trop forts sur CE nœud (les nœuds 1 et 2, autres équipes, collent à F ≈ 1). Compatible avec des builds plus faibles chez le joueur sur ces quatre personnages (Hysilens, Kafka, Ruan Mei, Dan Heng • PT), à confirmer par un réimport HoYoLAB (niveaux, relique, cônes). Aucun multiplicateur ajouté au code.

- **2026-12-22 (setup Opus 5.6)** — ajout de `CLAUDE.md` (règles, procédure, carte du code, accès au clone git des données du jeu, état des écarts), `docs/prompt-opus-5.6.md` (message de démarrage pour un audit du projet) et `tools/mesure/` (scripts de mesure versionnés, hash.py/rh.py). Les 5 reels Instagram fournis n'ont pas pu être lus (robots Instagram + aucun navigateur connecté) : à intégrer dans `CLAUDE.md` si leurs légendes sont collées. Aucun changement de code.

- **2026-12-22 (1.112.0 — Fiction pure corrigée, robustesse, import HoYoLAB)** — (1) **La « cause trouvée » de 1.111.0 était fausse** : `Retarget AllDarkTeam ByRandom` sans `MaxNumber` touche toutes les cibles (un tirage unique s'écrit avec `MaxNumber = 1`, ex. la Trêve ; Ruan Mei utilise la même forme sans `MaxNumber` pour toute l'équipe). Le bonus de PV / ATQ de vague revient sur tous les ennemis ; ancienne lecture gardée pour les tests (`globalThis.KBUF = "alea"`). (2) Renforts de la Fiction pure : entrée à 30 % de leur jauge (BattleEvent 31001, `DelayRatio` 0,3). (3) Robustesse : `StanceModifyValue` de `MonsterConfig` ajouté (oublié par l'extracteur) : 341 fiches, 58 noms (Chevalier d'argent 270 → 300, Cocolia 120 → 140, Gepard 200 → 150…). (4) Import HoYoLAB : le taux CRIT (« Chances de coup critique ») et les DGT « de feu / de glace / de foudre / de vent » n'étaient pas reconnus (0 enregistré), et la régénération d'énergie était stockée en total (124,4) au lieu du bonus (24,4) ; corrigé et testé avec les libellés du jeu (AvatarPropertyConfig + TextMapFR). **Il faut réimporter le compte.** (5) `tools/mesure/` : chemins relatifs, `COMPTE=`, dégâts par source, PV par phase dans le journal.
  Mesures (12 graines, F = 1, `data/compte.json`) : Fiction pure 62 747 pour 91 640 réels (F = 2 : 90 699, retenu) ; Chaos 4 / 3 / 10 cycles pour 2 / 3 / 7 ; Arbitrage 3 / 5 / perdu, Roi 4 cycles pour 2 ; Ombre 3 538 et 2 651 pour 3 752 et 2 849 / 2 745 ; Chevalier ~649 AV pour 1 291 (compte du 2026-12-17). Sur le Chevalier, 62 % des DGT viennent des DoT physiques de Hysilens : prochaine piste.

- **2026-12-22 (1.113.0 — deux actions par tour, énergie de la Fiction, Murata, Khaslana)** — revue des écarts avec le jeu, contrôlée par un agent séparé qui ne voyait que les résultats. Toutes les règles viennent des fichiers du jeu :
  1. **Deux actions par tour** : `OneMorePerTurn` pose `OneMore` au début du tour (GlobalModifier_Common_Specific). 242 monstres l'ont dès le début, quelques boss à la phase 2 ; extraction par `tools/extraire_actions.py`. La sim ne les faisait jouer qu'une fois.
  2. **Fiction** : une élimination rend 5 d'énergie au tueur (BattleEvent 31001), pas 10.
  3. **Vulnérabilités de rencontre** (Rupture des boss de l'Ombre, Frénésie du Chevalier) : additionnées aux autres vulnérabilités, plus multipliées.
  4. **Murata** : IA exacte ; il n'invoque que s'il reste au plus un Rejeton et complète à 2 (la sim en empilait 4) ; ses invocations meurent au changement de phase, sans DGT de Royaume. **Conducteur martyr** : IA exacte.
  5. **Khaslana** : Calcinâme +1 par action ennemie (donc +2 pour un ennemi à deux actions). Effet mesuré faible.
  6. **Castorice** : la jauge de Ferveur est relue à chaque Souffle.
  Facteurs : ombre 1,05 → 1 ; chaos 1,25 → 1,2 ; **fiction 2,0 → 2,2 (en hausse : la règle des 5 d'énergie est juste mais éloigne encore du réel)** ; arbitrage 1,5 inchangé. Mesures complètes dans `calage.json`.
  Constat : le nœud 2 de l'Ombre utilise un modèle dédié (`ombreGuide`, K = 12 calé sur les parties réelles) qui ignore le facteur ; son accord avec le jeu ne valide pas le moteur. Nouvel outil : `tools/mesure/journal.mjs` (journal d'un combat).

- **2026-12-22 (1.113.1 — technique de Castorice)** — `Avatar_Castorice_00_SkillMazeInLevel` : la technique engage le combat et invoque tout de suite Aile du néant avec 50 % de ses PV, action immédiate ; les 40 % de PV perdus par les alliés lui reviennent. La sim mélangeait cette branche avec l'autre (30 % de Nouvelle pousse, réservés au cas sans invocation). En auto-combat, le dragon préfère toujours le Souffle à la Griffe (Servant_CastoriceServant_00_ComplexSkillAI).
  Effet : Fiction, Castorice à F = 1 passe de 9 275 à 8 000 pour 21 520 réels. La règle est juste, l'écart grandit : sa cause est ailleurs. Facteurs inchangés.
  Pistes de la Fiction écartées : « Eloquence » (+500 % de DGT subis sur le boss de vague 3) figure parmi les mécaniques anciennes du wiki et n'a pas été trouvé dans les fichiers de la saison ; l'énergie de 5 par élimination est confirmée par le wiki (extrait de recherche, https://honkai-star-rail.fandom.com/wiki/Pure_Fiction). Reste à confirmer en jeu : les PV affichés d'un ennemi (sim : Hoplite de vague 1 = 45 522 × 5 = 227 610 ; Gepard de vague 3 = 1 444 452 × 43 ≈ 62,1 M).
  Guide de la putréfaction : essai de K = 5 avec un retrait de Bulle par Souffle, sans suite (chaque Souffle le faisait déjà) ; K = 12 reste calé à la main. La partie record de 1 151 AV sort de la tolérance d'1 AV et est inscrite en `ecartConnu` ; tolérance non modifiée.
  Contrôle par un agent ne voyant que les résultats : (a) **Chaos, le total juste à 1,2 vient d'erreurs qui se compensent** (2 / 1 / 9 pour 2 / 3 / 7, soit 4 cycles d'erreur ; à 1,5 : 2 / 1 / 7, 2 cycles d'erreur pour un total de 10) ; aucun facteur n'est donc validé nœud par nœud ; (b) aucun facteur ne convient à la fois aux quatre combats de l'Arbitrage ; (c) le Chevalier (731 AV) s'est éloigné du réel depuis la 1.110.0 (987 AV, autre compte) ; (d) à filmer en jeu : un combat de Phaénon avec l'AV affichée pendant les 8 tours de Khaslana (sim : ~140 AV par transformation) ; (e) Roi : `runsReelles` dit 1er cycle, d'autres notes 2 cycles, à confirmer par le joueur.

- **2026-12-22 (1.113.2 — Chevalier d'argent : statues selon les fichiers)** — Sources : `Monster_W2_Argenti_00_Ability_IF` / `_IFEX`, `Monster_W2_ArgentiTotem_00_Ability_IF`, `Avatar_Harscyline_00_Ability`.
  1. **Âme retrouvée** (Skill16) tue toutes les anciennes statues : les 4 suivantes entrent enfin.
  2. **Balayage de la lance** (Skill14) sort les statues de la Lance de leur Rupture (DispelStatus Break).
  3. **Châtiment du bouclier** (Skill15) : la statue n° i provoque l'allié en position i et prend la faiblesse de son élément (avant : élément au hasard, toute l'équipe sur la même statue) ; bouclier de 15 % des PV max (25 % avec Âme libérée).
  4. **Âme libérée** : 1 statue renforcée en phase 1, 4 en phase 2 ; la tuer donne +5 % de DGT à l'équipe, cumulable.
  5. **« L'Honneur »** se tue après avoir donné sa Couronne de lauriers.
  6. **Hysilens** : l'état appliqué est tiré au hasard parmi ceux qui manquent (avant : ordre fixe).
  7. **Changement de phase** : les boss dont le fichier l'ordonne tuent leurs invocations (`tueInvocPhase`, posé par `tools/extraire_morts_phase.py`) ; avant, seule Murata le faisait.
  Effet à F = 1 (48 graines) : Chevalier 731 → 840 AV pour 1 291 réels ; la suite des évènements suit la vidéo, l'équipe reste trop rapide (≈ 1,4 fois en phase 2). Arbitrage II 50 → 83 % de victoires (12 graines) ; Chaos, Fiction et Ombre nœuds 1-2 inchangés. Facteurs inchangés.
  Nouvel outil : `tools/mesure/chevparts.mjs` (dégâts directs, partagés et subis par les statues ; `T0`, `T1`, `N`, `BUFF`). Attention : `chevlog.mjs` avec `SOURCES` additionne les trois bénédictions.

- **2026-12-22 (1.113.3 — rectification des mesures de la 1.113.2)** — Le contrôle par un agent ne voyant que les résultats a relevé un journal finissant à 981 AV avec une note à 831. Cause : `chevlog.mjs` et `journal.mjs` affichaient le combat de la première bénédiction essayée, pas de la meilleure (corrigé dans les deux). Les 840 AV annoncés venaient en plus du compte de base.
  **Chiffres justes, F = 1** : Chevalier 863 AV et 3 131 points (48 graines, compte du joueur) pour 1 291 et 2 709 réels ; Rupture du boss à 356 AV (réel ~490), phase 2 en 449 AV (réel 538, soit 1,2 fois trop rapide et non 1,4). Reste principal : avant la première Rupture, le boss perd ses PV environ 3 fois trop vite.
  Règle ajoutée : le Chevalier redevient ciblable dès que la dernière statue tombe (`Skill09_IF_BOSS_Modifier`) ; sans effet sur la mesure.

- **2026-12-22 (1.114.0 — Fiction pure : ennemis présents, cibles, zones)** — Fiction à F = 1 : 61 393 → 68 840 points (réel 91 640) ; facteur 2,2 → 1,8.
  **Erreurs corrigées** : en vague 1, l'Agrégat fictif occupait une des 5 places (StageConfig en pose 5 vrais, 134 niveaux sur 149) et restait la cible principale, donc les coups directs étaient perdus ; les attaques de zone ne touchaient que 3 ennemis hors Fiction ; « unité ennemie aléatoire » tirait parmi 3 emplacements ; Électrocution de Kafka (ultime, technique) et technique de Hysilens limitées à 3 cibles ; Cygne noir, La Grande Herta et Le Dahlia avaient à l'inverse une compétence « cible + adjacents » prise pour une zone ; en Chaos, la limite d'AV fixe coupait la remise à 150 AV de chaque vague.
  **Cible de l'auto-combat** lue dans `ComplexSkillAIGlobalGroup` (`tools/extraire_cibles_auto.mjs`, 87 personnages) : PV bas, faiblesse / Rupture, 2 voisins. La sim visait toujours l'élite.
  **Vérifié sans erreur** : PV de vague, horloge de 450 AV sans remise à zéro, relation `HPParentChild`. L'essai d'une remise à zéro donnait un meilleur score (69 566) mais contredit les sources : rejeté.
  **Ce qui empire** : Chevalier 863 → 740 AV (réel 1 291), Chaos 1 à 4 cycles au lieu de 3 (réel 2).
  Reste : les effets « à tous » d'Asta et de La Grande Herta passent encore par 3 emplacements.

- **2026-12-23 (1.114.1 — Achéron et effets « à tous »)** — Fiction à F = 1 : 69 000 points (48 graines ; réel 91 640), autres modes inchangés.
  **Achéron** (`MAvatar_Acheron_00_PassiveUltra`, `OnListenDeBuffAdd`) : +1 Rêve flétri par capacité qui pose un malus, donc aussi quand le talent d'Hysilens réagit à une attaque alliée ; excédent gardé en Chemin de la réalisation (3 au plus) et rendu après l'ultime ; technique : +1 Chemin par vague, et non +1 après chaque ultime ; un gain de 0,5 par attaque, sans source, est retiré.
  **Faiblesses implantées** : elles n'expiraient jamais en rencontre et restaient liées à une place ; elles suivent maintenant l'ennemi et ses tours.
  **Zones** de Himeko, Serval, Sampo, Hook et Guinaifen sur tous les ennemis. **Zone de Jiaoqiu** : Charbons ardents quand un ennemi agit (absent avant).
  Contrôle par l'agent garde-fou : le Cocon lunaire sans Castorice dans l'équipe est juste (texte du jeu : il suffit de l'avoir obtenue).
  Non repris : +1 Rêve flétri quand une Rupture seule pose un malus.

- **2026-12-23 (1.115.0 — Castorice : soins et Nouvelle pousse)** — Fiction à F = 1 : 69 000 → 73 842 points (48 graines ; réel 91 640), Castorice 9 343 → 14 185 (réel 21 520) ; facteur 1,8 → 1,5.
  **Trace « Marée noire confinée »** : la sim ne convertissait que les PV rendus ; le texte et `PointB1_HealTaxesListen` prennent la valeur du soin, 12 % du maximum au plus par allié et par action (avant : 12 % par soin).
  **Auto-combat** : Castorice porte l'étiquette `OverHeal`, les soigneurs `BPHealingSkill` ; dès 2 points de compétence, équipe à 50 % de PV ou plus, ils la soignent (`soinExcedent` : Luocha, Gallagher, Bailu, Natasha, Lynx, Huohuo). Lingsha et Hyacine portent aussi l'étiquette mais ne sont pas encore traitées.
  **À confirmer en jeu** : un soin sur Castorice à PV pleins fait-il monter sa jauge ? Aucune source trouvée ne le teste ; déduction seulement.
  Garde-fou sur la 1.114.1 : aucune régression ; la vague 3 d'Achéron reste bloquée, et le Chevalier perd ses PV trop vite dès 159 AV.

- **2026-12-23 (1.116.0 — points de compétence de l'auto-combat, Souffles du dragon)** — À F = 1 : Fiction 73 036 (réel 91 640), Chevalier 805 AV (réel 1 291), Kafka en Chaos 3 cycles (réel 2), Arbitrage II gagné à 92 %. **Recul** : Arbitrage III, 73 % des PV contre 84 %.
  **Points de compétence** : le jeu ne réserve rien aux DPS (`DefaultBPSkill_PreCheck`). Aventurine et Dan Heng • PT : compétence si un allié n'a pas de bouclier, sinon à 4 et 3 points ; Hysilens : 2 points si la vulnérabilité manque, sinon 5 ; Lingsha : Fuyuan à 1 action, 4 points ou allié sous 50 % ; Pionnier Souvenir : 4 points, ou Mem à soigner.
  **Souffles du dragon** (signalé par le garde-fou) : PV retirés avant le soin ; un Souffle qui laisse le dragon à 25 % ou moins rend le suivant final. 5 Souffles avec Luocha au lieu de 6. Chaque Souffle est une compétence (`UseSkillOneMore`), donc le champ de Luocha soigne bien entre deux.
  Reste : seuil de Mem à soigner (50 %) non lu dans les fichiers ; règles propres des autres personnages.

- **2026-12-23 (1.116.1 — ultime de Castorice)** — Son ultime attendait son propre tour alors que la jauge était pleine (jusqu'à 24 AV perdues sur un journal) ; il part maintenant dès que possible, comme Achéron et Feixiao (`Avatar_Castorice_00_ComplexSkillAI` : `Ultra_Common_ImmediateRelease`). Fiction à F = 1, 48 graines : 74 277 points, Castorice 13 943 (réel 21 520). Piste donnée par le garde-fou (vague 2 sans éliminations).

- **2026-12-23 (1.117.0 — départ d'IA des boss, Juge de l'Oubli)** — `tools/extraire_ia.py` prenait pour valeurs de départ celles que posent les capacités de changement de phase (`…_ChangePhase1`, `…_PhaseChange_Insert`, `…_Phase02toPhase03`) : 11 fichiers d'IA démarraient mal (Juge de l'Oubli, Asat Pramad, Argenti, Voleur de flammes, Aventurine, Gepard, Aiguillon). Départ = `CustomValues` du monstre ; les valeurs de changement de phase vont dans `auPhase` et sont posées au passage de phase (`ia-ennemi.js`, `suivrePhase`). Juge de l'Oubli : état de Regard (`MMonster_W4_Serpent_01_Charge01`) : 3 charges, VIT +50 %, une action de plus, Broyage puis Scie, robustesse −60 contre un bouclier. Chaos à F = 1 : Phaénon 11 → 10 cycles (réel 7), autres modes inchangés ; `parMode.chaos` 1,2 → 1,1. Correction : ce combat est le nœud supplémentaire du Chaos 1036 (Serpentes volans + Envoyée, puis Juge de l'Oubli), pas Hoolay.

- **2026-12-23 (1.117.1 — états d'IA des ennemis)** — Phasianus : la Résonance n'était pas mémorisée, il la relançait sans jamais attaquer ; elle est posée sur tous, et la Becquée entraîne une assistance de chaque autre Phasianus en Résonance (`Monster_W4_Turkey_00_Ability`). Asat Pramad, phase 3 : le visage ciblable part de AIFlag 1 (`…_Phase02toPhase03`), au lieu de boucler sur Scud et Carnaval ; Farce existentielle, Joie de la nihilité et Triple mépris ont un élément (0 DGT avant). Un état d'`ETATS_IA` ne s'applique plus qu'à sa famille d'ennemis : la Combustion secondaire de Sam touchait tout ennemi utilisant `Skill04`. Chaos à F = 1 : Phaénon 10 → 9 cycles (réel 7) ; reste inchangé. Vérifié après remarque du garde-fou : la double relève du Juge est la règle du niveau 3 (`StageMonsterInvasionParam` : 3 retours au plus, seuil 40 %).

- **2026-12-23 (1.118.0 — robustesse des coups répétés, PV sous Voracité)** — Le garde-fou a signalé que le Roi n'était jamais rompu et que ses PV dépassaient 100 %. Louve d'argent Niv. 999 : ATQ renforcée 50 de robustesse (15 avant), Honkai Impact 10 par instance (0 avant), chaque Butin légendaire 10 à tous (0 avant). Rebonds d'Aventurine • Croisette (3,3 ou 5) et de Sparxie (5 et 1,67) : 0 avant. Voracité : PV plafonnés aux PV max, ce qui redonne la formule sourcée « PV / 4 avec l'Allégresse ». Robustesse comparée aux fichiers pour les persos du compte qui jouent en solo dans la sim : pas d'autre écart ; à refaire en équipe pour Sunday, Dan Heng • PT, Bronya, Tingyun, Pérégrine, Jade, Cérydra, le Pionnier Souvenir et les deux Mars. Sans multiplicateur : Ombre nœud 1 à 3 746 points pour 3 752 en jeu ; Fiction Louve 36 766 pour 40 000 ; Roi toujours 4 cycles pour 2.

- **2026-12-23 (1.119.0 — Mécanoïde épéiste contre Asat Pramad)** — L'assistant « Entaille du néant » (BattleEvent 60061) manquait entièrement. Fichiers : `Monster_W5_AsatPramad_00_Ability` (créé en phase 3 si l'étiquette « PeakBattle », condensat -192728651, est présente : 801503006), `Avatar_MissionBattleEvent60044_Ability`, `BattleEventConfig` 60061 [0,08 ; 0,3 ; 8 ; 0 ; 0,3]. 30 % d'énergie au départ, 0,8 par AV (l'unité vient du décompte de l'Ombre, même évènement, affiché × 10 : déduction, pas une valeur affichée en jeu), +2 par attaque de l'Allégresse avec Joie suprême. Effet : 8 % des PV max, invocations tuées, Rupture forcée, DGT subis +30 %, toute l'équipe agit, boss à terre 71 AV avec ses trois visages (PV partagés) ciblables. Roi à F = 1 : 4 → 3 cycles (réel 2). Non joué : attaques des deux autres visages (BattleEvent 20046, 20050, 20051), donc dégâts subis en phases 2-3 sous-estimés.

- **2026-12-23 (1.120.0 — équipe Allégresse)** — Le joueur a corrigé la référence : le Roi tombe en **0 cycle**, en auto-combat (nous visions 2). Six défauts, tous lus dans les fichiers du jeu :
  **Dette d'Allégresse** d'Aha absente de toutes les rencontres (`Avatar_Nihilux_10_Ability`, SkillAeon_DirtyHP) : 25 % des PV perdus occupent le haut de la barre ; la phase suivante démarre à 90 % au plus bas.
  **E2 d'Aha** (`LineupPrepare`, `AvatarExtraSkillLevel` +1) : Traces innées de tous les persos de l'Allégresse au niveau 2 ; niveau 1 sans l'E2 (le niveau 2 était toujours appliqué), et seulement pendant les Facettes.
  **Louve Niv. 999** : la Taquinerie donne du Score caché (40 % à l'E2 d'Aha).
  **Tours supplémentaires** (`TurnInsertAction`) : ils ne consomment ni bonus ni Banger absolu (texte du jeu : « won't expend your remaining turns ») ; celui de l'E2 de la Louve s'insère après l'action de n'importe qui.
  **Cônes** : Panache de « Au premier écho d'Aha » (compétence) et de « Terrain de jeu universel » (ultime) jamais donné.
  **Ultime d'Aha** (et de Cyrène) : attendait son propre tour.
  Aussi : attaque renforcée du Pionnier Souvenir, robustesse 5 par cible (l'autre moitié vient de Mem) ; DGT réels d'Aha répartis entre tous les ennemis ; la trace …601 importée comme éteinte alors qu'elle est acquise d'office.
  Mesures à F = 1 : Roi 3 → **0 cycle** (réel 0), Fiction Louve 36 766 → **40 000** (réel 40 000), Ombre nœud 1 3 813 (réel 3 752), Arbitrage I 0 cycle. À surveiller : Louve au Chaos 1036, 0 cycle pour 3 en jeu.
  Reste non codé : Traces innées d'Aventurine • Croisette, d'Évanescia (excédent d'énergie), de Sparxie (Béatitude) et du Pionnier Allégresse (comicompétence supplémentaire).

- **2026-12-23 (1.121.0 — avances de départ, cônes de Sunday et de Robin)** — Trace des actions de l'équipe de Phaénon :
  **Avances de départ perdues** : tout bonus de VIT posé après la création du personnage remettait sa barre à `10000 / VIT` et effaçait son avance (Robin 25 %, Pionnier Souvenir 30 %, Dan Heng • PT 40 %…). Robin jouait à 76 AV au lieu de 57, après la transformation de Phaénon, donc pas avant 455 AV. La VIT change maintenant sans toucher à l'avance (`changerVit`).
  **« Ascension terrestre »** (23034, `MEquip_23034_Main`) : +6 énergie par compétence ou ultime sur un allié, 1 PC toutes les 2 fois ; manquaient.
  **« Lumières nocturnes »** (23026, `MEquip_23026_Main`) : ATQ et DGT d'équipe seulement après l'ultime de Robin, jusqu'à la fin de son tour suivant ; recharge par attaque alliée, perdue à l'ultime (tout était permanent).
  Ultime de Cyrène tenté à tout moment (1.120.0).
  Mesures à F = 1, 12 graines : Phaénon au Chaos 1036 9 → **7 cycles (réel 7)**, Arbitrage III 73 → 82 % (toujours perdu), Chevalier 760 AV (réel 1 291), Roi 0 cycle, Fiction 78 049 (48 graines : 77 759 contre 78 725 avant, dans le bruit).

- **2026-12-23 (1.122.0 — cône de Hysilens, garde-fou)** — « Ce pourquoi chantent les océans » (23047, `MEquip_23047_Sub2`) : DoT subis +5 % par malus de Hysilens présent sur la cible (6 au plus) au lieu de +30 % permanents ; VIT +10 % aux seuls alliés qui attaquent, 3 tours (Ruan Mei la recevait sans attaquer). F = 1, 12 graines : Chevalier 760 → 821 AV (réel 1 291), Kafka au Chaos 3 → 4 cycles (réel 2), Arbitrage II 92 → 83 %.
  **Garde-fou** (1.121.0) : la Louve à 0 cycle au Chaos (réel 3) est l'écart à éclaircir ; tant que la date et l'équipement de ce run ne sont pas connus, la justesse du Roi et de la Fiction peut venir en partie d'un excès de dégâts. Fausses alertes vérifiées : phases du Roi à 90 % (Dette d'Allégresse), « 0/20 » (nom de la capacité, pas un compteur ; les canaux basculent bien).

- **2026-12-23 (1.123.0 — Hache corrodée, Fiction pure)** — « Fracture amère » (`MMonster_W2_Valkyrie01_02_SkillP01`) : à chaque mort d'un autre ennemi, UNE Hache au hasard (ni en Rupture ni contrôlée) prend son tour et lance Flammes de la vengeance ; la Rupture ou un contrôle annule. Avant : toutes les Haches frappaient, avec l'attaque unique ×3, et la mort de l'ancienne vague faisait agir celles de la nouvelle. L'ennemi est cité 436 fois dans les étages des modes.
  Délire : +1 Panache aussi pour une compétence sans attaque (Robin) (`…_2210_plus2_sub2`, OnAfterSkillUse).
  Relu et confirmé : PV des vagues (×5 / ×10 / ×43, `StageInfiniteWaveConfig`), 3 points de jauge par cible et par attaque.
  Achéron en Fiction (24 099 sur 48 graines, réel 30 120) : toute l'équipe, sans soigneur, tombe en vague 3. Test sans mort (PV × 100) : 26 964 ; les morts expliquent donc environ la moitié de l'écart, le reste vient des dégâts.

### 1.124.0 — Yabuli et cônes (2026-12-23)
- Yabuli (`Monster_W5_Fallen_00_LockHP` / `HardLockHP`, PassiveSkill01[6] et 02[6] = 0,3) : la barrière est insérée à la fin de l'action qui fait passer sous 70 % des PV ; d'ici là les PV descendent jusqu'à 30 %. Phase 2 : VIT +50 % sous barrière, action retardée de 100 % à la dissipation.
- `MCommon_Monster_Floating_DamageReduceController` : posé seulement par `Monster_W5_Fallen_00_Main` (variante d'histoire 5034011, « Main »). Rien à appliquer au Chaos ni à l'Arbitrage.
- Cônes (`EquipmemtAbility.json`) : 23006 (VIT +4,8 % par attaque, 3 cumuls, au lieu du total dès le départ), 23019 (1 PC à l'ultime si Rupture ≥ 150 %, +10 énergie à chaque vague), 23003 (DGT +30 % au prochain allié après la compétence).
- Mesures F = 1 : voir `calage.json` `historique`. Aucun écart majeur résolu : Arbitrage II passe de 83 à 100 %, Chevalier de 821 à 804 AV.

### 1.125.0 — Unité de la Frénésie douce (2026-12-23)
- Chevalier d'argent : SkillEX05 [40, 20, 4, 0,1] est comparé à `GlobalActionDelay`, qui compte en dixièmes d'AV. Preuves : `TotalAttack_Ability.json` affiche `{int(GlobalActionDelay*10)} Delay` ; `StrongChallenge_Scoring_Ability_0002` multiplie par 10 pour le score sur 2 000 AV. Les ennemis subissent donc +10 % à 400, 600, 800 et 1 000 AV de la phase, et non dès 40 AV.
- Mesure F = 1 : Chevalier 804 → 956 AV (réel 1 291). Autres modes inchangés.
- Garde-fou (résultats seuls) sur la 1.124.0 : aucune régression autre que le Chevalier 821 → 804 ; il désignait l'avant-Rupture de la phase 1, où se trouvait cette erreur.

### 1.126.0 — Dégâts partagés du Chevalier (2026-12-23)
- La part (80 %) des DGT de statue transférée au Chevalier est calculée avec sa RÉS (foudre 60 %, vent et quantique 40 %) et son état de Rupture, pas ceux de la statue. Sources : `HitDamageSplit` sur OnBeforeBeingHitAll avec garde `ByIsSplitDamage` ; guide Fu Xuan de KeqingMains (partage avant DÉF et réductions, puis défenses du receveur). La RÉS n'y est pas nommée : déduction.
- Mesure F = 1 : 956 → 963 AV. Sans bénédiction : 1 016 AV ; elle n'explique donc pas l'écart avec 1 291.
- Garde-fou sur la 1.125.0 : seul le Chevalier a changé. Les Boucliers « évanouis » sont tués par la Rupture du boss (`Argenti_KillAllMonsters`) : règle du jeu.

### 1.127.0 — Fiction pure : fin de la vague 1 (2026-12-23)
- Trouvé par le garde-fou : l'Agrégat fictif restait en vie à « 0,0 % » après 20 ennemis vaincus. Cause : 20 × 5 % laissaient 2e-11 PV (arrondi), il fallait un 21e mort. Corrigé dans `blesser`, test ajouté dans `tools/test_modes.mjs`.
- Mesure F = 1 : Castorice 13 818 → 14 267 (réel 21 520) ; Achéron 24 189 → 24 105 (30 120, variation due au hasard) ; Louve 40 000.
- PV de vague recontrôlés (+4 / +9 / +42) : justes. Piste écartée : renforts sans bonus de PV.

### 1.128.0 — Seuils des sets lus en combat (2026-12-23)
- Rives enivrantes (set 322) : +12 % de DoT à 2 400 d'ATQ, +24 % à 3 600, sur l'ATQ du moment (`MRelic_322_Main`, OnAbilityPropertyChange Attack). Le simulateur lisait l'ATQ du panneau : Hysilens (3 285 au panneau, 4 669 en combat) et Kafka perdaient 12 points. Glamoth : VIT du moment, par le même principe (approche : modificateur non relu).
- Mesure F = 1 : Achéron 24 105 → 25 394 (30 120) ; Chevalier 963 → 906 AV (1 291) : l'écart grandit, la règle est pourtant celle du jeu.
- Arbitrage II : 83 % → 86 % de victoires sur 300 graines ; ne plus se fier au « 100 % » de 12 graines.

### 1.129.0 — Énergie donnée par les attaques ennemies (2026-12-23)
- Balayage de la lance (Chevalier, Skill14) : `SPHitRatio` = 1 / 16 par frappe, 4 frappes par allié, `SPHitBase` 40 → 10 d'énergie, pas 40. Les ultimes de Kafka et Hysilens partaient trop tôt. Piste ouverte par le garde-fou (statues vaincues trop tôt).
- Attaques sans `SPHitBase` dans les tables (19) : 0 énergie au lieu de 5.
- Chevalier 906 → 1 009 AV (réel 1 291) ; dans le journal, deux Lances tombent à 216 AV (vidéo : ~214).

### 1.130.0 — Chevalier d'argent : partage fantôme, délai des actions ennemies (2026-12-23)
- Partage 20 / 80 % des DGT statue → boss retiré : `WMMonster_W2_Argenti_00_IF_DamageSplit_Boss` est défini mais aucun fichier ne le pose (ni nom, ni hash). Le joueur avait raison (« les DoT ne passent pas par les statues ») ; les entrées 1.110.2 et 1.126.0 sont caduques sur ce point. Code gardé, `partage.actif = false`.
- `MonsterSkillConfig.DelayRatio` (`retard` dans `capacites.json`, extrait mais jamais lu) : l'action suivante d'un ennemi est à DelayRatio × la jauge. 43 capacités, tous modes. Contrôle : Boucliers attendus à 273,6 AV si le boss n'est pas en Rupture, vidéo ~275.
- Lance vaincue (Amour du destin fatal) : frappe le Chevalier et les autres statues (20 / 40 % de ses PV max, robustesse 30 / 60).
- Fiche corrigée : le bouclier laissé par une statue du Bouclier vaincue va à l'équipe du joueur (toujours non simulé).
- Chevalier 1 009 → 1 134 AV (réel 1 291), 2 853 points (réel 2 709).

### 1.131.0 — États posés par la Rupture (2026-12-23)
- `GlobalTaskListTemplate` `StanceBreak_*` : 150 % de chances de base, puis chance d'effet, RÉS aux effets et résistance propre de l'ennemi (`DebuffResist`, `resControle` dans `ennemis.json`, extrait mais jamais lu). Avant : 100 %, même sur un boss insensible aux contrôles.
- Gel, Intrication et Emprisonnement portent `STAT_CTRL` ; leur retard d'action est dans le modificateur, donc un état manqué ne retarde pas.
- Audit des champs extraits jamais lus : il ne reste que des champs sans effet au combat (icônes, dates, sources). `vitFixe` est déjà compté dans `vit`.
- Pas encore soumis à `DebuffResist` : les états posés par les kits alliés (Brûlure de Himeko…).
- Chevalier 1 134 → 1 163 AV (réel 1 291). Techniques : le joueur confirme qu'il les lance toutes, un seul champ à la fois, comme la simulation.

### 1.132.0 — Ce que les ennemis font en mourant, Armure de guerre (2026-12-23)
- **Explosions au coup fatal** (`OnDeathrattle`, `FormulaType ByMaxHP`) : Poisson-dragon, Entomons, Automates. DGT selon les PV max du mort, robustesse, DÉF −30 % ou DGT subis +10 %, réactions en chaîne ; pas d'énergie d'élimination. Approches : Rupture attribuée au dernier attaquant, indices de certains paramètres déduits de leur forme.
- **Armure de guerre** des soldats de la fureur divine (`MMonster_Heaven_StoneShieldController`) : −1 cumul par attaque ; à zéro, DGT de 15 à 30 % des PV max, retard d'action, énergie à l'attaquant ; rétablie à la fin du tour, sauf contrôle ou Rupture.
- **Philosophe** : son tueur gagne VIT et DGT +30 % pendant 2 tours. **Lectueuse** : 50 % de DGT subis en moins jusqu'à un comidégât ou 20 Panache. **Pandarooporter, Pommy, Lotus** : Panache à la mort.
- **Kafka** : après une attaque de zone, son suivi vise une cible au hasard parmi les ennemis touchés (`Retarget ByRandom`).
- Fiction 2028 à F = 1 : 79 383 → 85 906 points (réel 91 640) ; facteur de Fiction 1,5 → 1,15.
- Reste : 1re Rupture du Chevalier trop tôt (le combat finit à 1 101 AV pour 1 291), Kafka au Chaos (4 cycles pour 2), Cavalier III (Arbitrage garde 1,5), Achéron en Fiction ; autres effets de mort non simulés (Distributeur de chance, Limier doré, Chien-bulle, Masque de l'absence de pensée…).

### 1.133.0 — Survie au Chaos : Gallagher et Rockeur rebelle (2026-12-23)
- **Gallagher** : l'Ivresse est posée sur chaque ennemi (`MWAvatar_Gallagher_00_Skill03_DeBuffModifier`, `OnAfterBeingAttacked`) : l'assaillant est soigné une fois par ennemi ivre touché, et non une fois par attaque.
- **Rockeur rebelle** (`Monster_W4_Claymore_02_Ability`) : au Moment d'Aha, Fanfare et charge annulée (Panache +10, DGT subis +40 % 2 tours) ; Hyper hype en Fanfare blesse ses propres alliés. Approches : Extase assimilée à un Gel sans DGT ; le rire d'Aha sans perso d'Allégresse est supposé déclencher le Moment.
- Garde-fou (1.132.0) : la chute de 26 points du Chevalier à la 1re Rupture vient des ultimes de Hysilens et Kafka, pas de la Lance (0,5 point).
- Chaos 1036, Kafka : 3 cycles quand personne ne tombe, 4 en médiane (réel 2, peut-être un meilleur essai).

### 1.134.0 — Auto-combat : ordre et retenue des ultimes (2026-12-23)
- **Ordre des ultimes** quand plusieurs sont prêts : `AIUltraSkillPriority` (`Config/ConfigAI/ComplexSkillAIGlobalGroup/Avatar`), paliers confirmés par la page « Auto-Battle » du wiki (Tribbie, Aha, Cyrène > `OnlyBuff` > `DamageAndBuff` > `DamageBeforeHeal` > `AddHP` > `DamageAfterHeal` > le reste ; puis ordre de l'équipe). Avant : ordre de l'équipe seul.
- **Ultimes de soin** (Natasha, Bailu, Lynx, Gallagher) : gardés tant qu'aucun allié n'est à 50 % de PV ou moins (`Ultra_*_TeamHPCheck`) ; Gallagher les lance tout de suite avec un buff de super rupture.
- **Gallagher** : soin à 50 % de PV (60 % avant), pas sur lui-même (poids × 0,1), après l'ATQ renforcée sur une cible en Ivresse.
- **Effets de mort** : Limier doré, Chien-bulle, Masque de l'absence de pensée, Distributeur de chance, « L'Honneur » (pas la variante du Chevalier, sans bonus au tueur) ; Bouclier vaincu du Chevalier : 10 % des PV max à l'équipe, 2 tours. Approches : Saignement du Chien-bulle et Éperon de l'Alchimiste non simulés.
- **Achéron** : une explosion ennemie qui pose un malus donne 1 Rêve flétri (`MAvatar_Acheron_00_PassiveUltra`).

### 1.135.0 — Arbitrage : vraie limite de cycles (2026-12-23)
- **Limite** : `ChallengePeak_Mob_Turn_Limit` = 6 est le nombre de cycles **écoulés** permis, pas le nombre de cycles joués. Preuves : `BattleTarget_TurnLimit_PeakBattle_*` ajoute 1 à la fin du tour du marqueur (1er cycle = 0) ; `ProgressValueList` [3, 5] = restants pour « 4 / 2 cycles ou moins », donc départ à 7 ; guide de la 3.8 : « Cycles 7 / 7 / 3 » ; le compte du joueur : Cavalier III gagné en 6 cycles. Combat jusqu'à 900 AV (800 avant).
- **Khaslana** : un coup fatal ne le fait pas tomber, il récupère 25 % de ses PV max et lance sa frappe finale (140805), −12,5 % par tour restant.
- **Facteurs** : Arbitrage 1,5 → 1,15, Fiction pure 1,15 → 1,1. Mesures : `calage.json` `historique`.
- **Non retenu** : `Ultra_Robin_CheckTopAction` (Robin garderait son ultime si elle est la prochaine alliée à jouer) : cible du champ `Retarget` non nommée dans les fichiers, effet mesuré nul. À confirmer en jeu.

### Achéron en Fiction pure — enquête du 2026-12-23 (sans changement du moteur)
- Outil `tools/mesure/distribution.mjs` : place de chaque résultat réel dans la distribution simulée.
- À F = 1 (60 graines) : médiane 26 640 pour 30 120. Sans aucune mort d'allié : 27 584. La survie n'explique donc qu'une petite part.
- PV et ATQ des ennemis du nœud conformes aux tables ; coup d'ultime recalculé : ordre de grandeur juste.
- Eidolon d'affinité « Regard omniscient » : absent de la fiche, mais **le joueur l'a (confirmé le 2026-12-23)** : à cocher dans sa fiche (éclat violet). Avec lui, 200 graines : médiane 28 101, maximum 31 326 ; 2 % des combats atteignent le score réel.
- Vérifié : le boss du Cavalier III tue ses invocations en mourant (`OnBeforeDying` → `ForceKill CasterSummonedMinions`).

### 1.136.0 — Chevalier d'argent : ciblage de l'auto-combat
- La règle « viser une statue tant que la Protection tient » n'avait pas de source : remplacée par le calcul commun du jeu (`cibleAuto`), sans faiblesse sous Protection (`ClearWeakness`) ; la provocation du Bouclier passe toujours avant.
- F = 1 : 1 115 AV (1 146 avant ; réel 1 291). Un peu plus loin en durée, mais la règle vient du jeu.
- Découverte : le tour du Chevalier qui invoque les Boucliers tombe à 274 AV (vidéo : ~275) s'il n'est pas en Rupture avant ; dans 30 combats sur 40, il l'est à 212-258 AV. Il y a donc trop de robustesse retirée avant 274 AV.
- Essai non retenu : sans la robustesse retirée par les Lances vaincues, 39 combats sur 40 suivent la vidéo ; mais le jeu la retire (`StanceValue` 30 / 60 sur `AllTeammate`, lu dans `SkillP01` index 1 / 3). Cause encore inconnue.
- Outil : `tools/mesure/rupt.mjs` (AV de la première Rupture et des Boucliers, par graine).

### Vérifications du 2026-12-23 après la relecture de la 1.136.0 (rien à corriger)
- Hache corrodée : `Flag_RevengeTrigger` relu, une seule Hache à la fois, remise à zéro au début de Flammes de la vengeance ; deux attaques au même AV sont donc possibles après deux morts.
- Cocon lunaire : une seule action par combat ; Achéron et Robin tombés au même AV que le Cocon de Hysilens l'étaient par une autre action.
- Robustesse avant la première Rupture du Chevalier : attaque du Draco renforcé 60 au total (4 coups × 0,25), Lances 30 / 60, Hysilens 30 / 60, Ruan Mei +50 % d'efficacité : tout est conforme. L'écart avec la vidéo (un seul combat) n'est pas expliqué ; une deuxième vidéo dirait si c'est du hasard.

### 1.137.0 — Fiction pure : les renforts arrivent après l'attaque en cours
- Jeu : `InfiniteWave_SummonMonster` (sur `OnListenCharacterDie`) insère `BattleEventAbility_SummonMonsterInfinite_Insert` (priorité `MonsterSummon`) : les renforts entrent une fois la capacité en cours finie.
- Avant, la sim les faisait entrer au milieu de l'attaque et ils encaissaient la suite (ultime d'Achéron, Trêve des combats). Maintenant : `e.frais` jusqu'à `Rencontre.arrivees()` (nouvelle attaque, tour, ultime, Trêve). Vaut aussi pour une nouvelle vague.
- F = 1, 200 combats : Castorice 18 058 → 17 674, Achéron 28 101 → 27 895. Les scores s'éloignent un peu du réel, mais la règle vient du jeu.

### 1.138.0 — Auto-combat : points de compétence gardés pour Archer, Rin et Fu Xuan
- `DefaultBPSkill_PreCheck` : avec Archer (trace PointB1) ou Rin, les autres n'utilisent leur compétence qu'à partir de 7 PC, sauf les soigneurs étiquetés et la Préservation ; quand il ne reste qu'un tour de Matrice, les autres laissent le dernier PC à Fu Xuan (`reservePC`).
- Évernuit porte l'étiquette « OverHeal » comme Castorice : les soigneurs utilisent leur compétence sur elle (`soinExcedent`).
- Limite : la valeur par défaut des étiquettes d'IA (`AITagList`) n'est pas dans l'export ; Rin et Évernuit restent « approche ».
- F = 1, Chaos 1036, 40 combats : Archer, Sunday, Ruan Mei, Aventurine 15 → 82 % de victoires.
- Écart de Castorice, vérifié sans défaut trouvé : choix d'Aile du néant, conversion des soins, soin de Luocha sur elle (règle du jeu, même à PV pleins).

### 1.138.1 — Hache corrodée : pas de riposte pour une mort qui précède son arrivée
- Suite de la 1.137.0 : un renfort pas encore entré n'écoute pas les morts de l'attaque en cours (`armerVengeance`, `!x.frais`). F = 1, 200 combats : Achéron 27 895 → 27 907, Castorice 17 674 inchangée.

### 1.139.0 — Castorice : fin des Souffles d'Aile du néant
- Seuil de 25 % de PV contrôlé à la fin de chaque Souffle, soins reçus compris (`BP_OneMore_SkillChange`) ; avant, il l'était avant les coups. Un soin peut annuler le dernier Souffle.
- Souffles `IsSkillInsertable: false` : ni ultime ni renfort entre deux Souffles (`Rencontre.verrou`). Si plus aucun ennemi n'est présent, le tour s'arrête sans explosion et la trace « Torche inversée » donne VIT +100 % pendant 1 tour.
- Renforts : les coups suivants d'une même capacité ne les touchent plus.
- F = 1, 200 combats : Castorice 17 674 → 18 378 (réel 21 520) ; Achéron 27 907, inchangée.
- **Essai rejeté, ne pas refaire** : lancer les ultimes entre deux Souffles donne 20 017, mais le jeu l'interdit (fichier ci-dessus et wiki Fandom).

### 1.140.0 — Zone de Tribbie ; contradiction ouverte sur les Souffles de Castorice
- Zone de Tribbie (`MAvatar_Tribbie_00_SKL03_Buff_Buff`) : une instance par cible touchée, toutes sur la cible touchée en vie qui a le plus de PV. Avant : une par cible, chacune sur la sienne.
- Énergie de Tribbie : 1,5 par ennemi réellement touché (emplacements vides exclus). Explosion d'Aile du néant (Skill23, non insérable) : sans les renforts.
- F = 1, 200 combats : Castorice 18 378 → 17 515 (réel 21 520) ; Achéron 27 907, inchangée.
- **Contradiction ouverte** : une série de Souffles serait UNE seule attaque (`SkipAttackSettlement: true` ; texte du jeu et wiki : « lors d'une même attaque » ; le wiki dit aussi qu'un Souffle ne compte pas pour l'Armure de guerre ; Prydwen : pas plus de 4 Souffles sans eidolon). Avec cette lecture : ≈ 8 700 points, 13 732 au plus sur 120 combats, donc incompatible avec les 21 520 réels. La sim règle toujours à chaque Souffle (approche). À trancher en jeu : énergie de Tribbie et jauge de Ferveur pendant les Souffles.

- **Pistes fermées, ne pas refaire (2026-12-23)** : les renforts ne donnent pas de Rêve flétri à Achéron quand ils reçoivent un malus à l'arrivée (`MAvatar_Acheron_00_PassiveUltra` remet `MDF_SkillUseFlag` à 0 à la création d'un ennemi par le niveau) ; ses gains relevés sur un combat de Fiction pure sont conformes (1 par capacité, excédent de 3 au plus).

### 1.141.0 — Un ultime rechargé par un autre part aussitôt
- `ultsPrets` ne parcourait la liste qu'une fois : un allié rechargé par l'ultime d'un allié placé après lui attendait la fin de l'action suivante (vu : Tribbie à 131/120 d'énergie à 426 AV, ultime à 433). La liste est reprise tant qu'un ultime est parti ; les renforts entrent entre deux ultimes ; contrôle aussi après l'Instant d'Aha.
- Approche : après un ultime, la fin de la liste passe avant la reprise du début (ordre exact du jeu non vérifié).
- F = 1, 200 combats : Castorice 17 515 → 18 704 (réel 21 520) ; Achéron 27 907 → 27 764 (réel 30 120) ; Chaos et Arbitrage inchangés. 12 combats : Chevalier 1 173 → 1 193 AV (réel 1 291).
- Vérifié, ne pas refaire : Hache corrodée, Flammes de la vengeance = 1 400 % ATQ divisés par le nombre de cibles (`SetDynamicValueByCharacterCount`), une Hache par mort ; la sim fait pareil.

### Mesures corrigées (2026-12-23, moteur 1.141.0 inchangé)
- `distribution.mjs`, `chev12`, `chevlog`, `chevparts`, `calarb`, `calroi`, `rupt` oubliaient `definirGlobaux` : les effets exclusifs du compte (Cocon lunaire de Castorice…) manquaient, alors que le site les applique. `lireCompte()` s'en charge maintenant pour tous. **Les médianes « 200 combats » des versions précédentes étaient donc trop basses.**
- Valeurs corrigées, F = 1, 200 combats : Castorice 19 283 (15,5 % des combats atteignent les 21 520 du joueur), Achéron 28 088 (3 % atteignent 30 120), Kafka au Chaos 3 cycles, Phaénon 7, Cavalier II 5, Cavalier III 7.
- **Kafka au Chaos n'est plus un écart** : la vidéo du joueur (1.61.3, 1.61.4) montre 3 cycles (vague 1 ≈ 150-160 AV, vague 2 ≈ 320) ; la sim en fait 3 (162 et 346 en médiane, 30 combats). Le « 2 » est le record du nœud.
- **Critère** : un record se compare au haut de la distribution (part des combats qui l'atteignent), pas à la médiane. Pour la Fiction pure, savoir si le score est un record et en combien d'essais reste à demander au joueur.

### Chevalier d'argent : recherche sur la première Rupture (2026-12-23, moteur 1.141.0 inchangé)
- **PV conformes à la vidéo** tant que le boss n'est pas en Rupture (bénédiction « fertilité », médiane de 40 combats) : 174 AV 91 % (vidéo 90), 270 AV 85 % (86), 285 AV 83 % (82), 338 AV 81 % (82). Après la Rupture, un combat suivi pas à pas : 60 → 16 % en 64 AV (vidéo : 77 → 31 % en 78 AV).
- **L'écart est entièrement là** : quand les Boucliers arrivent à temps (274 AV, vidéo ~275), il reste 50 à 100 de robustesse sur 300 et les attaques de zone (Draco, ultime de Dan Heng • PT) brisent le boss entre 274 et 330 AV ; sur la vidéo il tient jusqu'à ~490.
- Relu dans les fichiers, ne pas refaire : robustesse totale 810 + 90 = 900 (coefficients de niveau et d'élite à 1) ; Lance vaincue : 30 / 60 de robustesse à `AllTeammate` (0,3 puis 0,7) ; Protection posée par Skill11 seulement, retirée à la première mort ; provocation du Bouclier = restriction de sélection (`TargetSelectRestrictType: EnemySelect`), pas de blocage des zones ; aucune opération ne rend de robustesse au boss (`ResetStance` seulement en fin de Rupture).
- Cause inconnue. Il faudrait la barre de robustesse du boss entre 50 et 280 AV sur une vidéo.
- Garde-fou (1.141.0) : les deux ultimes d'Achéron à 209 AV (graine 2) sont normaux, 9 gains de 9 capacités distinctes après l'avance de Robin.

### 1.142.0 — Ascendante de la joie et Soldat frappé par le mara (2026-12-23)
- **Fission sinistre** (`Monster_XP_Elite02_03_Ability.json`, `Deathrattle_LV1` / `LV2`) : la grande donne 2 Préludes à 85 % de leurs PV, chaque Prélude 2 Omegas à 66 %, tant que le camp compte moins de 5 unités. En tout, environ 4,5 fois les PV affichés. Absent jusqu'ici. Concerne le Chaos 1032 et 1037 et le Cavalier de l'Arbitrage 6, 8, 9, 10 et 11 : le simulateur y était trop optimiste.
- Les petits viennent de `CustomValues` (SummonID1 / 2), pas de `SummonIDList` : `tools/extraire_divisions.py`, à relancer après `extraire_modes.py`.
- **Réjuvénation** (`Monster_W2_Abomi01_00_Ability.json`) : le Soldat se relève une fois par combat à 50 % des PV, robustesse rétablie (`ResetStance`). Approche : la dissipation de l'effet par un allié n'est pas simulée.
- `DCMCOOMJFNC` (valeurs 50 / 100, à la division) : type au nom masqué, propre à cet ennemi, sens inconnu, non simulé.

### 1.143.0 — Sauvegarde du Crève-cœur et de la Carapace (2026-12-23)
- `passifsEnnemi` ne reconnaissait qu'une des deux formulations du jeu. Le **Crève-cœur** (20 unités en vague 2 d'Achéron, Fiction 2028-4) et la **Carapace de colère réprimée** n'avaient donc ni leurs −60 % de DGT hors Rupture, ni les +50 % et le retard de 75 % en Rupture (`MCommon_SuperArmor` / `MCommon_SuperArmorBreak`, posés par `SkillP01`).
- **Voile éphémère** (Ombre en décomposition, Chaos 1036-12) : −10 % sauf DoT et comidégâts.
- Achéron passe de 28 088 à 27 749 pour 30 120 : la règle est sûre, l'écart vient donc d'ailleurs.
- Relevé, non simulé : Division méiotique de l'Aiguillon juvénile (une copie, à 50 % de la jauge). En Fiction pure le camp est presque toujours plein (5), l'effet y est probablement faible, non mesuré. Lotus de la Destruction et Ombre de Feixiao ont une Sauvegarde à part, non simulée.

### 1.144.0 — Pollux, Cadavre d'Aile du néant (2026-12-23)
- **Erreur corrigée** : « DGT convertis en DGT d'atrophie » était lu comme 150 % des PV max ; le jeu dit 15 % des PV max + 100 % ATQ au-dessus de 50 % de PV, 300 % ATQ en dessous. Pollux était donc imbattable. Il est le seul ennemi concerné par ce texte.
- **Mécanique codée** (`battle.js`, bloc `pollux*`, lu dans `Monster_W4_Pollux_00_Ability` et `_PolluxPart_00_Ability`) : deux Longs bras à PV partagés, DGT subis −90 % jusqu'au premier Parfum de mort de chaque phase, Bulle de désespoir, Mort dans la souffrance, Sommeil profond, jauge du Parfum de mort, bras renforcés, Soif de sang, phase 2.
- **Mesure** : Chaos 1035 étage 11, 1re moitié, F = 1, 60 combats : quatre équipes du compte perdaient toujours, elles gagnent en 1 à 2 cycles. Aucun combat réel du joueur contre lui pour comparer.
- **Approches** : fin de jauge jouée aussitôt, blocage des avances et retards en phase 2, dragon de Castorice non compté dans la Bulle.
- **Achéron, Fiction pure** : avec des alliés immortels (test), médiane 28 989 au lieu de 27 749 et 12 % des combats atteignent 30 120. La survie de l'équipe sans soigneur explique environ la moitié de l'écart.
- **Garde-fou (1.143.0)** : valide sous réserve. À vérifier : Draco spiritus ciblé ou à terre, Yabuli sans attaque de 337 à 852 AV, Rupture sans élément sur Yabuli.
- Revue : clé en double `limite-cycles` corrigée.

### 1.145.0 — Attaques ennemies relues, Bain de sang (2026-12-23)
- **Audit** : 996 attaques ennemies des modes récents comparées à `DamagePercentage × HitSplitRatio` de leurs capacités (`Config/ConfigAbility/Monster`). Le simulateur prenait toujours `params[0]` pour la cible, et `params[1]` ou la moitié pour les voisins.
- **Diffusion** (champ `adj`) : 42 capacités frappent les voisins aussi fort que la cible (Loup-soldat Griffe-obscure, Passé enchaîné, Zandar, Matriarche, Aiguillon inférieur, Métamorphe, Entité transcendantale…).
- **Mauvais paramètre ou nombre de coups** (champs `mult`, `coups`) : Tempête de glace 0,12 → 1 ; Sectionnement de trancheuse 2 → 4,4 ; Synthèse de lupitoxine 1 → 1,2 ; Communion primordiale et Détruire l'ancien 1 → 4 ; Départ sans larmes 1 → 3 ; Zandar 3 → 19 coups ; Ascendante de la joie 1 → 4 coups ; Pluie douce 5 coups à 0,5 ; Immolation de Nikadory.
- **Hoolay, Ravage de la terre** : 50 % ATQ (30 % avant), et ses loups sont retardés de 30 % et frappés à 1000 × ATQ.
- **Bain de sang** (point du garde-fou) : les 500 PV étaient aussi retirés aux unités sans PV. Le dragon de Dan Heng • PT (`Avatar_DanHengPT_00_BE_Config` : BattleEvent) tombait « à terre » vers 80 AV et n'agissait plus. Cavalier I de l'Arbitrage 10 avec Kafka, Hysilens, Ruan Mei, Dan Heng • PT : 13 % → 80 % de victoires (60 combats, F = 1).
- **Outil** : `python3 -I tools/extraire_degats.py <dépôt du jeu>`, à relancer après `extraire_modes.py` et `extraire_divisions.py`.
- **Mesure** : les six références du joueur ne bougent pas.
- **Reste, lu mais non codé** : Puissance de la calamité du Voleur de flammes (+1,6 par cumul), Châtiment céleste du Donateur (en % des PV max), Siphon de malheur (20 % des PV max des cibles sous Bonheur), Requiem ardent (PV de Corrosion), Assaut de l'Essaim (rebonds puis 200 %), aide des autres Ascendantes (35 %).

### 1.146.0 — Guide de la putréfaction dans le moteur commun (2026-12-23)
- **Avant** : le nœud 2 de l'Ombre passait par `ombreGuide`, un modèle à part dont la constante K = 12 avait été réglée sur les scores du joueur ; son accord ne prouvait rien.
- **Maintenant** : règles lues dans `Monster_W4_Pollux_00_Ability_IF.json` et jouées par le moteur commun (fonctions `guide*`, qui partagent la Bulle, le Parfum et les bras de Pollux). Aucune constante calée.
- **Règles** : DGT subis −90 % et robustesse protégée hors Parfum ; Bulle +0,2 × part de PV perdue ; pleine, Mort dans la souffrance (120 % des PV max) aussitôt ; Parfum : bouclier de 30 % des PV max, équipe soignée de 30 % au total, puis −15 % des PV max et Rupture forcée ; bras brisé : 70 de robustesse et 3 % des PV max en moins, faiblesses partagées ; riposte de 600 ; Surcharge (PV négatifs, coup fatal après deux tours) ; Morts sans fin ; en difficulté 4, DGT subis −20 %, moins 5 % par faiblesse (`WeaknessCount`, SkillEX04).
- **Garde-fou** (agent qui ne voit que les résultats) : valide sous réserve. À expliquer : équipe Dimanche trop rapide d'environ 235 AV ; jusqu'à 9 Souffles d'affilée ; deux ultimes de Tribbie au même instant.
- **Mesure** (F = 1, 100 combats, saison 3022) : Castorice / Pionnier Souvenir / Tribbie / Luocha 2 811 (2 695 à 2 906) pour 2 849 et 2 745 en jeu ; Castorice / Dimanche / Pionnier Souvenir / Luocha 2 604 (2 456 à 2 727) pour 2 368 (2 750 avant).
- **Approches** : plancher des PV négatifs (50 %), Frénésie douce relancée en phase 2, Rupture forcée appliquée au début de l'action suivante. `ombreGuide` reste dans le code, hors service (`globalThis.ANCIEN_GUIDE`).

### 1.147.0 — Règles communes aux boss de l'Ombre (2026-12-23)
- **Trouvé** : tous les boss de l'Ombre portent `SuperArmorController` et `SoftFrenzyController` (`StrongChallengeEX_Environment_Ability.json`) ; le moteur ne les appliquait qu'au Chevalier et au Guide.
- **Rupture** : prochaine action du boss à 150 % de jauge au moins (SkillEX01[2]), au lieu de 25 %.
- **Frénésie douce** : après 400 AV, puis tous les 200 AV, l'équipe ennemie subit +10 % de DGT (4 cumuls) ; le compteur repart à chaque phase (`OnHPChange` à 0 PV : confirmé, plus une approche).
- **WeaknessCount** : DGT subis −20 %, moins 5 % par faiblesse, pour Cocolia, le Guide et le Destructeur d'étoiles en difficulté 4.
- **Mesure** (F = 1, 60 combats, saison 3022) : nœud 1 3 802 pour 3 752 (3 813 avant) ; Guide avec Tribbie 2 829 pour 2 849 / 2 745 ; avec Dimanche 2 603 pour 2 368, 83 % de victoires.
- **Souffles de Castorice, essai sur le Guide** (60 combats, 1.146.0) : un seul règlement par série donne 2 602 avec Tribbie et 2 433 avec Dimanche, un règlement par Souffle 2 808 et 2 603. Aucune lecture ne colle aux deux ; rien changé.
- **Approche** : Feixiao a quatre délais de Rupture (SkillEX06) ; le premier est gardé.
- **Corrosion** (absente avant ; à ne pas confondre avec la Corrosion de la Voracité) : `MMonster_AML_Minion02_01_RallyHP_Controller_V2`, posé par Serpentes volans, le Juge de l'Oubli, le Griffon, l'Archer, le Champion, la Lame, le Démon corrodé et le Voleur de flammes. La moitié des PV perdus (80 % pour le Voleur) devient récupérable ; chaque attaque d'un allié rend 20 % de l'écart par cible touchée ; tout récupéré, soins compris, donne Renouveau : DGT +50 % (30 % contre le Voleur) pendant sa prochaine attaque.
  Extraction : champ `corr` de `capacites.json` (`tools/extraire_degats.py`). Mesure (F = 1, 40 combats, Chaos 1036, nœud supplémentaire) : Kafka 97,5 → 100 % de victoires, 7 cycles ; Phaénon avec Dimanche, Cérydra et Luocha 97,5 → 100 %, 18 → 17 cycles.
  Approche : Renouveau couvre un appel de coup et ses rebonds. Non suivi : Requiem ardent et l'absorption de Corrosion par le Démon corrodé.

### 1.148.0 — Braises destructrices : la jauge est remplie, l'ultime n'est pas gratuit (2026-12-23)
- **Bug trouvé grâce au garde-fou** (« deux ultimes de Tribbie au même instant ») : à la Rupture du boss, le moteur lançait un ultime gratuit et laissait l'énergie déjà acquise, donc un second ultime suivait.
- **Jeu** : `MStrongChallengeEX_BEMark_SP` (`StrongChallengeEX_Environment_Ability.json`, `..._EX_BeingBreak`) fait `ModifySPNew` de MaxSP − CurrentSP (`ModifySpecialSP`, IgnoreBlock, pour Castorice, Achéron, Feixiao, Phaénon, etc.). La jauge est pleine, l'ultime part ensuite et consomme son coût.
- **Mesure** (F = 1, 200 combats, saison 3022) : Chevalier 2 870 → **2 658 (2 580-2 743), réel 2 709** ; nœud 1 3 802 → 3 782 (réel 3 752) ; Guide avec Tribbie 2 830 → 2 866 (réel 2 849 / 2 745) ; avec Dimanche 2 603 → 2 676 (réel 2 368), 93,5 % de victoires.
- Les deux équipes de Castorice montent, car sa Nouvelle pousse se remplit aussi quand Netherwing est déjà là : c'est ce que dit le fichier, gardé.
- **Autres effets des Braises** (saisons 3001 à 3021), absents avant : +5 PC, actions avancées de 100 %, PV rendus, contrôles dissipés (`effetsBraises`, `braisesRupture`).
- **Approches** : l'allié qui agit au moment de la Rupture n'est pas avancé ; Louve d'argent Niv. 999 déjà transformée n'est pas remplie.
- Ruptures « (null) » du journal : Rupture forcée quand le Parfum est brisé, donc sans élément.

### 1.149.0 — Réverbération, contrôles et Cyrène (2026-12-23)
- **Réverbération** (absente avant) : posée par l'Envoyée spectrale, la Gardienne spectrale et l'Hoplite de la fureur divine (tant qu'il a son Armure de guerre) ; l'attaque ennemie suivante la change en Forte réverbération : action retardée de 70 % (40 % pour l'Hoplite), puis tour perdu. Le Mécanoïde civil SD pose directement la seconde (20 %). Sources : `MCommon_Unstable` et `MCommon_Shake` (`Monster_W2_Valkyrie01_00_Ability.json`), `DisableAction` sans LifeStepMoment, comme l'Étourdissement.
- **Mandat spirituel** : dès qu'un allié est en Forte réverbération, l'Envoyée le verrouille ; son tour suivant n'a qu'une action, Mandat divin (400 % + 200 % ATQ), qui dissipe l'état.
- **Contrôles** : Gel, Emprisonnement, Entrave et Forte réverbération empêchent l'ultime (`DisableAction`, `GlobalModifier_Common_Specific.json`). Khaslana est immunisé aux contrôles (texte du jeu).
- **Cyrène** : son premier ultime remplit la jauge des coéquipiers (`SetMaxSPRatio` = 1) au lieu de leur offrir un ultime, comme les Braises de la 1.148.0.
- **Mesure** (F = 1, 200 combats) : Chaos, Phaénon 7 (7-8) pour 7, 8 avant sur les mêmes tirages ; Kafka 3 (3-4). Fiction, Castorice 18 921 (15 006-21 897) pour 21 520 ; Achéron 27 749 (27 005-29 110) pour 30 120.
- **Non suivi** : Réverbération que l'Hoplite s'inflige à lui-même sans Armure ; Asat Pramad (Jeu, set et match) et Magicoïde (Charme du bonheur).

### 1.150.0 — Chaos et Arbitrage sans multiplicateur (2026-12-23)
- `calage.json` `parMode` : chaos 1,1 → **1**, arbitrage 1,15 → **1** (ombre déjà à 1 ; fiction reste à 1,1).
- **Chaos 1036** (200 combats) : à 1 comme à 1,1, Phaénon 7 cycles et Kafka 3. Le multiplicateur ne corrigeait plus rien.
- **Arbitrage 11** : Cavalier II 5 cycles pour 5 ; Cavalier III 43 % de victoires dans la limite à 1, 73-76 % à 1,15. Le joueur l'a gagné une fois en 6 cycles : compatible avec les deux valeurs, donc pas de raison de garder un multiplicateur.
- L'équipe « Achéron / Kafka / Gallagher / Cygne noir » notée pour le Cavalier II dans `calage.json` `source` est contredite par l'import HoYoLAB du 2026-12-17 (Hysilens / Kafka / Cygne noir / Gallagher, 5 cycles).
- **Garde-fou 1.149.0**, points vérifiés : ultime de Castorice 16 AV après une Forte réverbération = Pare-feu de Louve d'argent, qui dissipe le contrôle une fois par vague ; second Netherwing juste après une Rupture = conforme (le texte ne bloque que le gain « via son talent »).
- Encore ouvert : Dimanche au Guide (2 676 pour 2 368), première Rupture du Chevalier (236-334 AV pour ~490), Achéron en Fiction (27 749 pour 30 120).

### 1.151.0 — Compétences gratuites, choix de l'auto-combat, Fiction sans multiplicateur (2026-12-23)
- **Compétences sans coût** (`AvatarSkillConfig`, `BPNeed` absent ou -1) : Castorice (140702, 140709), Mydei (140402), Nocterna (141302), Arlan (100802). La sim leur retirait 1 PC à chaque fois et les faisait passer à l'attaque normale à 0 PC (`COMP_GRATUITE`).
- **Attaque normale ou compétence** : l'auto-combat compare les notes `ComplexSkillAIPreCheck` (`CHOIX_AUTO`, `prefereNormale`) : Cygne noir et Bronya à partir de 2 PC, Jiaoqiu 3, Pionnier Allégresse 2, Cipher 4 ; Himeko, Serval, Topaz, Guinaifen, Xueyi, Herta, Sampo, Pionnier Destruction selon la cible. L'étiquette `BPSkillPriority` (Kafka, Phaénon, Castorice, Achéron, Feixiao…) donne 99 999 à la compétence : elle passe toujours. Approche : la valeur de l'étiquette n'est pas lisible, supposée 1.
- **Écarté** : la règle des deux voisins pour Castorice (elle porte `BPSkillPriority`) ; `Castorice_00_BpSkillTeamHPCheck` (définie, jamais utilisée).
- **Non tranché** : Dimanche à 1 PC sans Béatifié (`Mul_Sunday_10_CheckBPSkill` donne 0, mais `BPSkillPriority` passe peut-être avant). Pela : seuil de 4 PC sauf si l'ennemi a un bonus, non codé. Le Dahlia : étiquette posée selon sa zone, non codé.
- **Fiction 1,1 → 1 : plus aucun mode n'a de multiplicateur.** Castorice 18 921 → 20 458 (18 400-24 000) pour 21 520. Achéron 27 749 pour 30 120 : le joueur visait le score maximal sans soigneur (confirmé le 2026-12-23), donc à comparer au haut de la distribution ; ses morts sont normales.
- **Le Guide devient plus rapide** : Tribbie 2 866 → 2 905 (2 809-2 995), Dimanche 2 676 → 2 771 (1 755-2 834). Règle gardée car elle vient du jeu ; l'erreur est dans le combat du Guide.

### 1.152.0 — Une série de Souffles est une seule attaque (2026-12-23)
- **Règle** : `SkillPerformFinish` `SkipAttackSettlement: true` entre deux Souffles ; soins de Luocha, énergie et zone de Tribbie, Ferveur (`Plus5AddOn_Servant`) sont tous sur `OnAfterAttack` : un seul règlement, après l'explosion, avec tous les ennemis touchés dans la série. Texte du jeu : « lors d'une même attaque ». Guides : KQM (« single action/attack »), Honey Hunter (Luocha ne soigne qu'une fois), Prydwen (4 Souffles sans eidolon) : la sim en fait maintenant 4, contre 6 à 7 avant.
- **Guide** (F = 1, 200 combats) : Tribbie 2 905 → **2 680** (2 521-2 801) pour 2 849 / 2 745 ; Dimanche 2 771 → **2 433** (1 134-2 637) pour 2 368. Les deux équipes collent pour la première fois.
- **Contradiction de la 1.140.0 tranchée** en faveur des fichiers. **Écart ouvert, prioritaire : Castorice en Fiction pure, 20 458 → 10 963 (8 338-13 906) pour 21 520.** Une règle propre à la Fiction manque ; en attendant, le site sous-estime Castorice dans ce mode.
- **Essayé et écarté** : renforts entrant entre deux Souffles (13 987 au lieu de 12 605 dans l'essai) : contraire à `IsSkillInsertable: false`, et insuffisant.

### 1.153.0 — Les mnémesprits sont des alliés à part entière (2026-12-23)
- **Règle** : `AllTeamMember` compte les mnémesprits. Trois oublis corrigés : la compétence de Castorice consomme aussi les PV de Mem (`AllTeamMember - CasterServant`) ; les PV perdus par un mnémesprit donnent de la Nouvelle pousse (`MAvatar_Castorice_00_Passive`, `OnListenHPChange`, toute l'équipe sauf Aile du néant) ; les soins de zone (explosion d'Aile du néant, trace de Luocha et autres kits) les soignent aussi.
- **Mem disparaît avec le Pionnier** (relevé par le garde-fou : il agissait encore 48 AV après sa mort).
- **Mesures** (F = 1, 200 combats) : Fiction, Castorice 10 963 → **13 731** (10 345-15 994) pour 21 520, toujours trop bas ; Guide avec Tribbie 2 680 → **2 750** pour 2 849 / 2 745 ; avec Dimanche 2 433 → **2 676** (2 466-2 765) pour 2 368 : écart rouvert. Chevalier et Arbitrage non remesurés.
- **Essayé et écarté** : Dimanche en attaque normale sous 2 PC sans Béatifié : aucun effet mesurable, règle d'IA non tranchée.

### 1.154.0 — Castorice : +30 % dès le premier Souffle (2026-12-23)
- **Règle** : `Servant_CastoriceServant_Skill02_Phase02` (et 21, 22) pose `MAvatar_Castorice_00_PointB3_AllDamageTypeAddedRatio` avant `DamageByAttackProperty` : le n-ième Souffle a n cumuls, la sim en comptait n − 1. L'explosion était déjà juste.
- **Mesures** (F = 1, 200 combats) : Fiction, Castorice 13 731 → **14 387** (11 594-16 797) pour 21 520 ; Guide avec Tribbie 2 750 → **2 777** pour 2 849 / 2 745 ; avec Dimanche 2 676 → **2 679** pour 2 368.
- **Garde-fou (1.153.0)** : Fiction trop lente en vague 1 (302 à 359 AV) ; écart entre Tribbie et Dimanche de 74 points en sim contre 380 à 480 en jeu : bonus de l'un ou de l'autre à vérifier. Vérifié : les comidégâts d'Aha en Fiction viennent de la règle du niveau (`MazeBuff` 3031223).

### 1.155.0 — Audit de Mem, Dimanche, Tribbie et Castorice (2026-12-23)
- **Dimanche** : ses bonus (DGT, CRIT, Béatifié) vont à la cible et à l'invocation présente au lancer. Un dragon invoqué ensuite n'en hérite pas : aucun de ses modificateurs n'a `ServantInherit_ModifierContinuation`, et l'ultime de Castorice ne copie que son propre talent (`InfectModifier`). Mobalytics : pas de bonus de Dimanche au 1er tour d'Aile du néant. Béatifié décompté au début du tour de Dimanche (1 PC rendu en trop avant).
- **Tribbie** : sa zone réagit à ses propres attaques (`SKL03_Buff_Buff`, aura sur toute l'équipe) ; ses PV max comptent dans la trace +9 % (`SKL03_PointB2`) ; Révélation et zone décomptées au début de son tour (`ModifierPhase1End`).
- **Mem** : 10 énergie au Pionnier par action (`SPBase` 1800701 et 1800707) ; « Du balai les méchants ! » est une seule attaque réglée avec tous les ennemis touchés (avant : un seul, donc Ferveur, zone et énergie de Tribbie sous-comptées) ; son Soutien n'avance que la cible, pas Aile du néant ; DGT réels du mnémesprit de la cible seulement avec l'E1.
- **Mesures** (F = 1, 200 combats) : Guide avec Tribbie 2 777 → **2 819** (2 697-2 920) pour 2 849 / 2 745 ; avec Dimanche 2 679 → **2 556** (1 213-2 677) pour 2 368 ; Fiction, Castorice 14 387 → **16 026** (12 975-19 691) pour 21 520.
- **Vérifié conforme** : multiplicateurs et ordre des Souffles, Cocon lunaire × 5, talent de Castorice copié au dragon, RÉS −20 %, Soutien de Mem +6 % à l'E4, robustesse de Mem.

### 1.156.0 — Mem rejoue aussitôt à 100 % de charge, journal plus complet (2026-12-23)
- **Règle** : charge à 100 % pendant le tour de Mem → `ModifyCurrentSkillDelayCost` 0 (`MServant_PlayerBoyServant_30_Passive`) : il rejoue tout de suite avec « Laisse-moi t'aider ! ». La sim remettait son compteur à un tour entier. Trouvé grâce au garde-fou (« trou suspect » entre deux Soutiens).
- **Mesures** (F = 1, 200 combats) : Fiction, Castorice 16 026 → **16 415** (14 126-19 891) pour 21 520 ; Guide avec Tribbie **2 817** pour 2 849 / 2 745 ; avec Dimanche **2 582** (1 533-2 685) pour 2 368.
- **Journal** : actions de Dimanche, de Tribbie et du Pionnier (énergie, charge de Mem, points de compétence).
- **Vu sans être tranché** : défaites avec Dimanche (2 graines sur 24) : « Morts sans fin » du Guide met trois alliés au Cocon lunaire, puis ils tombent un à un.

### 1.157.0 — Luocha relu dans les fichiers du jeu (2026-12-23)
- **Zone** : aucun cumul de Fleur de l'abîme tant qu'elle est active (`Skill02_Phase02` et `Skill03_Phase02` : `ByIsContainModifier HealHPArea`). La sim cumulait quand même, la zone était presque permanente. Durée 2 tours, déployée dès le 2e cumul, même hors de son tour.
- **Soin automatique** : rend 30 énergie, vise l'allié au plus bas % de PV, Mem compris.
- **Soin de la zone** : il va à l'attaquant lui-même (Mem, pas le Pionnier) ; la trace va à tous les autres.
- **Mesures** (F = 1, 200 combats) : Guide avec Tribbie 2 817 → **2 771** (2 549-2 893) pour 2 849 / 2 745 ; avec Dimanche 2 582 → **1 686** (1 187-2 020) pour 2 368 ; Fiction, Castorice 16 415 → **15 856** (13 937-18 227) pour 21 520. Chaos : Phaénon **8** cycles (7-8) pour 7, depuis le Béatifié plus court de la 1.155.0.
- **Écart ouvert** : avec Dimanche, 15 défaites sur 24 graines. « Mort dans la souffrance » met toute l'équipe en PV négatifs, puis la zone manque pendant un tour. Règle gardée car écrite dans les fichiers ; il manque de la survie ailleurs.

### 1.158.0 — Guide de la putréfaction : Mem et la Surcharge de PV (2026-12-23)
- **Mem** : « Mort dans la souffrance » vise `AllEnemy.RemoveServant` : les mnémesprits ne sont pas touchés. La Surcharge de PV (`SkillP01_NegativeBlood_Controller`) est posée sur `AllLightTeam`, mnémesprits compris : Mem reste à 1 PV au lieu de disparaître. Avant, il disparaissait à chaque Parfum de mort.
- **Surcharge** : plus de plancher à 50 % (il était supposé ; texte du jeu : « continue de s'accumuler »).
- **Râle d'agonie** : propre à chaque unité ; Aile du néant ne perd plus ses DGT quand Castorice est en PV négatifs.
- **Soins et Soif** : un bras brisé pendant le Parfum soigne aussi Mem ; les DGT sur la durée du Guide peuvent dépasser les PV (pas d'`IsNonlethal`) et touchent aussi Mem.
- **Mesures** (F = 1, 200 combats) : avec Tribbie 2 771 → **2 797** (2 691-2 903) pour 2 849 / 2 745 ; avec Dimanche 1 686 → **2 104** (1 260-2 309) pour 2 368.
- **Écart ouvert** : 10 défaites sur 24 graines avec Dimanche (bénédiction momentum).

### 1.159.0 — Dimanche et Castorice, deuxième relecture complète (2026-12-23)
- **Points de compétence de Dimanche** : le joueur a raison, la compétence sur le Béatifié rend son point (`ModifyTeamBoostPoint` +1 si `Skill03_Link`) ; le simulateur le faisait déjà. Ce qui manquait : en auto, avec un seul point et sans Béatifié, il attaque normalement (`Mul_Sunday_10_CheckBPSkill`). Même règle pour Bronya (`Mul_Bronya_CheckBPSkill`).
- **Supplice du prêtre** : +18 % de DGT CRIT par cumul, 2 au plus (`MRelic_121_Sub`) ; les 36 % étaient donnés dès le premier lancer. Le bonus ne finissait jamais non plus : il dure 2 tours de la cible.
- **Ascension terrestre** : Hymne +15 % de DGT par cumul, 3 au plus, 3 tours (`MEquip_23034_Sub`) ; les 45 % étaient acquis dès le début du combat.
- **Invocations** : relique et Hymne ne vont qu'à l'invocation présente au lancer ; une Aile du néant invoquée ensuite n'en hérite pas.
- **Castorice, VIT** : les +40 % suivent ses PV à chaque changement (`OnAbilityPropertyChange CurrentHP`) ; avant, ils n'étaient revus qu'à la fin de son tour.
- **Castorice, talent** : les PV perdus par les Souffles comptent aussi (+20 % de DGT, 3 cumuls).
- **Aile du néant** : soignée par Luocha (champ, trace, soin automatique). Elle n'est « non sélectionnable » que pour les ennemis (`StackCustomUnselectable TeamDark`), et le jeu écrit `AllTeamMember - CasterServant` quand il veut l'exclure.
- **Série de Souffles** : le soin automatique de Luocha attend la fin de la série ; il compare les PV après le gain du dragon.
- **Cocon lunaire** : si le dragon tombe à 0 PV hors de son tour, il explose après l'action en cours (`Deathrattle`), au lieu d'attendre son prochain tour.
- **Mesures** : F = 1, 200 combats : Fiction Castorice 15 856 → 15 995 (13 854-18 388) pour 21 520 ; Guide avec Tribbie 2 809 (2 646-2 901) pour 2 849 / 2 745, avec Dimanche 2 153 (1 471-2 299) pour 2 368 ; Chaos Phaénon 9 cycles (8-10) pour 7 (avant : 8) ; Arbitrage III 25 % de victoires (inchangé).
- **Écart ouvert** : Phaénon s'éloigne du score réel (9 cycles pour 7). Les règles viennent des fichiers du jeu, elles restent ; il manque autre chose.

### 1.160.0 (2026-12-23) — Phaénon : qui lui donne des Flammes divines
- **Principe lu dans le jeu** (`Avatar_Phainon_00_PassiveSkill01`, `OnListenBeforeSkillUse`) : 1 Flamme divine quand Phaénon est dans la liste des cibles de la capacité d'une autre unité, invocations comprises (drapeau `ListenBattleEventSkill`). La cible est le `TargetInfo` de la capacité, pas les alliés qui reçoivent le bonus.
- **Draco de Dan Heng • PT** : son bouclier vise toute l'équipe (`AbilityTarget AllTeamMember`) : +1 Flamme à chaque action non renforcée (0 avant). Pas de DGT CRIT, la source n'étant pas un personnage.
- **Robin** : compétence et ultime visent « Caster » : 0 Flamme (la sim en donnait 1 chacun). Même correction pour les compétences de Tribbie, Ruan Mei, Yukong, Yao Guang, du Pionnier Harmonie et pour les soins de Lingsha. Les ultimes de Ruan Mei et de Bronya, qui visent toute l'équipe, en donnent 1.
- **Dan Heng • PT** : la compétence ne vise que l'Alter ego ; les autres reçoivent seulement le bouclier.
- **Fin de la transformation** : VIT +15 % de la VIT de base pour toute l'équipe, Phaénon compris, jusqu'à la fin du prochain tour de chacun (avant : avance fixe de 13 %, Phaénon oublié).
- **Mesures** (F = 1) : Chaos Phaénon 9 → 8 cycles (7-9) pour 7 ; Arbitrage III 41 % → 53 % de victoires (200 combats ; les 25 % et 63 % annoncés venaient de 8 combats), 6 cycles, pour une victoire en 6 ; Ombre, Fiction, Chevalier et Arbitrage I / II inchangés.
- **Non adopté** : `Ultra_Robin_CheckTopAction` (pas d'ultime quand l'unité qui a la main est un allié) : moment de l'évaluation incertain ; Phaénon repasserait à 9 cycles (réglé en 1.161.0). Flamme donnée par le Draco : à confirmer en jeu.

### 1.161.0 (2026-12-23) — Auto-combat : quand partent les ultimes
- **Premier tour allié** (`DefaultUltra`, Global_FactorGroups) : si l'unité qui joue porte l'étiquette `DamageIncreaseTypeBP` (17 soutiens : Robin, Dimanche, Tribbie, Ruan Mei, Bronya…), les alliés sans cette étiquette gardent leur ultime jusqu'à l'unité suivante. Exceptions : Cyrène et Nocterna, sans `DefaultUltra`.
- **Robin** (`Ultra_Robin_CheckTopAction`) : pas d'ultime quand elle est elle-même la prochaine à jouer. `TargetIsActor` désigne le lanceur, comme dans `Ultra_Tingyun_RemoveSelf` et `Add_Jade_SelfSource` ; la lecture écartée en 1.160.0 (« l'unité qui a la main ») était fausse. Pas à confirmer en jeu.
- **Mesure de l'Arbitrage** : `calarb.mjs` ne jouait que 8 combats par défaut, `mocreel.mjs` 12 ; les deux passent à 200. Les chiffres de l'Arbitrage III antérieurs sont peu sûrs.
- **Mesures** (F = 1, 200 combats) : Chaos 3 (3-4) / 0 / 8 (7-9) ; Fiction 15 995 / 27 693 / 40 000 ; Ombre 3 782, 2 809, 2 153 ; Chevalier 2 688 ; Arbitrage I 0 cycle, II 5 cycles, III 50 % (écart avec 53 % dans le bruit).
- **Testé, non adopté** : renforts entre deux Souffles d'Aile du néant : Castorice 16 895 au lieu de 15 995 ; aucune source ne le confirme.

### 1.162.0 — Castorice en Fiction comparée à la vidéo du joueur, boss « Cauchemar de l'Essaim » (2026-12-23)
Vidéo du 2026-12-23 (19 640 points, compte importé le même jour) lue image par image. Trois défauts prouvés :
- **Trace « Épilogue à écrire » du Pionnier Souvenir (8007501) notée verrouillée** : c'est une trace d'histoire que HoYoLAB ne cite pas ; son absence était lue comme « non débloquée ». Sans elle, pas d'attaque « Ensemble, traçons demain ! », Mem se charge moins vite et Castorice joue moins. Corrigé dans l'import (`tracesImportees`) et pour les comptes déjà enregistrés (`profils.js`, `histoireMalLue`).
- **L'ultime du Pionnier est une attaque de Mem** : elle donne +2 Panache et +3 de valeur de combat par cible (`Plus5AddOn_Servant`, `OnAfterAttack`). La jauge passe de 26 à 50 à l'écran, soit exactement 7 + 17.
- **L'attaque conjointe compte aussi pour le mnémesprit** (Panache d'Aha à 33 à l'écran, retrouvé seulement ainsi).
Résultat (F = 1, 200 combats, compte de la vidéo) : 15 656 → 18 135 (15 325-20 446) pour 19 640 ; vague 1 finie à 262 AV pour environ 250. Ombre nœud 2 : 2 845 pour 2 849.
Chaos 1037 étage 12 : le boss « Messager de la mort : Cauchemar de l'Essaim » est modélisé (Aiguillons, Némésis, Instinct de mort, Corrosion, Faim primale) : 0 % → 100 % de victoires, 5 cycles pour 6. Non suivi : Division méiotique.
Audit des 345 capacités ennemies à paramètre : 11 n'ont aucun DGT direct mais étaient jouées comme des attaques (`SANS_DGT`).
Nouvel outil `tools/mesure/reels.mjs` : rejoue tous les nœuds réels importés (équipe et bénédiction exactes) ; `vague2.mjs` : détail de la vague 2 de Castorice.
Ouvert : Chaos 1037 étage 11 (8 cycles pour 4, Achéron contre Zandar) ; Fiction 2028 nœud 2 Achéron / Jiaoqiu / Welt / Robin (13 729 pour 27 320) ; bénédictions de l'Ombre difficulté 3 non transmises.

### 1.163.0 — Rêves flétris d'Achéron, Moment opportun, records reportés
- **Achéron** (`MAvatar_Acheron_00_OnListenDeBuffAdd`, `OnModifierOnStack`) : tout statut « Debuff » posé sur un ennemi pendant une capacité donne 1 Rêve flétri, 1 fois par capacité, quel que soit l'allié. Le moteur ne le faisait que pour quelques personnages. Ajoutés : tous les malus à chance de base (Welt, Guinaifen, Sampo, Serval, Asta, etc.), l'effet de Rupture, Emprisonnement de Welt, « Sur les nerfs » d'Aventurine, Embrume de Lingsha, ultimes de Luka et de Louve d'argent, Affaibli de Cipher.
- Une Rupture pendant une attaque et un malus posé juste après comptent pour la même capacité (`capaEnCours`).
- **Tribbie** : son ATQ de suivi répond aussi aux ultimes d'Aventurine et de Moze (oubli). Moze active aussi « Force irrésistible ».
- **Ombre, Moment opportun** (`StageAbility_085`) : +50 % DGT d'ultime et d'ATQ de suivi, 100 % sur une cible en Rupture. Absente du moteur jusqu'ici.
- **Records reportés** : HoYoLAB range dans la saison en cours des records faits la saison d'avant. Leurs bénédictions les trahissent : Ombre 30223 est un record de la 3021, Fiction 20283 de la 2027. `reels.mjs` retrouve la bonne saison. Rejoués ainsi : 3 638 pour 3 816 et 3 737 pour 3 700 (avant, sur la mauvaise saison : 2 501 et 983). Le Chaos n'a pas de bénédiction : l'étage 11 de la 1037 (6 cycles pour 4 ; 3 pour 4 sur la 1036) ne permet pas de conclure.
Résultat (F = 1, 200 combats, eidolon d'affinité d'Achéron activé) : Fiction 20284 nœud 2 (Achéron / Jiaoqiu / Welt / Robin) 13 729 → 24 880 (23 421-25 968) pour 27 320 ; Achéron de `pfreel2` 27 817 (27 086-29 329) pour 30 120. Part de l'eidolon seul sur ce nœud 2 : 16 155 → 24 830.
Attention : l'import HoYoLAB ne donne pas l'eidolon d'affinité, il faut le cocher dans la fiche d'Achéron.
Ouvert : Hysilens / Kafka / Cygne noir en Fiction (26 723 pour 29 680) ; Toccata et Fugato non simulés ; Dimanche au Guide 1 935 pour 2 368.

### 1.164.0 — Retards d'action, Cocon lunaire, Aha (2026-12-23)
- **Retards d'action** : dans les vrais modes, `s.boss` est une unité factice. Les retards des techniques du Pionnier (−50 % à tous), de Sampo et de Welt, des ultimes de Welt et du Fossoyeur, et de la trace du Pionnier Harmonie n'avaient donc aucun effet. Nouvelle fonction `retarder`.
- **Cocon lunaire de Castorice** : dissipé par tout soin ou bouclier, chute au 2e tour. Guide avec Dimanche : 1 935 → 2 505 pour 2 368 en jeu.
- **Moment d'Aha** (vidéo du joueur) : pas de PÉN de l'équipe, RÉS imaginaire comptée, Malédiction du savoir levée après toute la comicompétence. 19 422 par coup pour 19 437, 6 992 pour 6 997.
- « Ça n'arrête pas de danser ! » avance aussi les mnémesprits. « Délire » profite aux mnémesprits.
- Fiction : Castorice 16 939 pour 19 640 (elle baisse : Aha était surévalué).
- Outils : `tools/mesure/totaux.mjs` (« DÉGÂTS TOTAUX » par action), percentile du record dans `reels.mjs`.
- **Ouvert** : Aha joue plus tôt en jeu (VIT 100 à 109 d'après la vidéo, 94 selon les fichiers) ; les malus globaux (`g.pela`, `g.jq`, `g.weltVuln`…) ne sont jamais décomptés en rencontre et touchent aussi les renforts.

### 1.165.0 — Malus portés par chaque ennemi (2026-12-23)
- **Avant** : dans les vrais modes, les malus des kits (Exposé de Pela, Charbons ardents de Jiaoqiu, Bugs de Louve d'argent, Apesanteur et ralentissement de Welt, Flétrissement du Dahlia, DÉF réduite du Cygne noir, etc.) étaient communs à tous les ennemis, jamais décomptés, et touchaient aussi les renforts.
- **Maintenant** : chaque ennemi porte les siens (`e.malus`, `installerMalus`, `malusCoup`). Portée selon le texte de la capacité (tous, cible, ennemis touchés : `PORTEE_MALUS`). Un tour de moins à la fin de chacun de ses tours ; Charbons ardents, RÉS à la glace de Pela E4 et technique de Pela au début (`ModifierPhase1End` dans les fichiers). Un malus posé pendant le tour de l'ennemi n'est pas décompté à la fin de ce tour. Les renforts arrivent sans malus.
- Les ralentissements de VIT (Welt, Bug de VIT, Emprisonnement) agissent enfin sur l'ordre des tours.
- Les enivrés de Gallagher ne rendent des PV que s'ils le sont vraiment.
Résultat (F = 1, 200 combats) : Fiction Achéron 24 289 → 24 007 pour 27 320, Hysilens / Kafka / Cygne noir 26 413 → 25 377 pour 29 680, Achéron de `pfreel2` 27 851 → 27 224 pour 30 120, Castorice 16 913 pour 19 640. Chaos, Ombre et Arbitrage : médianes inchangées à moins de 1 %. L'écart de la Fiction grandit un peu : l'ancien modèle en cachait une partie.
- **Ouvert** : écart commun de 10 à 15 % en Fiction ; effets de Pérégrine à la Rupture en rencontre ; VIT d'Aha.

### 1.166.0 — Vidéo de Castorice comparée coup par coup, suite (2026-12-23)
- **VIT d'Aha** : l'effet global d'Aiôn lit sa VIT de base **cône compris**. « Au premier écho d'Aha » donne +12 à +20 (EquipmentSkillConfig 23065, BaseSpeed) : 106 chez le joueur, pas 94. La vidéo demandait entre 100 et 109. Aha joue donc avant le Pionnier et lève la Malédiction du savoir à temps : premier dragon 645 931 → 999 915 pour 1 014 665.
- **DGT additionnels de Tribbie** (zone de l'ultime) : calculés avec un CRIT moyen, sans la trace « Agneau égaré » (+72 % par cumul, 3 cumuls) ni les bonus de DGT CRIT de l'équipe. Ils passent maintenant par le calcul complet, un tirage par instance. Ultime : 29 462 si tout est critique, pour 29 107 à l'écran (avant : 22 107 au mieux).
- **Seuils suivis en combat** (`OnAbilityPropertyChange`) : Tranquille demeure des os (PV max ≥ 5 000 : Tribbie passe le seuil grâce à sa zone ; coup adjacent 1 105 pour 1 091 à l'écran, 1 010 avant), Arène rutilante et Salsotto (CRIT : Phaénon a 66,4 % sur son panneau et passe 70 % avec Dimanche). Restent figés au départ : les seuils de VIT, de RÉS effets et de chances d'application.
Résultat (F = 1, 200 combats) : Castorice en Fiction 16 913 → **19 799** (16 259-22 615) pour 19 640 ; Ombre 3 638 / 3 816, 3 755 / 3 700, 3 681 / 3 752, 2 931 / 2 849, Dimanche 2 505 / 2 368 ; Arbitrage 0 / 5 / 6 cycles (56 % de victoires au III) pour 2 / 5 / 6 ; Chaos 1037 0 / 6 / 4 pour 1 / 4 / 6 ; Fiction Achéron 24 007 / 27 320, Kafka 25 646 / 29 680, Achéron de `pfreel2` 27 428 / 30 120.
- **Ouvert** : Fiction d'Achéron et de Kafka (−12 à −14 %, sans Tribbie) ; ultime du Pionnier 69 336 pour 80 892 ; Souffles de la technique.

### 1.167.0 — Renforts touchés dès l'arrivée, ordre des techniques (2026-12-23)
- **Malus à l'arrivée** (`entrees`, OnListenCharacterCreate) : Jiaoqiu (zone active : Charbons ardents au maximum de cumuls atteint pendant la zone, 1 au moins) et le Cygne noir (65 % d'1 Arcane, DÉF réduite 3 tours) touchent chaque renfort. Avant, le premier n'était pas codé et le second ne valait qu'à l'ouverture. Le Dahlia E2 aussi. L'arrivée donne 1 Rêve flétri à Achéron par groupe de renforts.
- **Ordre des techniques** : priorités OnEnterBattle des fichiers, −60 pour les coups, −80 pour les bonus et territoires, −81 pour les 40 % de PV de Castorice. Les coups de technique partent donc avant les bonus. Castorice faisait 4 Souffles, la vidéo en montre 3 : technique 398 902 → 291 726 pour **290 662** ; coup du Pionnier 11 657 → 6 257 pour **6 172**.
- Lecture de la vidéo corrigée : « DÉGÂTS TOTAUX » comprend les DGT additionnels de Tribbie. Ultime du Pionnier : 81 046 (additionnels tous critiques) pour 80 892. L'écart noté en 1.166.0 n'existait pas.
Résultat (F = 1, 200 combats) : Fiction Kafka 25 646 → 27 021 (26 160-28 093) pour 29 680, Achéron 24 007 → 24 333 (23 542-25 508) pour 27 320, Castorice 19 664 (16 009-22 700) pour 19 640, Achéron de `pfreel2` 27 295 pour 30 120 ; Ombre 3 638 / 3 816, 3 736 / 3 700, 3 681 / 3 752, 2 931 / 2 849, Dimanche 2 499 / 2 368 ; Arbitrage 0 / 5 / 6 cycles pour 2 / 5 / 6 (87 % et 55 % de victoires aux II et III) ; Chaos 1037 0 / 6 / 5 pour 1 / 4 / 6.
- **Ouvert** : mêmes effets d'arrivée pour Anaxa et La Grande Herta ; Fiction d'Achéron et de Kafka encore 9 à 11 % sous leurs records.

### 1.168.0 — Zandar refait, Achéron et Welt corrigés (2026-12-23)
- **Zandar** (Monster_W4_Theoroi_00_Ability.json) : l'ancienne version reposait sur une VIT supposée (90) et ignorait trois effets. Système d'évolution à 170 de VIT, 2 créatures par action ; seconde forme insérée dès 4 unités créées ; Marée noire à −40 % de PV, remplacée à chaque mort ; Solution à 10 morts ; **DGT subis +50 % par changement de forme** ; **Antinomie : l'allié touché agit tout de suite avec son ultime prêt**, contre 50 % de ses PV max. Chaos 1037 étage 11 : 6 → **4 cycles (4-5)** pour 4 en jeu.
- **Achéron** : CRIT +18 % « repris du calage Python » retiré (Izumo était compté deux fois). Bonus d'Âme de tonnerre gardé 3 tours sur tous ses DGT. Bulle du vide (« Le long de la rive ») : malus posé à chaque attaque, donc +1 Rêve flétri par compétence, ATQ normale ou suivi.
- **Exploratrice des abîmes** : palier de 12 % de DGT CRIT à 3 malus (absent) ; doublement pendant 1 tour du porteur, et non pendant l'action seulement.
- **Welt** : talent sur chaque ennemi ralenti touché ; E1 renforcé (40 % du multiplicateur de l'ultime sur les cibles en Apesanteur).
- **Cibles aléatoires** (Welt, Sampo, Asta, Jing Yuan, Le Dahlia, Yunli) : tirées parmi les ennemis présents ; avant, les coups sur un emplacement vide étaient perdus. Cibles adjacentes de Jing Yuan corrigées.
Résultat (F = 1, 200 combats) : Fiction Achéron 24 333 → 25 215 (22 826-26 072) pour 27 320 (maximum 27 909 sur 1 000 combats, avant la refonte de Zandar, absent de ce mode) ; Achéron de `pfreel2` 27 522 pour 30 120. Autres modes inchangés.
- **Ouvert** : VIT des deux unités de Zandar prises telles quelles (BattleEventConfig, `HardLevel` non interprété) ; Kafka en Fiction ; Phaénon ; Arbitrage I.

### 1.169.0 — Cygne noir : les Arcanes s'entretiennent (2026-12-23)
- Fichier Avatar_Advanced_BlackSwan_00_Ability.json : l'écouteur du talent regarde seulement le type « DOT ». Les coups d'**Arcanes** et leurs **éclats sur les voisins** peuvent donc aussi ajouter 1 Arcane (65 % de chances de base) ; le simulateur les excluait. Les éclats sont de vrais DGT sur la durée et déclenchent la zone de Hysilens. L'excédent au-delà de 50 se dissipe aussi après une explosion.
- Relus et conformes : Kafka renforcée (ordre des poses, explosions, suivis, énergie), cône de Hysilens (malus présents posés par le porteur, 6 au plus), zone de Hysilens (1 seul malus).
Résultat (F = 1) : Fiction Kafka 27 021 → 27 368 (26 582-28 415, 200 combats) pour 29 680 ; sur 1 000 combats, maximum 29 731 (avant : 29 669). Arbitrage II : 87 → 95 % de victoires, médiane 6 cycles (5-6) pour 5. Chaos 1037 étage 12 : 5 (4-6) pour 6, inchangé. Chaos 1036 Kafka : 4 (4-5) pour 2, avant 4 (3-5).
- **Ouvert** : la médiane de Kafka en Fiction reste 8 % sous le record.

### 1.170.0 — Cérydra et Phaénon : Coup de main complet (2026-12-23)
- **Coup de main** (MCommon_Windfury, GlobalModifier_Common_Specific.json) : le jeu relance la capacité **entière** après la première et ne retire la Noblesse qu'après les deux. Pour la Fondation de Khaslana (17 frappes), le simulateur ne rejouait que la première frappe et les 16 autres perdaient la Noblesse (DGT CRIT +72 %, PÉN +10 %). La copie de la Fondation utilise les Fléaux restants (0 à 3) ; celle de la compétence normale redonne 2 Flammes divines.
- **Vidi** : +1 charge au premier ultime du décoré (absent jusqu'ici). **Calamité** : 1 charge et 5 d'énergie pour Cérydra, sans copie ; son contre ne donne plus de charge.
Résultat (F = 1, 200 combats) : Ombre Phaénon 3 638 (3 605-3 728) → 3 638 (3 629-3 728) pour 3 816 : la médiane ne bouge pas, le boss tombe aux mêmes tours. Autres modes inchangés ; Chevalier 2 688 (60 combats) pour 2 709.
- **Ouvert** : Phaénon reste 5 % sous le record de l'Ombre et à 8 cycles pour 7 au Chaos 1036 (équipe sans Cérydra). Copie complète à étendre aux autres décorés dont la compétence compte plusieurs frappes.

### 1.171.0 — Ellen et Astra Yao, Pom-Pom complet, bonus d'ATQ additionnés (2026-12-23)
- **Ellen (1514) et Astra Yao (1515)**, collaboration 4.8 : données (`tools/extraire_tbgd.py`, lecture directe des fichiers du jeu), kits complets (`KITS.ellen`, `KITS.requinbou`, `KITS.astrayao`), Connexion n° 0 dans les deux sens, traces, 6 eidolons, techniques, IA d'auto-combat, cônes 23066 « Pas de service les jours de pluie » et 23067 « D'une même lueur ». Fiches `revue/persos/1514.json` et `1515.json`. La trace A2 d'Ellen compte les coéquipiers dont un effet positif est actif sur elle (`DONNEURS_BONUS`, relu dans AvatarStatusConfig).
- **Hérétique vorace 4 pièces** : ATQ +20 % posée par l'ATQ normale pour 2 tours (MRelic_134_Sub), et non plus permanente.
- **Bug du moteur : bonus d'ATQ**. Une vingtaine de bonus (Robin, Bronya, Asta, Tingyun, Huohuo, cônes…) se multipliaient entre eux ; dans le jeu ils s'ajoutent (ATQ de base × (1 + Σ %) + Σ fixes). `hit0` les additionne (`augAtk`).
- **Ombre 3022, nœud 1 : Pom-Pom « Le conducteur martyr »** : Pommy est une vraie unité (VIT 110), Escadron Aurora, Champ de force Aurora (DGT du même type nuls, −75 % au niveau 4), Faiblesse protégée, Puissance du savon, Panaches 3 / 8 / 2.
Résultat (F = 1, 200 combats) : Louve 3 681 → 3 743 pour 3 752 ; Arbitrage III 6 (55 %) → 7 (50 % en 6-7 cycles) pour 6 ; autres modes inchangés.
- **Ouvert** : aucun combat réel d'Ellen ou d'Astra Yao pour comparer ; icônes absentes de StarRailRes ; set 135 « Garde loyale de l'impératrice » sans texte ni valeurs dans les fichiers ; Ombre 3021 (Kafka, « Maîtresse de la domination ») : invocations et partage des DGT à coder.

### 1.172.0 — Refonte du site, 100 combats, saison 4.8 et boss de l'Ombre 3023 (2026-12-24)
Publiée après l'accord du joueur (« je suis ok pour tout ce que tu as fait avant après »).
- **Refonte** : accueil, navigation, page d'un mode, personnages et base ; étages en cristaux (Chaos) et en oiseaux (Fiction) redessinés. Image d'accueil `assets/img/accueil.webp` : dessins officiels uniquement, choisie par le joueur ; elle fond dans le fond après le texte (`--fondu`, `--rampe` dans `style.css`).
- **100 combats** après chaque recherche : minimum, médiane, maximum, répartition, pourcentage de combats au maximum d'étoiles.
- **Recherche** : équipes connues du compte prises en compte, Voie manquante. **Images** : Ellen, Astra Yao, leurs cônes, Roi et fond de l'Arbitrage 12.
- **Arbitrage 12** : Voracité, Esclaffade, surcharges de capacités par saison. Roi 12 : équipe Allégresse 100 % en 0-1 cycle, le joueur l'a fait en 0.
- **Maîtresse de la domination** : invocations, PV liés, faiblesses transmises. **Invincible dévasté** (Ombre 3023, nœud 1) : Armure de guerre, Gloire, Conquis, phase 2 ; six bénédictions de l'Ombre.
- **Immortel crépusculaire** (Ombre 3023, nœud 2) : invocations continues, DGT réels et robustesse à chaque mort, Pouvoir de subsistance, auras des Branches, contre, Indignation, Bras droits et transfert de faiblesses, Coup de corne flamboyant, Siphon du prana. Interrupteur `SANS_XUANLU`. Mesure : `tools/mesure/ombre23.mjs <nœud> [N]`.
- **Énergie** d'Aventurine et du Dahlia corrigée.
Résultat (F = 1, 200 combats, compte du joueur), nœud 2 de l'Ombre 3023 : Louve 999 / Aha 100 % de victoires, 3 802 points ; Hysilens / Kafka 34 % ; Castorice, Achéron, Phaénon arrêtés en phase 2. Aucune référence réelle avant le 28 décembre. Combats réels rejoués (100 combats) : autres modes inchangés, voir `calage.json`.
- **Ouvert** : Super idole (nœud supplémentaire de l'Ombre 3023) : « Battle Boost » à coder ; index de départ des cycles d'invocation de l'Immortel supposés.

### 1.173.0 — Site en anglais, Super idole, énergie d'ultime (2026-12-24)
- **Langues** : anglais par défaut, français au choix, langue liée au compte (`core/langue.js`, `data/en/*.json`). Interface, noms du jeu, notes de version et toutes les fiches de revue.
- **Super idole (Ombre 3023, nœud supplémentaire)** : `idole*` dans `battle.js`, d'après `Monster_W5_Vtuber_00_Ability_IF.json` et `VtuberPart01/02`. 200 combats : équipe Aha 99,5 %, 3 625 points ; les autres équipes du compte perdent l'allié envoyé seul. Aucune référence réelle avant le 28/12.
- **Mort répétée d'un allié** : `coupFatal` ne se rejoue plus sur un allié déjà vaincu.
- **Énergie** : `ModifySPNew` relu pour tous les personnages. `AddValue` et `AddRatio` sont multipliés par la régénération, `FixedAddValue` et `FixedAddMaxSPRatio` ne le sont pas. Corrigés : les 5 points de l'ultime (`energieUlt`, tous les personnages), Bailu E1, Cérydra E1, La Grande Herta A2 (`gainFixe`), Pionnier Destruction A2.
- **Aventurine** (`Avatar_Aventurine_00_Ability.json`) : CRIT recalculé avec la DÉF, Pari acquis si la Mise est là avant l'attaque, « Bingo ! » passe par `avParis`, second bouclier choisi avant la pose (sans bouclier et PV les plus bas, sinon plus petit bouclier). Les probabilités de sa technique ne sont pas dans les fichiers.
- **Hysilens E6** : 80 % + 20 % = 100 % (`Skill03_DOTDamagePercentage`, addition), et non × 1,2.
- **Techniques « au début de chaque vague »** : `techVagues` était lu mais jamais rempli ; Phaénon, Achéron, Feixiao, Luciole (dégâts et robustesse) , Robin (5 énergie), la Louve d'argent Niv. 999 (Butin légendaire) et Himeko • Nova (compétence gratuite) rejouent leur technique à chaque vague (modificateur sur `OnEnterBattle`, `ByCompareWaveCount`). `SANS_TECH_VAGUE` pour comparer. Énergie de la technique de Phaénon : fixe.
- **Ruan Mei A6** recalculée en direct (sa trace d'équipe +20 % et son E4 comptent) ; **Tribbie E1** : les 24 % vont en DGT réels à la cible touchée qui a le plus de PV.
- **Mesure** (`reels.mjs`, 100 combats, F = 1) : Fiction Hysilens / Kafka / Cygne noir / Aventurine 27 537 pour 29 680 (27 305 avant) ; Achéron / Jiaoqiu / Welt / Robin 25 356 (22 954-26 829) pour 27 320 (25 173 avant) ; Arbitrage III gagné à 61 % (46 % avant) ; les autres références inchangées.
- **Non trouvé** : l'énergie de départ à 50 % n'est ni dans les fichiers, ni confirmée sur le web ; vidéo du joueur trop petite pour lire les jauges.

### 1.174.0 — Gel des personnages et insensibilité aux états
- **Gel** : `s.g.gel` était noté mais jamais lu en rencontre. `poserGel` pose l'état sur l'ennemi visé (RÉS aux effets × RÉS propre au contrôle), inflige les DGT de glace à son tour, puis le tour est perdu. Gepard (E2 compris), March 7th (chaque ennemi touché), Yanqing, Micha (cible de chaque frappe), Jingliu (technique, tous).
- **DoT** : Brûlure, Choc et Faille du vent refusés aux ennemis insensibles (`DebuffResist` = 1 : Engeances, Marcheur de l'ombre de l'Incinération…).
- **Louve d'argent Niv. 999** : les 20 % de DGT réels du Butin vont à l'ennemi qui a le plus de PV.
- **Étoile stellaire** : deux lignes HoYoLAB du même étage (normale, `is_tierce`) s'écrasaient ; `fusionnerEtoiles` les réunit, l'id du nœud supplémentaire est ramené au dernier étage, la 4e étoile est aussi lue en tête de réponse ou déduite de l'objectif spécial, et reste après un nouvel import. Réglable à la main. `jeuLu` : trace courte de la réponse dans l'export.
- **Mesure** (`reels.mjs`, 60 combats) : toutes les références du joueur inchangées (aucune ne contient ces personnages).

### 1.175.0 — Malus, effets et états d'IA des ennemis lus dans les fichiers du jeu

- **Malus** (`tools/extraire_malus.py` → `malus` de `capacites.json`) : chance, durée, multiplicateur, cumuls, cible et condition reliés à leur paramètre
  par `ReadInfo`. L'ancienne lecture par position se trompait sur environ la moitié des capacités comparables. Un malus par lanceur (`ReplaceByCaster`).
  « Sang versé » / « Festin destiné » : Faille du vent **ou** Choc (`RandomConfig`), pas les deux.
- **Effets sans DGT** (`tools/extraire_effets.py` → `effets`, `autres`, `dgtLu`) : retards et avances d'action, ATQ, DÉF, VIT, RÉS, DGT infligés ou subis, soins,
  énergie, PC. `effetsJeu` dans `battle.js` les applique ; ceux qui ont une condition non évaluée ne sont pas joués et la fiche reste jaune.
  `autres` liste ce que le lecteur ne traduit pas ; `dgtLu` compare les multiplicateurs du moteur à ceux du fichier.
- **États d'IA** (`tools/extraire_ia_etats.py` → `etats` de `ia.json`) : variables écrites par une compétence, par la Rupture ou à sa fin.
- **Chance de poser un malus** : + 0,8 % par niveau d'ennemi au-dessus de 50 (`HardLevelGroup.StatusProbability`), 50 % au niveau 120.
- **Fiches** (`tools/fiches_exactes.mjs`) : 259 lignes d'IA et 212 capacités passent en « exact », chacune sur contrôle, pas par motif.
- Ordre des outils : `extraire_malus.py`, `extraire_ia_etats.py`, `extraire_effets.py`, `fiches_exactes.mjs`, `index_revue.mjs`.
- Interrupteurs de mesure : `SANS_ETATS_IA`, `SANS_EFFETS_JEU`.

### 1.176.0 — Attaques des ennemis lues frappe par frappe

- `tools/extraire_effets.py --comparer` relit `cible`, `mult`, `adj`, `coups` dans la capacité du jeu quand la lecture est sans ambiguïté ; l'ancienne valeur reste dans `avant`.
  Corrigés : Ordre d'abattage 4 (10 frappes) au lieu de 0,5 ; Sentence de l'orage 8 frappes au hasard ; Rite de la métamorphose 3 ; Champ de force instable et
  Racines enchevêtrées sur une cible ; Chute d'étoile (deux valeurs inversées) ; pertes d'énergie d'équipe ignorées (valeurs négatives).
- `tools/extraire_malus.py` : cumuls ajoutés par application (`aj`), plafond réel (`max`), un jet par frappe (`jets`). Rêve étrange, Indignation, Panache joués.
- Congélation : ne passe que par `malus` ; elle aurait compté deux fois via `effets`.
- `tools/tracer_coups.mjs` : multiplicateurs réellement joués par le moteur, comparés au fichier par `fiches_exactes.mjs` (`LUES=<cache>`).
- Capacités dont la lecture est ambiguë (`HitSplitRatio` partiel, valeur sous condition, bouclier) : non corrigées, fiche jaune.

### 1.177.0 — Attaques d'ennemis soumises à une condition

- `frappes` dans `capacites.json` : `[{sur, v, si}]`, lu par `conditionnels()` de `tools/extraire_effets.py`, joué par `dgtFrappes` / `siDgt` (`battle.js`).
  Une condition que le moteur ne sait pas évaluer laisse la capacité en « ecart » (fiche jaune). Deux branches aux mêmes coups = pas de condition.
- Douleur lancinante (Créature mémorielle, Mémoire du chaos et Fiction) : 3 frappes + 1 par cumul de Brasier obscur (`CUMULS`, 5 au plus, perdus à la Rupture),
  jamais deux de suite sur la même cible. Avant : une seule frappe. La variante « _IF » (301301201) reste à lire (renfort de l'équipe, plafond inconnu).
- Pluie de l'Hiver éternel : gel de 2 cibles au hasard, 1 à 2 alliés ou moins (`nb`). Avant : jet sur toute l'équipe.
- `essai()` des IA : tient compte des variables écrites par les capacités ; Glace tombée du ciel 2 → 40 tours sur 40.

### 1.178.0 — Invocations, changements de phase et Essaim lus dans le jeu

- `tools/extraire_delais_phase.py` → `delaiPhase` dans `ennemis.json` : `SetActionDelay` de la capacité insérée quand les PV d'une phase tombent à 0.
  275 ennemis ; presque toujours 0 (action immédiate), 0,05 pour Bourrasque glaciale de la désillusion, 1 pour le Parieur décadent. Avant : jauge gardée.
- `tools/extraire_invocations.py` et `tools/extraire_appels.py` → `invocVar`, `appels` (`jouerAppels`) : nombre, unité, délai, conditions, `ForceKill`, PV payés.
- Mécaniques codées d'après les fichiers : Phare (8033020), Voleur de flammes (4034010/14), Repos au bord des eaux et Fièvre de la Marée noire, Avant-garde,
  Rockeur, Griffon et ses Archers (4033030), Matriarche (4053020), Enfant du vide (4052020, Ruée), Brasérosaure (3003010 : Accident de cuisine = 30 % de ses PV
  max pour lui, 5 % pour les autres ; avant, 600 % d'ATQ réduits par la DÉF).
- Aiguillon cinglant (8024011/13) : Assaut de l'Essaim (0 DGT avant, faute de paramètres), détonation des DoT, `division()` des juvéniles.
  La Transmission de phéromone n'est posée que par les modèles 8024010 / 8024012 : sans effet ici, donc volontairement non simulée.
- Élégie de l'entomon : 2 cumuls de vulnérabilité par mort (params[1] = `LayerAddWhenStack`, pas une chance) ; Flamme de bougie : un malus par lanceur.
- `extraire_effets.py`, liste `LUS` : effets lus appliqués aussi pour des capacités citées dans le moteur.
- Fiches : 32 lignes de turbulence, 11 d'invocations, une centaine de capacités passées en exact.

### 1.179.0 — comptes filtrés des IA et mécaniques propres d'ennemis (2026-12-24)
- `ia-ennemi.js` / `extraire_ia.py` : les comptes d'unités des IA (« alliés portant tel effet ») évaluent leur filtre ; 29 IA changent.
- `ennemis-propres.js` (nouveau) : registre des mécaniques lues dans `ConfigAbility/Monster` (par fichier d'IA, ou par compétence pour l'IA commune) : Ombre gardienne, Portefoudre, Insatiable vanité, Canonnier, Distorseur, Argenti et ses trois statues (Âme libérée), Chef d'équipe et agents, Canis lupus d'ichor, Poubelle, Brigade des magical girls, Automate scarabée, Chien-bulle ; dans `battle.js` : Rôdeur brûlant, Métamorphe, Alchimiste, Gardien aurumaton.
- Corrosion du Réceptacle d'anéantissement (Destin déclinant) : 60 %.
- Fiches : 1 963 lignes non exactes restantes (1 274 approche, 663 absent, 26 faux). Reste du groupe commun : Comédiologue, Sépulcre, parties de Dimanche, Aventurine et Cocolia.

### 1.180.0 — boss de l'Ombre et élites rejoués d'après leurs fichiers (2026-12-24)
- `ennemis-propres.js` : Juge de l'Oubli et du gouffre, Guide de la putréfaction, Maîtresse de la domination et ses quatre élites (Folie, domination, Révélation), Serpentes volans, Roi Pom-Pom, Conducteur martyr, Yabuli et ses Germes, Météores de feu et de glace, Démon corrodé (charge par Corrosion absorbée), Pégase sélène et Griffon du zénith (Marques d'Oronyx et d'Aquila), Ombre en décomposition, Limogorille.
- Rejeton du théophage, corrigé : la cible suit la menace (et non la plus forte ATQ), il vole 100 % de l'ATQ de base (1 000 au plus), bloque 50 % des PV max et gagne 50 % d'ATQ ; chaque attaque reçue rend un sixième, avec un soin.
- Avant-garde de la fureur divine : la variante de Fiction pure partage aussi ses DGT et sa vulnérabilité.
- RÉS aux contrôles des ennemis : déjà lues dans le jeu, fiches corrigées.
- Mesures (100 combats) : Chaos 1037 0/1, 3/4, 5/6 ; Ombre 3 728/3 816, 3 780/3 700, 3 691/3 752, 2 931/2 849 ; Arbitrage I 1/2 mais 66 % de victoires (97 % avant la relecture de Yabuli), II 6/5 (90 %), III 6/6 (60 %) ; Fiction 40 000 ×3, 27 521/29 680, 25 551/27 320. Chevalier : 2 584 pour 2 709.
- Fiches : 1 526 lignes non exactes restantes (1 116 ennemis, 363 personnages, 24 modes, 23 mécaniques).

### 1.181.0 — personnages relus, barres de robustesse multiples, Projection de la mort et Voleur de flammes (2026-12-24)
- Personnages : 66 fiches relues, 1 468 → 1 677 lignes exactes ; `tools/test_persos.mjs` (18 contrôles) ajouté à `npm test`.
- Barres de robustesse multiples (`StanceCount` → `barresRobustesse`, 36 ennemis) : une barre vidée donne des DGT de Rupture sans briser ; seule la dernière brise. Report de l'excédent d'une barre à la suivante : aucun trouvé dans les fichiers.
- Projection de la mort (Crépuscule, Nuit tombante, Sommeil mortel, Sépulcres), Cauchemar de l'Essaim, Voleur de flammes de l'apocalypse et ses Réceptacles : `ennemis-propres.js`. Khaslana endormi : la transformation s'arrête sans frappe finale (`MAvatar_Phainon_00_Ultra`, drapeau UnOperable) et l'équipe revient.
- Mesures (100 combats) : Chaos 1037 1/1, 3/4, 4/6 ; Ombre 3 734/3 816, 3 577/3 700, 3 697/3 752, 2 952/2 849 ; Arbitrage I 1/2 (66 % de victoires), II 6/5 (94 %), III 6/6 (63 %), Roi 0/0 ; Fiction 40 000 ×3, 27 980/29 680, 25 427/27 320. Chevalier : 2 775 pour 2 709.
- **Écart ouvert : Chaos 1036, nœud supplémentaire, Phaénon 13 cycles (11-15) pour 7** (8 avec une seule barre de robustesse) : les 4 barres du Juge sont prouvées, l'ancienne erreur cachait donc un autre écart. Piste : DGT de Khaslana. Ne pas compenser par un facteur.
- Fiches : 1 180 lignes non exactes restantes (979 ennemis, 154 personnages, 24 modes, 23 mécaniques).

- **2026-12-25** — mesures avec Phaénon et Robin joués à la main (`MAIN=1 node tools/mesure/reels.mjs`, 100 combats, F = 1).
  Seuls les nœuds où ils jouent changent : Ombre 30223 n1 3 744 → 3 793 (réel 3 816), Arbitrage III 7 → 6 cycles
  (réel 6 ; 42 % → 58 % de victoires), Fiction 20284 n2 25 507 → 25 988 (réel 27 320).
  * Chaos 1036, nœud supplémentaire, toujours ouvert : 10 cycles (p10-p90 9-13) pour 7 ; sur 300 combats le minimum est 8,
    donc l'écart n'est pas de la chance. Auto : 15 (13-17).
  * Écarté : attendre les bonus de Dimanche et / ou de Robin avant l'ultime de Phaénon (60 combats par réglage : 10 cycles
    dans tous les cas, non codé). Corrosion : le code suit la règle déjà notée dans `corruption.json`, rien changé.

- **2026-12-25** — palette « Penacony, minuit (sombre) » (`minuit`), choisie par le joueur parmi les six maquettes de mode sombre :
  bouton dans Mon compte → Couleurs du site, « Ivoire et marine » reste la palette par défaut. Image d'accueil détourée
  `assets/img/accueil-nuit.webp`, affichée par la feuille de style seulement avec cette palette.
  Cartes de l'accueil : logo officiel de chaque mode, un seul ennemi par carte. Les décors de la Fiction pure et de l'Arbitrage 12
  contenaient déjà un personnage ; l'Arbitrage montrait Sam (un Cavalier) au lieu du Roi.
  Fiction pure : décor de Belobog fourni par le joueur (`assets/img/decors/belobog.webp`) pour Gepard, Cocolia et Bronya ;
  pour les autres ennemis, bord droit (vide) de l'illustration de la saison.
  Ennemi sur toute la largeur de la carte : les portraits du jeu (188 × 256) s'arrêtent net sur les côtés, la coupe tombe au bord.
- **2026-12-25** — barres de robustesse multiples relues dans `GlobalTaskListTemplate` (`StanceCountDown_*`) : une barre intermédiaire
  n'inflige que les DGT de Rupture, sans état ni retard. La règle de la 1.181.0 est juste ; l'écart de Phaénon (Chaos 1036) vient d'ailleurs.

- **2026-12-25** — version 1.182.0, mise en ligne avec l'accord du joueur (première depuis la 1.173.0) : palette « Penacony, minuit »,
  cartes de l'accueil, réglage « Façon de jouer », technique d'Aventurine, Yabuli, Vestiges du rire. Écart ouvert : Chaos 1036,
  nœud supplémentaire, Phaénon et Robin à la main : 10 cycles (9-13) pour 7.

- **2026-12-25** — après la 1.182.0 (branche) : un ennemi corrompu (Corrosion de la Voracité) revient à la **fin** de l'attaque qui l'abat
  (`GlobalModifier_Common_Gluttony` : LockTargetHP, puis retour à OnAfterBeingAttackedEnd / OnListenAfterAction) ; les coups restants sont perdus.
  Mesures (F = 1) : Chaos 1036, nœud supplémentaire 10 → 11 cycles (10-14, minimum 8 sur 300) pour 7 ; Arbitrage II 5 → 6 (93 → 85 % de victoires) pour 5 ; le reste inchangé.
  Relu et conforme pour le Juge de l'Oubli : 4 barres de 120 (wiki, Toughness/Data), taux de 1,44 (MaxMonsterPhase > 1), Jugement accéléré
  (seulement à la vraie Rupture), −60 par Phasianus. Sans effet sur l'écart : seuil d'ennemis de la Calamité (1 à 9), coup sur bouclier traversant les barres.
  Nombre de phases comparé au `MaxMonsterPhase` du jeu sur 688 ennemis : juste (les membres du Destructeur et de l'Anti-créateur suivent leur boss).
  Les 7 cycles réels ne sont plus dans l'export du compte (ni équipement de l'époque, ni vidéo) : à rejuger avec l'Immortel crépusculaire (3 barres).
  Garde-fou : refuse Chaos 1036 et Fiction 20284 nœud 1 ; doute sur Chaos 1037 étage 12, Ombre 30223 n2, 30224 n2, Arbitrage II, Fiction 20284 n2.

### 1.183.0 : retours du joueur du 2026-12-25
- `style.css` : `.etage-actions .charge { position: static }` retirait l'ancrage de la barre de progression, dont le remplissage couvrait toute la page.
- Recherche (`modes.js`, `calcul.js`) : la note compte un combat perdu comme toute la limite d'AV (`av.juste`) ; les étoiles d'une répartition sont pondérées par les chances de gagner tout l'étage ; la coupure du croisement va jusqu'au dernier objectif de cycles, et non au plus exigeant (Phaénon, 15 à 17 cycles, était noté perdant). Chaos 1037 stellaire de zéro : 85 à 93 % de victoires (38 à 62 % avant), en 55 à 60 s sur 4 cœurs au lieu de 107. Reste : 30 cycles restants hors d'atteinte.
- Corrosion de la Voracité : les PV au retour dépendent du nombre de phases (`MDF_HealHPRatio` : 5e paramètre si `MaxMonsterPhase > 1`), pas du rang. Aucun boss corrompu à une seule phase aujourd'hui : mesures inchangées.
- Barres de PV : comparées à `MaxMonsterPhase` pour les 688 ennemis (`tools/extraire_barres.py`) ; 670 justes, 18 en trop corrigées (Moteur d'antimatière, Mains du désastre et de l'aube, Mythos, Logos, Zandar), sans effet sur les combats actuels.
- Délai de départ : un `InitialDelayRatio` absent vaut 0 (aucun « 0 » écrit sur 666 modèles, 17 sans le champ) ; l'extracteur le lisait 1. Yabuli, Conducteur martyr, Lotus, Phare, Mécanoïde civil, Vestiges du rire et Réveilleurs agissent donc dès leur arrivée. Les combats réels importés ne changent pas (renforts de Fiction : 0,3 ; Conducteur : entrée propre).
- Comparés au jeu pour tous les ennemis, sans écart : rang, barres de robustesse, robustesse, RÉS élémentaires.
- Écarts relus sans trouver d'oubli : DoT de Hysilens / Kafka / Cygne noir (Fiction 20284, facteurs du coup recalculés à la main) ; Phaénon au Chaos 1036 (ATQ, set, cône, deux barres du Juge et retour à 144 % conformes au jeu). Le record de 7 cycles n'a plus de trace.
- Barres de robustesse multiples : une perte forcée (`DamageStance`) passe à la barre suivante. Preuve : le Juge du gouffre perd jusqu'à `SkillP03[6]` = 1 440 d'un coup, pour des barres de 360. Ombre 30223, nœud 2 : 3 648 (3 598-3 684) pour 3 700, avant 3 555. Pour le coup d'un allié, rien ne montre un report : l'excédent reste perdu.
- Chaos 1036 reste ouvert : médiane 11 cycles pour 7. Sans les 4 barres du Juge, la médiane serait 8, mais `StanceCount` = 4 est dans le jeu : ne pas les retirer. Non tranché : contre un bouclier, le Juge s'arrête à 1 sur la barre en cours ou sur le total (essai : médiane 11 dans les deux cas).
- Défaites de l'équipe Aha (Chaos 1037 étage 12, Arbitrage I) : attaques des boss sur toute l'équipe, aucune erreur de règle trouvée.
- Robustesse de tous les personnages du compte (65) comparée à `ShowStanceList` et aux `StanceValue` des capacités : deux arrondis corrigés, Fondation de Phaénon et Visé juste d'Aventurine (10 bruts = 3,33 par rebond, le moteur en comptait 3). Les autres valeurs sont justes (coups fractionnés compris). Contrôle étendu à tous les personnages du moteur : comicompétence de Sparxie 20 / 3 au lieu de 6.
- Énergie de tous les personnages comparée à `SPBase` : depuis le commit 964a58e, la compétence de Qingque donnait 30 d'énergie par pioche (jeu : 0) et celle de Robin • Estivaria 0 (jeu : 30). Les deux lignes étaient échangées.
- Données 4.8 (étiquette `v48` du dépôt du jeu) comparées à `capacites.json` : seul l'Immortel crépusculaire différait. Délais de SkillP01, réinvocations à 0,25 en difficultés 3-4 (SkillEX03 ; 0 était écrit en dur), DGT +10 % au lieu de +20 % (SkillEX04). Ombre 3023, nœud 2, équipe Aha, 200 combats : 98,5 % de victoires (26,5 % avant).
- Contrôles sans autre écart : 4 370 fiches d'ennemis, toutes les compétences ennemies et leurs surcharges, 1 743 constantes lues par les kits pendant les combats, multiplicateurs de tous les coups. Quatre valeurs affichées dans les fiches étaient périmées (Le Dahlia, Mydéi, Saber) ; deux clés partagées à tort séparées (Evanescia, Perle).
- Chaos 1036, relu aussi sans écart : Corrosion de niveau 3 bien posée par `StageInvasionConfig` 30126123, PV du retour, robustesse de Khaslana. Résultat : 9 à 13 cycles, médiane 11, pour 7.
- `modeMain` n'est plus réglable dans la fiche : `centEssais` rejoue l'équipe en auto puis à la main (`rejouerNoeud` `main`), résultat dans `essais.main`. La recherche, elle, choisit toujours en auto.
- `compte.js` `fusionner` : `exEidolon` garde le dernier choix (`exMaj`) ; `jeuLu` n'est plus perdu au rechargement ; `jeuLu.eidolons` note les noms de champs qu'HoYoLAB donne pour Achéron.

- Arbitrage, règles de saison (`ChallengePeakBattle_BaseAbility_0001` à `_0030`, version 4.8), relues une à une :
  - « Sous bonne garde » (saison 1) : la condition cherchait le nom dans les textes, elle n'était jamais vraie ; « Oubli » (saison 12) n'était pas lue.
  - Inversion et Absorption sont posées sur chaque ennemi : l'attaquant paie une fois par ennemi touché ; +10 d'énergie fixe à l'élimination ; une jauge pleine ou vide ne perd rien.
  - Ténacité : bouclier posé avant l'attaque et remplacé, pas ajouté. Diminution : part du maximum d'énergie, pas de l'énergie présente. Affûtage : 1 cumul par PC consommé.
  - Provocation : l'ennemi avance son tour (`SetActionDelay` 0), il ne joue pas un tour de plus. Blocage : vrai Emprisonnement (résistances comprises). Enrager : l'action en cours avance avec la VIT.
  - Fracture : un cumul par attaque, retirée par le soin ou le bouclier d'un autre allié. Brise-élan : −5 à la fin du Moment d'Aha. Écailles rendues à tout le camp quand un boss change de phase. Armure tenace : 1 cumul par barre de robustesse, rendue à chaque phase pour + et ++.
  - Confinement et Affûtage s'appliquent aussi aux mnémesprits ; Confinement et Stabilité s'additionnent (`FatigueRatio`). Les pertes de PV de Bain de sang et de Restes corrompus passent par `lose` (Castorice, Blade, Hyacine).
- Cibles de l'auto-combat : `STAT_AITargetLowerPriority` met un ennemi en dernier (`Global_FactorGroups.json`) : Essaim, Avatar du ciel, « Sous bonne garde », Sombre générale en résonance.
- Tests : chaque règle de saison doit être lue ; un combat par niveau des 12 saisons.
- Dimanche E1 : l'étiquette de DGT 39 (invocation) donne 40 % de DÉF ignorée, comme pour un mnémesprit ; le moteur ne le faisait que pour les mnémesprits. Attaques concernées, lues dans les `AttackData` : Numby, Seigneur-foudre, Fuyuan, Requinbou, Dragon de Dan Heng PT (et ses DGT additionnels).
- Cônes à condition (`EFFETS_RELUS` de `catalogue-cones.js`, `lcRelus` / `lcRelusFin` de `battle.js`) : 21001, 21010, 21053, 21064, 22002, 22006, 23000, 23002, 23003, 23004, 23029, 23036, 23046, 23047, 24000, 24004 relus dans Config/ConfigAbility/Equip (4.8).
- `nbMalus` (ByStatusCount) : liste refaite d'après AvatarStatusConfig (StatusType Debuff), zones comprises. Aucune référence réelle ne bouge de plus de 0,5 % (200 combats).
- `etats-cones.js` : moteur d'états déclaratif des cônes (déclencheur, durée, cumuls, cible), relu dans Config/ConfigAbility/Equip (4.8). Restent `approx` : 21031 et 23026.
- `resEff` du panneau transmise au combat (`malusAllie`) : elle valait 0. Seuils de stat des ensembles et de 23027 relus en combat (`majSeuils`).
- Accueil : `tools/detourer_accueil.py` (détourage de l'image officielle en taille d'origine), `tools/portraits_nets.py` (`assets/img/ennemis-hd`, 376 x 512).
- Vidéos du joueur du 2026-12-25 (Fiction 20284, nœuds 1 et 2) comparées coup par coup : les éclats de DoT sont exacts à 0,04 % près. Corrigés grâce à elles : Envoûtement (`envoutement` recevait un emplacement au lieu d'un ennemi), `PLUS_CIBLE` (critères propres de `ComplexSkillAI`), `CIBLE_ULT` / `cibleUlt` / `finCibleUlt` (cible des ultimes), Hook et Gepard. Reste au nœud 1 : 27 968 pour 29 680, ultimes de Kafka et du Cygne noir prêts à l'arrivée de Gepard dans la vidéo, rarement dans le simulateur.
- Soins (`Battle.heal`) : 1 + bonus du soigneur + soins reçus − réduction, dans un seul multiplicateur (wiki Fandom, page « Healing », lue par extrait de recherche). Arbitrage 12, Cavalier I : 7 cycles et 1 % de victoires → 4 cycles et 75 %, pour 4 cycles sans mort en jeu. Aucun autre nœud réel ne change.
- Fiction 20284 nœud 1 : l'écart restant est du tirage. La barre de PV de Gepard dans la vidéo donne 8 sbires tués et 11,7 % de DGT directs ; les combats simulés à 8 sbires font 29 435 points en moyenne (29 680 en jeu).
- Demandes du joueur du 2026-12-25 ajoutées au but : trouver seul les réponses de l'Excel (sources sûres) ; calculer les équipes les plus fortes et les points maximums de chaque mode ; que la recherche les retrouve à chaque fois en 1 min (1 min 30 au plus).
- Recherche d'équipes (`sim/exploration.js`, `explorerMode`) : modèle persos + paires appris pendant la recherche, socle `data/modes/synergies.json` (`tools/apprendre_synergies.mjs`), répartition par recuit, assemblage exact des équipes jouées, finition exhaustive à un remplaçant et à un échange près. Nombre de combats fixe et graine fixe : même compte, même résultat. Répertoire d'ouvertures : les bonnes équipes connues de chaque étage sont jouées en premier avec les builds du compte. Mesure sur 4 cœurs, 8 étages × 3 tirages : 24 fois sur 24 la meilleure répartition connue (celle des recherches 5 fois plus longues), en 22 à 67 s, 29 à 95 s avec l'équipement et les 100 combats. Étage retiré du répertoire : 6 sur 6 pour Chaos 1038 et les Ombres 3022 et 3023 (celle-ci garde 3024, mêmes ennemis), 0 sur 2 en Fiction 2028 (98,7 % du maximum) : refaire `tools/apprendre_synergies.mjs` à chaque nouvelle saison. Défauts trouvés en chemin : assemblage limité à 45 équipes par nœud (la bonne répartition était jouée puis perdue) ; arrêt anticipé réglé sur des équipes qui se disputent le même perso (Achéron toujours coupée quand Aha domine le nœud), et équipe arrêtée une fois jamais rejouée ; note de la Fiction qui récompensait la vitesse au plafond. 
- Moteur : boucles sur les DoT sans Proxy et comptes gardés par ennemi, environ -12 % de temps par combat à résultats identiques (empreinte vérifiée).
- Excel, points de départ d'Aventurine : cherchés dans l'historique complet du dépôt public (2.6 à 4.8), jamais écrits ; seule une observation en jeu tranchera.
- Phaénon, contre de Calamité : robustesse 10 par frappe unique (AvatarSkillConfig 140809, 1er élément de `ShowStanceList` ; confirmé par Icy Veins et le wiki). `reels.mjs` rejoue aussi les records stellaires.
- Records stellaires pas encore retrouvés : Chaos 1037 (11 cycles réels en tout ; sim 9 au nœud 1, nœud 2 Hysilens / Kafka / Achéron / Gallagher jamais gagné), Ombre 30224 nœud 3 (3 511 réel, 3 135 en auto). Relus sans écart : kit de Phaénon, Nikador et Donateur (PV partagés, Conquis, Puissance des déchus), statues du Chevalier. Le Donateur n'est pas ciblable, `AttackListener` des Conquis n'est jamais posé.
- Phaénon, auto-combat : `STAT_AITargetKeepActionDelay` (boss de l'Ombre en Rupture, Anti-créateur et ses parties) interdit la Calamité (`phRetientCalamite`). Tous les drapeaux STAT_ lus par les IA des alliés sont maintenant pris en compte.
- « À la main », Phaénon + Robin : Phaénon attend le Concerto prêt (`phAttendRobin`), lecture de la consigne du joueur du 2026-12-25 (la transformation met les alliés en Retrait).
  Reste refusé par le garde-fou : Chaos 1037 stellaire (11 cycles réels ; nœud 2 jamais gagné, nœud 1 en 9 cycles à la main). Dans `reels.mjs`, les bornes affichées sont les 10e et 90e centiles, pas le min et le max.
- Comparaison des fichiers de combat entre l'ancien extrait et la 4.8, terminée : les derniers écarts (Pionnier Allégresse, Dimanche E1, Rin, Sam, œil de l'aube) sont des libellés, des cadrages ou des fins de combat d'histoire, sans règle à changer. Chaos 1036, nœud supplémentaire : toujours 11 cycles (9-13) pour 7.

### 1.183.1 : recherche d'équipes, plantage sur les comptes sans répartition compatible
- `exploration.js` : la boucle des variantes lisait `tops[0]` alors qu'aucune répartition sans perso en double n'existait encore. Trouvé avec un compte d'essai (celui du joueur sans ses 13 persos les plus forts). Test ajouté.
- Fiabilité mesurée hors du compte du joueur : pas 100 %. Même compte d'essai, 3 tirages contre une recherche 6 fois plus longue : Fiction 2028, score équivalent ou meilleur à chaque fois ; Chaos 1037 stellaire (aucun tirage ne gagne les 3 nœuds), note 0,220 / 0,207 / 0,161 pour 0,220. À reprendre.

### 1.184.0 : connexion Google, plusieurs comptes sans mélange
- Bouton « Se connecter avec Google » (`boutonsConnexion`), affiché seulement si Google est activé dans Supabase (`fournisseursActifs` lit `/auth/v1/settings`). Le choix du compte Google est toujours demandé (`prompt: select_account`). À faire par le propriétaire : client OAuth Google, puis Client ID et Secret dans Supabase (jamais dans le dépôt).
- `Compte.prendrePour(id, distant)` : la copie locale appartient à un compte Layrical (`srt.compte-proprio`). Un autre compte la remplace au lieu d'être fusionné avec elle ; ce qui n'était pas envoyé est gardé (`srt.compte-attente.<id>`) et rendu à son retour. `NuageSync.envoyer` refuse d'écrire les données d'un autre compte. Tests dans `test_domaine.mjs`, essai au navigateur avec un faux service (3 comptes).

### 1.185.0 : eidolons Ex lus à l'import HoYoLAB
- HoYoLAB (`avatar/info`) les donne dans `ex_ranks` (id, pos, name, icon, desc, is_unlocked), à part de `rank`. Source : [genshin.py 1.7.33](https://github.com/seriaati/genshin.py/releases/tag/v1.7.33), commit fd911e5, 2026-12-01. Enka les donne aussi (`exRankList`, enka.py 2.9.0 ; pas utilisé par le site). La fonction Supabase transmet déjà tout : rien à redéployer.
- `lireEx` (`hoyolab.js`) : valable pour tout perso ; `exJeu` garde nom et texte pour un Ex absent de `ex-eidolons.json`. L'effet en combat d'un nouvel Ex reste à coder perso par perso. Sans `ex_ranks` dans la réponse, le choix à la main est gardé.
- `jeuLu.eidolons` était noté après l'enregistrement, donc absent des exports : noté avant, avec `ex_ranks`. À confirmer sur un vrai import du joueur.
- Fiche : Jing Yuan et Dan Heng • IL affichés « approché » au lieu de « non modélisé » (leur Ex est simulé).

### Extension 1.2.0 (préparée pour le magasin Firefox, pas encore publiée)
- Un site ne peut pas installer une extension : publication sur addons.mozilla.org (Android et PC). Textes et consignes : `extension/PUBLICATION.md`.
- Données déclarées, Firefox 140 / Android 142, textes en anglais et français (`_locales`), fenêtre avec deux boutons, pas de fenêtre privée dans Firefox (règle 6.3 : ne rien garder d'une session privée).
- Corrigé : dans Chrome en navigation privée (ou un conteneur Firefox), l'extension lisait la session HoYoLAB de la fenêtre normale et liait le mauvais compte.

### 1.186.0 : refonte des menus, de l'onglet Personnages et des pages d'options
- Nouveaux écrans : `ui/coque.js` (cadre, feuilles, animations, retour du téléphone), `combats.js`, `personnages.js`, `infos.js`, `ombre.js`, `moncompte.js`, `liaison.js`, `recherche.js` ; styles dans `assets/css/menus.css`. Retirés, car plus importés : `accueil.js`, `salle.js`, `savoir.js`.
- Retour du téléphone : une entrée d'historique par appui (trois au plus), car Chrome saute celles ajoutées sans geste. Feuille, étage, carte, accueil, puis sortie.
- Images des menus agrandies ×2 (`tools/agrandir_images.py`, Real-ESRGAN pour dessins) : « net » pour personnages et ennemis, « fidele » pour les cônes (l'autre modèle redessine les petits visages). Icônes = recadrage de la grande image. Ellen et Astra Yao : images fournies par le joueur, menus seulement. `ennemis-hd` retiré (plus petit que les nouvelles images).
- Noms des ensembles de reliques : 12 noms français alignés sur les fichiers du jeu (`SETS_JEU`) ; les anciens noms restent reconnus par `motif`, donc les comptes enregistrés marchent.
- Corrigé : UID prérempli pour tout le monde, « null » dans les réglages, page étroite sur téléphone, onglet Eidolons décalé.
- Aperçu des liens : balises `og:` et `assets/img/apercu.jpg`.
- Réglages de la recherche, « Guide si meilleur » (demande du joueur) : `guideUtile` (`builds.js`) ne prend le guide que pour les persos nettement moins bien équipés ; panneau « À viser » (stats, pièces, ensembles) ; le même combat est rejoué avec l'équipement actuel pour dire si le build apporte vraiment quelque chose. Un résultat avec un build non possédé n'est plus enregistré comme meilleure recherche.
- Phaénon et Robin, « Auto » ou « À la main » au-dessus du portrait (demande du joueur) : chaque façon de jouer est essayée séparément (100 combats chacune, `combis` de `centEssais`), même s'ils sont dans la même équipe ; `meilleureFacon` (`modes.js`) garde l'auto sans gain net. La fiche du personnage montre les deux résultats et laisse choisir. La recherche rapide joue aussi Phaénon et Robin à la main (seconde passe d'`explorerMode`, qui reprend les combats des équipes sans eux), puis `departager` rejoue 24 combats neufs de chaque finaliste.

- Résultats de recherche gardés dans le navigateur (`srt.recherches`, 8 au plus) : repris après un rechargement seulement si le compte, les réglages et la version du site n'ont pas changé (signature). Bouton « Voir mes équipes » sur l'étage.
- Fiches d'ennemis : noms, textes du jeu, élément et puissance des coups (`capacitesJoueur`) ; règles et données brutes sous « Détails techniques ». « 0 cycle » gardé (terme connu, demande du joueur), avec un « i » qui explique le cycle.
- Portraits d'ennemis : huit fournis par le joueur, 35 autres pris dans les textures du jeu (`monstermiddleicon`, sinon `mostericon`). « Grande main du destin » fournie par le joueur, ouverte et serrée : main droite = 5032020/21 (`CupL`, première place), main gauche = 5032030/31 (`CupR`, dernière place) ; le côté est déduit de la place à l'écran et des pouces.

- 1.186.0, second garde-fou visuel (8,1/10), corrigé : Voie sous chaque Pionnier et recherche dans « Choisir mes équipes » ; « Fermer » toujours visible sous les longues fiches ; variantes d'ennemis nommées par mode, saison et PV ; milliers en anglais (40,000) ; intervalles des statistiques ; portraits plus hauts sur PC ; la page rechargée revient à l'étage ou au résultat.

- 1.186.0, étiquettes et changements conseillés (demande du joueur) : contour du portrait de la couleur de l'étiquette (orange guide, bleu à la main, gris auto), rien pour les autres ; « Guide » seulement si l'équipement est nettement en dessous ; liste des changements par rapport à ce qui est porté. La recherche ne prête plus d'ensembles de reliques que le compte n'a pas (`sansSets`), seulement les cônes possédés, et ne propose un cône que s'il fait gagner quelque chose (`gainNet`). Poétesse du déclin funèbre : son taux CRIT de combat compte dans la comparaison, et la VIT du guide est un maximum.

### 1.187.0 : guides du jeu, et « Guide » seulement s'il fait mieux
- `guides-jeu.js` (généré par `tools/generer_guides_jeu.mjs` depuis `AvatarRelicRecommend` et `AvatarEquipRecommend`) : ensembles, statistiques principales, sous-statistiques et cônes de 101 personnages, utilisés quand il n'y a pas de guide web. Sous-stats du joueur gardées, seules les pièces hors du guide changent. Louve d'argent Niv. 999 reliée à son guide (`AUTRE_CLE`).
- Objectifs chiffrés : le jeu en affiche, mais son serveur les envoie (absents des fichiers). 8 personnages ont ceux d'Icy Veins (`data/reference/guides-objectifs.json`, à relire). Manquent : Pela, Himeko, Tingyun, March 7th (Chasse et Préservation), Serval, Herta, Pionnier Harmonie et Souvenir ; captures du joueur attendues.
- `essaisGuides` (calcul.js) : l'équipe trouvée est rejouée 50 fois avec le build du guide de chaque personnage ; proposé seulement s'il gagne 10 % de victoires, un cycle ou 2 % de points.

### 1.188.0 : deux vidéos du Chaos 1037 (étage 12 stellaire) comparées coup par coup
- Nikador (Chaos et Ombre 3023) : le Donateur est relié au tour SUIVANT quand son compteur vaut 1 (`SetupActionDelayLink`) : phase 1, tours 1, 3, 5… ; phase 2, invocation, rien, Châtiment. Avant, il remplaçait les Conquis à PV pleins et attaquait deux fois trop.
- DGT additionnels de Robin : son ATQ comprend son propre Concerto (`Skill03_AtkUp` vise toute l'équipe, elle comprise), ses DGT les bonus reçus de l'équipe (cône de Dan Heng • PT sous bouclier, Ruan Mei).
- `cdBase` : les bonus de DGT CRIT de Dimanche, Bronya, Hanabi et Nocterna lisent leurs propres DGT CRIT (`CriticalDamageBase`) avec le talent de Robin et l'Ermite des étoiles.
- Cône de Dimanche (Hymne) : l'option `hymne` se perdait dans `passer` (`profils.js`), les 45 % étaient donnés dès le départ ; maintenant 15 % par cumul.
- Phaénon : bonus temporaires (`lcTemp`, technique de Dimanche) figés pendant la transformation ; contre de Calamité = attaque de suivi ET compétence (`Skill21_Insert`), donc +25 % de DGT CRIT avec Robin ; à 1 ou 2 ennemis, tirage au sort entre Calamité et ATQ renforcée (même note dans son IA, les deux vues en jeu).
- Mesures : `calage.json`, dernière entrée de `historique`. Leçon : une coïncidence à 0,01 % (16 % de DÉF ignorée) était fausse ; il a fallu un deuxième coup pour trancher.

### 1.188.1 : Phaénon en auto, ATQ renforcée à 1 ou 2 ennemis
- Les deux choix ont la même note dans l'IA (`Avatar_Phainon_00_ComplexSkillAI`) ; la vidéo du joueur montre 4 ATQ renforcées sur 4 (boss seul ou à deux, en Rupture ou non), et le joueur le confirme. Remplace l'observation du 2026-12-16 et le tirage au sort de la 1.188.0 (`phEgalite`).
- Mémoire du chaos 1037, étage 12 stellaire, nœud 1 : 9 cycles de médiane pour 9 en vrai.
- Même règle « à la main » : Ombre 30223 nœud 1 atteint (3 831 pour 3 816), 30224 nœud 3 3 036 → 3 263 pour 3 511.
- Record stellaire du Chaos à comparer nœud par nœud (6, 5, 0 cycles, écran de fin de la vidéo), pas au total : chaque nœud se rejoue séparément.

### 1.189.0 : guides officiels de HoYoLAB, palier « Avancé »
- Source trouvée par le joueur : outil « Guide stratégique » de HoYoLAB. `tools/recolter_guides_hoyolab.py` lit, sans compte ni cookie, `lineup/recommends` pour 91 personnages (première équipe proposée, celle affichée par défaut) → `data/reference/guides-hoyolab.json` (ensembles, cônes, pièces, sous-statistiques, objectifs des trois paliers).
- Palier utilisé : 3, « Avancé » (demande du joueur) ; `PALIER` dans `tools/generer_guides.mjs`. `GUIDES` a maintenant l'id du jeu pour clé, `GUIDES_ALIAS` relie les clés du site.
- Icy Veins et les fichiers du jeu ne servent plus qu'aux 10 Pionniers, absents de HoYoLAB.
- À relancer à chaque version du jeu : `python3 -I tools/recolter_guides_hoyolab.py`, puis `node tools/generer_guides.mjs`.

### 1.190.0 : deux vidéos de l'étage 10 (Mémoire du chaos 1037, nœud 1)
- Compteur d'IA : `creerIA` et `suivre` (ia-ennemi.js) le mettent à jour avant `unDePlus`. Avant, `ACTIONS_JEU.seul` lisait la valeur de l'ancienne phase (ou rien au premier tour). Projection de la mort : `Skill06` retire `OneMore`, donc Arrivée de la nuit occupe seule le tour.
- Ivresse de Gallagher : les cibles ivres sont comptées avant les DGT ; une cible achevée soigne aussi (`OnAfterBeingAttacked`, +1 566 PV à toute l'équipe dans la vidéo).
- DoT : 1 cycle (94 % des combats) pour 1, 0 défaite sur 200 au lieu de 27. Phaénon à la main : 3 cycles pour 2 (45 combats sur 200 font aussi bien), 4 défaites au lieu de 50. Reste un peu lent.

### 1.191.0 (2026-12-26) — Ombre stellaire nœud 3, comparée image par image à la vidéo du joueur
- Fondation copiée par le Coup de main de Cérydra : pleine puissance, sans Fléau consommé (compteur de la vidéo, 5 fois sur 5). Avant, la copie mangeait les Fléaux restants et frappait moins.
- Fléaux restants gardés d'une transformation à l'autre (7 max). Le champ correspondant est obscurci dans les fichiers : la preuve est la vidéo.
- Calamité : seuls les ennemis sélectionnables agissent (`SetActionDelay 0` sur `AllEnemy`).
- Ultime de Robin : ordre d'action des alliés conservé ; à la main, Dimanche n'est pas attendu s'il peut lancer sa compétence.
- Râle d'agonie (DGT à 10 %) réservé au Guide : il touchait tout allié sauvé d'un coup fatal.
- Résultat : 3 467 (3 119-3 644 du pire au meilleur, 200 combats) pour 3 511, 18,5 % des combats au moins aussi bons, sans multiplicateur. `reels.mjs` affiche maintenant les vrais extrêmes (avant : 80 % des combats) et la part des combats au moins aussi bons. Encore refusé : 3022 stellaire nœud 1 (3 778 au mieux pour 3 849).

### 1.191.1 (2026-12-27) — recherche arrêtée par un tour d'Ica (compte ami A, Chaos 1037 étage 12)
- **Erreur** : « Cannot read properties of undefined (reading 'turn') ». Ica, le mnémesprit de Hyacine, n'a pas de tour (VIT 0 : `AvatarServantConfig` 11409, `SpeedBase` 0, `SpeedInherit` 0), donc pas de fonction `turn`.
- **Cause** : au changement de vague de la Mémoire du chaos, le compteur de chaque unité repart à `10000 / VIT` ; celui d'Ica passait d'infini à 10 000. Avec assez d'avances d'action pour toute l'équipe (cône « Ça n'arrête pas de danser ! »), son tour arrivait et le combat plantait. Un seul combat planté arrêtait toute la recherche.
- **Correction** : compteur d'Ica verrouillé à l'infini à sa création (`hyaIca`), donc pour toutes les remises à zéro et les actions immédiates (le Mécanoïde épéiste avait le même défaut).
- **Vérifié** : deux tests dans `test_persos.mjs`, qui échouent sur la 1.191.0 ; combats tirés au hasard sur les deux comptes secondaires, résultats identiques à la 1.191.0 quand elle ne plantait pas. Aucun changement de calage.

### 1.192.0 (2026-12-27) — recherche stable, Délire, Moze et Robin • Summeretto au changement de vague
- **Instabilité prouvée** (compte ami A, Chaos 1037 étage 12 stellaire, vraie page) : deux recherches de suite donnaient deux répartitions différentes, la première à 0 % de victoires, la seconde à 90 %. La première est enregistrée au compte, change les départs de la suivante, et rien ne les comparait ; la limite de 70 s coupait aussi la recherche.
- **Duel final** (`departager`, `calcul.js`) : les 3 meilleures répartitions en auto, les mêmes et les 3 meilleures à la main, et celles déjà enregistrées sur l'étage (`repartitionsDuCompte` : record en jeu, meilleure simulation) jouent les mêmes combats neufs, 24 puis 72 pour les têtes. Une répartition enregistrée ne cède qu'à une nettement meilleure (0,1 étoile attendue, sinon deux erreurs types). Limite de temps : 120 s.
- **Garde-fou** (agent neuf) : moteur accepté (7 455 combats avec Moze / Robin • Summeretto sans plantage, 600 équipes hors Fiction identiques) ; duel refusé puis corrigé : partie Stellaire seule (`tierce`), records des trois Cavaliers réunis, bénédiction choisie sur 12 combats, toute candidate nettement meilleure. Robin • Summeretto à terre emporte maintenant la Liesse et les Gazouilleurs. Reste : en Fiction pure, si Moze finit la vague pendant son propre tour, ses 30 % sont perdus.
- **Mesuré après** : stellaire, 3 recherches de suite, même répartition à 87-90 % de victoires ; Chaos 12 normal (ami A), Ombre 30224 et Fiction 20284 (ami B), 2 recherches de suite, mêmes équipes.
- **Délire** (`feverFrappe`) : le jeu compte 3 points par cible de toute l'attaque (`Plus2AddOn_Sub`, OnAfterAttack, `SetDynamicValueByAttackTargetCount`) ; les rebonds n'étaient comptés que pour la première frappe.
- **Moze** (`mozeVague`) : `OnWaveMonster` retire `InShadowModifier`, puis « Pointe de dague » avance de 30 % à chaque vague (seulement au début du combat avant). **Robin • Summeretto** : compteur verrouillé pendant la Liesse (`LockActionDelayChange`, `SetEntityActionState false`).
- **Records des comptes secondaires** (F = 1, 200 combats, après correction). Atteints ou dépassés : ami A Fiction 20283 (99 % et 100 %), Chaos 1037 étage 11 en auto (2 cycles, 30 %) ; ami B Chaos 1037 étage 10 (3 cycles, 99 %), Fiction 20283 (100 % et 90 %), 20284 n2 (17 920, 90 %), Ombre 30224 (909, 24 %).
  **Refusés**, réel puis simulé (min-médiane-max) : Fiction 20284 n1 ami A 20 080 / 7 200-9 812-16 540, ami B 17 120 / 7 200-9 308-13 681 (médiane 8 103 avant) ; 20284 n2 ami A 27 040 / 24 010-24 146-25 429 ; Ombre 30223 ami A n1 3 263 / 3 007-3 122-3 218, n2 3 867 / 3 676-3 707-3 750 ; ami B n1 3 399 / 599-2 977-3 278, n2 3 674 / 3 480-3 598-3 642. Cause non trouvée : une vidéo du nœud 1 de la Fiction 20284 est la donnée la plus utile. L'Ombre 30224 du compte ami A (21 points, un seul nœud) ne sert pas de référence.

### 1.192.1 (2026-12-28) — Mise à jour sans clic, Voies du Pionnier et de March 7th

- Version publiée sans les changements du simulateur des 1.193.0 à 1.197.0, encore refusés par le garde-fou (branche `claude/eloquent-ptolemy-4cen1b`).
- **Mise à jour automatique** (`core/maj.js`, `sw.js`) : la page se recharge seule à l'ouverture, onglet caché ou après 60 s de repos ; jamais pendant un calcul, une saisie, un dialogue, ni après une recherche aboutie dans la page.
- **Voies du Pionnier et deux March 7th** (`domain/hoyolab.js`, `ui/liaison.js`) : Voie active relevée à chaque visite, eidolons lus dans les records HoYoLAB, sans doublon Pionnière / Pionnier.

### 1.193.0 (2026-12-27) — guides des Pionniers, avances d'action pendant son propre tour, eidolons des versions renforcées
- **Pionniers** : `guides-objectifs.json` complété (Préservation, Souvenir), panneau de stats tiré du guide pour une Voie jamais importée (`guideSiNonLu`, `builds.js`). Réglage « Le mien » : non proposée ; « Guide si meilleur » : proposée, eidolon 0. Une seule Voie du Pionnier et une seule March 7th par étage (`personneDe`, `groupes.js`, `MultiplePathAvatarConfig`).
- **Avances d'action** : l'attente d'une unité vaut déjà 0 pendant son tour, donc toute avance y était perdue. Le jeu distingue `ReduceActionDelay` (`GlobalTaskListTemplate.json` : retirée du coût du tour en cours) et `ModifyActionDelay` / `SetActionDelay` (perdue). `avanceTour` pour la première : Jingliu, Sushang A6, Saber, March 7th Chasse, Mydei, cône 23067, Cyrène E6, Protection inébranlable (`EX_BeingBreak`, celui qui joue compris). `TurnInsertAction` (Luciole E2, ultime de Rappa) : vrai tour inséré (`supDu`).
- **Versions renforcées** (10 personnages) : eidolons 3 et 5 reliés aux compétences 11pppss (`tools/niveaux_renforces.py`) ; niveaux et valeurs comparés aux fichiers du jeu pour tous les personnages, 0 écart.
- **Robin • Estivaria** : compteurs « une fois par tour » jamais rendus en rencontre (`reTourUnite`), entrain gagné une seule fois par allié et par combat.
- **Rappa A6** absente des DGT de rupture en rencontre ; **Pionnier Préservation E4** posé dès le début ; **Anaxa A4** et **Mydei A6** ne jouent plus si la trace est éteinte.
- **Balayage** de tous les personnages (E0 à E6, 3 traces, 3 modes) : aucun plantage, aucun NaN. Effets restants sans influence dans ce test, normaux : résistances (Herta, Imbibitor Lunae, Yanqing, Yunli, Robin E4), énergie de départ d'Aglaé, taux critique déjà à 100 % (Blade E2), conditions non réunies (Arlan A6, Dan Heng E4, La Herta A4, Himeko • Nova A4).
- **Records refusés de la 1.192.0** : inchangés (200 combats). Cause toujours à trouver.

### 1.194.0 (2026-12-27) — simulateur comparé coup par coup à cinq combats filmés
Vidéos : Fiction 20284 nœud 1 (Anaxa), Ombre 30223 nœuds 1 (Anaxa) et 2 (Castorice), Ombre 3022 nœud 3 (Phaénon), Chaos 1037 nœud 1 (Pionnier Allégresse). F = 1 partout.
- **Castorice** : un Souffle sans ennemi dont les PV peuvent baisser (`ByCheckTargetHPCanBeDamage` : boss entre deux phases, bras du Guide compris) finit le tour du dragon, VIT +100 % un tour. PV payés par le dragon comptés dans la Bulle de désespoir (`MMonster_W4_Pollux_00_IF_Status`, `OnListenHPChange`, TeamLight).
- **Cyrène** : +1 Réminiscence à chaque capacité d'un mnémesprit (`MAvatar_Cyrene_00_Passive_Teamate`, `OnBeforeSkillUse` et `OnInsertAbilityStart`) : chaque Souffle, l'explosion et l'action insérée d'Ica. Avant : une par tour.
- **Guide de la putréfaction** : riposte des bras (600) sur l'attaquant lui-même, après les effets alliés d'après-attaque, jamais sur la technique.
- **Luocha** : soin automatique inséré après l'action en cours. **Échos du cercueil** (`MEquip_23008`) : vraie VIT +12, un tour, mnémesprits compris.
- **Messager du hackerspace** (`MRelic_114_Main`) : ultimes visant des alliés seulement (`ULT_ALLIES`, relevé des `TargetInfo`). **Héros de la chanson triomphale** : VIT +6 % seulement quand le mnémesprit est là.
- **Aha sans équipe Allégresse** : figé à 0 Panache, VIT 94 ; niveau d'Aha selon l'étape ; rire en 10 coups tirés au sort. Érudit : 1re compétence seulement. Ferveur avant les ultimes.
- **Fuofuo** : +1 énergie par soin, 6 dissipations au plus. **Anaxa** : E1 avant le coup, cible de l'auto-combat, Sublimation contre Endurance. **Dimanche** au dernier PC : compétence (tranche le « Non tranché » de la 1.151.0). **Hanya**, **Aglaé** : cible de l'auto-combat. **Rappa A6**. **Pommy** : VIT 132.
- **Import HoYoLAB** : niveaux d'aptitude lus par nœud d'arbre (`COMP_NOEUD`), bonus d'eidolon retirés. Comptes à réimporter. Ensembles : une seule pièce n'a plus d'effet, noms bruts reconnus.
- **Garde-fou indépendant : refusé une première fois**, puis corrigé. (1) Messager du hackerspace posé sans que l'ultime parte (Cyrène, soigneurs, Robin à la main) : posé seulement si l'ultime est lancé. (2) « Aha joue à chaque cycle » perdu dès le premier Panache pour une équipe sans Allégresse (Chaos 1036). (3) Archer compte parmi ceux qui dépensent 2 PC. (4) Plantage de Hoolay quand un coup met fin au duel.
- **Malus de fin de tour** (ancien défaut, trouvé en suivant le balayage du garde-fou en Ombre 3019) : `retirerMalus` lisait deux fois une règle qui décompte ; un malus de 2 tours partait au bout d'un seul sans rendre VIT, DÉF, ATQ ni DGT, et la perte s'accumulait. Corrigé, testé.
- **Mesures** (200 combats, F = 1) ; réel : médiane (minimum-maximum), part des combats au moins aussi bons.
  - ami B, Ombre 30223 : n1 3 399 : 3 346 (860-3 508), 20 % ; n2 3 674 : 3 619 (3 541-3 719), 0,5 %.
  - ami B, Fiction 20284 : n1 17 120 : 14 596 (8 113-20 503), 9 % ; n2 17 920 : 19 993 (14 361-24 055), 79,5 %.
  - ami B, Chaos 1037 étage 10 (60 combats) : 3 cycles : 2 (1-3), 100 %.
  - ami A, Fiction 20284 : n2 27 040 : 25 270 (24 136-27 127), 1 % ; **n1 20 080 : 10 813 (7 200-16 412), 0 %, REFUSÉ**.
  - ami A, Ombre 30223 : **n1 3 263 : 3 174 (3 085-3 258), 0 %, REFUSÉ ; n2 3 867 : 3 813 (3 796-3 859), 0 %, REFUSÉ**.
  - Compte principal, Ombre 3022 nœud 3, Phaénon (60 combats) : 3 511 : 3 452 en auto, 3 458 à la main (maximum 3 542 et 3 530).
- **Ouvert** : les trois nœuds refusés du compte ami A (niveaux d'aptitude supposés, aucune vidéo). Sim au-dessus d'anciens records : Ombre 3022 nœud 3, Hysilens 2 970 pour 2 709 (déjà 2 964 en 1.183.0).

### 1.195.0 (2026-12-27) — neuf vidéos et trois comptes du soir, Louve d'argent, Cyrène, Rupture, cible de l'auto
F = 1 partout. Vidéos : trois Pionniers (Harmonie, Destruction, Préservation), Ombre 30223 (Castorice, Aglaé) et Fiction 20284 (Phaénon, Castorice) du compte ami A.
- **Attaque conjointe** : chaque attaquant compte contre le Champ de force Aurora. Compteur lu à l'écran (Aglaé et la Costumière) : 5 → 7, 11 → 13, 14 → 16. `conjointe` dans `battle.js` (Costumière, Aile du néant, Mem).
- **Louve d'argent Niv. 999** : l'ATQ renforcée s'arrête sans ennemi et reprend dans un tour inséré (`IsStackingSkill11Succession`) ; l'ultime coûte 60 de Score et rend l'excédent (`_tmp_OverflowSP`) ; Braises complétées même en MVP incontestée.
- **E2 de Louve d'argent** (`MAvatar_SilverWolf999_00_Rank02_SumScore`) : compteur posé dès le début du combat et jamais remis à zéro ; tout Score gagné compte, hors MVP et avant le coût de l'ultime ; un tour inséré tous les 120. Un seul `DamagePerformFinish` par ATQ renforcée : ses trois Butins ne sont pas des attaques à part ; un Butin inséré (`Item_Insert`) en est une.
- **DGT répartis entre tous les ennemis** : 5 cibles au plus, comme les autres zones (avant : la cible principale et ses deux voisins). Louve d'argent, Phaénon, Serval (chocs de l'ultime) et les comidégâts partagés.
- **Puissance du savon** (`MCommon_Pam_ElationControl`) : vaut aussi dans un tour inséré ; ses DGT réels (2 % des PV max) visent une cible au hasard parmi celles de l'attaque.
- **Moment d'Aha** : à la fin de chacun, offert ou non, +1 Panache par personnage de l'Allégresse, compté comme un gain (`MBattleEvent_Elation_ListenElationTimeEnd`). Règle des 40 Panache rendue à la fin du tour d'Aha.
- **Cyrène** : premier ultime ouvert à 24 mais payé 12 ; 1 Réminiscence par tour d'Aile du néant (la 1.194.0 en comptait une par Souffle, contredite par la seconde vidéo) ; DGT réels sur la cible touchée. **Hyacine** : talent d'Ica dès la fin de la capacité, soin de technique compté. **Nocterna** : les PV de Nox remplissent la jauge de Castorice.
- **Rupture** : coups suivants d'une attaque portés sur l'ennemi déjà rompu (`_coups`, `tools/extraire_coups.mjs`) ; × 0,9 pour celui qui rompt, × 1 ensuite ; DÉF ignorée (Brigade de fer, Ruan Mei E1…) ; Horloger 4 pièces ; E4 du Pionnier Harmonie.
- **Dimanche** : le Draco spiritus de l'Alter ego compte comme une invocation. **Cible de l'auto** : 96 personnages, capacités renforcées comprises (`_cibles`), égalités tirées au hasard.
- **Reste refusé** : Ombre 30224 stellaire nœud 1 (Louve d'argent / Aha / Fu Xuan / Yao Guang), 3 754 à 3 826 pour 3 860 réels. Vérifiés, ne pas refaire : charge de Pommy (80), charges du Champ de force (16, comidégâts 2), immunités, bénédiction « Chute de la cité des démons », Braises 3110018, coût de l'ultime. Première Rupture à 99 AV : il manque peu de robustesse à 68 AV. Une vidéo de ce nœud trancherait (saison finie le 28/12/2026).
- **Garde-fou du 2026-12-27 : REFUSÉE, non publiée** (trois records jamais atteints sur 200 combats). Pas mesuré : la recherche d'équipes face aux records, les chances d'étoiles.
- **Reste refusé aussi** (200 combats) : Fiction 20284 nœud 1 Funkyll, 29 553 au mieux pour 29 680 (1 sur 500 avant les dernières corrections) ; Chaos 1037 étage 12 stellaire, 12 cycles au mieux avec Phaénon et Robin à la main pour 11 (en auto : 10 au mieux, 2 %).
- Limites hautes, atteintes rarement : Fiction 20284 nœud 2 Funkyll 27 320 (2 %) ; Ombre 30223 nœud 2 ami A 3 867 (0,5 %).

### 1.196.0 (2026-12-27) — Voies relevées toutes seules, Allégresse relue sur vidéo

- **Import des Pionniers et des deux March 7th**, sans action ni redéploiement : `voiesDesRecords` / `completerVoies` (`domain/hoyolab.js`) lisent `rank` et `level` des personnages cités par les records HoYoLAB ; `releverVoie` (`ui/liaison.js`) relit la Voie active à l'ouverture du site et au retour sur l'onglet (30 min au moins entre deux relevés), sans toucher aux autres fiches. Une Voie jamais jouée depuis la liaison et absente des records reste « non lue » (stats du guide). Le calculateur `event/rpgcalc` n'a aucune adresse mondiale documentée : non utilisé.
- **Corrigé** : la Pionnière (identifiants pairs) créait une seconde fiche à côté de la Voie déjà connue (`retrouver`).
- **Vidéo du 2026-12-27, Ombre 30224 stellaire nœud 1** (Louve d'argent 999, Aha, Fu Xuan, Yao Guang) : DGT d'ouverture comparés un à un ; Escadron et Champs de force avant les techniques insérées (`TECH_INSEREE`) ; tout coup `ByElationDamage` est du type « comidégâts », même dans une ATQ normale (`typeDgt`) ; Belle aubaine après le coup final de l'ATQ renforcée ; Butin : 3 Panaches avant les DGT ; tours insérés avant les ultimes prêts ; compteur de l'E2 né avec le MVP.
- **Équipement** : Illustre magical girl (DÉF ignorée par tranche de 5 Panaches), Oracle (première comicompétence), Actrice (allié visé, 3 tours), Au premier écho d'Aha (aura après la première compétence sur un allié).
- **Auto-combat** : la compétence d'Aha vise le porteur de dégâts (`HighWP_DamageCarry`) ; Fu Xuan relance sa compétence au dernier tour de la Matrice.
- **Record 3 860** : 3 combats sur 600 l'approchent assez pour l'écran de fin (3 849 au moins ; 3 860 au mieux), mais aucun dans la série de référence de 200 (3 754 à 3 826) : il reste compté comme non atteint. La médiane reste basse (3 797-3 802) : la Rupture du boss et la seconde série de Champs de force tombent rarement aussi bien que sur la vidéo.
- **Verdict 1.196.0 : REFUSÉE, non publiée** (200 combats par record, trois comptes). Jamais atteints : Ombre 30224 stellaire nœud 1 (3 826 pour 3 860), Fiction 20284 nœud 1 (29 530 pour 29 680), Chaos 1037 étage 12 stellaire à la main (12 cycles pour 11 ; en auto 10, 3 %). Verdict tiré directement des mesures, sans second agent : un record jamais atteint suffit. Pas mesuré : la recherche d'équipes face aux records, les chances d'étoiles.

### 1.197.0 (2026-12-28) — Mise à jour sans clic, chiffres de tous les personnages revérifiés

- **Mise à jour automatique** (`core/maj.js`, `sw.js`, `config.js`) : vérification toutes les 10 minutes ; la page se recharge seule si elle vient de s'ouvrir, si l'onglet est caché ou après 60 s de repos ; jamais pendant un calcul, une saisie ou un dialogue ; pas de boucle (15 min). Le bandeau reste en repli.
- **Personnages contrôlés contre les fichiers du jeu** : stats de base, énergie, élément, Voie et rareté de 101 personnages (0 écart) ; 7 472 lignes de niveaux d'aptitude (0 écart) ; paramètres des fiches (`tools/audit_kits.py`, `data/reference/audit/kits.json`) ; nombres réellement lus par le moteur en combat pour 96 personnages, E0 et E6, trois modes (aucun plantage).
- **Corrigé, niveau d'aptitude ignoré** (eidolons 3 / 5 et niveaux choisis, une cinquantaine de nombres écrits en dur) : Louve d'argent (chances, RÉS, Bugs), Huohuo, Yanqing, Micha, Kafka (détonation), Blade et Blade Mortenax, Jingliu, Yunli, Fu Xuan, Welt, Boothill, Rappa, Gilgamesh, Rin, Ashveil, Dahlia, Evanescia, Perle, Robin • Estivaria, Cyrène, Pionniers Destruction, Préservation et Harmonie, Aventurine Croisette. Compétence de soutien de Himeko • Nova ajoutée à `niveaux-comp.js` (AvatarSkillConfig 151022, relevée par l'E5).
- **Corrigé, l'inverse** : trace A2 d'Aiôn ★ Aha, 20 % fixes (`SkillTreeParam PointB1`), montait à 22 % avec les eidolons.
- **Corrigé, plantage** : zone de Cyrène avec les DGT additionnels de Robin quand la cible a quitté le terrain (La Grande Herta, Yunli, Cyrène, Robin : 5 % des combats d’essai ; introduit par la 1.195.0, jamais en ligne).
- **Repris après le garde-fou** : texte d'une Voie non lue selon que HoYoLAB est lié ou non ; relevé des Voies quand seul un niveau d'aptitude monte, nouvel essai après une panne ; pas de rechargement après une recherche aboutie (résultat perdu sinon) ; versions de base de Kafka (détonation 100 %) et de Louve d'argent (100 % de chances).
- **Test remis à jour** : « dernier PC gardé au dernier tour de Matrice » échouait depuis la 1.196.0 (il lisait l'ancien signal), contrairement à ce qui était noté alors.
- **Mesures** (200 combats, trois comptes) : records inchangés pour l'essentiel, équipes à peu d'eidolons 3 / 5 ; Chaos 1037 étage 12 stellaire désormais atteint aussi à la main (11 au mieux, 3 %). Jamais atteints : Ombre 30224 stellaire nœud 1 (3 826 pour 3 860) et Fiction 20284 nœud 1 (29 530 pour 29 680).
- **Verdict 1.197.0 (2026-12-28) : REFUSÉE pour le réalisme** ; kits et mise à jour automatique acceptés, import accepté après corrections et publié à part en 1.192.1. Restent : Fiction 20284 nœud 1 (29 530 pour 29 680, 29 583 au mieux sur 1 000), Ombre 30224 stellaire nœud 1 (3 826 pour 3 860 ; 0,4 % sur 1 000), recherche d'équipes au Chaos 1037 étage 12 stellaire (12 cycles au mieux pour 11). Aucune étoile obtenue à 0 %. Le simulateur en ligne (1.192.0) manque, lui, 10 records : ces deux nœuds, ce même étage, ami B Ombre 30223 n1 et n2, Fiction 20284 n1, ami A Ombre 30223 n1 et n2, Fiction 20284 n1 et n2.
- **Fiction 20284 nœud 1, versions 1.188.1 à 1.197.0 rejouées** (1 000 combats chacune, deux graines neuves, Délire) : aucune régression, la médiane monte de 27 400 à 27 560. Record 29 680 atteint par 2 combats sur 1 000 en 1.197.0 (30 081 au mieux), aucun en 1.192.0 (29 523). Possible mais trop rare pour la règle des 200 combats : toujours refusé. Une nouvelle vidéo de ce nœud est nécessaire pour savoir si le record est un tirage rare ou un écart du moteur.
- **Recherche d'équipes, Chaos 1037 étage 12 stellaire : le record est atteint** (le « 12 au mieux » venait de 100 combats seulement). Équipes proposées (Cygne noir / Hysilens / Kafka / Luocha, Terrae / Phaénon / Ruan Mei / Dimanche, Aha / Louve d'argent 999 / Tribbie / Yao Guang), 200 combats : 11 à 20 cycles, médiane 14, 1 % en 11 ou moins. Équipes du record : 10 à 90, médiane 17, 2,5 %. Sur 2 000 combats : 0,5 % contre 2,3 % en 11 ou moins, médiane 14 contre 17. À faire confirmer par le garde-fou. Restent refusés les deux nœuds de Fiction 20284 et d'Ombre 30224 stellaire.

### 1.198.0 (2026-12-28) — toutes les Voies en un seul import
- **Source** : calculateur d'amélioration de HoYoLAB (`act.hoyolab.com/sr/event/cultivation-tool`), qui donne chaque Voie séparément, active ou non. `avatar/list` (possédés), `calc/avatar/detail` (cône, aptitudes, traces), `eruditewuu/recommend/relic` (tâche à relancer avec `job_id` : pièces portées `cur_relic`, eidolons `rank`, panneau). Ne jamais appeler `eruditewuu/relic/save_preset` (enregistre une configuration chez le joueur).
- **Extension 1.3.0** : message `calculateur`, trois lectures fixes, session du navigateur, aucune permission nouvelle. La page ne choisit pas l'adresse.
- **Contrôle du compte** (`memeCompte`) : mêmes personnages que le compte lié, à 5 % près, sinon refus.
- **Panneau porté = `current` - `delta`** ; sous-stats `is_preview` (4e ligne annoncée d'une pièce peu montée) ignorées. Vérifié sur sept Voies réelles : chaque statistique du panneau se recalcule à moins de 0,4 point.
- **Superposition** : HoYoLAB ne la donne pas ici. Déduite du panneau quand le cône y affiche une statistique (6 Voies sur 7), sinon gardée de la fiche, sinon S1 signalée. Élévation d'un cône à un palier déduite des PV et de l'ATQ (Ambre 20 non élevé).
- **Vérifié** : vraies réponses du joueur converties ; chaîne site + extension dans Chromium avec un faux HoYoLAB (réussite, panne d'une Voie, déconnecté, autre compte). **Pas encore vérifié** : l'extension 1.3.0 avec une vraie session, Firefox.
- **Comparé à l'import officiel** (export du compte du 2026-12-28) : March 7th Chasse, Pionnier Préservation et Souvenir donnent les mêmes eidolons, superpositions, niveaux et statistiques, à 1 point près (arrondis de `delta`).
- **Garde-fou, premier passage : REFUSÉE** — un compte jouant la Pionnière (identifiants pairs 8002-8010) voyait ses Voies ignorées ; corrigé (`idGroupe` dans `lireVoies`), avec un test et un essai Chromium en identifiants pairs.
- Retiré : fichier parasite `--help` à la racine (sortie de commande ajoutée par erreur).

### 1.199.0 (2026-12-28) — L'Invincible dévasté : Gloire de départ
- **Cause** : la rencontre est créée avant les alliés, donc `nikRazGloire` et le cri d'entrée agissaient sur une équipe vide : 0 Gloire au lieu de 1, aucun DGT du cri. Reportés dans `enc.apresTech`, comme l'Escadron Aurora.
- **Source** : `Monster_W4_Nikadory_00_IF_SkillP01_Insert01_Phase02` (DGT à `AllEnemy`, puis `MMonster_W4_Nikadory_00_IF_Brave`) ; vidéo du joueur du 2026-12-28 (pastille « 1 » sur chaque allié, armure 12, 11, 10, 9, 7, 5, 3, 1, 0). L'armure simulée suit la même suite ; le boss joue à 69 AV, 70 sur la vidéo (avant : 63).
- **Mesures, 200 combats, F = 1** (min / médiane / max, part au moins aussi bonne) : Louve d'argent 999 / Aha / Fu Xuan / Yao Guang réel 3 695 : 3 675 / 3 688 / 3 740, 48,5 % ; avec Gallagher réel 3 685 : 3 622 / 3 723 / 3 738, 70,5 %.
- **Stellaire n1** Achéron / Kafka / Hysilens / Aventurine, réel 2 722 : 1 010 / 2 338 / 2 616, 0 % avec l'équipement du 2026-12-28 ; avec l'ancien équipement de Kafka (`data/compte.json`), 200 combats : 1 068 / 2 537 / 2 730, 1 % : atteint. Le joueur a confirmé que ce record date d'avant le changement.
- **Fiction 20284 n1** (vidéo du 2026-12-28, nouvel équipement) : réel 27 520, sim 27 499 (26 061-28 903, 100 combats), sans changement du moteur.
- **Boucle sans fin corrigée** (déjà dans la 1.198.0) : nœud supplémentaire, `toursInseres` cherchait une cible sur le terrain du dernier acteur ; Louve d'argent, seule sur l'autre terrain, reprenait son ATQ interrompue sans fin. La vérification se fait maintenant de son point de vue. Test ajouté.
- **Stellaire n3** Louve d'argent 999 / Aha / Yao Guang / Luocha, réel 3 802 : 3 591 / 3 688 / 3 762 : jamais atteint à ce stade ; corrigé plus bas (Louve d'argent 999). Pas l'équipement de Luocha : avec l'ancien (VIT 143 au lieu de 134), 1 000 / 1 370 / 3 743.

- **Bilan d'import** : la Voie active arrive de HoYoLAB sans nom de Voie et le bilan la disait « pas lue » (capture du 2026-12-29 : « Préservation » = Pionnier 8003, pas March 7th 1001, bien lue). Comparaison par identifiant (`voiesNonLues`), nom complet affiché.
- **Revue des records rares (2026-12-29, 100 combats, équipement du 28/12 ou ancien Kafka / Cygne noir)**. Jamais atteints : 30234 stellaire nœud 3 (3 762 au mieux pour 3 802), 30224 stellaire nœud 1 (3 826 pour 3 860). Rares : 30234 stellaire nœud 1 (1 %), Fiction 20284 nœud 2 (4 %) et nœud 1 (10 %), 30234 stellaire nœud 2 Phaénon en auto (10 % ; 25 % à la main). Le reste est atteint dans 20 % des combats ou plus ; Chaos 1037 étage 12 stellaire (total 11) non refait sur 200 combats.
- **Écarté, ne pas refaire** : Colère alpine et Félicité rayonnante conformes (`StrongChallengeEX_Talent_StageAbility_084` / `_089`) ; Corrosion de la Voracité prévue au nœud supplémentaire (StageInvasionConfig 420614) ; comicompétence d'Aha juste (253 320 et 337 298 pour 259 777 et 332 730 sur la vidéo ; le journal n'affiche pas ses DGT réels) ; fiches de revue d'Achéron, Kafka, Hysilens, Aventurine, Aha, Louve d'argent, Yao Guang et Luocha sans point « approché ». Seul point approché du boss : qui est envoyé sur le terrain secondaire. Il faut une vidéo pour les nœuds 1 et 3 stellaires.
- **Piste, cônes 4★ possédés** : `avatar/recommend` du calculateur rend `equipment.own_recommend_equips` (cônes conseillés possédés) avec la session du joueur ; les 273 équipes publiques citent 64 des 74 cônes 4★. Superposition non donnée. Vérifié avec le vrai compte (2026-12-29) : pour 1224 et l'équipe 66dd7de8a912184a68242b4c, conseillés 23016, 24001, 21010 et rendus 24001, 21010, les deux seuls possédés. `/equipment/list` connecté ne sert à rien : catalogue, tous les cônes au niveau 1.

- **Louve d'argent 999, trois erreurs** trouvées en suivant la vidéo du record 3 849 (Ombre 3022, 30224 stellaire nœud 1) compteur par compteur :
  - *Boss qui change de phase pendant sa série* : les tirs restants étaient perdus. Le jeu (`Skill11_ItemDamagePerformfinish` : `AllEnemy` sans `MCommon_LockHPThresholdReached_Mark`) interrompt l'attaque et la reprend dans un tour inséré, qui est une nouvelle attaque (`DamagePerformFinish` déjà joué). `cleAction` distingue les tours insérés, sinon la reprise se croyait dans la même action et tournait sans fin.
  - *Butins* : tirage pondéré (`SilverWolf999_00_RollItemIndex`), non uniforme : `swTirage`. Biz'haricot à la technique et au premier tirage.
  - *Pommy* : frappes insérées après les tours insérés, avant l'ultime suivant (`pamApres` dans `toursInseres`).
- **Mesures, F = 1** : 30224 stellaire n1, réels 3 849 et 3 860 : 3 796 / 3 809 / 3 860 (400 combats ; 3 860 atteint une fois : rare) ; la graine 21 finit à 151 AV et 3 849 points, comme la vidéo. 30234 stellaire n3, réel 3 802 : 3 594 / 3 710 / 3 814, 4 à 6,5 % (jamais atteint avant). Tous les records rejoués sur 200 combats : tous atteints. Les plus rares : 3 860 (0,3 %), 2 722 (1 %, Achéron / Kafka / Hysilens / Aventurine, sans vidéo), Fiction 20284 n2 (3 % en auto, 7,5 % Robin à la main), Chaos 1037 ét. 12 stellaire (4 % en auto, 8 % à la main).
- **Achéron n'est pas sous-estimée en général** : 30233 n2, réel 3 453 atteint dans 77 % des combats.
- **Import du sac** : `conesDuScanner` (voeux.js) lit le `light_cones` de HSR-Scanner (identifiants du jeu, superposition), additif par `fusionnerCones`. HoYoLAB ne donne pas le sac. Essayé avec le fichier d'exemple de HSR-Scanner, pas avec un vrai sac.

- **Garde-fou 1.199.0 : REFUSÉE, non publiée** (agent indépendant). Un seul motif : 30224 stellaire n1, réel 3 860, absent de la série standard de 200 combats (max 3 849) ; 10 combats sur 2 000 l'atteignent (0,5 %). Tous les autres records sont atteints. Diff et cinq suites de tests sans anomalie. Non vérifié : recherche d'équipes face aux records, chances d'étoiles.
- **Même nœud, Score de Louve d'argent comparé à la vidéo du 3 849** : 62, 65, 105, 143, 146, 149, puis 239 à 58 AV (119 pour l'E2), identiques à la graine 21. Sur 60 combats : Rupture à 58 AV dans 42 (3 821 au mieux), à 91 AV comme sur la vidéo dans 7 (3 849 pour 5 d'entre eux). La bascule tient au seuil de 240 de Score (239 ou 241 selon les Butins). Piste restante : le déroulement après une Rupture à 58 AV, jamais vu en vidéo.

### 1.200.0 — Pages des modes animées d'après le jeu (2026-12-29)
- D'après la vidéo du joueur (écrans des quatre modes) : `assets/js/ui/effets.js` dessine sur un canevas les particules de chaque mode (éclats, plumes, braises, pluie, rayons), l'éclair en étoile et la salve d'arrivée. Rejoué quand on active Stellaire ou Désespérance.
- Arrivée des étages propre au mode (`ENTREES` dans `combats.js`), fond qui dérive, figures animées en décalé, cercle sur l'étage choisi (`menus.css`). Cristaux violets au Chaos, bleus pour Xianzhou et Belobog, comme dans le jeu.
- Rien ne bouge si l'appareil demande moins d'animations ; le canevas s'arrête dès qu'on quitte la page. Aucun changement du simulateur.

### 1.201.0 (2026-12-29) — arbre des traces officiel, vrais éclats, résultats refaits
- **Traces** : `data/reference/arbres-forme.json` reprend les coordonnées et les lignes du composant « GtTraceGraph » du calculateur d'amélioration de HoYoLAB (carré de 690) : une forme par Voie, une pour Aha (1511). Les points des 101 personnages correspondent (numéro et type). L'ancienne disposition calculée est retirée.
- **Eidolons** : `tools/extraire_eidolons_recents.py` (static.nanoka.cc, textures du jeu) ajoute les éclats de 1503, 1508 à 1515, l'emblème (`_7`) et l'illustration (`_ex`) des Ex 1204, 1213, 1308 ; assemblage comparé à des captures en jeu (u7buy.com). Ordre 1 2 3 / 6 5 4 et place de l'Ex donnés par le joueur. Texte de l'eidolon 2 d'Aha : renvoi `series_ref_skill_desc` remplacé par les textes de niveau 2 du jeu.
- **Résultats** : meilleur score (et part des combats qui l'atteignent), étoiles possibles (et chances), moyenne réelle. En cycles, la moyenne ne compte que les combats gagnés. Statistiques en lignes comptées sur 100 combats (présentation en fréquences, plus sûre pour le grand public : Fernandes et al., CHI 2018, idl.uw.edu/papers/uncertainty-bus).
- **Nouveautés** : la palette Ivoire imposait un texte clair sur le papier (contraste 1,2) ; règle corrigée, 8,5 au minimum dans les six palettes.
- **Trouvé par le garde-fou** : les boutons 0 à 6 des eidolons ouvraient « Son kit simulé » (même attribut `data-rk`, depuis le 26/12) ; ils enregistrent de nouveau.
- **Extension** : publiée sur addons.mozilla.org ; sur Firefox le site y renvoie.

### 1.201.1 (2026-12-29) — boutons + et − des compétences
- `liaison.js` captait `data-lv` (niveau des compétences) avant `personnages.js` : attribut renommé `data-lverif`. Trouvé par le garde-fou.

### 1.201.2 (2026-12-29) — eidolon 6 plus bas
- Quand le personnage a un Ex, l'eidolon 6 descend de 20 px : l'emblème le couvre moins (demande du joueur, captures à l'appui).
- Contour de sélection (`--bord`, quatre `drop-shadow`) à la forme de l'éclat, de la relique ou de l'ensemble ; plus de flash carré d'Android au toucher.
- **Éclats d'eidolons sans voile** : 13 images avaient un voile presque transparent hors de l'éclat, que le contour rendait blanc (rectangle derrière Kafka 6, Hysilens 6…) ; effacé dans les fichiers. `1209_1.webp` (Yanqing 1) était vide, repris de la même source que les autres.

### 1.202.0 (2026-12-29) — suivis, ultimes et attaques comptés comme dans le jeu
Source : vidéo du joueur du 2026-12-29 (Ombre 30234 stellaire nœud 1, Achéron / Kafka / Hysilens / Aventurine, 2 689 en réalité : le 2 722 de l'écran final est l'ancien record, voir 1.203.0), lue action par action, et fichiers du jeu.
- **Début du combat** : les suivis déclenchés par les techniques attendent « Début du combat » (`capProf` autour d'`appliquerTechniques`). La technique n'entame pas l'Armure de Nikador.
- **Tour ennemi** : suivis et ultimes s'insèrent après chaque action ennemie (`dansTourEnnemi`), avant la fin de son tour ; ni Ferveur ni tour supplémentaire allié à ce moment.
- **Une capacité = un identifiant** : `nouvelleCapa()` à chaque tour, ultime et suivi inséré. Avant, l'attaque Ex et l'ultime d'Achéron dans la même action comptaient pour une seule attaque (Armures, suivi de Kafka).
- **Aventurine** : la riposte est mise en file et vaut une attaque, comptée au dernier rebond (`OnAfterAttack`) ; elle relance Kafka et Hysilens. L'attaque Ex d'Achéron (AttackType Insert) compte pour « Bingo ! ».
- **Achéron Ex** (`MAvatar_Acheron_00_ExRank01_Listener`) : Étreinte vérifiée quand la cible est touchée, une seule attaque en attente, relancée à la vague suivante s'il n'y a plus d'ennemi. L'ancien appel imbriqué donnait 2 Rêves flétris par attaque Ex et 1 de trop par suivi de Kafka (règle du jeu : 1 par capacité).
- **Qingque E4** (`Rank04_ATK`, `TurnInsertAbility`) : attaque à part. Vérifiés justes : attaques conjointes de Rin et de Gilgamesh.
- **Contrôlé sur la vidéo** : PV du boss et des Conquis, cumuls d'Armure, dégâts d'un suivi de Kafka en Rupture (215 273 réels, 213 242 simulés), ultimes de Kafka à 63 / 176 / 302 AV (63 / 177 / 303 simulés).
- **Mesures** (F = 1, 200 combats, équipement du 28/12 ; ancien Kafka pour la Fiction 20284 n1) : 30234 stellaire n1 2 602 (1 189-2 742) pour 2 722, 2 % (médiane 2 337 avant) ; Fiction 20284 n1 15,5 % ; Chaos 1037-12 stellaire 10 au mieux pour 11 (2,5 % ; à la main 1,5 %). Un seul record absent des 200 combats : 3 860 (30224 stellaire n1), 7 sur 2 000.
- **Reste ouvert** : 3 860 ; Hysilens / Kafka / Achéron / Gallagher au Chaos 12 stellaire perdent 35 % des combats (16 % avant, grâce aux Rêves en trop). Dégâts sur la durée d'Hysilens 3,6 % trop bas dans la 2e Rupture (12 829 réels, 12 381), cause non trouvée.
- Essai de tous les personnages : 27 734 combats au hasard, 96 kits, quatre modes, aucun plantage. Comptes des amis A et B non rejoués (absents de la session).

### 1.203.0 (2026-12-29) — vrais scores des vidéos, équipe d'Aha au coup près, règles officielles, équipe à risque

- **L'écran « Défi terminé » montre le meilleur score enregistré, pas celui du combat.** Vrais scores, lus sur l'AV restante à la mort du boss (Ombre) ou le compteur de points (Fiction) : vidéo du 30224 stellaire n1 = **3 849** (3 860 déjà enregistré avant) ; 30234 avec Louve / Aha / Fu Xuan / Yao Guang = **3 695** ; 30234 stellaire n1 du 29/12 = **2 689** (689 AV), et non 2 722 comme écrit en 1.202.0 ; Fiction 20284 n1 = 27 520.
- Ces combats ordinaires se placent bien dans la répartition simulée (200 combats, F = 1) : 3 849 ou mieux 8 % (1 000 combats) ; 3 695 est le résultat le plus fréquent (3 626-3 733) ; 2 689 ou mieux environ 12 % ; 27 520 pour une médiane de 27 900 (équipement actuel).
- **Corrections** (vidéo du 2026-12-27 et fichiers du jeu) : comidégâts d'Aha hors du Moment d'Aha au Banger absolu ; coup de la trace A2 infligé par l'Émanateur (OverrideAttacker) ; ordre des ultimes Aha, Yao Guang, Fu Xuan, et reprise au plus prioritaire dès qu'une jauge change ; charge de Pommy limitée à 200 (MaxSP) ; Belle aubaine parmi les ennemis encore en vie (GetAliveOnly).
- **Règles officielles** des 101 personnages dans `docs/regles/` (`tools/extraire_regles.py`), rangées dans graphify. Chaque valeur des textes a été cherchée dans le code du personnage : aucun oubli trouvé. Ce contrôle prouve la présence des valeurs, pas leur bon usage. Relus en entier, texte contre code : Achéron, Jiaoqiu, Welt, Robin, Kafka, Hysilens, Aventurine, Cygne noir, Fu Xuan, Yao Guang.
- **Équipe à risque** (`equipesARisque`, `calcul.js`) : la recherche classe sur les étoiles et la moyenne ; une équipe au record plus haut mais moins sûre est maintenant montrée dans les statistiques. En auto seulement, avec l'équipement actuel.
- **Mesures** (200 combats, F = 1) : tous les records comparables sont atteints. Rares : 3 860 0,5 % ; Fiction 20284 n1 0,5 % (équipement actuel), 16 % (ancien, celui du record) ; 2 722 2 % ; Fiction 20284 n2 2,5 %, 4,5 % à la main ; 3 802 7,5 %. 30223 n1 (Phaénon) seulement à la main : 54,5 %.
- **Piste du 3 860** : le joueur pense l'avoir fait avec Jiaoqiu et son cône signature, sans soigneur ; HoYoLAB donne Fu Xuan. Jiaoqiu à la place de Fu Xuan : 7 à 10 % de victoires, 2 à 6 combats sur 200 à 3 860 ou plus. Non tranché.
- **Reste ouvert** : dégâts sur la durée d'Hysilens 3,6 % trop bas en 2e Rupture ; Chaos 12 stellaire nœud 2, 65 % de victoires.

### 1.204.0 — Arrivée des personnages à l'import, images nettes, Voies lues ensemble (2026-12-29)
- **Import** : `assets/js/ui/arrivee.js` (`<dialog>` plein écran). Les personnages reçus tombent et se rangent ; les Voies en attente ont leur place en pointillés et tombent quand HoYoLAB les rend, avec des chiffres du compte en attendant. « Passer » ferme sans arrêter l'import ; rien n'est joué avec « moins d'animations ». Pas de cartes retournées (retirées à la demande du joueur).
- **Voies** : `lireVoies` lance toutes les analyses en même temps (chacune a son `job_id`, et `enAvatar` refuse une réponse d'un autre personnage) ; celles qui échouent sont redemandées une par une. Même résultat que la lecture une par une avec les réponses enregistrées du joueur ; pas encore essayé sur le vrai HoYoLAB.
- **Voies par le serveur** (`calculateur` de `clever-function`) et essai admin « profil public » : en ligne côté site, sans effet tant que la fonction Supabase n'est pas redéployée.
- **Images floues, cause** : les copies locales étaient réduites sous leur taille d'affichage (reliques 96 px pour 157 affichés, Voies 64 pour 279, icônes des modes 160). Reliques et icônes des modes agrandies avec `tools/agrandir_images.py` (« net ») depuis les originaux, décors en 2 400 px (« fidele »), Voies / éléments / compétences reprises des originaux ; portraits 1514 et 1515, cônes 23066 et 23067, ennemi 5035010 ajoutés à la liste.
- **Écran de chargement** (demande du joueur) : Pom-Pom (icône du jeu `UI_Message_Contacts_Pam`, agrandie) et un train dessiné en SVG, dans `index.html` pour s'afficher avant les styles et les scripts ; `ui/chargement.js` le fait partir quand les images visibles de la page sont prêtes, le CSS l'efface au plus tard après 2,5 s. Ensuite `enArrierePlan` prend d'avance icônes, vignettes, cônes et fonds, quatre à la fois ; `suspendre` abandonne tout à chaque changement de page et reprend 1,5 s après. Mesuré à 1,6 Mbit/s : parti à 2,9 s.
- **Équipe à risque** (remarques du garde-fou) : équipes jouables ensemble, graines neuves (5000 et plus), étape affichée, échec sans conséquence.
- **Règles « approche »** : 8, à lire en jeu : départ d'Aventurine du Stratagème en phase 1 (joué à 8, déduit de gamersky.com/handbook/202409/1817522.shtml : 88 points au plus, moins 80 de dés), puissance de combat (tirage de Hoolay 2034014, Malédiction 2035012, « À vos micros ! » 5014010), facteur de la Marée noire (4015011, non nul d'après le texte), premier rang de la suite d'« Aux cieux nous demeurons » (2024016), dé gardé en auto (801503006).

### 1.205.0 — Import : personnages nouveaux ou mis à jour (2026-12-29)
- `changement(avant, p)` (`domain/arrivee.js`) compare la fiche d'avant l'import à celle reçue : niveau, eidolon, cône, reliques (0,3 d'écart toléré, les deux sources HoYoLAB n'arrondissent pas pareil), traces. Rien au premier import ni pour une Voie jamais lue. Pastilles dans `ui/arrivee.js`, détail en fin d'import (`bilanChangements`, `ui/liaison.js`).
- `enTrop` (`domain/arrivee.js`) : fiches ajoutées à la main (`source: manuel`) absentes de la réponse HoYoLAB (elle contient tous les personnages possédés), hors Pionnier et March 7th. Juste après la chute des icônes, une carte se retourne pour chacune et demande « Le garde-t-on ? » (demande du joueur) ; gardé = `garde: true`, plus redemandé ; suppression annulable ; « Passer » reporte la question au prochain import.
- Garde-fou de la 1.204.0 (refusée) : lecture d'un autre UID réservée à l'admin dans `clever-function` (elle ne l'était que sur le site) ; train immobile avec « moins d'animations ». 1.204.0 et 1.205.0 publiées ensemble.

### 1.205.1 (2026-12-29)
Nouvelle icône choisie par le joueur : astrolabe redessiné en vectoriel, version simplifiée (sans cadran) pour les petites tailles. Site (`favicon.svg`, `apple-touch-icon.png`) et extension 1.3.0 (paquets reconstruits, addons-linter : 0 erreur). Aucun changement de code.

### 1.206.0 (2026-12-29)
Fluidité, solutions discutées avec le garde-fou :
- `simulerMode` ne recopie plus DATA (fichiers de combat, jamais modifiés) ; seul le reste passe par la copie JSON.
- `confier` (calcul.js) : DATA part une seule fois vers chaque worker, sous sa forme d'origine, sans recopie (Blob, `TEXTES`, rempli par `recherche.js`), et le worker le garde pour toutes ses tâches.
- `.gri button` en `content-visibility:auto` : les cartes hors de l'écran ne sont dessinées qu'en approchant.
- `effets.js` : l'effet démarre deux images après l'affichage de la page.
- Mesuré (téléphone ralenti 4 fois) : blocage au lancement d'une recherche d'environ 950 ms à environ 200 ms ; l'ouverture d'un étage ne change pas. Même recherche avant et après, temps neutralisé et données verrouillées en écriture : résultats identiques (Ombre et Chaos, 15 personnages).
- Infos du jeu : même hauteur d'image pour tous les ennemis (une image carrée sur 207).
- Écartés : cœurs - 1 pendant la recherche (étapes limitées en temps, les résultats changeraient), particules pré-dessinées.
- Voies : le calculateur HoYoLAB a sa propre session, créée quand sa page « Améliorations recommandées » s'ouvre dans le navigateur (confirmé par le joueur dans Firefox, sans autre connexion). Sans elle, le site donne le lien au lieu de « connecte-toi ». Piste : l'ouvrir depuis l'extension (1.3.1).
- Voies par le serveur retirées du site : le calculateur HoYoLAB répond « non connecté » avec ltuid_v2 et ltoken_v2 (essai réel du joueur, 2026-12-29). L'action `calculateur` reste dans la fonction Supabase, inutilisée. Profil public d'un autre joueur : 8 personnages, sans stats ni traces ; les scores des modes sont lisibles.

### 1.208.0 (2026-12-29)
Choix de l'auto-combat, sans les fonds de personnages (la 1.207.0, sur `claude/dazzling-sagan-2wqhvk`, n'est pas publiée) :
- `puissanceIA` (battle.js) : VIT/100 × ATQ × (1 + TC × DC), source wiki Auto-Battle, note 1. Remplace la puissance égale et l'ordre écrit à la main dans `tirePorteur` (Hoolay 20018, 20029, Super idole 20040), `sundayTarget`, `bronyaCible`, `perleCanon`.
- Records rejoués avant et après, en auto et `MAIN=1` (200 combats) : aucun ne recule. Chaos 1037 dernier étage Stellaire 18 → 15 cycles (réel 11 ; 3 %), l'autre record du même étage 5 → 4 (réel 6) ; Ombre 3023 nœud 3, 3 710 → 3 753 (réel 3 802 ; 7,5 → 10 %).
- 3 816 (Phaénon, Robin) : hors d'atteinte en auto (3 808 au plus), normal à la main, comme il est joué (3 831 ; 54,5 %).
- Toujours rares : 3 860 et 29 680 (0,5 %), 2 722 (2 %), 27 320 (2,5 %), Chaos 11 cycles (3 %).
- Fiches Hoolay, Karma, Super idole et soutiens corrigées. Karma vise un allié SANS étiquette DamageCarry (événement 20023), déjà joué ainsi. Reste approché : valeur de départ de l'étiquette.
- Fiche « Points » du Parieur décadent : vérifiée (8 et 9 points de départ, wiki Daring_Diceroller) ; rien à changer dans le moteur.
- Import HoYoLAB (`performances.js`, `cyclesLus`) : `Number(round_num) || null` effaçait les records en 0 cycle. Un étage passé sans être joué (aucune équipe) reste sans cycles.
- Second compte de référence rejoué (200 combats) : aucun score lu hors d'atteinte ; rares : Chaos 1037 étage 12 en 10 cycles (1 % en auto, 5 % à la main), Arbitrage 11 III Castorice en 5 cycles (0,5 %). Ce joueur joue à la main. Chaos 1037 étages 10 et 11 : cycles non confirmés, à ne pas utiliser comme référence.
- Tests ajoutés : Achéron Ex, ultimes au tour de l'ennemi, Qingque E4, plafond de Pommy, équipes risquées, tirage de l'auto-combat.
- **Cônes partagés entre équipes** (`finirMode`) : le premier garde-fou a refusé la version parce que la recherche du Chaos 12 stellaire retirait son cône à Robin pour un point de mieux chez Ruan Mei. Une équipe moins bonne qu'avec son équipement porté le reprend, on recommence tant qu'un cône se libère, et l'étage entier n'est jamais moins bon qu'avec les cônes portés. Médiane 16 → 14 cycles.
- Combat sans fin : une barre de vie rendue (Voracité, changement de phase) restait intouchable pendant toute la chaîne de suivis (Achéron / Herta / Jade / Tribbie). `cleAttaque` : seul le reste de l'attaque est perdu, le suivi suivant touche.
- « Approche » levées avec les fichiers : Luciole, DGT subis linéaires de 100 % à 20 % des PV ; Fuofuo E4, soins × part de PV manquants ; Immortel, suite des Branches (index 1 posé au passage en phase 2) ; Feixiao, un délai SkillEX06 par membre (déjà joué) ; Pollux, fin de jauge insérée après l'action, blocage déjà joué ; tous les cônes et panoplies (plus aucun `approx`).
- Panoplies : Chevalier du palais de la pureté 4p (bouclier +20 %), Sigonia (DGT CRIT +4 % par ennemi vaincu par l'équipe, 10 fois), Épicentre du cosmos (DGT CRIT +12 % à tous à la première mort) n'étaient pas joués.
- Cônes : Lumières nocturnes suit le même cycle sur tout porteur ; Retour aux ténèbres dissipe tout bonus dissipable après un vrai coup critique.
- Explosion d'ennemi qui rompt un ennemi : l'auteur est le mort (TriggerStanceCountDown_Monster), à son niveau, pas le dernier attaquant de l'équipe.
- Erreur trouvée : Yabuli et Asat Pramad invoquaient une unité de plus à chaque tour du boss, en double de leur unité d'invocation (`invocTour`, retiré).
- Restent « approche », preuve absente de tous les fichiers publics lus : valeur de l'étiquette DamageCarry de chaque personnage (vidée dans les extractions de 2024 à 2026 ; les seuils 1, 10, 50, 100 et 300 des IA montrent qu'elle change d'un personnage à l'autre) ; Karma, choix entre deux alliés sans étiquette ; Immortel, départ de la suite Balistaire / Soldat mara ; Marée noire, MDF_DamageRatio ; dé d'Asat Pramad en auto (poids le plus haut ou tirage) ; Dimanche et Bronya à 1 PC avec Dan Heng Imbibitor Lunae ou Archer (MaxTeamBPCost).

### Extension 1.3.1 (publiée sur Firefox et Edge, dit par le joueur le 2026-12-30)
- Quand le calculateur HoYoLAB n'a pas de session, l'extension ouvre sa page dans un onglet en arrière-plan, attend la session (15 s au plus, le site en attend 20), puis referme l'onglet. Rien ne s'ouvre sans connexion HoYoLAB. En échec, le site donne le lien comme avant. Aucune permission nouvelle, aucun changement du site.
- Vérifié dans Chromium avec de faux serveurs (sans compte, session créée, session déjà là, page sans effet) ; pas encore avec un vrai compte, ni dans Edge ou Firefox.

### 1.209.0 : page Compte et barre du haut refaites, guide d'installation de l'extension (2026-12-30)
Demande du joueur : refonte visuelle et utile de la page Compte, avec un tutoriel d'installation selon le navigateur.
- Style repris du reste du site (demande du joueur : page simple, claire, sans boîtes partout). Bandeau : cinq personnages du compte en lames inclinées à la couleur de leur élément, ceux des bannières limitées d'abord (`rang` dans `moncompte.js`) ; un appui ouvre la fiche. Tuiles illustrées comme « Infos du jeu », réglages en simples lignes.
- Tant que HoYoLAB n'est pas lié : guide en trois étapes (`guide` dans `liaison.js`), décor de l'écran de chargement (`pompom.webp`, `train.svg`). Une seule étape affichée, UID toujours proposé à côté. Il remplace les fenêtres « Lier HoYoLAB » et « Installer l'extension ».
- `domain/extension.js` : `navigateur()`, `MAGASINS` (Firefox et Edge ; **ajouter ici le lien d'Opera quand il sera publié**), `VERSION_EXT` (à monter avec l'extension, `npm test` vérifie). Sans fiche : installation à la main, une chose à la fois (`aLaMain`), le pas en cours est gardé dans l'onglet.
- Retour du magasin ou de la page des extensions : la page se recharge seule (Edge et Chrome ne donnent l'extension qu'à une page rechargée) ; Firefox la donne tout de suite. « C'est ajouté » vérifie et dit si elle manque encore.
- Firefox pour Android : fiche de Mozilla ; autres téléphones : passage par un ordinateur ou l'UID.
- Demandé pour le Chrome Web Store (choix du coordinateur, à valider par le joueur) : accord affiché au-dessus de « Lier avec l'extension » et `privacy.html`, règles de confidentialité en anglais et en français.
- Une fois lié : « Mettre à jour mon compte » lance l'import directement ; ligne « Extension » avec sa version et sa mise à jour si elle a été chargée à la main.
- Barre du haut refaite (demande du joueur) : posée sur la page (`--ht` dans `menus.css`), les grandes images passent dessous ; voile flou dès que la page défile (classe `dfl`, `coque.js`). Menu avec les icônes du jeu, onglet actif en lame inclinée comme les personnages de la page Compte (aussi en bas sur téléphone et dans les onglets d'une fiche). Profil (nom, image de connexion ou initiale) à la place de « Connecté » ; « Hors ligne », « Pas enregistré » et « Envoi… » restent écrits.

### 1.210.0 : personnages rangés comme dans le jeu (2026-12-30)
Demande du joueur : l'ordre du jeu à la place de l'ordre alphabétique, qui reste en option.
- `ordreJeu` (`ui/images.js`) : niveau, élévation, rareté, élément (Physique, Feu, Glace, Foudre, Vent, Quantique, Imaginaire), puis identifiant décroissant. C'est le tri « Niveau », celui par défaut du jeu, lu dans ses scripts d'interface (`AvatarUtils._default_compare`, dépôt Hiro420/StarRail_Lua, avril 2024, favoris de la 2.2 déjà présents) ; ordre des éléments : `ExcelOutput/DamageType.json`.
- Approché : depuis la 3.4, le jeu met aussi en tête les personnages tout juste obtenus et l'objectif de développement (notes officielles 3.4), et depuis la 2.2 les favoris. Les imports ne les donnent pas. À confirmer avec une capture du joueur.
- Utilisé dans Personnages, « Ajouter un personnage », le choix des équipes, « Eidolons simulées » et Infos du jeu. « Jeu » remplace le tri « Niveau », qui donnait le même ordre ; il départage aussi « Rareté » et « Eidolons ». `listePersos()` n'a pas changé : la recherche d'équipes n'est pas touchée.

### 1.211.0 (2026-12-30)
Vitesse, d'après l'enquête du 29/12 (reel sur les applis lentes) ; consigne du joueur : aucune perte de qualité d'image ni de simulation. Aucun fichier de `domain/sim`, de `data/modes` ni d'image n'est modifié.
- Nouveau joueur : l'accueil est dessiné sans attendre les sept fichiers de `donnees()` (`combats.js`), lus derrière ; un clic avant la fin montre « Chargement… ». `data/images.json` se lit en même temps que le boss.
- Mesuré (téléphone ralenti 4 fois, 4 Mbit/s, 3 essais) : accueil affiché en 4,2 s au lieu de 5,5 s, grande image à 6,1 s au lieu de 6,4 s ; même accueil au pixel près une fois chargé.
- `importerEtoilesJeu` : quatre modes en même temps, une saison après l'autre dans un mode ; une demande refusée est refaite seule.
- `choisirLangue` : n'attend plus l'envoi (jusqu'à 3 s) ; il part au rechargement (`compte.sale`), la date du choix l'emporte sur la langue en ligne.
- Corrigé au passage (trouvé par le garde-fou, déjà là avant) : changer de langue avant la fin du chargement remplaçait le compte gardé dans le navigateur par un compte vide ; le compte est maintenant lu en premier.
- Écartés : image d'accueil allégée (perte de qualité), préchargement des textes (gain de 0,05 s), moteur de combat chargé à la demande (environ 0,6 s, mais il faut découper des fichiers du simulateur).

### 1.213.0 : « Mon profil » sur la page Compte (2026-12-30)
Demande du joueur : retirer « Langue » (déjà dans la barre du haut) et réunir « Connecté », « HoYoLAB » et « Sauvegardes » en un seul menu mieux dessiné. Nom choisi : « Mon profil ».
- `profil()` dans `moncompte.js` : en-tête avec l'image et l'état de l'envoi, lien HoYoLAB, sauvegardes, déconnexion. Sans connexion : bouton « Se connecter » et sauvegardes. Carte `.prf` en tête des Réglages ; les autres lignes ont une icône du jeu.
- Le numéro 1.212.0 est laissé à un travail en cours sur une autre branche.

### 1.214.0 (2026-12-30)
Écran de chargement refait (demande du joueur ; premier essai dessiné refusé : « trop IA, plus photoréaliste »). Rien ne change dans `chargement.js` ni dans la règle des 2,5 s.
- Image du jeu envoyée par le joueur, coupée en deux : `depart-fond.webp` (décor repeint derrière le train) et `depart-train.webp` (train détouré), agrandies avec Real-ESRGAN (`tools/agrandir_images.py`, modèle « photo »). Zoom lent, léger flottement, puis le train file. AVIF (67 Ko les deux), WebP en repli. Mesuré (téléphone ralenti 4 fois, 1,6 Mbit/s, première visite) : écran de chargement 0,2 s plus tôt, accueil 0,3 s plus tard (7,8 s au lieu de 7,5 s).
- Bas de l'écran comme en jeu : trois fenêtres sur le vrai décor, Pom-Pom, titre, phrase, ligne dorée (avancement), rose des vents. Phrase anglaise du jeu (« Astral Express », wiki) ; française traduite, version officielle non trouvée.
- La langue enregistrée est posée sur la page dès l'en-tête, pour la phrase. Page Compte : `train.webp`, tiré de la même image, remplace `train.svg`.

### 1.217.0 : règles « approche » relues sur les vidéos d'autres joueurs (2026-12-30)
Demande du joueur : s'aider de vidéos d'autres joueurs. Combats en auto lus sur Bilibili (YouTube bloque le téléchargement).
- **Karma** (`KARMA`) : compteur de la Malédiction à 2 au départ (6 combats ; avant : 0, donc Malédiction un tour trop tôt) ; à égalité d'étiquette, le dernier de l'équipe devient Loup (7 combats sur 7 ; avant : le premier). Fiches 2035012xx exactes. Le début du combat simulé suit la vidéo coup par coup. BV1W7t469ESf p3 à p5, BV1cKw5zYEQW p4 et p5, BV1iCYnzJEH4, BV1dCYnzJE2Q.
- **Super idole** : Aha n'est jamais envoyée face à Louve LV.999 ou Evanescia ; étiquette DamageCarry d'Aha à 10 (choix entre 0, 1 et 10 sans effet visible). BV1H62pzTE9V p8 et p12, BV1Fn2HzwEfa p7 et p8. Record 3 802 du joueur (Ombre 3023, nœud 3) : au moins aussi bon dans 48,5 % des 200 combats, contre 10 % avant.
- **Immortel crépusculaire** : ordre des réinvocations confirmé, fiches 2024016xx exactes. Un combat suffit : la suite est écrite dans les fichiers et tourne sans hasard, seuls trois départs sont possibles, et quatre réinvocations de suite en excluent deux. BV1H62pzTE9V p6.
- Restent « approche » : l'étiquette de départ des autres attaquants (Hoolay, Super idole), le facteur de PV bloqués de la Marée noire (401501101), le dé d'Asat Pramad sans personnage de l'Allégresse ; et, dans le code, la compétence de Dimanche à 1 PC avec Dan Heng IL ou Archer. Aucune vidéo utilisable trouvée.
### 1.215.0 : photo de profil au choix (2026-12-30)
Le joueur demandait s'il était possible de mettre la photo de profil ; ajout décidé par le coordinateur, à confirmer par le joueur.
- « Changer la photo » dans « Mon profil » : un personnage du compte, gardé dans `joueur.photo` (id du jeu), donc retrouvé sur tous les appareils. Vide : photo de Discord ou de Google, sinon l'initiale (`photo()` dans `moncompte.js`, aussi dans la barre du haut).

### 1.216.0 (2026-12-30)
Durée de l'écran de chargement (demande du joueur) : moins de 0,4 s en tout si la page est prête, sinon jusqu'à son affichage, images visibles comprises. La règle des 2,5 s est retirée.
- `partir` (`chargement.js`) : 120 ms au moins depuis le premier affichage, puis départ du train en 240 ms ; plus de fondu d'arrivée. Mesuré : 370 à 390 ms sur connexion rapide ; 12,5 s à 1,6 Mbit/s à la première visite (accueil et sa grande image).
- Secours : script qui ne charge pas (écran retiré aussitôt), erreur au démarrage, et 20 s au plus (animation CSS). Un appui ferme l'écran dès que la page est dessinée.

### 1.218.0 : noms entiers dans le bandeau de la page Compte (2026-12-30)
Signalé par le joueur (« Aiôn ★ Aha » coupé à gauche sur téléphone). L'inclinaison cachait 35 px de la première lame : première et dernière lames élargies, contenu recentré sur la partie visible. Vérifié de 320 à 768 px, noms longs, anglais, un et deux personnages.

### 1.219.0 : thèmes refaits (2026-12-30)
Demande du joueur : « Couleurs » devient « Thèmes », de meilleures combinaisons sans « ia slop », et « Ivoire et marine » renommé « Layrical » sans le modifier.
- Un thème = une teinte pour tous les fonds et un seul accent (règle 60-30-10, neutres teintés, clartés calculées en OKLCH et alignées sur Layrical). Contraste mesuré : 4,5 au moins pour les textes, 3 pour les bords. Valeurs dans `style.css`, en tête de la refonte.
- Penacony bleu roi et ambre ; Penacony, minuit prune et jaune (l'indigo avec du rose est retiré) ; Express bordeaux et ivoire ; Xianzhou vert laqué et jade ; Amphoréus pierre et terre cuite.
- Layrical : captures identiques au pixel près avant et après sur l'accueil, la fiche, le compte et un mode ; seule sa pastille montre maintenant ses vraies couleurs (marine et or). Les identifiants (`ivoire`, `minuit`…) ne changent pas : les choix enregistrés restent valables.
- Les décors dessinés en marine (guide d'import, voile des feuilles, dos des cartes) suivent le thème, sauf dans Layrical (valeurs de repli dans `menus.css`).
- Corrigé au passage : le style plein écran de l'arrivée des personnages (`.arr`) s'appliquait aussi aux panneaux d'un étage, qui portent la classe d'animation `arr`. Avec les animations réduites, il couvrait la page et bloquait les boutons. Il est limité à `dialog.arr`.

### 1.220.0 : étapes d'« Importe ton compte » en lames (2026-12-30)
Demande du joueur : le train et les rails n'étaient pas beaux, le reste convient. Les trois étapes sont des lames inclinées comme le menu du haut et les personnages du bandeau (`.voy`), à la couleur du thème ; étape faite cochée. `train.webp`, qui ne servait que là, est retiré. Barre du haut : fin trait à gauche de la langue choisie sur certains écrans, corrigé.
- Écran incurvé (téléphone du joueur) : marge fixe `--cote` (5 % de la largeur, 12 à 28 px) de chaque côté du menu du bas et des onglets des fiches, 18 px pour la barre du haut ; la zone de sécurité du navigateur vaut 0 sur ces écrans. Vérifié de 320 à 430 px, français et anglais.

### 1.221.0 : l'Express astral sur les étapes (2026-12-30)
Demande du joueur : « essaye de remanier l'idée du train dans le style du site ». `express()` dans `ui/liaison.js`, `.exp` dans `menus.css`. `assets/img/express.webp` vient de `depart-train.webp` (remis à plat, ombres éclaircies). Le sillage suit le haut des lames, la locomotive s'arrête au bout de l'étape en cours ; sans trajet si les animations sont réduites.

### 1.222.0 : le train d'une étape à l'autre (2026-12-30)
Demande du joueur : une animation entre les étapes, et le train de la troisième jusqu'au bout à gauche. Cause : la connexion et l'ajout de l'extension rechargent la page, et le trajet se jouait sous l'écran de chargement. `trajet()` (`ui/liaison.js`) retient la dernière étape pour l'onglet (`srt.gare`) ; le CSS attend le départ de `#charge`. La lame se remplit sous le train, puis la suite arrive. `express.webp` : un wagon de voyageurs de plus, copié du même train.

### 1.223.0 : personnages relevés face à Hoolay et à la Super idole (2026-12-30)
Demande du joueur : continuer les vidéos jusqu'à tout trouver. Combats en auto lus sur Bilibili ; sources dans les fiches.
- **Hoolay, Super idole** : tirage au hasard confirmé (même équipe, élus différents : Louve LV.999 puis Evanescia, BV1H62pzTE9V p1 et p9). `etiquetteDPS` : Sparxie (0 élection sur environ 8 duels), Ashveil (0 sur 6, alors qu'il est le plus fort de son équipe), Dahlia (0 sur environ 9), Hyacine (0 sur 6) et Perle (0 sur 12) passent de 100 à 10. Confirmés à 100 : Louve LV.999, Evanescia, Luciole, Aventurine • Croisette, Lame • Mortenax, Saber ; Gilgamesh à 10 avec Saber (4 sur 4). Perle et Hyacine : 3 à 4 % de chances que ce soit un hasard.
- **Marée noire** (401501101) : facteur 1 confirmé (641 PV max bloqués pour 641 d'ATQ), exacte. **Asat Pramad** (801503006) : 12 choix sur 12 au poids le plus haut, exacte. Aucun changement de calcul.
- **Dimanche / Bronya et Archer** : la réserve de 7 PC du jeu est confirmée par le test d'un joueur (miyoushe 76973037).
- Restent « approche » : l'étiquette des attaquants jamais filmés dans ces combats (10 fiches, supposée à 100) ; Dimanche ou Bronya à 1 PC avec Dan Heng • IL (aucun combat en auto trouvé ; aucun des deux comptes n'a ce personnage).
- Records rejoués avant et après (200 combats) : compte du joueur identique ; compte de contrôle identique, sauf un combat d'Arbitrage un peu meilleur. Recherche d'équipes inchangée.

### 1.224.0 (2026-12-30)
Ancien logo sur l'écran d'ouverture d'Android (site installé), avant l'écran du train : il venait du manifeste. Icônes refaites à partir de `favicon.svg` (logo de la barre) sous de nouveaux noms, `icone-*.png`, pour ne pas ressortir du cache d'images ; nom « Layrical » seul, fond de la couleur de l'écran de chargement. Anciennes icônes et `logo-astrolabe.svg` (inutilisé) retirés.

### 1.225.0 : les autres Voies importées en arrière-plan (2026-12-30)
Demande du joueur : ne plus être bloqué sur l'écran d'import pendant que HoYoLAB prépare les autres Voies du Pionnier et l'autre March 7th. Site seul, extension 1.3.1 inchangée.
- `arrivee()` (`ui/arrivee.js`) se ferme après la chute des personnages. Les étoiles se lisent aussi en arrière-plan (`lancerImport`), dès les personnages reçus : « Passer » n'arrête rien. `voiesEnFond()` (`ui/liaison.js`) lit ensuite les Voies, même quand on change de page, et les enregistre d'un coup.
- Rien n'est écrasé : `voiesIntactes()` écarte une fiche changée, supprimée ou ajoutée entre-temps ; l'enregistrement attend la fin d'une recherche ou d'une saisie (`ctx.occupe`). Un nouvel import, un autre compte ou un lien retiré annulent la lecture en cours. Une Voie en échec garde sa fiche.
- Site fermé en route : `srt.voies` retient le compte, `releverVoie()` reprend à la visite suivante, dans un seul onglet (verrou `layrical-voies`).
- Signe discret : « Voies 2/5 » dans l'en-tête, ligne « Pionnier et March 7th » dans Compte (qui garde aussi le détail d'un échec), message à la fin.
- Limite : après une recherche déjà finie, les équipes trouvées restent affichées et le message propose de la relancer.

### 1.226.0 (2026-12-30)
Choix de l’allié par les soutiens en auto-combat.
- Avant : l'allié au plus grand (puissance × étiquette), toujours le même (`AutoLockType` = le curseur du joueur). Maintenant : `cibleSoutien`, le tirage pondéré
  des ComplexSkillAI (`SourceIsCombatPowerWeightedRandomTarget`), déjà utilisé pour les duels. Preuves que l'auto suit la ComplexSkillAI et non le curseur : March • Chasse
  prend le plus rapide (wiki japonais, testé), Dimanche alterne entre Mydei et Phaénon, entre Herta et La Herta.
- Dimanche : exposant 1,1, étiquettes du perso et du mnémesprit, × 0,1 sans invocation, Béatifié prioritaire pour la compétence. March • Chasse : `maitreMarch`.
- Hysilens et Cygne noir : étiquette 10 (Kafka toujours choisie avant elles, 4 sources). Contre-exemple noté : en 2.7, Dimanche allait à Cygne noir plutôt qu'à Achéron
  (hoyolab 35401709) ; l'étiquette d'Achéron n'est donc pas prouvée à 100.
- Joué à la main (`main`) : le curseur, comme avant. Tingyun, Sparkle : leurs étiquettes DamageNeedAttack / DamageNeedNoCrit ne sont pas dans les fichiers, remplacées par DamageCarry.

### 1.227.0 : autres Voies sur téléphone (2026-12-30)
Demande du joueur (sur téléphone, sans extension). Aucune attente ni échec n'y était affiché, mais l'explication était repliée et disait « pas lues » même pour des Voies déjà lues sur ordinateur. `sansLecture()` (`ui/liaison.js`) le dit en clair et ne nomme que les fiches jamais lues. Essai à deux appareils : lues sur ordinateur, reçues sur le téléphone par le compte Layrical, gardées quand le téléphone réimporte.

### 1.228.0 : rang des attaquants en auto-combat (2026-12-30)
- Étiquettes posées par les capacités (`SetDynamicValue`, `AITag`, `DamageCarry`) : Anaxa 100, ou 1 avec un autre Érudit avant E4 ; Archer 100 et Rin 10, l'inverse quand Rin a assez de gemmes ; Louve d'argent 1 à E6. Seuil de Rin absent des fichiers : 60 (joueurs : 60 ou 65).
- Tingyun : puissance × DamageCarry² × DamageNeedAttack (0,1 sans l'étiquette). Sparkle : puissance × DamageCarry² × (1 − DamageNeedNoCrit). La présence des étiquettes est dans `AITagList` (ConfigCharacter), pas leur valeur.
- Dimanche : `HadServant` seulement pour Aglaé, Castorice, Ellen, Évernuit, Jing Yuan, Topaz et l'Alter ego de Dan Heng PT (avant : Hyacine, Lingsha et d'autres à tort). Netherwing compte comme attaquant (étiquette présente, valeur supposée à 100).
- Suppositions du code passées en « approche » : première réinvocation de l'Immortel crépusculaire (phase 1), côté des invocations de Pam, dernier PC de Dimanche avec Dan Heng IL, étiquette de Netherwing, bénédictions des saisons 2011 à 2026 et 2029 de Fiction. Énergie volée : les 10 % supposés ne servaient à aucune attaque (vraies valeurs dans `ennemis-propres.js`), retirés.
- Énergie de départ : 50 % vus à l'écran avant le combat en Chaos, Ombre et Arbitrage (vidéos de joueurs), comme en Fiction : règle exacte.
- Vu par des joueurs en auto : Sparkle aide Achéron et parfois Welt (même rang).

### 1.229.0 : onglet « Tier list » calculé par la simulation (2026-12-30)
Demande du joueur : une tier list par mode, tirée de nos données et non d'avis. Aucun compte de joueur n'est lu.
- Compte de référence (`tools/tierlist/reference.mjs`) : niveau 80, 5★ E0, 4★ et Pionnier E6, cône (S1) et reliques du guide officiel, 26 améliorations de sous-stats pour tous. Achéron, Jing Yuan et Dan Heng • IL sont classés sans puis avec leur eidolon d'affinité (offert au choix en 4.7, actif dès E0).
- Terrain (`combats.mjs`) : trois dernières saisons de Chaos, Fiction et Ombre (dernier étage normal), deux d'Arbitrage. Auto-combat, facteur 1.
- Attaquants : meilleure équipe où il fait le plus de DGT, cherchée parmi tous les persos ; rang = vitesse face à l'attaquant médian (S 2, A 1,5, B 1,15, C 0,85, D 0,6). Soutiens et survie : temps avec ÷ sans, chez leurs 3 meilleurs attaquants parmi les 12 plus rapides (0,90, 1, 1,10, 1,25, 1,50). Seuils fixés avant toute comparaison.
- Deux persos trop proches gardent le même rang : la limite glisse dans l'écart net le plus proche du seuil (`coupes`, `publier.mjs`). « ? » : rang incertain (règle approchée, jeu à la main, hasard des combats), dit dans la fiche.
- Comparaison avec Prydwen (Chaos, jamais affichée) : corrélation des rangs 0,87 pour 32 attaquants, 0,68 pour 25 alliés. Achéron sort C sans son eidolon d'affinité et S avec : l'écart vu à l'essai venait de là. Reste : les alliés de Rupture (Pérégrine, Gallagher, Ruan Mei) sont plus bas, car jugés chez les 12 attaquants les plus rapides, dont aucun n'est de Rupture.
- Calcul : `.github/workflows/tierlist.yml`, à la main seulement, sur une branche (20 machines gratuites, environ 30 min, 790 000 combats). À refaire à chaque saison, personnage ou règle du simulateur changée.
- `battle.js` : deux plantages corrigés (`jadeAttaque` sans cible, `idoleFin` après la fin du terrain secondaire). Records des deux comptes rejoués avant et après : résultats identiques.

### 1.230.0 : Firefox pour Android en premier (2026-12-30)
Essai du joueur avec son vrai compte dans Firefox pour Android : 59 personnages, puis 5 Voies lues sur 5 en arrière-plan. Sur Android, le guide d'import et `sansLecture()` proposent donc Firefox et la fiche de l'extension, puis l'ordinateur ; sur iPhone, l'ordinateur seul.

### 1.231.0 : places des invocations, provocation, fuites, miroir (2026-12-30)
- Places : `LocationType` de chaque `SummonMonster` extrait (`l` dans `capacites.json`) et joué par `Rencontre.placer`. `KeepOnEdge` prouvé sur deux combats filmés de Pom-Pom (BV1xssW66E6J p2 et p5). Avant, presque tout arrivait à droite, donc la diffusion touchait d'autres voisins. Reste : `Phase2Summon` de Zandar (FormationRecord) et les dés d'Aventurine, placés à la fin.
- Automate grizzly : Provocation (`MCommon_CTRL_Taunt`), charge et extermination. Argenti en Fiction pure (`_Pingshu`) : Âme tenace, jamais jouée avant.
- Magoret : fuit à sa 3e action. Projection dans le miroir : devient un autre ennemi à AV 0. Immortel crépusculaire : place des derniers morts d'abord (BV1H62pzTE9V p6 et p7).
- Les 666 capacités d'ennemis « Aucun effet simulable lu » sont toutes relues et leur fiche dit ce qu'il en est.
- Records rejoués (200 combats, deux comptes, auto et à la main) : les parts restent dans l'écart du hasard ; Phaénon / Robin / Dimanche en Ombre 3023 : 2 392 → 2 428.

### 1.232.0 : tier list expliquée, barre du bas à quatre onglets (2026-12-30)
Demandes du joueur, sur son téléphone. « Comment c'est calculé » est ouvert sur la page : quatre étapes, un exemple avec les vrais temps du mode, et chaque rang dit ce qu'il veut dire ; la fiche montre la division. Cinq onglets se touchaient à 360 px (la zone jaune passait sur le voisin) : sur téléphone, la tier list s'ouvre depuis une grande tuile en haut d'Infos du jeu ; sur ordinateur, l'onglet reste.

### 1.233.0 : Fiction pure des anciennes saisons, contrôles des alliés, équipement (2026-12-30)
- Fiction pure : 34 bénédictions des saisons 2011 à 2026 et 2029 (`FantasticStoryHard_Ability_2` à `_7`), blocs `saison*`, `retentit*`, `echo*` de `battle.js`. Essai de toutes les saisons : `tools/mesure/fiction_saisons.mjs` et un bloc de `test_modes.mjs`. Reste approché : le niveau de l'étape (80 supposé) pour l'Écho mystérieux et Ravages.
- Alliés : liste complète des `DispelStatus`, `StatusResistanceBase`, `StackStatusResistance` et états `Endurance` des fichiers `Avatar_*`, comparée au moteur. Ajoutés : dissipation de la compétence de Bronya, de l'ultime du Pionnier de l'Allégresse, du Moment d'Aha, de Fondation (Khaslana), des réanimations ; E4 de Robin et de Yunli ; RÉS de la Mise renforcée ; immunités du Concerto, du mode MVP, de la Liesse et de la Parade ; trace de Huohuo (jamais branchée) ; Seigneur de la foudre arrêté quand Jing Yuan est contrôlé.
- Équipement : même méthode sur les cônes et les reliques. `ShieldAddedRatio` d'Ermite des étoiles (+10 % et +12 %) et du cône 21053 ; DGT CRIT d'Ermite réservés aux boucliers du porteur ; `AggroAddedRatio` des cônes 23005 et 23030 ; soins reçus du 23039 ; énergie du 24003 ; DGT subis −8 % du set 106.
- Fiches des personnages : les traces « sans effet sur ce boss » sont remises à jour (`RAISON_SANS_EFFET` ne garde qu'Arlan et Aglaé).
- Records (200 combats, deux comptes, auto et à la main) : aucun recul. Phaénon / Robin / Dimanche / Dan Heng • PT en Ombre 3023 : victoires 79 % → 100 %, 2 428 → 2 503 pour 2 603 réel ; le 1037 de l'ami en 10 cycles : 2 % → 5 % des combats.

### 1.234.0 : noms français officiels (2026-12-30)
Demande du joueur (« Sunday s'appelle aussi Sunday en français »). Source : textes français du jeu (`TextMapFR.json` / `TextMapMainFR.json`, version 4.8.0 du 2026-12-24), par l'identifiant de nom de `AvatarConfig.json`. Les 91 noms (hors Pionnier) de `persos.json` étaient déjà justes ; les erreurs venaient de `NOM_KIT`, des noms enregistrés dans les comptes, et de noms écrits à la main dans les fiches et les notes.
- `nomOfficiel` corrige le nom d'une fiche à l'affichage, sans changer le compte ; `repondA` garde la recherche par ancien nom et par nom anglais (`KIT_PAR_NOM`).
- Modes : Mémoire du Chaos, Pure fiction, Fantômes de l'apocalypse, Arbitre de l'instable, Salle oubliée. Les 174 cônes, 64 ensembles et 230 ennemis étaient justes.
- Test : `test_domaine.mjs` refuse un nom de kit différent du nom du jeu et tout ancien nom dans un texte affiché (interface, fiches, notes, journal de combat). Les anciennes entrées de ce fichier, les commentaires du code et `calage.json` gardent les anciens noms.

### 1.235.0 : suivis d'un allié contrôlé, niveau des événements de combat (2026-12-30)
- `TurnInsertAbility` porte `AbortBehaviorFlags` STAT_CTRL et DisableAction : liste complète des fichiers `Avatar_*` comparée au moteur. Charge gardée : Kafka, Archer, Rin, Gilgamesh, Cipher, Ashveil, Le Dahlia, Ratio, March 7th (deux formes), Bronya E4, Feixiao, Moze, Achéron Ex, Tribbie, Natasha E1, Clara, Dan Heng • IL Ex, réanimation de Bailu. Reprise à la levée du contrôle (`SUIVIS_REPRIS`, `OnModifierRemove`) : Himeko, Luocha, Aventurine, Blade, Xueyi, Jade, Mydei, Jingliu, Evanescia.
- Événements de combat `HardLevel` : ils ont le niveau de l'étape, pas 80. Vidéo BV1TWUGBKEN6 (Pure fiction 2019, étage 4) : 3 769 pour 1 cumul d'Écho mystérieux, soit une DÉF de 0,5 exactement. Appliqué à l'Écho (2016, 2019), à Ravages (2020) et à Pommy (BattleEvent 20058 ; preuve : le réglage `HardLevel` du jeu, pas de mesure en vidéo). `BASE_RUPTURE` couvre les niveaux 1 à 100 (`baseRupt`).
- `tools/mesure/reels.mjs` : la règle de la saison était perdue quand la bénédiction du record était connue ; corrigé, toutes les bénédictions sont reconnues.
- 16 règles « approche » restantes : 10 fiches d'ennemis (étiquettes des duels de Hoolay et de la Super idole), Tingyun, Sparkle, Dimanche (2), Rin et Archer (seuil 60 ou 65). Leurs valeurs manquent dans tous les extraits publics du jeu (`AITagList` y est vide) : il faut des combats en auto filmés.

### 1.236.0 : un seul nom par mode (2026-12-30)
Les raccourcis des modes sont remplacés par le nom officiel dans les notes, les fiches et l'interface, et le test des anciens noms les refuse aussi (exceptions : les ennemis et capacités « Ombre … » du jeu). Téléphone contrôlé à 360 et 412 px : onglets de la tier list sans espace entre eux, pour que « Fantômes de l'apocalypse » tienne sur deux lignes. Gardés sur les petites cartes : « Dan Heng PT », « Dan Heng IL », « Louve 999 ».
### 1.237.0 : tier list, la valeur du personnage et non de son équipe (2026-12-30)
Demandes du joueur : des chiffres parlants, une tier list globale et par version du jeu, chaque personnage testé dans des équipes différentes, et un premier « performant dans toutes les conditions possibles ».
- Attaquants : 7 types d'équipes (`tools/tierlist/equipes.mjs`), 12 équipes par type sans autre attaquant, 20 combats des 4 modes sur deux saisons. Alliés : 10 attaquants différents. `usage.mjs` mesure, `attaquant.mjs` cherche en plus la meilleure équipe (montrée à part).
- Global : dans chaque situation (type d'équipe × combat), part des autres du même rôle battus ; moyenne par mode, puis des 4 modes. Rangs fixes : 85, 70, 55, 40, 25 %. Par mode : temps habituel (4 meilleurs types sur 7 ; 5 attaquants sur 10 pour un allié), affiché en cycles.
- « ? » : retirer un type d'équipe peut suffire à changer le rang ; ou jeu en auto connu pour être différent (Phaénon, Robin) ou mal joué par le moteur 1.235.0 avec Robin • Estivaria (Castorice, Achéron, Feixiao, Phaénon, Louve d'argent LV.999 ; à recalculer) ; Pérégrine (un seul attaquant de Rupture dans `PANEL`) ; Sunday, Luocha et Rin (loin des autres tier lists, cause cherchée).
- Stabilité (essai 1.233.0) : sans un type d'équipe ou sans un mode, l'ordre des attaquants garde une corrélation de 0,977 à 0,998 ; les deux premiers ne bougent pas.
- Versions : `VERSIONS` dans `combats.mjs`, un fichier `data/tierlist/<version>.json` chacune et `index.json`. Nouvelle version : l'ajouter à `VERSIONS`, lancer « Calculer la tier list » (Actions) sur une branche, relire, publier.

### 1.238.0 : allié choisi par chaque soutien en auto-combat (2026-12-30)
Suite des règles « approche ». Toutes les ComplexSkillAI des persos et des mnémesprits relues pour les capacités qui visent un allié ; notes additionnées (poids × note du groupe).
- **Robin • Estivaria** (`reCible`) : le moteur aidait toujours l'attaquant principal. Le jeu écarte un allié sans énergie ordinaire (Castorice, Achéron, Feixiao, Phaénon, Cyrène, Louve LV.999, Aha) tant qu'il en reste un autre (`BreakSpecialSPWhenNormalTargetExists`) ; une dizaine de joueurs le voient en auto (sources dans la fiche 1512).
- **Tingyun** (`cibleUltTingyun`) : ultime jamais à Achéron, Castorice ni Feixiao (étiquette `NoNeedCharge`) s'il y a un autre allié.
- **Dan Heng • Permansor Terrae** : même tirage que la compétence de Tingyun. **Mem** (`cibleMem`) : tirage pondéré, Castorice d'abord avec l'E1. **Pérégrine** (`ciblePriere`) : plus grand effet de Rupture parmi les attaquants. **Pionnier Allégresse** : notes 400 / 300 / 50, +200 pour l'Allégresse, Aha d'abord en Ascension.
- **Jade** (`cibleAgent`) : attaquant avec une capacité de zone, au hasard. Nouvelle « approche » honnête (la note de chaque type est dans le moteur du jeu) ; la fiche était seulement « info ».
- **Qingque** : `x.main` contient ses tuiles, donc toute son équipe était jouée « à la main » pour le choix de l'allié. Test `=== true`.
- **Sunday, dernier PC** avec Dan Heng • Imbibitor Lunae : reste approche. Ses 2 et 3 PC paient une ATQ normale (AvatarSkillConfig 121310, 121312), pas une compétence comme chez Archer : la mesure d'Archer ne suffit pas. Second joueur du même avis (miyoushe 72165355).
- L'allié visé en auto est signalé « approche » chez tous les soutiens qui dépendent de l'étiquette d'attaquant (avant : trois sur treize). Une seule donnée manque : la valeur de départ de cette étiquette.
- Records des deux comptes (200 combats) : aucun recul. À refaire : tier list des équipes avec ces soutiens.

### 1.239.0 : tier list, méthode annoncée (2026-12-30)
Demande du joueur : pas d'équipes imposées à tous (Luciole hors Rupture n'a pas de sens), mais des équipes faites pour chaque personnage et de plus en plus F2P. La page l'annonce ; nouveau calcul à venir.

### 1.239.1 : bénédiction conseillée du Roi (2026-12-30)
Signalé par le joueur : la simulation du Roi ne disait pas quelle bénédiction prendre. Le simulateur jouait déjà les trois et gardait la meilleure (`buffRoi`), mais `finirMode` ne remplissait `bonus`, lu par la page Combats, que pour l'Ombre et la Fiction pure. Rempli aussi pour le Roi et Désespérance ; la ligne dit « Bénédiction à choisir ». Aucun combat ne change. Test : la bénédiction rendue est la mieux notée des trois jouées une par une. La Mémoire du chaos n'a pas de choix. Restent sans règle simulée des bénédictions d'anciennes saisons de l'Ombre (3001 à 3021, terminées) : elles ne sont pas comparées.

### 1.240.0 : page Compte sur grand écran (2026-12-30)
Retour du joueur : « c'est décalé en haut il y a un trou à gauche de funkyll ». Le texte suivait une colonne centrée de 1 100 px, les portraits allaient jusqu'au bord. Bandeau et cartes partent maintenant de 28 px, comme le logo et la photo de la barre (`.hro`, `.hro~.cte` dans `menus.css`) ; hauteur, nom et cartes grandissent avec l'écran. Sans bandeau, la colonne reste centrée.

### 1.241.0 : versions Novaflare des 10 personnages (2026-12-30)
- Cause : `persos.json` mélangeait les deux versions du kit (textes d'origine et renforcés). `tools/versions_novaflare.py` les sépare : la version Novaflare au premier niveau, l'autre dans `origine`. À lancer après `extraire_donnees.py` et `extraire_arbres.py`, avant `extraire_traces.mjs` et `traduire_jeu.py`.
- Personnages : Welt, Kafka, Louve d'argent, Seele, Blade, Jingliu, Huohuo, Sparkle, Cygne noir, Luciole. Leurs 60 eidolons, leurs capacités et leurs traces sont comparés aux fichiers du jeu dans `test_domaine`.
- La version suit le compte : HoYoLAB donne `cur_enhanced_id`. Sans cette information, la version Novaflare (celle du jeu par défaut) est jouée.
- Moteur, version Novaflare : Sparkle (l'E1 n'allonge plus Énigme, bonus de DGT CRIT 2 tours, compté par allié), Cygne noir (E1 lu ennemi par ennemi, limite de 80 cumuls à l'E6 aussi après une détonation). Les huit autres étaient justes.
- Moteur, version d'origine : règles complétées pour neuf personnages (Huohuo était juste).
- Records : 200 combats, les deux comptes, tous modes : résultats identiques avant et après.

### 1.242.0 : tier list par paliers
- Demande du joueur (30/12/2026) : plus d'équipes au hasard, mais des équipes qui ont du sens, de plus en plus F2P, comparées dans les 4 modes.
- Trois paliers (`tools/tierlist/equipes.mjs`) : équipe de rêve (3 partenaires 5★ limités), moyenne (un seul), F2P (aucun, cônes 4★ ou boutique d'Herta en S5). Astra Yao compte comme gratuite : offerte à tous de la 4.8 à la fin de la 5.0 (hoyolab.com/article/47911800).
- Équipes permises d'après les 273 équipes du guide officiel (`data/reference/equipes-hoyolab.json`) : Rupture, Allégresse et DoT gardent un allié de leur style, dont les DGT comptent ; ceux d'un autre second attaquant ne comptent pas.
- `echelle.mjs` cherche la meilleure équipe de chaque palier ; une seconde passe (`AVANT=`) repart des meilleures équipes trouvées par tous. Un allié se juge face à la meilleure équipe sans lui.
- Sunday et Bronya sont réglés un peu plus lents que l'attaquant (avance d'action perdue sinon).
- Un combat perdu compte avec le temps prolongé. En F2P, 54 attaquants sur 57 échouent en Mémoire du Chaos en auto : ils vont de 16 à 115 cycles, le palier départage donc bien.
- Moteur, mesure seulement : une explosion de DoT compte pour celui qui la déclenche (`detonePar`). Correction : la compétence d'un ennemi gelant plantait quand tous les alliés étaient morts.
- Cause non établie, « ? » affiché : Luciole et Achéron, plus bas que l'avis des joueurs.

### 1.243.0 : contenu de la bêta 5.0 à l'essai
- Demande du joueur (30/12/2026) : tous les nouveaux personnages de la bêta et leurs kits, les nouveaux ennemis et boss, prêtés à tous les comptes, badge rouge « Bêta », hors recherche automatique. Sans fond dessiné : ils seront faits après.
- Source : hsr.gachabase.net (bêta 5.0). Luciole • Luminescence (1601), Apatris (1602), Pionnier de la Finalité (8011/8012), 5 cônes, 4 ensembles, 18 ennemis, Fantômes de l'apocalypse 3024 (difficulté 4 et nœud supplémentaire), Mémoire du Chaos 1039.
- Pour tout retirer : `assets/js/domain/beta.js`, `beta-donnees.js`, `sim/kits-beta.js`, `data/beta/`, `tools/beta/`, `tools/test_beta.mjs` et les lignes marquées « beta ». Les fiches sont des propriétés non énumérables : jamais dans une liste, une sauvegarde ou la synchronisation. Mise à jour : `tools/beta/extraire.py`.
- « Approche », sans preuve : formule de contre-rupture (super rupture × % de la compétence, avec CRIT), choix du meneur, noms français, dates du Chaos 1039. Pas simulés : DGT des nouveaux ennemis (non publiés, donc résultats trop favorables), une partie de leurs états spéciaux, cônes 21063 et 21067, ensemble 332. Les changements 5.0 de Luocha, Lingsha, Le Fossoyeur et Rappa ne sont pas repris. Ces limites sont affichées sur les fiches et les saisons.
- La saison 3024 du site, sans nom, était une copie de la 3023 : la version bêta la remplace à l'affichage.
- 816 séries de combats sur le compte de test (4 modes) : résultats identiques à la 1.242.0.

### 1.243.1 : deux bénédictions du Roi sans effet (2026-12-31)
- `roiDepart` était appelé dans le constructeur de `Rencontre`, avant la création des alliés : « Vitalité sanguine » (MazeBuff 3033020, +50 % de DGT CRIT) et « Esprits passionnés » (3033033, +40 % d'ATQ) ne s'appliquaient à personne. Il est maintenant appelé par `Battle` après `appliquerEffets`.
- Même défaut cherché ailleurs : aucune autre lecture de `s.allies` pendant `installerRencontre` sur 1 483 combats (tous les modes, les 3 étages les plus hauts, toutes les bénédictions du Roi).
- Saisons 2 et 3 seulement. Équipe Phaénon du joueur, 200 combats : victoire 67 % → 92 % (saison 2), 98,5 % → 100 % (saison 3). Records de l'Arbitre des deux comptes (saisons 10 à 12) identiques ; la tier list (saisons 8 à 12) n'est pas concernée.
- Leur seconde partie (Arc-en-ciel de la guérison : PV max +60 % ; Écho de l'horizon lointain : ATQ +20 % cumulable) marchait déjà, dans `ennemis-propres.js`.

### 1.244.0 : tier list, seuls les dégâts de l'attaquant comptent
- Cause des rangs trop bas de Luciole et d'Achéron : les DGT des soutiens (Tribbie, Hyacine, Robin • Estivaria) comptaient pour l'attaquant. En équipe de rêve, Arlan ne faisait que 12 % des DGT de son équipe, Luciole 77 %.
- `echelle.mjs` : le temps d'un attaquant est celui qu'il faudrait avec ses seuls DGT et ceux de l'allié de son style (Rupture, Allégresse, DoT), combat par combat ; la recherche d'équipes suit la même mesure. Rien ne change pour les soutiens et la survie.
- Moteur non modifié : aucune erreur trouvée en relisant les kits de Luciole et d'Achéron.
- « ? » avec cause non établie : Mars 7 Chasse et Ruan Mei, plus bas que l'avis des joueurs.
- Piste pour le simulateur : en Pure fiction, les deux records du joueur avec Achéron dépassent la moyenne simulée de 7 à 9 % (27 320 pour 25 356, 30 120 pour 27 522).

### 1.245.0 — tier list : versions 4.7, 4.6 et 4.5

Même règle que la 1.244.0. Un seul passage par ancienne version, qui repart des meilleures équipes de la 4.8 ; la page dit qu'un écart de quelques points entre deux versions n'est pas sûr (écart non mesuré).
Les personnages sortis après une version n'y figurent ni au classement ni dans les équipes. Leurs règles restent celles d'aujourd'hui.
Interface : choix de la version sur une ligne au téléphone, partie « Au fil des versions » dans chaque fiche.

### 1.245.1 — durées comptées au début du tour (2026-12-31)
- Ruan Mei (Tonalité, zone), Robin (compétence), Tribbie (Révélation, zone) : la durée baisse au DÉBUT de leur tour, avant l'ultime (textes officiels ; `LifeStepMoment: ModifierPhase1End`). En auto, l'IA ne relance la compétence que si l'effet a disparu (`Mul10_Common_CheckCasterBuff`) : tous les 3 tours et non tous les 2.
- Louve d'argent : DÉF réduite et RÉS à tous les types réduite décomptées au début du tour de l'ennemi (`MALUS_DEBUT`).
- Les effets `ModifierPhase1End` des autres personnages ont été comparés au moteur : déjà conformes, sauf la technique d'Himeko (DGT de feu subis), corrigée aussi.
- Pas encore vérifié sur une vidéo.
- Records des deux comptes rejoués avant et après (200 combats par nœud) : aucun record ne devient inatteignable. 8 tests ajoutés, 6 échouent sur l'ancienne version.
- Mars 7 Chasse : kit relu, conforme ; sa note basse vient de la tier list, qui la juge sur ses seuls DGT. Records d'Achéron en Pure fiction : dans la dispersion normale des combats (1 000 combats).
- Règles « approche » restantes (27) : toutes attendent une valeur absente des fichiers du jeu, donc une vidéo.

### 1.245.2 : tier list, prévenir que les résultats datent d'avant la 1.245.1

`MOTEUR` dans `ui/tierlist.js` : dernière version dont une correction du moteur change la tier list. Un résultat calculé avec une version plus ancienne affiche l'avertissement ; il disparaît seul avec le nouveau calcul. À relever à chaque correction de ce genre.

### 1.245.3 : tier list recalculée avec le moteur de la 1.245.1

Les quatre versions (4.8, 4.7, 4.6, 4.5), même règle de calcul. 4.8 : Tribbie B→A, Robin D→C, Ashveil B→A, Sampo D→C ; Ruan Mei 33→37 % (reste D).
Mars 7 (Chasse) et le Pionnier de l'Allégresse sont classés soutiens : l'outil « Guide stratégique » de HoYoLAB (`avatar_number_type`) les y met dans toutes ses équipes relevées, et nos autres rôles y concordent. Mars 7 reste E (15 %).
Le rang se calcule sur le chiffre arrondi qui est affiché. Restent inexpliqués : le bas rang de Ruan Mei et de Mars 7 (« ? »).

### 1.246.0 : DGT des ennemis de la bêta 5.0
- Demande du joueur (31/12/2026) : trouver les DGT des ennemis et boss de la bêta. Aucune source ne les publie : hsr.gachabase.net, hsr.nanoka.cc (4.8.52), FortOfFans/HSRMaps (4.8 seulement), dépôt des données du jeu (4.8.0), Telegram, forums. Les vidéos de la bêta ne sont pas lisibles depuis l'environnement de travail.
- « Approche », deux origines (`JUMELLES` et `degats` dans `tools/beta/ennemis.py`) : 13 attaques reprises de la même attaque (même nom anglais, même texte) d'un ennemi de la 4.8 ; les autres prennent la médiane des attaques du jeu de même rang, même cible et même force annoncée (toutes forces confondues sous 10 exemples).
- Luciole aux braises persistantes : phase 1 = Sam en Combustion secondaire, phase 2 = Cauchemar de l'Essaim avec ses 4 Aiguillons, même ordre d'attaques, deux actions par tour.
- Pas simulés : invocations, VIT de Sam en Combustion, Étourdissement, pertes d'énergie et de points de compétence, « Forte », « Aimanté », cadence de la « Liesse » (la Bête Nian alterne ses deux attaques à son tour).
- À remplacer par les vraies valeurs à la sortie de la 5.0 (`tools/extraire_modes.py`).

### 1.247.0 : plus aucun vrai compte dans le dépôt (2026-12-31)
- Retirés du suivi git et du cache hors ligne : `data/compte.json` (compte de Funkyll), la vitrine enregistrée dans `data/import/`, les combats réels de `data/boss/as-4.7-noeud2.json` et de `data/modes/calage.json` (`runsReelles`). L'historique git n'est pas réécrit : les anciennes versions y restent lisibles.
- `tools/compte-exemple.mjs` : compte inventé (tous les persos, règle de la tier list, 22 améliorations), utilisé par les tests et les outils. `test_sim` compare ce compte à des repères (même tolérance de 160 AV).
- Vrais compte et records : dossier local `prive/`, ignoré par git. S'il est là, `test_sim` rejoue aussi les combats réels ; sinon il écrit « NON VÉRIFIÉ ».
- Workflow « Import UID » et ses deux boutons retirés : ils écrivaient la vitrine d'un joueur dans ce dépôt public. L'import par UID direct et par collage reste.
- `compte.js` reconnaît l'ancienne copie laissée chez un visiteur à ses fiches relevées sur captures, plus à l'UID. UID et pseudos des amis masqués dans les documents.

### 1.247.0 : page Pulls (2026-12-31)
- `ui/pulls.js` : bannières (`data/bannieres.json`, dates et sources officielles ; à tenir à jour à chaque version), puis classement des personnages absents du compte. Sur ordinateur : onglet Pulls ; sur téléphone : tuile dans « Infos du jeu » (4 onglets en bas au plus).
- `domain/avenir.js` + `chercherPulls` (`calcul.js`) : les équipes du compte sont cherchées par `explorer` ; chaque absent prend toutes les places des bonnes équipes, joue ses équipes de référence, puis un membre change autour de lui. Le gain compare la meilleure répartition sans et avec lui sur des combats neufs (16, jusqu'à 64 si l'erreur type dépasse 2 %), en temps logarithmique, en moyenne sur les modes.
- Équipement supposé : niveau 80, E0 (4★ E6), cône facile à avoir, améliorations médianes du compte. Bêta (1601, 1602) : même règle, gain « provisoire » ; le Pionnier Finalité est gratuit, donc pas classé.
- Pure fiction à 0 pour tous : les équipes approfondies employaient toutes des personnages déjà pris par l'autre combat. `choisir` garde aussi les meilleures équipes jouables à côté des autres nœuds.
- Même place si l'écart est inférieur à 1,5 fois l'erreur ; gain sous 1,5 erreur type : compté 0.
- Mesuré : 12 min dans Chromium sur 4 cœurs (34 absents). Deux recherches indépendantes (Node, navigateur) donnent les trois mêmes premiers. Le résultat est gardé personnage par personnage : le calcul s'arrête et reprend.
- Limites : étage le plus dur en difficulté normale, saisons en cours ; un seul personnage ajouté à la fois. `tools/mesure/pulls.mjs` refait l'essai.

### 1.248.0 : un fond par personnage sur PC

105 fonds 2400 × 1080, bêta 5.0 comprise (`assets/img/fonds/`) : affiche officielle sans nom, logo ni étoiles, personnage au centre, décor prolongé des deux côtés. Outils, adresses des affiches et réglages par personnage : `tools/fonds_persos/`.
`ui/personnages.js` : `fond(p)`, et `DECALE` quand une arme ou un compagnon tombait derrière un panneau. Sans fichier (personnage récent), l'illustration revient. Téléphone inchangé.
Affiches de la 5.0 (scène dans un cercle) : `rond.py`. Le joueur a validé les 105 fonds le 31/12/2026.

### 1.249.0 : note du build dans l'onglet Personnages

Bouton « Note du build » sur la fiche (`ui/note.js`), calcul dans `domain/note.js`, banc fixe dans `data/reference/banc-note.json`.
- Banc : pour chaque personnage, sa meilleure « équipe de rêve » de la tier list dans les 4 modes, soit 20 combats joués 10 fois. Alliés, ennemis, bénédictions et graines sont les mêmes pour tous les joueurs.
- Deux chiffres : `reliques` (référence avec les mêmes eidolons et le même cône, donc niveau, traces et reliques seuls) et `force` (référence E0, cône du guide). 100 % = la référence de la tier list, 26 améliorations.
- Lettre : voir 1.253.0.
- Incertitude : environ 1 point (Castorice et Luciole rejouées sur d'autres graines). C'est un choix de présentation, pas une règle du jeu : aucune fiche de revue ne change.
- Après chaque nouvelle tier list : `node tools/tierlist/banc.mjs` (le test le rappelle). Personnages de la bêta : pas de note.
- Classement entre joueurs : 1.250.0.

### 1.250.0 : classement des builds entre joueurs

Accord du joueur le 31/12/2026. Tables `classement_joueurs` et `classement_notes`, fonctions `classement_places` et `classement_liste` : `supabase/classement.sql`, déjà appliqué au projet.
- Volontaire : on s'inscrit depuis la note du build ; se retirer efface tout. L'UID n'est jamais envoyé. Chacun ne lit que ses lignes ; les autres passent par les fonctions, sans identifiant, pour les joueurs connectés seulement.
- Un seul nombre par personnage, à eidolons et cône égaux. Seules les fiches lues par HoYoLAB ou par UID entrent. Seules les notes du même calcul sont classées ensemble : `calcul` dans `banc-note.json` est l'empreinte de 192 combats témoins (`tools/tierlist/temoin.mjs`). Une règle qui ne joue dans aucun de ces combats passe inaperçue : augmenter alors `GENERATION`. Pas d'empreinte du code lui-même : il change plusieurs fois par jour, le classement serait toujours vide. Si un combat témoin change, le test échoue : on relance l'outil, et les anciennes notes sortent du classement jusqu'à ce que chacun recalcule la sienne.
- Limite connue : la note est calculée dans le navigateur, un tricheur peut en envoyer une fausse. À revoir si cela arrive.
- Pas de place « mondiale » au sens du jeu entier : aucune source publique utilisable (Enka demande de ne pas remplir de base avec ses données, Astral Terminal interdit la copie automatique).

### 1.250.1 : le nom du classement est celui du compte connecté

Demande du joueur le 31/12/2026, contre les abus. La base lit elle-même le nom Discord ou Google (`classement_nom`, `classement_inscrire`) dans `auth.identities`, que le joueur ne peut pas écrire ; la page ne l'envoie plus et n'a plus le droit d'écrire la table.
- Discord : noms uniques. Google : c'est souvent le vrai nom, donc il est montré avant de participer ; il n'est pas unique, le second devient « Nom (2) ». Jamais l'e-mail.
- Le nom est lu à l'inscription. Pour le changer : se retirer, se reconnecter, participer à nouveau.

### 1.251.0 : page Classement à part, quatre catégories

Demande du joueur (31/12/2026) : une page comme Pulls, où l'on choisit un personnage et voit qui est premier, avec plusieurs statistiques et E0S0, E0S1, E2S1, sans limite.

- `ui/classement.js` (menu sur ordinateur, tuile d'Infos du jeu sur téléphone ; `?onglet=classement&sous=<perso>`). L'inscription et le calcul restent dans `ui/note.js`.
- `domain/note.js` : `categories` (droits), `ramener` (eidolons, cône et S imposés ; niveau, traces et reliques du joueur gardés), `lignesClassement`. Toutes les catégories ont la même référence (E0, cône du guide S1). E0S0 : le cône accessible de `reference.js`, S5. Un build déjà joué n'est pas rejoué. Contrôle : le même équipement avec E6 et S5 ramené en E0S1 rend 100 % (Castorice).
- Soutien ou soigneur : améliorations utiles / 26 dans les trois catégories fixes, vitesse simulée en « sans limite ». 4★ et Pionnier : pas de cône signature, donc E0S0 et sans limite seulement.
- `data/reference/signatures.json` (`tools/signatures.mjs`) : cône signature de chaque 5★, premier cône du guide HoYoLAB ; Clara, Bailu et Jingliu d'après honkai-star-rail.fandom.com. **À chaque nouveau personnage : relancer l'outil et rejouer l'insertion dans la base.**
- Base (`supabase/classement.sql`) : `classement_envoyer` lit elle-même les eidolons et les cônes du compte enregistré et ignore une catégorie sans droit ; plus aucune écriture directe des notes. Les inscrits et leurs notes sont gardés (catégorie « avant », non montrée), à recalculer une fois. Limite : un joueur peut modifier son propre compte enregistré ; seule une lecture HoYoLAB par le serveur prouverait davantage.
- Les réglages de simulation du joueur (`surcharge`) ne comptent plus dans la note.
- Présentation (deuxième retour du joueur, même jour) : bandeau avec l'illustration du personnage, podium des trois premiers, leurs statistiques dans les mêmes colonnes, pseudo et photo de profil bien visibles. `ui/insigne.js` dessine 1, 2, 3 et les lettres de la note en métal penché, avec une tranche fine (repris après « les chiffres sont laids », puis allégés après « trop massifs » ; références regardées : le « 999 » de l'illustration de Louve d'argent Niv. 999, les places de Super Smash Bros. et Mario Kart Wii, les rangs de Zenless Zone Zero) : S et 1 ont les couleurs du rang S affiché sous elle pendant son ultime (hoyolab.com/article/45544182), A et 2 en or, B et 3 en argent.
- Photo : personnage choisi dans le profil, sinon celle de Discord ou de Google. La base la lit elle-même (`classement_photo`), et rien n'est montré avant que le joueur ait vu et validé.
- Lettres (demande du joueur, 31/12/2026 : égaler le guide donne S, SS et SSS au-dessus) : remplacées en 1.253.0.

### 1.252.0 : noter tout le compte, notes en cartes

Demande du joueur (31/12/2026) : un bouton pour noter tous les builds avec le temps estimé, toujours en arrière-plan, puis une ouverture de cartes de la pire note à la meilleure.

- `ui/note.js` : une seule file (`srt.file`) pour un personnage ou tout le compte. Elle repart au chargement : un téléphone qui met la page en pause ou la ferme ne perd que le personnage en cours. Avancement dans `#bnn`, au-dessus du menu. Un verrou du navigateur évite qu'un second onglet reprenne la même file.
- Temps estimé : combats à jouer × durée d'un combat mesurée sur l'appareil (`srt.vitesse` ; 16 combats d'essai la première fois, puis affinée à chaque note). Les combats restent les mêmes : aucune baisse de qualité.
- `ui/revelation.js` : cartes de l'import (`arrivee.js`), lettre à côté, effet selon la lettre, final sur la dernière carte, « Tout révéler », récapitulatif. « Réduire les animations » mène droit au récapitulatif.
- Une note calculée fenêtre ouverte s'affiche dans la fenêtre, sans carte.

### 1.252.1 : la photo du classement suit celle du compte

Demande du joueur (31/12/2026). `supabase/classement.sql` : `classement_photo_de` lit la photo du compte (personnage choisi, sinon le dernier compte Discord ou Google utilisé) et une tâche `pg_cron` la recopie à 5 h, heure de Paris, été comme hiver. Le bouton « Montrer ma photo » disparaît. Une photo changée sur Discord n'arrive qu'à la connexion suivante avec Discord.

## Notes plus justes (1.253.0)
- Demande du joueur (31/12/2026) : un très bon Phaénon avait B. Il finit ses combats à 92,6 % du guide ; ses limites propres étaient trop serrées (A dès 94 %). Bottes de VIT et sphère d'ATQ au lieu d'ATQ et DGT physiques : c'est tout son écart.
- Barème unique (`SEUILS`, `domain/note.js`) : SSS 105, SS 102, S 99, A 90, B 80, C 70, D 60 % du guide. Attaquant : durée de ses combats.
- Soutiens et survie : `objectifs`, la moyenne de ce que le personnage atteint de chaque objectif du guide (100 % au plus chacun). Avant, 257 % de DGT CRIT rachetaient une VIT de 132 pour 160, et une statistique principale différente coûtait 11 améliorations. Cible : celle du guide pour un palier (VIT, chances d'application, RÉS, recharge, Taux CRIT), celle de l'équipement de référence au même cône pour ce qui compte toujours (PV, ATQ, DÉF, DGT CRIT, Rupture). CRIT d'un soigneur : moitié moins.
- `banc.appoint` : Hysilens, Cygne noir, Sampo, Guinaifen et Luka font moins d'un quart des DGT de leur équipe (mesuré, `tools/tierlist/banc.mjs --appoint`) ; un Sampo sans reliques y valait 90 %. Leur lettre vient des objectifs.
- Le classement ne change pas (`calcul` identique) ; les notes gardées prennent leur nouvelle lettre sans rejouer de combat.
- Cartes : bouton pour passer les E, D et C.

### 1.253.1
- La recharge n'est un objectif que si le guide du jeu ne conseille aucune autre corde (`GUIDES_JEU`). Ruan Mei : Rupture ou recharge. Une stat absente du compte est « non lue » et ne compte pas.

### 1.254.0 : notes par façon de jouer, participation au classement
- **Épreuve** (`domain/epreuve.js`) : soutiens, survie et attaquants d'appoint notés sur les DGT de toute l'équipe (compteur `dgts` de `battle.js`, aucun changement de combat), contre six paires d'élites faibles aux éléments de l'équipe, PV × 50, 6 cycles, danger 0,15. Un soutien n'apporte que 7 à 20 % des DGT de l'équipe : voir l'échelle commune.
- **Styles** (`data/reference/styles.json`, sources HoYoLAB et Prydwen) : chaque équipe connue a sa référence ; la meilleure note est gardée, la fiche montre les autres. Attaquants : le banc entier pour l'équipe principale, un combat sur deux pour les autres. Une équipe où un build sans sous-stat ne perd presque rien n'est pas retenue.
- **Un guide par équipe** (`guide` de `styles.json`, `equiperReference({ guide })`) : 273 équipes officielles HoYoLAB lues avec le build de chaque membre, essayées en combat. Gardé : l'équipe la plus proche, si elle vaut au moins le guide général (à 0,5 point près) et reste à 3 % du meilleur build officiel ; sinon le guide général. `banc: true` : guide de la meilleure équipe d'un attaquant. La tier list garde le guide général.
- **Soigneurs : appui + survie**, à parts égales (accord du joueur, 01/01/2027). Survie : force d'ennemi tenue, 28 forces de × 0,25 à × 4 autour de la `limite` de l'équipe (`tools/tierlist/limites.mjs`), une graine par force. Avec deux paires et cinq forces fixes, un build moyen de Gallagher dépassait son guide (122 %) ; avec six paires, 97 %.
- Builds types (182 équipes, médianes à 0 / 13 / 26 / 34 améliorations) : attaquants 78 / 89 / 100 / 104 %, soutiens 84 / 95 / 100 / 103 %, soigneurs 86 / 94 / 100 / 103 %. Paliers propres aux deux derniers (accord du joueur, 01/01/2027) : A 94, B 85, C 74, D 62 ; S et plus ne changent pas (`seuilsDe` dans `domain/note.js`).
- Temps : la référence « sans relique » ne joue qu'un quart des combats. Compte de Funkyll : 1 725 unités de combat avant les cartes contre 3 020 en 1.253.1.
- **Échelle commune** (`etirer`, `note.js`) : 1 − (1 − part) × max(1 ; 0,5 / (1 − part sans relique)). Le guide vaut 100 %, un personnage sans relique 50 % au plus, comme l'attaquant ordinaire (médiane de 33 : 55 %). Yanqing et Kafka sans relique passent ainsi de 80 et 77 % à 50 %.
- Classement : chaque catégorie a son guide (mêmes eidolons, même cône). Avant, un Pionnier E0 était comparé à un guide E6.
- **Notes dans le compte** (`notesBuild`, `compte.js`) : fusionnées par personnage ; celle qui correspond à la fiche fusionnée gagne, sinon la plus récente. `signature` trie les clés (la base les range autrement). Envoi à la fin de la file ou quand la page est quittée.
- Moteur : `empreinteUlts` compare des nombres au lieu de textes, 5 % plus rapide, témoin identique.
- Référence de la lettre : équipement du guide avec les eidolons et le cône du joueur. Référence du classement : E0 et cône du guide, la même pour tous.
- `data/reference/temps-note.json` : combats de référence livrés, refaits par `node tools/tierlist/temps-note.mjs` après tout changement du témoin, du banc ou des styles.
- `profils.js` : plus de stats plates de reliques inventées pour un personnage HoYoLAB sans relique.
- **Classement** : `supabase/classement-choix.sql` (à lancer AVANT la mise en ligne). Table `classement_choix` ; sans `oui`, la base refuse tout envoi. Nom et photo Google seulement si cochés ; « non » efface tout ; fermer le message n'est pas un oui.

### 1.254.1 — cartes : jamais une lettre ancienne ou provisoire (01/01/2027)
- Signalé par le joueur : cartes ouvertes alors que la bande comptait encore. Son cas était voulu (64 lettres finies, classement en cours), mais deux bugs voisins ont été trouvés et corrigés dans `ui/note.js`.
- `ouvrirCartes` et `reprendreNotes` écartent les notes à refaire (`vieux`) : des cartes gardées avant une mise à jour montraient l'ancienne note.
- Un personnage ajouté pendant le classement remet la file en phase de lettres : ses cartes n'étaient pas comptées, ou s'ouvraient avant sa lettre.

### 1.254.2 — « Tes notes sont prêtes », le classement continue (01/01/2027)
- Texte choisi par le joueur. `bande` et `feuilleNotes` (`ui/note.js`) : une fois les notes prêtes, l'avancement ne compte plus que les places au classement (`avancePlaces`).

### 1.255.0 — page Pulls : soigneurs et soutiens à leur juste valeur (01/01/2027, accord de Funkyll)
- Demande du joueur : trop d'attaquants en tête, soutiens et soigneurs sous-estimés, calcul honnête et sans biais.
- `avenir.js` : note = moyenne sur 16 saisons (4 modes, saison en cours et trois d'avant) du gain du compte, plus le gain de chaque équipe distincte améliorée × (1 − part des dégâts du personnage, `data/reference/parts.json`, `tools/tierlist/parts.mjs`). Aucun rôle, aucun nombre réglé.
- `tempsEquipe` : une équipe tombée garde son temps complet au même rythme, plus les essais perdus que ses combats prédisent (plafond 8 × la limite ; 4 ou 12 donnent le même haut de classement). `tempsCombat` reste la règle des notes ; la tier list en ligne n'est pas recalculée. À décider : les aligner (5 lettres sur 27 et 12 rangs sur 99 changeraient).
- Référence d'un attaquant aidé : 8 combats au moins. Mesuré sur 8 comptes de réglage et 8 de contrôle (`tools/mesure/pulls-duree.mjs`) : sur le contrôle, accord avec l'année suivante 0,36 → 0,43, somme des biais par rôle 1,59 → 1,10 point. Le gain du compte seul prédit aussi bien (0,50 contre 0,48 sur 16 comptes).
- Places : coupure au plus grand écart de points. Durée, téléphone simulé (2 cœurs de serveur) : 1 min 23 s, puis 26 min pour les bannières.
- Menu du haut lisible de 1 000 à 1 920 px (`menus.css`). Hoolay : `hlCondamne` plantait si la cible marquée tombait pendant la frappe (`ennemis-propres.js`).

### 1.256.0 — refonte visuelle d'Infos du jeu, Pulls, Classement et Note du build (01/01/2027, accord de Funkyll)
- Aucun calcul changé : seulement `infos.js`, `classement.js`, `note.js`, `pulls.js`, `ui.json` et `menus.css` (section finale).
- Repères communs : panneaux penchés (`--pen`), `.arc` / `.bdo` (en-tête illustré), `.gal` (cartes), `.cat` (onglets), `.tfi` (haut des fiches). Colonne de gauche de 256 px sur ordinateur.
- Pulls : bannières en panneaux (`.bnr`), meilleur choix illustré, avancement du calcul avant la réponse tant qu'il n'est pas fini.

### 1.256.1 — équipes à la main : 4★ en violet (01/01/2027)
- Signalé par le joueur. Feuille « Choisir mes équipes » (`combats.js`, `rar`) : le fond suit la rareté, dans la liste et dans les places de l'équipe. L'écart datait d'avant la refonte 1.256.0.

### 1.257.0 — la note sur l'icône des personnages (01/01/2027, choix de Funkyll)
- Page Personnages, téléphone et ordinateur : la lettre de la note du build en bas à droite du portrait (`lettre` dans `personnages.js`, `.gri .nt`). Choisie parmi trois aperçus. Rien sans note, en bêta, ou si la note est à refaire.

### 1.257.1 — la surprise des cartes est gardée (01/01/2027)
- Tant que la carte d'un personnage attend d'être ouverte, sa nouvelle lettre n'apparaît ni sur son icône ni sur le bouton « Note du build » de sa fiche (`carteEnAttente` dans `note.js`, liste `srt.cachees` gardée sur l'appareil). Elle apparaît quand les cartes sont ouvertes ou passées, et tout de suite s'il n'y a pas de carte.

### 1.257.2 — ouverture des cartes : de la moins bonne lettre à la meilleure (01/01/2027)
- Signalé par le joueur (B, C, B, C). Le tri suivait le pourcentage seul. Depuis les paliers plus stricts des soutiens et des soigneurs (1.254.0), 84 % vaut C pour un soutien et B pour un attaquant. `ordreCartes` (`domain/note.js`) trie par lettre, puis par pourcentage. Le bouton « Passer au premier B » redevient juste aussi.

### 1.258.0 — page Pulls : bannières limitées en haut (01/01/2027, demande de Funkyll)
- Barre du haut (`limitees` dans `pulls.js`) : bannières avec une date de fin, triées par cette date ; le même jour, les retours, puis les personnages offerts, puis les nouveaux. Ensuite les personnages en bêta, « Bientôt ».
- Sans date de fin (Rin, Gilgamesh, Saber, Archer) : section en bas de page, toujours comptés dans le classement.
- Astra Yao : sa bannière finit le 31 janvier comme celle d'Ellen ; le cadeau de connexion dure jusqu'à la fin de la 5.0 (https://www.hoyolab.com/article/47911800).

### 1.258.1 — page Pulls : zoom sur le visage (01/01/2027, demande de Funkyll)
- `cadrages.js` : `visageDe(id)`, centre du visage dans chaque illustration, vérifié à l'œil pour les 105 images. Un nouveau personnage doit y être ajouté (`test_domaine.mjs` le demande).
- Classe `.vg` (`menus.css`) : garde ce point en vue quelle que soit la forme de la boîte ; zoom au survol centré dessus.

### 1.259.0 — Pulls et Personnages sur très grand écran (01/01/2027, accord de Funkyll)
- Pulls : grande bannière cadrée sur le visage (`.vg`, `visageDe`), vérifiée avec les 105 illustrations ; vignettes découpées par `clip-path` (le `skew` les rendait floues).
- Personnages : colonnes de 17,5 % et 19,4 % de l'écran (`--pg`, `--pd`), 296 et 328 px au minimum. Leur contenu suit `--z` (`taille`, `main.js`) : 1 à 1 920 px, 0,88 au minimum, limité par la hauteur de la fenêtre.

### 1.259.1 — page Personnages : fiche alignée, bêta en tête (01/01/2027, demande de Funkyll)
- Onglets, cadres, statistiques et boutons ont les mêmes bords. Les lignes de statistiques se resserrent (35 à 21 px) quand la fenêtre est basse : les boutons du bas ne sont plus coupés.
- `triePersos` : la bêta en tête pour tous les tris ; à l'ouverture, la fiche montrée reste un personnage du compte.
### 1.259.0 — équipes qui tombent et combats toujours identiques (01/01/2027)
- Notes : `mesuresDe` (`domain/note.js`) utilise `tempsEquipe` à la place de `tempsCombat`, sur tous les combats d'une même case, comme la page Pulls (accord du joueur, 01/01/2027). Un essai perdu compte comme un combat plein, 8 au plus quel que soit le nombre de combats.
- Moteur : l'ordre d'essai des bénédictions de l'Ombre ne dépend plus des combats déjà joués (`simulerMoitie`), et `avantGarde` mélange avec `sample`, pas avec `sort(() => rand() - 0.5)`, dont le résultat change avec le navigateur.
- Mesuré sur deux comptes, règle et moteur ensemble, lettres qui changent. Compte du joueur (58 notes) : Castorice S → A, Feixiao SSS → SS, Gallagher S → A, Sunday B → A, Aventurine SS → SSS. Second compte (65 notes) : Feixiao SSS → S, Dr Ratio C → B, Ruan Mei A → S.
- Toutes les références de la note sont rejouées (`temps-note.mjs --tout`). Nouveau `calcul` : toutes les notes sont à refaire. Page Pulls : `METHODE` passe à 4.

### 1.259.2 — page Personnages : colonnes qui prennent la place libre (01/01/2027, accord de Funkyll)
- `taille` (`main.js`) : parts de 17,5 % et 19,4 % au minimum, plus la place que l'illustration laisse libre (60 % à gauche, 40 % à droite), jusqu'à 30 % et 24 %. Vignettes de 84 px au moins. Le contenu de droite suit `--zd`.
- Fond élargi de (`--pg` − `--pd`) pour rester centré entre les colonnes ; vérifié avec les 105 fonds en 1 920 px.

### 1.260.0 — Combats : « Choisir mes équipes » sur toute la largeur (01/01/2027, accord de Funkyll)
- `composer` (`combats.js`) s'ouvre avec `plein: true` (`coque.js`, classe `#dlg.plein`) : ennemis et faiblesses, équipes, puis liste toujours visible sur ordinateur. Lancer reste désactivé tant qu'une équipe est incomplète. Téléphone inchangé.

### 1.260.1 — flèche de retour sur ordinateur (01/01/2027, bug signalé par Funkyll)
- La refonte cachait toutes les flèches `.bdo .ret` sur ordinateur ; seules celles qui mènent à l'accueil (`data-na`) restent cachées. Visible à nouveau sur un personnage du Classement et dans les rubriques des Infos du jeu.
- Classement : `rendre` garde la position de la liste (`V.y`) ; flèche et bouton Retour du navigateur y reviennent (vérifié à 1 920, 2 560 et sur téléphone).

### 1.261.0 : affiches officielles sur la page Personnages (PC)

Choix de Funkyll (01/01/2027) : l'affiche officielle entière entre les deux colonnes, nom en anglais, devant sa copie floutée ; elle remplace les fonds redessinés de la 1.248.0. 98 images `assets/img/affiches/`, ni retouchées ni redimensionnées, téléchargées par `tools/affiches.py` (adresses dans `affiches.json` : HoYoLAB, Miyoushe, wiki Fandom). Pas d'affiche en anglais pour 1001, 1004, 1101, 1104, 1106, 1108 (chinois). Aucune affiche pour Natasha et les Pionniers Destruction, Préservation et Harmonie : illustration du jeu. Les anciens fonds restent dans `assets/img/fonds/`, sans être affichés. Téléphone inchangé.

### 1.261.1 — Combats : portraits des équipes visibles en entier (01/01/2027, bug signalé par Funkyll)
- Sur ordinateur, hauteur fixe (72 ou 124 px) remplacée par un format 3/2 plafonné à 13 ou 24 % de l'écran, cadré à 17 % du haut : visage en vue pour les 105 portraits, vérifié de 1 366 à 2 560 px.

### 1.262.0 : effet de carte au passage de la souris (PC)

Demande de Funkyll, d'après sa vidéo (01/01/2027) : affiches et cônes de la page Personnages (onglets Cône et Détails, listes, fenêtres) s'inclinent vers la souris avec un reflet arc-en-ciel, en version légère (son choix) : `ui/carte.js`. Dans les cases, la couleur de rareté est passée derrière l'image : seul le cône bouge. Souris seulement, coupé si le système demande moins d'animations.

### 1.263.0 — images à la bonne taille (01/01/2027, demande de Funkyll)
- Cause : le navigateur réduit mal une image plus de deux fois trop grande (portrait de 564 px affiché à 156 : contours en escalier).
- `PETITES` (`images.js`) : largeurs disponibles par dossier ; `tools/images_petites.py` crée les versions réduites (4 722 fichiers, 66 Mo, Lanczos) dans `assets/img/petites/`. `ajuster` choisit, avant le chargement, la plus petite qui couvre la taille affichée et la densité de l'écran ; jamais d'image agrandie.
- Données chargées, mesurées avec le compte d'exemple : Classement 14,0 → 4,8 Mo, Personnages 13,3 → 2,3 Mo (1 920 px) ; « Choisir mes équipes » 34 → 17 Mo (2 560 px).

### 1.263.1 — effet 4 pièces inactif, et contour à l'ouverture des feuilles (01/01/2027, demandes de Funkyll)
- Onglet Reliques : tous les effets de l'ensemble, ceux qui ne sont pas actifs assombris et marqués « pas actif ». Ordinateur et téléphone.
- `ouvre` donne la sélection à la feuille, plus au premier réglage ; le contour revient avec la touche Tab.

### 1.263.2 — fond absent après une mise à jour (01/01/2027, bug signalé par Funkyll)
- Quand la page était redessinée avant la réponse du réseau (compte ou notes qui arrivent), le remplacement de l'affiche manquante n'était plus posé. `secoursFond` est appelé à chaque dessin. Reproduit puis vérifié avec un réseau lent : Pionnier (Destruction) et Robin ; test dans `test_persos.mjs`.

### 1.263.3 — étages plus grands sur les grands écrans (01/01/2027, demande de Funkyll)
- Au-delà de 1 920 px, cristaux, numéros et étoiles grandissent avec la largeur (+50 % à 2 560 px, +90 % au plus), dans les quatre modes. Rien ne change à 1 920 px ni sur téléphone. Les images restent affichées sous leur taille réelle.

### 1.263.4 — bêta en haut des listes des Infos du jeu (01/01/2027, demande de Funkyll)
- `betaEnTete` (domain/beta.js) : les 5 étoiles bêta avant les autres 5 étoiles, les 4 étoiles bêta avant les autres 4 étoiles, les ensembles bêta en premier. Le reste garde son ordre. Test dans `test_beta.mjs`. Onglet « Bêta » (personnages, cônes, reliques et ornements, ennemis), absent quand il n'y a pas de bêta ; les ennemis de la bêta ne sont plus dans « Dans les saisons passées ».

### 1.263.5 — cases des autres cônes alignées (01/01/2027, bug signalé par Funkyll)
- Un bouton étiré centre son contenu en hauteur : avec un nom court, l'image descendait dans la case. L'image est maintenant calée en haut et le nom remplit le reste. Mesuré à 1 920, 2 560 px et sur téléphone : même hauteur d'image dans toutes les cases. Le catalogue de cônes n'avait pas ce défaut ; l'effet de carte n'est pas en cause.

### 1.264.0 — Étage, fenêtres, Pulls et reliques refaits
Aspect validé par Funkyll le 2027-01-01. `avenir.js` enregistre les cycles ou points et la part de victoires avant et après (`rAvant`, `rApres`), sans changer le calcul ni `METHODE`.

### 1.265.0 — Tier list, Classement et tri par note
Aspect validé par Funkyll le 2027-01-01. Rangs et chiffres inchangés. Une note dont la carte n'est pas ouverte reste cachée (`noteVisible`).

### 1.266.0 — Effets sonores
Sons validés par Funkyll le 2027-01-01 sur une page d'écoute. 31 vrais enregistrements CC0 (`docs/sons.md`), fabriqués par `tools/sons/faire_sons.py`, lus par `assets/js/core/son.js` : rien n'est téléchargé avant le premier geste ni à volume nul. Réglage dans Compte › Sons, haut-parleur sur l'écran des cartes.

### 1.266.1 — Lettres de note plus petites sur téléphone
20 px au lieu de 32 (vignettes) et 30 (cartes ouvertes) ; ordinateur inchangé.

### 1.267.0 : retouches de la page Personnages (01/01/2027, demande de Funkyll)

- Affiches : inclinaison seule au passage de la souris, sans reflet. Cônes : reflet mat, sans tache de lumière ; il s'applique aussi à « Tes autres cônes ».
- Onglet Cône : S1 à S5 sont des boutons. Simple aperçu du texte de l'effet (`V.sup`, rien n'est enregistré) : doré = possédé, cadre blanc = regardé ; un autre personnage remet la sienne.
- « Tes autres cônes » : grille à la ligne au lieu d'une bande qui défilait et coupait la dernière case.

### 1.268.0 — Pulls jusqu'à la version connue, moteur, règle et notes ensemble (01/01/2027, demande de Funkyll)
- Version commune : moteur sans hasard caché, règle des équipes tombées (`tempsEquipe`) dans les notes et Pulls. Tier list en ligne encore sur l'ancienne règle (`MOTEUR`, `DATES` dans `tierlist.js`).
- Seulement la saison en cours de chaque mode et celles déjà connues (`combat(mode, apres)`, clé « mode+1 »), bêta comprise (`donneesCombat(compte, true)`). La version vient de `suite` dans `data/bannieres.json` (à changer à chaque version) ; la page dit, avant le calcul, pendant et dans les fiches, jusqu'où il va et quel mode n'a pas encore sa saison.
- `classer` : note = saisons simulées + tier list comptée comme trois saisons par mode. La tier list répartit autrement les points mesurés, sans en ajouter ; celle de la saison en cours ne sert que si le personnage n'en a pas d'autre ; personnage absent (bêta) : la moyenne.
- Vérifié sur 16 comptes tirés au sort (`tools/mesure/pulls-tier.mjs`), accord avec les 24 à 48 semaines suivantes : 0,63, contre 0,58 pour quatre saisons rejouées (+0,04 ± 0,05 : pas de différence prouvée) et 0,48 pour la saison en cours seule (−0,11 ± 0,05).
- Plus rapide : saisons calculées ensemble (`partager`), combats gardés d'un calcul à l'autre (`garderCombats`, cache « pulls »), résultat gardé dans le compte et lu sur un autre appareil (`meilleurPulls`), bande d'avancement sur toutes les pages (`bandePulls`).
- Limites : les DGT des ennemis de la bêta sont estimés ; aucune saison 5.0 connue pour l'Arbitrage.

### 1.268.1 : base de la contre-rupture (02/01/2027, accord de Funkyll)
- `BASE_CONTRE` dans `kits-beta.js` : base par niveau, 1 600 au niveau 80 au lieu de 3 767,55. Source : table publiée par Seele Leaks le 24/12/2026 avec le fichier `FinalityBreakDamage.json` (bêta 4.8.51), https://opentg.ai/c/Seele_Leaks/lv-base-lv-base-lv-base-1-42219. Elle sert aux capacités, à la contre-robustesse pleine, à la Rupture et à la rupture extrême devenues contre-rupture.
- Contre-robustesse pleine et Rupture devenue contre-rupture : plus de multiplicateur d'élément (feu × 2). Une seule source : github.com/Phap-Lee/ALL-FOR-FIREFLY, `docs/ENGINE.md` § 5zh.
- Reste « approche » : aucun chiffre comparé à une vidéo ; pour la rupture extrême devenue contre-rupture, le multiplicateur gardé n'est pas prouvé ; images de formule de Seele Leaks non lues.
- Équipes sans personnage de la Finalité : résultats identiques avant et après.

### 1.268.2 : quatre écarts des kits de la bêta (02/01/2027, accord de Funkyll)
- Ensemble 136 : son bonus de DGT CRIT d'équipe compte aussi quand Luciole • Luminescence le porte ; deux porteurs s'ajoutent (le texte ne dit pas « sans cumul »).
- Barre de robustesse vidée (`encRupture`, `perce`) : PÉN de RÉS de Luciole E4 et de l'ultime d'Apatris, DÉF ignorée de l'ensemble 135 et du cône 23068, + 20 % du cône 23070. Zones confirmées par les images de formule de Seele Leaks (4.8.51 v1), transmises par Funkyll.
- Suivi du Pionnier : le coup supplémentaire compte pour 5 de robustesse et la retire. Les 5 points sont sur hsr.gachabase.net/characters/8011/nickname/beta ; leur lien avec ce coup est déduit.
- Textes : static.nanoka.cc/hsr/4.8.52/en/{character,lightcone,relicset}. Équipes sans personnage de la Finalité : résultats identiques avant et après (3 équipes, Ombre et Chaos, 40 combats).

### 1.269.0 : notes gardées après un import, sons, anglais (02/01/2027, demande de Funkyll)
- Notes : `signature` (compte.js) comptait `importeLe`, `kitForce` et `nonLu`, réécrits par chaque import. Une Voie relue en arrière-plan reçoit une date à la milliseconde : sa note était à refaire après chaque lecture ; les autres, à un import d'un autre jour. `noteAJour`, dans `fusionner`, reprend les notes d'avant quand le build n'a pas changé.
- Sons : plus rien au simple clic (touche, onglet, choix, feuille ouverte ou fermée, garder ou retirer, lancer, bouton Stellaire), 10 fichiers retirés ; volume par défaut 40 %. Restent les cartes, l'import, le résultat d'une recherche, les messages et l'essai du volume.
- Anglais : « rate » (verbe) et « rating(s) » (nom) remplacent grade et score pour la note d'un build. Français inchangé.
- Fenêtres sur ordinateur : couleurs écrites en dur pour le papier clair (`#152033`, `#fff` sur `--enc`) remplacées par `--enc` et `--pap`, qui suivent le thème. Contraste mesuré sur 11 fenêtres et 3 thèmes : plus rien sous 3,5.

### 1.269.1 : règles de la Finalité d'après Clockwork Princess (02/01/2027, accord de Funkyll)
- Source : image « Path of Finality Mechanics 5.0v1 », transmise par Funkyll. Fiche d'un créateur, une seule source : reste « approche ».
- Meneur : le personnage de la Finalité le plus à gauche de l'équipe (`meneur`). Si le Pionnier mène avec Luciole : ses gains d'énergie, son Chœur, pas de « Songe » ni de + 30 % d'effet de Rupture, une contre-robustesse par ennemi et par Chœur.
- Robustesse vidée : contre-rupture de Luciole en plus, surplus gardé pour la suivante (`rompue`, `contreRupture`) ; DGT sur la robustesse max entière, même en « Songe ».
- + 100 % de récupération d'énergie de la Finalité pour les attaques de Luciole seulement. Le Chœur finit si le meneur tombe.
- Une attaque qui rompt au milieu de ses coups comptait deux fois pour l'énergie de la Finalité et les « Lueurs de braise » : corrigé.
- Les DGT de contretemps subis en plus (Pionnier meneur, son E1) comptent aussi sur une robustesse vidée.
- Hypothèse : la Rupture et la contre-rupture qu'elle déclenche donnent chacune des « Lueurs de braise » (A2 de Luciole).
- Mesure (40 combats, E0, Ombre, 2 moitiés, Luciole / Pionnier / Dahlia / Ruan Mei) : 3 567 et 3 713 avant, 3 638 et 3 762 après ; Pionnier placé à gauche : 793 et 1 706. Équipes sans Finalité : identiques.

### 1.269.2 : boîtes de dialogue sombres sur ordinateur (02/01/2027, demande de Funkyll)
- `dialogue()` (dom.js) ajoutait sa boîte à la fin de la page, hors de `.lay` : elle ne recevait pas les couleurs sombres des feuilles d'ordinateur et gardait le papier clair du téléphone. Elle s'ouvre maintenant dans `.lay` et partage les variables de `#dlg`. Concerne « Nouveautés », la fiche d'équipe, la fiche de personnage, la run notée et le combat simulé. Les champs à remplir suivent aussi le thème.

### 1.270.0 : valeurs de superposition des cônes en couleur (02/01/2027, accord de Funkyll)
- `parCone` (`coque.js`) compare les textes des 5 superpositions et colore les nombres qui changent : doré pour celle du joueur, vert pour un aperçu. Funkyll a choisi la couleur seule, sans l'ancienne valeur barrée.
- Sert dans l'onglet Cône d'un personnage, la feuille d'un cône possédé et Infos du jeu. Vérifié dans le navigateur sur les 174 cônes, en français et en anglais.
- Cône 22006 : le texte brut « {M#…}{F#…} » s'affichait dans l'onglet Cône, corrigé.

### 1.270.1 : « Choisir mes équipes » défile de nouveau sur ordinateur (02/01/2027, demande de Funkyll)
- La fenêtre `#dlg.plein` n'avait plus de hauteur fixe, seulement un maximum : son contenu prenait toute la longueur de la liste (2 600 px), rien ne défilait et l'équipe 2 passait sous l'écran. Hauteur fixée dans `menus.css`, mesurée à 1366, 1920 et 2540 pixels de large.

### 1.270.2 : images nettes dans Infos du jeu et Pulls, boss de la bêta à part (02/01/2027, demande de Funkyll, choix « Tout publier »)
- Infos du jeu : images plus petites que leur panneau, donc étirées. Nouvelles sources, sans retouche : static.nanoka.cc/assets/hsr, `monsterfigure/Monster_5035010` (Ennemis) et `Monster_5035020` (Donjons) en 2048, `lightconemaxfigures/23044` en 904 × 1260, cadre blanc coupé (Cônes) ; Bêta prend l'illustration entière du premier personnage.
- Pulls : le fichier de 720 pixels, affiché à 648, était réduit deux fois et flou au survol. `petite()` garde une marge de 1,25 pour les grandes illustrations et une largeur de 1080 est ajoutée.
- Bêta : sections « Boss » et « Ennemis », même rang que le filtre de la page Ennemis.

### 1.271.0 : chercher autour de ses personnages, inclure la bêta (02/01/2027, accord de Funkyll)
- « Choisir mes équipes » devient « Choisir mes personnages » : dès un personnage placé, « Trouver les autres » lance la recherche avec lui dans cette équipe (`fixes`, un tableau par équipe, de `combats.js` à `explorer`). Toutes les équipes jouées le contiennent ; les équipes de départ sont remaniées autour de lui. Grille pleine : 100 combats, comme avant.
- Les personnages choisis à la suite restent dans l'équipe touchée (place ou nom de l'équipe) ; l'autre équipe seulement quand elle est pleine.
- Réglages de la recherche : « Inclure la bêta 5.0 », désactivé par défaut, gardé avec le scénario (`srt.scenario-eidolons`). `vivier` n'écarte plus la bêta : elle n'y entre que si `chercher` la prête. Son équipement prêté n'est jamais changé, et un résultat avec elle ne devient pas un record.
- Moteur de combat inchangé ; sans personnage imposé ni bêta, la recherche joue exactement les mêmes équipes.

### 1.271.1 : décors des bannières de la tier list (02/01/2027, demande de Funkyll, rendu validé)
- Ordinateur : le numéro 1 est montré dans son affiche officielle (`assets/img/affiches`), plus large que le bandeau et glissée sur son visage. Point du visage de chaque affiche dans `cadrages.js` (`visageAffiche`). Sans affiche (Natasha, Pionniers Destruction, Préservation, Harmonie) : l'illustration détourée, comme avant. Calcul de la tier list inchangé.

### 1.272.0 : accueil de Combats sur ordinateur (02/01/2027, version A choisie par Funkyll)
- `tableau` (`combats.js`) : en grand, le mode avec le plus d'étoiles à prendre, puis la saison qui finit le plus tôt ; son bouton ouvre l'étage manqué. À côté : les trois autres modes, les bannières datées (`data/bannieres.json`) et les cinq prochaines dates. Sans étoiles importées : la saison qui finit le plus tôt.
- Boss en grand : `assets/img/ennemis_hd` (static.nanoka.cc, saisons en cours et suivantes) ; absent, l'image habituelle. `HAUT` : hauteur à montrer quand la tête n'est pas en haut de l'image.
- Téléphone et nouveau visiteur : inchangés. La vraie page d'accueil du site reste à choisir (3 versions à proposer).

### 1.272.1 : l'onglet Combats ouvre son accueil (02/01/2027, signalé par Funkyll)
- Depuis une autre page, le menu rouvrait le dernier mode (`dernierMode`, retiré) : l'accueil de Combats n'était presque jamais vu. Même règle sur ordinateur et téléphone.

### 1.273.0 : nouvelle page Classement (02/01/2027, design choisi par Funkyll après trois puis quatre maquettes)
- `classement.js` : une seule page au lieu d'une grille et d'une fiche. Liste à gauche (à rattraper, premier, pas classés, les autres ; bande à faire glisser sur téléphone), personnage choisi à droite (`?sous=`), d'abord celui où un autre joueur est devant.
- `course` : chaque joueur à sa note, repère à 100 % (build du guide), et la photo du joueur qui avance avec le % (`--pos` et `--num` animés ensemble en CSS). Elle part quand la barre est à l'écran, une fois par personnage et catégorie. Deux notes proches : les étiquettes s'écartent (`--e`, `--s`).
- `ecarts` : moi, l'autre (le premier, ou le deuxième si je suis premier) et l'écart. Sans affiche officielle (Natasha, premiers Pionniers) : l'illustration détourée.
- Catégories nommées (Build seul, Avec cône signature, E2 et signature, Compte réel), le code E0S0 dessous. Base et calcul inchangés.

## 8 bis. En attente (à reprendre quand l'utilisateur est chez lui — noté le 2026-12-15)

- **Demande du joueur (2026-12-24) : 0 fiche jaune.** Toutes les entrées « approche » de `data/reference/revue/` (boss, ennemis, personnages, modes, mécaniques) doivent devenir exactes : lire le fichier du jeu, corriger le code, puis changer le statut avec la source ; jamais par motif sans relire. Départ : 2 134 « approche » (persos 350, ennemis 1 735, modes 22, mécaniques 27), 984 « absent », 42 « faux ». Ordre : mécaniques et modes, persos, ennemis des saisons en cours, le reste.

- **Traduction anglaise du site entier** (demande du joueur, 2026-12-24) : anglais par défaut à l'arrivée, français au choix. À faire juste après la refonte (1.172.0).

### Pistes fermées sur l'étiquette DamageCarry (2026-12-30, ne pas refaire)
- `ExcelOutput/GridFightRoleAutoWeight.json` (`OverWriteDamageCarry`) donne une valeur par personnage, mais seulement pour la Guerre des devises : c'est un remplacement (-1 pour ceux qui jouent à l'arrière, attaquants compris). Elle met Hysilens (80) devant Kafka (60), alors qu'en mode normal les joueurs voient toujours Kafka passer avant (miyoushe 69635905, 69790957). Elle ne prouve donc rien pour les modes normaux.
- Vidéos sans choix lisible entre deux attaquants : miyoushe 60884993, 63105565 (un seul attaquant par équipe), 66026812 (Hoolay, un seul attaquant), 77485139 (Guerre des devises).
- Record de l'Arbitre III 1103 n1 du compte de contrôle (5 cycles) : 0,2 à 0,3 % de 4 000 combats de la 1.208.0 à la 1.238.0. Le mesurer avec 4 000 combats, pas 200.

### Revue du simulateur : dernière passe de l'agent (après Mémoire du chaos et Fantômes) — demandé le 2026-12-17
- Phaénon : kit (KITS.phainon) à comparer aux tables du jeu (Cavalier III de l'Arbitrage, Mémoire du chaos).
- Arbitrage : Joie suprême (Mécanoïde épéiste, BattleEvent 60061, valeurs de charge non résolues) ; Asat Pramad, Murata, Personnel bananacadémique ; Yabuli (Lysisgénèse ; la réduction flottante ne concerne que la variante d'histoire 5034011) ; Marteau et l'Enclume (bouclier posé sur soi) ; b-s10, b-autres, n-invocations, e-cav2 / e-cav3 / e-roi ; objectif F = 1 (1,5 aujourd'hui).
- Fiction pure : déficit de DGT restant (F = 2,3), saison précédente 2027, capacités propres des ennemis.
- Tout ce qui restera « approche » après les passes Mémoire du chaos et Fantômes.
- Relevés de l'agent (2026-12-17), à implémenter :
  - Chevalier d'argent (Fantômes 3022 nœud 3, boss 302401304, Config/ConfigAbility/Monster/Monster_W2_Argenti_00_Ability_IF.json, IA Monster_W2_Argenti_00_AI_IF.json, compétences 301-326) : DamageSplit (20 % sur la cible / 80 % au boss, retiré à la Rupture de la cible), Protect (NoWeakness + DÉF bonus à 5 ennemis vivants, hachage 1849530227), SuperArmor jusqu'à la Rupture puis SuperArmorBreak, Boss_Enhance (tue les autres ennemis en sortie de Rupture), Totems Monster_W2_ArgentiTotem_00/01/02. Résoudre les hachages (/tmp/rh.py).
  - Hoolay (Mémoire du chaos) : Folie lunaire / Colère dans Monster_W2_Lycan_00_Ability.json (RageControllerV2, RageMarkV2, RagePhase1Mark, BattleEventAbility_Monster_Lycan_Rage*) et Monster_W2_LycanKing_00_Ability.json (SummonMonster 50/50 puis 75/25, DelayRatio dynamiques) ; Colère = Wolf_AttackCount jusqu'à Wolf_MaxAttackCount sur OnListenAfterAttack de TeamDark ; boss.json garde encore du wiki (VIT des loups 0,3, compte à rebours 105, avances 0,85 / 0,77, VIT par loup 0,05).
  - Phaénon : A4 généralisée (fait) ; durée des 8 tours (Skill03_BattleEvent, hachage 696029444 non résolu).
  - Chevalier d'argent : équipe réelle du nœud 3 = Hysilens / Kafka / Ruan Mei / Dan Heng • PT (2 709 pts, ≈ 1 290 AV) ; modèle 1.110.0 : 3 440 (≈ 560 AV). Journal : la Rupture fait chuter le boss très vite (36 % → 0 en 67 AV) ; vérifier la vulnérabilité en Rupture (+100 % ?), les PV de la phase 2, les DoT sur les statues, la défense de la Protection.
  - Chevalier d'argent, mesures du 2026-12-17 : jamais cassé + sans Frénésie = 2 740 pts (≈ 1 267 AV, réel 2 709) ; simulation normale 3 440-3 470 (2 Ruptures à 231 et 533 AV). Robustesse retirée au Chevalier (une run) : Draco de Dan Heng • PT (suivi, 20 en zone) 570, ultime Hysilens 330, ultime DH•PT 270, basique DH•PT 225, compétence Hysilens 225 ; Kafka 0, Ruan Mei 45 (statue). Le joueur : « Kafka et Ruan Mei ne peuvent pas endommager sa barre donc c'est long ». Pistes : fréquence réelle du Draco / robustesse de ses coups, Protection (ClearWeakness / MuteBreak tant que 5 ennemis vivent) et statues qui meurent trop vite (la 1re Lance meurt à 55 AV après sa Rupture), Frénésie en ×10 (testée seule : sans effet tant que les Ruptures restent), robustesse (810 + StanceModifyValue) / 3 = 300 (extracteur à corriger pour 478 monstres, à valider), Braises destructrices (MazeBuff 3110018 : Rupture d'un ennemi à Protection inébranlable → dissipe les contrôles et active l'ultime de tous les alliés ; DGT de compétence subis +25 %, comidégâts +15 %).

### Réglage « Façon de jouer » : auto-combat ou à la main (2026-12-25, demandé par le joueur)
Sur la fiche de Phaénon et de Robin (`modeMain`, auto par défaut). Phaénon à la main : pas de Calamité tant que l'ennemi principal est en Rupture. Robin à la main : ultime gardé jusqu'à ce que chaque autre allié ait joué une fois.
60 combats, F = 1, médiane (p10-p90), auto → Phaénon seul → Robin seul → les deux :
- Chaos 1036, nœud supplémentaire (réel 7 cycles) : 15 (13-17) → 12 (10-14) → 13 (12-15) → 10 (9-13) ;
- Ombre 30213, première moitié (réel 3 816) : 3 744 → 3 744 → 3 793 → 3 793 (3 792-3 811) ;
- Arbitrage III (réel 6 cycles) : 7 → 7 → 6 → 6 (45 % de victoires en auto, 55 % avec Robin).
Reste ouvert : 10 cycles pour 7 au Chaos 1036 ; attendre les bonus de Sunday et de Robin avant l'ultime de Phaénon n'est pas codé.

### Idée d'origine : réglage « joueur expérimenté » (2026-12-16)
Le joueur l'approuve pour plus tard, sans le faire maintenant. Il s'agit d'appliquer les réflexes d'un joueur qui reprend la main, à comparer avec l'auto-combat :
- l'ultime de Robin est gardé jusqu'à ce que tous les autres aient joué, puis tous rejouent (avance 100 %) ;
- pas de Calamité de Khaslana quand un ennemi est en Rupture ;
- attendre les bonus de Sunday et de Robin avant l'ultime de Phaénon.

Mesuré sur la Mémoire du chaos 1036, nœud 3 :
- auto-combat : 11 cycles ;
- pas de Calamité en Rupture : 10 ;
- Robin gardé, seul : 11 ;
- les deux réflexes ensemble : 9 (8-10) ;
- réel : 7.

Pour les tests, les variantes passaient par des drapeaux globaux, ensuite retirés : ROBIN_ATTEND, SANS_CALAM_RUPT, MANUEL.attendre.
- **Comptes Supabase** (modèle : dépôt Funkyll7/tournoi-2v2, `db.js`, `supabase-discord.sql`) : connexion Discord (`signInWithOAuth`), table `comptes (user_id uuid pk → auth.users, data jsonb, maj timestamptz)` en RLS `user_id = auth.uid()`, mode local inchangé sans connexion. Remplace la synchro GitHub (jeton en localStorage, `data/compte.json` lisible dans un dépôt public). Question ouverte : nouveau projet Supabase ou celui du tournoi.
- **HoYoLAB** (d'après genshin.py, seriaati, 2026-12-14) : `https://bbs-api-os.hoyolab.com/game_record/hkrpg/api/` + `avatar/info?need_wiki=true` (tous les persos : niveau, eidolons, traces, cône, 6 reliques et sous-stats), `challenge` (MoC), `challenge_story` (PF), `challenge_boss` (Ombre), `challenge_peak` (Arbitrage) ; paramètres `role_id`, `server` ; en-tête DS (sel international `6s25p5ox5y14umn1p61aqyyvbvvl3lrt`, md5 de `salt=…&t=…&r=…`) ; cookies `ltoken_v2` + `ltuid_v2`. Pas d'appel direct depuis le navigateur (CORS, cookies) → fonction Edge Supabase qui garde les cookies chiffrés. Risques : API non officielle, captcha (retcode 1034) possible depuis un serveur. Non testé (réseau du bac à sable sans accès à hoyolab.com). Garder Mihomo en secours.
- Ordre convenu : 1. comptes Supabase + migration ; 2. fonction HoYoLAB + « Lier mon compte » ; 3. import auto des persos et des runs réelles (comparaison sim / jeu).

## 9. Limites connues
### À vérifier en jeu (valeurs retenues le 2026-12-14, sources contradictoires)
- Énergie de la compétence d'Asta et de Sampo : 30 au total (6 par coup × 5) gardé.
- Qingque : énergie de la compétence +1 gardée ; main pleine (4 tuiles) = compétence utilisable sans pioche.
- Énergie des ATQ de suivi : Jade 10, Herta 5 (ajoutées en 1.66.2), Dr Ratio 5, Xueyi 6 (Prydwen).
- Micha : compétence = +1 frappe et +1 énergie d'ultime par PC (cumul via depensePC gardé) ; robustesse par frappe de l'ultime.
- Luocha : zone 2 tours pleins après la pose (buffs.field 3 décompté au début de son tour).
- Welt : trace Jugement 5 × 72 % ou 72 % ; Castorice : ultime à 50 % de Nouvelle pousse pendant une Rupture ; Aha : Dette d'Allégresse, E2.
- Archer : coût en PC de la compétence (1 gardé).
- Ex de Jing Yuan (+240 % aux seules frappes du Seigneur ?) ; Ex de Dan Heng • IL (robustesse 30 supposée) ; Rin (E1, E6) ; Himeko • Nova A6 ; Gilgamesh E1 ; Perle E1 ; Evanescia (énergie en excès) ; Sparxie (PC de la compétence) ; A6 du Pionnier Allégresse.
- Corrosion de la Voracité (observation du joueur, à vérifier) : retour à ~50 % de vie, puis ~25 % au retour suivant ; DÉF réduite pendant la Corrosion ? Le modèle (données du jeu) : retour avec PV max = 80 % des PV d'origine (niv. 3), PV −200 % des DGT donc ≈ 40 % de PV « effectifs », PV max −50 % de la perte → retour suivant à la moitié. Aucune baisse de DÉF dans les textes du jeu (MazeBuff), non simulée.
- Arbitrage : PV de la phase 2 de Yabuli (×2 du wiki ?) ; nombre d'actions par tour d'Asat Pramad.
- Trêve des combats (Fiction pure Fever) : multiplicateur d'une instance (3,5 lu dans ParamList, non légendé) — relever un coup en jeu.


- Mode rencontre : mécaniques propres à chaque boss non modélisées (invocations comme les bras,
  états spéciaux, phases multiples : un seul jeu de PV par ennemi) ; malus posés « sur le boss »
  par les kits appliqués à tous les ennemis ; IA ennemie = séquence du jeu en boucle (voir #48).

- Un seul boss simulé (AS 4.7, Nœud 2). Le Nœud 1 se note mais ne se simule pas.
- Kits simplifiés (rotations fixes, pas de choix de cible fin). Tous les persos du jeu ont
  un kit écrit à la main ; ceux marqués « approché » au §5 ter gardent des parts non simulées.
- Eidolons : exactes pour les kits écrits à la main ; approchées (≈) ou absentes (–)
  pour une partie des E1/2/4/6 des kits génériques (voir la fiche de chaque perso).
- Cônes : seulement Souvenir, Harmonie, Abondance, et seulement ceux aux effets
  vérifiés ; plusieurs effets sont simplifiés (champ `approx` du catalogue).
- Politique de jeu fixe (ultime dès que prêt, cibles fixes) : d'où le garde-fou
  « timing ».

- 2026-12-22 (Arbitrage, aucun changement de code ni de calage) : F arbitrage reste 1,5. Mesure à F=1 (6 graines) : Cav I 3 cycles (réel ≤2), Cav II 5 (OK), Cav III perdu à 75 % (réel gagné en 5). « Chaos en milieu de partie » (BattleEvent 30502/30503 [0,5 ; 7 ; 4 ; 0,5]) et ratios PV InfiniteEliteGroup déjà conformes. Cav I : Yabuli dure ≈450 AV en sim (barrière 1 de 140 à 297 AV, phase 2 à 349, barrière 2 454→543) ; reste à relever la condition de MCommon_Monster_Floating_DamageReduceController (PassiveSkill04 [0,3 ; 0,2 ; 0,98 ; 1]) et l'effet exact des comidégâts sur la barrière. Cav III : vague 1 vidée à 454 AV, vague 2 (Personnel bananacadémique) n'en perd que 30 % en 200 AV : DPS agrégé ≈1,45× trop bas, source non identifiée. BattleEvent 60061 (ParamList [0,08 ; 0,3 ; 8 ; 0 ; 0,3], Asat Pramad) non branché : lien avec « Joie suprême » non prouvé. Hash 696029444 toujours non résolu.
