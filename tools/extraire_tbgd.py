"""Ajoute des persos et cônes récents, lus directement dans les fichiers du jeu (TurnBasedGameData).

À utiliser quand StarRailRes (tools/extraire_donnees.py) n'a pas encore une version. Dépendance : pip install xxhash.
    python3 -I tools/extraire_tbgd.py <clone de TurnBasedGameData> <référence git> <ids persos> <ids cônes>
    ex. python3 -I tools/extraire_tbgd.py /chemin/turnbasedgamedata v48 1514,1515 23066,23067

Complète (sans toucher aux autres entrées) : data/reference/{persos,cones,arbres}.json, data/images.json et
assets/js/domain/sim/{eidolons-jeu,niveaux-comp,traces-jeu,kits-auto,croissance-jeu,equipement-jeu}.js.
Les effets des cônes joués par le simulateur sont écrits à la main dans catalogue-cones.js.
"""
import json, re, subprocess, sys, unicodedata
from pathlib import Path
import xxhash

DEPOT, REF = sys.argv[1], sys.argv[2]
IDS = [int(x) for x in sys.argv[3].split(",") if x]
CONES = [int(x) for x in sys.argv[4].split(",") if x]
ICI = Path(__file__).resolve().parent.parent
SIM = ICI / "assets/js/domain/sim"


def lire(p):
    t = subprocess.run(["git", "-C", DEPOT, "show", f"{REF}:{p}"], capture_output=True).stdout
    return json.loads(t) if t else []


V = lambda x: x.get("Value") if isinstance(x, dict) else x
n = lambda x: int(x) if isinstance(x, float) and x == int(x) else round(x, 6)
FR, EN = lire("TextMap/TextMapFR.json"), lire("TextMap/TextMapEN.json")


def txt(k, P=(), m=None):
    """Texte d'une clé : haché {Hash} ou clé en clair (hachée en xxh64)."""
    if not k:
        return ""
    h = k["Hash"] if isinstance(k, dict) else xxhash.xxh64(k.encode(), seed=0).intdigest()
    t = (FR if m is None else m).get(str(h), "")
    t = re.sub(r"<[^>]+>", "", t).replace("\\n", "\n").replace("\u00a0", " ")

    def f(g):
        i = int(g[1]) - 1
        if i >= len(P):
            return g[0]
        v, dec = P[i] * (100 if g[3] else 1), 0 if g[2] == "i" else int(g[2][1:])
        return f"{v:.{dec}f}".replace(".", ",") + ("%" if g[3] else "")
    return re.sub(r"#(\d+)\[(i|f\d)\](%?)", f, t)


def table(nom):
    return lire(f"ExcelOutput/{nom}.json") + lire(f"ExcelOutput/{nom}LD.json")


PROP = {"HPAddedRatio": ("hp_pct", 100), "AttackAddedRatio": ("atk_pct", 100), "DefenceAddedRatio": ("def_pct", 100),
        "CriticalChanceBase": ("cr", 100), "CriticalDamageBase": ("cd", 100), "SpeedDelta": ("spd", 1),
        "BreakDamageAddedRatioBase": ("brk", 100), "StatusProbabilityBase": ("ehr", 100), "StatusResistanceBase": ("res", 100),
        "SPRatioBase": ("err", 100), "HealRatioBase": ("heal", 100), "PhysicalAddedRatio": ("dmg_physical", 100),
        "FireAddedRatio": ("dmg_fire", 100), "IceAddedRatio": ("dmg_ice", 100), "ThunderAddedRatio": ("dmg_lightning", 100),
        "WindAddedRatio": ("dmg_wind", 100), "QuantumAddedRatio": ("dmg_quantum", 100), "ImaginaryAddedRatio": ("dmg_imaginary", 100)}
ELEM = {"Physical": "phys", "Fire": "fire", "Ice": "ice", "Thunder": "light", "Wind": "wind", "Quantum": "quantum", "Imaginary": "imag"}
VOIE = {"Warrior": "Destruction", "Rogue": "Chasse", "Mage": "Érudition", "Warlock": "Nihilité", "Shaman": "Harmonie", "Knight": "Préservation",
        "Priest": "Abondance", "Memory": "Souvenir", "Elation": "Allégresse"}
