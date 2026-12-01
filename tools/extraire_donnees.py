"""Extrait les données du jeu (StarRailRes, version 4.7) vers data/reference/.

Source : https://github.com/Mar-7th/StarRailRes (dossier index_new/<langue>),
le jeu de données qu'utilise aussi l'API Mihomo. Récupération (rapide, sans images) :

    git clone --depth 1 --filter=blob:none --sparse https://github.com/Mar-7th/StarRailRes.git
    cd StarRailRes && git sparse-checkout set index_new/fr index_new/en

Puis, depuis la racine du site :

    python3 tools/extraire_donnees.py /chemin/vers/StarRailRes

Produit :
    data/reference/persos.json   les 99 persos : stats de base niv. 80, compétences
                                 (texte FR avec les valeurs au niveau max, et au niveau
                                 relevé par les eidolons), traces, eidolons, énergie
    data/reference/cones.json    les 172 cônes : base niv. 80, passif S1→S5 (texte + valeurs),
                                 bonus de stats par superposition
    data/reference/sets.json     les 64 sets : textes 2p / 4p et bonus de stats
"""
import json
import re
import sys
from pathlib import Path

RACINE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("StarRailRes")
SORTIE = Path(__file__).resolve().parent.parent / "data" / "reference"
VERSION = "4.7"


def charger(langue, nom):
    return json.load(open(RACINE / "index_new" / langue / f"{nom}.json", encoding="utf-8"))


FR = {n: charger("fr", n) for n in [
    "characters", "character_skills", "character_skill_trees", "character_ranks",
    "character_promotions", "light_cones", "light_cone_ranks", "light_cone_promotions", "relic_sets",
]}
EN = {n: charger("en", n) for n in ["characters", "light_cones", "relic_sets", "character_skills"]}

PLACE = re.compile(r"#(\d+)\[(i|f\d)\](%?)")


def rendre(desc, params):
    """« #1[i]% » → valeur ×100 arrondie ; « #2[f1] » → 1 décimale."""
    def rempl(m):
        k, fmt, pct = int(m.group(1)), m.group(2), m.group(3)
        if not params or k > len(params):
            return m.group(0)
        v = params[k - 1] * (100 if pct else 1)
        dec = 0 if fmt == "i" else int(fmt[1:])
        txt = f"{v:.{dec}f}".replace(".", ",")
        return txt + ("%" if pct else "")
    return PLACE.sub(rempl, desc or "").replace("<unbreak>", "").replace("</unbreak>", "")


# Niveau atteint au maximum SANS eidolon, et le bonus apporté par les eidolons 3 et 5.
NIVEAU_MAX = {"Normal": 6, "BPSkill": 10, "Ultra": 10, "Talent": 10, "MemospriteSkill": 6, "MemospriteTalent": 6}
BONUS_EIDOLON = {"Normal": 1, "BPSkill": 2, "Ultra": 2, "Talent": 2, "MemospriteSkill": 1, "MemospriteTalent": 1}

PROP = {
    "HPAddedRatio": ("hp_pct", 100), "AttackAddedRatio": ("atk_pct", 100), "DefenceAddedRatio": ("def_pct", 100),
    "CriticalChanceBase": ("cr", 100), "CriticalDamageBase": ("cd", 100), "SpeedDelta": ("spd", 1),
    "SpeedAddedRatio": ("spd_pct", 100), "BreakDamageAddedRatioBase": ("brk", 100), "BreakDamageAddedRatio": ("brk", 100),
    "StatusProbabilityBase": ("ehr", 100), "StatusResistanceBase": ("res", 100), "SPRatioBase": ("err", 100),
    "HealRatioBase": ("heal", 100), "AllDamageTypeAddedRatio": ("dmg", 100),
    "PhysicalAddedRatio": ("dmg_physical", 100), "FireAddedRatio": ("dmg_fire", 100), "IceAddedRatio": ("dmg_ice", 100),
    "ThunderAddedRatio": ("dmg_lightning", 100), "WindAddedRatio": ("dmg_wind", 100),
    "QuantumAddedRatio": ("dmg_quantum", 100), "ImaginaryAddedRatio": ("dmg_imaginary", 100),
    "DefenceDelta": ("def", 1), "HPDelta": ("hp", 1), "AttackDelta": ("atk", 1),
}


