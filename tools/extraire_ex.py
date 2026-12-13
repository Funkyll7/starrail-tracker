"""extraire_ex.py — eidolons d'affinité « Ex » (jeu 4.7) : Achéron, Jing Yuan, Dan Heng • Imbibitor Lunae.

    python3 tools/extraire_ex.py /chemin/vers/turnbasedgamedata

Lit ExcelOutput/AvatarExRankConfig.json (paramètres, icône) et les textes FR du jeu, remplace les
#n[i] par les valeurs, et écrit data/reference/ex-eidolons.json. Les clés de texte ci-dessous ont été
retrouvées dans TextMapFR (noms : mêmes clés que les noms anglais « A Glance Through Rime to Bone »,
« Moonset Stills the Deep », « One Quiet Cup of Thunder »).
"""
import json, re, subprocess, sys, pathlib

R = sys.argv[1]
def git(p):
    return json.loads(subprocess.run(["git", "-C", R, "show", "HEAD:" + p], capture_output=True).stdout)
T = {}
for f in ("TextMap/TextMapFR.json", "TextMap/TextMapMainFR.json"):
    T.update(git(f))
TEXTES = {  # avatar : (clé du nom, clé de la description)
    "1308": ("9037441302031737039", "4970627269009696231"),
    "1213": ("16255899054363713691", "12681617656812807847"),
    "1204": ("11759965403769537961", "6698854740950172452"),
}
def remplir(t, p):
    def r(m):
        v = p[int(m.group(1)) - 1]
        pct = m.group(3) == "%"
        x = v * 100 if pct else v
        f = m.group(2)
        s = f"{x:.1f}" if f == "f1" else f"{round(x):d}"
        return s + ("%" if pct else "")
    t = re.sub(r"#(\d+)\[(i|f1)\](%?)", r, t)
    t = re.sub(r"</?(unbreak|u|color[^>]*)>", "", t)
    return t.replace("\\n", "\n")
out = {}
for r in git("ExcelOutput/AvatarExRankConfig.json"):
    av = str(r["ACCJKGEKHKP"])
    p = [x.get("Value", 0) for x in r["NNACKOBKFGE"]]
    nom, desc = TEXTES[av]
    out[av] = {"id": r["PHFMCACHFIJ"], "nom": T[nom], "texte": remplir(T[desc], p), "params": p, "icone": r["OLOIFNNLKJP"]}
dest = pathlib.Path(__file__).resolve().parent.parent / "data" / "reference" / "ex-eidolons.json"
json.dump(out, open(dest, "w"), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
