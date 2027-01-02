# Sons du site

21 sons dans `assets/sons/` (environ 450 Ko en tout, aucun au simple clic, aucun téléchargé avant le premier geste ni quand le volume est à zéro).
Fabriqués par `tools/sons/faire_sons.py` : la recette de chaque son y est écrite (prises, hauteur, niveau). Méthode : skill `real-sfx` de Clipwing
(vrais enregistrements, choc posé sur l'image exacte, niveaux mesurés par rôle, réponses de la même famille variées).

Lecture : `assets/js/core/son.js`. Réglage : Compte › Sons (0 à 100 %, 40 % par défaut, `srt.son` dans le navigateur) et haut-parleur sur l'écran des cartes.

## Sources, toutes en CC0 (domaine public)
| Banque | Auteur | Où | Ce qui en vient |
|---|---|---|---|
| VSCO 2 Community Edition | Versilian Studios | archive.org `vsco-2-ce-sfz`, licence sur versilian-studios.com/vsco-community | grosse caisse, cymbales, gong, timbales, cloches tubulaires, glockenspiel, harpe, marimba, arbre à cloches, carillon à vent, enclume, tambour de bois |
| Casino Audio, RPG Sounds | Kenney | opengameart.org | cartes, jetons, livres, tissu, cuir |
| 100 CC0 SFX | rubberduck | opengameart.org | choc de porte (S à SSS) |

Dossier des sources attendu : un dossier par archive, `k_<nom de l'archive>` (`k_kenney_casino-audio`, `k_RPGsounds_Kenney`, `k_100-CC0-SFX_0`), et `vsco/` pour VSCO 2.

## Ajouter un son
Une ligne dans `SONS` (`niv` : sonie visée en LUFS ; lettres de -30 pour E à -12 pour SSS), relancer le script, puis `son("nom")`.
L'instant 0 d'une lettre est son choc ; `revelation.js` le pose sur l'instant où l'insigne touche la carte.
