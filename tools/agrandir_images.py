#!/usr/bin/env python3
"""Agrandit ×2 les images des menus (personnages, cônes, ennemis) avec Real-ESRGAN (modèles pour dessins), sans carte graphique.

Usage : agrandir_images.py <dossier des modèles ncnn> <liste.tsv> [part/total]
liste.tsv : source <tab> sortie <tab> modèle (net | fidele | photo) <tab> largeur <tab> hauteur <tab> qualité
« net » = realesrgan-x4plus-anime (traits nets) ; « fidele » = realesr-animevideov3-x2 (ne retouche pas les petits visages).
« photo » = realesrgan-x4plus (rendus réalistes : écran de chargement).
Modèles : ceux du paquet PyPI realesrgan-ncnn-py. Dépendances : ncnn, numpy, pillow.
"""
import os, sys
import ncnn
import numpy as np
from PIL import Image

MODELES = {"net": ("realesrgan-x4plus-anime", 4), "fidele": ("realesr-animevideov3-x2", 2), "photo": ("realesrgan-x4plus", 4)}
MARGE, CARREAU = 12, 128
reseaux = {}


def reseau(nom):
    if nom not in reseaux:
        n = ncnn.Net()
        n.opt.num_threads = 1
        n.opt.use_bf16_storage = True  # deux fois plus rapide, même rendu
        f = os.path.join(sys.argv[1], MODELES[nom][0])
        n.load_param(f + ".param")
        n.load_model(f + ".bin")
        reseaux[nom] = n
    return reseaux[nom], MODELES[nom][1]


def flou(x, r):
    k = np.exp(-np.arange(-3 * r, 3 * r + 1) ** 2 / (2 * r * r))
    k /= k.sum()
    for axe in (0, 1):
        x = np.apply_along_axis(lambda v: np.convolve(v, k, "full")[3 * r : 3 * r + len(v)], axe, x)
    return x


def agrandir(source, sortie, modele, l, h, q):
    im = Image.open(source).convert("RGBA")
    L, H = im.size
    a = np.asarray(im.getchannel("A")).astype(np.float32) / 255
    f = np.asarray(im.convert("RGB")).astype(np.float32).copy()
    connu = a > 0.02
    for r in (1, 2, 4, 8, 16, 40):  # couleurs prolongées sous les bords transparents : pas de liseré
        if connu.all():
            break
        p = connu.astype(np.float32)
        pp = flou(p, r)
        c = np.stack([flou(f[..., k] * p, r) for k in range(3)], -1)
        m = (~connu) & (pp > 0.01)
        f[m] = c[m] / pp[m][:, None]
        connu |= m
    f[~connu] = 128
    net, K = reseau(modele)
    o = np.zeros((H * K, L * K, 3), np.float32)
    g = np.pad(f / 255, ((MARGE, MARGE), (MARGE, MARGE), (0, 0)), "reflect").astype(np.float32)
    for y in range(0, H, CARREAU):
        for x in range(0, L, CARREAU):
            hh, ll = min(CARREAU, H - y), min(CARREAU, L - x)
            b = np.ascontiguousarray(g[y : y + hh + 2 * MARGE, x : x + ll + 2 * MARGE].transpose(2, 0, 1))
            e = net.create_extractor()
            e.input("data", ncnn.Mat(b).clone())
            r = np.array(e.extract("output")[1]).transpose(1, 2, 0)
            o[y * K : (y + hh) * K, x * K : (x + ll) * K] = r[MARGE * K : (MARGE + hh) * K, MARGE * K : (MARGE + ll) * K]
    c = Image.fromarray((o.clip(0, 1) * 255 + 0.5).astype(np.uint8)).resize((l, h), Image.LANCZOS)
    c.putalpha(im.getchannel("A").resize((l, h), Image.BICUBIC))
    c.save(sortie + ".tmp", "WEBP", quality=q, method=6)
    os.replace(sortie + ".tmp", sortie)


part, total = map(int, (sys.argv[3] if len(sys.argv) > 3 else "0/1").split("/"))
for i, ligne in enumerate(open(sys.argv[2])):
    s, d, m, l, h, q = ligne.rstrip("\n").split("\t")
    if i % total == part and not os.path.exists(d):
        agrandir(s, d, m, int(l), int(h), int(q))
        print(d, flush=True)
