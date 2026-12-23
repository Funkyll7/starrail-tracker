#!/usr/bin/env python3
"""Ennemis qui se divisent au coup fatal (Ascendante de la joie) → entrées des petits dans data/modes/{ennemis,capacites}.json.

    python3 -I tools/extraire_divisions.py /chemin/vers/depot-git-du-jeu

Monster_XP_Elite02_03 : les petits viennent de CustomValues (SummonID1, SummonID2), que extraire_modes.py ne lit pas (il lit SummonIDList).
Même niveau, même difficulté et même groupe d'élite que la grande : seuls changent les PV de base (HPBase), le nom et les capacités.
À relancer après extraire_modes.py (et extraire_actions.py : « actions » est recopié de la grande).
"""
import json, os, re, subprocess, sys

ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JEU = sys.argv[1]
MERES = {5023010: (5023011, 5023012)}


def lire(f):
    return json.loads(subprocess.run(["git", "show", "HEAD:" + f], cwd=JEU, capture_output=True, text=True, check=True).stdout)


TX = {}
for f in subprocess.run(["git", "ls-tree", "--name-only", "HEAD", "TextMap/"], cwd=JEU, capture_output=True, text=True).stdout.split():
    if os.path.basename(f) in ("TextMapFR.json", "TextMapMainFR.json"):
        TX.update(lire(f))
txt = lambda h: re.sub(r"<[^>]+>", "", TX.get(str((h or {}).get("Hash")), "")).replace("\xa0", " ").strip()
V = lambda x: x.get("Value", 0) if isinstance(x, dict) else x or 0
mc = {m["MonsterID"]: m for m in lire("ExcelOutput/MonsterConfig.json")}
mt = {m["MonsterTemplateID"]: m for m in lire("ExcelOutput/MonsterTemplateConfig.json")}
sk = {s["SkillID"]: s for s in lire("ExcelOutput/MonsterSkillConfig.json")}
pv = lambda i: V(mt[mc[i]["MonsterTemplateID"]]["HPBase"]) * (V(mc[i].get("HPModifyRatio")) or 1)


def ecrire(p, brut, d):
    open(p, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, separators=(",", ":") if '": ' not in brut[:300] else None) + ("\n" if brut.endswith("\n") else ""))


pe, pc = f"{ICI}/data/modes/ennemis.json", f"{ICI}/data/modes/capacites.json"
be, bc = open(pe, encoding="utf-8").read(), open(pc, encoding="utf-8").read()
en, cap = json.loads(be), json.loads(bc)
for cle, e in list(en.items()):
    for petit in MERES.get(e["id"], ()):
        n = dict(e, id=petit, nom=txt(mc[petit]["MonsterName"]), pv=round(e["pv"] * pv(petit) / pv(e["id"])), competences=list(mc[petit]["SkillList"]))
        n.pop("division", None)
        en[f"{petit}@{cle.split('@')[1]}"] = n
        for a, b in zip(mc[e["id"]]["SkillList"], mc[petit]["SkillList"]):
            if str(a) in cap:
                cap[str(b)] = dict(cap[str(a)], id=b, nom=txt(sk[b]["SkillName"]) or cap[str(a)]["nom"], params=[round(V(p), 6) for p in sk[b]["ParamList"]])
    if e["id"] in MERES:
        e["division"] = [f"{p}@{cle.split('@')[1]}" for p in MERES[e["id"]]]
        print(cle, e["pv"], [(en[k]["nom"], en[k]["pv"]) for k in e["division"]])
ecrire(pe, be, en)
ecrire(pc, bc, cap)
