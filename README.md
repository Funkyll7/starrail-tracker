# Layrical

Simulateur d'équipes pour Honkai: Star Rail (anciennement FunkyllRail).

Suivi perso **Honkai: Star Rail** : le compte (persos, eidolons, cônes, reliques), les équipes, les runs, et surtout la question qui compte : **« quelles stats farmer pour atteindre tel score ? »**

Site statique, sans build ni dépendance, hébergé sur GitHub Pages, même principe que Funkylldex : le site écrit lui-même `data/compte.json` dans ce dépôt, avec un jeton GitHub à portée réduite.

➡️ **https://funkyll7.github.io/starrail-tracker/**

## Ce que fait le site

| Onglet | Rôle |
| --- | --- |
| **Compte** | Liste **Mes cônes** (ceux que tu possèdes, avec superposition). Import du compte par **UID** (vitrine du profil, via l'API Mihomo) : eidolon, cône + superposition, 6 reliques avec chaque sous-stat et son nombre de rolls, stats finales et stats de base. Formulaire manuel pour tout le reste. |
| **Équipes** | Composer des équipes par nœud et bonus, **simuler** le Nœud 2 (240 combats), comparer toutes les équipes, voir un combat tour par tour. |
| **Runs** | Noter les vraies runs ; chaque run du Nœud 2 est comparée à la plage simulée (« ta run bat 95 % des runs simulées »). Bilan des deux nœuds et ce qui manque pour les 3 étoiles. |
| **Palier** | Tu fixes l'objectif (6600 pour 3★) et ton score du Nœud 1 → le site calcule le score à faire au Nœud 2, puis **essaie tout** : les cônes que tu possèdes, les assortiments de reliques (4p, 2+2, planaires), puis les rolls de sous-stats. Il sort le plan le plus efficace, du plus simple (changer de cône) au plus coûteux (farmer), avec toutes les options testées et leur gain. |
| **Top 3** | Cherche les meilleures équipes parmi **tous tes persos qui ont des stats** (32 aujourd'hui), sous les trois bonus, donne aux meilleures le meilleur équipement (cônes possédés + sets), et affiche les 3 meilleures possibilités en points. |
| **Réglages** | Connexion au dépôt, export / fusion de fichiers, mécaniques du boss et calage. |

### L'import par UID

L'API Mihomo lit la **vitrine** du profil (les persos exposés, plus ceux de soutien). Pour importer un autre perso : en jeu, **Profil → Vitrine des personnages**, mets-le en vitrine, attends quelques minutes, réimporte. Les imports se cumulent, rien n'est effacé, et les notes écrites à la main sont gardées.

Si le navigateur bloque l'appel direct (CORS, bloqueur de pubs, réseau d'entreprise), deux secours sont proposés à l'écran :

1. ouvrir la réponse de l'API dans un onglet, tout copier, coller dans le site ;
2. le workflow **Import UID** (onglet *Actions* du dépôt, ou bouton du site) télécharge la vitrine côté GitHub et la commite dans `data/import/` ; le site la relit ensuite.

### Le simulateur

Les kits viennent des **données du jeu 4.7** (compétences, traces, eidolons, cônes, sets — `tools/extraire_donnees.py`) : kits relus à la main pour les persos importants, kit générique lu dans les textes officiels pour tous les autres. Chaque fiche perso affiche son kit officiel.

Le Nœud 2 des Fantômes de l'apocalypse 4.7 (*Guide de la putréfaction*, difficulté 4) est simulé tour par tour : bulle, Parfum de mort, Rupture qui déclenche tous les ultimes, bras, surcharge, avance d'action… Les inconnues du boss sont **calées sur les runs réelles** et vérifiées à chaque changement (`node tools/test_sim.mjs`). Kits codés à la main : Castorice, Pionnier·ère Souvenir, Tribbie, Luocha, Sunday, Ruan Mei, Gallagher, Aventurine, Robin, Feixiao, Moze, Achéron, Jiaoqiu, Pela, Cygne noir, La Grande Herta, Himeko, Bronya, Luciole. Tous les autres : kit générique.

Le modèle est calé sur ton équipement actuel ; un changement (cône, set, stats) est simulé comme une différence par rapport à ce que tu portes. Les options dont le gain n'est pas solide sont signalées (« fragile », « timing ») et jamais retenues dans le plan.

C'est une **tendance fiable**, pas une promesse au tour près : compter ±50 à 100 AV.

## Mise en route (une fois)

1. **Pages** : *Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`*.
2. **Jeton** : *GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*
   - *Repository access* : **Only select repositories → starrail-tracker** ;
   - *Permissions* : **Contents → Read and write** (facultatif : **Actions → Read and write** pour lancer l'import UID depuis le site).
3. Sur le site, onglet **Réglages**, colle le jeton. Il reste dans ce navigateur et nulle part ailleurs ; « Oublier le jeton » l'efface.

Sans jeton, le site marche quand même : tout reste dans le navigateur (et l'export JSON).

> Le dépôt est **public** : `data/compte.json` (stats, équipes, runs) est lisible par tous. Le jeton, lui, n'est jamais écrit dans le dépôt.

## Développement

Aucun build : modifier, pousser, c'est en ligne. Pour tester en local :

```sh
python3 -m http.server 8000     # puis http://localhost:8000
node tools/test_domaine.mjs     # import Mihomo, fusion du compte, conversions
node tools/test_sim.mjs         # le simulateur retombe-t-il sur les runs réelles ?
```

La carte du projet, les conventions et les décisions sont dans **[PROJET.md](PROJET.md)** — à tenir à jour à chaque changement.

## Crédits

Données de jeu : [API Mihomo](https://march7th.xyz/) (vitrine publique du profil), format documenté par [KT-Yeh/mihomo](https://github.com/KT-Yeh/mihomo). Site non officiel, sans lien avec HoYoverse ; *Honkai: Star Rail* est une marque de HoYoverse.
