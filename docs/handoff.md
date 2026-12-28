> **Passation la plus récente : [`passation-2026-12-28.md`](passation-2026-12-28.md)** (versions 1.192.1 et 1.197.0). Le texte ci-dessous date de la 1.113.0.

# Passation — Layrical (2026-12-22, version 1.113.0)

Format en six parties (méthode « handoff.md ») : la nouvelle session repart de CE fichier, sans relire l'ancienne conversation.
Chemins utiles : projet `/home/claude/srt` ; données du jeu `/home/claude/data-jeu/tbgd/repo` (lis avec `git show HEAD:Config/...`) ; textures `/home/claude/umaichanuwu/starrailtextures`. Dossier à fournir à la nouvelle session : le dépôt `Funkyll7/starrail-tracker` (le clone des données du jeu est préparé dans l'environnement ; sinon `git clone --filter=blob:none https://github.com/DimbreathBot/TurnBasedGameData`).

## 1. Objectif
Faire coller le simulateur de modes de fin de jeu (Chaos, Fiction pure, Ombre apocalyptique, Arbitrage) au jeu réel **sans multiplicateur** (`data/modes/calage.json` → `parMode` vers 1) et garder le site (suivi de compte, import HoYoLAB, étoiles en jeu) fiable. Règles permanentes dans `CLAUDE.md`.

## 2. État actuel
**Mise à jour 1.113.0** : l'état à jour, les mesures et les pistes sont dans `CLAUDE.md` (« État du simulateur ») et dans l'entrée 1.113.0 de `PROJET.md`. Ce qui suit date de la 1.111.5.

- Version 1.111.5 poussée sur `main`, `npm test` à 0 échec.
- Calage : ombre 1,05 ; chaos 1,25 ; **fiction 1,0** (résolu) ; arbitrage 1,5.
- Fiction pure : total sim ≈ 104 000 contre 91 640 réels (Castorice 21 785 contre 21 520 ; Acheron plafonne à 40 000 contre 30 120).
- Ombre nœud 3 (Chevalier d'argent) : 805 AV en sim (1.116.0, F = 1) contre 1 291 réels ; avant la première Rupture le boss perd ses PV ≈ 3 fois trop vite (voir PROJET.md, 1.113.3).
- Arbitrage : Cav I 3 cycles (réel ≤ 2), Cav II 5 (OK), Cav III perdu (réel gagné), Roi non mesuré.

## 3. Fichiers en cours / à connaître
`assets/js/domain/sim/battle.js` (moteur ; `buffAleaVague`, modèle du Chevalier `chev*`, `encCoup`), `modes.js`, `data/modes/{calage,boss,fiction,arbitrage,ombre,chaos}.json`, `data/reference/revue/modes/*.json`, `PROJET.md` § 8 bis, `tools/mesure/*` (scripts de mesure ; ids en slug : `ruanmei` ≠ `rmc`).

## 4. Changements faits (cette phase, 1.110.x → 1.111.5)
Chevalier : 80 % partagés avec les atténuations du boss, provocation du Bouclier (Skill15), calage ombre 1,1 → 1,05. Fiction pure : le bonus de vague (`FantasticStory_Wave_Ability_0001`, Retarget ByRandom) ne touche qu'un ennemi tiré au hasard + un tirage après chaque ultime ; calage 2,3 → 1,0. [Corrigé en 1.112.0 : il touche TOUS les ennemis ; calage 2,0, écart encore inexpliqué.] Hoolay : `vitParLoup` 0, sources confirmées (compte à rebours 105, avance 0,85). Hashs `BE_Index` / `BE_Count` résolus. Chronologie vidéo réelle du nœud 3 dans `calage.json` `runsReelles`. Setup : `CLAUDE.md`, `docs/`, `tools/mesure/`.

## 5. Tentatives ratées (ne pas refaire)
- Vitesse du boss Chevalier ×1,15 / ×1,3 : aucun effet sur la durée. Bouclier au 4ᵉ tour à la place de la Piété : combat plus court (pire).
- Hash 696029444 (Phainon) : résolu, c'est la fonction `max` (pas une variable) ; rien à changer dans la sim.
- Avance 0,77 de Hoolay : les fichiers donnent `SkillP03` = [0 ; 0,15 ; 0,33] (P3 = index 2 = 0,33) ; le 0,77 du wiki n'est pas reproductible.
- Mesures de l'Ombre faites avec `rmc` (Pionnier Souvenir) au lieu de `ruanmei` : faussées, à ne pas réutiliser.
- DoT et statues : le joueur croyait qu'ils ne passent pas ; faux (HitDamageSplit sans filtre) — version 1.110.1 annulée en 1.110.2.
- Aucune règle trouvée dans `StrongChallengeEX_*` / `MCommon_SuperArmor` qui retarde la baisse de robustesse du Chevalier.

## 6. Prochaines étapes (ordre conseillé)
1. **Mode plan d'abord** : audit en lecture seule (voir `docs/prompt-opus-5.6.md`).
2. Arbitrage : lire `MCommon_Monster_Floating_DamageReduceController` (`Config/ConfigGlobalModifier/GlobalModifier_Monster.json`, formule décodée : réduction = max × (1 − (PV − verrou)/rampe)), BattleEvent 60061, Yabuli (~450 AV sim contre ~290), DPS Cav III.
3. Chevalier nœud 3 : si le propriétaire réimporte son compte (HoYoLAB), comparer ses vrais niveaux/cônes/reliques à ceux du compte de base avant de toucher au code ; sinon chercher une règle de ciblage/ordre dans les Config (comme pour la Fiction pure).
4. Hoolay DPS, Phainon (durée des 8 tours), Acheron plafonné en Fiction pure.
5. Côté propriétaire : redéployer `clever-function`, réimporter son compte, fournir de nouvelles vidéos de runs réelles.

## Coût / économie de tokens (conseils des reels analysés)
Ne pas faire relire les anciennes conversations (le cache est rechargé et coûte cher) : ce fichier suffit. Lectures ciblées, mesures à 12 graines, un seul sous-agent à la fois.
