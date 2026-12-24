#!/usr/bin/env python3
"""Délai d'action d'un boss au changement de phase → champ « delaiPhase » de data/modes/ennemis.json ({"2": 0, "3": 0} : phase atteinte → part de jauge).

Usage : python3 -I tools/extraire_delais_phase.py <dossier>   (même dossier plat que extraire_morts_phase.py)

Lu dans les capacités RÉELLEMENT chargées (MonsterTemplateConfig.JsonConfig → AbilityList) : sur OnLimboWaitHeal (PV à 0, phase suivante), la capacité
insérée (TurnInsertAbility, suivie de ses TriggerAbility et modèles de tâches) pose SetActionDelay sur @Caster ; valeur absente = 0. Une valeur
différente selon une condition, ou une insertion dont la phase ne se lit pas, est signalée et laissée vide.
"""
import glob, json, os, re, sys

D = sys.argv[1]
ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
lire = lambda f: json.load(open(f, encoding="utf-8"))
nom = lambda x: x.get("Value") if isinstance(x, dict) else x
typ = lambda o: str(o.get("$type", "")).split(".")[-1]


def noeuds(o):
    if isinstance(o, dict):
        yield o
        for v in o.values():
            yield from noeuds(v)
    elif isinstance(o, list):
        for v in o:
            yield from noeuds(v)


apt, ou, fichiers = {}, {}, {}
for f in glob.glob(f"{D}/*Ability*.json"):
    try:
        j = lire(f)
    except ValueError:
        continue
    if not j:
        continue
    fichiers[f] = j
    for a in j.get("AbilityList") or []:
        ou.setdefault(a.get("Name"), f)
        apt.setdefault(a.get("Name"), a)


def phases(p):
    """Phases (avant le changement) acceptées par un prédicat, ou None."""
    for n in noeuds(p):
        if typ(n) == "ByCompareMonsterPhase" and n.get("CompareType", "Equal") == "Equal":
            v = n.get("CompareValue")
            v = v if isinstance(v, int) else ((v or {}).get("FixedValue") or {}).get("Value")
            if isinstance(v, int):
                return v
    return None


def insertions(l, ph=None):
    for t in l or []:
        if typ(t) == "PredicateTaskList":
            p = phases(t.get("Predicate"))
            yield from insertions(t.get("SuccessTaskList"), p or ph)
            yield from insertions(t.get("FailedTaskList"), "autre" if p else ph)
        elif typ(t) == "TurnInsertAbility":
            yield nom(t.get("AbilityName")), ph


def delais(n, modeles):
    vus, r = [n], []
    for a in vus:
        x = apt.get(a) or modeles.get(a)
        if not x:
            continue
        for t in noeuds(x):
            if typ(t) == "TriggerAbility" and nom(t.get("AbilityName")) not in vus:
                vus.append(nom(t.get("AbilityName")))
            if typ(t) == "IncludeTaskListTemplate" and t.get("Name") not in vus:
                vus.append(t.get("Name"))
            if typ(t) == "SetActionDelay" and (t.get("TargetType") or {}).get("Alias") == "Caster":
                v = t.get("NormalizedValue") or {}
                r.append(None if v.get("IsDynamic") else (v.get("FixedValue") or {}).get("Value", 0))
    return r


table = {}
for f, j in fichiers.items():
    modeles = {n["Name"]: n for n in noeuds(j) if "Name" in n and "TaskList" in n and "TargetInfo" not in n}
    l = []
    for n in noeuds(j):
        if n.get("Event") == "OnLimboWaitHeal":
            for a, ph in insertions(n.get("CallbackConfig")):
                if (a, ph) not in l:
                    l.append((a, ph))
    if l:
        table[f] = [(a, ph, delais(a, modeles)) for a, ph in l]

mc = {x["MonsterID"]: x for x in lire(f"{D}/MonsterConfig.json")}
mt = {x["MonsterTemplateID"]: x for x in lire(f"{D}/MonsterTemplateConfig.json")}
p = f"{ICI}/data/modes/ennemis.json"
brut = open(p, encoding="utf-8").read()
en, cap, dit = json.loads(brut), lire(f"{ICI}/data/modes/capacites.json"), {}
for k, e in en.items():
    e.pop("delaiPhase", None)
    m = mc.get(e["id"])
    t = m and mt.get(m["MonsterTemplateID"])
    nb = max([1] + [q for i in e.get("competences") or [] for q in (cap.get(str(i)) or {}).get("phases") or []])
    c = t and f"{D}/{os.path.basename(t['JsonConfig'])}"
    if nb < 2 or not c or not os.path.exists(c):
        continue
    ab = set(lire(c).get("AbilityList") or []) | set(m.get("AbilityNameList") or [])
    fs = {ou.get(a) for a in ab}
    l = [x for f in fs if f for x in table.get(f, [])]
    l = [x for x in l if x[0] in ab] or l  # une variante ne charge que ses propres insertions
    l = [x for x in l if "_IF_" in (x[0] or "")] or l  # variante IF qui charge aussi le fichier de base : c'est son contrôleur IF qui est posé
    r = {}
    for ph in range(1, nb):
        c2 = [x for x in l if x[1] == ph] or [x for x in l if re.search(rf"(Phase0?{ph}(to|T)0?{ph + 1}|ChangePhase0?{ph + 1})", x[0] or "")] or ([x for x in l if x[1] == "autre"] if ph > 1 else []) or ([x for x in l if x[1] is None] if len({x[0] for x in l}) == 1 or nb == 2 else [])
        v = {y for x in c2 for y in x[2]}
        if len(v) == 1 and None not in v:
            r[str(ph + 1)] = v.pop()
        else:
            dit.setdefault((e["nom"], e["id"]), []).append((ph + 1, sorted(map(str, v)), [x[0] for x in c2 or l]))
    if r:
        e["delaiPhase"] = r
        dit.setdefault((e["nom"], e["id"]), []).append(r)
if "--dire" in sys.argv:
    for k, v in sorted(dit.items()):
        print(k, *{json.dumps(x, ensure_ascii=False): 0 for x in v})
open(p, "w", encoding="utf-8").write(json.dumps(en, ensure_ascii=False, separators=(",", ":")) + ("\n" if brut.endswith("\n") else ""))
print(sum("delaiPhase" in e for e in en.values()), "ennemis avec un délai de changement de phase")
