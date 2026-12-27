#!/usr/bin/env python3
"""
niveaux_renforces.py — eidolons 3 et 5 des versions renforcées → assets/js/domain/sim/niveaux-comp.js.

StarRailRes ne rattache les eidolons qu'aux compétences d'origine (120503) ; le jeu relève aussi les renforcées (1120503) :
ExcelOutput/AvatarRankConfig.json, RankID 11ppppr, SkillAddLevelList. À lancer après extraire_niveaux_comp.py.

Usage : python3 tools/niveaux_renforces.py /chemin/AvatarRankConfig.json
"""
import json, re, sys
from pathlib import Path

F = Path(__file__).resolve().parent.parent / "assets/js/domain/sim/niveaux-comp.js"
t = F.read_text(encoding="utf-8")
m = re.search(r"(NIVEAUX_COMP = )(\{.*\})(;)", t)
N = json.loads(m.group(2))
plus = {str(k): (r["Rank"], v) for r in json.load(open(sys.argv[1], encoding="utf-8")) if r["RankID"] > 1100000 for k, v in (r.get("SkillAddLevelList") or {}).items()}
poses = 0
for l in N.values():
    for sk in l:
        if len(sk["id"]) == 7 and sk["id"] in plus:
            sk["e"], sk["n"] = plus[sk["id"]]
            poses += 1
F.write_text(t[:m.start(2)] + json.dumps(N, ensure_ascii=False, separators=(",", ":")) + t[m.end(2):], encoding="utf-8")
print(poses, "compétences renforcées relevées ; restent :", [sk["id"] for l in N.values() for sk in l if len(sk["id"]) == 7 and "e" not in sk])
