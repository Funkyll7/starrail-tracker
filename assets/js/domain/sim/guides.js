/**
 * guides.js — build recommandé par les guides, par perso. FICHIER GÉNÉRÉ par
 * tools/generer_guides.mjs depuis data/reference/guides.json : ne pas modifier à la main.
 *
 * Chaque entrée : { source: { nom, url, consulte }, sets, cone, mains, cibles, base, stats }
 *   stats  panneau final attendu AVEC les sets et le cône recommandés (comme les guides
 *          l'annoncent) ; builds.js en retire les bonus de sets pour essayer les autres.
 */
export const GUIDES = {
 "phainon": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/phainon-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2800,
   "def": 1200,
   "atk": 3200,
   "cr": 90,
   "spd": 137,
   "cd": 140
  },
  "base": {
   "hp": 2388.5,
   "atk": 1270.1,
   "def": 1100.3,
   "spd": 106
  },
  "stats": {
   "hp": 3094,
   "atk": 3200,
   "def": 1200,
   "spd": 137,
   "cr": 90,
   "cd": 140,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "acheron": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/acheron-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3100,
   "def": 900,
   "atk": 3700,
   "cd": 190,
   "cr": 70
  },
  "base": {
   "hp": 2183.8,
   "atk": 1333.5,
   "def": 833.5,
   "spd": 101
  },
  "stats": {
   "hp": 3100,
   "atk": 3948,
   "def": 900,
   "spd": 101,
   "cr": 70,
   "cd": 190,
   "dmg": 8,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "aVerifier": "ordre des sets mal lu (Aigle / Plongeur) : Plongeur des eaux mortes retenu"
 },
 "aglaea": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/aglaea-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "hp": 3000,
   "def": 700,
   "atk": 1800,
   "cr": 90,
   "spd": 102,
   "cd": 155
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
   "spd": 139,
   "cr": 90,
   "cd": 155,
   "dmg": 61.3,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "archer": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/archer-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "L'Enfer où brûlent les idéaux",
   "idJeu": "23046",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2700,
   "def": 900,
   "atk": 2800,
   "cr": 90,
   "cd": 110
  },
  "base": {
   "hp": 2116.8,
   "atk": 1203,
   "def": 1014.3,
   "spd": 105
  },
  "stats": {
   "hp": 2822,
   "atk": 2812,
   "def": 1014,
   "spd": 105,
   "cr": 90,
   "cd": 110,
   "dmg": 71.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "arlan": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/arlan-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "La chute d'un Aiôn",
   "idJeu": "24000",
   "s": 5
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3200,
   "def": 800,
   "atk": 2700,
   "spd": 134,
   "cd": 124,
   "cr": 90
  },
  "base": {
   "hp": 2257.9,
   "atk": 1129,
   "def": 727.7,
   "spd": 102
  },
  "stats": {
   "hp": 3200,
   "atk": 2700,
   "def": 800,
   "spd": 134,
   "cr": 90,
   "cd": 124,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 18,
   "heal": 0,
   "elation": 0
  },
  "aVerifier": "sets et cônes mal lus"
 },
 "asta": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/asta-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Messager du hackerspace",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Ça n'arrête pas de danser !",
   "idJeu": "21018",
   "s": 5
  },
  "mains": {
   "corps": "hp_pct",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {},
  "base": {
   "hp": 1975.7,
   "atk": 935,
   "def": 859.9,
   "spd": 106
  },
  "stats": {
   "hp": 4388,
   "atk": 1288,
   "def": 1053,
   "spd": 137.4,
   "cr": 11.7,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "aventurine": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/aventurine-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Ermite des étoiles",
    "n": 4
   },
   {
    "nom": "Quille brisée",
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
   "hp": 2800,
   "def": 4000,
   "cr": 41,
   "spd": 134,
   "cd": 100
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
   "def": 4436,
   "spd": 134,
   "cr": 41,
   "cd": 100,
   "dmg": 14.4,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 20,
   "heal": 0,
   "elation": 0
  }
 },
 "bailu": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/bailu-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
    "n": 4
   },
   {
    "nom": "Flotte de l'éternel",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Nuit de l'épouvante",
   "idJeu": "23017",
   "s": 1
  },
  "mains": {
   "corps": "heal",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {},
  "base": {
   "hp": 2483.7,
   "atk": 1039,
   "def": 1014.3,
   "spd": 98
  },
  "stats": {
   "hp": 5256,
   "atk": 1392,
   "def": 1243,
   "spd": 128.9,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 31.4,
   "ehr": 0,
   "res": 10,
   "heal": 34.6,
   "elation": 0
  }
 },
 "blackswan": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/blackswan-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "ehr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2800,
   "def": 800,
   "atk": 3600,
   "ehr": 120
  },
  "base": {
   "hp": 2145,
   "atk": 1241.8,
   "def": 948.1,
   "spd": 102
  },
  "stats": {
   "hp": 2851,
   "atk": 3600,
   "def": 948,
   "spd": 102,
   "cr": 5,
   "cd": 50,
   "dmg": 53.3,
   "brk": 0,
   "err": 0,
   "ehr": 120,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "bronya": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/bronya-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Ascension terrestre",
   "idJeu": "23034",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {},
  "base": {
   "hp": 2406.1,
   "atk": 1058.4,
   "def": 1062.8,
   "spd": 99
  },
  "stats": {
   "hp": 4151,
   "atk": 1411,
   "def": 1063,
   "spd": 130,
   "cr": 5,
   "cd": 138.8,
   "dmg": 22.4,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  }
 },
 "castorice": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/castorice-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "cd",
   "pieds": "hp_pct",
   "sphere": "hp_pct",
   "corde": "hp_pct"
  },
  "cibles": {
   "hp": 9000,
   "def": 1000,
   "atk": 1500,
   "spd": 95,
   "cd": 180,
   "cr": 99
  },
  "base": {
   "hp": 2900,
   "atk": 1053.1,
   "def": 882,
   "spd": 95
  },
  "stats": {
   "hp": 9000,
   "atk": 1500,
   "def": 1000,
   "spd": 95,
   "cr": 99,
   "cd": 180,
   "dmg": 24.4,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "cerydra": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/cerydra-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "atk_pct",
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 2800,
   "def": 950
  },
  "base": {
   "hp": 2310.9,
   "atk": 1255.9,
   "def": 948.1,
   "spd": 99
  },
  "stats": {
   "hp": 3248,
   "atk": 3724,
   "def": 950,
   "spd": 130,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "clara": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/clara-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Poétesse du déclin funèbre",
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
   "s": 5
  },
  "mains": {
   "corps": "cd",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3400,
   "def": 1000,
   "atk": 4000,
   "spd": 90,
   "cd": 150,
   "cr": 90
  },
  "base": {
   "hp": 2300.3,
   "atk": 1319.5,
   "def": 948.1,
   "spd": 90
  },
  "stats": {
   "hp": 3400,
   "atk": 4000,
   "def": 1000,
   "spd": 90,
   "cr": 90,
   "cd": 174.8,
   "dmg": 53.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "danheng": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/danheng-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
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
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3000,
   "def": 1000,
   "atk": 2400,
   "spd": 134,
   "cr": 95,
   "cd": 130
  },
  "base": {
   "hp": 1940.4,
   "atk": 1128.9,
   "def": 859.9,
   "spd": 110
  },
  "stats": {
   "hp": 3000,
   "atk": 2400,
   "def": 1000,
   "spd": 135,
   "cr": 95,
   "cd": 130,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "aVerifier": "liste des sets mal lue"
 },
 "danhengpermansorterrae": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/danhengpermansorterrae-guide-best-builds",
   "consulte": "2026-12-02"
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
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2800,
   "atk": 3400,
   "spd": 134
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
   "err": 5,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "drratio": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/drratio-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Baptême de pure réflexion",
   "idJeu": "23020",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3000,
   "def": 1200,
   "atk": 3000,
   "spd": 135,
   "cd": 140,
   "cr": 70
  },
  "base": {
   "hp": 2000.4,
   "atk": 1358.3,
   "def": 990,
   "spd": 103
  },
  "stats": {
   "hp": 3000,
   "atk": 3265,
   "def": 1200,
   "spd": 135,
   "cr": 70,
   "cd": 140,
   "dmg": 0,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "feixiao": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/feixiao-guide-best-builds",
   "consulte": "2026-12-02"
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
   "hp": 2700,
   "def": 800,
   "atk": 2600,
   "cr": 90,
   "spd": 142.5,
   "cd": 110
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
   "spd": 142.5,
   "cr": 90,
   "cd": 110,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "fugue": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/fugue-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Long est le chemin retour",
   "idJeu": "23035",
   "s": 1
  },
  "mains": {
   "corps": "ehr",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 3000,
   "spd": 160,
   "brk": 180,
   "ehr": 38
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
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 180,
   "err": 19.4,
   "ehr": 43.2,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "fuxuan": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/fuxuan-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
    "n": 4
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
   "corps": "hp_pct",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 6500,
   "def": 1600,
   "spd": 134,
   "err": 20
  },
  "base": {
   "hp": 2744.8,
   "atk": 889.1,
   "def": 1135.6,
   "spd": 100
  },
  "stats": {
   "hp": 6975,
   "atk": 1242,
   "def": 1600,
   "spd": 134,
   "cr": 23.7,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 31.4,
   "ehr": 0,
   "res": 20,
   "heal": 0,
   "elation": 0
  }
 },
 "gallagher": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/gallagher-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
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
   "corps": "heal",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 4500,
   "def": 1000,
   "spd": 134,
   "brk": 60
  },
  "base": {
   "hp": 2363.8,
   "atk": 1058.4,
   "def": 970.2,
   "spd": 98
  },
  "stats": {
   "hp": 4516,
   "atk": 1411,
   "def": 1000,
   "spd": 134.8,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 73.3,
   "err": 19.4,
   "ehr": 0,
   "res": 28,
   "heal": 34.6,
   "elation": 0
  }
 },
 "gepard": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/gepard-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Une route à jamais paisible",
   "idJeu": "21053",
   "s": 1
  },
  "mains": {
   "corps": "def_pct",
   "pieds": "spd",
   "sphere": "def_pct",
   "corde": "err"
  },
  "cibles": {},
  "base": {
   "hp": 2455.5,
   "atk": 913.7,
   "def": 1184.1,
   "spd": 92
  },
  "stats": {
   "hp": 3161,
   "atk": 1267,
   "def": 2611,
   "spd": 117,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 18,
   "heal": 0,
   "elation": 0
  }
 },
 "guinaifen": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/guinaifen-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Le temps du printemps",
   "idJeu": "23029",
   "s": 1
  },
  "mains": {
   "corps": "ehr",
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3000,
   "def": 1000,
   "atk": 2500,
   "spd": 134,
   "ehr": 70
  },
  "base": {
   "hp": 1834.6,
   "atk": 1164.2,
   "def": 970.2,
   "spd": 106
  },
  "stats": {
   "hp": 3000,
   "atk": 2802,
   "def": 1000,
   "spd": 134,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 24,
   "err": 0,
   "ehr": 113.2,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "hanya": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/hanya-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Messager du hackerspace",
    "n": 4
   },
   {
    "nom": "Lushaka, les mers englouties",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Ça n'arrête pas de danser !",
   "idJeu": "21018",
   "s": 5
  },
  "mains": {
   "corps": "hp_pct",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 3600,
   "def": 1100,
   "spd": 160,
   "err": 20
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
   "def": 1100,
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "hook": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/hook-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
    "n": 4
   },
   {
    "nom": "Arène rutilante",
    "n": 2
   }
  ],
  "cone": {
   "nom": "La chute d'un Aiôn",
   "idJeu": "24000",
   "s": 5
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3700,
   "def": 800,
   "atk": 2500,
   "spd": 134,
   "cd": 120,
   "cr": 80
  },
  "base": {
   "hp": 2399,
   "atk": 1146.6,
   "def": 749.7,
   "spd": 94
  },
  "stats": {
   "hp": 3700,
   "atk": 2500,
   "def": 800,
   "spd": 134,
   "cr": 80,
   "cd": 128.1,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "hysilens": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/hysilens-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "ehr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2800,
   "def": 800,
   "atk": 3400,
   "ehr": 120,
   "spd": 120
  },
  "base": {
   "hp": 2155.6,
   "atk": 1236.5,
   "def": 948.1,
   "spd": 102
  },
  "stats": {
   "hp": 2861,
   "atk": 3400,
   "def": 948,
   "spd": 120,
   "cr": 5,
   "cd": 50,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 120,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "jade": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/jade-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Grand duc incandescendre",
    "n": 4
   },
   {
    "nom": "Vie présente d'Izumo et royaume divin de Takama",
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
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3000,
   "def": 1000,
   "atk": 3200,
   "cd": 120,
   "cr": 80
  },
  "base": {
   "hp": 2039.2,
   "atk": 1241.8,
   "def": 1038.6,
   "spd": 103
  },
  "stats": {
   "hp": 3000,
   "atk": 3200,
   "def": 1039,
   "spd": 103,
   "cr": 80,
   "cd": 120,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 10,
   "heal": 0,
   "elation": 0
  }
 },
 "jiaoqiu": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/jiaoqiu-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Aigle de la frontière du crépuscule",
    "n": 4
   },
   {
    "nom": "La vie sur Vonwacq",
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
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "hp": 4000,
   "def": 1000,
   "atk": 4000,
   "spd": 160,
   "ehr": 140
  },
  "base": {
   "hp": 2310.9,
   "atk": 1183.6,
   "def": 1038.6,
   "spd": 98
  },
  "stats": {
   "hp": 4000,
   "atk": 4000,
   "def": 1039,
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 53.3,
   "brk": 0,
   "err": 24.4,
   "ehr": 140,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "kafka": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/kafka-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Aigle de la frontière du crépuscule",
    "n": 4
   },
   {
    "nom": "Lushaka, les mers englouties",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Avant que le tutoriel ne commence",
   "idJeu": "22000",
   "s": 5
  },
  "mains": {
   "corps": "atk_pct",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "hp": 2800,
   "def": 800,
   "atk": 2600,
   "ehr": 75,
   "spd": 154
  },
  "base": {
   "hp": 2039.2,
   "atk": 1155.4,
   "def": 815.9,
   "spd": 100
  },
  "stats": {
   "hp": 2949,
   "atk": 2600,
   "def": 816,
   "spd": 154,
   "cr": 5,
   "cd": 50,
   "dmg": 38.9,
   "brk": 0,
   "err": 24.4,
   "ehr": 75,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "luciole": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/luciole-guide-best-builds",
   "consulte": "2026-12-02"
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
   "hp": 3000,
   "atk": 2500,
   "brk": 210
  },
  "base": {
   "hp": 1979.2,
   "atk": 1000.2,
   "def": 1305.4,
   "spd": 104
  },
  "stats": {
   "hp": 3000,
   "atk": 2500,
   "def": 1305,
   "spd": 140.3,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 210,
   "err": 0,
   "ehr": 0,
   "res": 18,
   "heal": 0,
   "elation": 0
  }
 },
 "luka": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/luka-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Brigade de fer à l'assaut du fléau",
    "n": 4
   },
   {
    "nom": "Rives enivrantes",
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
   "sphere": "atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2700,
   "def": 1400,
   "atk": 2500,
   "spd": 160,
   "ehr": 70,
   "brk": 150
  },
  "base": {
   "hp": 1869.9,
   "atk": 1058.4,
   "def": 1146.6,
   "spd": 103
  },
  "stats": {
   "hp": 2700,
   "atk": 2749,
   "def": 1400,
   "spd": 160,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 150,
   "err": 0,
   "ehr": 70,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "luocha": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/luocha-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
    "n": 4
   },
   {
    "nom": "Flotte de l'éternel",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Échos du cercueil",
   "idJeu": "23008",
   "s": 1
  },
  "mains": {
   "corps": "heal",
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 3500,
   "def": 1000,
   "atk": 2600,
   "spd": 134
  },
  "base": {
   "hp": 2444.9,
   "atk": 1338.9,
   "def": 760.7,
   "spd": 101
  },
  "stats": {
   "hp": 3884,
   "atk": 2966,
   "def": 1000,
   "spd": 134,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 34.6,
   "elation": 0
  }
 },
 "lynx": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/lynx-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
    "n": 4
   },
   {
    "nom": "Flotte de l'éternel",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Nuit de l'épouvante",
   "idJeu": "23017",
   "s": 1
  },
  "mains": {
   "corps": "heal",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 6000,
   "def": 1000,
   "spd": 134,
   "err": 20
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
   "spd": 134,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 31.4,
   "ehr": 0,
   "res": 10,
   "heal": 34.6,
   "elation": 0
  }
 },
 "moze": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/moze-guide-best-builds",
   "consulte": "2026-12-02"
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
   "hp": 2500,
   "def": 700,
   "atk": 2400,
   "cr": 90,
   "spd": 120,
   "cd": 120
  },
  "base": {
   "hp": 1764,
   "atk": 1181.9,
   "def": 882,
   "spd": 111
  },
  "stats": {
   "hp": 2646,
   "atk": 2400,
   "def": 882,
   "spd": 136,
   "cr": 90,
   "cd": 120,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "natasha": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/natasha-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Valkyrie du soleil et de la foudre",
    "n": 4
   },
   {
    "nom": "Flotte de l'éternel",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Nuit de l'épouvante",
   "idJeu": "23017",
   "s": 1
  },
  "mains": {
   "corps": "heal",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {},
  "base": {
   "hp": 2328.4,
   "atk": 952.6,
   "def": 1036.3,
   "spd": 98
  },
  "stats": {
   "hp": 4971,
   "atk": 1305,
   "def": 1166,
   "spd": 128.9,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 31.4,
   "ehr": 0,
   "res": 18,
   "heal": 34.6,
   "elation": 0
  }
 },
 "qingque": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/qingque-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Poétesse du déclin funèbre",
    "n": 4
   },
   {
    "nom": "Arène rutilante",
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
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2800,
   "def": 1200,
   "atk": 3000,
   "cd": 125,
   "cr": 80
  },
  "base": {
   "hp": 1975.7,
   "atk": 1234.8,
   "def": 970.2,
   "spd": 98
  },
  "stats": {
   "hp": 2800,
   "atk": 3000,
   "def": 1200,
   "spd": 90.2,
   "cr": 80,
   "cd": 125,
   "dmg": 63.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "robin": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/robin-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Capitaine des mers déchaînées",
    "n": 4
   },
   {
    "nom": "Lushaka, les mers englouties",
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
  "cibles": {},
  "base": {
   "hp": 2233.3,
   "atk": 1275.3,
   "def": 948.1,
   "spd": 102
  },
  "stats": {
   "hp": 3341,
   "atk": 3638,
   "def": 948,
   "spd": 107,
   "cr": 5,
   "cd": 66,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "aVerifier": "set de reliques à relire"
 },
 "sampo": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/sampo-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Mensonges au gré du vent",
   "idJeu": "23043",
   "s": 5
  },
  "mains": {
   "corps": "ehr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3000,
   "def": 750,
   "atk": 3000,
   "spd": 134,
   "ehr": 75
  },
  "base": {
   "hp": 1975.7,
   "atk": 1199.5,
   "def": 926.1,
   "spd": 102
  },
  "stats": {
   "hp": 3000,
   "atk": 3000,
   "def": 926,
   "spd": 157.6,
   "cr": 5,
   "cd": 50,
   "dmg": 38.9,
   "brk": 0,
   "err": 0,
   "ehr": 75,
   "res": 10,
   "heal": 0,
   "elation": 0
  }
 },
 "seele": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/seele-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2900,
   "def": 1000,
   "atk": 3400,
   "spd": 115,
   "cd": 150,
   "cr": 90
  },
  "base": {
   "hp": 1989.8,
   "atk": 1222.4,
   "def": 826.8,
   "spd": 115
  },
  "stats": {
   "hp": 2900,
   "atk": 3400,
   "def": 1000,
   "spd": 115,
   "cr": 90,
   "cd": 150,
   "dmg": 48.9,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "silverwolflv999": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/silverwolflv999-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "cr",
   "pieds": "spd",
   "sphere": "atk_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 2800,
   "def": 1100,
   "spd": 134,
   "cr": 97.5,
   "cd": 160
  },
  "base": {
   "hp": 2212,
   "atk": 864.4,
   "def": 1184.1,
   "spd": 110
  },
  "stats": {
   "hp": 2918,
   "atk": 1964,
   "def": 1184,
   "spd": 163.8,
   "cr": 97.5,
   "cd": 160,
   "dmg": 0,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 18
  }
 },
 "sunday": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/sunday-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Ascension terrestre",
   "idJeu": "23034",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 2800,
   "def": 950,
   "spd": 1,
   "cd": 140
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
   "spd": 126.8,
   "cr": 5,
   "cd": 152.1,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 18,
   "heal": 0,
   "elation": 0
  }
 },
 "sushang": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/sushang-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Le début d'une seconde vie",
   "idJeu": "23027",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "brk"
  },
  "cibles": {
   "hp": 3200,
   "def": 1100,
   "atk": 2000,
   "spd": 134,
   "brk": 150
  },
  "base": {
   "hp": 1975.7,
   "atk": 1146.6,
   "def": 882,
   "spd": 107
  },
  "stats": {
   "hp": 4744,
   "atk": 2000,
   "def": 1100,
   "spd": 138.5,
   "cr": 5,
   "cd": 50,
   "dmg": 0,
   "brk": 150,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  },
  "aVerifier": "stats principales PV pour une DPS : à relire"
 },
 "theherta": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/theherta-guide-best-builds",
   "consulte": "2026-12-02"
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
   "corps": "cr",
   "pieds": "atk_pct",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3000,
   "def": 1000,
   "atk": 3500,
   "cd": 120,
   "cr": 90
  },
  "base": {
   "hp": 2116.8,
   "atk": 1314.1,
   "def": 948.1,
   "spd": 99
  },
  "stats": {
   "hp": 3000,
   "atk": 3500,
   "def": 1000,
   "spd": 104,
   "cr": 90,
   "cd": 120,
   "dmg": 61.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "tribbie": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/tribbie-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Si le temps était une fleur",
   "idJeu": "23038",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "hp_pct",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {
   "hp": 6500,
   "def": 900,
   "spd": 95,
   "cd": 225,
   "cr": 80
  },
  "base": {
   "hp": 2317.9,
   "atk": 1053.1,
   "def": 1124.6,
   "spd": 96
  },
  "stats": {
   "hp": 6500,
   "atk": 1406,
   "def": 1125,
   "spd": 95,
   "cr": 80,
   "cd": 225,
   "dmg": 10,
   "brk": 0,
   "err": 19.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "welt": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/welt-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Exploratrice des abîmes",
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
   "corps": "cr",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "err"
  },
  "cibles": {
   "hp": 3000,
   "def": 1200,
   "atk": 2900,
   "spd": 147,
   "cd": 120,
   "cr": 70,
   "ehr": 80
  },
  "base": {
   "hp": 2078,
   "atk": 1203,
   "def": 1038.6,
   "spd": 102
  },
  "stats": {
   "hp": 3000,
   "atk": 2900,
   "def": 1200,
   "spd": 147,
   "cr": 70,
   "cd": 120,
   "dmg": 53.3,
   "brk": 0,
   "err": 19.4,
   "ehr": 88,
   "res": 10,
   "heal": 0,
   "elation": 0
  }
 },
 "yanqing": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/yanqing-guide-best-builds",
   "consulte": "2026-12-02"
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
   "nom": "Dans la nuit",
   "idJeu": "23001",
   "s": 1
  },
  "mains": {
   "corps": "cd",
   "pieds": "spd",
   "sphere": "dmg",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3000,
   "def": 1000,
   "atk": 2500,
   "spd": 160,
   "cr": 30,
   "cd": 170
  },
  "base": {
   "hp": 1951,
   "atk": 1261.2,
   "def": 875.3,
   "spd": 109
  },
  "stats": {
   "hp": 3000,
   "atk": 2663,
   "def": 1000,
   "spd": 160,
   "cr": 31,
   "cd": 170,
   "dmg": 53.3,
   "brk": 0,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 },
 "yaoguang": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/yaoguang-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Oracle des horizons lointains",
    "n": 4
   },
   {
    "nom": "Lushaka, les mers englouties",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Lorsqu'elle décida de voir",
   "idJeu": "23054",
   "s": 1
  },
  "mains": {
   "corps": "cr",
   "pieds": "spd",
   "sphere": "hp_pct",
   "corde": "err"
  },
  "cibles": {},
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
   "spd": 159.3,
   "cr": 56.1,
   "cd": 50,
   "dmg": 0,
   "brk": 0,
   "err": 24.4,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 10
  }
 },
 "yukong": {
  "source": {
   "nom": "Icy Veins",
   "url": "https://www.icy-veins.com/honkai-star-rail/yukong-guide-best-builds",
   "consulte": "2026-12-02"
  },
  "sets": [
   {
    "nom": "Mousquetaire du blé sauvage",
    "n": 4
   },
   {
    "nom": "Flotte de l'éternel",
    "n": 2
   }
  ],
  "cone": {
   "nom": "Reflet du passé",
   "idJeu": "23019",
   "s": 1
  },
  "mains": {
   "corps": "hp_pct",
   "pieds": "spd",
   "sphere": "def_pct",
   "corde": "atk_pct"
  },
  "cibles": {
   "hp": 3800,
   "def": 1400
  },
  "base": {
   "hp": 1975.7,
   "atk": 1129,
   "def": 904.1,
   "spd": 107
  },
  "stats": {
   "hp": 4128,
   "atk": 2218,
   "def": 1400,
   "spd": 138.5,
   "cr": 5,
   "cd": 50,
   "dmg": 22.4,
   "brk": 60,
   "err": 0,
   "ehr": 0,
   "res": 0,
   "heal": 0,
   "elation": 0
  }
 }
};
