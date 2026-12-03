"""extraire_arbres.py — forme de l'arbre de traces de chaque perso (écran « Traces » du jeu).

    python3 tools/extraire_arbres.py /chemin/vers/StarRailRes

Écrit data/reference/arbres.json : pour chaque perso, ses points (ancre du jeu « PointNN »),
le genre de point, l'icône (chemin StarRailRes), le niveau max, le point prérequis et les
compétences liées. Le site dessine l'arbre à partir de ça ; les icônes viennent de StarRailRes.
Genres : s = compétence (niveaux), M = trace majeure (clé 1..4), m = trace mineure (clé 201..210).
"""
import json, sys, pathlib

R = pathlib.Path(sys.argv[1]) / "index_new" / "fr"
arbres = json.load(open(R / "character_skill_trees.json"))
out = {}
for pid, v in arbres.items():
    av, suf = pid[:-3], pid[-3:]
    a = int(v["anchor"].replace("Point", ""))
    if suf[0] == "1":
        g, k = "M", str(int(suf[1:]))
    elif suf[0] == "2":
        g, k = "m", suf
    elif v["anchor"] in ("Point21", "Point23"):  # 4e trace majeure (Pionnier Souvenir, Aha)
        g, k = "M", "4"
    else:
        g, k = "s", None
    pre = [str(int(arbres[x]["anchor"].replace("Point", ""))) for x in v.get("pre_points", []) if x in arbres]
    pt = {"a": a, "g": g, "i": v["icon"], "max": v.get("max_level", 1)}
    if k:
        pt["k"] = k
    if pre:
        pt["pre"] = int(pre[0])
    sk = [s["id"] for s in v.get("level_up_skills", [])]
    if sk:
        pt["sk"] = sk
    out.setdefault(av, []).append(pt)
for av in out:
    out[av].sort(key=lambda p: p["a"])
dest = pathlib.Path(__file__).resolve().parent.parent / "data" / "reference" / "arbres.json"
json.dump(out, open(dest, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(out), "arbres →", dest)
