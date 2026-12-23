"""
corrections_cones.py — effets des cônes relus À LA MAIN contre le texte du jeu (4.7).

Chaque entrée remplace ce que la lecture automatique a trouvé. Format :
    "id": [(type, p, options), …]      p = numéro du paramètre #p du texte du jeu
options :
    n      numéro du paramètre « nombre de cumuls » (la valeur est multipliée par lui)
    x      multiplicateur constant (ex. 3 ennemis au combat contre le boss de l'Ombre)
    equipe toute l'équipe        cible  l'allié que le porteur soutient (le plus fort en ATQ)
    spdMin / brkMin / crMin / ehrMin / atkMin / energieMin   seuils (en points ou %)
    parEnergie  le bonus vaut « par point d'énergie max », plafonné à ce nombre de points
    plafond     numéro du paramètre qui plafonne la valeur (ex. « jusqu'à 72 % »)
    parVit      (seuil, pas, max) : × nombre de tranches de VIT au-delà du seuil
    parCd       (seuil, pas, max) : × nombre de tranches de DGT CRIT au-delà du seuil
Une liste vide = rien de chiffrable que le simulateur sait utiliser.

Règle des conditions (combat de boss de fin de jeu, 3 cibles : boss + 2 bras) :
 - comptées : ce que le porteur déclenche en jouant normalement (attaquer, compétence, ultime,
   suivi, appliquer ses malus, coups critiques, être attaqué quand le cône le recherche) ;
 - suivies EN COMBAT (option `si`, ou types dédiés — cf. battle.js, « cônes à condition ») :
   PV du porteur ou de la cible, cible ralentie / à DÉF réduite / sous Brûlure, Saignement,
   Stupéfaction ou Faille du vent, en Rupture, nombre de Faiblesses, alliés sous bouclier,
   ennemis ≤ 2 (bras cassés), bonus des N premiers tours (`debut`), DGT additionnels, soins,
   boucliers, RÉS, réduction des DGT subis, aggro ;
 - non comptées : éliminer un ennemi (on ne tue que le boss), retirer un bonus ennemi (les
   bonus du boss ne sont pas modélisés).
options en plus : si (condition suivie en combat), debut (nombre de tours en début de combat),
    seuil (fraction de PV).
"""

