"""Détoure l'image d'accueil officielle (fond crème uni) en gardant sa taille d'origine, pour les palettes sombres.
Usage : detourer_accueil.py ORIGINAL.png SORTIE.webp
Le fond est d'une seule couleur : on le repère exactement (y compris les trous entre les mèches), puis la frange
d'anticrénelage reçoit une transparence calculée d'après la couleur pleine la plus proche, débarrassée de sa teinte crème."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

src, out = sys.argv[1:3]
im = np.asarray(Image.open(src).convert("RGB")).astype(float)
fond = np.median(im[:60, :300].reshape(-1, 3), 0)
ecart = np.abs(im - fond).max(2)
proche = ecart <= 2
lab, n = nd.label(proche)
taille = nd.sum(proche, lab, range(1, n + 1))
plat = np.isin(lab, 1 + np.flatnonzero(taille >= 70))
if "-v" in sys.argv:
    for k in 1 + np.flatnonzero(taille >= 70):
        y, x = np.argwhere(lab == k).mean(0)
        print(int(x), int(y), int(taille[k - 1]))
bande = nd.binary_dilation(plat, iterations=3) & ~plat
plein = ~plat & ~bande
idx = nd.distance_transform_edt(~plein, return_distances=False, return_indices=True)
F = im[idx[0], idx[1]]
d = F - fond
a = ((im - fond) * d).sum(2) / np.maximum((d * d).sum(2), 1)
# Tissu ou mèche claire sur fond crème : couleurs trop proches pour mesurer, le bord suit la distance au fond
dist = nd.distance_transform_edt(~plat)
a = np.where((d * d).sum(2) < 2500, np.clip(dist - 0.6, 0, 1), a)
alpha = np.where(plat, 0, np.where(bande, np.clip(a, 0, 1), 1))
rgb = np.where(bande[..., None], F, im)
rgb = np.where((bande & (alpha >= 1) & (dist > 2))[..., None], im, rgb)
Image.fromarray(np.dstack([rgb, alpha * 255]).round().astype("uint8"), "RGBA").save(out, quality=90, method=6, exact=False)
