#!/usr/bin/env python3
"""Paramètres propres à une variante de monstre, à lancer APRÈS extraire_modes.py et les autres extracteurs.

1. MonsterConfig.OverrideSkillParams : remplace des paramètres (et l'énergie donnée) d'une capacité pour un seul monstre ; -1 = valeur inchangée.
   → data/modes/capacites.json reçoit une copie « <capacité>v<monstre> », et ennemis.json « competences » y renvoie.
2. ConfigCharacter/Monster/*.json PhaseList[].PhaseMaxHPRatio / PhaseStanceRatio : PV max et robustesse de chaque phase, en multiple de la
   phase 1 → champ « phasesRatio » {pv, rob} d'ennemis.json.

Usage : python3 tools/extraire_surcharges.py /chemin/du/jeu (dossier contenant ExcelOutput/ et Config/)
"""
import json, os, sys

JEU = sys.argv[1]
ICI = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "modes")
lire = lambda p: json.load(open(p, encoding="utf-8"))
excel = lambda n: lire(os.path.join(JEU, "ExcelOutput", n + ".json"))
mc = {x["MonsterID"]: x for x in excel("MonsterConfig")}
mt = {x["MonsterTemplateID"]: x for x in excel("MonsterTemplateConfig")}
sk = {x["SkillID"]: x for x in excel("MonsterSkillConfig")}
ennemis, capacites = lire(os.path.join(ICI, "ennemis.json")), lire(os.path.join(ICI, "capacites.json"))
capacites = {k: v for k, v in capacites.items() if "v" not in k}
rond = lambda x: round(x, 6)


def surcharges(m):
    for q in m.get("OverrideSkillParams") or []:
        yield q["BOKJJKFCFME"], q["NFNILIEFKHJ"]["Value"], [p["Value"] for p in q["PBLPLDJKPEI"]]


def fusion(base, nouveau):
    return [rond(nouveau[i]) if i < len(nouveau) and nouveau[i] != -1 else v for i, v in enumerate(base)]


def ratios(m):
    d = os.path.join(JEU, mt[m["MonsterTemplateID"]]["JsonConfig"])
    if not os.path.exists(d):
        return None
    d = lire(d)
    phases = d.get("PhaseList") or []
    if len(phases) < 2:
        return None
    par = {sk[s]["SkillTriggerKey"]: [p["Value"] for p in sk[s]["ParamList"]] for s in m["SkillList"] if s in sk}
    for s, _, p in surcharges(m):
        cle = sk[s]["SkillTriggerKey"]
        if cle in par:
            par[cle] = fusion(par[cle], p)
    vars_ = (d.get("DynamicValues") or {}).get("Floats", {})

    def valeur(r):
        if not r:
            return 1
        if not r.get("IsDynamic"):
            return r["FixedValue"]["Value"]
        x = r["PostfixExpr"]
        if x["OpCodes"] != "AQAR" or len(x["DynamicHashes"]) != 1:
            raise ValueError(x)
        ri = vars_[str(x["DynamicHashes"][0])]["ReadInfo"]
        return par[ri["TriggerKey"]][ri.get("Index", 0)]
    r = {"pv": [rond(valeur(p.get("PhaseMaxHPRatio"))) for p in phases], "rob": [rond(valeur(p.get("PhaseStanceRatio"))) for p in phases]}
    return r if any(x != 1 for x in r["pv"] + r["rob"]) else None


faits = set()
for cle, e in ennemis.items():
    e.pop("phasesRatio", None)
    e["competences"] = [int(str(c).split("v")[0]) for c in e.get("competences", [])]
    m = mc.get(e["id"])
    if not m:
        continue
    for s, energie, p in surcharges(m):
        base = capacites.get(str(s))
        if not base or s not in e["competences"]:
            continue
        k = f"{s}v{e['id']}"
        c = dict(base, params=fusion(base["params"], p))
        if energie != -1:
            c["energie"] = energie
        for champ in ("mult", "adj"):
            if champ in base and base[champ] in base["params"]:
                c[champ] = c["params"][base["params"].index(base[champ])]
        capacites[k] = c
        e["competences"][e["competences"].index(s)] = k
        faits.add(e["nom"])
    r = ratios(m)
    if r:
        e["phasesRatio"] = r
        faits.add(e["nom"])


def ecrire(nom, d):
    p = os.path.join(ICI, nom)
    brut = open(p, encoding="utf-8").read()
    sep = (",", ":") if brut[:200].count(": ") < 2 else (",", ": ") if brut[:200].count(", ") < 2 else None
    lignes = brut.count("\n") > 10
    open(p, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, separators=sep, indent=(1 if lignes else None)) + ("\n" if brut.endswith("\n") else ""))


ecrire("ennemis.json", ennemis)
ecrire("capacites.json", capacites)
print(len(faits), "boss :", " ; ".join(sorted(faits)))
