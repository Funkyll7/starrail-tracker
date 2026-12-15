"""audit_kits.py — compare les paramètres réglables des kits (fiches de revue, PJ) aux tables du jeu.

    python3 tools/audit_kits.py <dépôt du jeu> [id…]

Pour chaque perso (data/reference/revue/persos/<id>.json), chaque paramètre `cle` / `defaut` est cherché dans la
source du jeu que désigne son préfixe :
  atq → compétence Normal ; comp → BPSkill ; ult → Ultra ; talent → talent (SkillP01) ; technique → Maze ;
  a2 / a4 / a6 → traces PointB1 / B2 / B3 ; e1 … e6 → eidolons ; ex → eidolon Ex ; mem / autres → toutes.
Les ParamList sont lues au niveau max sans eidolon (ATQ normale 6, autres 10 ; mnémesprit 6). Robustesse comparée à
ShowStanceList / 3, énergie à SPBase (× nb de coups si besoin), coût en PC à BPNeed.
Sortie : data/reference/audit/kits.json { id: { nom, ok, ecarts: [...] } } et un résumé à l'écran.
Un « écart » est un candidat à vérifier : la valeur du sim n'apparaît pas dans la source (valeur dérivée,
paramètre du sim sans équivalent, ou vraie erreur).
"""
import json, subprocess, sys, pathlib, math

R = sys.argv[1]
SEUL = set(sys.argv[2:])
RACINE = pathlib.Path(__file__).resolve().parent.parent


def git(p):
    out = subprocess.run(["git", "-C", R, "show", "HEAD:" + p], capture_output=True).stdout
    return json.loads(out) if out else []


SK = git("ExcelOutput/AvatarSkillConfig.json") + git("ExcelOutput/AvatarSkillConfigLD.json")
RK = git("ExcelOutput/AvatarRankConfig.json") + git("ExcelOutput/AvatarRankConfigLD.json")
TR = git("ExcelOutput/AvatarSkillTreeConfig.json") + git("ExcelOutput/AvatarSkillTreeConfigLD.json")
SV = git("ExcelOutput/AvatarServantSkillConfig.json")
EX = git("ExcelOutput/AvatarExRankConfig.json")


def vals(lst):
    return [x.get("Value", 0) for x in (lst or [])]


def skills_de(av):
    """Toutes les lignes de compétence d'un perso (id, variantes 1xxxx « renforcé »), au niveau max utile."""
    par = {}
    for s in SK:
        sid = s["SkillID"]
        base = sid // 100
        if base % 10000 != av % 10000 or base // 10000 not in (0, 1):
            continue
        if base not in (av, av + 10000):
            continue
        cible = 6 if s.get("AttackType") == "Normal" else 10
        cur = par.get(sid)
        if cur is None or (abs(s["Level"] - cible) < abs(cur["Level"] - cible)):
            par[sid] = s
    return list(par.values())


def sources(av):
    sk = skills_de(av)
    src = {"atq": [], "comp": [], "ult": [], "talent": [], "technique": [], "a2": [], "a4": [], "a6": [], "mem": []}
    for s in sk:
        at = s.get("AttackType") or ""
        key = s.get("SkillTriggerKey") or ""
        p = vals(s.get("ParamList"))
        info = {"p": p, "rob": [x / 3 for x in vals(s.get("ShowStanceList"))], "sp": (s.get("SPBase") or {}).get("Value"), "pc": (s.get("BPNeed") or {}).get("Value"), "id": s["SkillID"]}
        if at == "Normal" or key.startswith("Skill1"):
            src["atq"].append(info)
        if at == "BPSkill" or key.startswith("Skill2"):
            src["comp"].append(info)
        if at == "Ultra" or key.startswith("Skill3"):
            src["ult"].append(info)
        if key.startswith("SkillP"):
            src["talent"].append(info)
        if "Maze" in at or key == "SkillMaze":
            src["technique"].append(info)
    for t in TR:
        if t["AvatarID"] % 10000 != av % 10000 or t.get("Level", 1) != 1:
            continue
        k = {"PointB1": "a2", "PointB2": "a4", "PointB3": "a6"}.get(t.get("PointTriggerKey"))
        if k:
            src[k].append({"p": vals(t.get("ParamList")), "id": t["PointID"]})
    for r in RK:
        if r["RankID"] // 100 == av or r["RankID"] // 100 == av + 10000:
            src.setdefault(f"e{r['Rank']}", []).append({"p": vals(r.get("Param")), "id": r["RankID"]})
    for s in SV:
        if str(s.get("SkillID", ""))[:4] == str(av)[:4] or str(s.get("SkillID", ""))[1:5] == str(av)[:4]:
            src["mem"].append({"p": vals(s.get("ParamList")), "rob": [x / 3 for x in vals(s.get("ShowStanceList"))], "sp": (s.get("SPBase") or {}).get("Value"), "id": s["SkillID"]})
    return src


