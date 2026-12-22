#!/usr/bin/env python3
"""Boss qui tuent leurs invocations au changement de phase → champ « tueInvocPhase » de data/modes/ennemis.json.

Usage : python3 -I tools/extraire_morts_phase.py <dossier>   (même dossier plat que extraire_actions.py)

Critère : un modificateur du fichier de capacités RÉELLEMENT chargé par le monstre (MonsterTemplateConfig.JsonConfig → AbilityList)
exécute, sur OnLimboWaitHeal (PV à 0, phase suivante), un ForceKill visant ses invocations ou toute son équipe, directement ou par
un modèle de tâches du même fichier.
"""
import glob, json, os, sys

D = sys.argv[1]
ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CIBLES = ("SummonedMinions", "AllTeammate", "AllDarkTeam")
lire = lambda f: json.load(open(f, encoding="utf-8"))


def noeuds(o):
    if isinstance(o, dict):
        yield o
        for v in o.values():
            yield from noeuds(v)
    elif isinstance(o, list):
        for v in o:
            yield from noeuds(v)


def tue(o, modeles):
    for n in noeuds(o):
        t = str(n.get("$type", ""))
        if t.endswith(".ForceKill") and any(c in json.dumps(n.get("TargetType", "")) for c in CIBLES):
            return True
        # Retarget sur toutes les invocations (sans condition ni maximum), puis ForceKill de chacune
        if t.endswith(".Retarget") and not n.get("Predicate") and not n.get("MaxNumber") and any(c in json.dumps(n.get("TargetType", "")) for c in CIBLES) \
                and any(str(x.get("$type", "")).endswith(".ForceKill") and "ParamEntity" in json.dumps(x.get("TargetType", "")) for x in noeuds(n.get("TaskList"))):
            return True
        if t.endswith(".IncludeTaskListTemplate") and tue(modeles.get(n.get("Name"), {}), {}):
            return True
    return False


fichiers, ou = {}, {}
for f in glob.glob(f"{D}/*Ability*.json"):
    try:
        j = lire(f)
    except ValueError:
        continue
    fichiers[f] = j
    for a in j.get("AbilityList") or []:
        ou.setdefault(a.get("Name"), f)

tueurs = {}
for f, j in fichiers.items():
    modeles = {n["Name"]: n for n in noeuds(j) if "Name" in n and "TaskList" in n and "TargetInfo" not in n}
    tueurs[f] = any(n.get("Event") == "OnLimboWaitHeal" and tue(n.get("CallbackConfig"), modeles) for n in noeuds(j))

mc = {x["MonsterID"]: x for x in lire(f"{D}/MonsterConfig.json")}
mt = {x["MonsterTemplateID"]: x for x in lire(f"{D}/MonsterTemplateConfig.json")}
p = f"{ICI}/data/modes/ennemis.json"
brut = open(p, encoding="utf-8").read()
en = json.loads(brut)
noms = {}
for k, e in en.items():
    e.pop("tueInvocPhase", None)
    m = mc.get(e["id"])
    t = m and mt.get(m["MonsterTemplateID"])
    if not t or not e.get("invocations"):
        continue
    c = f"{D}/{os.path.basename(t['JsonConfig'])}"
    if not os.path.exists(c):
        continue
    fs = {ou.get(a) for a in lire(c).get("AbilityList") or []} | {ou.get(a) for a in m.get("AbilityNameList") or []}
    if any(tueurs.get(f) for f in fs if f):
        e["tueInvocPhase"] = True
        noms.setdefault(e["nom"], set()).add(e["id"])
for n, i in sorted(noms.items()):
    print(n, sorted(i))
open(p, "w", encoding="utf-8").write(json.dumps(en, ensure_ascii=False, separators=(",", ":") if '": ' not in brut[:300] else None) + ("\n" if brut.endswith("\n") else ""))
