"""Montage du héros de l'accueil : illustrations officielles détourées (umaichanuwu/StarRailTextures, avatarcutinfigures)
et l'Express astral de l'illustration du Pionnier (avatardrawcard/8001). Usage : montage_accueil.py DOSSIER_DES_PNG SORTIE.webp"""
import sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter

DOSSIER, SORTIE = sys.argv[1:3]
L, H = 1900, 860
K = 1652 / 495  # repères relevés sur une vignette de 495 px


def perso(i, tete, vers, echelle, efface=()):
    """Place la tête (repère vignette) au point `vers` ; `efface` : polygones de la scène retirés (arme, mallette, bras levé)."""
    a = Image.open(f"{DOSSIER}/avatarcutinfigures-{i}.png").convert("RGBA")
    a = a.resize((round(a.width * echelle), round(a.height * echelle)), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.6, 60, 2))
    c = Image.new("RGBA", (L, H))
    c.paste(a, (round(vers[0] - tete[0] * K * echelle), round(vers[1] - tete[1] * K * echelle)))
    m = Image.new("L", (L, H), 255)
    for poly in efface:
        ImageDraw.Draw(m).polygon(poly, fill=0)
    c.putalpha(ImageChops.multiply(c.getchannel("A").point(lambda v: v if v > 24 else 0), m.filter(ImageFilter.GaussianBlur(1.5))))
    return c


scene = Image.new("RGBA", (L, H))
# Ciel : bleu léger qui monte vers la droite
masque = Image.new("L", (L, 1))
masque.putdata([max(0, min(255, round((x - 760) / 620 * 255))) for x in range(L)])
ciel = Image.linear_gradient("L").resize((L, H))
ciel = Image.composite(Image.new("RGB", (L, H), "#c9d6e2"), Image.new("RGB", (L, H), "#6f8fb4"), ciel).convert("RGBA")
ciel.putalpha(masque.resize((L, H)))
scene.alpha_composite(ciel)
# Express, retourné pour rouler vers la droite ; le Pionnier de l'illustration est effacé (caché par le groupe)
train = Image.open(f"{DOSSIER}/avatardrawcard-8001.png").convert("RGBA").transpose(Image.FLIP_LEFT_RIGHT)
e = 0.70
train = train.resize((round(2048 * e),) * 2, Image.LANCZOS)
fond = Image.new("RGBA", (L, H))
fond.paste(train, (L - train.width + 30, -60))
scene.alpha_composite(fond)

groupe = [
    perso(1002, (271, 185), (1640, 400), 1.6),
    perso(1003, (243, 233), (1255, 300), 1.72, [
        [(0, 0), (1108, 0), (1108, 330), (1040, 420), (1040, 860), (0, 860)],  # bras levé
        [(1108, 0), (1190, 0), (1190, 200), (1150, 225), (1108, 330)],
        [(1555, 735), (1900, 540), (1900, 860), (1655, 860)],  # mallette
    ]),
    perso(8001, (241, 172), (850, 205), 2.0, [
        [(1078, 300), (1900, 200), (1900, 860), (1185, 860), (1192, 640), (1150, 560), (1090, 440)],  # ruban
        [(0, 0), (640, 0), (650, 560), (0, 860)],  # étoile dans la main
    ]),
    perso(1101, (228, 188), (478, 330), 1.62, [
        [(623, 0), (1900, 0), (1900, 860), (718, 860), (703, 600), (650, 545), (640, 470), (623, 330)],  # fusil
    ]),
]
for p in groupe:
    # Ombre portée seulement sur ce qui est déjà peint : aucun halo sur la page.
    ombre = Image.new("RGBA", (L, H), (16, 29, 45, 0))
    flou = p.getchannel("A").filter(ImageFilter.GaussianBlur(16)).point(lambda v: v * 0.4)
    ombre.putalpha(ImageChops.multiply(flou, scene.getchannel("A")))
    scene.alpha_composite(ombre)
    scene.alpha_composite(p)
# Bord gauche fondu : les cheveux de Bronya s'effacent sous le texte
bord = Image.new("L", (L, 1))
bord.putdata([min(255, round(max(0, x - 20) / 260 * 255)) for x in range(L)])
scene.putalpha(ImageChops.multiply(scene.getchannel("A"), bord.resize((L, H))))
scene.save(SORTIE, quality=88, method=6)
