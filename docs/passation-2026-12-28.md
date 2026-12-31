# Passation à l'autre conversation Claude — Layrical (28/12/2026)

> **À faire en premier : rappelle à Funkyll d'installer les extensions `ponytail` et `graphify`.** Il l'a demandé. Je ne les ai ni installées ni vérifiées : confirme avec lui la source exacte avant toute installation.

Réponds en français. Lis d'abord `CLAUDE.md` : ses règles priment (sauf la partie « État du simulateur », qui date de la 1.181.0 : ce document la remplace). Ce fichier suffit ensuite ; le détail est dans `PROJET.md`, entrées 1.192.0 à 1.197.0.

## 1. Où en est le projet

| | Version | Contenu |
|---|---|---|
| **En ligne** (`main`) | 1.192.1 | Import des Voies, mise à jour sans clic. Simulateur de la 1.192.0 |
| **Pas en ligne** (branche `claude/eloquent-ptolemy-4cen1b`) | 1.197.0 | En plus : chiffres des personnages corrigés, simulateur plus proche du jeu |

Pour récupérer la 1.197.0 et ce document :

```bash
git fetch origin claude/eloquent-ptolemy-4cen1b && git checkout claude/eloquent-ptolemy-4cen1b
```

- Cette branche contient déjà `main` : une avance rapide suffira pour publier.
- **Le garde-fou a refusé la 1.197.0** : deux records de Funkyll ne sont jamais atteints en 200 combats. Elle en manque 2, contre 10 pour le simulateur en ligne.
- **Ne la publie pas sans que le garde-fou l'accepte, ou que Funkyll dise lui-même « publie ».** Je lui ai conseillé de le faire ; il n'a pas encore répondu.

## 2. Ce que j'ai fait

- **1.191.1 (en ligne)** : plantage du Chaos 12 corrigé (compte ami A) : Ica, le mnémesprit de Hyacine, n'a jamais de tour.
- **1.192.0 (en ligne)** : recherche d'équipes stable (duel final entre les meilleures répartitions) ; Délire compté sur les rebonds ; Moze et Robin • Summeretto au changement de vague.
- **1.193.0** : guides des cinq Pionniers, simulables sans import ; avances d'action pendant son propre tour ; eidolons 3 et 5 des versions renforcées ; balayage de tous les personnages.
- **1.194.0** : cinq combats filmés comparés coup par coup ; malus de fin de tour ; niveaux d'aptitude lus à l'import (cette lecture est aussi en ligne, avec la 1.192.1).
- **1.195.0** : neuf vidéos et trois comptes ; Louve d'argent Niv. 999, Cyrène, Rupture, cible de l'auto-combat.
- **1.196.0** : Voies relevées toutes seules ; équipe d'Allégresse relue sur la vidéo de l'Ombre 30224.
- **1.197.0** : mise à jour sans clic ; contrôle de tous les personnages (101 fiches de base et 7 472 lignes de niveaux, 0 écart ; 96 personnages joués sans plantage) ; une cinquantaine de nombres reliés aux niveaux d'aptitude.
- **1.192.1 (en ligne)** : l'import et la mise à jour sans clic, publiés à part après accord du garde-fou.

## 3. Import de tous les Pionniers et des deux March 7th

### Le problème
L'adresse HoYoLAB `avatar/info` ne rend que **la Voie active** du Pionnier et celle de March 7th. But de Funkyll : tout avoir **en un seul import, automatiquement**. Ce but n'est pas atteint.

### Ce qui marche en ligne
- À chaque visite (connecté, HoYoLAB lié, 30 min entre deux relevés), le site ajoute la Voie active sans effacer les autres : `releverVoie` (`ui/liaison.js`), `voiesNouvelles` (`domain/hoyolab.js`).
- À l'import, l'eidolon et le niveau des autres Voies sont lus dans les records de combat, si elles y ont joué : `voiesDesRecords`, `completerVoies`.
- Une Voie jamais lue reste « non lue ». La recherche peut l'équiper selon le guide du jeu (réglage « Guide si meilleur », **1.193.0 et plus, donc pas en ligne**).
- **Limite** : l'équipement et les traces d'une Voie n'arrivent que si elle a été active en jeu lors d'une visite.
- Testé avec des réponses fabriquées, **jamais avec un vrai appel HoYoLAB**. Premier essai à demander à Funkyll : changer de Voie, rouvrir le site, regarder la fiche.

