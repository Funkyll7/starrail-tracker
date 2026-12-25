"""Portraits d'ennemis en taille d'origine (376 x 512) pour les cartes de l'accueil ; ceux d'assets/img/ennemis font la moitié.
Usage : portraits_nets.py CLONE_StarRailTextures"""
import io, json, os, subprocess, sys
from PIL import Image

images = {b["image"] for m in json.load(open("data/affiches.json")).values() for v in m.values() for b in v[:1]}
os.makedirs("assets/img/ennemis-hd", exist_ok=True)
for i in sorted(images):
    r = subprocess.run(["git", "-C", sys.argv[1], "show", f"HEAD:assets/asbres/spriteoutput/monstermiddleicon/{i}.png"], capture_output=True)
    if r.returncode:
        print("absent", i)
        continue
    Image.open(io.BytesIO(r.stdout)).convert("RGBA").save(f"assets/img/ennemis-hd/{i}.webp", quality=90, method=6)
