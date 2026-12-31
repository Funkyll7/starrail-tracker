# Message de démarrage pour Claude Opus 5.6 (nouvelle conversation)

> À coller comme premier message dans une session Claude Code ouverte sur le dépôt `Funkyll7/starrail-tracker`
> (le fichier `CLAUDE.md` à la racine est lu automatiquement). Réponses en français.

---

Tu reprends le projet **Layrical** (dépôt courant). **Démarre en mode plan (rien n'est lancé ni modifié).** Lis d'abord, dans cet ordre et sans tout recopier : `docs/handoff.md` (passation en six parties : c'est ta mémoire, ne relis aucune ancienne conversation), `CLAUDE.md`, la fin de `PROJET.md` (section « 8 bis. En attente » et les 10 dernières entrées), `data/modes/calage.json` (`parMode`, `historique`, `prive/records.json`).

## Ta mission : analyser le projet, pas le modifier tout de suite
Produis un **audit** en 3 temps, puis attends mon feu vert avant de changer du code.

### 1. Cartographie (court)
- Architecture réelle (fichiers, flux de données, dette technique : `battle.js` fait ~13 000 lignes).
- Ce qui est vérifié (sources du jeu) et ce qui est « approche » dans `data/reference/revue/`.

### 2. Diagnostic du simulateur (le cœur)
Objectif du propriétaire : **simulateur ≈ jeu, sans multiplicateur global** (`parMode` → 1). Pour chaque écart ouvert, donne : cause la plus probable, preuve à chercher dans les fichiers du jeu, test de mesure à lancer (scripts dans `tools/mesure/`), et critère d'arrêt.
Écarts ouverts (détails dans `CLAUDE.md`) : Ombre nœud 3 Chevalier d'argent (F ≈ 0,65), Arbitrage (Cav I, Cav III, Roi ; F = 1,5), hash Phainon 696029444, Hoolay Chaos 1036 (DPS et avance 0,77), Fiction pure (Acheron plafonne à 40 000 en sim contre 30 120 réels).
Leçon à réutiliser : la Fiction pure s'est résolue en lisant le fichier de capacité de la vague (`git show HEAD:Config/ConfigAbility/BattleEvent/FantasticStory_Wave_Ability.json`) — un seul ennemi tiré au hasard recevait le bonus, pas tous. **Cherche ce type de règle de ciblage/aléatoire/ordre dans les `Config/ConfigAbility` avant de supposer un écart de dégâts.** Compare aussi les signes d'erreur entre modes : Ombre est trop rapide (dégâts surestimés), Arbitrage trop lent (≈ ×1,45 sous-estimé) → une cause unique « builds du compte » ne suffit pas.

### 3. Plan de travail priorisé
Liste ordonnée (impact / coût), avec ce qui exige le **propriétaire** (réimport HoYoLAB, redéploiement `clever-function`, vidéos de runs réelles) et ce que tu peux faire seul. Propose de déléguer à **un seul** sous-agent Sonnet à la fois (consignes ciblées, mesures avant/après, pas de commit).

## Contraintes
- Rien d'inventé : source citée pour chaque règle (fichier du jeu ou URL). Vérifie les affirmations du propriétaire.
- Ne demande jamais de secrets (cookies HoYoLAB, clés Supabase, etc.).
- Économise les tokens : lectures ciblées (`sed -n`, `grep`, `cut`), pas de dumps ; mesures avec 12 graines.
- Livrable : un rapport ≤ 80 lignes en français, puis le plan. Pas de modification de code dans cette passe.

## Sources complémentaires (reels lus le 2026-12-22 via Chrome ; légendes et commentaires seulement, pas l'audio)
- Passation : le compactage garde les erreurs en tête de la suite ; mieux vaut un fichier `handoff.md` en six parties (objectif, état, fichiers, changements, tentatives ratées, prochaines étapes) puis une session neuve en mode plan → c'est exactement `docs/handoff.md`. Après deux corrections ratées, repars à zéro avec une meilleure consigne.
- Passage à Opus 5.6 : demande au nouveau modèle d'améliorer le workflow et de corriger tout problème trouvé, en précisant les dossiers du projet à fournir (dépôt + clone des données du jeu).
- Coût : ne fais pas relire d'anciennes conversations ; délègue les lectures lourdes à des sous-agents économiques.
- Les reels 3 à 5 n'avaient pas de contenu exploitable (promo, connecteurs).