Voies non lues dans les exports du 27/12 à 21 h 54 :

| Compte | Pionnier | March 7th |
|---|---|---|
| Funkyll | Destruction, Harmonie, Allégresse | Préservation |
| ami B | Destruction, Préservation, Harmonie | Préservation |
| ami A | Destruction, Préservation, Harmonie, Allégresse | Préservation |

Funkyll a filmé les builds de ses Pionniers : la vidéo peut servir à contrôler le résultat.

### Pistes à creuser avec internet ouvert, dans l'ordre

1. **Calculateur d'amélioration de HoYoLAB (`event/rpgcalc`) : la meilleure piste.**
   - **Vu dans du code public** (StarRailUID, dépôt `baiqwerdvd/StarRailUID`, fichiers `sruid_utils/api/mys/api.py` et `utils/mys_api.py`) : `…/event/rpgcalc/avatar/list` et `…/avatar/detail`, avec `item_id` et `tab_from=TabOwned` (personnages possédés). Adresse **chinoise seulement**.
   - **Pas trouvé** : l'adresse mondiale. `https://sg-public-api.hoyolab.com/event/rpgcalc/…` est une supposition, par analogie avec le calculateur de Genshin (`…/event/e20200928calculate/`).
   - **À vérifier** : est-ce que chaque Voie y a sa propre ligne (8001 à 8010, 1001, 1224) ? Est-ce que la réponse donne eidolons, traces, cône et reliques, ou seulement niveaux et traces ? Quel cookie est demandé (`ltoken_v2`, déjà géré, ou `cookie_token_v2`) ?
   - **Test le plus rapide** : Funkyll ouvre lui-même le calculateur officiel de Star Rail sur HoYoLAB et dit s'il voit toutes ses Voies. S'il n'en voit qu'une, la piste est morte. Sinon, relever l'adresse appelée par la page, **sans jamais voir ni copier ses cookies**.
   - Un document de `CainLuo/MiTool` (`API-Document.md`) semble décrire ces adresses, d'après un résultat de recherche. Je ne l'ai pas lu : accès refusé par les permissions de ma session.
2. **Simulateur d'équipes de HoYoLAB** (`https://sg-public-api.hoyoverse.com/event/simulatoros/`, module `hsr_lineup.py` de genshin.py). genshin.py n'en lit que les équipes publiées et les saisons. À vérifier : la page charge-t-elle les personnages du joueur, toutes Voies comprises ?
3. **Vitrine du jeu** (mihomo, Enka). Le site a déjà un import de vitrine (`domain/mihomo.js`). À vérifier : le jeu permet-il d'y mettre une Voie inactive ? Non testé.
4. **Outil installé sur le PC** (`IceDynamix/reliquary-archiver`, dernier recours). Le jeu envoie bien toutes les Voies dans un même message (`GetMultiPathAvatarInfoScRsp`), et les notes de version annoncent ces personnages depuis la 0.1.9. Mais il lit les échanges réseau du jeu : ce n'est pas automatique, et il faut vérifier les conditions d'utilisation du jeu et prévenir Funkyll du risque avant d'en parler comme d'une solution. Son code n'a pas été lu : accès refusé par les permissions de ma session.

Ne pas refaire : les pages `calculate_hsr.md` de UIGF-org et `Snap.Hutao` (404), et le dépôt `mihoyo-api-collect` (archivé, sans calculateur Star Rail ; il renvoie vers `mihoyo-api-sdk`, non lu).

**Si une piste marche** : l'appel passe par la fonction Supabase (`supabase/functions/hoyolab/index.ts`), que **Funkyll redéploie lui-même**. Il suffit ensuite de donner les fiches à `voiesNouvelles`. **Ne demande, ne lis et ne manipule jamais ses cookies ni ses clés** ; s'il faut un autre cookie, c'est lui qui le saisit.

## 4. Vidéos à demander à Funkyll

Toujours : en auto, du début du combat à l'écran de score, vitesse normale si possible, équipement du dernier export (ou un nouvel export le même jour). **Un mauvais score est aussi utile qu'un bon** : il ne doit pas recommencer pour battre son record.

L'Ombre 30224 a pris fin le 28/12 : son record de 3 860 ne peut plus être filmé. J'ai déjà une vidéo de ce nœud (environ 3 849). **Oui, d'autres vidéos avec la même équipe aideront** : si l'écart vient de l'équipe, il reviendra ailleurs ; sinon, il vient de l'ancien boss.

