#!/usr/bin/env python3
"""Bêta 5.0 — fiches des personnages, cônes et ensembles à partir des JSON de static.nanoka.cc (fichiers du jeu, anglais).
Usage : extraire.py <dossier des JSON : character/ lightcone/ relicset/ monster/>, avec à côté EliteGroup, HardLevelGroup, monstervalue, maze1039 et t_boss_3024
Écrit data/beta/donnees.json (morceaux ajoutés aux fichiers du site), data/beta/en.json et assets/js/domain/beta-donnees.js (fiches et valeurs des kits)."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(__file__))
import ennemis, textes_persos as T
SRC, R = sys.argv[1], os.path.join(os.path.dirname(__file__), "..", "..")
lit = lambda t, i: json.load(open(f"{SRC}/{t}/{i}.json"))
en, sortie = {}, {k: {} for k in ("persos", "cones", "sets", "arbres")}
VOIE, KIT = {"1601": "Finality", "1602": "Shaman", "8011": "Finality"}, {"1601": "luminescence", "1602": "apatris", "8011": "mcfinalite"}
ELEM = {"1601": "Fire", "1602": "Physical", "8011": "Wind"}
ELEM_SITE = {"Fire": "fire", "Physical": "phys", "Wind": "wind"}
TYPES = {"Normal": "ATQ normale", "BPSkill": "Compétence", "Ultra": "Ultime", "Talent": "Talent", "Maze": "Technique", "Finality": "Compétence de la Finalité", "Innate": "Trace innée"}
ICONES = {"IconCriticalChance": "cr", "IconCriticalDamage": "cd", "IconBreakUp": "brk", "IconSpeed": "spd", "IconAttack": "atk_pct", "IconMaxHP": "hp_pct"}

def num(x, fr):
    s = f"{round(x, 3):g}"
    return s.replace(".", ",") if fr else s
def rempli(t, p, fr=True):
    def r(m):
        v = p[int(m[1]) - 1]
        return num(v * 100, fr) + "%" if m[2] else num(v, fr)
    t = re.sub(r"#(\d+)(?:\[\w+\])?(%?)", r, t)
    return t
propre = lambda t: re.sub(r"\s*\n\s*", " ", re.sub(r"<[^>]+>", "", t or "").replace("\\n", "\n").replace("Hearthlorn", "Hearthlorn")).strip()
def paire(fr, ang, p):
    f = rempli(fr, p); en[f] = rempli(propre(ang), p, False); return f

def croissance(stats, champs):
    return [[round(s.get(c, 0), 3) for c in champs] for s in stats]

noeuds = {}
for i in ("1601", "1602", "8011"):
    d = lit("character", i)
    st = [d["stats"][k] for k in sorted(d["stats"], key=int)]
    f = st[-1]
    b80 = {"hp": round(f["hp_base"] + 79 * f["hp_add"], 1), "atk": round(f["attack_base"] + 79 * f["attack_add"], 1), "def": round(f["defence_base"] + 79 * f["defence_add"], 1), "spd": f["speed_base"], "taunt": f["base_aggro"]}
    comps, valeurs = [], {}
    for sid, s in d["skills"].items():
        if sid not in T.COMP: continue
        typ = s["type"] or ("Innate" if "Innate" in s["type_name"] else "Talent")
        L, n = s["level"], 6 if typ == "Normal" else 1 if typ in ("Maze", "Innate") else 10
        e = {6: 7, 10: 12}.get(n, 1)
        P = lambda k: L[str(k)]["param_list"]
        valeurs[sid] = [P(k) for k in ((6, 7) if n == 6 else (10, 11, 12) if n == 10 else (1,))]
        comps.append({"id": sid, "nom": s["name"], "nomEn": s["name"], "type": typ, "typeTexte": TYPES[typ], "effet": s["tag"], "niveau": n,
                      "texte": paire(T.COMP[sid], s["desc"], P(n)), "params": P(n), "niveauEidolon": e, "paramsEidolon": P(e)})
    pts = {int(k[5:]): list(v.values())[0] for k, v in d["skill_trees"].items()}
    traces = [{"id": str(pts[a]["point_id"]), "nom": pts[a]["point_name"], "texte": paire(T.TRACES[str(pts[a]["point_id"])], pts[a]["point_desc"], pts[a]["param_list"])} for a in (6, 7, 8)]
    total, nt, arbre = {}, [], []
    par_id = {str(p["point_id"]): a for a, p in pts.items()}
    IM = {1: "basic_atk", 2: "skill", 3: "ultimate", 4: "talent", 5: "technique", 6: "skilltree1", 7: "skilltree2", 8: "skilltree3", 24: "finality"}
    for a in sorted(pts):
        p = pts[a]
        if a in IM:
            x = {"a": a, "g": "M" if a in (6, 7, 8) else "s", "i": f"icon/skill/{i}_{IM[a]}.png", "max": p["max_level"] or 1}
            x.update({"k": str(a - 5)} if a in (6, 7, 8) else {"sk": [str(s) for s in p["level_up_skill_id"]]})
            arbre.append(x); continue
        ic = p["icon"][:-4]; k = ICONES[ic]
        v = p["status_add_list"][0]["value"]; v = v if k == "spd" else round(v * 100, 1)
        total[k] = round(total.get(k, 0) + v, 1)
        pre = str(p["pre_point"][0]) if p["pre_point"] else None
        nt.append({"id": str(p["point_id"]), "stats": {k: v}, "parent": pre, "ascension": 0, "niveau": 0})
        arbre.append({"a": a, "g": "m", "i": f"icon/property/{ic}.png", "max": 1, "k": str(p["point_id"])[-3:], **({"pre": par_id[pre]} if pre else {})})
    noeuds[i] = nt
    eid = [{"rang": int(k), "nom": r["name"], "texte": paire(T.EIDO[i][int(k) - 1], r["desc"], r["param_list"])} for k, r in d["ranks"].items()]
    en[T.NOMS[i]] = {"1601": "Firefly • Afterflare", "1602": "Hearthlorn", "8011": "Trailblazer (Finality)"}[i]
    fiche = {"id": i, "nom": T.NOMS[i], "nomEn": en[T.NOMS[i]], "beta": True, "rarete": 5, "voie": VOIE[i], "element": ELEM[i], "energie": d["sp_need"], "base80": b80,
             "croissance": croissance(st, ("hp_base", "hp_add", "attack_base", "attack_add", "defence_base", "defence_add")),
             "competences": comps, "traces": traces, "statsTraces": total, "noeudsTraces": nt, "eidolons": eid}
    sortie["persos"][i] = fiche; sortie["arbres"][i] = arbre
    fiche["_v"] = {"comp": valeurs, "traces": [pts[a]["param_list"] for a in (6, 7, 8)], "eidolons": [r["param_list"] for r in d["ranks"].values()]}

for i, texte in T.CONES.items():
    d = lit("lightcone", i); r = d["refinements"]
    S = d["stats"]; S = [S[k] for k in sorted(S, key=int)] if isinstance(S, dict) else S
    f = S[-1]
    en[d["name"]] = d["name"]
    niv = [r["level"][str(k)]["param_list"] for k in range(1, 6)]
    sortie["cones"][i] = {"id": i, "nom": d["name"], "nomEn": d["name"], "beta": True, "rarete": int(d["rarity"][-1]), "voie": {"Finality": "Finality"}.get(d["base_type"], "Shaman"),
        "base80": {"hp": round(f["base_hp"] + 79 * f["base_hp_add"], 1), "atk": round(f["base_attack"] + 79 * f["base_attack_add"], 1), "def": round(f["base_defence"] + 79 * f["base_defence_add"], 1)},
        "croissance": croissance(S, ("base_hp", "base_hp_add", "base_attack", "base_attack_add", "base_defence", "base_defence_add")),
        "passif": r["name"], "textes": [paire(texte, r["desc"], p) for p in niv], "_v": niv}
NOM_SETS = {"135": "Loyal Dreamward Empressguard", "136": "Devil Hunter Who Kisses Sin", "331": "Test Planar Ornament 1", "332": "Test Planar Ornament 2"}
STATS2 = {"135": {"spd_pct": 6}, "136": {"cr": 8}, "331": {"brk": 40}, "332": {"atk_pct": 12}}
for i, textes in T.SETS.items():
    d = lit("relicset", i)["require_num"]
    sortie["sets"][i] = {"id": i, "nom": NOM_SETS[i], "nomEn": NOM_SETS[i], "beta": True, "planaire": i[0] == "3",
        "textes": [paire(t, d[k]["desc"], d[k]["param_list"]) for t, k in zip(textes, ("2", "4"))], "stats": [STATS2[i]] + ([{}] if i[0] == "1" else [])}

# Fiches d'essai : équipement conseillé par le jeu (premier choix de chaque liste), cône signature S1, 26 améliorations de sous-stats de valeur
# moyenne (comme les comptes de référence de la tier list) réparties également entre les sous-stats conseillées.
MAIN = {"hp_pct": 43.2, "atk_pct": 43.2, "def_pct": 54, "cr": 32.4, "cd": 64.8, "spd": 25.032, "brk": 64.8, "err": 19.44, "dmg": 38.88}
ROLL = {"hp_pct": 3.888, "atk_pct": 3.888, "def_pct": 4.86, "spd": 2.3, "cr": 2.916, "cd": 5.832, "brk": 5.832}
PROP = {"BreakDamageAddedRatioBase": "brk", "SpeedDelta": "spd", "CriticalChanceBase": "cr", "CriticalDamageBase": "cd", "HPAddedRatio": "hp_pct", "DefenceAddedRatio": "def_pct", "AttackAddedRatio": "atk_pct", "SPRatioBase": "err", "PhysicalAddedRatio": "dmg", "WindAddedRatio": "dmg", "FireAddedRatio": "dmg"}
CONE = {"1601": "23068", "1602": "23069", "8011": "23070"}
STAT_CONE = {"23068": {"cd": 30}, "23069": {"cd": 30}, "23070": {"brk": 40}}
sets_site = json.load(open(f"{R}/data/reference/sets.json"))["sets"]
sites = {}
for i in ("1601", "1602", "8011"):
    rel, c, p = lit("character", i)["relics"], sortie["cones"][CONE[i]], sortie["persos"][i]
    s4, s2 = str(rel["set4_id_list"][0]), str(rel["set2_id_list"][0])
    mains = {n: PROP[rel[f"property_list{n}"][0]] for n in (3, 4, 5, 6)}
    subs = list(dict.fromkeys(PROP[x] for x in rel["sub_affix_property_list"] if PROP.get(x) in ROLL))
    t = {"cr": 5, "cd": 50, "hp": 705.6, "atk": 352.8}
    def aj(k, v): t[k] = t.get(k, 0) + v
    for k, v in p["statsTraces"].items(): aj(k, v)
    for k in mains.values(): aj(k, MAIN[k])
    for s in (s4, s2):
        fixes = STATS2[s] if s in T.SETS else (sets_site[s]["stats"][0] or {})
        for k, v in fixes.items(): aj(k, v)
    for k, v in STAT_CONE[CONE[i]].items(): aj(k, v)
    for n in range(26): aj(subs[n % len(subs)], ROLL[subs[n % len(subs)]])
    b = {k: p["base80"][k] + c["base80"][k] for k in ("hp", "atk", "def")}; b["spd"] = p["base80"]["spd"]
    g = lambda k: t.get(k, 0)
    if s2 == "331": aj("cr", 12 if g("brk") >= 160 else 8 if g("brk") >= 100 else 0)
    stats = {k: round(b[k] * (1 + g(k + "_pct") / 100) + g(k)) for k in ("hp", "atk", "def")}
    stats.update({"spd": round(b["spd"] * (1 + g("spd_pct") / 100) + g("spd"), 1), **{k: round(g(k), 1) for k in ("cr", "cd", "brk", "err", "ehr", "res", "dmg", "elation")}})
    nom = lambda s: (sortie["sets"].get(s) or sets_site[s])["nom"]
    sites["beta" + i] = {"id": "beta" + i, "nom": p["nom"], "kit": KIT[i], "gameId": i, "beta": True, "element": ELEM_SITE[p["element"]], "voie": {"Finality": "Finalité", "Shaman": "Harmonie"}[p["voie"]], "rarete": 5,
        "niveau": 80, "eidolon": 0, "cone": {"nom": c["nom"], "idJeu": CONE[i], "s": 1, "niveau": 80}, "sets": [{"nom": nom(s4), "idJeu": s4, "n": 4}, {"nom": nom(s2), "idJeu": s2, "n": 2}],
        "stats": stats, "base": {k: round(v, 1) for k, v in b.items()}, "reliques": [], "source": "bêta", "niveauxComp": {"Normal": 6, "BPSkill": 10, "Ultra": 10, "Talent": 10, "Finality": 10},
        "mains": mains, "sous": subs}
    print(i, stats, mains, subs, s4, s2)

V = {KIT[i]: sortie["persos"][i].pop("_v") for i in KIT}
NOEUDS = {i: {"majeures": {str(n + 1): t for n, t in enumerate(p["traces"])}, "mineures": p["statsTraces"],
    "noeuds": [{"cle": x["id"][-3:], "stats": x["stats"], "parent": (str(int(x["parent"][-3:]) - 100) if x["parent"][-3] == "1" else x["parent"][-3:]) if x["parent"] else None, "ascension": 0, "niveau": 0} for x in p["noeudsTraces"]]} for i, p in sortie["persos"].items()}
VC = {i: c.pop("_v") for i, c in sortie["cones"].items()}
os.makedirs(f"{R}/data/beta", exist_ok=True)
ecrire = lambda f, o, **k: open(f"{R}/{f}", "w").write(json.dumps(o, ensure_ascii=False, separators=(",", ":"), **k) + "\n")
formes = json.load(open(f"{R}/data/reference/arbres-forme.json"))["Allégresse"]  # shortcut: arbre de la Finalité non publié, forme de l'Allégresse (mêmes liens entre points) en attendant
formes = {"points": {("24" if k == "22" else k): v for k, v in formes["points"].items()}, "lignes": formes["lignes"]}
norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
ecrire("data/beta/donnees.json", {
    **ennemis.construire(SRC, R, lambda fr, ang: en.__setitem__(fr, ang)),
    "data/reference/persos.json": {"persos": sortie["persos"]}, "data/reference/cones.json": {"cones": sortie["cones"]}, "data/reference/sets.json": {"sets": sortie["sets"]},
    "data/reference/arbres.json": sortie["arbres"], "data/reference/arbres-forme.json": {"Finalité": formes}, "data/eidolons-img.json": ["1601", "1602", "8011", "8012"],
    "data/images.json": {"persos": {"lucioleluminescence": "1601", "apatris": "1602"}, "pionnier": {"Finality": "8011"}, "voies": {"Finality": "icon/path/Finality.png", "finalite": "icon/path/Finality.png"},
                         "cones": {norm(c["nom"]): i for i, c in sortie["cones"].items()}, "sets": {norm(c["nom"]): i for i, c in sortie["sets"].items()}}})
en.update({"Finalité": "Finality", "La Finalité": "Finality", "Compétence de la Finalité": "Finality Skill", "Trace innée": "Innate Trace"})
ecrire("data/beta/en.json", en)
open(f"{R}/assets/js/domain/beta-donnees.js", "w").write("/** Bêta 5.0 : écrit par tools/beta/extraire.py, ne pas modifier à la main. */\n"
    f"/** Fiches d'essai : équipement conseillé par le jeu, cône signature S1, 26 améliorations de sous-stats de valeur moyenne. */\nexport const FICHES = {json.dumps(sites, ensure_ascii=False)};\n"
    f"/** Croissance (PV, ATQ, DÉF par élévation) et nœuds de l'arbre. */\nexport const CROISSANCE = {json.dumps({i: p['croissance'] for i, p in sortie['persos'].items()})};\n"
    f"export const NOEUDS = {json.dumps(NOEUDS, ensure_ascii=False)};\n"
    f"/** Valeurs des kits : compétences (niveaux 10, 11, 12 ; ATQ normale 6, 7), traces A2 A4 A6, eidolons. */\nexport const VALEURS = {json.dumps(V)};\n"
    f"/** Cônes S1 à S5. */\nexport const VAL_CONES = {json.dumps(VC)};\n")
