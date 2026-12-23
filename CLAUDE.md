# Layrical (starrail-tracker) — instructions pour Claude

Site statique JS (français) : suivi de compte Honkai: Star Rail + simulateur des modes de fin de jeu
(Mémoire du chaos, Fiction pure, Ombre apocalyptique, Arbitrage d'anomalie). Site : https://funkyll7.github.io/starrail-tracker/
Dépôt : Funkyll7/starrail-tracker (GitHub Pages, branche main). Le propriétaire s'appelle Funkyll ; il joue un compte réel.

## Règles permanentes (celles du propriétaire)
- **Réponds toujours en français.** Économise les tokens : sorties filtrées (head/grep/cut), jamais de gros dumps.
- **Réalisme maximal, rien d'inventé.** Chaque règle du simulateur vient des fichiers du jeu ou d'une source web citée. Marque « vérifié » (vert) ou « approche » (jaune) dans `data/reference/revue/` et cherche jusqu'à pouvoir marquer vérifié. **Objectif : simulateur ≈ jeu sans multiplicateur** (`data/modes/calage.json` `parMode` doit tendre vers 1 ; actuellement ombre 1, chaos 1,1, fiction 1,1, arbitrage 1,15).
- **Vérifie les affirmations du joueur** : il peut se tromper, mais les fichiers aussi sont trompeurs (exemple : il disait que les DoT ne passent pas par les statues du Chevalier ; je l'ai contredit, or le modificateur de partage n'est jamais posé par le jeu : il avait raison). Toujours vérifier qu'un modificateur est posé quelque part, pas seulement défini.
- Ne supprime rien : masque plutôt que supprimer (sauf si inutile).
- **Un seul sous-agent à la fois**, modèle Sonnet, avec consignes ciblées. Il ne fait ni commit, ni push, ni `nouvelle_version`.
- Le joueur joue **toujours en auto** (confirmé le 2026-12-23) : toutes les références réelles sont en auto-combat.
- Techniques : le joueur les lance toutes dans la mesure du possible, avec un seul champ à la fois (confirmé le 2026-12-23) ; `choisirTechniques` fait pareil.
- Auto-combat : la sim reproduit l'auto-combat du jeu (pas de choix de joueur optimisés par défaut) ; l'IA de Phainon suit l'auto-combat du jeu.
- **Secrets : ne demande, ne lis et ne manipule jamais** les cookies HoYoLAB (ltuid_v2/ltoken_v2), la clé Supabase `service_role`/secret, `HOYO_CLE`, le secret Discord, le mot de passe de la base. Seule la clé publishable est dans le site. Le propriétaire les saisit lui-même.
- Ne contourne pas un site refusé par les outils (ex. homdgcat.wiki). Tous les autres sites sont autorisés.
- Pas de captures d'écran de son PC (« arrête de regarder mon pc »).

## Passation entre sessions
Avant de couper une longue session : mettre à jour `docs/handoff.md` (six parties), puis repartir d'une session neuve en mode plan qui lit ce fichier. Message de démarrage prêt à coller : `docs/prompt-opus-5.6.md`.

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
- Tests : `npm test`. Pipeline de recherche : `calcul.js` `simulerMode` (candidats → croisement → combinaison → rééquilibrages → vérification → équipement).

## Données du jeu (accès)
- Clone git partiel : `/home/claude/data-jeu/tbgd/repo` (origine DimbreathBot/TurnBasedGameData). **Le dossier `Config/` y est : lis-le avec `git show HEAD:Config/ConfigAbility/...`** (`gh api` vers ce dépôt est bloqué). `ExcelOutput/` et `TextMap/` sont à la racine.
- Recherche de fichiers : `git ls-tree -r HEAD --name-only | grep -i motif`, `git grep -l "texte" HEAD -- Config`.
- Hashs (noms de variables dynamiques) : `tools/mesure/hash.py` (`h(nom)`), `tools/mesure/rh.py` ; méthode exhaustive : extraire toutes les chaînes de Config + ExcelOutput avec `git grep -h -o -E '"[A-Za-z_][A-Za-z0-9_#]{3,70}"' HEAD -- Config ExcelOutput | sort -u`, puis hacher chacune. Les `ReadInfo {Type: SkillParam, TriggerKey, Index}` des fichiers `ConfigCharacter/Monster/*` donnent l'index dans `ParamList` de `ExcelOutput/MonsterSkillConfig.json`.
- Textures : `/home/claude/umaichanuwu/starrailtextures`. API HoYoLAB : voir `domain/hoyolab.js` et la fonction Supabase.

## Mesure (scripts versionnés dans `tools/mesure/`)
Ils utilisent des identifiants de personnages en **slug** (`ruanmei` ≠ `rmc`, qui est le Pionnier Souvenir !) :
- `chev12.mjs` / `chevlog.mjs` : nœud 3 de l'Ombre (Chevalier d'argent), `N=12 node tools/mesure/chev12.mjs '["hysilens","kafka","ruanmei","danhengpermansorterrae"]' <F>`
- Options communes : `COMPTE=/chemin/export.json` (sinon `data/compte.json`), `SOURCES=1` (dégâts par source : `chev12`, `pfreel2`).
- `pfreel2.mjs <F>` : Fiction pure ; `calarb.mjs` : Arbitrage ; `calroi.mjs`, `mocreel.mjs`, `ombrereel.mjs` : autres modes.
(Certains chemins `/tmp` dans ces scripts sont à adapter ; les workflows de test navigateur utilisent Playwright + `python3 -m http.server 8765`.)

