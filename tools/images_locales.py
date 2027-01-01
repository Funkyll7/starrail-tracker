#!/usr/bin/env python3
"""Copie locale, compressée en WebP, des images StarRailRes utilisées par le site.

Usage : python3 tools/images_locales.py <clone de Mar-7th/StarRailRes>

Les images étaient chargées depuis raw.githubusercontent.com à chaque affichage (PNG jusqu'à
2048 px) : lent sur mobile. Ici elles sont réduites à la taille utile, servies par le site et
gardées par le service worker dans un cache qui survit aux mises à jour (sw.js, cache « images »).
Les images des menus (icon/character, image/character_preview, image/light_cone_preview) et assets/img/ennemis
sont ensuite remplacées par des versions agrandies : tools/agrandir_images.py. Ne pas les écraser.
Puis lancer tools/images_petites.py (versions réduites des petites vignettes).
Même arborescence que StarRailRes, extension .webp : assets/img/jeu/<chemin>.webp.
"""
import os
import sys
from PIL import Image

SRC = sys.argv[1]
DST = os.path.join(os.path.dirname(__file__), "..", "assets", "img", "jeu")

# dossier → (taille max du plus grand côté, qualité)
REGLES = {
    "icon/avatar": (128, 82),
    "icon/light_cone": (128, 82),
    "icon/relic": (256, 85),
    "icon/element": (160, 88),
    "icon/path": (384, 88),
    "icon/skill": (128, 84),
    "image/character_portrait": (860, 66),
}

total = 0
n = 0
for dossier, (cote, q) in REGLES.items():
    rep = os.path.join(SRC, dossier)
    if not os.path.isdir(rep):
        continue
    sortie = os.path.join(DST, dossier)
    os.makedirs(sortie, exist_ok=True)
    for f in sorted(os.listdir(rep)):
        if not f.endswith(".png"):
            continue
        if dossier == "icon/skill" and "_rank" not in f:
            continue
        cible = os.path.join(sortie, f[:-4] + ".webp")
        if os.path.exists(cible) and os.path.getmtime(cible) >= os.path.getmtime(os.path.join(rep, f)):
            total += os.path.getsize(cible)
            n += 1
            continue
        im = Image.open(os.path.join(rep, f)).convert("RGBA")
        if max(im.size) > cote:
            im.thumbnail((cote, cote), Image.LANCZOS)
        im.save(cible, "WEBP", quality=q, method=4)
        total += os.path.getsize(cible)
        n += 1
print(f"{n} images, {total / 1e6:.1f} Mo")
