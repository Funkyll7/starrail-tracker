# PROJET.md — carte du projet FunkyllRail

> **À tenir à jour.** Toute modification qui change un fichier, une donnée ou une
> décision listée ici met ce document à jour dans le même commit.

## 1. En une phrase

Un site statique (GitHub Pages, modules ES, aucun build) qui garde le compte
Honkai: Star Rail dans `data/compte.json`, simule le Nœud 2 de l'Ombre
apocalyptique 4.7 et dit quelles sous-stats farmer pour atteindre un score.

## 2. Arborescence

```
index.html                  coquille ; la liste `modulepreload` sert AUSSI au pré-cache de sw.js
manifest.webmanifest        PWA (installable)
sw.js                       cache hors ligne : réseau d'abord pour html/js/css/json
assets/css/style.css        toute la mise en forme (thème sombre or / bleu nuit)
assets/img/                 favicon.svg, icônes PNG (générées par PIL, cf. §8)
assets/js/
  config.js                 dépôt, clés localStorage, UID par défaut, URL Mihomo, boss
  main.js                   démarrage, onglets, lien compte ↔ synchro
  core/dom.js               h() / remplir() / dialogue / toast / formats FR
  domain/
    compte.js               modèle du compte + FUSION (cf. §4)
    sync.js                 écriture GitHub (Contents API), import via Actions
    mihomo.js               import UID : appel, lecture du JSON, fusion avec l'existant
    calcul.js               promesses vers le Web Worker (repli fil principal)
    sim/
      battle.js             LE SIMULATEUR (portage de tools/battle.py)
      profils.js            perso du compte → stats du simulateur (+ bonus conditionnels)
      palier.js             optimiseur « quels rolls pour tel score »
      worker.js             exécute battle/palier hors du fil principal
  ui/
    commun.js               éléments, bonus, badges, champs, histogramme, barre de progression
    persos.js               onglet Compte (import UID, fiches, édition)
    equipes.js              onglet Équipes (simulation, comparaison, combat détaillé)
    runs.js                 onglet Runs (bilan, comparaison au simulateur)
    palier.js               onglet Palier (optimiseur, liste de farm)
    reglages.js             onglet Réglages (jeton, sauvegardes, calage)
data/
  compte.json               LE COMPTE (écrit par le site)
  boss/as-4.7-noeud2.json   mécaniques, ensemble calé, runs réelles de référence
  import/                   réponses Mihomo brutes écrites par le workflow Import UID
.github/workflows/import-uid.yml   secours d'import côté GitHub
tools/
  battle.py                 RÉFÉRENCE Python du simulateur
  calibrate.py              calage (H, K, Hh) sur les runs réelles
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

## 4. Données : `data/compte.json`

```jsonc
{
  "version": 1, "maj": "ISO", "source": "site starrail-tracker",
  "joueur": { "uid", "pseudo", "niveau", "maj" },
  "personnages": {            // clé = kit du simulateur s'il existe, sinon nom normalisé
    "castorice": {
      "id", "gameId", "nom", "kit", "kitForce", "element", "voie", "rarete", "niveau", "eidolon",
      "cone": { "nom", "s", "niveau" },
      "sets": [{ "nom", "n" }],
      "stats": { "hp", "atk", "def", "spd", "cr", "cd", "dmg", "brk", "err", "ehr", "res" },
      "base": { "hp", "atk", "def", "spd" },          // perso + cône, pour convertir les %
      "reliques": [{ "slot": 1-6, "nom", "set", "niveau", "main": { "k", "v" }, "subs": [{ "k", "v", "n" }] }],
      "source": "uid | manuel | captures | liste | uid+manuel", "importeLe", "notes", "maj"
    }
  },
  "equipes": [{ "id", "nom", "mode", "noeud", "membres": [ids], "buff": "force|innervation|momentum", "notes", "maj" }],
  "runs":    [{ "id", "date", "mode", "noeud", "equipe", "membres", "buff", "score", "av", "p1", "notes", "maj" }],
  "palier":  { "objectifTotal", "scoreNoeud1", "confiance", "equipe", "maj" }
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

### Vérification (2026-11-29)

| Run réelle | AV réel | Simulé (médiane, p10–p90) |
| --- | --- | --- |
| Castorice / Pionnier / Tribbie / Luocha, Force | 1255 (record) | 1396 (1271–1803) — le record est une bonne run |
| Castorice / Sunday / Pionnier / Luocha, Force | 1632 | 1644 (1471–échec) |
| Castorice / Pionnier / Tribbie / Luocha, Innervation | 1385 | 1398 (1225–1516) |

Python et JS donnent les mêmes médianes à quelques AV près (seul le générateur
aléatoire diffère).

## 6. L'optimiseur de palier (`domain/sim/palier.js`)

Glouton : à chaque étape, on essaie +2, +4 et +6 rolls de chaque sous-stat utile de
chaque perso, et on garde le meilleur gain **par roll** au quantile visé (médiane pour
« 1 run sur 2 », etc.), la moyenne servant de départage. Le temps de victoire avance
par paliers (un tour de plus ou de moins) : d'où les essais à +4 et +6. Toutes les
évaluations rejouent les mêmes graines (nombres aléatoires communs).

Un roll = la valeur MOYENNE d'un roll 5★ (90 % du max) : PV %/ATQ % 3,888 ;
DÉF % 4,86 ; VIT 2,3 ; CRIT 2,916 ; DGT CRIT / Rupture 5,832. Les % de PV/ATQ/DÉF se
convertissent avec `base` (exacte après import UID, estimée à 45 % du panneau sinon).

## 7. Import UID

`https://api.mihomo.me/sr_info_parsed/{uid}?lang=fr` — vitrine du profil uniquement.
Pourcentages en fractions ; `attributes` = base perso + cône, `additions` = tout le
reste ; stat finale = somme des deux. Les bonus 2p et 4p d'un set arrivent en deux
lignes (on garde le max). Le Pionnier a les ids 8001–8008 (Souvenir : 8007/8008) et
un nom qui peut être le pseudo du joueur : on se fie à l'id.

Le CORS de l'API n'a pas pu être vérifié depuis l'environnement de développement :
d'où les deux secours (collage, workflow GitHub).

## 8. Décisions et journal

- **2026-11-29** — création. Formule de DÉF des attaques du boss corrigée (la version
  Python d'origine l'avait inversée) ; calage resté dans le bruit après correction.
- **2026-11-29** — dépôt public (choix de l'utilisateur, comme Funkylldex) ; saisie
  manuelle + import UID ; périmètre v1 : compte, équipes, runs, palier Nœud 2.
- Icônes : générées par un petit script PIL (étoile dorée, rail bleu) ; le SVG est la
  référence.

## 9. Limites connues

- Un seul boss simulé (AS 4.7, Nœud 2). Le Nœud 1 se note mais ne se simule pas.
- Kits simplifiés (rotations fixes, pas de choix de cible fin) ; plusieurs persos
  possédés ne sont pas modélisés (Aha, Phainon, Kafka, Dan Heng • PT, Luciole…).
- Eidolons et cônes ne changent le modèle que là où c'est codé (Tribbie/cône) ; les
  stats du panneau, elles, sont toujours prises en compte.
