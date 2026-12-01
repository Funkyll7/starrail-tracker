"""
extraire_sprites.py — portraits des ennemis pour l'affichage des vagues (façon écran du jeu).

Source : textures du jeu (dépôt umaichanuwu/StarRailTextures, assets/asbres/spriteoutput),
cloné sans les fichiers (git clone --filter=blob:none --no-checkout) : chaque image est lue avec
git cat-file. Pour chaque icône citée par data/modes/ennemis.json : MonsterMiddleIcon (le portrait
des fiches d'ennemis du jeu), sinon MonsterFigure, sinon MonsterRoundIcon ; réduite à 188 × 256
et enregistrée en WebP dans assets/img/ennemis/.

    python3 tools/extraire_sprites.py /chemin/vers/starrailtextures
"""
import io, json, os, subprocess, sys
from PIL import Image

DEPOT = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/umaichanuwu/starrailtextures"
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(RACINE, "assets", "img", "ennemis")
os.makedirs(SORTIE, exist_ok=True)
BASE = "assets/asbres/spriteoutput"
DOSSIERS = ["monstermiddleicon", "monsterfigure", "monsterroundicon", "mostericon"]

liste = subprocess.run(["git", "-C", DEPOT, "ls-tree", "-r", "HEAD", "--name-only", BASE], capture_output=True, text=True, check=True).stdout.split("\n")
present = set(liste)
ennemis = json.load(open(os.path.join(RACINE, "data", "modes", "ennemis.json")))
icones = sorted({e["icone"] for e in ennemis.values() if e.get("icone")})
faits, manquants = 0, []
for ic in icones:
    cible = os.path.join(SORTIE, f"{ic}.webp")
    if os.path.exists(cible):
        faits += 1
        continue
    chemin = next((f"{BASE}/{d}/{ic}.png" for d in DOSSIERS if f"{BASE}/{d}/{ic}.png" in present), None)
    if not chemin:
        manquants.append(ic)
        continue
    brut = subprocess.run(["git", "-C", DEPOT, "cat-file", "-p", f"HEAD:{chemin}"], capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(brut)).convert("RGBA")
    if "monstermiddleicon" not in chemin:
        # Figure / icône ronde : recadrage portrait 376:512 centré sur le haut.
        w, h = im.size
        cw = min(w, int(h * 376 / 512))
        x0 = (w - cw) // 2
        im = im.crop((x0, 0, x0 + cw, min(h, int(cw * 512 / 376))))
    im = im.resize((188, 256), Image.LANCZOS)
    im.save(cible, "WEBP", quality=82, method=6)
    faits += 1
print(f"{faits} portraits, {len(manquants)} sans image : {', '.join(manquants)}")
