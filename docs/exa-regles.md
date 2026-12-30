# Règles jaunes : trouvé avec Exa (2026-12-29)
- Puissance de combat (Hoolay, Karma, Super idole, Bronya, Tingyun, Cyrène) : VIT/100 × ((1−TC)×ATQ + TC×(DC+1)×ATQ). Source : honkai-star-rail.fandom.com/wiki/Auto-Battle, note 1 (extrait de recherche Exa ; Fandom refuse la lecture directe).
- Poids du tirage (fichiers) : ComplexSkillAISourceIsCombatPowerWeightedRandomTarget, puissance^PowerOfCombatPower (1 par défaut ; Dimanche 1,1) × étiquette DamageCarry^2. Le moteur prend « compte double » (2/1) : corrigé en 1.208.0. Valeur de départ de l'étiquette : inconnue (ReadInfo None).
- Témoignages auto Hoolay : Clara toujours choisie avec Anaxa (hoyolab 2025/09/11), Feixiao (gamefaqs 80921217 #111), Castorice souvent, Evernight parfois (gamer.com.tw 13712), Lingsha en équipe Rupture. Karma : Jiaoqiu le plus souvent (hoyolab 2025/09/11).
- Rien trouvé : départ à 8 points (gamersky seul), ordre des remplacements de l'Immortel, dé gardé en auto, Marée noire (cumul de PV max bloqués, pas de valeur).
- Fil vidéo à regarder : hoyolab.com/article/47970554 (Ombre 4.8, auto, Stellaire).

## Suite (2026-12-29, soir)
- **Formule de puissance : relue avec Exa** sur la même page (note 1 ; elle vaut pour Bronya, Cyrène, Tingyun). Ce n'est pas une seconde source indépendante.
- **Fichiers** : `Base_Common_CompareDPTWithDamageCarry` et `Base_Common_BaseTypeFactor` ont le même contenu (tirage pondéré, PowerOfDamageCarry 2). BaseType est le nom de la Voie dans les fichiers, et le wiki dit « favorise les Voies offensives » : piste, l'étiquette partirait de la Voie. Non prouvé : Feixiao a bien la clé 762466, mais ReadInfo None.
- Dimanche : PowerOfCombatPower 1,1, PowerOfDamageCarry 2 ; `DefaultAITagValue` 0,1 porte sur HadServant, pas sur DamageCarry. Tingyun : même tirage, avec DamageNeedAttack (0,1 par défaut).
- **Hoolay en auto, témoignages** (le choix change d'un combat et d'une équipe à l'autre, ce qui va avec un tirage pondéré) :
  - Castorice / Blade / Tribbie / Lingsha : Blade « très souvent » ; équipe de Rupture : Lingsha (houkaistarrail.gamerstand.net/43196).
  - Équipe Castorice + Evernight : Castorice chez certains, Evernight chez d'autres ; un joueur passe de Castorice à Evernight en remplaçant Cyrène par Hyacine (forum.gamer.com.tw C.php?bsn=72822&snA=13712).
- Karma : Jiaoqiu « le plus souvent » avec Achéron et Hysilens (hoyolab, Polus Polaris, 2025/09/11).
- hoyolab.com/article/47970554 : la page ne donne que les équipes ; il faut regarder la vidéo.
- **Avant de modifier `tirePorteur`, `sundayTarget`, `perleCanon`** : export du compte du joueur, mesure de tous les records avant et après.
- **Fait en 1.208.0** : `puissanceIA` dans `battle.js` remplace la puissance égale et l'ordre de PRIORITE_DPS (`tirePorteur`, `sundayTarget`, `bronyaCible`, `perleCanon`). Hoolay = BattleEvent 20018 (même tirage).
- **Karma = BattleEvent 20023** : note 50 à 0 quand l'étiquette va de 0 à 1, donc un allié SANS étiquette DPS d'abord (colle avec Jiaoqiu). Le moteur le fait déjà ; la fiche `203501201-204` corrigée en 1.208.0.

## Suite (1.208.0)
- **Points (Parieur décadent) : vérifié.** Le wiki (Daring_Diceroller, Gameplay Notes) donne 8 et 9 points de départ, 49 et 99 pour le boss : c'est ce que joue le moteur.
- **Immortel crépusculaire** : le wiki (Unwaning_Ageless_Immortal) confirme les invocations du début et leur ordre. Il donne d'autres avances (75 / 100 / 75 / 50 %) que les fichiers (75 / 100 / 50 / 25 %) : les fichiers priment. Ordre des remplacements : toujours rien.
- **Bronya en auto** : le wiki dit aussi « favorise la valeur d'action la plus haute » ; le moteur ne le joue pas. À lire dans son ComplexSkillAI avant de changer quoi que ce soit.
- Karma (tour de la première Malédiction), dé d'Asat Pramad en auto, Marée noire : rien de chiffré trouvé, il faut une vidéo.