def props(liste):
    out = {}
    for p in liste or []:
        k, mult = PROP.get(p["type"], (p["type"], 1))
        out[k] = round(out.get(k, 0) + p["value"] * mult, 3)
    return out


def niveau80(valeurs):
    """Stat au niveau 80 (ascension 6) : base + pas × 79."""
    v = valeurs[-1]
    return {k: round(x["base"] + x["step"] * 79, 1) for k, x in v.items() if k in ("hp", "atk", "def", "spd", "taunt")}


def croissance(valeurs):
    """Par élévation (0 à 6) : [PV base, PV pas, ATQ base, ATQ pas, DÉF base, DÉF pas] ; stat au niveau
    N = base + pas × (N − 1)."""
    return [[round(v[k][c], 4) for k in ("hp", "atk", "def") for c in ("base", "step")] for v in valeurs]


def competence(sid):
    s = FR["character_skills"][sid]
    t = s.get("type")
    nmax = min(NIVEAU_MAX.get(t, 1), len(s["params"]) or 1)
    nboost = min(nmax + BONUS_EIDOLON.get(t, 0), len(s["params"]) or 1)
    p_max = s["params"][nmax - 1] if s["params"] else []
    p_boost = s["params"][nboost - 1] if s["params"] else []
    en = EN["character_skills"].get(sid, {})
    return {
        "id": sid, "nom": s["name"], "nomEn": en.get("name"), "type": t, "typeTexte": s.get("type_text"),
        "effet": s.get("effect"), "niveau": nmax, "texte": rendre(s["desc"], p_max), "params": p_max,
        "niveauEidolon": nboost, "paramsEidolon": p_boost,
    }


def persos():
    out = {}
    for cid, c in FR["characters"].items():
        en = EN["characters"].get(cid, {})
        comp = [competence(s) for s in c["skills"] if s in FR["character_skills"]]
        comp = [x for x in comp if x["type"] not in ("MazeNormal",)]
        stats_traces = {}
        traces = []
        noeuds = []  # traces mineures, nœud par nœud (id du jeu, stat, valeur, nœud parent)
        # Persos à version renforcée : deux arbres (1005xxx et 11005xxx) aux mêmes bonus. On ne garde
        # que l'arbre renforcé pour ne pas compter deux fois les traces mineures.
        enh = lambda tid: len(tid) == len(cid) + 4 and tid.startswith("1" + cid)
        renf = any(enh(tid) for tid in c["skill_trees"])
        for tid in c["skill_trees"]:
            t = FR["character_skill_trees"].get(tid)
            if not t or (renf and not enh(tid)):
                continue
            if t.get("desc"):
                traces.append({"id": tid, "nom": t["name"], "texte": rendre(t["desc"], t["params"][0] if t["params"] else [])})
            for niv in t.get("levels", []):
                pr = props(niv.get("properties"))
                for k, v in pr.items():
                    stats_traces[k] = round(stats_traces.get(k, 0) + v, 3)
                if pr and not t.get("desc"):
                    lv0 = (t.get("levels") or [{}])[0]
                    noeuds.append({"id": tid, "stats": pr, "parent": (t.get("pre_points") or [None])[0],
                                   "ascension": lv0.get("promotion") or 0, "niveau": lv0.get("level") or 0})
        eidolons = []
        for rid in c["ranks"]:
            r = FR["character_ranks"].get(rid)
            if r:
                eidolons.append({"rang": r["rank"], "nom": r["name"], "texte": rendre(r["desc"], r.get("params") or [])})
        out[cid] = {
            "id": cid, "nom": c["name"], "nomEn": en.get("name"), "rarete": c["rarity"], "voie": c["path"],
            "element": c["element"], "energie": c.get("max_sp"),
            "base80": niveau80(FR["character_promotions"][cid]["values"]) if cid in FR["character_promotions"] else None,
            "croissance": croissance(FR["character_promotions"][cid]["values"]) if cid in FR["character_promotions"] else None,
            "competences": comp, "traces": traces, "statsTraces": stats_traces, "noeudsTraces": noeuds, "eidolons": eidolons,
        }
    return out


