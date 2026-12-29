"""extraire_eidolons_recents.py — éclats des persos absents de StarRailTextures, et illustrations des eidolons d'affinité (Ex).

Source : static.nanoka.cc (textures extraites du jeu, version 4.8). Mêmes réglages que extraire_eidolons.py pour les éclats.
Les Ex sont livrés en calques : superposés dans l'ordre et aux places qu'utilise la page du personnage sur hsr.nanoka.cc.

    python3 tools/extraire_eidolons_recents.py
Écrit assets/img/eidolons/{id}_{1-6}.webp, assets/img/eidolons/{id}_ex.webp (illustration), {id}_7.webp (emblème) et complète data/eidolons-img.json.
"""
import io, json, pathlib, urllib.request
from PIL import Image

R = pathlib.Path(__file__).resolve().parent.parent
SORTIE = R / "assets/img/eidolons"
BASE = "https://static.nanoka.cc/assets/hsr/"
D = "AvtarRankDLCDetailBg"
# id : (largeur, hauteur, [(calque, largeur %, x %, y %)])
EX = {
    "1204": (2, 1, [(f"AvtarRankDLC_1204_{k}", 100, 50, 50) for k in ("Bg01", "Bg03", "Avatar", "Bg02")]),
    "1213": (16, 9, [(D + "5_1213", 100, 50, 50), (D + "4_1213", 61.875, 50, 50), (D + "3_1213", 61.875, 50, 50), (D + "2_1213", 38.958, 50, 52),
                     *((f"{D}Deco{k}_1213", 100, 50, 50) for k in (4, 3, 5)), (D + "Deco2_1213", 9.375, 60.5, 56.5), (D + "Deco1_1213", 8.333, 60.5, 56.5)]),
    "1308": (2, 1, [(f"AvtarSpRankDetailTemp{k}1308", 100, 50, 50) for k in ("Bg", "Bg02Deco", "BgAvatar", "Bg01Deco", "BgFlower")]),
}


def lire(chemin):
    q = urllib.request.Request(BASE + chemin, headers={"User-Agent": "Mozilla/5.0"})
    return Image.open(io.BytesIO(urllib.request.urlopen(q, timeout=30).read())).convert("RGBA")


liste = R / "data/eidolons-img.json"
couverts = set(json.load(open(liste)))
persos = json.load(open(R / "data/reference/persos.json"))["persos"]
for i in sorted(set(persos) - couverts):
    try:
        ims = [lire(f"rank/_dependencies/textures/{i}/{i}_Rank_{k}.webp") for k in range(1, 7)]
    except urllib.error.HTTPError:
        print(i, "absent")
        continue
    for k, im in enumerate(ims, 1):
        bb = im.split()[3].point(lambda a: 255 if a > 8 else 0).getbbox()
        im = im.crop(bb) if bb else im
        im.thumbnail((340, 340), Image.LANCZOS)
        im.save(SORTIE / f"{i}_{k}.webp", "WEBP", quality=74, method=6)
    couverts.add(i)
couverts |= {f"{i}_ex" for i in EX}
json.dump(sorted(couverts), open(liste, "w"))
for i, (l, h, calques) in EX.items():
    im = lire(f"rank/_dependencies/textures/{i}/{i}_ExRank_1.webp")  # emblème rond, dans la grille des éclats
    im = im.crop(im.split()[3].point(lambda a: 255 if a > 8 else 0).getbbox())
    im.thumbnail((200, 200), Image.LANCZOS)
    im.save(SORTIE / f"{i}_7.webp", "WEBP", quality=80, method=6)
    W, H = 1280, round(1280 * h / l)
    fond = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for f, w, x, y in calques:
        im = lire(f"rankdlc/{i}/{f}.webp")
        w = round(W * w / 100)
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        c = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        c.paste(im, (round(W * x / 100 - im.width / 2), round(H * y / 100 - im.height / 2)))
        fond = Image.alpha_composite(fond, c)
    fond.resize((800, round(800 * h / l)), Image.LANCZOS).save(SORTIE / f"{i}_ex.webp", "WEBP", quality=80, method=6)
print(len(couverts), "persos ;", len(EX), "Ex")
