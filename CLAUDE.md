# Layrical (starrail-tracker) — instructions pour Claude

Site statique JS (français) : suivi de compte Honkai: Star Rail + simulateur des modes de fin de jeu
(Mémoire du chaos, Fiction pure, Ombre apocalyptique, Arbitrage d'anomalie). Site : https://funkyll7.github.io/starrail-tracker/
Dépôt : Funkyll7/starrail-tracker (GitHub Pages, branche main). Le propriétaire s'appelle Funkyll ; il joue un compte réel.

## Règles permanentes (celles du propriétaire)
- **Réponds toujours en français.** Économise les tokens : sorties filtrées (head/grep/cut), jamais de gros dumps.
- **Réalisme maximal, rien d'inventé.** Chaque règle du simulateur vient des fichiers du jeu ou d'une source web citée. Marque « vérifié » (vert) ou « approche » (jaune) dans `data/reference/revue/` et cherche jusqu'à pouvoir marquer vérifié. **Objectif : simulateur ≈ jeu sans multiplicateur** (`data/modes/calage.json` `parMode` doit tendre vers 1 ; actuellement ombre 1,05, chaos 1,25, fiction 2,0, arbitrage 1,5).
- **Vérifie les affirmations du joueur** : il peut se tromper (exemple : il croyait que les DoT ne passent pas par les statues ; les fichiers disent le contraire).
- Ne supprime rien : masque plutôt que supprimer (sauf si inutile).
- **Un seul sous-agent à la fois**, modèle Sonnet, avec consignes ciblées. Il ne fait ni commit, ni push, ni `nouvelle_version`.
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

## État du simulateur (2026-12-22, version 1.112.0)
Fiction pure : le bonus de vague `FantasticStory_Wave_Ability_0001` touche TOUS les ennemis (ByRandom sans `MaxNumber`) ; la lecture « un seul au hasard » de 1.111.0 était fausse. Facteur fiction 2,0, encore inexpliqué (voir `calage.json`). Voir `PROJET.md` § 8 bis pour la liste vivante.
Ouvert :
1. Ombre nœud 3 (Chevalier d'argent 302401304) : sim ~644 AV contre 1 291 en jeu avec Hysilens/Kafka/Ruan Mei/Dan Heng•PT ; correspond à F ≈ 0,65 (builds du joueur plus faibles ? à vérifier avec un réimport HoYoLAB). Chronologie vidéo réelle dans `calage.json` `runsReelles`.
2. Arbitrage : Cav I 3 cycles (réel ≤ 2), Cav III perdu (réel gagné 5 cycles), Roi non mesuré ; F = 1,5. Pistes : contrôleur `MCommon_Monster_Floating_DamageReduceController` (verrou de PV), BattleEvent 60061, Yabuli ~450 AV en sim contre ~290.
3. Phainon : résolu, le hash 696029444 est la fonction `max` (339799074 `min`, 1776456860 `floor`) ; retard = `BE_Index / max(1, BE_Count − 1)`, déjà conforme dans la sim.
4. Hoolay (Chaos 1036) : DPS trop lent (4/3/10 cycles sim contre 2/3/7) ; avance 0,77 du wiki non retrouvée (fichiers : 0,33).
Côté propriétaire : redéployer `clever-function` (import des étoiles Arbitrage), réimporter son compte via HoYoLAB.
