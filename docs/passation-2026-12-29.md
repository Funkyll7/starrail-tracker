# Passation — Layrical (29/12/2026, fin de journée)

Réponds en français. Lis `CLAUDE.md` d'abord (ses règles priment), puis ce fichier. Le détail est dans `PROJET.md`, entrées 1.198.0 à 1.207.0.

## 1. Objectif et état

| | Version | Contenu |
|---|---|---|
| **En ligne** (`main`) | 1.206.0 | Import complet des Voies, arrivée animée des personnages, recherche qui ne bloque plus l'écran |
| **Pas en ligne** (branche `claude/busy-faraday-e5m4s4`) | 1.207.0 | Fonds plein écran des personnages sur PC : le code est bon, **les 101 images du dépôt sont l'ancienne version floue, refusée par le joueur** |

```bash
git fetch origin claude/busy-faraday-e5m4s4 && git checkout claude/busy-faraday-e5m4s4
```

**Ne publie pas la 1.207.0 telle quelle.**

## 2. Travail en cours : les fonds des personnages (PC)

### Ce que veut le joueur
- Un **vrai décor net** qui continue l'affiche officielle (« drip marketing ») de chaque personnage : ni flou, ni dégradé, ni miroir visible.
- Personnage **centré**, sans nom, logo ni étoiles. Téléphone **inchangé**.
- Il a validé la méthode sur Hysilens, Achéron, Phaénon et Cipher (« littéralement parfait »), avec une remarque : le personnage dépassait un peu du décor. Corrigé pour tous (`cadrer`, personnage entier avec une marge).
- **Il est le dernier garde-fou** : montrer les planches de tous les personnages, même si le garde-fou accepte, et ne publier qu'après son accord explicite.

### Où ça en est
- Les 101 personnages ont une image de départ, dans `tools/fonds_persos/sources.json`. Le joueur a fourni celles de Bronya, Natasha et de la Pionnière (Destruction, Préservation, Harmonie).
- La série a été arrêtée à sa demande, au tout début. Les images calculées étaient dans un conteneur temporaire : **tout est à recalculer**.
- **Une seule commande**, qui télécharge les modèles gratuits et les affiches, puis dessine (environ 4 h 30 sur 4 cœurs ; relancée, elle reprend où elle s'est arrêtée) :

```bash
bash tools/fonds_persos/reprendre.sh /tmp/fonds
```

À lancer en arrière-plan, dans le dossier de travail de la session. Pour quelques personnages : ajouter leurs numéros à la fin. Résultat : `drip/peint/<id>-f.png`.

### Ensuite
1. Regarder chaque image. À surveiller (vu sur les images de départ) :
   - personnage en double sur un côté : 1301 Gallagher, 1505 Evanescia, 1507 Mortenax Blade ; à vérifier aussi 1207, 1306, 1310, 1312, 1313, 1412, 1512 ;
   - visage pâle du côté du titre : 1112, 1210, 1215, 1217, 1302 à 1305, 1312, 1315, et les affiches de 2021-2022 (1001, 1002, 1106, 1108, 1109, 1110, 1009, 1013) ;
   - restes de lettres ou de cadre : 1210, 1402, 1205, 1111, 1203, 1204, 1501, 1504, 1508, 1509 ;
   - 1103 Serval et 1105 Natasha sont en gros plan : cadrage plus serré, c'est normal ;
   - 1002 et les 28 affiches ajoutées le 29/12 n'ont pas encore été contrôlées à l'œil après nettoyage.
2. Corriger dans `tools/fonds_persos/depart.py` (`BOITE` : zone de plus à effacer ; `SEUL` : zone du personnage seul) ou `lot.py` (`D` : centre et zones de texte, en 320 × 180), effacer `dep/<id>*` et `peint/<id>*`, relancer avec ce numéro. `ST=0.85` redessine davantage (0,72 par défaut).
3. Voir le résultat sur la vraie page : `vrai.js` (serveur local sur le port 8767, prend `peint/<id>-f.webp`).
4. Envoyer les planches au joueur (`pl5.py`), attendre son accord.
5. Remplacer `assets/img/fonds/<id>.webp` (2400 × 1080, qualité 86), réécrire les notes de la 1.207.0 (`version.json`, `PROJET.md`, `data/en/fiches.json` parlent encore de « décor flou »), retirer `ancien_flou_*.py`, passer les cinq suites, le garde-fou, puis publier.

### Déjà essayé, à ne pas reproposer
- **Canva** : décors sans rapport, refusé. **Figma Weave** (payant) : annulé deux fois. **Miroir**, **flou**, **dégradé** : refusés.
- Les plugins Design, frontend-design et image-generation donnent des conseils : ils ne dessinent pas d'image.
- Fandom refuse les outils automatiques : passer par HoYoLAB (compte officiel 172534910) et Miyoushe (compte 崩坏星穹铁道, recherche « 角色介绍 <nom chinois> »).

## 3. Autres tâches ouvertes
1. **Règles jaunes « approche »** : le joueur veut 0 fiche jaune et qu'on cherche avec Exa. Trouvé et à intégrer dans une version à part (1.208.0) : `docs/exa-regles.md`. Code à modifier : `tirePorteur`, `sundayTarget`, `etiquetteDPS`, `perleCanon`, `PRIORITE_DPS` dans `battle.js`. Remesurer tous les records avant et après.
2. **Sept vidéos à filmer** : le tableau est dans le Google Drive du joueur (« Layrical - 7 vidéos à filmer »). Le relire quand il écrit « regarde le tableau ».
3. **Records atteints mais rares** : 3 860 (0,5 %), 2 722 (2 %), Chaos 11 cycles. Chercher la cause, jamais de multiplicateur.
4. **Tests manquants** : eidolon Ex d'Achéron, ultimes au tour de l'ennemi, Qingque E4, plafond de 200 de Pommy, `equipesARisque`.
5. **Extension 1.3.0** : en ligne chez Mozilla ; Edge et Opera en examen (demander les liens au joueur, puis les mettre sur le site) ; Chrome et Brave à la main. Idée pour une 1.3.1 : ouvrir elle-même la page « Améliorations recommandées » de HoYoLAB, dont les Voies ont besoin.

## 4. À faire installer par le joueur
| Outil | Pour quoi | Comment vérifier |
|---|---|---|
| **ponytail** (plugin) | Réponses courtes, plus petit changement complet | `claude plugin list` ; sinon claude.ai, Personnaliser, Plugins |
| **graphify** (skill) | Carte du projet, évite de relire tout le code | `graphify --version` ; sinon `uv tool install graphifyy` (deux « y ») |
| **Exa** (connecteur) | Règles jaunes et images officielles | outils `mcp__Exa__…` |
| **Google Drive** (connecteur) | Vidéos et tableau | outils `mcp__Google_Drive__…` |
| **GitHub** et **Supabase** (connecteurs) | Publier ; déployer `clever-function` | outils du même nom |

L'environnement doit garder l'accès complet à internet (HoYoLAB, Miyoushe, Hugging Face, PyPI). Canva et Figma ne servent plus.

## 5. Pièges
- Comptes, vidéos et `test-voies.json` : **jamais dans le dépôt, qui est public**. Demander au joueur son export de compte s'il faut mesurer.
- Le conteneur est temporaire : pousser sur la branche avant de s'arrêter.
- Commandes de moins d'une minute, ou en arrière-plan. `test_modes` prend 4 à 5 min.
- Un seul sous-agent à la fois (Sonnet) ; garde-fou indépendant avant toute publication.