ROLE = {"Shaman": "soutien", "Knight": "survie", "Priest": "survie"}
TYPES = {"Normal": (6, 1), "BPSkill": (10, 2), "Ultra": (10, 2), "Talent": (10, 2)}
ICONE = {"Normal": "basic_atk", "BPSkill": "skill", "Ultra": "ultimate", "Talent": "talent", "Maze": "technique"}


def props(l):
    o = {}
    for x in l:
        k, m = PROP[x["PropertyType"]]
        o[k] = n(round(o.get(k, 0) + V(x["Value"]) * m, 3))
    return o


def grouper(l, cle, v):
    return sorted([x for x in l if x.get(cle) == v], key=lambda x: x.get("Level", 0))


def norm(s):
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower())


js = {}   # fichier → {constante → {id: valeur}}


def poser(f, const, cle, val):
    js.setdefault(f, {}).setdefault(const, {})[cle] = val


avatars = {x["AvatarID"]: x for x in table("AvatarConfig")}
comps, rangs, arbre, promos = (table(t) for t in ("AvatarSkillConfig", "AvatarRankConfig", "AvatarSkillTreeConfig", "AvatarPromotionConfig"))
charger = lambda p: json.load(open(ICI / p, encoding="utf-8"))
persos, cones, arbres, images = charger("data/reference/persos.json"), charger("data/reference/cones.json"), charger("data/reference/arbres.json"), charger("data/images.json")