def proche(a, b):
    return abs(a - b) <= max(1e-6, 1e-3 * abs(b))


def trouve(v, infos, cle):
    cands = []
    for i in infos:
        cands += i.get("p", [])
        if "robustesse" in cle:
            cands += i.get("rob", [])
        if "energie" in cle and i.get("sp") is not None:
            cands += [i["sp"], i["sp"] * 2, i["sp"] * 3, i["sp"] * 4, i["sp"] * 5]
        if cle.endswith(".pc") and i.get("pc") is not None:
            cands.append(i["pc"])
    # Valeurs du sim souvent exprimées autrement : % → fraction, tours, cumuls.
    for c in cands:
        if isinstance(c, (int, float)) and (proche(v, c) or proche(v, c * 100) or proche(v * 100, c)):
            return True
    return False


out = {}
n_ok = n_ec = 0
for f in sorted((RACINE / "data/reference/revue/persos").glob("*.json")):
    fiche = json.load(open(f))
    av = int(fiche["id"])
    if SEUL and str(av) not in SEUL:
        continue
    src = sources(av)
    tout = [i for l in src.values() for i in l]
    ok, ec = 0, []
    for c in fiche["capacites"]:
        for p in c.get("params") or []:
            cle, v = p["cle"], p["defaut"]
            if not isinstance(v, (int, float)) or isinstance(v, bool):
                continue
            pre = cle.split(".")[0].split("-")[0]
            infos = src.get(pre) or (src.get("comp") if pre == "comp" else None) or []
            if trouve(v, infos, cle):
                ok += 1
            elif trouve(v, tout, cle):
                ok += 1
                ec.append({"cle": cle, "sim": v, "note": "trouvée dans une autre source que le préfixe", "faible": True})
            elif v in (0, 1, 2, 3) and ("duree" in cle or "cumuls" in cle or "nb" in cle):
                ok += 1  # petites durées / cumuls : souvent dans le texte, pas dans ParamList
            else:
                ec.append({"cle": cle, "sim": v, "lib": p.get("lib"), "source": pre, "jeu": [{"id": i["id"], "p": i.get("p"), "rob": i.get("rob"), "sp": i.get("sp"), "pc": i.get("pc")} for i in infos][:4]})
    out[av] = {"nom": fiche["nom"], "cleSim": fiche.get("cleSim"), "ok": ok, "ecarts": ec}
    n_ok += ok
    n_ec += len([e for e in ec if not e.get("faible")])
dest = RACINE / "data/reference/audit"
dest.mkdir(parents=True, exist_ok=True)
json.dump(out, open(dest / "kits.json", "w"), ensure_ascii=False, indent=1)
print(f"{len(out)} persos, {n_ok} paramètres retrouvés, {n_ec} écarts à vérifier")
for av, o in sorted(out.items(), key=lambda kv: -len([e for e in kv[1]["ecarts"] if not e.get("faible")]))[:15]:
    print(f"  {av} {o['nom']}: {len([e for e in o['ecarts'] if not e.get('faible')])} écarts / {o['ok']} ok")
