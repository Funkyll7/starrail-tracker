#!/usr/bin/env python3
"""versions_novaflare.py — les deux versions des personnages Novaflare (kits renforcés) dans data/reference/{persos,arbres}.json.

StarRailRes ne donne que les eidolons d'origine et mélange les compétences des deux versions. Ici : la fiche du perso est la version
Novaflare (celle du jeu par défaut) et `origine` garde la version d'avant, montrée et jouée si le compte l'a choisie (`renforce: false`).
Source : ExcelOutput/AvatarConfigEnhanced, AvatarRankConfig, AvatarSkillTreeConfig et TextMapFR (identifiants renforcés = « 1 » + identifiant d'origine).

À lancer après extraire_donnees.py et extraire_arbres.py, avant extraire_traces.mjs et traduire_jeu.py. Dépendance : pip install xxhash.
    python3 -I tools/versions_novaflare.py <clone de TurnBasedGameData> [référence git]
"""
import json, re, subprocess, sys
from pathlib import Path
import xxhash

DEPOT, REF = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "HEAD"
DATA = Path(__file__).resolve().parent.parent / "data/reference"


def lire(p):
    t = subprocess.run(["git", "-C", DEPOT, "show", f"{REF}:{p}"], capture_output=True).stdout
    return json.loads(t) if t else []


table = lambda nom: lire(f"ExcelOutput/{nom}.json") + lire(f"ExcelOutput/{nom}LD.json")
FR = lire("TextMap/TextMapFR.json")


def txt(k, P=()):
    """Texte d'une clé, écrit comme rendre() de extraire_donnees.py."""
    h = k["Hash"] if isinstance(k, dict) else xxhash.xxh64(k.encode()).intdigest()
    t = re.sub(r"<[^>]+>", "", FR.get(str(h), "")).replace("\\n", "\n").replace("\u00a0", " ")

    def f(g):
        v, dec = P[int(g[1]) - 1] * (100 if g[3] else 1), 0 if g[2] == "i" else int(g[2][1:])
        return f"{v:.{dec}f}".replace(".", ",") + g[3]
    return re.sub(r"#(\d+)\[(i|f\d)\](%?)", f, t).strip()


# Bonus des petits nœuds de ces dix personnages : clé du site, multiplicateur.
PROP = {"HPAddedRatio": "hp_pct", "AttackAddedRatio": "atk_pct", "DefenceAddedRatio": "def_pct", "CriticalChanceBase": "cr", "CriticalDamageBase": "cd",
        "SpeedDelta": "spd", "BreakDamageAddedRatioBase": "brk", "StatusProbabilityBase": "ehr", "StatusResistanceBase": "res",
        "FireAddedRatio": "dmg_fire", "IceAddedRatio": "dmg_ice", "ThunderAddedRatio": "dmg_lightning", "WindAddedRatio": "dmg_wind",
        "QuantumAddedRatio": "dmg_quantum", "ImaginaryAddedRatio": "dmg_imaginary"}
n = lambda x: int(x) if x == int(x) else round(x, 3)

rangs, points = table("AvatarRankConfig"), [x for x in table("AvatarSkillTreeConfig") if x.get("Level", 1) == 1]
fichiers = {f: json.loads((DATA / f).read_text(encoding="utf-8")) for f in ("persos.json", "arbres.json")}
persos, arbres = fichiers["persos.json"]["persos"], fichiers["arbres.json"]


def eidolons(prefixe):
    l = sorted((r for r in rangs if r["RankID"] // 100 == int(prefixe)), key=lambda r: r["Rank"])
    return [{"rang": r["Rank"], "nom": txt(r["Name"]), "texte": txt(r["Desc"], [q["Value"] for q in r["Param"]])} for r in l]


def traces(prefixe):
    l = [x for x in points if x["PointID"] // 1000 == int(prefixe)]
    maj = [{"id": str(x["PointID"]), "nom": txt(x["PointName"]), "texte": txt(x["PointDesc"], [q["Value"] for q in x["ParamList"]])} for x in l if x["PointType"] == 3]
    noeuds, total = [], {}
    for x in l:
        if x["PointType"] != 1:
            continue
        st = {PROP[s["PropertyType"]]: n(s["Value"]["Value"] * (1 if s["PropertyType"] == "SpeedDelta" else 100)) for s in x["StatusAddList"]}
        for k, v in st.items():
            total[k] = n(total.get(k, 0) + v)
        noeuds.append({"id": str(x["PointID"]), "stats": st, "parent": str(x["PrePoint"][0]) if x["PrePoint"] else None,
                       "ascension": x.get("AvatarPromotionLimit") or 0, "niveau": x.get("AvatarLevelLimit") or 0})
    return {"traces": maj, "statsTraces": total, "noeudsTraces": noeuds}


for i in sorted({str(x["AvatarID"]) for x in lire("ExcelOutput/AvatarConfigEnhanced.json")}):
    p, toutes = persos[i], persos[i]["competences"] + persos[i].get("origine", {}).get("competences", [])
    p["competences"] = [c for c in toutes if len(c["id"]) == 7]
    p["eidolons"] = eidolons("1" + i)
    p["origine"] = {"competences": [c for c in toutes if len(c["id"]) == 6], "eidolons": eidolons(i), **traces(i)}
    assert len(p["competences"]) == len(p["origine"]["competences"]) and len(p["eidolons"]) == len(p["origine"]["eidolons"]) == 6 and len(p["origine"]["traces"]) == 3, i
    icones = {str(x["PointID"] % 1000): x["IconPath"].split("/")[-1] for x in points if x["PointID"] // 1000 == int("1" + i) and x["PointType"] == 1}
    for q in arbres[i]:
        if "sk" in q:
            q["sk"] = [s if len(s) == 7 else "1" + s for s in q["sk"]]
        elif q.get("k") in icones:
            i0 = q.get("io", q["i"])  # icône du nœud dans l'arbre d'origine (Welt : ATQ, puis chances d'application en Novaflare)
            q["i"] = "icon/property/" + icones[q["k"]]
            if i0 != q["i"]:
                q["io"] = i0
    print(i, p["nom"], len(p["competences"]), "compétences,", sum(a != b for a, b in zip(p["eidolons"], p["origine"]["eidolons"])), "eidolons différents")
for f, d in fichiers.items():
    (DATA / f).write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
