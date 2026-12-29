#!/usr/bin/env python3
"""extraire_regles.py — textes officiels (français) de chaque personnage, avec leurs valeurs, dans docs/regles/<id>-<clé>.md.

Mémoire des règles entre les sessions : `graphify update .` range chaque titre dans le graphe, `graphify section "Titre"` le relit.
Rien n'y est écrit à la main. Dépendance : pip install xxhash. Usage : python3 tools/extraire_regles.py /chemin/turnbasedgamedata
"""
import html, json, re, subprocess, sys
from pathlib import Path
import xxhash

JEU, RACINE = sys.argv[1], Path(__file__).resolve().parent.parent
SORTIE = RACINE / "docs" / "regles"


def lire(chemin):
    r = subprocess.run(["git", "-C", JEU, "show", f"HEAD:{chemin}"], capture_output=True)
    return json.loads(r.stdout) if r.returncode == 0 else []


FR = {}
for f in ("TextMapMainFR", "TextMapFR"):
    FR.update(lire(f"TextMap/{f}.json") or {})


def texte(cle, params=()):
    if not cle:
        return ""
    h = cle["Hash"] if isinstance(cle, dict) else xxhash.xxh64(cle.encode()).intdigest()
    def valeur(m):
        i = int(m[1]) - 1
        if i >= len(params):
            return "?"
        v = params[i]["Value"] if isinstance(params[i], dict) else params[i]
        v = v * 100 if m[2] else v
        return f"{v:.4f}".rstrip("0").rstrip(".") + (m[2] or "")
    t = re.sub(r"#(\d+)\[\w+\](%?)", valeur, FR.get(str(h), ""))
    t = re.sub(r"<[^>]+>|\{RUBY_[BE][^}]*\}", "", t)
    return html.unescape(re.sub(r"\s*(\\n|\n)\s*", " / ", t)).replace("\xa0", " ").strip()


def nombre(x):
    return x.get("Value") if isinstance(x, dict) else x


def niveau_utile(l, plafond=10):
    """Niveau atteint sans eidolon : 6 pour l'ATQ normale et le mnémesprit, 10 pour le reste."""
    parid = {}
    for s in l:
        vise = 6 if s.get("AttackType") == "Normal" else plafond
        vise = min(vise, s.get("MaxLevel", 1))
        if s.get("Level", 1) == vise or s["SkillID"] not in parid:
            parid[s["SkillID"]] = s
    return parid


comps = niveau_utile(lire("ExcelOutput/AvatarSkillConfig.json") + lire("ExcelOutput/AvatarSkillConfigLD.json"))
mem = niveau_utile(lire("ExcelOutput/AvatarServantSkillConfig.json"), 6)
traces = lire("ExcelOutput/AvatarSkillTreeConfig.json") + lire("ExcelOutput/AvatarSkillTreeConfigLD.json")
rangs = lire("ExcelOutput/AvatarRankConfig.json") + lire("ExcelOutput/AvatarRankConfigLD.json")
ex = json.loads((RACINE / "data/reference/ex-eidolons.json").read_text("utf-8"))  # table du jeu aux noms de champs masqués, déjà relue
GENRE = {"Normal": "ATQ normale", "BPSkill": "Compétence", "Ultra": "Ultime", "Maze": "Technique", "MazeNormal": "ATQ hors combat", "ElationDamage": "Comicompétence"}


def bloc(s, prefixe=""):
    d = texte(s.get("SkillDesc"), s.get("ParamList", []))
    if not d or s.get("AttackType") == "MazeNormal":
        return []
    genre = GENRE.get(s.get("AttackType"), "Talent ou effet")
    infos = [f"niveau {s.get('Level', 1)}"]
    rob = [nombre(x) or 0 for x in s.get("ShowStanceList") or []]
    if any(rob):
        infos.append("robustesse affichée (cible, tous, adjacents) " + " / ".join(f"{x:g}" for x in rob))
    if nombre(s.get("SPBase")):
        infos.append(f"énergie +{nombre(s['SPBase']):g}")
    if (nombre(s.get("BPNeed")) or 0) > 0:
        infos.append(f"coûte {nombre(s['BPNeed']):g} PC")
    if (nombre(s.get("BPAdd")) or 0) > 0:
        infos.append(f"rend {nombre(s['BPAdd']):g} PC")
    return [f"## {prefixe}{genre} {s['SkillID']} : {texte(s.get('SkillName'))}", "", f"_{', '.join(infos)}_", "", d, ""]


SORTIE.mkdir(parents=True, exist_ok=True)
fait = 0
for fiche in sorted((RACINE / "data/reference/revue/persos").glob("*.json")):
    r = json.loads(fiche.read_text("utf-8"))
    if not isinstance(r, dict) or "cleSim" not in r:
        continue
    base = int(r["id"])
    renforce = any(k // 100 == 10000 + base for k in comps)
    a = 10000 + base if renforce else base
    lignes = [f"# {r['nom']} ({base}, kit « {r['cleSim']} »)", "", "Textes officiels du jeu, générés par `tools/extraire_regles.py`" + (" ; version renforcée." if renforce else "."), ""]
    n = len(lignes)
    for k in sorted(comps):
        if k // 100 == a:
            lignes += bloc(comps[k])
    for k in sorted(mem):
        if k // 100 in (10000 + base, a) or str(k)[1:5] == str(base):
            lignes += bloc(mem[k], "Mnémesprit, ")
    for t in traces:
        if t.get("AvatarID") == base and t["PointID"] // 1000 == a and t.get("PointType") == 3 and t.get("Level", 1) == 1:
            lignes += [f"## Trace {t['PointID']} : {texte(t['PointName'])}", "", texte(t["PointDesc"], t.get("ParamList", [])), ""]
    for x in rangs:
        if x["RankID"] // 100 == a:
            lignes += [f"## Eidolon {x['Rank']} de {r['nom']} : {texte(x['Name'])}", "", texte(x["Desc"], x["Param"]), ""]
    if str(base) in ex:
        lignes += [f"## Eidolon Ex de {r['nom']} : {ex[str(base)]['nom']}", "", ex[str(base)]["texte"], ""]
    if len(lignes) == n:
        print("aucun texte :", base, r["nom"])
        continue
    (SORTIE / f"{base}-{r['cleSim']}.md").write_text("\n".join(lignes), "utf-8")
    fait += 1
print(fait, "personnages")
