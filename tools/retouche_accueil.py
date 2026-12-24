#!/usr/bin/env python3
"""Retouche de l'illustration d'accueil : efface les détails sans sens, lisse le mouchetis, équilibre les couleurs, détoure.
Usage : python3 tools/retouche_accueil.py entree.png sortie.webp"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

im = Image.open(sys.argv[1]).convert("RGB")
W, H = im.size


def masque(poly, flou=1.2):
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).polygon(poly, fill=255)
    return m.filter(ImageFilter.GaussianBlur(flou))


def peindre(poly, source, flou=1.2):
    """Aplat de la couleur médiane d'une zone voisine : la main d'un dessinateur, pas une texture."""
    x0, y0, x1, y1 = source
    c = tuple(int(v) for v in np.median(np.array(im.crop(source)).reshape(-1, 3), 0))
    im.paste(Image.new("RGB", (W, H), c), (0, 0), masque(poly, flou))


# Mouchetis des aplats : médiane là où il n'y a pas de trait
a = np.array(im).astype(float)
g = np.array(im.convert("L").filter(ImageFilter.GaussianBlur(1))).astype(float)
trait = np.hypot(*np.gradient(g))
trait = np.array(Image.fromarray(np.clip(trait * 14, 0, 255).astype("uint8")).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.5))) / 255
lisse = np.array(im.filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.MedianFilter(5))).astype(float)
im = Image.fromarray((a * trait[..., None] + lisse * (1 - trait[..., None])).astype("uint8"))

# Barrette sans sens sur le revers du Pionnier : effacée, puis une vraie plume (son insigne dans le jeu)
peindre([(1068, 440), (1100, 440), (1116, 470), (1128, 480), (1140, 548), (1138, 566), (1112, 556), (1132, 640), (1124, 652), (1104, 640), (1090, 566), (1076, 545)], (1140, 580, 1165, 640), 2)
peindre([(1044, 460), (1062, 460), (1066, 478), (1046, 478)], (1044, 485, 1062, 505))
e = 4
z = (1060, 430, 1150, 570)
G = im.crop(z).resize((90 * e, 140 * e), Image.LANCZOS)
D = ImageDraw.Draw(G)
pt = lambda l: [(x * e, y * e) for x, y in l]
plume = [(58, 12), (64, 32), (62, 52), (54, 60), (57, 65), (47, 84), (34, 94), (28, 82), (30, 66), (36, 62), (33, 54), (43, 30)]
D.polygon(pt(plume), fill=(238, 232, 226))
D.polygon(pt([(58, 12), (64, 32), (62, 52), (54, 60), (57, 65), (47, 84), (34, 94), (49, 50)]), fill=(196, 190, 200))
D.line(pt(plume + plume[:1]), fill=(52, 44, 46), width=5, joint="curve")
D.line(pt([(56, 22), (45, 56), (34, 94), (28, 110)]), fill=(52, 44, 46), width=5, joint="curve")
D.rounded_rectangle([26 * e, 90 * e, 40 * e, 100 * e], 8, fill=(168, 52, 48), outline=(52, 44, 46), width=5)
im.paste(G.resize((90, 140), Image.LANCZOS), z[:2])

# Détourage : fond gris uni -> transparent, y compris les vides fermés entre bras et corps
a = np.array(im).astype(float)
fond = np.median(a[5:200, 5:200].reshape(-1, 3), 0)
f = im.filter(ImageFilter.GaussianBlur(.8))
for graine in [(5, 5), (250, 620), (340, 600), (190, 595), (182, 700), (250, 740)]:
    if np.abs(np.array(f.getpixel(graine)) - fond).max() < 8:
        ImageDraw.floodfill(f, graine, (255, 0, 255), thresh=16)
vide = (np.array(f) == [255, 0, 255]).all(-1)
ecart = np.abs(a - fond).max(-1)
alpha = np.where(vide, np.clip((ecart - 6) * 14, 0, 255), 255)
alpha = np.array(Image.fromarray(alpha.astype("uint8")).filter(ImageFilter.GaussianBlur(.6)))

# Étalonnage : blancs chauds, noirs marine, un peu plus de contraste, comme les couleurs de la page
b = a / 255
b = np.clip(b * np.array([1.06, 1.045, 1.03]), 0, 1)
b = b + .22 * (b - .5) * (1 - np.abs(2 * b - 1))
gris = b.mean(-1, keepdims=True)
b = gris + (b - gris) * 1.16
b = b + (1 - gris) ** 3 * np.array([.0, .008, .03])
rng = np.random.default_rng(7)
b = b + rng.normal(0, .008, (H, W, 1)) * (1 - np.abs(2 * gris - 1))  # grain de pellicule, à peine visible
out = np.dstack([np.clip(b, 0, 1) * 255, alpha]).astype("uint8")
Image.fromarray(out, "RGBA").save(sys.argv[2], quality=91, method=6)
