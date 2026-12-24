"""
extraire_decors.py — décors des écrans de modes (fonds, bannières, icônes) tirés des textures du jeu.

Sources : chemins donnés par les tables du jeu (DimbreathBot/TurnBasedGameData : ChallengeGroupConfig,
ChallengeStoryGroupExtra, ChallengeBossGroupConfig/Extra, ChallengePeakGroupConfig) et images du
dépôt umaichanuwu/StarRailTextures (spriteoutput). Quand l'image exacte d'une saison manque dans le
dépôt de textures (plus ancien que le jeu), on prend la plus récente du même genre.

    python3 tools/extraire_decors.py [dépôt textures] [dépôt données]
Écrit assets/img/decors/*.webp et data/decors.json.
"""
import io, json, os, re, subprocess, sys
from PIL import Image

TEX = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/umaichanuwu/starrailtextures"
DON = sys.argv[2] if len(sys.argv) > 2 else "/home/claude/data-jeu/tbgd/repo"
RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SORTIE = os.path.join(RACINE, "assets", "img", "decors")
os.makedirs(SORTIE, exist_ok=True)
BASE = "assets/asbres/spriteoutput/"

def table(nom):
    r = subprocess.run(["git", "-C", DON, "show", f"HEAD:ExcelOutput/{nom}.json"], capture_output=True, check=True)
    return json.loads(r.stdout)

liste = subprocess.run(["git", "-C", TEX, "ls-tree", "-r", "HEAD", "--name-only", BASE], capture_output=True, text=True, check=True).stdout.split("\n")
present = {p.lower(): p for p in liste if p}

def trouver(chemin, motif=None):
    """Chemin de jeu (« SpriteOutput/… ») → fichier du dépôt ; sinon le plus récent qui suit `motif`."""
    if chemin:
        p = (BASE + chemin.split("SpriteOutput/", 1)[-1]).lower()
        if p in present:
            return present[p]
    if motif:
        cand = sorted((v for k, v in present.items() if re.search(motif, k)), key=lambda x: [int(n) for n in re.findall(r"\d+", x.rsplit("/", 1)[-1])] or [0])
        return cand[-1] if cand else None
    return None

faits = {}
def ecrire(chemin, largeur=1600, qualite=72):
    if not chemin:
        return None
    if chemin in faits:
        return faits[chemin]
    data = subprocess.run(["git", "-C", TEX, "cat-file", "-p", f"HEAD:{chemin}"], capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(data)).convert("RGBA")
    if im.width > largeur:
        im = im.resize((largeur, round(im.height * largeur / im.width)), Image.LANCZOS)
    nom = os.path.splitext(os.path.basename(chemin))[0] + ".webp"
    im.save(os.path.join(SORTIE, nom), "WEBP", quality=qualite, method=6)
    faits[chemin] = f"assets/img/decors/{nom}"
    return faits[chemin]

out = {"source": "tables du jeu 4.7 (chemins) + umaichanuwu/StarRailTextures (images) ; repli = image la plus récente du même genre", "chaos": {}, "fiction": {}, "ombre": {}, "arbitrage": {}, "icones": {}}
poster = {e["GroupID"]: e.get("ThemePosterBgPicPath") for e in table("ChallengeMazeGroupExtra")}
for g in table("ChallengeGroupConfig"):
    # Affiche 2D de la saison (ChallengeMazeGroupExtra), sinon le fond 3D, sinon le plus récent.
    out["chaos"][g["GroupID"]] = ecrire(trouver(poster.get(g["GroupID"])) or trouver(g.get("BackGroundPath"), r"2d_scenebg/abysssencebgl_red_\d+\.png$"))
extra = {e["GroupID"]: e for e in table("ChallengeStoryGroupExtra")}
for g in table("ChallengeStoryGroupConfig"):
    e = extra.get(g["GroupID"], {})
    out["fiction"][g["GroupID"]] = ecrire(trouver(e.get("ThemePosterBgPicPath"), r"challengetheme/themebg/challengethemebg_\d+\.png$"))
# Fantômes / Arbitrage : la bannière montre le boss de la saison ; sans elle, le fond générique officiel
# du mode (une bannière d'une autre saison afficherait un autre boss).
for g in table("ChallengeBossGroupConfig"):
    out["ombre"][g["GroupID"]] = ecrire(trouver(g.get("ThemePicPath")), 1200) or ecrire(trouver("SpriteOutput/UI/ChallengeBoss/ChallengeBossBuffBg.png"))
for g in table("ChallengePeakGroupConfig"):
    out["arbitrage"][g["ID"]] = ecrire(trouver(g.get("HandBookPanelBannerPath")), 1200) or ecrire(trouver("SpriteOutput/UI/ChallengeBoss/AbyssAlternationBgNew.png"))
ic = lambda p, m=None: ecrire(trouver(p, m), 256, 85)
out["icones"] = {
    "chaos": ic("SpriteOutput/UI/Abyss/Process/TypeIcon/AbyssSwitchLoop_On.png"),
    "xianzhou": ic("SpriteOutput/UI/Abyss/Process/TypeIcon/AbyssSwitchW02_On.png"),
    "belobog": ic("SpriteOutput/UI/Abyss/Process/TypeIcon/AbyssSwitchW01_On.png"),
    "fiction": ic("SpriteOutput/UI/ChallengeTierce/IconChallengeStory.png", r"challengetierce/iconchallengestory\.png$"),
    "ombre": ic(None, r"challengeboss/challengebossicon_\d+\.png$"),
    "arbitrage": ic(None, r"challengepeak/challengepeakicon_\d+\.png$"),
    "sablier": ecrire(trouver("SpriteOutput/UI/ChallengeBoss/ChallengeBossQuestHourglass1.png"), 600, 80),
}
# Fonds fournis à la main (assets/img/decors/Arbitrage_<saison>.webp) : prioritaires sur le fond générique.
for f in os.listdir(SORTIE):
    if re.fullmatch(r"Arbitrage_\d+\.webp", f):
        out["arbitrage"][re.search(r"\d+", f)[0]] = f"assets/img/decors/{f}"
json.dump(out, open(os.path.join(RACINE, "data", "decors.json"), "w"), ensure_ascii=False, indent=1)
print(len(faits), "images →", SORTIE)