CORR = {

    # Relus le 2026-11-30 (finalisation) : conditions que le simulateur sait suivre en combat.
    "20000": [("cr", 1, {"debut": 3})],  # CRIT pendant 3 tours en début de combat
    "20003": [("defPvBas", 3, {"seuil": 0.5})],  # DÉF +16 % de plus sous 50 % PV
    "20004": [("ehr", 1, {"debut": 3})],  # chances d'app. 3 tours en début de combat
    "20007": [],  # élimination d'un ennemi
    "20009": [("dmg", 2, {"si": "pvCibleSup50"})],
    "20010": [("soinUlt", 1)],
    "20011": [("dmg", 1, {"si": "ralenti"})],
    "20012": [("energieAttaqueTouche", 1)],
    "20013": [("energieCompetence", 1)],
    "20014": [],  # élimination d'un ennemi
    "20016": [("cr", 2, {"si": "pvPorteurBas80"})],
    "20017": [("soinRupture", 1)],
    "20018": [("addBasiqueApresCompetence", 1)],
    "20019": [("spd", 1, {"debut": 1, "equipe": True})],
    "21002": [("resEquipe", 2)],
    "21003": [("cr", 2, {"si": "deuxEnnemisMax"})],
    "21009": [("aggroPct", 1), ("dgtSubis", 2)],
    "21012": [("dmg", 2, {"si": "pvCibleSupPorteur"})],
    "21016": [("brulureTouche", 3)],
    "21019": [],
    "21020": [],
    "21022": [("dmg", 2, {"si": "chocFaille"})],
    "21023": [("dgtSubisEquipeDebut", 2, {"debut": 5})],
    "21024": [("riviereVit", 1), ("riviereDgt", 2)],
    "21026": [("dmg", 2, {"si": "brulureSaignement"})],
    "21027": [],
    "21029": [("addApresBasiqueCompetence", 1)],
    "21030": [("defUlt", 2)],
    "21031": [],  # retire un bonus ennemi : les bonus du boss ne sont pas modélisés
    "21033": [],  # élimination d'un ennemi
    "21038": [("flammes", 2)],
    "21039": [("dmgParDef", 3, {"plafond": 4})],
    "21040": [("cdDeuxFaibles", 2)],
    "21043": [("dmg", 2, {"si": "parBouclier"})],
    "21044": [("cd", 2, {"si": "ralentiOuDefReduite"})],
    "21046": [("cdMemeVoie2", 2)],
    "21048": [("energieRupture", 2)],
    "22000": [("energieDefReduite", 2)],
    "22004": [("dmg", 2, {"si": "parFaiblesse"})],
    "23009": [("inaccessible", 3)],
    "23012": [("dormir", 2)],
    "23061": [("etoiles", 2), ("etoilesIgn", 5)],
    "24001": [("cr", 3, {"si": "pvCibleBas50"})],
    "24002": [("texture", 2), ("textureReduc", 5)],
    "24003": [("dotApresUlt", 2)],
    "20001": [("heal", 1)],
    "20002": [("dmgBasic", 1), ("dmgSkill", 1)],
    "20006": [("dmgUlt", 1)],
    "20020": [("atkPct", 1)],
    "20021": [("energieDebut", 2)],
    "20023": [("elation", 1)],
    "20024": [("cd", 2)],
    "21001": [("dmg", 1, {"n": 2})],
    "21005": [("atkPct", 1, {"x": 3})],  # 1 cumul par type de capacité (ATQ normale, compétence, ultime)
    "21006": [("dmgFua", 1)],
    "21008": [("dmgDot", 2)],
    "21010": [("dmg", 1, {"n": 2})],
    "21013": [("energieDebut", 2), ("dmgUlt", 1)],
    "21015": [("defIgn", 2)],
    "21017": [("dmgBasic", 1), ("dmgSkill", 1)],
    "21034": [("dmg", 1, {"parEnergie": 2})],
    "21037": [("cd", 2, {"n": 3})],
    "21041": [("dmg", 1, {"n": 2}), ("atkPct", 5, {"ehrMin": 80})],
    "21042": [("cr", 2)],
    "21045": [("spdPct", 2)],
    "21047": [("spdPct", 2)],
    "21053": [("dmg", 2, {"equipe": True})],
    "21054": [("heal", 2)],
    "21055": [("dmg", 3, {"equipe": True})],
    "21056": [("dmgRupture", 1, {"equipe": True})],
    "21058": [("dmgSkill", 2), ("dmgUlt", 2)],
    "21060": [("dmgUlt", 2), ("dmgFua", 2)],
    "21061": [("vuln", 3)],
    "21062": [("dmgSkill", 2), ("dmgFua", 2)],
    "21064": [("dmgElation", 2, {"equipe": True})],
    "21065": [("elation", 2, {"n": 3})],
    "21066": [("defIgnElation", 2)],
    "22002": [("dmg", 2)],
    "22003": [("cd", 2)],
    "22005": [("atkPct", 2, {"n": 3})],
    "22007": [("elation", 2, {"equipe": True})],
    "22008": [("cd", 2, {"n": 4})],
    "22009": [("cdParElation", 1), ("cdSiAha", 2)],
    "23000": [("atkPct", 2, {"x": 3})],  # 3 ennemis : boss + 2 bras
    "23001": [("dmgBasic", 3, {"parVit": (100, 10, 6)}), ("dmgSkill", 3, {"parVit": (100, 10, 6)})],
    "23002": [("dmg", 3)],
    "23004": [("dmg", 1), ("atkPct", 3)],
    "23005": [("defPct", 3)],
    "23006": [("spdPct", 3, {"n": 4}), ("erosion", 1)],  # Érosion : DoT de foudre 60 % ATQ, 1 tour
    "23007": [("cr", 5), ("vuln", 3)],
    "23010": [("dmgSkill", 2), ("dmgUlt", 2), ("dmgFua", 3)],
    "23011": [("dmg", 2, {"equipe": True})],
    "23014": [("dmg", 3, {"n": 2}), ("defIgn", 4)],
    "23015": [("atkPct", 4, {"n": 3}), ("errPct", 5, {"n": 3})],
    "23016": [("dmgFua", 2), ("cd", 3, {"n": 4, "equipe": True})],
    "23018": [("dmgUlt", 2, {"parEnergie": 3})],
    "23020": [("cd", 2, {"n": 3}), ("dmg", 4)],
    "23022": [("atkPct", 2, {"n": 4}), ("defIgnDot", 3, {"n": 4})],
    "23023": [("cd", 2), ("vuln", 5)],
    "23024": [("dmg", 2), ("dmgUlt", 3)],
    "23025": [("dmgRupture", 2)],
    "23026": [("errPct", 1, {"n": 2}), ("atkPct", 4), ("dmg", 3, {"equipe": True})],
    "23027": [("defIgnRupture", 3), ("spdPct", 4, {"brkMin": 150})],
    "23028": [("dmgFua", 4, {"parCd": (1.2, 0.2, 4)})],
    "23029": [("vuln", 6)],
    "23030": [("dmgFua", 3, {"n": 2})],
    "23031": [("defIgnUlt", 2, {"n": 3})],
    "23032": [("vuln", 2), ("vuln", 4, {"brkMin": 150})],
    "23033": [("energieDebut", 2)],
    "23034": [("dmg", 2, {"n": 3, "cible": True})],
    "23035": [("dmgRupture", 3, {"n": 5, "equipe": True})],
    "23037": [("dmgSkill", 4), ("dmgUlt", 4)],
    "23039": [("dmgSkill", 3), ("dmgUlt", 3)],
    "23041": [("dmg", 3), ("defIgn", 2)],
    "23042": [("vuln", 4)],
    "23043": [("defIgn", 3)],
    "23044": [("defIgn", 2), ("dmg", 3)],
    "23045": [("atkPct", 6), ("atkPct", 2, {"energieMin": 300})],
    "23046": [("atkPct", 4, {"n": 5})],
    "23047": [("vulnDot", 4, {"n": 5, "equipe": True}), ("spdPct", 6, {"equipe": True})],  # Envoûtement : DoT SUBIS +5 % par malus (6 max)
    "23048": [("dmgSkill", 4, {"cible": True})],
    "23050": [("dmgRupture", 2)],
    "23051": [("dmg", 2, {"equipe": True})],
    "23052": [("vuln", 3), ("cd", 2, {"equipe": True})],
    "23053": [("defIgnElation", 6, {"n": 5}), ("elation", 4, {"equipe": True})],
    "23054": [("cr", 2, {"equipe": True}), ("cd", 3, {"equipe": True}), ("errPct", 5)],
    "23055": [("vuln", 4)],
    "23056": [("atkPct", 4), ("vuln", 5)],
    "23057": [("defIgnElation", 2)],
    "23058": [("vuln", 2)],
    "23059": [("cd", 4, {"equipe": True}), ("cd", 5)],
    "23060": [("defIgn", 7), ("dmgUlt", 6, {"n": 5})],
    "23062": [("dmgUlt", 3, {"parEnergie": 9999, "plafond": 6}), ("cd", 5, {"equipe": True})],
    "23063": [("avance", 2)],
    "23064": [("spdPct", 2)],
    "23065": [("defIgn", 4, {"equipe": True})],
    "24000": [("atkPct", 1, {"n": 2})],
    "24004": [("atkPct", 2, {"x": 3}), ("spdPct", 4)],
    "24006": [("elation", 2, {"cible": True})],
}