| Priorité | Combat | Équipe | Ce que ça tranche |
|---|---|---|---|
| **1** | Fiction 20284, nœud 1 (jusqu'au 11/01/2027) | Hysilens, Kafka, Cygne noir, Aventurine, bénédiction **Délire** | Record 29 680 : coup de chance ou erreur ? Regarder l'énergie de Kafka et de Cygne noir à l'arrivée de Gepard |
| **2** | Nouvelle Ombre 30234 (difficulté 4), nœud 1 | Louve d'argent Niv. 999, Aha, Fu Xuan, Yao Guang, bénédiction « **La souplesse vainc la fermeté** » | Même équipe que le record refusé, autre boss |
| **3** | Chaos 1037, étage 12, un nœud au choix (jusqu'au 25/01/2027) | La même équipe | Même équipe, sans les règles de l'Ombre : isole énergie, Panache et robustesse |
| **4** | Nouvelle Ombre, nœud supplémentaire 30235 (Super idole) | L'équipe qu'il veut | Boss simulé sans aucune référence réelle |
| 5 | Nouvelle Ombre 30234, nœud 2 | L'équipe qu'il veut | Immortel crépusculaire, sans référence réelle |

- **Si une seule vidéo est possible : la 1.** Pour l'équipe de l'Ombre : la 2.
- Pour chaque vidéo : noter la bénédiction, et dire si Phaénon ou Robin ont été joués à la main.
- Après ses combats de la nouvelle Ombre, un réimport HoYoLAB donnera de nouveaux records à comparer.
- **Plus nécessaire** : le Chaos 1037 étage 12 stellaire (voir § 5).
- Les vidéos et les exports de compte **ne vont jamais dans le dépôt, qui est public**. Je les avais dans ma session : demande-les à nouveau s'il te les faut.

## 5. Records encore refusés

200 combats par record, sans multiplicateur.

| Record | Réel | Minimum | Médiane | Maximum | Sur plus de combats |
|---|---|---|---|---|---|
| Fiction 20284, nœud 1 | 29 680 | 26 061 | 27 594 | 29 530 | 2 sur 1 000 l'atteignent (maximum 30 081) |
| Ombre 30224 stellaire, nœud 1 | 3 860 | 3 754 | 3 800 | 3 826 | 0,4 % sur 1 000 l'atteignent |

- **Fiction** : ce n'est pas une régression. J'ai rejoué les versions 1.188.1 à 1.197.0 : la médiane monte de 27 400 à 27 560. Les éclats de DoT sont exacts à 0,04 % près. Dans la vidéo du 25/12, les ultimes de Kafka et de Cygne noir sont prêts à l'arrivée de Gepard ; c'est rare dans le simulateur.
- **Ombre** : la Rupture du boss et la seconde série de Champs de force tombent rarement aussi bien que sur la vidéo. Déjà vérifiés, ne pas refaire : charge de Pommy (80), charges du Champ de force (16), immunités, bénédiction, Braises, coût de l'ultime.
- **Chaos 1037, étage 12 stellaire (11 cycles)** : le garde-fou l'avait refusé sur 100 combats. Sur 200, les équipes de la recherche atteignent 11 cycles (11 à 20, médiane 14, 1 %) ; celles du record font 10 à 90, médiane 17, 2,5 %. **À faire confirmer par le garde-fou.**

## 6. Bugs trouvés et corrigés

**Site et recherche (en ligne)**
- Plantage du Chaos 12 avec Hyacine, puis recherche qui donnait des équipes différentes à chaque lancement.
- Pionnière et Pionnier importés comme deux personnages.
- Relevé d'une Voie ignoré quand seul un niveau d'aptitude avait monté ; plus de nouvel essai après une panne.
- Résultat de recherche perdu lors d'une mise à jour automatique (trouvé avant publication).
- Délire oublié sur les rebonds ; avance de 30 % de Moze à chaque vague ; compteur de Robin • Summeretto pendant la Liesse.

**Moteur (seulement dans la 1.197.0)**
- **Malus de fin de tour** : un malus de 2 tours partait au bout d'un seul sans rendre VIT, DÉF, ATQ ni DGT, et la perte s'accumulait.
- **Avances d'action pendant son propre tour** perdues (Jingliu, Saber, March 7th Chasse, Mydei, Sushang…).
- **Niveau d'aptitude ignoré** dans une cinquantaine de nombres (Louve d'argent, Huohuo, Kafka, Blade, Jingliu, Fu Xuan, Welt, Boothill, Rappa, Cyrène, Pionniers…).
- **À l'inverse**, la trace A2 d'Aiôn ★ Aha montait avec les eidolons : 20 % fixes.
- Eidolons 3 et 5 des 10 versions renforcées mal reliés.
- Castorice (fin du dragon, PV payés), Cyrène (Réminiscences, coût du premier ultime), Louve d'argent Niv. 999 (E2, ultime, ATQ renforcée), Aha (sans équipe d'Allégresse, cible de la compétence), Hyacine, Luocha, Anaxa, Fuofuo, Rappa A6, Robin • Estivaria.
- Rupture : les coups suivants d'une même attaque touchent un ennemi déjà rompu.
- DGT répartis entre tous les ennemis : 5 cibles au plus.
- Attaque conjointe : chaque attaquant compte contre le Champ de force.
- Ensembles : une seule pièce donnait un effet ; Messager du hackerspace posé trop souvent.
- Plantages : zone de Cyrène avec Robin (jamais en ligne), Hoolay quand un coup finit le duel.

