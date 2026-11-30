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
 - non comptées : éliminer un ennemi, PV du porteur ou de l'ennemi sous / sur un seuil, bonus de
   quelques tours en début de combat, nombre d'ennemis ≤ 2, conditions de composition d'équipe
   que le simulateur ne vérifie pas (même Voie, ennemis ralentis…), DGT additionnels, soins,
   boucliers, RÉS, réduction des DGT subis.
"""

CORR = {
    "20000": [],  # CRIT pendant 3 tours en début de combat
    "20001": [("heal", 1)],
    "20002": [("dmgBasic", 1), ("dmgSkill", 1)],
    "20003": [],  # PV < 50 %
    "20004": [],  # début de combat
    "20006": [("dmgUlt", 1)],
    "20007": [], "20009": [], "20010": [], "20011": [],
    "20012": [], "20013": [], "20014": [], "20016": [], "20017": [], "20018": [], "20019": [],
    "20020": [("atkPct", 1)],
    "20021": [("energieDebut", 2)],
    "20023": [("elation", 1)],
    "20024": [("cd", 2)],
    "21001": [("dmg", 1, {"n": 2})],
    "21002": [],
    "21003": [],  # ≤ 2 ennemis
    "21005": [("atkPct", 1, {"x": 3})],  # 1 cumul par type de capacité (ATQ normale, compétence, ultime)
    "21006": [("dmgFua", 1)],
    "21008": [("dmgDot", 2)],
    "21009": [],
    "21010": [("dmg", 1, {"n": 2})],
    "21012": [],
    "21013": [("energieDebut", 2), ("dmgUlt", 1)],
    "21015": [("defIgn", 2)],
    "21016": [],
    "21017": [("dmgBasic", 1), ("dmgSkill", 1)],
    "21019": [], "21020": [], "21022": [], "21023": [], "21024": [], "21026": [], "21027": [],
    "21029": [], "21030": [], "21031": [], "21033": [],
    "21034": [("dmg", 1, {"parEnergie": 2})],
    "21037": [("cd", 2, {"n": 3})],
    "21038": [], "21039": [], "21040": [],
    "21041": [("dmg", 1, {"n": 2}), ("atkPct", 5, {"ehrMin": 80})],
    "21042": [("cr", 2)],
    "21043": [], "21044": [],
    "21045": [("spdPct", 2)],
    "21046": [],
    "21047": [("spdPct", 2)],
    "21048": [],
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
    "22000": [],
    "22002": [("dmg", 2)],
    "22003": [("cd", 2)],
    "22004": [],
    "22005": [("atkPct", 2, {"n": 3})],
    "22007": [("elation", 2, {"equipe": True})],
    "22008": [("cd", 2, {"n": 4})],
    "22009": [("cdParElation", 1), ("cdSiAha", 2)],
    "23000": [("atkPct", 2, {"x": 3})],  # 3 ennemis : boss + 2 bras
    "23001": [("dmgBasic", 3, {"parVit": (100, 10, 6)}), ("dmgSkill", 3, {"parVit": (100, 10, 6)})],
    "23002": [("dmg", 3)],
    "23004": [("dmg", 1), ("atkPct", 3)],
    "23005": [("defPct", 3)],
    "23006": [("spdPct", 3, {"n": 4})],
    "23007": [("cr", 5), ("vuln", 3)],
    "23009": [],
    "23010": [("dmgSkill", 2), ("dmgUlt", 2), ("dmgFua", 3)],
    "23011": [("dmg", 2, {"equipe": True})],
    "23012": [],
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
    "23047": [("dmgDot", 4, {"n": 5, "equipe": True}), ("spdPct", 6, {"equipe": True})],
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
    "23061": [],  # un allié doit consommer 4 PC en un seul tour
    "23062": [("dmgUlt", 3, {"parEnergie": 9999, "plafond": 6}), ("cd", 5, {"equipe": True})],
    "23063": [("avance", 2)],
    "23064": [("spdPct", 2)],
    "23065": [("defIgn", 4, {"equipe": True})],
    "24000": [("atkPct", 1, {"n": 2})],
    "24001": [], "24002": [], "24003": [],
    "24004": [("atkPct", 2, {"x": 3}), ("spdPct", 4)],
    "24006": [("elation", 2, {"cible": True})],
}

# « Augmente la VIT de base du porteur de N » : visible dans le panneau, absent des propriétés.
VIT_BASE = {"23036": 1, "23044": 1, "23065": 1}  # numéro du paramètre

# Sets générés (non vérifiés à la main jusqu'ici) : effets relus contre le texte du jeu.
# (pièces, type, valeur, options) ; mêmes options que pour les cônes (valeurs déjà en fraction).
CORR_SETS = {
    "103": [],
    "104": [(4, "cd", 0.25)],
    "105": [(4, "atkPct", 0.05, {"x": 5})],
    "106": [],
    "107": [(4, "dmgSkill", 0.12), (4, "dmg", 0.12)],
    "108": [(4, "defIgn", 0.10)],  # +10 % de plus contre une Faiblesse quantique : non compté
    "109": [(4, "atkPct", 0.20)],
    "111": [],
    "112": [(4, "cr", 0.10)],  # +20 % DGT CRIT contre les ennemis emprisonnés : non compté
    "115": [(2, "dmgFua", 0.20), (4, "atkPct", 0.06, {"x": 8})],
    "118": [(4, "brkPct", 0.30, {"equipe": True})],
    "125": [(4, "spdPct", 0.06), (4, "cd", 0.15, {"equipe": True})],
    "126": [(4, "atkPct", 0.48)],
    "127": [(4, "hpPct", 0.24), (4, "dmg", 0.15, {"equipe": True})],
    "129": [(4, "defIgnElation", 0.10)],  # +1 % par 5 Panache (10 fois max) : non compté
    "130": [(4, "cr", 0.10, {"spdMin": 120}), (4, "cr", 0.08, {"spdMin": 160}), (4, "elation", 0.10, {"equipe": True})],
    "131": [(4, "dmgSkill", 0.18), (4, "dmgUlt", 0.18)],  # 1 cumul en régime établi (−1 au début du tour, +1 par compétence)
    "132": [(4, "cd", 0.28), (4, "dmg", 0.15, {"equipe": True})],
    "133": [(4, "elation", 0.16, {"cible": True}), (4, "cd", 0.12, {"equipe": True})],
    "134": [(4, "dmgBasic", 0.36), (4, "atkPct", 0.20)],
    "304": [(2, "defPct", 0.15, {"ehrMin": 50})],
    "305": [],  # jusqu'à la fin de la 1re attaque seulement
    "307": [(2, "brkPct", 0.20, {"spdMin": 145})],
    "313": [],
    "315": [(2, "dmgFua", 0.25), (2, "cd", 0.25)],
    "318": [(2, "cd", 0.32)],
    "321": [],
    "323": [(2, "spdPct", 0.08, {"equipe": True})],
    "324": [],  # 3 PC consommés dans un même tour
    "325": [(2, "cd", 0.20, {"elationMin": 40}), (2, "cd", 0.12, {"elationMin": 80})],
    "326": [(2, "atkPct", 0.24)],
    "327": [],  # deux persos des Compagnons pionniers
    "328": [(2, "dmg", 0.002, {"parEnergie": 9999, "auDela": 200, "plafondV": 0.32})],
    "329": [(2, "avance", 0.40, {"elationMin": 40})],
    "330": [(2, "brkPct", 0.18, {"equipe": True, "spdMin": 145})],
}
