# Layrical (starrail-tracker) — instructions pour Claude

Site statique JS (français) : suivi de compte Honkai: Star Rail + simulateur des modes de fin de jeu
(Mémoire du chaos, Fiction pure, Ombre apocalyptique, Arbitrage d'anomalie). Site : https://funkyll7.github.io/starrail-tracker/
Dépôt : Funkyll7/starrail-tracker (GitHub Pages, branche main). Le propriétaire s'appelle Funkyll ; il joue un compte réel.

## Règles permanentes (celles du propriétaire)
- **Réponds toujours en français.** Économise les tokens : sorties filtrées (head/grep/cut), jamais de gros dumps.
- **Réalisme maximal, rien d'inventé.** Chaque règle du simulateur vient des fichiers du jeu ou d'une source web citée. Marque « vérifié » (vert) ou « approche » (jaune) dans `data/reference/revue/` et cherche jusqu'à pouvoir marquer vérifié. **Objectif : simulateur ≈ jeu sans multiplicateur** (`data/modes/calage.json` `parMode` doit tendre vers 1 ; atteint partout depuis la 1.151.0 : ne pas en remettre).
- **Obligation du garde-fou : les records réels sont un plancher** (demande du joueur, 2026-12-26). Avec la même équipe, le même équipement et la même façon de jouer, chaque record in-game doit être compris dans les combats simulés (200 combats, du pire au meilleur) ou dépassé par eux. Un record jamais atteint, ou des étoiles réellement obtenues annoncées à 0 %, = REFUSÉ, sans exception. La recherche d'équipes doit aussi proposer au moins aussi bien que le record sur l'étage. On corrige la cause dans le moteur, jamais avec un multiplicateur ni un cas particulier pour faire passer un record. Donner au garde-fou, pour chaque record : réel, minimum, médiane, maximum, part des combats au moins aussi bons et chances d'étoiles.
- **Vidéos : toujours vérifier le vrai score du combat filmé** (demande du joueur, 2026-12-29). L'écran « Défi terminé » affiche le meilleur score enregistré, pas celui du combat. Ombre : 2 000 + la valeur d'action restante quand le boss meurt. Fiction : le compteur « Points » à la fin moins le « Score actuel » du départ (à recouper avec l'écran de fin). Chaos et Arbitrage : les cycles lus au dernier coup. Vérifier aussi l'équipe et l'équipement réellement à l'écran ; un record importé peut avoir été fait avec une autre équipe ou un ancien équipement.
- **Règles des personnages** : textes officiels avec leurs valeurs dans `docs/regles/<id>-<kit>.md` (générés par `tools/extraire_regles.py`, ne pas modifier à la main). Les lire avant de toucher un kit. Dans graphify : `graphify update .` puis `graphify query "…"` ou `graphify section "titre"`.
- **Test final : un garde-fou du garde-fou** (demande du joueur, 2026-12-26 ; à faire seulement à la toute fin, quand toutes ses données sont reçues et les corrections finies, pas avant). Un second agent, neuf et indépendant, passe après le premier (un seul à la fois) : il reçoit les mêmes résultats bruts et les verdicts du premier, refait les comparaisons lui-même, et cherche ce que le premier a laissé passer ou refusé à tort. Tout désaccord est tranché par les données du jeu ou un record réel. Le test final n'est réussi que si les deux acceptent.
- **Publication** (demande du joueur, 2026-12-27 : « Dès maintenant tu mettras à jour tout seul si le grade fou accepte la version ») : quand le garde-fou accepte la version, la publier sur `main` sans redemander. S'il la refuse, ne pas publier : corriger, ou dire au joueur ce qui reste refusé.
- **Pas d'autonomie** (demande du joueur, 2026-12-26) : faire la tâche demandée, puis s'arrêter. Le travail de fond sur le simulateur reprend quand il envoie ses données (feuille « Combats à filmer » de l'Excel).
- **Vérifie les affirmations du joueur** : il peut se tromper, mais les fichiers aussi sont trompeurs (exemple : il disait que les DoT ne passent pas par les statues du Chevalier ; je l'ai contredit, or le modificateur de partage n'est jamais posé par le jeu : il avait raison). Toujours vérifier qu'un modificateur est posé quelque part, pas seulement défini.
- **Site en deux langues** : anglais par défaut, français au choix, langue liée au compte (`core/langue.js`). Le code et les données restent écrits en français. Toute nouvelle phrase d'interface va aussi dans `data/en/ui.json` ; les notes de version et les fiches de revue vont dans `data/en/fiches.json` (`tools/traduire_fiches.mjs`). `node tools/langue_manques.mjs` liste ce qui n'est pas traduit. Les noms du jeu viennent de ses fichiers (`tools/traduire_jeu.py`), jamais de mémoire.
- Ne supprime rien : masque plutôt que supprimer (sauf si inutile).
- **Un seul sous-agent à la fois**, modèle Sonnet, avec consignes ciblées. Il ne fait ni commit, ni push, ni `nouvelle_version`.
- Le joueur joue **toujours en auto** (confirmé le 2026-12-23) : toutes les références réelles sont en auto-combat.
- **Exceptions jouées à la main** (dites par le joueur le 2026-12-25) : Phaénon (boss en Rupture : ATQ normale renforcée, pas de Calamité) et Robin (ultime gardé jusqu'à ce que tous les autres aient joué, puis il les ramène en avant). Pas de réglage dans les fiches (demande du joueur, 1.183.0) : l'équipe trouvée est rejouée en auto puis à la main, les deux résultats affichés séparément ; `phBossRompu` et `robinAttend` dans `battle.js`. Ses records avec Phaénon se comparent avec les deux réglages « à la main ».
- Techniques : le joueur les lance toutes dans la mesure du possible, avec un seul champ à la fois (confirmé le 2026-12-23) ; `choisirTechniques` fait pareil.
- Auto-combat : la sim reproduit l'auto-combat du jeu (pas de choix de joueur optimisés par défaut) ; l'IA de Phainon suit l'auto-combat du jeu.
- **Secrets : ne demande, ne lis et ne manipule jamais** les cookies HoYoLAB (ltuid_v2/ltoken_v2), la clé Supabase `service_role`/secret, `HOYO_CLE`, le secret Discord, le mot de passe de la base. Seule la clé publishable est dans le site. Le propriétaire les saisit lui-même.
- **Fonds des personnages (PC)** (demandes du joueur, 2026-12-29) : un vrai décor net qui continue l'affiche officielle de chaque personnage ; ni flou, ni dégradé, ni miroir ; personnage centré, sans nom, logo ni étoiles ; téléphone inchangé. Le joueur est le dernier garde-fou : **aucun fond publié sans son accord explicite**, même si le garde-fou accepte.
- **Affiches et images officielles** : chercher d'abord sur les comptes officiels (HoYoLAB, Miyoushe), dès 2021. Le joueur sait quand il en manque.
- **Aucune dépense de crédits** (Figma Weave, Canva…) sans approbation explicite ; il préfère les solutions gratuites.
- **Règles « approche »** : chercher les réponses avec Exa en plus des fichiers du jeu.
- Ne contourne pas un site refusé par les outils (ex. homdgcat.wiki). Tous les autres sites sont autorisés.
- Pas de captures d'écran de son PC (« arrête de regarder mon pc »).

## Passation entre sessions
**La plus récente : `docs/passation-2026-12-29.md`** (à lire en premier dans une nouvelle conversation : état, fonds des personnages en cours, tâches ouvertes, outils à installer). Avant de couper une longue session : écrire la suivante sur le même modèle et mettre ce lien à jour.

## Procédure d'une étape (toujours dans cet ordre)
1. `node tools/nouvelle_version.mjs X.Y.Z "note"`
2. Entrée dans `PROJET.md` juste avant `## 8 bis. En attente`
3. `npm test` → 0 échec (`grep -ciE "^(échec|fail|not ok)"` doit afficher 0)
4. `git add -A && git commit` avec les deux lignes finales :
   `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` puis
   `Claude-Session: https://claude.ai/code/session_01WunKdR2wn92wJogvqXty9H`
5. `git push -q origin main`

## Carte du code
- `assets/js/main.js`, `assets/js/ui/*` (salle, simmode, hoyolab, reglages, personnages, accueil, images, base, commun, scenario)
- `assets/js/domain/` : compte, calcul (pipeline de recherche d'équipes), performances, voeux, hoyolab, mihomo, groupes, nuage
- `assets/js/domain/sim/` : `battle.js` (moteur de combat, ~13 000 lignes), `modes.js` (nœuds, étoiles, objectifs, bénédictions), `profils.js`, `catalogue-cones.js`
- `data/modes/*.json` (calage, boss, ennemis, corruption, ombre, chaos, fiction, arbitrage, capacites, ia), `data/reference/revue/{modes,ennemis,persos}/*.json`, `data/reference/prydwen.json`
- `supabase/functions/hoyolab/index.ts` (fonction `clever-function`, à redéployer par le propriétaire), `supabase/hoyolab.sql`, `extension/` (MV3)
- Fonds des personnages : `tools/fonds_persos/` (`reprendre.sh` refait tout, `sources.json` = adresses des affiches), `fond` dans `ui/personnages.js`.
- Tests : `npm test`. Pipeline de recherche : `calcul.js` `simulerMode` (candidats → croisement → combinaison → rééquilibrages → vérification → équipement).

## Données du jeu (accès)
- Clone git partiel : `/home/claude/data-jeu/tbgd/repo` (origine DimbreathBot/TurnBasedGameData). **Le dossier `Config/` y est : lis-le avec `git show HEAD:Config/ConfigAbility/...`** (`gh api` vers ce dépôt est bloqué). `ExcelOutput/` et `TextMap/` sont à la racine.
- Recherche de fichiers : `git ls-tree -r HEAD --name-only | grep -i motif`, `git grep -l "texte" HEAD -- Config`.
- Autre clone possible du même dépôt : `/home/user/dimbreathbot/turnbasedgamedata` (lecture seule, `git -C … show HEAD:<chemin>`).
- Comportements propres des ennemis : `assets/js/domain/sim/ennemis-propres.js` (`PROPRES`, par fichier d'IA).
- Hashs (noms de variables dynamiques) : `tools/mesure/hash.py` (`h(nom)`), `tools/mesure/rh.py` ; méthode exhaustive : extraire toutes les chaînes de Config + ExcelOutput avec `git grep -h -o -E '"[A-Za-z_][A-Za-z0-9_#]{3,70}"' HEAD -- Config ExcelOutput | sort -u`, puis hacher chacune. Les `ReadInfo {Type: SkillParam, TriggerKey, Index}` des fichiers `ConfigCharacter/Monster/*` donnent l'index dans `ParamList` de `ExcelOutput/MonsterSkillConfig.json`.
- Textures : `/home/claude/umaichanuwu/starrailtextures`. API HoYoLAB : voir `domain/hoyolab.js` et la fonction Supabase.

## Mesure (scripts versionnés dans `tools/mesure/`)
Ils utilisent des identifiants de personnages en **slug** (`ruanmei` ≠ `rmc`, qui est le Pionnier Souvenir !) :
- `chev12.mjs` / `chevlog.mjs` : nœud 3 de l'Ombre (Chevalier d'argent), `N=12 node tools/mesure/chev12.mjs '["hysilens","kafka","ruanmei","danhengpermansorterrae"]' <F>`
- Options communes : `COMPTE=/chemin/export.json` (sinon `data/compte.json`), `SOURCES=1` (dégâts par source : `chev12`, `pfreel2`).
- `reels.mjs [filtre]` : rejoue tous les nœuds réels importés du compte (`COMPTE=… N=100`).
- `pfreel2.mjs <F>` : Fiction pure ; `calarb.mjs` : Arbitrage ; `calroi.mjs`, `mocreel.mjs`, `ombrereel.mjs` : autres modes.
(Certains chemins `/tmp` dans ces scripts sont à adapter ; les workflows de test navigateur utilisent Playwright + `python3 -m http.server 8765`.)

## État du simulateur (écrit à la 1.181.0 ; à jour : `PROJET.md`, entrées 1.197.0 à 1.203.0)
Depuis la 1.203.0, tous les records comparables sont atteints en 200 combats, à F = 1. Les écarts chiffrés ci-dessous sont historiques.
Les ennemis jouent deux actions par tour quand le jeu le dit (`actions` dans `ennemis.json`). Mesures par nœud : dernière entrée de `calage.json` `historique`. Liste vivante : `PROJET.md` § 8 bis.
Ouvert :
1. Fiction pure : facteur 1 depuis la 1.151.0 ; Castorice 19 664 (16 009-22 700, 200 combats, 1.167.0 : VIT d'Aha cône compris, DGT additionnels de Tribbie) pour 19 640 dans la vidéo du joueur du 2026-12-23 (1.162.0 : trace d'histoire du Pionnier mal importée, attaques de Mem ; une série de Souffles = une seule attaque, vérifié) ; Achéron / Jiaoqiu / Welt / Robin 25 356 pour 27 320 (3 % des combats l'atteignent ; 1.173.0 : technique à chaque vague ; 1.163.0 : tout malus donne un Rêve flétri) ; Hysilens / Kafka / Cygne noir 27 368 pour 29 680 (1.169.0) ; Achéron (équipe de `pfreel2`) 27 522 (26 603-28 966) pour 30 120 (score cherché au maximum, sans soigneur : ses morts sont normales) avec son eidolon d'affinité (le joueur l'a, mais l'import ne le donne pas : mettre `exEidolon: true` dans le compte de mesure) ; Louve d'argent juste (40 000). Le reste venait surtout des explosions d'ennemis au coup fatal et de l'Armure de guerre. PV de vague, horloge et relation HPParentChild vérifiés. À confirmer en jeu : l'excédent de soin remplit la jauge de Castorice.
2. Ombre nœud 3 (Chevalier 302401304) : Chevalier relu en 1.180.0 (200 combats, F = 1) : 2 584 (2 361-2 836) pour 2 709. Les Braises remplissent les jauges d'ultime, elles n'offrent pas un ultime gratuit. Reste : première Rupture à 236-306 AV contre ~490 sur la vidéo. Déjà vérifiés, ne pas refaire : saignement de Rupture (robustesse 900 / 3 = 300), plafond de la zone de Hysilens, bénédiction. Unités : `GlobalActionDelay` du jeu × 10 = AV affichée. À confirmer en jeu : PV affichés du boss (sim : 13,2 M par phase) et bénédiction choisie. Vidéo réelle dans `calage.json` `runsReelles`.
3. Ombre nœud 2 (Guide) : dans le moteur commun depuis la 1.146.0, sans constante calée (200 combats, F = 1) : 2 809 pour 2 849 / 2 745 (1.159.0) ; Dimanche à la place de Tribbie 2 505 (1 130-2 679) pour 2 368 (1.164.0 : Cocon lunaire).
4. Arbitrage : facteur 1 depuis la 1.150.0 ; la limite est de 6 cycles écoulés (900 AV). II gagné en 5-6 cycles (réel 5 ; 1.169.0), III à 50 % en 6-7 cycles (200 combats, 1.171.0 ; avant, `calarb` ne jouait que 8 combats) (réel : gagné en 6 cycles) ; Roi juste (0 cycle, équipe Allégresse, comme le joueur). Piste : renforts. Yabuli réglé : la réduction flottante (`MCommon_Monster_Floating_DamageReduceController`) n'existe que dans la variante d'histoire 5034011.
5. Chaos 1037 étage 11 : 4 cycles pour 4 depuis la refonte de Zandar (1.168.0). Chaos 1036, nœud supplémentaire (Serpentes volans + Envoyée, puis Juge de l'Oubli ; pas Hoolay) : 13 cycles (11-15) pour 7 avec Phaénon à F = 1 depuis les 4 barres de robustesse du Juge (1.181.0, prouvées par `StanceCount` ; 8 avant : l'erreur cachait un autre écart, à chercher dans les DGT de Khaslana, ne pas caler) (1.160.0 : Flammes divines selon le `TargetInfo` des capacités, Draco compris, Robin exclue) ; Kafka 3 (3-4), comme sur la vidéo du joueur (le 2 est un record) ; Louve 0 pour 3 (record probablement antérieur à Aha E2 et à son cône : la sim donne 2 avec Aha E0 sans cône ; ne plus s'en servir de référence).
6. Ombre 3023 (débute le 28/12/2026), sans référence réelle : Invincible dévasté et Immortel crépusculaire (1.172.0), Super idole du nœud supplémentaire (1.173.0, `idole*` dans `battle.js` ; `SANS_IDOLE` la désactive). 200 combats : équipe Aha 99 % à 3 625, les autres équipes du compte perdent leur allié envoyé seul sur le terrain secondaire. Mesure : `tools/mesure/ombre23.mjs` (nœud 0 à 3).
Côté propriétaire : redéployer `clever-function` (import des étoiles Arbitrage), réimporter son compte via HoYoLAB.
