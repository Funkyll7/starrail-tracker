#!/usr/bin/env python3
"""Versions réduites des images du site, aux largeurs du tableau PETITES d'assets/js/ui/images.js.

Usage : python3 tools/images_petites.py   (après tout ajout d'image ; ne refait que ce qui manque ou a changé)
"""
import glob
import json
import os
import re
import sys
from multiprocessing import Pool
from PIL import Image

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
PETITES = json.loads(re.search(r"export const PETITES = (\{.*?\n\});", open("assets/js/ui/images.js").read(), re.S)[1])


def faire(a):
    src, larges = a
    with Image.open(src) as i:
        im = i.convert("RGBA")
    for w in larges:
        cible = src.replace("assets/img/", f"assets/img/petites/{w}/", 1)
        if "--tout" not in sys.argv and os.path.exists(cible) and os.path.getmtime(cible) >= os.path.getmtime(src):
            continue
        os.makedirs(os.path.dirname(cible), exist_ok=True)
        # reducing_gap absent : Lanczos sur l'image entière, le plus net. Une image déjà plus petite est copiée telle quelle.
        r = im if im.width <= w else im.resize((w, max(1, round(im.height * w / im.width))), Image.LANCZOS)
        r.save(cible, "WEBP", quality=90, method=4)


if __name__ == "__main__":
    with Pool() as p:
        p.map(faire, [(f, l[1:]) for d, l in PETITES.items() for f in glob.glob(f"assets/img/{d}/*.webp")])