def cones():
    out = {}
    for lid, l in FR["light_cones"].items():
        rk = FR["light_cone_ranks"].get(lid, {})
        en = EN["light_cones"].get(lid, {})
        params = rk.get("params") or []
        out[lid] = {
            "id": lid, "nom": l["name"], "nomEn": en.get("name"), "rarete": l["rarity"], "voie": l["path"],
            "base80": niveau80(FR["light_cone_promotions"][lid]["values"]) if lid in FR["light_cone_promotions"] else None,
            "croissance": croissance(FR["light_cone_promotions"][lid]["values"]) if lid in FR["light_cone_promotions"] else None,
            "passif": rk.get("skill"),
            "textes": [rendre(rk.get("desc", ""), p) for p in params],
            "params": params,
            "stats": [props(p) for p in (rk.get("properties") or [])],
        }
    return out


def sets():
    out = {}
    for sid, s in FR["relic_sets"].items():
        en = EN["relic_sets"].get(sid, {})
        out[sid] = {
            "id": sid, "nom": s["name"], "nomEn": en.get("name"), "planaire": int(sid) >= 300,
            "textes": s["desc"], "stats": [props(p) for p in s.get("properties", [])],
        }
    return out


ELEM = {"Physical": "phys", "Fire": "fire", "Ice": "ice", "Thunder": "light", "Wind": "wind", "Quantum": "quantum", "Imaginary": "imag"}
ROLE = {"Warrior": "dps", "Rogue": "dps", "Mage": "dps", "Warlock": "dps", "Memory": "dps", "Elation": "dps",
        "Shaman": "soutien", "Knight": "survie", "Priest": "survie"}
NUM = r"(\d+(?:,\d+)?)"
MULT = re.compile(NUM + r"\s?% (?:de |du |des |d')?(?:l'|la |le |ses |son |sa |leurs? )?(ATQ|PV max|DÉF)")
STAT = {"ATQ": "atk", "PV max": "hp", "DÉF": "df"}


def f(x):
    return float(x.replace(",", "."))


def analyser(sk):
    """Une compétence rendue → ce que le simulateur générique sait jouer."""
    if not sk:
        return None
    t = re.sub(r"\s+", " ", sk["texte"])
    out = {"effet": sk.get("effet")}
    # Multiplicateurs de DGT : seulement dans les phrases qui INFLIGENT des DGT,
    # pas dans celles qui consomment des PV, accordent un buff ou parlent de DGT subis.
    degats = []
    if sk.get("effet") not in ("Support", "Defence", "Restore", "Enhance", "Summon"):
        for phrase in re.split(r"(?<=[.!])\s+", t):
            if "DGT" not in phrase or not re.search(r"nflige|ATQ conjointe", phrase):
                continue
            if re.search(r"[Cc]onsomme", phrase) and not re.search(r"nflige", phrase.split("onsomme")[-1]):
                continue
            seg = phrase[phrase.find("nflige"):] if "onsomme" in phrase and "nflige" in phrase else phrase
            degats += [(f(v) / 100, STAT[st]) for v, st in MULT.findall(seg)]
    # Soins / boucliers : « restaure … à hauteur de X% de … + Y », « bouclier … X% de la DÉF + Y ».
    soin = re.search(r"(?:[Rr]estaure|soigne|[Ss]oigne|récupère)[^.]*?" + NUM + r"\s?% (?:de |du |des |d')?(?:l'|la |le |ses |son |sa )?(ATQ|PV max|DÉF)[^.]*?\+ ?(\d+)", t)
    bouclier = re.search(r"bouclier[^.]*?" + NUM + r"\s?% (?:de |du |des |d')?(?:l'|la |le |ses |son |sa )?(ATQ|PV max|DÉF)[^.]*?\+ ?(\d+)", t)
    cout = re.search(r"[Cc]onsomme " + NUM + r"\s?% des PV (?:max|actuels)", t)
    tous = bool(re.search(r"[Cc]onsomme " + NUM + r"\s?% des PV (?:max |actuels )?de tous les alliés", t))
    if soin and "DGT" not in t[: soin.start()][-60:]:
        out["soin"] = {"k": f(soin.group(1)) / 100, "stat": STAT[soin.group(2)], "plat": int(soin.group(3)), "tous": "tous les alliés" in t}
        degats = [d for d in degats if not (abs(d[0] - out["soin"]["k"]) < 1e-9)]
    if bouclier:
        out["bouclier"] = {"k": f(bouclier.group(1)) / 100, "stat": STAT[bouclier.group(2)], "plat": int(bouclier.group(3))}
        degats = [d for d in degats if not (abs(d[0] - out["bouclier"]["k"]) < 1e-9)]
    if cout:
        out["coutPv"] = {"k": f(cout.group(1)) / 100, "tous": tous, "actuels": "actuels" in cout.group(0)}
    if degats and "DGT" in t:
        e = sk.get("effet")
        out["stat"] = degats[0][1]
        if e == "Blast":
            out["cible"] = "blast"
            out["mult"] = degats[0][0]
            out["adj"] = degats[1][0] if len(degats) > 1 else degats[0][0] * 0.5
        elif e == "AoEAttack":
            out["cible"] = "aoe"
            out["mult"] = degats[0][0]
        elif e == "Bounce":
            out["cible"] = "rebond"
            out["mult"] = degats[0][0]
            n = re.search(r"(\d+) (?:fois|instances|rebonds)", t)
            out["n"] = int(n.group(1)) if n else 3
        else:
            out["cible"] = "unique"
            out["mult"] = degats[0][0]
    return out


