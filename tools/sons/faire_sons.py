#!/usr/bin/env python3
"""Fabrique assets/sons/*.mp3 à partir de vrais enregistrements CC0 (aucune synthèse : découpe, hauteur, filtres, mélange, salle).
Sources et licences : docs/sons.md. Usage : python3 tools/sons/faire_sons.py <dossier des sources> [sortie]. Demande numpy, scipy, soundfile, ffmpeg.
Repères : l'instant 0 d'une lettre est son impact ; assets/js/ui/son.js et revelation.js posent cet instant sur l'image."""
import glob, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt, fftconvolve

SRC, OUT = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "assets/sons"
R = 44100
V = "vsco/VSCO-2-CE-SFZ/"
P = V + "Percussion/"
M = {}

def trouve(nom):
    l = sorted(glob.glob(f"{SRC}/{nom}")) or sorted(glob.glob(f"{SRC}/**/{nom}", recursive=True))
    if not l: raise SystemExit(f"source absente : {nom}")
    return l[0]

def source(nom):
    if nom not in M:
        x, r = sf.read(trouve(nom), always_2d=True)
        x = resample_poly(x[:, :2] if x.shape[1] > 1 else np.repeat(x, 2, 1), R, r)
        k = R // 100; n = len(x) // k
        e = np.sqrt((x[:n * k].mean(1).reshape(n, k) ** 2).mean(1)) + 1e-9
        p = int(e.argmax()); deb = int(np.nonzero(e[:p + 1] > e[p] * 0.1)[0][0])
        M[nom] = x * (0.25 / e[p]), max(0, deb * k - R // 200), p * k  # fenêtre de 10 ms la plus forte à -12 dBFS
    return M[nom]

def couche(nom, t=0.0, db=0.0, demi=0.0, dur=None, de="debut", avant=0.0, entree=0.002, sortie=0.08, hp=None, lp=None, pan=0.0, envers=False):
    """Une prise : `t` s dans le son, `demi` demi-tons, `de` = "debut" (attaque) ou "pic" (commence `avant` s avant le plus fort)."""
    x, d, p = source(nom)
    x = x[d if de == "debut" else max(0, p - int(avant * R)):]
    if demi:
        f = 2 ** (demi / 12); i = np.arange(0, len(x) - 1, f)
        x = np.stack([np.interp(i, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)
    if dur: x = x[:int(dur * R)]
    x = x.copy()
    if envers: x = x[::-1].copy()
    a, b = min(len(x), int(entree * R)), min(len(x), int(sortie * R))
    x[:a] *= np.linspace(0, 1, a)[:, None]; x[len(x) - b:] *= (np.cos(np.linspace(0, np.pi, b)) / 2 + 0.5)[:, None]
    for v, g in ((hp, "high"), (lp, "low")):
        if v: x = sosfilt(butter(2, v, g, fs=R, output="sos"), x, axis=0)
    return int(t * R), x * 10 ** (db / 20) * np.array([min(1, 1 - pan), min(1, 1 + pan)])

def salle(duree, grain=7):
    g = np.random.default_rng(grain); n = int(duree * R); q = np.exp(-6.9 * np.arange(n) / n)[:, None]
    h = sosfilt(butter(1, [250, 5200], "band", fs=R, output="sos"), g.standard_normal((n, 2)), axis=0) * q
    h[: R // 90] = 0
    return h / np.sqrt((h ** 2).sum(0))

def sonie(y):
    """Sonie momentanée la plus forte (BS.1770, 400 ms), pour que l'ordre entendu soit l'ordre voulu, quelle que soit la matière."""
    z = np.concatenate([y, np.zeros((int(0.4 * R), 2))])
    z = sosfilt(butter(2, 38, "high", fs=R, output="sos"), z, axis=0); z = z + 0.585 * sosfilt(butter(1, 1700, "high", fs=R, output="sos"), z, axis=0)
    c = np.cumsum((z ** 2).sum(1)); k = int(0.4 * R)
    return 10 * np.log10((c[k:] - c[:-k]).max() / k) - 0.691

def rendre(nom, couches, niv, mouille=0.0, duree=0.9, fin=None, q=4):
    """`niv` : sonie visée (LUFS), crête limitée à -1,5 dBFS ; `mouille` : part de salle. Écrit un mp3 stéréo, ou mono pour les petits sons."""
    n = max(t + len(x) for t, x in couches); y = np.zeros((n + int(duree * R if mouille else 0), 2))
    for t, x in couches: y[t:t + len(x)] += x
    if mouille: y += fftconvolve(y, salle(duree), axes=0)[: len(y)] * mouille
    if fin: y = y[: int(fin * R)]
    f = min(len(y), int((0.3 if len(y) > R else 0.03) * R)); y[-f:] *= (np.cos(np.linspace(0, np.pi, f)) / 2 + 0.5)[:, None]
    for _ in range(4):
        y *= 10 ** ((niv - sonie(y)) / 20); g = np.abs(y); y = np.where(g > 0.5, np.sign(y) * (0.5 + 0.34 * np.tanh((g - 0.5) / 0.34)), y)
    petit = len(y) < R * 0.8
    if petit: y = y.mean(1, keepdims=True)
    with tempfile.NamedTemporaryFile(suffix=".wav") as w:
        sf.write(w.name, y, R, subtype="PCM_24")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", w.name, "-map_metadata", "-1", "-c:a", "libmp3lame", "-q:a", str(q), f"{OUT}/{nom}.mp3"], check=True)

C = couche
harpe = lambda notes, t, pas, db, **o: [C(f"KSHarp_{n}_*.wav", t + i * pas, db + i * 0.6, **{"dur": 2.2, "sortie": 1.2, "pan": (i / max(1, len(notes) - 1) - 0.5) * 0.6, **o}) for i, n in enumerate(notes)]
glock = lambda n, t, db, **o: C(f"glock_medium_{n}.wav", t, db, **{"dur": 1.8, "sortie": 1.2, **o})
bois = lambda n, t, db, demi=0, **o: C(f"Marimba_hit_Outrigger_{n}_loud_01.wav", t, db, demi, **{"dur": 0.5, "sortie": 0.35, **o})
K, L = "k_kenney_casino-audio/Audio/", "k_RPGsounds_Kenney/OGG/"

SONS = {
  # Lettres, de E à SSS : un choc de plus en plus lourd, puis de plus en plus de métal et de cloches (do majeur).
  "e": dict(couches=lambda: [C(L + "bookPlace1.ogg", 0, 0, -3, lp=2200), C(L + "dropLeather.ogg", 0, -3), C("LogDrumLo_MedM_v1_rr1_Sum.wav", 0, -9, dur=0.3)], niv=-30),
  "d": dict(couches=lambda: [C(L + "bookPlace2.ogg", 0, 0, -1, lp=4800), C("LogDrumLo_MedM_v2_rr1_Sum.wav", 0, -7, dur=0.5), C("LogDrumHi_MedM_v1_rr1_Sum.wav", 0, -6, dur=0.5)], niv=-28),
  "c": dict(couches=lambda: [C(L + "bookPlace2.ogg", 0, 0, -2, lp=3500), C("LogDrumHi_MedM_v3_rr1_Sum.wav", 0, -3, dur=0.6), C("BDrumNewhit_v4_rr1_Sum.wav", 0, -9, dur=0.4), bois("C4", 0.01, -4, dur=0.9, sortie=0.6), bois("G4", 0.07, -7, dur=0.9, sortie=0.6)], niv=-25.5, mouille=0.16, duree=0.7),
  "b": dict(couches=lambda: [C(L + "bookPlace3.ogg", 0, 0, -1), C("BDrumNewhit_v4_rr1_Sum.wav", 0, 0, dur=0.6), C("Anvil_Hit1_v2_Sum.wav", 0, -11, -7, lp=6000), C("TB_hit_G4_v4_rr1.wav", 0.01, -9, dur=1.3, sortie=1), glock("G5", 0.03, -12), *harpe(["C5", "G5"], 0.03, 0.07, -6)], niv=-22.5, mouille=0.16, duree=0.8, fin=1.3),
  "a": dict(couches=lambda: [C(L + "bookPlace3.ogg", 0, -2), C("BDrumNewhit_v4_rr1_Sum.wav", 0, 0, dur=0.8), C("Anvil_Hit1_v2_Sum.wav", 0, -14, -7), glock("C6", 0.03, -6), glock("G6", 0.11, -8), *harpe(["C5", "G5"], 0.03, 0.08, -8), C("susCymb1-hit_mp_rr1.wav", 0, -12, dur=1.4, sortie=1, hp=300)], niv=-19.5, mouille=0.22, duree=1.1, fin=1.9),
  "s": dict(couches=lambda: [C("BDrumNewhit_v6_rr1_Sum.wav", 0, 3, dur=1), C("k_100-CC0-SFX_0/slam_02.ogg", 0, -5), C("susCymb1-hit_f_rr1.wav", 0, -8, dur=2.2, sortie=1.7, hp=250), C("TB_hit_C5_v4_rr1.wav", 0.01, -5, dur=2.6, sortie=1.9), glock("C6", 0.05, -9), glock("G6", 0.12, -10), glock("C7", 0.19, -11), *harpe(["C5", "E5", "G5", "C5"], 0.04, 0.06, -10), C("BellTree_Stroke2_v1_Sum.wav", 0.12, -15, dur=1.8, sortie=1.2)], niv=-17.5, mouille=0.28, duree=1.5, fin=2.8),
  "ss": dict(couches=lambda: [C("BDrumNewhit_v7_rr1_Sum.wav", 0, 5, dur=1.2), C("k_100-CC0-SFX_0/slam_02.ogg", 0, -3, -2), C("crash_hit_ff_loose.wav", 0, -6, dur=2.8, sortie=2.2, hp=220), C("TB_hit_C5_v4_rr1.wav", 0.01, -4, dur=3.2, sortie=2.3), C("TB_hit_G4_v4_rr1.wav", 0.01, -6, dur=3.2, sortie=2.3), C("TB_hit_C4_v4_rr1.wav", 0.01, -6, dur=3.2, sortie=2.3), C("gong_hit_mf.wav", 0, -11, dur=3.2, sortie=2.6), C("Timpani1_Hit_v3_rr1_Sum.wav", 0, -2, dur=1.6, sortie=1.1), *harpe(["C3", "G3", "C5", "E5", "G5", "B5", "D6"], 0.05, 0.055, -9), glock("G6", 0.3, -10), glock("C7", 0.42, -9), *harpe(["E5", "G5", "B5", "D6"], 0.5, 0.06, -9), C("fx2_short_r01_main.wav", 0.02, -14, dur=1.6, sortie=1), C("BellTree_Stroke1_v1_Sum.wav", 0.2, -12, dur=2.4, sortie=1.6)], niv=-13.8, mouille=0.32, duree=1.9, fin=3.5),
  "sss": dict(couches=lambda: [C("BDrumNewhit_v7_rr1_Sum.wav", 0, 7, -1, dur=1.6), C("Timpani1_Hit_v3_rr1_Sum.wav", 0, 0, dur=1.8, sortie=1.2), C("k_100-CC0-SFX_0/slam_02.ogg", 0, -1, -3), C("crash_hit_fff_loose.wav", 0, -4, dur=3.6, sortie=3, hp=200), C("gong_hit_ff.wav", 0, -7, dur=4, sortie=3.2), C("TB_hit_C4_v4_rr1.wav", 0.01, -5, dur=4, sortie=3), C("TB_hit_C5_v4_rr1.wav", 0.01, -4, dur=4, sortie=3), C("TB_hit_G4_v4_rr1.wav", 0.14, -6, dur=3.8, sortie=3), *harpe(["C3", "G3", "C5", "E5", "G5", "B5", "D6", "F6", "A6"], 0.08, 0.06, -8), glock("C6", 0.34, -9), glock("G6", 0.5, -9), glock("C7", 0.66, -10), C("windchimes_fastAsc1.wav", 0.25, -12, dur=3, sortie=2), C("BellTree_Stroke2_v1_Sum.wav", 0.1, -11, dur=3, sortie=2)], niv=-12, mouille=0.36, duree=2.4, fin=4.8),
  # Avant la lettre
  "carte1": dict(couches=lambda: [C(L + "cloth1.ogg", 0, -9, 4, hp=250), C(K + "card-slide-4.ogg", 0.1, -4, hp=120), C(K + "card-place-2.ogg", 0.2, -2, hp=120)], niv=-31),
  "carte2": dict(couches=lambda: [C(L + "cloth2.ogg", 0, -9, 4, hp=250), C(K + "card-slide-8.ogg", 0.1, -5, hp=120, dur=0.2), C(K + "card-place-4.ogg", 0.2, -2, hp=120)], niv=-31),
  "carte3": dict(couches=lambda: [C(L + "cloth4.ogg", 0, -9, 3, hp=250), C(K + "card-slide-7.ogg", 0.05, -5, hp=120, dur=0.25), C(K + "card-place-3.ogg", 0.2, -2, hp=120)], niv=-31),
  "elan": dict(couches=lambda: [C("susCymb1-cresc-Short_v1.wav", 0, 0, de="pic", avant=1.0, dur=1.0, entree=0.5, sortie=0.07, hp=350)], niv=-25),
  "montee": dict(couches=lambda: [C("susCymb1-cresc-Median_v1.wav", 0, 0, de="pic", avant=1.8, dur=1.8, entree=0.5, sortie=0.06, hp=300), C("Timpani1_Roll_v5_rr1_Sum.wav", 0.1, -5, dur=1.7, entree=1.5, sortie=0.06), *harpe(["C3", "G3", "C5", "E5", "G5", "B5", "D6", "F6", "A6"], 0.75, 0.11, -11, dur=0.9, sortie=0.5)], niv=-18, fin=1.86),
  "bilan": dict(couches=lambda: [C(K + "card-fan-2.ogg", 0, -5, hp=150), *harpe(["C3", "G3", "C5", "E5", "G5"], 0.3, 0.07, -4), glock("C6", 0.66, -5), glock("G6", 0.74, -8)], niv=-22, mouille=0.25, duree=1.2, fin=2.4),
  # Import
  "pose1": dict(couches=lambda: [C(K + "card-place-1.ogg", 0, 0, 2, dur=0.14, sortie=0.06, hp=180)], niv=-39),
  "pose2": dict(couches=lambda: [C(K + "card-place-3.ogg", 0, 0, 1, dur=0.14, sortie=0.06, hp=180)], niv=-39),
  "pose3": dict(couches=lambda: [C(K + "card-slide-6.ogg", 0, 0, 1, dur=0.14, sortie=0.06, hp=180)], niv=-39),
  "neuf": dict(couches=lambda: [bois("G4", 0, -6, 12), glock("C6", 0.05, -8, dur=0.9, sortie=0.7)], niv=-27, mouille=0.12, duree=0.6),
  "garde": dict(couches=lambda: [C(K + "card-place-4.ogg", 0, -6, hp=150), bois("C4", 0, -3, 12), bois("G4", 0.09, -3, 12)], niv=-27),
  "retire": dict(couches=lambda: [C(K + "card-shove-3.ogg", 0, -5, dur=0.4, hp=150), bois("G4", 0, -4), bois("C4", 0.1, -4)], niv=-28),
  # Recherche d'équipes et calcul des notes
  "lance": dict(couches=lambda: [C(L + "cloth1.ogg", 0, -10, 5, hp=300), *harpe(["C5", "G5", "D6"], 0, 0.07, -3, dur=1, sortie=0.7)], niv=-25, mouille=0.15, duree=0.7, fin=1.2),
  "trouve": dict(couches=lambda: [*harpe(["C3", "G3", "C5", "E5", "G5"], 0, 0.06, -3), glock("G5", 0.3, -8), glock("C6", 0.42, -7), C("TB_hit_C5_v4_rr1.wav", 0.42, -14, dur=1.8, sortie=1.4)], niv=-21, mouille=0.25, duree=1.2, fin=2.2),
  "rate": dict(couches=lambda: [bois("F3", 0, 0), bois("C4", 0.13, -2, -5)], niv=-26),
  # Gestes courants : très bas, courts, jamais aigus.
  "touche1": dict(couches=lambda: [C(K + "chip-lay-1.ogg", 0, 0, -7, dur=0.09, sortie=0.06, hp=200, lp=3200), C("Claves1_Hit_v2_rr1_Sum.wav", 0, -14, -10, dur=0.08, sortie=0.06, lp=2500)], niv=-42),
  "touche2": dict(couches=lambda: [C(K + "chip-lay-2.ogg", 0, 0, -7, dur=0.09, sortie=0.06, hp=200, lp=3200), C("Claves1_Hit_v2_rr2_Sum.wav", 0, -14, -11, dur=0.08, sortie=0.06, lp=2500)], niv=-42),
  "onglet": dict(couches=lambda: [C(K + "chip-lay-1.ogg", 0, -5, -7, dur=0.09, sortie=0.06, hp=200, lp=3200), bois("C4", 0, 0, 7, dur=0.22, sortie=0.18, lp=2500)], niv=-35),
  "choix": dict(couches=lambda: [C(K + "chip-lay-3.ogg", 0, -3, -5, dur=0.09, sortie=0.06, hp=200, lp=3600), bois("C4", 0, -5, 12, dur=0.14, sortie=0.12, lp=3000)], niv=-39),
  "ouvre": dict(couches=lambda: [C(K + "card-slide-7.ogg", 0, 0, -3, dur=0.35, sortie=0.15, hp=200, lp=5000), bois("C4", 0.06, -6, 7, dur=0.3, sortie=0.25, lp=2500)], niv=-34),
  "ferme": dict(couches=lambda: [C(K + "card-slide-7.ogg", 0, -1, -6, dur=0.28, sortie=0.15, hp=200, lp=4000), bois("C4", 0.03, -7, 0, dur=0.25, sortie=0.2, lp=2000)], niv=-35),
  "message": dict(couches=lambda: [bois("C4", 0, -2, 7), bois("C4", 0.08, -2, 12)], niv=-29),
  "eclat": dict(couches=lambda: [C("BellTree_Stroke1_v1_Sum.wav", 0, -4, dur=1.3, sortie=0.9, lp=9000), C("susCymb1-hit_pp_rr1.wav", 0, 0, dur=1.3, sortie=1)], niv=-27, mouille=0.2, duree=0.9, fin=1.5),
}

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for nom, o in SONS.items():
        o = dict(o); rendre(nom, o.pop("couches")(), **o)
    print(len(SONS), "sons,", sum(os.path.getsize(f"{OUT}/{n}.mp3") for n in SONS) // 1024, "Ko")
