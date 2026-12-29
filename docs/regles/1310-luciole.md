# Luciole (1310, kit « luciole »)

Textes officiels du jeu, générés par `tools/extraire_regles.py` ; version renforcée.

## ATQ normale 1131001 : Manœuvre de propulsion éclair

_niveau 6, robustesse affichée (cible, tous, adjacents) 30 / 0 / 0, énergie +20, rend 1 PC_

Inflige des DGT de feu équivalents à 100% de l'ATQ de SAM à un ennemi désigné.

## Compétence 1131002 : Manœuvre de frappe aérienne

_niveau 10, robustesse affichée (cible, tous, adjacents) 60 / 0 / 0, coûte 1 PC_

Consomme un montant de PV équivalent à 40% des PV max du personnage pour régénérer un montant fixe d'énergie équivalent à 60% de son énergie max. Inflige des DGT de feu équivalents à 200% de son ATQ à un ennemi désigné. Si les PV actuels du personnage ne sont pas suffisants, ils sont réduits à 1 lors de l'utilisation de la compétence. Avance la prochaine action du personnage de 25%.

## Ultime 1131003 : Combustion complète de Lampyroptère type IV

_niveau 10, énergie +5_

Entre dans l'état Combustion complète. Avance l'action du personnage de 100 % et son ATQ normale et sa compétence deviennent renforcées. Dans l'état Combustion complète, sa VIT augmente de 60, et lors de l'utilisation de l'ATQ normale renforcée ou de la compétence renforcée, son efficacité de Rupture de faiblesse augmente de 50% et les DGT de rupture que le personnage inflige aux ennemis augmentent de 20% jusqu'à la fin de cette attaque. / Un compte à rebours pour l'effet Combustion complète apparaît dans l'ordre d'action. SAM quitte l'état Combustion complète lorsque le compte à rebours se termine. Le compte à rebours a une VIT fixe de 70. / SAM ne peut pas utiliser son ultime dans l'état Combustion complète.

## Talent ou effet 1131004 : Cœur en feu de la chrysalide

_niveau 10_

Plus ses PV sont bas, moins le personnage subit de DGT. Lorsque ses PV sont inférieurs ou égaux à 20%, l'effet de réduction de DGT est à son maximum, atteignant 40%. Dans l'état Combustion complète, l'effet de réduction de DGT est toujours au maximum et la RÉS aux effets augmente de 30%. / Si ses points d'énergie sont inférieurs à 50% en début de combat, les régénère jusqu'à 50%. Quand l'énergie est à son maximum, tous les malus appliqués au personnage sont dissipés.

## Technique 1131007 : Δ Manœuvre d'incinération météoritique

_niveau 1, robustesse affichée (cible, tous, adjacents) 60 / 0 / 0_

S'envole et se déplace librement dans les airs pendant 5 secondes. Cet effet peut être annulé prématurément en déclenchant une attaque plongeante. À la fin de la durée, plonge et attaque immédiatement tous les ennemis dans une zone définie. Applique une Faiblesse au feu pour 2 tours aux ennemis au début de chaque vague, puis inflige des DGT de feu équivalents à 200% de l'ATQ de SAM à tous les ennemis.

## ATQ normale 1131008 : Décimation pyrogénique de Lampyroptère type IV

_niveau 6, robustesse affichée (cible, tous, adjacents) 45 / 0 / 0, rend 1 PC_

Restaure des PV à hauteur de 20% des PV max du personnage et inflige des DGT de feu équivalents à 200% de l'ATQ de SAM à un ennemi désigné.

## Compétence 1131009 : Surcharge de l'étoile mourante de Lampyroptère type IV

_niveau 10, robustesse affichée (cible, tous, adjacents) 90 / 0 / 45, coûte 1 PC_

Restaure des PV à hauteur de 25 % des PV max du personnage. Applique une Faiblesse au feu à un ennemi désigné et aux cibles adjacentes pour une durée de 2 tours. Inflige des DGT de feu équivalents à (0.2 × effet de Rupture + 200%) de l'ATQ de SAM à cette cible. D'autre part, inflige des DGT de feu équivalents à (0.1 × effet de Rupture + 100%) de l'ATQ de SAM aux cibles adjacentes. L'effet de Rupture comptabilisé ne peut pas excéder 360%.

## Trace 11310101 : Explosion à retardement du module α

Dans l'état Combustion complète, l'effet de Rupture de SAM augmente de 25%. Lorsque l'ATQ normale renforcée ou la compétence renforcée inflige une Rupture de faiblesse à une cible, le compte à rebours de Combustion complète dans l'ordre d'action est retardé de 10%. Cet effet peut se déclencher un maximum de 3 fois durant chaque état Combustion complète.

## Trace 11310102 : Armure auto-réactive du module β

Lorsque SAM est dans l'état Combustion complète avec un effet de Rupture supérieur ou égal à 150%/300%, attaquer une cible ennemie en état de Rupture de faiblesse convertit la réduction de robustesse de cette attaque en 1 instance de 100%/150% de DGT de rupture extrême.

## Trace 11310103 : Noyau de surcharge du module γ

Augmente l'effet de Rupture de SAM de 0.8% pour chaque tranche de 10 points d'ATQ qui dépasse 1800.

## Eidolon 1 de Luciole : Repos de la chrysalide écarlate

Ignore 15% de la DÉF de la cible lors de l'utilisation de la compétence renforcée et la compétence renforcée ne consomme pas de point de compétence.

## Eidolon 2 de Luciole : Chute des cieux fracturés

Lorsque SAM utilise son ATQ normale renforcée ou sa compétence renforcée dans l'état Combustion complète pour éliminer une cible ennemie ou lui infliger une Rupture de faiblesse, 1 tour supplémentaire lui est immédiatement accordé. Cet effet ne peut se déclencher qu'une seule fois par tour et se réinitialise au début du tour de SAM.

## Eidolon 3 de Luciole : Sommeil au milieu de la galaxie silencieuse

Niv. de la compétence +2, jusqu'au Niv. 15 maximum. / Niv. de l'ATQ normale +1, jusqu'au Niv. 10 maximum.

## Eidolon 4 de Luciole : Regard sur la flamme de luciole

Augmente de 50% la RÉS aux effets de SAM dans l'état Combustion complète.

## Eidolon 5 de Luciole : Lueur dans la nuit sans rêve

Niv. de l'ultime +2, jusqu'au Niv. 15 maximum. / Niv. du talent +2, jusqu'au Niv. 15 maximum.

## Eidolon 6 de Luciole : Métamorphose de l'ultime lendemain

Augmente de 20% la PÉN de RÉS au feu de SAM dans l'état Combustion complète. Son efficacité de Rupture de faiblesse augmente de 50% lors de l'utilisation de l'ATQ normale renforcée ou de la compétence renforcée.