def kits_auto(ps):
    out = {}
    for cid, c in ps.items():
        par_type = {}
        for sk in c["competences"]:
            par_type.setdefault(sk["type"], sk)
        k = {
            "id": cid, "nom": c["nom"], "elem": ELEM.get(c["element"]), "role": ROLE.get(c["voie"], "dps"),
            "voie": c["voie"], "energie": c["energie"] if (c["energie"] or 0) >= 40 else None,
            "vitBase": (c["base80"] or {}).get("spd"),
            "basique": analyser(par_type.get("Normal")),
            "competence": analyser(par_type.get("BPSkill")),
            "ultime": analyser(par_type.get("Ultra")),
        }
        out[cid] = k
    return out


TYPES_NIV = ("Normal", "BPSkill", "Ultra", "Talent", "MemospriteSkill", "MemospriteTalent")


def niveaux_eidolons():
    """Pour chaque perso : quelles compétences les eidolons 3 et 5 relèvent (level_up_skills
    du jeu) et leurs paramètres au niveau max SANS eidolon puis AVEC."""
    out = {}
    for cid, c in FR["characters"].items():
        liste = []
        for rid in c["ranks"]:
            r = FR["character_ranks"].get(rid)
            if not r:
                continue
            for x in r.get("level_up_skills") or []:
                sk = FR["character_skills"].get(x["id"])
                if not sk or sk["type"] not in TYPES_NIV or not sk.get("params"):
                    continue
                nmax = min(NIVEAU_MAX.get(sk["type"], 1), len(sk["params"]))
                nb = min(nmax + x["num"], len(sk["params"]))
                arr = lambda v: [round(float(y), 6) for y in v]
                liste.append({"e": r["rank"], "type": sk["type"], "id": x["id"], "nom": sk["name"],
                              "base": arr(sk["params"][nmax - 1]), "boost": arr(sk["params"][nb - 1])})
        if liste:
            out[cid] = liste
    return out


