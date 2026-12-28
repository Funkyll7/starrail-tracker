#!/usr/bin/env python3
"""
extraire_niveaux_comp.py — paramètres de chaque compétence de perso à TOUS les niveaux
(StarRailRes, index_new/fr/character_skills.json) → assets/js/domain/sim/niveaux-comp.js.

Sert aux niveaux de compétence réglables (ATQ normale 1-6, compétence / ultime / talent /
comicompétence 1-10, mnémesprit 1-6) : la simulation lit la valeur d'un paramètre au niveau choisi
(+ le bonus des eidolons 3 / 5).

Usage : python3 tools/extraire_niveaux_comp.py [chemin StarRailRes]
"""
import json, sys
from pathlib import Path

RACINE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/claude/data-jeu/StarRailRes")
SORTIE = Path(__file__).resolve().parent.parent / "assets/js/domain/sim/niveaux-comp.js"
TYPES = ("Normal", "BPSkill", "Ultra", "Talent", "ElationDamage", "MemospriteSkill", "MemospriteTalent")

def charger(n):
    return json.load(open(RACINE / "index_new" / "fr" / f"{n}.json", encoding="utf-8"))

C, S = charger("characters"), charger("character_skills")
arr = lambda l: [round(float(x), 6) for x in l]
out = {}
for cid, c in C.items():
    liste = []
    for sid in c.get("skills", []):
        s = S.get(sid)
        if not s or s.get("type") not in TYPES or not s.get("params") or len(s["params"]) < 2:
            continue
        # Paramètres qui varient avec le niveau seulement (les autres sont constants).
        n = len(s["params"][0])
        var = [i for i in range(n) if len({p[i] for p in s["params"] if len(p) > i}) > 1]
        if not var:
            continue
        liste.append({"type": s["type"], "id": sid, "var": var, "p": [arr([p[i] for i in var]) for p in s["params"]]})
    # Eidolons 3 / 5 : compétences relevées et de combien.
    bonus = {}
    for r in (c.get("ranks") or []):
        pass
    if liste:
        out[cid] = liste
R = charger("character_ranks")
BONUS = {}
for cid, c in C.items():
    b = {}
    for rid in c.get("ranks", []):
        r = R.get(rid) or {}
        for x in r.get("level_up_skills") or []:
            sk = S.get(x["id"])
            if sk and sk.get("type") in TYPES:
                b[x["id"]] = {"e": r.get("rank"), "n": x.get("num", 0)}
    if b:
        BONUS[cid] = b
for cid, l in out.items():
    for sk in l:
        if sk["id"] in BONUS.get(cid, {}):
            sk["e"] = BONUS[cid][sk["id"]]["e"]
            sk["n"] = BONUS[cid][sk["id"]]["n"]
# Compétence de soutien de Himeko • Nova (AttackType Assist, absente de StarRailRes) : même point d'arbre que le talent
# (AvatarSkillTreeConfig 1510004) et relevée par l'E5 (AvatarRankConfig 151005). On garde celle du fichier déjà écrit.
if SORTIE.exists() and "1510" in out:
    vieux = SORTIE.read_text(encoding="utf-8")
    vieux = json.loads(vieux[vieux.index("= {") + 2:vieux.rindex(";")])
    out["1510"] += [s for s in vieux.get("1510", []) if s["id"] == "151022" and all(x["id"] != "151022" for x in out["1510"])]
txt = ("/**\n * niveaux-comp.js — GÉNÉRÉ par tools/extraire_niveaux_comp.py, ne pas modifier à la main.\n"
       " * Pour chaque perso du jeu : ses compétences, les paramètres qui varient avec le niveau (indices\n"
       " * « var » dans la liste du jeu) à chaque niveau (« p »), et l'eidolon qui les relève (« e », « n »).\n */\n"
       "export const NIVEAUX_COMP = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
SORTIE.write_text(txt, encoding="utf-8")
print(SORTIE, len(txt) // 1024, "Ko", len(out), "persos")
