"""extraire_images.py — table nom → identifiant du jeu pour les images (StarRailRes).

    python3 tools/extraire_images.py /chemin/vers/StarRailRes

Écrit data/images.json : persos, cônes et sets de reliques indexés par nom normalisé (FR et EN),
plus les icônes d'éléments et de voies. Les images elles-mêmes ne sont pas copiées : le site les
charge depuis le dépôt public Mar-7th/StarRailRes (les mêmes que celles de l'API Mihomo).
"""
import json, re, sys, unicodedata, pathlib

def norm(s):
    s = unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\{[^}]*\}", "", s)
    return re.sub(r"[^a-z0-9]+", "", s)

R = pathlib.Path(sys.argv[1]) / "index_new"
out = {"base": "https://raw.githubusercontent.com/Mar-7th/StarRailRes/master/", "persos": {}, "cones": {}, "sets": {}, "elements": {}, "voies": {}}
for lang in ("fr", "en"):
    ch = json.load(open(R / lang / "characters.json"))
    for i, c in ch.items():
        n = norm(c["name"])
        if not n or c["name"].startswith("{"):
            continue
        out["persos"].setdefault(n, i)
    for i, c in json.load(open(R / lang / "light_cones.json")).items():
        out["cones"].setdefault(norm(c["name"]), i)
    for i, c in json.load(open(R / lang / "relic_sets.json")).items():
        out["sets"].setdefault(norm(c["name"]), i)
fr = R / "fr"
ch = json.load(open(fr / "characters.json"))
# Pionnier·ère : un identifiant par voie (version féminine, paire)
voies_mc = {}
for i, c in ch.items():
    if c["name"].startswith("{") and int(i) % 2 == 0:
        voies_mc[c["path"]] = i
out["pionnier"] = voies_mc
for k, e in json.load(open(fr / "elements.json")).items():
    out["elements"][k.lower()] = e["icon"]
for k, p in json.load(open(fr / "paths.json")).items():
    out["voies"][k] = p["icon"]
    out["voies"][norm(p["name"])] = p["icon"]
    out["voies"][norm(p["text"])] = p["icon"]
# Portraits d'ennemis : StarRailRes n'en publie pas ; modèle d'URL par icône du jeu (MonsterMiddleIcon).
out["monstres"] = {"modele": "https://api.hakush.in/hsr/UI/monstermiddleicon/{icone}.webp", "note": "Portraits d'ennemis (MonsterMiddleIcon du jeu) ; si l'image ne charge pas, une silhouette aux couleurs des faiblesses la remplace."}
pathlib.Path("data/images.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
print(len(out["persos"]), "persos", len(out["cones"]), "cônes", len(out["sets"]), "sets", voies_mc)
