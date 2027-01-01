"""affiches.py — fonds PC de la page Personnages : télécharge les affiches officielles (affiches.json : id -> adresse)
et les écrit entières, sans retouche ni redimensionnement, dans assets/img/affiches/<id>.webp. Usage : python3 tools/affiches.py [id…]"""
import io, json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, "..", "assets", "img", "affiches")
S = json.load(open(os.path.join(ICI, "affiches.json")))


def prend(k):
    ref = next((r for m, r in (("miyoushe", "https://www.miyoushe.com/"), ("hoyolab", "https://www.hoyolab.com/")) if m in S[k]), None)
    for essai in range(5):
        try:
            b = urllib.request.urlopen(urllib.request.Request(S[k], headers={"User-Agent": "Mozilla/5.0", **({"Referer": ref} if ref else {})}), timeout=40).read()
            break
        except OSError as e:
            if essai == 4: return f"{k} : {e}"
    i = Image.open(io.BytesIO(b)).convert("RGB")
    if i.width < 1200 or abs(i.width / i.height - 16 / 9) > 0.01: return f"{k} : format inattendu {i.size}"
    i.save(os.path.join(SORTIE, f"{k}.webp"), quality=95, method=4)


os.makedirs(SORTIE, exist_ok=True)
erreurs = [e for e in ThreadPoolExecutor(8).map(prend, sys.argv[1:] or S) if e]
if erreurs: sys.exit("\n".join(erreurs))