# « Augmente la VIT de base du porteur de N » : visible dans le panneau, absent des propriétés.
VIT_BASE = {"23036": 1, "23044": 1, "23065": 1}  # numéro du paramètre

# Sets générés (non vérifiés à la main jusqu'ici) : effets relus contre le texte du jeu.
# (pièces, type, valeur, options) ; mêmes options que pour les cônes (valeurs déjà en fraction).
CORR_SETS = {
    "103": [],  # boucliers du porteur +20 % : les boucliers des kits ne sont pas attribués à leur source
    "104": [(4, "cdApresUlt", 0.25)],
    "105": [(4, "atkCumulAttaque", 0.05)],
    "106": [(4, "soinDebutTourPvBas", 0.08), (4, "energieDebutTourPvBas", 5)],
    "107": [(4, "dmgSkill", 0.12), (4, "dmgApresUlt", 0.12)],
    "108": [(4, "defIgn", 0.10), (4, "defIgn", 0.10, {"si": "faibleQuantique"})],
    "109": [(4, "atkPct", 0.20, {"si": "apresCompetence"})],
    "111": [(4, "energieRuptureFaite", 3)],
    "112": [(4, "cr", 0.10, {"si": "malus"}), (4, "cd", 0.20, {"si": "emprisonne"})],
    "115": [(2, "dmgFua", 0.20), (4, "atkCumulFua", 0.06)],
    "118": [(4, "brkPct", 0.30, {"equipe": True})],
    "125": [(4, "bruineVit", 0.06), (4, "bruineCd", 0.15)],
    "126": [(4, "aide", 0.48)],
    "127": [(4, "hpPct", 0.24), (4, "dmg", 0.15, {"equipe": True, "si": "memoPresent"})],
    "129": [(4, "defIgnElation", 0.10)],  # +1 % par 5 Panache (10 fois max) : non compté
    "130": [(4, "cr", 0.10, {"spdMin": 120}), (4, "cr", 0.08, {"spdMin": 160}), (4, "elation", 0.10, {"equipe": True})],
    "131": [(4, "japper", 0.18)],
    "132": [(4, "cd", 0.28, {"si": "defReduite"}), (4, "dmg", 0.15, {"equipe": True, "si": "defReduite"})],
    "133": [(4, "elation", 0.16, {"cible": True}), (4, "cd", 0.12, {"equipe": True})],
    "134": [(4, "dmgBasic", 0.36), (4, "atkNormale", 0.20)],
    "304": [(2, "defPct", 0.15, {"ehrMin": 50})],
    "305": [(2, "crPremiereAttaque", 0.60)],
    "307": [(2, "brkPct", 0.20, {"spdMin": 145})],
    "313": [],
    "315": [(2, "duran", 0.05), (2, "duranCd", 0.25)],
    "318": [(2, "cd", 0.32, {"si": "invocation"})],
    "321": [(2, "arcadie", 1)],
    "323": [(2, "amphoreus", 0.08)],
    "324": [(2, "tengoku", 0.32)],
    "325": [(2, "cd", 0.20, {"elationMin": 40}), (2, "cd", 0.12, {"elationMin": 80})],
    "326": [(2, "atkApresFua", 0.24)],
    "327": [(2, "ancrage", 0.32)],
    "328": [(2, "dmg", 0.002, {"parEnergie": 9999, "auDela": 200, "plafondV": 0.32})],
    "329": [(2, "avance", 0.40, {"elationMin": 40})],
    "330": [(2, "brkPct", 0.18, {"equipe": True, "spdMin": 145})],
}