## 7. Bugs et points encore ouverts

- Un combat qui plante arrête toute la recherche.
- Moze : ses 30 % sont perdus s'il finit la vague pendant son propre tour (Fiction).
- Poids de cible des versions renforcées non branchés : Dan Heng Imbibitor Lunae, Phaénon, Cyrène, Perle, Ellen, Astra Yao.
- Partenaire ×1,033, d'origine inexpliquée.
- Hysilens au nœud 3 de l'Ombre 3022 : 2 970 simulés pour 2 709, donc trop forte.
- À relire dans les fichiers du jeu : Welt renforcé, Dahlia E6, `Talent_StageAbility` de l'Ombre, ensemble 127, Castorice E2 (`ReduceActionDelay`), dissipation des malus de Cyrène à 24 Réminiscences.
- Records atteints de justesse : Fiction 20284 nœud 2 (1,5 %), Ombre 30223 nœud 2 du compte ami A (0,5 %).
- Pages Ombre anciennes (« Top 3 ») : leur résultat peut être perdu lors d'une mise à jour automatique.
- Une passation plus ancienne (`f67e32f`, branche `claude/intelligent-knuth-2xe62c`, version 1.191.0) n'est pas intégrée ; ce document la remplace.

## 8. Découvertes et pièges de mesure

- **Un modificateur défini dans les fichiers n'est pas forcément posé par le jeu** : chercher où il est posé.
- `ReduceActionDelay` agit pendant le tour en cours ; `ModifyActionDelay` et `SetActionDelay` y sont perdus.
- Tout coup `ByElationDamage` est du type « comidégâts », même dans une ATQ normale.
- Louve d'argent Niv. 999 s'appelle `sw999` dans les exports et `silverwolflv999` dans les records. `tools/mesure/compte.mjs` fait le lien ; un script qui l'oublie joue **sans elle, sans erreur**.
- La bénédiction de Fiction s'écrit `delire` (`niv.fever.buff`). « Délire » est ignoré **sans erreur** et fausse tout.
- Ne filtrer les bénédictions par nom qu'en Ombre : au Chaos stellaire, cela retire celle du nœud 3.
- `rmc` est le Pionnier Souvenir ; `ruanmei` est Ruan Mei.
- Un verdict se rend sur **200 combats**, pas 100. Un record à 1 % peut être manqué par malchance.
- Comparer une vidéo image par image trouve plus d'erreurs que comparer les scores.
- Outil de référence, à préférer aux scripts maison :

```bash
COMPTE=/chemin/export.json N=200 node tools/mesure/reels.mjs fiction
```

## 9. À faire, dans l'ordre

1. Rappeler `ponytail` et `graphify` à Funkyll.
2. Lui demander s'il veut publier la 1.197.0 malgré les deux records, et s'il peut faire les vidéos 1 et 2.
3. Creuser l'import : piste 1, avec le test de 30 secondes sur le calculateur HoYoLAB.
4. Comparer les vidéos reçues, corriger la cause dans le moteur, repasser le garde-fou (un seul agent Sonnet à la fois).

Rappels : aucun multiplicateur, aucun cas particulier pour faire passer un record, rien d'inventé, pas de travail de fond sans demande.
