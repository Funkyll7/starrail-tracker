"""extraire_eidolons.py — illustrations des 6 éclats d'eidolon de chaque perso (écran Eidolons du jeu).

Source : dépôt umaichanuwu/StarRailTextures, ui/ui3d/rank/_dependencies/textures/{id}/{id}_Rank_{1-6}.png
(les éclats tels que le jeu les affiche, transparence comprise). Rognés à leur forme, réduits à 340 px,
en WebP. Les persos absents du dépôt (plus récents que lui) gardent l'éclat taillé dans le portrait.

    python3 tools/extraire_eidolons.py [dépôt textures]
Écrit assets/img/eidolons/{id}_{1-6}.webp et data/eidolons-img.json (liste des persos couverts).
"""
import io, json, os, re, subprocess, sys
from PIL import Image

TEX = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/umaichanuwu/starrailtextures"
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(RACINE, "assets", "img", "eidolons")
os.makedirs(SORTIE, exist_ok=True)
BASE = "assets/asbres/ui/ui3d/rank/_dependencies/textures/"
liste = subprocess.run(["git", "-C", TEX, "ls-tree", "-r", "HEAD", "--name-only", BASE], capture_output=True, text=True, check=True).stdout.split("\n")
couverts = {}
for p in liste:
    m = re.search(r"/(\d{4})/\1_Rank_([1-6])\.png$", p)
    if not m:
        continue
    av, k = m.groups()
    if os.path.exists(os.path.join(SORTIE, f"{av}_{k}.webp")):
        couverts.setdefault(av, []).append(int(k)); continue
    im = Image.open(io.BytesIO(subprocess.run(["git", "-C", TEX, "cat-file", "-p", "HEAD:" + p], capture_output=True, check=True).stdout)).convert("RGBA")
    bb = im.split()[3].point(lambda a: 255 if a > 8 else 0).getbbox()
    if bb:
        im = im.crop(bb)
    im.thumbnail((340, 340), Image.LANCZOS)
    im.save(os.path.join(SORTIE, f"{av}_{k}.webp"), "WEBP", quality=74, method=6)
    couverts.setdefault(av, []).append(int(k))
ok = sorted(a for a, ks in couverts.items() if len(ks) == 6)
json.dump(ok, open(os.path.join(RACINE, "data", "eidolons-img.json"), "w"))
print(len(ok), "persos ;", sum(os.path.getsize(os.path.join(SORTIE, f)) for f in os.listdir(SORTIE)) // 1024, "Ko")
