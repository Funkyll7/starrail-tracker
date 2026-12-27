/**
 * guides.js — build recommandé par les guides, par perso. FICHIER GÉNÉRÉ par
 * tools/generer_guides.mjs depuis data/reference/guides-hoyolab.json et guides.json : ne pas modifier à la main.
 *
 * Chaque entrée : { source: { nom, url, consulte }, sets, cone, mains, cibles, base, stats }
 *   stats  panneau final attendu AVEC les sets et le cône recommandés (comme les guides
 *          l'annoncent) ; builds.js en retire les bonus de sets pour essayer les autres.
 */
export const GUIDES = {
 "1001": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Chevalier du palais de la pureté",
    "n": 4
   },
   {
    "nom": "Belobog des Architectes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Destin injuste",
   "idJeu": "23023",
   "s": 1
  },
  "mains": {
   "corps": "def_pct",
   "pieds": "spd",
   "sphere": "def_pct",
   "corde": "def_pct"
  },
  "cibles": {
   "def": 3300
  },
  "base": {
   "hp": 2116.8,
   "atk": 935,
   "def": 1234.8,
   "spd": 101
  },
  "stats": {
   "hp": 2822,
   "atk": 1288,
   "def": 4377,
   "spd": 126,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "def_pct",
   "spd"
  ],
  "cones": [
   23023,
   21002
  ]
 },
 "1002": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Perdition dans l'Érudition",
    "n": 4
   },
   {
    "nom": "Arène rutilante",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Dans la nuit",
   "idJeu": "23001",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "atk_pct",
   "corde": "atk_pct",
   "sphere": "dmg"
  },
  "cibles": {
   "cr": 82,
   "cd": 125,
   "atk": 3093
  },
  "base": {
   "hp": 1940.4,
   "atk": 1128.9,
   "def": 859.9,
   "spd": 110
  },
  "stats": {
   "hp": 2646,
   "atk": 3093,
   "def": 967,
   "spd": 110,
   "cr": 82,
   "cd": 125,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23001,
   23012,
   24001
  ]
 },
 "1003": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Grand duc incandescendre",
    "n": 4
   },
   {
    "nom": "Sigonia, terre vierge désolée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Nuit sur la voie lactée",
   "idJeu": "23000",
   "s": 1
  },
  "mains": {
   "sphere": "dmg",
   "corps": "cr/cd",
   "pieds": "atk_pct/spd",
   "corde": "atk_pct/brk"
  },
  "cibles": {
   "cr": 80,
   "cd": 180,
   "atk": 3200
  },
  "base": {
   "hp": 2212,
   "atk": 1338.9,
   "def": 833.5,
   "spd": 96
  },
  "stats": {
   "hp": 2918,
   "atk": 3200,
   "def": 834,
   "spd": 96,
   "cr": 80,
   "cd": 180,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "brk",
   "atk_pct"
  ],
  "cones": [
   23000,
   21045,
   24004
  ]
 },
 "1004": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Parc de bananattractions",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Au nom du monde",
   "idJeu": "23004",
   "s": 1
  },
  "mains": {
   "corps": "cd/cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 80,
   "cd": 160
  },
  "base": {
   "hp": 2183.8,
   "atk": 1203,
   "def": 972.4,
   "spd": 102
  },
  "stats": {
   "hp": 2889,
   "atk": 2595,
   "def": 972,
   "spd": 102,
   "cr": 80,
   "cd": 160,
   "dmg": 53.3,
   "brk": 0,
   "err": 0,
   "ehr": 28,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "cr",
   "atk_pct"
  ],
  "cones": [
   23004,
   23024,
   21001
  ]
 },
 "1005": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Aigle de la frontière du crépuscule",
    "n": 4
   },
   {
    "nom": "Rives enivrantes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Juste de la patience",
   "idJeu": "23006",
   "s": 1
  },
  "mains": {
   "corps": "ehr/atk_pct",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "spd": 160,
   "ehr": 75,
   "atk": 2600
  },
  "base": {
   "hp": 2145,
   "atk": 1261.2,
   "def": 948.1,
   "spd": 100
  },
  "stats": {
   "hp": 3065,
   "atk": 2600,
   "def": 948,
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 62.9,
   "brk": 0,
   "err": 19.4,
   "ehr": 75,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "atk_pct",
   "ehr"
  ],
  "cones": [
   23006,
   22000
  ]
 },
 "1006": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Penacony, terre des rêves",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Pluie incessante",
   "idJeu": "23007",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "spd": 161,
   "cr": 70,
   "cd": 135,
   "ehr": 50
  },
  "base": {
   "hp": 2106.2,
   "atk": 1222.4,
   "def": 923.8,
   "spd": 107
  },
  "stats": {
   "hp": 2812,
   "atk": 1917,
   "def": 924,
   "spd": 161,
   "cr": 70,
   "cd": 135,
   "dmg": 46.9,
   "brk": 0,
   "err": 24.4,
   "ehr": 50,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "cr",
   "cd"
  ],
  "cones": [
   23007,
   22000,
   21015
  ]
 },
 "1008": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Disciple longévive",
    "n": 4
   },
   {
    "nom": "Salsotto inerte",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Traversée impossible",
   "idJeu": "23009",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 70,
   "cd": 140
  },
  "base": {
   "hp": 2469.6,
   "atk": 1181.9,
   "def": 661.6,
   "spd": 102
  },
  "stats": {
   "hp": 4163,
   "atk": 2887,
   "def": 662,
   "spd": 102,
   "cr": 70,
   "cd": 140,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 18,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct"
  ],
  "cones": [
   23009,
   21012,
   24000
  ]
 },
 "1009": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Messager du hackerspace",
    "n": 2
   },
   {
    "nom": "Disciple longévive",
    "n": 2
   },
   {
    "nom": "Flotte de l'éternel",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Roues d'engrenage",
   "idJeu": "20012",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 160,
   "hp": 5000
  },
  "base": {
   "hp": 1869.8,
   "atk": 829.1,
   "def": 727.6,
   "spd": 106
  },
  "stats": {
   "hp": 5000,
   "atk": 1182,
   "def": 891,
   "spd": 160,
   "cr": 11.7,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "hp_pct",
   "def_pct",
   "res"
  ],
  "cones": [
   20012,
   21004,
   21018
  ]
 },
 "1013": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Chasseur de la forêt glaciaire",
    "n": 4
   },
   {
    "nom": "Sigonia, terre vierge désolée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Avant l'aube",
   "idJeu": "23010",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 85,
   "cd": 140,
   "atk": 2400
  },
  "base": {
   "hp": 2011,
   "atk": 1164.2,
   "def": 859.9,
   "spd": 100
  },
  "stats": {
   "hp": 2717,
   "atk": 2400,
   "def": 1053,
   "spd": 125,
   "cr": 85,
   "cd": 140,
   "dmg": 71.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23010,
   24004,
   21027
  ]
 },
 "1014": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Perdition dans l'Érudition",
    "n": 4
   },
   {
    "nom": "Institut cosmique des Sciences de la Vie",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Un couronnement sans joie",
   "idJeu": "23045",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd/atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "atk_pct/err"
  },
  "cibles": {
   "spd": 135,
   "cr": 80,
   "cd": 175,
   "atk": 2500
  },
  "base": {
   "hp": 2194.5,
   "atk": 1183.6,
   "def": 1184.1,
   "spd": 101
  },
  "stats": {
   "hp": 3120,
   "atk": 2500,
   "def": 1184,
   "spd": 135,
   "cr": 80,
   "cd": 175,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23045,
   24000,
   21058
  ]
 },
 "1015": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Génies des étoiles",
    "n": 4
   },
   {
    "nom": "Tengoku@Stream",
    "n": 2
   }
  ],
  "cone": {
   "nom": "L'Enfer où brûlent les idéaux",
   "idJeu": "23046",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "corde": "err/atk_pct",
   "sphere": "atk_pct/dmg",
   "pieds": "atk_pct"
  },
  "cibles": {
   "atk": 3300,
   "cr": 99,
   "cd": 160,
   "spd": 134
  },
  "base": {
   "hp": 2116.8,
   "atk": 1203,
   "def": 1014.3,
   "spd": 105
  },
  "stats": {
   "hp": 2822,
   "atk": 3300,
   "def": 1014,
   "spd": 134,
   "cr": 99,
   "cd": 160,
   "dmg": 32.4,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "atk"
  ],
  "cones": [
   23046,
   24001,
   21062
  ]
 },
 "1101": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Supplice du prêtre",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Le combat n'est pas terminé",
   "idJeu": "23003",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 160,
   "cd": 200
  },
  "base": {
   "hp": 2406.1,
   "atk": 1111.3,
   "def": 996.6,
   "spd": 99
  },
  "stats": {
   "hp": 4151,
   "atk": 1464,
   "def": 997,
   "spd": 160,
   "cr": 5,
   "cd": 200,
   "dmg": 22.4,
   "brk": 0,
   "err": 34.4,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "spd"
  ],
  "cones": [
   23003,
   21025
  ]
 },
 "1102": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Génies des étoiles",
    "n": 4
   },
   {
    "nom": "Glamoth, ligne de front du firmament",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Dans la nuit",
   "idJeu": "23001",
   "s": 1
  },
  "mains": {
   "corps": "cd/cr",
   "pieds": "atk_pct/spd",
   "sphere": "atk_pct/dmg",
   "corde": "atk_pct/err"
  },
  "cibles": {
   "spd": 132,
   "cr": 78,
   "cd": 200,
   "atk": 3400
  },
  "base": {
   "hp": 1989.8,
   "atk": 1222.4,
   "def": 826.8,
   "spd": 115
  },
  "stats": {
   "hp": 2695,
   "atk": 3648,
   "def": 930,
   "spd": 132,
   "cr": 78,
   "cd": 200,
   "dmg": 10,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23001,
   23046,
   23012
  ]
 },
 "1103": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Perdition dans l'Érudition",
    "n": 4
   },
   {
    "nom": "Glamoth, ligne de front du firmament",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Clameur du monde",
   "idJeu": "21013",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "cr": 75,
   "cd": 150,
   "atk": 2400
  },
  "base": {
   "hp": 1764,
   "atk": 1129,
   "def": 771.8,
   "spd": 104
  },
  "stats": {
   "hp": 2470,
   "atk": 2400,
   "def": 772,
   "spd": 104,
   "cr": 75,
   "cd": 150,
   "dmg": 38.9,
   "brk": 0,
   "err": 19.4,
   "ehr": 18,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "spd"
  ],
  "cones": [
   21013,
   21034
  ]
 },
 "1104": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Chevalier du palais de la pureté",
    "n": 4
   },
   {
    "nom": "Belobog des Architectes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Moment de victoire",
   "idJeu": "23005",
   "s": 1
  },
  "mains": {
   "corps": "def_pct",
   "pieds": "spd",
   "sphere": "def_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 134,
   "def": 3500
  },
  "base": {
   "hp": 2455.5,
   "atk": 1019.6,
   "def": 1250.2,
   "spd": 92
  },
  "stats": {
   "hp": 3161,
   "atk": 1372,
   "def": 3500,
   "spd": 134,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 19.4,
   "ehr": 24,
   "res": 18,
   "heal": 0,
   "elation": 0
  },
  "subs": [],
  "cones": [
   23005,
   21009
  ]
 },
 "1105": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Vagabond foulenuage",
    "n": 4
   },
   {
    "nom": "Flotte de l'éternel",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Conversation post-opératoire",
   "idJeu": "21000",
   "s": 1
  },
  "mains": {
   "corps": "heal",
   "pieds": "hp_pct",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 5500
  },
  "base": {
   "hp": 2222.6,
   "atk": 899.7,
   "def": 837.9,
   "spd": 98
  },
  "stats": {
   "hp": 5738,
   "atk": 1253,
   "def": 943,
   "spd": 98,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 27.4,
   "ehr": 0,
   "res": 18,
   "heal": 44.6,
   "elation": 0
  },
  "subs": [
   "hp_pct"
  ],
  "cones": [
   21000,
   21007,
   22001
  ]
 },
 "1106": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Messager du hackerspace",
    "n": 2
   },
   {
    "nom": "Disciple longévive",
    "n": 2
   },
   {
    "nom": "Flotte de l'éternel",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Résolution brillante",
   "idJeu": "21015",
   "s": 1
  },
  "mains": {
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err",
   "corps": "ehr/hp_pct"
  },
  "cibles": {
   "hp": 4500,
   "spd": 160,
   "ehr": 57
  },
  "base": {
   "hp": 1940.4,
   "atk": 1023.1,
   "def": 793.8,
   "spd": 105
  },
  "stats": {
   "hp": 4500,
   "atk": 1560,
   "def": 794,
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 19.4,
   "ehr": 57,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "ehr",
   "hp_pct"
  ],
  "cones": [
   21015,
   22000,
   23007
  ]
 },
 "1107": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Championne de boxe de rue",
    "n": 4
   },
   {
    "nom": "Salsotto inerte",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Danse au crépuscule",
   "idJeu": "23030",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 75,
   "cd": 150
  },
  "base": {
   "hp": 2300.3,
   "atk": 1319.5,
   "def": 948.1,
   "spd": 90
  },
  "stats": {
   "hp": 3236,
   "atk": 3182,
   "def": 948,
   "spd": 90,
   "cr": 75,
   "cd": 150,
   "dmg": 63.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct"
  ],
  "cones": [
   23030,
   23009,
   24000
  ]
 },
 "1108": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Prisonnier enchaîné",
    "n": 4
   },
   {
    "nom": "Glamoth, ligne de front du firmament",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Le temps du printemps",
   "idJeu": "23029",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct/ehr",
   "pieds": "spd/atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "atk_pct/err"
  },
  "cibles": {
   "atk": 3200,
   "spd": 160,
   "ehr": 80
  },
  "base": {
   "hp": 1975.7,
   "atk": 1199.5,
   "def": 926.1,
   "spd": 102
  },
  "stats": {
   "hp": 2681,
   "atk": 3212,
   "def": 926,
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 80,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "atk_pct",
   "spd",
   "brk",
   "res"
  ],
  "cones": [
   23029,
   21008,
   21041
  ]
 },
 "1109": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Station de scellement spatial",
    "n": 2
   }
  ],
  "cone": {
   "nom": "La chute d'un Aiôn",
   "idJeu": "24000",
   "s": 1
  },
  "mains": {
   "corps": "cr/heal",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "atk": 2600,
   "cr": 70,
   "cd": 140
  },
  "base": {
   "hp": 2399,
   "atk": 1146.6,
   "def": 749.7,
   "spd": 94
  },
  "stats": {
   "hp": 3536,
   "atk": 2949,
   "def": 750,
   "spd": 94,
   "cr": 70,
   "cd": 140,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "atk_pct",
   "cr",
   "cd",
   "spd"
  ],
  "cones": [
   24000,
   21005
  ]
 },
 "1110": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Vagabond foulenuage",
    "n": 4
   },
   {
    "nom": "Quille brisée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Nuit de l'épouvante",
   "idJeu": "23017",
   "s": 1
  },
  "mains": {
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err",
   "corps": "heal"
  },
  "cibles": {
   "hp": 6000,
   "spd": 150,
   "res": 40
  },
  "base": {
   "hp": 2222.6,
   "atk": 970.2,
   "def": 1080.4,
   "spd": 100
  },
  "stats": {
   "hp": 6000,
   "atk": 1323,
   "def": 1323,
   "spd": 150,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 31.4,
   "ehr": 0,
   "res": 40,
   "heal": 44.6,
   "elation": 0
  },
  "subs": [
   "res",
   "spd",
   "hp_pct"
  ],
  "cones": [
   23017,
   21014,
   21021
  ]
 },
 "1111": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Prisonnier enchaîné",
    "n": 4
   },
   {
    "nom": "Glamoth, ligne de front du firmament",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Bonne nuit et dors bien",
   "idJeu": "21001",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "atk": 3200
  },
  "base": {
   "hp": 1869.9,
   "atk": 1058.4,
   "def": 815.9,
   "spd": 103
  },
  "stats": {
   "hp": 2576,
   "atk": 3200,
   "def": 918,
   "spd": 128,
   "cr": 5,
   "cd": 50,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 18,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "atk_pct",
   "ehr"
  ],
  "cones": [
   21001
  ]
 },
 "1112": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Salsotto inerte",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Inquiétude et soulagement",
   "idJeu": "23016",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 85,
   "cd": 110,
   "atk": 2600
  },
  "base": {
   "hp": 1989.8,
   "atk": 1203,
   "def": 875.3,
   "spd": 110
  },
  "stats": {
   "hp": 2894,
   "atk": 2600,
   "def": 875,
   "spd": 135,
   "cr": 85,
   "cd": 110,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "atk_pct",
   "cr",
   "cd",
   "spd"
  ],
  "cones": [
   23016,
   21010,
   24001
  ]
 },
 "1201": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Génies des étoiles",
    "n": 4
   },
   {
    "nom": "Arène rutilante",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Avant l'aube",
   "idJeu": "23010",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "sphere": "dmg",
   "pieds": "atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "atk": 3200,
   "cr": 88,
   "cd": 144
  },
  "base": {
   "hp": 2081.5,
   "atk": 1234.8,
   "def": 904,
   "spd": 98
  },
  "stats": {
   "hp": 2787,
   "atk": 3200,
   "def": 1017,
   "spd": 98,
   "cr": 88,
   "cd": 144,
   "dmg": 63.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct"
  ],
  "cones": [
   23010,
   21034,
   21027
  ]
 },
 "1202": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Mousquetaire du blé sauvage",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Roues d'engrenage",
   "idJeu": "20012",
   "s": 1
  },
  "mains": {
   "pieds": "spd",
   "corde": "err",
   "sphere": "hp_pct/atk_pct",
   "corps": "atk_pct/hp_pct"
  },
  "cibles": {
   "spd": 160,
   "atk": 2600
  },
  "base": {
   "hp": 1693.4,
   "atk": 846.7,
   "def": 661.5,
   "spd": 112
  },
  "stats": {
   "hp": 3131,
   "atk": 2600,
   "def": 810,
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 8,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "atk_pct",
   "hp_pct",
   "spd"
  ],
  "cones": [
   20012,
   21032,
   21004
  ]
 },
 "1203": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Supplice du prêtre",
    "n": 2
   },
   {
    "nom": "Messager du hackerspace",
    "n": 2
   },
   {
    "nom": "Arbre géant des réflexions profondes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Échos du cercueil",
   "idJeu": "23008",
   "s": 1
  },
  "mains": {
   "corps": "heal/atk_pct",
   "pieds": "spd/atk_pct",
   "sphere": "atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 180,
   "atk": 2900,
   "res": 60
  },
  "base": {
   "hp": 2444.9,
   "atk": 1338.9,
   "def": 760.7,
   "spd": 101
  },
  "stats": {
   "hp": 3591,
   "atk": 2966,
   "def": 856,
   "spd": 180,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 60,
   "heal": 34.6,
   "elation": 0
  },
  "subs": [
   "spd",
   "atk_pct",
   "res",
   "atk"
  ],
  "cones": [
   23008,
   21014,
   21048
  ]
 },
 "1204": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Grand duc incandescendre",
    "n": 4
   },
   {
    "nom": "Parc de bananattractions",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Avant l'aube",
   "idJeu": "23010",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd/atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "cr": 90,
   "cd": 210,
   "atk": 3000
  },
  "base": {
   "hp": 2222.6,
   "atk": 1280.6,
   "def": 948.1,
   "spd": 99
  },
  "stats": {
   "hp": 2928,
   "atk": 3000,
   "def": 1067,
   "spd": 134,
   "cr": 90,
   "cd": 210,
   "dmg": 38.9,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23010,
   24004,
   21060
  ]
 },
 "1205": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Disciple longévive",
    "n": 4
   },
   {
    "nom": "Tranquille demeure des os",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Traversée impossible",
   "idJeu": "23009",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "hp_pct",
   "sphere": "dmg",
   "corde": "hp_pct"
  },
  "cibles": {
   "hp": 7800,
   "cr": 86,
   "cd": 180
  },
  "base": {
   "hp": 2628.4,
   "atk": 1125.4,
   "def": 815.9,
   "spd": 97
  },
  "stats": {
   "hp": 7800,
   "atk": 1478,
   "def": 816,
   "spd": 97,
   "cr": 86,
   "cd": 180,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "hp"
  ],
  "cones": [
   23009,
   22003,
   21058
  ]
 },
 "1206": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Championne de boxe de rue",
    "n": 4
   },
   {
    "nom": "Station de scellement spatial",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Exploration de la mer stellaire",
   "idJeu": "24001",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 70,
   "cd": 140,
   "atk": 2400
  },
  "base": {
   "hp": 1869.9,
   "atk": 1093.7,
   "def": 882,
   "spd": 107
  },
  "stats": {
   "hp": 2912,
   "atk": 2829,
   "def": 992,
   "spd": 107,
   "cr": 70,
   "cd": 140,
   "dmg": 48.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "cr",
   "atk_pct"
  ],
  "cones": [
   24001,
   21010,
   21037
  ]
 },
 "1207": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Garde des neiges hurlantes",
    "n": 4
   },
   {
    "nom": "Quille brisée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Le combat n'est pas terminé",
   "idJeu": "23003",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 145
  },
  "base": {
   "hp": 2081.5,
   "atk": 1129,
   "def": 837.9,
   "spd": 107
  },
  "stats": {
   "hp": 4960,
   "atk": 1595,
   "def": 838,
   "spd": 145,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 29.4,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd"
  ],
  "cones": [
   23003,
   21025
  ]
 },
 "1208": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Messager du hackerspace",
    "n": 2
   },
   {
    "nom": "Disciple longévive",
    "n": 2
   },
   {
    "nom": "Quille brisée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Elle a déjà fermé les yeux",
   "idJeu": "23011",
   "s": 1
  },
  "mains": {
   "pieds": "spd",
   "corde": "err",
   "corps": "hp_pct/def_pct",
   "sphere": "hp_pct/def_pct"
  },
  "cibles": {
   "spd": 150,
   "hp": 8500,
   "def": 1500
  },
  "base": {
   "hp": 2744.8,
   "atk": 889.1,
   "def": 1135.6,
   "spd": 100
  },
  "stats": {
   "hp": 8500,
   "atk": 1242,
   "def": 1500,
   "spd": 150,
   "cr": 23.7,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 31.4,
   "ehr": 0,
   "res": 20,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "hp_pct",
   "spd",
   "def_pct",
   "res"
  ],
  "cones": [
   23011,
   24002,
   21009
  ]
 },
 "1209": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Chasseur de la forêt glaciaire",
    "n": 4
   },
   {
    "nom": "Différenciateur céleste",
    "n": 2
   }
  ],
  "cone": {
   "nom": "D'un sommeil de mort",
   "idJeu": "23012",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "sphere": "dmg",
   "pieds": "atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 30,
   "cd": 200
  },
  "base": {
   "hp": 1951,
   "atk": 1261.2,
   "def": 875.3,
   "spd": 109
  },
  "stats": {
   "hp": 2852,
   "atk": 3057,
   "def": 875,
   "spd": 109,
   "cr": 30,
   "cd": 200,
   "dmg": 63.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "cr",
   "atk_pct"
  ],
  "cones": [
   23012,
   24001,
   21037
  ]
 },
 "1210": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Prisonnier enchaîné",
    "n": 4
   },
   {
    "nom": "Glamoth, ligne de front du firmament",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Les yeux de la proie",
   "idJeu": "21008",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "ehr": 41,
   "atk": 3200
  },
  "base": {
   "hp": 1834.6,
   "atk": 1058.4,
   "def": 771.8,
   "spd": 106
  },
  "stats": {
   "hp": 2540,
   "atk": 3200,
   "def": 772,
   "spd": 131,
   "cr": 5,
   "cd": 50,
   "dmg": 61.3,
   "brk": 24,
   "err": 0,
   "ehr": 41,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "atk_pct",
   "spd",
   "ehr"
  ],
  "cones": [
   21008
  ]
 },
 "1211": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Vagabond foulenuage",
    "n": 4
   },
   {
    "nom": "Quille brisée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Nuit de l'épouvante",
   "idJeu": "23017",
   "s": 1
  },
  "mains": {
   "sphere": "hp_pct",
   "corps": "heal/hp_pct",
   "pieds": "spd/hp_pct",
   "corde": "err/hp_pct"
  },
  "cibles": {
   "spd": 134,
   "hp": 6000,
   "res": 50
  },
  "base": {
   "hp": 2483.7,
   "atk": 1039,
   "def": 1014.3,
   "spd": 98
  },
  "stats": {
   "hp": 6000,
   "atk": 1392,
   "def": 1243,
   "spd": 134,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 31.4,
   "ehr": 0,
   "res": 50,
   "heal": 44.6,
   "elation": 0
  },
  "subs": [
   "spd",
   "hp_pct",
   "res",
   "hp"
  ],
  "cones": [
   23017,
   21000
  ]
 },
 "1212": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Perdition dans l'Érudition",
    "n": 4
   },
   {
    "nom": "Tranquille demeure des os",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Flamme de sang, illumine mon chemin",
   "idJeu": "23039",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct",
   "pieds": "spd/hp_pct",
   "sphere": "dmg/hp_pct",
   "corde": "hp_pct/err"
  },
  "cibles": {
   "hp": 7500,
   "cr": 30,
   "cd": 180
  },
  "base": {
   "hp": 2811.8,
   "atk": 1155.4,
   "def": 882,
   "spd": 96
  },
  "stats": {
   "hp": 7500,
   "atk": 1508,
   "def": 882,
   "spd": 130,
   "cr": 30,
   "cd": 180,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "hp_pct",
   "cr",
   "cd",
   "spd"
  ],
  "cones": [
   23039,
   23014,
   21058
  ]
 },
 "1213": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Hérétique vorace",
    "n": 4
   },
   {
    "nom": "Tengoku@Stream",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Plus brillant que le soleil",
   "idJeu": "23015",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "sphere": "atk_pct/dmg",
   "pieds": "spd/atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "cr": 99,
   "cd": 180,
   "atk": 2600
  },
  "base": {
   "hp": 2300.3,
   "atk": 1333.5,
   "def": 760.7,
   "spd": 102
  },
  "stats": {
   "hp": 3236,
   "atk": 2600,
   "def": 761,
   "spd": 134,
   "cr": 99,
   "cd": 180,
   "dmg": 22.4,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23015,
   24000,
   21019
  ]
 },
 "1214": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Génies des étoiles",
    "n": 4
   },
   {
    "nom": "Salsotto inerte",
    "n": 2
   }
  ],
  "cone": {
   "nom": "La chute d'un Aiôn",
   "idJeu": "24000",
   "s": 1
  },
  "mains": {
   "pieds": "spd",
   "corde": "brk/err",
   "corps": "cr/cd",
   "sphere": "atk_pct/dmg"
  },
  "cibles": {
   "atk": 2200,
   "cr": 70,
   "cd": 140,
   "brk": 150,
   "spd": 145
  },
  "base": {
   "hp": 2116.8,
   "atk": 1129,
   "def": 793.8,
   "spd": 103
  },
  "stats": {
   "hp": 3203,
   "atk": 2200,
   "def": 794,
   "spd": 145,
   "cr": 70,
   "cd": 140,
   "dmg": 18,
   "brk": 150,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "brk",
   "spd"
  ],
  "cones": [
   24000,
   21019,
   21042
  ]
 },
 "1215": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Supplice du prêtre",
    "n": 4
   },
   {
    "nom": "Quille brisée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Ça n'arrête pas de danser !",
   "idJeu": "21018",
   "s": 1
  },
  "mains": {
   "pieds": "spd",
   "corde": "err",
   "corps": "hp_pct/atk_pct",
   "sphere": "hp_pct/atk_pct"
  },
  "cibles": {
   "spd": 180,
   "res": 50
  },
  "base": {
   "hp": 1869.9,
   "atk": 987.9,
   "def": 749.7,
   "spd": 110
  },
  "stats": {
   "hp": 4378,
   "atk": 1617,
   "def": 750,
   "spd": 180,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 50,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "res",
   "hp_pct",
   "atk_pct"
  ],
  "cones": [
   21018,
   21032,
   20012
  ]
 },
 "1217": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
    "n": 4
   },
   {
    "nom": "Arbre géant des réflexions profondes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Nuit de l'épouvante",
   "idJeu": "23017",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 180,
   "hp": 5500
  },
  "base": {
   "hp": 2522.5,
   "atk": 1077.8,
   "def": 1038.6,
   "spd": 98
  },
  "stats": {
   "hp": 6114,
   "atk": 1431,
   "def": 1039,
   "spd": 180,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 31.4,
   "ehr": 0,
   "res": 18,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "hp_pct"
  ],
  "cones": [
   23017,
   21055,
   21000
  ]
 },
 "1218": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Aigle de la frontière du crépuscule",
    "n": 4
   },
   {
    "nom": "Forge de la lanterne Kalpagni",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Le temps du printemps",
   "idJeu": "23029",
   "s": 1
  },
  "mains": {
   "corps": "ehr",
   "pieds": "spd",
   "sphere": "dmg/hp_pct",
   "corde": "err"
  },
  "cibles": {
   "ehr": 140,
   "spd": 150
  },
  "base": {
   "hp": 2310.9,
   "atk": 1183.6,
   "def": 1038.6,
   "spd": 98
  },
  "stats": {
   "hp": 3017,
   "atk": 1536,
   "def": 1039,
   "spd": 150,
   "cr": 5,
   "cd": 50,
   "dmg": 53.3,
   "brk": 0,
   "err": 19.4,
   "ehr": 140,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "ehr",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23029,
   21015,
   21008
  ]
 },
 "1220": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Vaillance du guerrier du vent",
    "n": 4
   },
   {
    "nom": "Duran, dynastie des loups",
    "n": 2
   }
  ],
  "cone": {
   "nom": "La chasse est ouverte",
   "idJeu": "23031",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 99,
   "cd": 120,
   "spd": 134
  },
  "base": {
   "hp": 2000.4,
   "atk": 1236.5,
   "def": 851.1,
   "spd": 112
  },
  "stats": {
   "hp": 2706,
   "atk": 2618,
   "def": 957,
   "spd": 137,
   "cr": 99,
   "cd": 120,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23031,
   23016,
   23020
  ]
 },
 "1221": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Vaillance du guerrier du vent",
    "n": 4
   },
   {
    "nom": "Duran, dynastie des loups",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Danse au crépuscule",
   "idJeu": "23030",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "cr": 85,
   "cd": 130
  },
  "base": {
   "hp": 2416.7,
   "atk": 1261.2,
   "def": 923.8,
   "spd": 94
  },
  "stats": {
   "hp": 3557,
   "atk": 2663,
   "def": 924,
   "spd": 94,
   "cr": 85,
   "cd": 130,
   "dmg": 38.9,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct"
  ],
  "cones": [
   23030,
   24000
  ]
 },
 "1222": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Brigade de fer à l'assaut du fléau",
    "n": 4
   },
   {
    "nom": "Forge de la lanterne Kalpagni",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Essence de l'encens",
   "idJeu": "23032",
   "s": 1
  },
  "mains": {
   "corps": "heal/atk_pct",
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "err/brk"
  },
  "cibles": {
   "spd": 150,
   "brk": 200,
   "atk": 3000
  },
  "base": {
   "hp": 2416.7,
   "atk": 1208.3,
   "def": 965.8,
   "spd": 98
  },
  "stats": {
   "hp": 3557,
   "atk": 3000,
   "def": 966,
   "spd": 150,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 200,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 34.6,
   "elation": 0
  },
  "subs": [
   "brk",
   "spd",
   "atk_pct",
   "res"
  ],
  "cones": [
   23032,
   23008,
   21035
  ]
 },
 "1223": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Duran, dynastie des loups",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Inquiétude et soulagement",
   "idJeu": "23016",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "spd": 134,
   "cr": 96,
   "cd": 150
  },
  "base": {
   "hp": 1869.8,
   "atk": 1181.9,
   "def": 815.8,
   "spd": 111
  },
  "stats": {
   "hp": 2762,
   "atk": 2258,
   "def": 816,
   "spd": 136,
   "cr": 96,
   "cd": 150,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23016,
   23020,
   24001
  ]
 },
 "1224": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Mousquetaire du blé sauvage",
    "n": 4
   },
   {
    "nom": "Arène rutilante",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Inquiétude et soulagement",
   "idJeu": "23016",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "spd": 0,
   "cr": 85,
   "cd": 170
  },
  "base": {
   "hp": 2116.8,
   "atk": 1146.6,
   "def": 904,
   "spd": 102
  },
  "stats": {
   "hp": 2822,
   "atk": 2949,
   "def": 1017,
   "spd": 108.1,
   "cr": 85,
   "cd": 170,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "atk_pct",
   "cd"
  ],
  "cones": [
   23016,
   24001,
   21010
  ]
 },
 "1225": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
    "n": 2
   },
   {
    "nom": "Supplice du prêtre",
    "n": 2
   },
   {
    "nom": "Forge de la lanterne Kalpagni",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Long est le chemin retour",
   "idJeu": "23035",
   "s": 1
  },
  "mains": {
   "corps": "ehr",
   "pieds": "spd",
   "sphere": "hp_pct/def_pct",
   "corde": "err/brk"
  },
  "cibles": {
   "brk": 190,
   "spd": 180,
   "ehr": 65
  },
  "base": {
   "hp": 2078,
   "atk": 1058.4,
   "def": 1219.4,
   "spd": 102
  },
  "stats": {
   "hp": 3889,
   "atk": 1411,
   "def": 1219,
   "spd": 180,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 190,
   "err": 19.4,
   "ehr": 65,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "ehr",
   "brk",
   "spd"
  ],
  "cones": [
   23035,
   21015,
   22000
  ]
 },
 "1301": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Voleur de météorite filante",
    "n": 4
   },
   {
    "nom": "Quille brisée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Échange de bons procédés",
   "idJeu": "21021",
   "s": 1
  },
  "mains": {
   "corps": "heal",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "brk/err"
  },
  "cibles": {
   "spd": 160,
   "brk": 120,
   "hp": 4500
  },
  "base": {
   "hp": 2258,
   "atk": 952.6,
   "def": 837.9,
   "spd": 98
  },
  "stats": {
   "hp": 4500,
   "atk": 1305,
   "def": 838,
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 120,
   "err": 0,
   "ehr": 0,
   "res": 38,
   "heal": 34.6,
   "elation": 0
  },
  "subs": [
   "brk",
   "spd",
   "hp_pct"
  ],
  "cones": [
   21021,
   21048,
   20015
  ]
 },
 "1302": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Aigle de la frontière du crépuscule",
    "n": 4
   },
   {
    "nom": "Salsotto inerte",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Moment de grâce",
   "idJeu": "23018",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 75,
   "cd": 170
  },
  "base": {
   "hp": 2106.2,
   "atk": 1319.5,
   "def": 826.8,
   "spd": 103
  },
  "stats": {
   "hp": 3022,
   "atk": 2612,
   "def": 827,
   "spd": 128,
   "cr": 75,
   "cd": 170,
   "dmg": 53.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "cr",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23018,
   21034,
   24004
  ]
 },
 "1303": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Horloger, maître des machinations oniriques",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Reflet du passé",
   "idJeu": "23019",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct/def_pct",
   "pieds": "spd",
   "sphere": "def_pct/hp_pct",
   "corde": "err"
  },
  "cibles": {
   "brk": 200,
   "spd": 150
  },
  "base": {
   "hp": 2145,
   "atk": 1188.9,
   "def": 1014.3,
   "spd": 104
  },
  "stats": {
   "hp": 3777,
   "atk": 1542,
   "def": 1790,
   "spd": 150,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 200,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "brk",
   "spd",
   "hp_pct",
   "def_pct"
  ],
  "cones": [
   23019,
   21004,
   21018
  ]
 },
 "1304": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Chevalier du palais de la pureté",
    "n": 4
   },
   {
    "nom": "Belobog des Architectes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Destin injuste",
   "idJeu": "23023",
   "s": 1
  },
  "mains": {
   "corde": "def_pct",
   "pieds": "spd/def_pct",
   "corps": "def_pct/cd",
   "sphere": "def_pct/dmg"
  },
  "cibles": {
   "def": 4000,
   "cr": 50,
   "cd": 135
  },
  "base": {
   "hp": 2261.4,
   "atk": 869.7,
   "def": 1316.4,
   "spd": 106
  },
  "stats": {
   "hp": 2967,
   "atk": 1223,
   "def": 4831,
   "spd": 131,
   "cr": 50,
   "cd": 135,
   "dmg": 14.4,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "cr",
   "cd",
   "def_pct"
  ],
  "cones": [
   23023,
   21002,
   23005
  ]
 },
 "1305": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Salsotto inerte",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Baptême de pure réflexion",
   "idJeu": "23020",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 78,
   "cd": 145,
   "spd": 134,
   "atk": 3364
  },
  "base": {
   "hp": 2000.4,
   "atk": 1358.3,
   "def": 990,
   "spd": 103
  },
  "stats": {
   "hp": 2706,
   "atk": 3364,
   "def": 1114,
   "spd": 134,
   "cr": 78,
   "cd": 145,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23020,
   24001,
   21003
  ]
 },
 "1306": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Supplice du prêtre",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Escapade terrestre",
   "idJeu": "23021",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 168,
   "cd": 200
  },
  "base": {
   "hp": 2561.3,
   "atk": 1053.1,
   "def": 948.1,
   "spd": 101
  },
  "stats": {
   "hp": 5091,
   "atk": 1406,
   "def": 948,
   "spd": 168,
   "cr": 5,
   "cd": 200,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "cd"
  ],
  "cones": [
   23021,
   21018,
   23034
  ]
 },
 "1307": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Prisonnier enchaîné",
    "n": 4
   },
   {
    "nom": "Rives enivrantes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Souvenirs refaçonnés",
   "idJeu": "23022",
   "s": 1
  },
  "mains": {
   "corps": "ehr/atk_pct",
   "pieds": "spd/atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "ehr": 120,
   "atk": 4000
  },
  "base": {
   "hp": 2145,
   "atk": 1241.8,
   "def": 948.1,
   "spd": 102
  },
  "stats": {
   "hp": 2851,
   "atk": 4000,
   "def": 948,
   "spd": 134,
   "cr": 5,
   "cd": 50,
   "dmg": 53.3,
   "brk": 0,
   "err": 19.4,
   "ehr": 120,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "ehr",
   "spd",
   "atk_pct",
   "atk"
  ],
  "cones": [
   23022,
   21008,
   21001
  ]
 },
 "1308": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Vie présente d'Izumo et royaume divin de Takama",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Le long de la rive",
   "idJeu": "23024",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd/atk_pct",
   "sphere": "atk_pct/dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "spd": 134,
   "cr": 68,
   "cd": 250,
   "atk": 3500
  },
  "base": {
   "hp": 2183.8,
   "atk": 1333.5,
   "def": 833.5,
   "spd": 101
  },
  "stats": {
   "hp": 2889,
   "atk": 3500,
   "def": 834,
   "spd": 134,
   "cr": 68,
   "cd": 250,
   "dmg": 8,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23024,
   21044,
   21001
  ]
 },
 "1309": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Héros de la chanson triomphale",
    "n": 2
   },
   {
    "nom": "Vaillance du guerrier du vent",
    "n": 2
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Lumières nocturnes",
   "idJeu": "23026",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct",
   "pieds": "atk_pct",
   "sphere": "atk_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 120,
   "atk": 4900
  },
  "base": {
   "hp": 2233.3,
   "atk": 1275.3,
   "def": 948.1,
   "spd": 102
  },
  "stats": {
   "hp": 3341,
   "atk": 4900,
   "def": 948,
   "spd": 120,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "atk_pct",
   "atk",
   "res"
  ],
  "cones": [
   23026
  ]
 },
 "1310": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Brigade de fer à l'assaut du fléau",
    "n": 4
   },
   {
    "nom": "Forge de la lanterne Kalpagni",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Là où les rêves se reposent",
   "idJeu": "23025",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct",
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "brk"
  },
  "cibles": {
   "spd": 162,
   "brk": 280,
   "atk": 2675
  },
  "base": {
   "hp": 1979.2,
   "atk": 1000.2,
   "def": 1305.4,
   "spd": 104
  },
  "stats": {
   "hp": 2685,
   "atk": 2675,
   "def": 1305,
   "spd": 162,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 280,
   "err": 0,
   "ehr": 0,
   "res": 18,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "brk",
   "atk_pct"
  ],
  "cones": [
   23025,
   24000,
   21042
  ]
 },
 "1312": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Perdition dans l'Érudition",
    "n": 4
   },
   {
    "nom": "Salsotto inerte",
    "n": 2
   }
  ],
  "cone": {
   "nom": "La chute d'un Aiôn",
   "idJeu": "24000",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "atk": 2600,
   "cr": 70,
   "cd": 140
  },
  "base": {
   "hp": 2328.5,
   "atk": 1129,
   "def": 793.8,
   "spd": 96
  },
  "stats": {
   "hp": 3034,
   "atk": 2600,
   "def": 972,
   "spd": 96,
   "cr": 70,
   "cd": 140,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "atk_pct",
   "cr",
   "cd"
  ],
  "cones": [
   24000
  ]
 },
 "1313": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Supplice du prêtre",
    "n": 4
   },
   {
    "nom": "Quille brisée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Ascension terrestre",
   "idJeu": "23034",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "hp_pct/def_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 134,
   "cd": 220,
   "res": 50
  },
  "base": {
   "hp": 2406.1,
   "atk": 1116.6,
   "def": 1062.8,
   "spd": 96
  },
  "stats": {
   "hp": 4151,
   "atk": 1469,
   "def": 1196,
   "spd": 134,
   "cr": 5,
   "cd": 220,
   "dmg": 0,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 50,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "cd",
   "res"
  ],
  "cones": [
   23034,
   23003,
   21032
  ]
 },
 "1314": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Grand duc incandescendre",
    "n": 4
   },
   {
    "nom": "Sigonia, terre vierge désolée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "L'espoir n'a pas de prix",
   "idJeu": "23028",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 80,
   "cd": 120
  },
  "base": {
   "hp": 2039.2,
   "atk": 1241.8,
   "def": 1038.6,
   "spd": 103
  },
  "stats": {
   "hp": 2745,
   "atk": 2355,
   "def": 1039,
   "spd": 128,
   "cr": 80,
   "cd": 120,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "cr",
   "spd"
  ],
  "cones": [
   23028,
   24004
  ]
 },
 "1315": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Brigade de fer à l'assaut du fléau",
    "n": 4
   },
   {
    "nom": "Talia, royaume du banditisme",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Le début d'une seconde vie",
   "idJeu": "23027",
   "s": 1
  },
  "mains": {
   "corps": "cr/hp_pct",
   "pieds": "spd",
   "sphere": "dmg/hp_pct",
   "corde": "brk"
  },
  "cibles": {
   "spd": 158,
   "brk": 220
  },
  "base": {
   "hp": 2261.4,
   "atk": 1203,
   "def": 899.6,
   "spd": 107
  },
  "stats": {
   "hp": 3193,
   "atk": 1772,
   "def": 900,
   "spd": 158,
   "cr": 37.4,
   "cd": 50,
   "dmg": 38.9,
   "brk": 220,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "brk",
   "spd"
  ],
  "cones": [
   23027,
   21047
  ]
 },
 "1317": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Brigade de fer à l'assaut du fléau",
    "n": 4
   },
   {
    "nom": "Talia, royaume du banditisme",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Écritures ninjutsu : Justice éblouissante",
   "idJeu": "23033",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct",
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "brk"
  },
  "cibles": {
   "spd": 145,
   "brk": 230,
   "atk": 3200
  },
  "base": {
   "hp": 2039.2,
   "atk": 1300,
   "def": 990,
   "spd": 96
  },
  "stats": {
   "hp": 2745,
   "atk": 3200,
   "def": 990,
   "spd": 145,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 230,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "brk",
   "spd"
  ],
  "cones": [
   23033,
   21045,
   24004
  ]
 },
 "1321": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Brigade de fer à l'assaut du fléau",
    "n": 4
   },
   {
    "nom": "Forge de la lanterne Kalpagni",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Une flamme à graver",
   "idJeu": "23050",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct/def_pct",
   "pieds": "spd",
   "sphere": "hp_pct/def_pct",
   "corde": "brk/err"
  },
  "cibles": {
   "spd": 150,
   "brk": 240
  },
  "base": {
   "hp": 2250.8,
   "atk": 1208.3,
   "def": 1069.4,
   "spd": 96
  },
  "stats": {
   "hp": 4901,
   "atk": 1561,
   "def": 1069,
   "spd": 150,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 240,
   "err": 0,
   "ehr": 0,
   "res": 18,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "brk",
   "spd",
   "hp_pct",
   "def_pct"
  ],
  "cones": [
   23050,
   24003,
   22000
  ]
 },
 "1401": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Perdition dans l'Érudition",
    "n": 4
   },
   {
    "nom": "Vie présente d'Izumo et royaume divin de Takama",
    "n": 2
   }
  ],
  "cone": {
   "nom": "L'impénétrable à portée de main",
   "idJeu": "23037",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "atk_pct/spd",
   "sphere": "dmg",
   "corde": "atk_pct/err"
  },
  "cibles": {
   "cr": 85,
   "cd": 120
  },
  "base": {
   "hp": 2116.8,
   "atk": 1314.1,
   "def": 948.1,
   "spd": 99
  },
  "stats": {
   "hp": 2822,
   "atk": 3197,
   "def": 948,
   "spd": 104,
   "cr": 85,
   "cd": 120,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23037,
   24004,
   21034
  ]
 },
 "1402": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Héros de la chanson triomphale",
    "n": 4
   },
   {
    "nom": "Parc de bananattractions",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Doré est le fil du temps",
   "idJeu": "23036",
   "s": 1
  },
  "mains": {
   "corps": "cd/cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "cr": 79,
   "cd": 100,
   "spd": 142
  },
  "base": {
   "hp": 2300.3,
   "atk": 1333.5,
   "def": 882,
   "spd": 114
  },
  "stats": {
   "hp": 3006,
   "atk": 1846,
   "def": 992,
   "spd": 142,
   "cr": 79,
   "cd": 130.8,
   "dmg": 61.3,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct"
  ],
  "cones": [
   23036,
   21051,
   21052
  ]
 },
 "1403": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Poétesse du déclin funèbre",
    "n": 4
   },
   {
    "nom": "Quille brisée",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Si le temps était une fleur",
   "idJeu": "23038",
   "s": 1
  },
  "mains": {
   "corps": "cd/cr",
   "corde": "err",
   "pieds": "hp_pct",
   "sphere": "hp_pct"
  },
  "cibles": {
   "cr": 68,
   "cd": 150,
   "hp": 6000
  },
  "base": {
   "hp": 2317.9,
   "atk": 1053.1,
   "def": 1124.6,
   "spd": 96
  },
  "stats": {
   "hp": 6000,
   "atk": 1406,
   "def": 1125,
   "spd": 88.3,
   "cr": 68,
   "cd": 188.1,
   "dmg": 10,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "cr",
   "hp_pct",
   "res"
  ],
  "cones": [
   23038,
   21004,
   21018
  ]
 },
 "1404": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Perdition dans l'Érudition",
    "n": 4
   },
   {
    "nom": "Tranquille demeure des os",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Flamme de sang, illumine mon chemin",
   "idJeu": "23039",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "hp_pct",
   "corde": "hp_pct",
   "sphere": "dmg/hp_pct"
  },
  "cibles": {
   "cr": 50,
   "cd": 200,
   "hp": 8000
  },
  "base": {
   "hp": 2928.2,
   "atk": 903.2,
   "def": 590.9,
   "spd": 95
  },
  "stats": {
   "hp": 8000,
   "atk": 1256,
   "def": 591,
   "spd": 100,
   "cr": 50,
   "cd": 200,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "hp_pct",
   "spd"
  ],
  "cones": [
   23039,
   21012,
   22003
  ]
 },
 "1405": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Génies des étoiles",
    "n": 4
   },
   {
    "nom": "Arène rutilante",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Une vie forgée dans les flammes",
   "idJeu": "23041",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "sphere": "dmg/atk_pct",
   "corde": "atk_pct",
   "pieds": "atk_pct"
  },
  "cibles": {
   "cr": 90,
   "cd": 100
  },
  "base": {
   "hp": 1922.8,
   "atk": 1338.9,
   "def": 1087.1,
   "spd": 97
  },
  "stats": {
   "hp": 2821,
   "atk": 2849,
   "def": 1087,
   "spd": 97,
   "cr": 90,
   "cd": 100,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23041,
   22004,
   21034
  ]
 },
 "1406": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Penacony, terre des rêves",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Mensonges au gré du vent",
   "idJeu": "23043",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 40,
   "cd": 160,
   "spd": 170
  },
  "base": {
   "hp": 1884,
   "atk": 1222.4,
   "def": 1038.6,
   "spd": 106
  },
  "stats": {
   "hp": 2590,
   "atk": 2103,
   "def": 1039,
   "spd": 170,
   "cr": 40,
   "cd": 160,
   "dmg": 53.3,
   "brk": 0,
   "err": 5,
   "ehr": 10,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "ehr"
  ],
  "cones": [
   23043,
   21015,
   21001
  ]
 },
 "1407": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Poétesse du déclin funèbre",
    "n": 4
   },
   {
    "nom": "Tranquille demeure des os",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Des adieux encore plus beaux",
   "idJeu": "23040",
   "s": 1
  },
  "mains": {
   "corps": "cd/cr",
   "pieds": "hp_pct",
   "corde": "hp_pct",
   "sphere": "hp_pct/dmg"
  },
  "cibles": {
   "cr": 67,
   "cd": 250,
   "hp": 8500
  },
  "base": {
   "hp": 2900,
   "atk": 1053.1,
   "def": 882,
   "spd": 95
  },
  "stats": {
   "hp": 8582,
   "atk": 1406,
   "def": 882,
   "spd": 87.4,
   "cr": 67,
   "cd": 250,
   "dmg": 24.4,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "cr",
   "hp_pct",
   "spd"
  ],
  "cones": [
   23040,
   21052
  ]
 },
 "1408": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Capitaine des mers déchaînées",
    "n": 4
   },
   {
    "nom": "Arcadie des rêves tissés",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Ainsi s'embrase l'aurore",
   "idJeu": "23044",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "cr": 88,
   "cd": 160,
   "atk": 2800
  },
  "base": {
   "hp": 2388.5,
   "atk": 1270.1,
   "def": 1100.3,
   "spd": 106
  },
  "stats": {
   "hp": 3094,
   "atk": 2800,
   "def": 1100,
   "spd": 111,
   "cr": 88,
   "cd": 160,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "cr",
   "atk_pct"
  ],
  "cones": [
   23044,
   24000,
   23002
  ]
 },
 "1409": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
    "n": 4
   },
   {
    "nom": "Arbre géant des réflexions profondes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Éternels soient les arcs-en-ciel",
   "idJeu": "23042",
   "s": 1
  },
  "mains": {
   "corps": "heal",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 5500,
   "spd": 200,
   "cd": 80,
   "res": 30
  },
  "base": {
   "hp": 2250.8,
   "atk": 864.4,
   "def": 1159.8,
   "spd": 110
  },
  "stats": {
   "hp": 5500,
   "atk": 1217,
   "def": 1160,
   "spd": 200,
   "cr": 5,
   "cd": 80,
   "dmg": 0,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 30,
   "heal": 34.6,
   "elation": 0
  },
  "subs": [
   "spd",
   "hp_pct",
   "res",
   "hp"
  ],
  "cones": [
   23042,
   24005,
   21050
  ]
 },
 "1410": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Prisonnier enchaîné",
    "n": 4
   },
   {
    "nom": "Rives enivrantes",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Ce pourquoi chantent les océans",
   "idJeu": "23047",
   "s": 1
  },
  "mains": {
   "corps": "ehr/atk_pct",
   "pieds": "spd/atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "ehr": 120,
   "atk": 3500
  },
  "base": {
   "hp": 2155.6,
   "atk": 1236.5,
   "def": 948.1,
   "spd": 102
  },
  "stats": {
   "hp": 2861,
   "atk": 3500,
   "def": 948,
   "spd": 141,
   "cr": 5,
   "cd": 50,
   "dmg": 38.9,
   "brk": 0,
   "err": 19.4,
   "ehr": 120,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "ehr",
   "spd",
   "atk_pct",
   "atk"
  ],
  "cones": [
   23047,
   22000,
   21061
  ]
 },
 "1412": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Supplice du prêtre",
    "n": 4
   },
   {
    "nom": "Lushaka, les mers englouties",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Une ère gravée dans le sang doré",
   "idJeu": "23048",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct/cd",
   "pieds": "spd/atk_pct",
   "sphere": "atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "atk": 4500,
   "spd": 136
  },
  "base": {
   "hp": 2310.9,
   "atk": 1255.9,
   "def": 948.1,
   "spd": 99
  },
  "stats": {
   "hp": 3248,
   "atk": 4500,
   "def": 948,
   "spd": 136,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "atk_pct",
   "spd",
   "cd",
   "atk"
  ],
  "cones": [
   23048,
   21018,
   21032
  ]
 },
 "1413": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Libératrice d'un monde nouveau",
    "n": 4
   },
   {
    "nom": "Tranquille demeure des os",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Jusqu'aux étoiles de l'Éternuitée",
   "idJeu": "23049",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "sphere": "hp_pct/dmg",
   "pieds": "hp_pct/spd",
   "corde": "hp_pct/err"
  },
  "cibles": {
   "cd": 170,
   "cr": 64
  },
  "base": {
   "hp": 2483.7,
   "atk": 1072.5,
   "def": 1045.1,
   "spd": 99
  },
  "stats": {
   "hp": 7898,
   "atk": 1425,
   "def": 1045,
   "spd": 99,
   "cr": 64,
   "cd": 170,
   "dmg": 0,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cd",
   "spd",
   "cr"
  ],
  "cones": [
   23049,
   24005,
   21057
  ]
 },
 "1414": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Ermite des étoiles",
    "n": 4
   },
   {
    "nom": "Lushaka, les mers englouties",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Par-delà les paysages infinis",
   "idJeu": "23051",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct",
   "pieds": "atk_pct/spd",
   "sphere": "atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "atk": 3800
  },
  "base": {
   "hp": 2106.2,
   "atk": 1164.2,
   "def": 1239.2,
   "spd": 97
  },
  "stats": {
   "hp": 2812,
   "atk": 4097,
   "def": 1518,
   "spd": 134,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "atk_pct"
  ],
  "cones": [
   23051,
   21053
  ]
 },
 "1415": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Libératrice d'un monde nouveau",
    "n": 4
   },
   {
    "nom": "Amphoreus, la terre éternelle",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Éternel amour",
   "idJeu": "23052",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "hp_pct"
  },
  "cibles": {
   "hp": 5472,
   "spd": 172,
   "cd": 181,
   "cr": 50
  },
  "base": {
   "hp": 2667.2,
   "atk": 922.6,
   "def": 1045.1,
   "spd": 101
  },
  "stats": {
   "hp": 5472,
   "atk": 1275,
   "def": 1045,
   "spd": 172,
   "cr": 50,
   "cd": 181,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "cr",
   "cd",
   "hp_pct"
  ],
  "cones": [
   23052,
   24005,
   21050
  ]
 },
 "1501": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Illustre magical girl",
    "n": 4
   },
   {
    "nom": "Tengoku@Stream",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Écran d'artifice",
   "idJeu": "23053",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd/atk_pct",
   "sphere": "atk_pct/hp_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "atk": 3600,
   "cr": 99,
   "cd": 210
  },
  "base": {
   "hp": 2106.2,
   "atk": 1222.4,
   "def": 923.8,
   "spd": 107
  },
  "stats": {
   "hp": 2812,
   "atk": 3600,
   "def": 924,
   "spd": 134,
   "cr": 99,
   "cd": 210,
   "dmg": 0,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 28
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23053,
   21064,
   21065
  ]
 },
 "1502": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Oracle des horizons lointains",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Lorsqu'elle décida de voir",
   "idJeu": "23054",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd",
   "sphere": "hp_pct/def_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 192,
   "cr": 72,
   "cd": 110
  },
  "base": {
   "hp": 2300.3,
   "atk": 994.9,
   "def": 1184.1,
   "spd": 101
  },
  "stats": {
   "hp": 4000,
   "atk": 1348,
   "def": 1184,
   "spd": 192,
   "cr": 72,
   "cd": 110,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 10
  },
  "subs": [
   "spd",
   "cr",
   "cd"
  ],
  "cones": [
   23054,
   21064,
   22007
  ]
 },
 "1503": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Actrice des songes étoilés",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Couleurs dédiées au lendemain",
   "idJeu": "23055",
   "s": 1
  },
  "mains": {
   "corps": "heal/def_pct",
   "pieds": "spd",
   "sphere": "def_pct",
   "corde": "err/def_pct"
  },
  "cibles": {
   "spd": 166,
   "def": 4000,
   "res": 50
  },
  "base": {
   "hp": 2261.4,
   "atk": 942,
   "def": 1323,
   "spd": 99
  },
  "stats": {
   "hp": 2967,
   "atk": 1295,
   "def": 4000,
   "spd": 166,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 50,
   "heal": 34.6,
   "elation": 10
  },
  "subs": [
   "spd",
   "def_pct",
   "res"
  ],
  "cones": [
   23055,
   21064,
   24006
  ]
 },
 "1504": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Grand duc incandescendre",
    "n": 4
   },
   {
    "nom": "Épicentre du cosmos",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Bas les masques",
   "idJeu": "23056",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "atk_pct/spd",
   "sphere": "dmg/atk_pct",
   "corde": "atk_pct/err"
  },
  "cibles": {
   "spd": 134,
   "cr": 99,
   "cd": 170,
   "atk": 2500
  },
  "base": {
   "hp": 1700.5,
   "atk": 1411.2,
   "def": 917.3,
   "spd": 106
  },
  "stats": {
   "hp": 2406,
   "atk": 3124,
   "def": 917,
   "spd": 134,
   "cr": 99,
   "cd": 170,
   "dmg": 53.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23056,
   23016,
   24001
  ]
 },
 "1505": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Illustre magical girl",
    "n": 4
   },
   {
    "nom": "Punklorde : niveau zéro",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Printemps des retrouvailles",
   "idJeu": "23058",
   "s": 1
  },
  "mains": {
   "corps": "cd/cr",
   "pieds": "spd/atk_pct",
   "corde": "err",
   "sphere": "dmg/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "cr": 58,
   "cd": 300
  },
  "base": {
   "hp": 2000.4,
   "atk": 1372.4,
   "def": 923.8,
   "spd": 104
  },
  "stats": {
   "hp": 2706,
   "atk": 1725,
   "def": 924,
   "spd": 134,
   "cr": 58,
   "cd": 300,
   "dmg": 38.9,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 26
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23058,
   21065,
   21064
  ]
 },
 "1506": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Illustre magical girl",
    "n": 4
   },
   {
    "nom": "Punklorde : niveau zéro",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Terrain de jeu universel",
   "idJeu": "23057",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd",
   "sphere": "hp_pct/def_pct",
   "corde": "hp_pct/def_pct"
  },
  "cibles": {
   "spd": 200,
   "cr": 80,
   "cd": 125
  },
  "base": {
   "hp": 2212,
   "atk": 864.4,
   "def": 1184.1,
   "spd": 110
  },
  "stats": {
   "hp": 4829,
   "atk": 1217,
   "def": 1184,
   "spd": 200,
   "cr": 80,
   "cd": 125,
   "dmg": 0,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 18
  },
  "subs": [
   "spd",
   "cr",
   "cd"
  ],
  "cones": [
   23057,
   21065,
   21064
  ]
 },
 "1507": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Forge de l'artisan céleste",
    "n": 4
   },
   {
    "nom": "Tranquille demeure des os",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Refonte infernale",
   "idJeu": "23059",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "hp_pct/spd",
   "sphere": "hp_pct/dmg",
   "corde": "err/hp_pct"
  },
  "cibles": {
   "cr": 80,
   "cd": 130
  },
  "base": {
   "hp": 2734.2,
   "atk": 966.7,
   "def": 948.1,
   "spd": 107
  },
  "stats": {
   "hp": 7552,
   "atk": 1320,
   "def": 948,
   "spd": 107,
   "cr": 80,
   "cd": 130,
   "dmg": 22.4,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "hp_pct"
  ],
  "cones": [
   23059,
   21001,
   21015
  ]
 },
 "1508": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Génies des étoiles",
    "n": 4
   },
   {
    "nom": "Tengoku@Stream",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Étoiles scintillantes",
   "idJeu": "23061",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd/atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 134,
   "cr": 98,
   "cd": 190
  },
  "base": {
   "hp": 1894.5,
   "atk": 1333.5,
   "def": 990,
   "spd": 102
  },
  "stats": {
   "hp": 2600,
   "atk": 1926,
   "def": 990,
   "spd": 134,
   "cr": 98,
   "cd": 190,
   "dmg": 56.9,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23061,
   24004,
   21034
  ]
 },
 "1509": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Perdition dans l'Érudition",
    "n": 4
   },
   {
    "nom": "Institut cosmique des Sciences de la Vie",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Je suis tel que tu me vois",
   "idJeu": "23062",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "atk_pct/spd",
   "sphere": "dmg/atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "cr": 98,
   "cd": 115,
   "atk": 2300
  },
  "base": {
   "hp": 2078,
   "atk": 1352.9,
   "def": 972.4,
   "spd": 97
  },
  "stats": {
   "hp": 2784,
   "atk": 2777,
   "def": 972,
   "spd": 134,
   "cr": 98,
   "cd": 115,
   "dmg": 46.9,
   "brk": 0,
   "err": 29.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23062,
   24000,
   21058
  ]
 },
 "1510": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Comme le navigateur Japper Soie le voit",
    "n": 4
   },
   {
    "nom": "Ancrage de l'étoile déchue",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Une étoile illuminant la nuit",
   "idJeu": "23060",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd/atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 134,
   "cr": 99,
   "cd": 125
  },
  "base": {
   "hp": 1972.1,
   "atk": 1391.8,
   "def": 1014.3,
   "spd": 98
  },
  "stats": {
   "hp": 2678,
   "atk": 2301,
   "def": 1014,
   "spd": 134,
   "cr": 99,
   "cd": 125,
   "dmg": 46.9,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23060,
   24004,
   21034
  ]
 },
 "1511": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Actrice des songes étoilés",
    "n": 4
   },
   {
    "nom": "Moment d'allégresse divin",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Au premier écho d'Aha",
   "idJeu": "23065",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd",
   "sphere": "hp_pct/def_pct",
   "corde": "hp_pct/def_pct"
  },
  "cibles": {
   "spd": 180,
   "cr": 88,
   "cd": 160
  },
  "base": {
   "hp": 2000.4,
   "atk": 1261.2,
   "def": 1038.6,
   "spd": 106
  },
  "stats": {
   "hp": 4434,
   "atk": 1614,
   "def": 1039,
   "spd": 180,
   "cr": 88,
   "cd": 160,
   "dmg": 0,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "cr",
   "cd",
   "res"
  ],
  "cones": [
   23065,
   21064,
   24006
  ]
 },
 "1512": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Libératrice d'un monde nouveau",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "À vous !",
   "idJeu": "23063",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct/atk_pct",
   "pieds": "spd",
   "sphere": "hp_pct/atk_pct",
   "corde": "err/hp_pct"
  },
  "cibles": {
   "spd": 175,
   "atk": 2000,
   "hp": 6500
  },
  "base": {
   "hp": 2367.2,
   "atk": 1183.6,
   "def": 882,
   "spd": 95
  },
  "stats": {
   "hp": 6500,
   "atk": 2000,
   "def": 882,
   "spd": 175,
   "cr": 19.7,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "spd",
   "hp_pct",
   "cd"
  ],
  "cones": [
   23063,
   23042,
   24005
  ]
 },
 "1513": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Illustre magical girl",
    "n": 4
   },
   {
    "nom": "Punklorde : niveau zéro",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Un déferlement d'été",
   "idJeu": "23064",
   "s": 1
  },
  "mains": {
   "corps": "cd/cr",
   "pieds": "spd",
   "sphere": "hp_pct/atk_pct",
   "corde": "err"
  },
  "cibles": {
   "spd": 165,
   "cr": 99,
   "cd": 130
  },
  "base": {
   "hp": 2116.8,
   "atk": 1067.2,
   "def": 1135.6,
   "spd": 107
  },
  "stats": {
   "hp": 3737,
   "atk": 1420,
   "def": 1136,
   "spd": 165,
   "cr": 99,
   "cd": 130.8,
   "dmg": 0,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 18
  },
  "subs": [
   "cr",
   "cd",
   "spd",
   "atk_pct"
  ],
  "cones": [
   23064,
   21065,
   21064
  ]
 },
 "1514": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Hérétique vorace",
    "n": 4
   },
   {
    "nom": "Parc de bananattractions",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Pas de service les jours de pluie",
   "idJeu": "23066",
   "s": 1
  },
  "mains": {
   "corps": "cr/cd",
   "pieds": "spd/atk_pct",
   "sphere": "dmg/atk_pct",
   "corde": "atk_pct/err"
  },
  "cibles": {
   "spd": 134,
   "cr": 99,
   "cd": 150,
   "atk": 2100
  },
  "base": {
   "hp": 2155.6,
   "atk": 1338.9,
   "def": 1062.8,
   "spd": 96
  },
  "stats": {
   "hp": 2861,
   "atk": 2270,
   "def": 1063,
   "spd": 134,
   "cr": 99,
   "cd": 150,
   "dmg": 53.3,
   "brk": 0,
   "err": 12,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "cr",
   "cd",
   "atk_pct",
   "spd"
  ],
  "cones": [
   23066,
   23062,
   24000
  ]
 },
 "1515": {
  "source": {
   "nom": "Guide officiel (HoYoLAB), palier Avancé",
   "url": "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion",
   "consulte": "2026-12-26"
  },
  "sets": [
   {
    "nom": "Mousquetaire du blé sauvage",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "D'une même lueur",
   "idJeu": "23067",
   "s": 1
  },
  "mains": {
   "corps": "atk_pct",
   "pieds": "spd/atk_pct",
   "sphere": "atk_pct",
   "corde": "err/atk_pct"
  },
  "cibles": {
   "spd": 158,
   "atk": 4200,
   "cr": 20
  },
  "base": {
   "hp": 2194.5,
   "atk": 1241.8,
   "def": 990,
   "spd": 99
  },
  "stats": {
   "hp": 2900,
   "atk": 4200,
   "def": 990,
   "spd": 158,
   "cr": 20,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "subs": [
   "atk_pct",
   "spd",
   "cr",
   "cd"
  ],
  "cones": [
   23067,
   21004,
   21018
  ]
 }
};
/** Clé du site → clé de GUIDES (id du jeu). */
export const GUIDES_ALIAS = {"castorice":"1407","tribbie":"1403","luocha":"1203","sunday":"1313","ruanmei":"1303","robin":"1309","aventurine":"1304","gallagher":"1301","feixiao":"1220","acheron":"1308","jiaoqiu":"1218","blackswan":"1307","pela":"1106","moze":"1223","theherta":"1401","himeko":"1003","aha":"1511","phainon":"1408","kafka":"1005","danhengpermansorterrae":"1414","luciole":"1310","gepard":"1104","seele":"1102","archer":"1015","bailu":"1211","luka":"1111","hanya":"1215","natasha":"1105","hook":"1109","fuxuan":"1208","hysilens":"1410","clara":"1107","bronya":"1101","silverwolflv999":"1506","welt":"1004","aglaea":"1402","danhengimbibitorlunae":"1213","yanqing":"1209","yaoguang":"1502","guinaifen":"1210","asta":"1009","lynx":"1110","tingyun":"1202","sampo":"1108","march7thimaginaire":"1224","qingque":"1201","sushang":"1206","serval":"1103","arlan":"1008","danheng":"1002","xueyi":"1214","cerydra":"1412","jade":"1314","drratio":"1305","fugue":"1225","herta":"1013","misha":"1312","yukong":"1207"};
/** Pionniers : panneau complet du guide du jeu, pour une Voie jamais lue. */
export const PANNEAUX_JEU = {"8001":{"stats":{"hp":3400,"atk":3000,"def":1000,"spd":134,"cr":70,"cd":130,"dmg":48.9,"brk":0,"err":0,"ehr":0,"res":0,"heal":0,"elation":0},"base":{"hp":2155.6,"atk":1097.2,"def":791.6,"spd":100},"cone":{"nom":"Ouaf ! C'est l'heure de la promenade !","idJeu":"21026","s":1}},"8002":{"stats":{"hp":3400,"atk":3000,"def":1000,"spd":134,"cr":70,"cd":130,"dmg":48.9,"brk":0,"err":0,"ehr":0,"res":0,"heal":0,"elation":0},"base":{"hp":2155.6,"atk":1097.2,"def":791.6,"spd":100},"cone":{"nom":"Ouaf ! C'est l'heure de la promenade !","idJeu":"21026","s":1}},"8003":{"stats":{"hp":3236,"atk":1562,"def":3713,"spd":134,"cr":5,"cd":50,"dmg":0,"brk":0,"err":0,"ehr":0,"res":30,"heal":0,"elation":0},"base":{"hp":2300.3,"atk":1024.9,"def":1135.6,"spd":95},"cone":{"nom":"Texture des Mémoires","idJeu":"24002","s":1}},"8004":{"stats":{"hp":3236,"atk":1562,"def":3713,"spd":134,"cr":5,"cd":50,"dmg":0,"brk":0,"err":0,"ehr":0,"res":30,"heal":0,"elation":0},"base":{"hp":2300.3,"atk":1024.9,"def":1135.6,"spd":95},"cone":{"nom":"Texture des Mémoires","idJeu":"24002","s":1}},"8005":{"stats":{"hp":3777,"atk":1275,"def":1657,"spd":134,"cr":5,"cd":50,"dmg":14.4,"brk":150,"err":0,"ehr":0,"res":10,"heal":0,"elation":0},"base":{"hp":2145,"atk":922.6,"def":1076,"spd":105},"cone":{"nom":"Poursuite du vent","idJeu":"21056","s":1}},"8006":{"stats":{"hp":3777,"atk":1275,"def":1657,"spd":134,"cr":5,"cd":50,"dmg":14.4,"brk":150,"err":0,"ehr":0,"res":10,"heal":0,"elation":0},"base":{"hp":2145,"atk":922.6,"def":1076,"spd":105},"cone":{"nom":"Poursuite du vent","idJeu":"21056","s":1}},"8007":{"stats":{"hp":3000,"atk":1637,"def":1028,"spd":160,"cr":5,"cd":180,"dmg":38.9,"brk":0,"err":24.4,"ehr":0,"res":0,"heal":0,"elation":0},"base":{"hp":1894.5,"atk":1019.6,"def":1027.5,"spd":103},"cone":{"nom":"Victoire éclair","idJeu":"21050","s":1}},"8008":{"stats":{"hp":3000,"atk":1637,"def":1028,"spd":160,"cr":5,"cd":180,"dmg":38.9,"brk":0,"err":24.4,"ehr":0,"res":0,"heal":0,"elation":0},"base":{"hp":1894.5,"atk":1019.6,"def":1027.5,"spd":103},"cone":{"nom":"Victoire éclair","idJeu":"21050","s":1}},"8009":{"stats":{"hp":2800,"atk":2255,"def":1094,"spd":160,"cr":17,"cd":128.1,"dmg":0,"brk":0,"err":24.4,"ehr":0,"res":0,"heal":0,"elation":0},"base":{"hp":2039.2,"atk":994.9,"def":1093.6,"spd":106},"cone":{"nom":"Eau bénite de l'Allégresse","idJeu":"24006","s":1}},"8010":{"stats":{"hp":2800,"atk":2255,"def":1094,"spd":160,"cr":17,"cd":128.1,"dmg":0,"brk":0,"err":24.4,"ehr":0,"res":0,"heal":0,"elation":0},"base":{"hp":2039.2,"atk":994.9,"def":1093.6,"spd":106},"cone":{"nom":"Eau bénite de l'Allégresse","idJeu":"24006","s":1}}};