# Lecture GÉNÉRIQUE des eidolons 1, 2, 4, 6 pour les persos sans kit écrit à la main :
# effets chiffrés simples (VIT, CRIT, DGT, DÉF ignorée, PÉN de RÉS, ATQ, énergie).
# Les conditions (« lorsque… », « tant que… ») sont supposées remplies : approximation,
# signalée comme telle dans l'interface.
MOTIFS_EID = [
    ("spd_pct", r"VIT[^.%]*?augmente[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("cr", r"chances de coup critique[^.%]*?(?:augmente|augmentent)[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("cd", r"DGT critiques[^.%]*?(?:augmente|augmentent)[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("cr", r"augmente\w* (?:de \d+(?:,\d+)?\s?% )?les chances de coup critique[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("cd", r"augmente\w* les DGT critiques[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("dmg", r"augmente\w* les DGT infligés[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("vuln", r"augmente\w* les DGT subis par (?:tous )?les ennemis[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("res_pen", r"rédui\w* (?:toutes )?les RÉS[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("def_ign", r"ignor\w* (\d+(?:,\d+)?)\s?% de la DÉF"),
    ("res_pen", r"PÉN de RÉS[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("atk_pct", r"\bATQ[^.%]*?augmente[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("dmg", r"DGT infligés[^.%]*?(?:augmente|augmentent)[^.%]*? de (\d+(?:,\d+)?)\s?%"),
    ("energie_depart", r"(?:entre|entrée) en combat[^.]*?(\d+) points? d'énergie|(\d+) points? d'énergie[^.]*?(?:entre|entrée) en combat"),
    ("energie_tour", r"(\d+) points? d'énergie au début (?:du|de son) tour|au début (?:du|de son) tour[^.]*?(\d+) points? d'énergie"),
]


def effets_eidolons(ps):
    out = {}
    for cid, c in ps.items():
        res = {}
        for e in c["eidolons"]:
            if e["rang"] in (3, 5):
                continue
            effets = []
            for phrase in re.split(r"(?<=[.!])\s+", e["texte"]):
                equipe = bool(re.search(r"tous les alliés|toutes les cibles alliées|l'équipe", phrase))
                vus = set()
                for cle, motif in MOTIFS_EID:
                    m = re.search(motif, phrase)
                    if m and cle not in vus:
                        vus.add(cle)
                        if cle in ("vuln",) or (cle == "res_pen" and "rédui" in m.group(0)):
                            equipe = True
                        v = next(g for g in m.groups() if g)
                        v = float(v.replace(",", "."))
                        effets.append({"stat": cle, "v": v if cle.startswith("energie") else round(v / 100, 4), "equipe": equipe})
            res[e["rang"]] = effets
        out[cid] = res
    return out


def main():
    SORTIE.mkdir(parents=True, exist_ok=True)
    ps = persos()
    ka = kits_auto(ps)
    js = SORTIE.parent.parent / "assets" / "js" / "domain" / "sim" / "kits-auto.js"
    js.write_text(
        "/**\n * kits-auto.js — GÉNÉRÉ par tools/extraire_donnees.py, ne pas modifier à la main.\n"
        " * Kit « générique » de chaque perso du jeu " + VERSION + " : multiplicateurs, cibles, coût en PV,\n"
        " * soins, boucliers, énergie, lus dans les textes officiels. Voir battle.js › creerKitAuto.\n */\n"
        "export const KITS_AUTO = " + json.dumps(ka, ensure_ascii=False, separators=(",", ":")) + ";\n"
        "/** Aggro de base (« taunt ») de chaque perso : chance relative d'être visé par une attaque unique. */\n"
        "export const AGGRO = " + json.dumps({cid: (c["base80"] or {}).get("taunt") or 100 for cid, c in ps.items()}, separators=(",", ":")) + ";\n",
        encoding="utf-8")
    print(f"kits-auto.js: {len(ka)} kits, {js.stat().st_size // 1024} Ko")
    ej = js.parent / "eidolons-jeu.js"
    ej.write_text(
        "/**\n * eidolons-jeu.js — GÉNÉRÉ par tools/extraire_donnees.py, ne pas modifier à la main.\n"
        " * NIVEAUX : compétences relevées par les eidolons 3 et 5 (level_up_skills du jeu " + VERSION + "),\n"
        " * paramètres au niveau max sans eidolon (base) et avec (boost).\n"
        " * EFFETS_GENERIQUES : effets chiffrés des eidolons 1, 2, 4, 6 lus dans les textes (kits génériques).\n */\n"
        "export const NIVEAUX = " + json.dumps(niveaux_eidolons(), ensure_ascii=False, separators=(",", ":")) + ";\n"
        "export const EFFETS_GENERIQUES = " + json.dumps(effets_eidolons(ps), ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8")
    print(f"eidolons-jeu.js: {ej.stat().st_size // 1024} Ko")
    for nom, data in (("persos", ps), ("cones", cones()), ("sets", sets())):
        doc = {"version": VERSION, "source": "github.com/Mar-7th/StarRailRes (index_new/fr + en)", nom: data}
        chemin = SORTIE / f"{nom}.json"
        json.dump(doc, open(chemin, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        print(f"{chemin.name}: {len(data)} entrées, {chemin.stat().st_size // 1024} Ko")


if __name__ == "__main__":
    main()