## État du simulateur (2026-12-23, version 1.146.0)
Les ennemis jouent deux actions par tour quand le jeu le dit (`actions` dans `ennemis.json`). Mesures par nœud : dernière entrée de `calage.json` `historique`. Liste vivante : `PROJET.md` § 8 bis.
Ouvert :
1. Fiction pure : facteur 1,1 ; à F = 1 : Castorice ≈ 19 300 (15 500-22 500, 200 combats ; 15 % atteignent le réel) pour 21 520 (contradiction ouverte sur ses Souffles : PROJET.md 1.140.0), Achéron ≈ 27 750 (0,5 % atteignent le réel) pour 30 120 avec son eidolon d'affinité (le joueur l'a : `exEidolon: true`) ; Louve d'argent juste (40 000). Le reste venait surtout des explosions d'ennemis au coup fatal et de l'Armure de guerre. PV de vague, horloge et relation HPParentChild vérifiés. À confirmer en jeu : l'excédent de soin remplit la jauge de Castorice.
2. Ombre nœud 3 (Chevalier 302401304) : 1 193 AV en sim contre 1 291 en jeu ; première Rupture à 212-258 AV contre ~490, alors que les Boucliers devraient arriver avant, à 274 AV (vidéo ~275) : trop de robustesse retirée avant, cause inconnue. Avant elle, les PV du boss suivent la vidéo. Après elle, le rythme est juste (0,60 point de PV par AV, vidéo 0,59). Déjà vérifiés, ne pas refaire : saignement de Rupture (robustesse 900 / 3 = 300), plafond de la zone de Hysilens (8 par cible et par attaque), bénédiction. Unités : `GlobalActionDelay` du jeu × 10 = AV affichée (Frénésie douce : 400 puis 200 AV). À confirmer en jeu : PV affichés du boss (sim : 13,2 M par phase) et bénédiction choisie. Vidéo réelle dans `calage.json` `runsReelles`.
3. Ombre nœud 2 (Guide) : dans le moteur commun depuis la 1.146.0, sans constante calée (100 combats, F = 1) : 2 811 pour 2 849 / 2 745 ; Dimanche à la place de Tribbie 2 604 pour 2 368 (encore trop rapide, cause inconnue ; jusqu'à 9 Souffles d'affilée).
4. Arbitrage à F = 1 : facteur 1,15 ; la limite est de 6 cycles écoulés (900 AV). II gagné à 91 % en 5 cycles (réel 5), III à 35 % (réel : gagné en 6 cycles) ; Roi juste (0 cycle, équipe Allégresse, comme le joueur). Piste : renforts. Yabuli réglé : la réduction flottante (`MCommon_Monster_Floating_DamageReduceController`) n'existe que dans la variante d'histoire 5034011.
5. Chaos 1036, nœud supplémentaire (Serpentes volans + Envoyée, puis Juge de l'Oubli ; pas Hoolay) : 7 cycles pour 7 avec Phaénon à F = 1 (juste) ; Kafka 3 (3-4), comme sur la vidéo du joueur (le 2 est un record) ; Louve 0 pour 3 (record probablement antérieur à Aha E2 et à son cône : la sim donne 2 avec Aha E0 sans cône ; ne plus s'en servir de référence). État d'IA encore non suivi : Forte réverbération de l'Envoyée spectrale.
Côté propriétaire : redéployer `clever-function` (import des étoiles Arbitrage), réimporter son compte via HoYoLAB.