for i in IDS:
    a, cid = avatars[i], str(i)
    nom, nom_en = txt(a["AvatarName"]), txt(a["AvatarName"], m=EN)
    pr = sorted([x for x in promos if x["AvatarID"] == i], key=lambda x: x.get("Promotion", 0))
    croiss = [[n(round(V(p[k]), 4)) for k in ("HPBase", "HPAdd", "AttackBase", "AttackAdd", "DefenceBase", "DefenceAdd")] for p in pr]
    d = croiss[-1]
    eid, bonus = [], {}
    for r in sorted([x for x in rangs if x["RankID"] // 100 == i], key=lambda x: x["Rank"]):
        eid.append({"rang": r["Rank"], "nom": txt(r["Name"]), "texte": txt(r["Desc"], [V(q) for q in r["Param"]])})
        for sid, nb in (r.get("SkillAddLevelList") or {}).items():
            bonus[sid] = (r["Rank"], nb)
    cl, niveaux, nivcomp = [], [], []
    for sid in a["SkillList"]:
        l = grouper(comps, "SkillID", sid)
        t = l[0].get("AttackType") or "Talent"
        if t == "MazeNormal":
            continue
        mx, bo = TYPES.get(t, (1, 0))
        P = [[n(V(q)) for q in x["ParamList"]] for x in l]
        base, haut = P[min(mx, len(P)) - 1], P[min(mx + bo, len(P)) - 1]
        s = l[0]
        cl.append({"id": str(sid), "nom": txt(s["SkillName"]), "nomEn": txt(s["SkillName"], m=EN), "type": t, "typeTexte": txt(s.get("SkillTypeDesc")),
                   "effet": s.get("SkillEffect"), "niveau": min(mx, len(P)), "texte": txt(s.get("SkillDesc") or s.get("SimpleSkillDesc"), base), "params": base,
                   "niveauEidolon": min(mx + bo, len(P)), "paramsEidolon": haut})
        if t in TYPES and len(P) > 1:
            e = bonus.get(str(sid))
            if e:
                niveaux.append({"e": e[0], "type": t, "id": str(sid), "nom": txt(s["SkillName"]), "base": base, "boost": haut})
            var = [k for k in range(len(P[0])) if len({p[k] for p in P}) > 1]
            if var:
                o = {"type": t, "id": str(sid), "var": var, "p": [[p[k] for k in var] for p in P]}
                if e:
                    o["e"], o["n"] = e
                nivcomp.append(o)
    niveaux.sort(key=lambda x: x["e"])
    maj, mineures, noeuds, traces, pts = {}, {}, [], [], []
    pt1 = sorted([x for x in arbre if x["AvatarID"] == i and x.get("Level", 1) == 1], key=lambda x: int(x["AnchorType"][5:]))
    ancre = {x["PointID"]: int(x["AnchorType"][5:]) for x in pt1}
    cle_de = lambda pid: str(pid % 1000 - 100) if pid % 1000 < 200 else str(pid % 1000)
    types = {c["id"]: c["type"] for c in cl}
    for x in pt1:
        pid, suf = x["PointID"], x["PointID"] % 1000
        p = {"a": ancre[pid], "g": "M" if x["PointType"] == 3 else "m" if x["PointType"] == 1 else "s", "max": x["MaxLevel"]}
        if p["g"] == "M":
            t = txt(x["PointDesc"], [V(q) for q in x["ParamList"]])
            maj[cle_de(pid)] = {"id": str(pid), "nom": txt(x["PointName"]), "texte": t}
            traces.append({"id": str(pid), "nom": txt(x["PointName"]), "texte": t})
            p["i"], p["k"] = f"icon/skill/{cid}_skilltree{suf - 100}.png", cle_de(pid)
        elif p["g"] == "m":
            st = props(x["StatusAddList"])
            for k, v in st.items():
                mineures[k] = n(round(mineures.get(k, 0) + v, 3))
            par = x["PrePoint"][0] if x["PrePoint"] else None
            noeuds.append({"cle": str(suf), "stats": st, "parent": cle_de(par) if par else None, "ascension": x.get("AvatarPromotionLimit") or 0, "niveau": x.get("AvatarLevelLimit") or 0, "_p": par})
            p["i"], p["k"] = "icon/property/" + x["IconPath"].split("/")[-1], str(suf)
            if par:
                p["pre"] = ancre[par]
        else:
            sk = [str(s) for s in x["LevelUpSkillID"]]
            if not sk or sk[0] not in types:
                continue
            p["i"], p["sk"] = f"icon/skill/{cid}_{ICONE.get(types[sk[0]], 'talent')}.png", sk
        pts.append(p)
    persos["persos"][cid] = {
        "id": cid, "nom": nom, "nomEn": nom_en, "rarete": int(a["Rarity"][-1]), "voie": a["AvatarBaseType"], "element": a["DamageType"], "energie": n(V(a["SPNeed"])),
        "base80": {"hp": round(d[0] + d[1] * 79, 1), "atk": round(d[2] + d[3] * 79, 1), "def": round(d[4] + d[5] * 79, 1), "spd": n(V(pr[-1]["SpeedBase"])), "taunt": n(V(pr[-1]["BaseAggro"]))},
        "croissance": croiss, "competences": cl, "traces": traces, "statsTraces": mineures,
        "noeudsTraces": [{"id": f"{cid}{q['cle']}", "stats": q["stats"], "parent": str(q["_p"]) if q["_p"] else None, "ascension": q["ascension"], "niveau": q["niveau"]} for q in noeuds], "eidolons": eid}
    for q in noeuds:
        del q["_p"]
    arbres[cid] = pts
    for x in (nom, nom_en):
        images["persos"].setdefault(norm(x), cid)
    par = {c["type"]: c for c in reversed(cl)}
    voie = a["AvatarBaseType"]
    poser("eidolons-jeu", "NIVEAUX", cid, niveaux)
    poser("eidolons-jeu", "EFFETS_GENERIQUES", cid, {"1": [], "2": [], "4": [], "6": []})  # kits écrits à la main : aucun effet générique
    poser("niveaux-comp", "NIVEAUX_COMP", cid, nivcomp)
    poser("traces-jeu", "TRACES_JEU", cid, {"majeures": maj, "mineures": mineures, "noeuds": noeuds})
    poser("kits-auto", "AGGRO", cid, n(V(pr[-1]["BaseAggro"])))
    poser("kits-auto", "KITS_AUTO", cid, {"id": cid, "nom": nom, "elem": ELEM[a["DamageType"]], "role": ROLE.get(voie, "dps"), "voie": voie, "energie": n(V(a["SPNeed"])),
          "vitBase": n(V(pr[-1]["SpeedBase"])), "basique": {"effet": par["Normal"]["effet"], "stat": "atk", "cible": "unique", "mult": par["Normal"]["params"][0]},
          "competence": {"effet": par["BPSkill"]["effet"]}, "ultime": {"effet": par["Ultra"]["effet"], "stat": "atk", "cible": "aoe", "mult": par["Ultra"]["params"][0]}})
    poser("croissance-jeu", "CROISSANCE_PERSOS", cid, croiss)
    print(cid, nom, len(cl), "compétences", mineures, [e["nom"] for e in eid])

eq, eqs, eqp = (table(t) for t in ("EquipmentConfig", "EquipmentSkillConfig", "EquipmentPromotionConfig"))
for i in CONES:
    c, cid = next(x for x in eq if x["EquipmentID"] == i), str(i)
    nom, nom_en = txt(c["EquipmentName"]), txt(c["EquipmentName"], m=EN)
    l = grouper(eqs, "SkillID", c["SkillID"])
    P = [[n(V(q)) for q in x["ParamList"]] for x in l]
    pr = sorted([x for x in eqp if x["EquipmentID"] == i], key=lambda x: x.get("Promotion", 0))
    croiss = [[n(round(V(p[k]), 4)) for k in ("BaseHP", "BaseHPAdd", "BaseAttack", "BaseAttackAdd", "BaseDefence", "BaseDefenceAdd")] for p in pr]
    d = croiss[-1]
    base = {"hp": round(d[0] + d[1] * 79, 1), "atk": round(d[2] + d[3] * 79, 1), "def": round(d[4] + d[5] * 79, 1)}
    stats, textes, passif, r = [props(x["AbilityProperty"]) for x in l], [txt(x["SkillDesc"], p) for x, p in zip(l, P)], txt(l[0]["SkillName"]), int(c["Rarity"][-1])
    cones["cones"][cid] = {"id": cid, "nom": nom, "nomEn": nom_en, "rarete": r, "voie": c["AvatarBaseType"], "base80": base, "croissance": croiss, "passif": passif, "textes": textes, "params": P, "stats": stats}
    for x in (nom, nom_en):
        images["cones"].setdefault(norm(x), cid)
    poser("croissance-jeu", "CROISSANCE_CONES", cid, {"nom": nom, "nomEn": nom_en, "r": r, "c": croiss})
    poser("equipement-jeu", "CONES_JEU", cid, {"nom": nom, "nomEn": nom_en, "voie": VOIE[c["AvatarBaseType"]], "r": r, "base": base, "passif": passif,
          "stats": {k: [s[k] for s in stats] for k in stats[0]}, "effets": [], "relu": True, "textes": textes})
    print(cid, nom, stats, P, "\n", textes[0])

for f, consts in js.items():
    chemin = SIM / f"{f}.js"
    t = chemin.read_text(encoding="utf-8")
    for const, vals in consts.items():
        m = re.search(rf"export const {const} = (\{{.*?\}});?\n", t)
        d = json.loads(m[1])
        d.update(vals)
        t = t[:m.start(1)] + json.dumps(d, ensure_ascii=False, separators=(",", ":")) + t[m.end(1):]
    chemin.write_text(t, encoding="utf-8")
SEP = {"data/reference/persos.json": persos, "data/reference/cones.json": cones, "data/reference/arbres.json": arbres, "data/images.json": images}
for p, d in SEP.items():
    brut = (ICI / p).read_text(encoding="utf-8")
    s = json.dumps(d, ensure_ascii=False, separators=(",", ":"))
    (ICI / p).write_text(s + ("\n" if brut.endswith("\n") else ""), encoding="utf-8")
