"""maj_fiche.py — marque une capacité d'une fiche de revue comme corrigée.
    python3 tools/maj_fiche.py persos/1005 a6 exact "Nouveau texte sim" "Note de correction"
"""
import json, sys, pathlib
f = pathlib.Path(__file__).resolve().parent.parent / "data/reference/revue" / (sys.argv[1] + ".json")
d = json.load(open(f))
c = next(c for c in d["capacites"] if c["cle"] == sys.argv[2])
c["statut"] = sys.argv[3]
if len(sys.argv) > 4 and sys.argv[4]:
    c["sim"] = sys.argv[4]
if len(sys.argv) > 5:
    c["note"] = sys.argv[5]
json.dump(d, open(f, "w"), ensure_ascii=False, indent=2)
print(f.name, sys.argv[2], "→", sys.argv[3])
