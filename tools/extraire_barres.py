#!/usr/bin/env python3
"""Nombre de barres de PV de chaque ennemi : MaxMonsterPhase de sa fiche (MonsterTemplateConfig.JsonConfig, 1 si absent).

Usage : python3 -I tools/extraire_barres.py <dossier du jeu contenant Config/ et ExcelOutput/>
Le moteur déduit ce nombre du PhaseList des capacités ; `barres` n'est écrit dans ennemis.json que là où le jeu dit autre chose.
"""
import json, os, sys
G = sys.argv[1]
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "modes")
def excel(f):
    x = json.load(open(os.path.join(G, "ExcelOutput", f + ".json")))
    return x if isinstance(x, list) else list(x.values())
def cherche(o, k):
    if isinstance(o, dict):
        if k in o: return o[k]
        o = list(o.values())
    for v in o if isinstance(o, list) else []:
        r = cherche(v, k)
        if r is not None: return r
T = {e["MonsterTemplateID"]: e for e in excel("MonsterTemplateConfig")}
M = {e["MonsterID"]: e for e in excel("MonsterConfig")}
f = os.path.join(R, "ennemis.json")
E, CAP = json.load(open(f)), json.load(open(os.path.join(R, "capacites.json")))
memo, n = {}, 0
for cle, e in E.items():
    i = int(cle.split("@")[0])
    if i not in memo:
        t = T.get(M.get(i, {}).get("MonsterTemplateID", i), {})
        c = os.path.join(G, t.get("JsonConfig") or "?")
        memo[i] = (cherche(json.load(open(c)), "MaxMonsterPhase") or 1) if os.path.exists(c) else None
    deduit = max([1] + [max([1] + ((CAP.get(str(c)) or {}).get("phases") or [1])) for c in e.get("competences") or []])
    e.pop("barres", None)
    if memo[i] is not None and memo[i] != deduit:
        e["barres"] = memo[i]; n += 1
json.dump(E, open(f, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(memo), "ennemis,", n, "entrées corrigées")
