"""
extraire_figures.py — cristal, oiseau de papier et cavalier détourés dans des images officielles
(umaichanuwu/StarRailTextures, spriteoutput) avec OpenCV GrabCut ; l'oiseau garde en plus les pixels clairs.
Crops : ChallengeTierceUpdatePicture (380,260,730,760), ChallengeStoryTierceUpdatePicture (250,230,720,830),
ChallengePeakPanelBanner (100,160,470,660). Sorties réduites en WebP : assets/img/decors/figure_*.webp.
"""
import cv2, numpy as np
from PIL import Image
# (fichier, rect intérieur sûr du sujet dans le crop (x,y,w,h), nom)
J = [("crop_ChallengeAbyssBanner1.png", (8, 8, 104, 190), "cristal_bleu"),
     ("crop_ChallengeTierceUpdatePicture.png", (25, 25, 300, 450), "cristal_violet"),
     ("crop_ChallengeStoryTierceUpdatePicture.png", (15, 15, 440, 570), "oiseau"),
     ("crop_ChallengePeakPanelBanner.png", (10, 5, 330, 490), "cavalier")]
for f, r, nom in J:
    im = cv2.imread(f)
    m = np.zeros(im.shape[:2], np.uint8)
    bg = np.zeros((1, 65), np.float64); fg = np.zeros((1, 65), np.float64)
    cv2.grabCut(im, m, r, bg, fg, 8, cv2.GC_INIT_WITH_RECT)
    a = np.where((m == 1) | (m == 3), 255, 0).astype(np.uint8)
    # garder la plus grosse composante, adoucir le bord
    n, lab, st, _ = cv2.connectedComponentsWithStats(a)
    if n > 1:
        k = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA]); a = np.where(lab == k, 255, 0).astype(np.uint8)
    a = cv2.GaussianBlur(cv2.morphologyEx(a, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)), (5, 5), 0)
    rgba = cv2.cvtColor(im, cv2.COLOR_BGR2BGRA); rgba[:, :, 3] = a
    ys, xs = np.where(a > 10); rgba = rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    Image.fromarray(cv2.cvtColor(rgba, cv2.COLOR_BGRA2RGBA)).save(f"/tmp/ban/{nom}.png")
