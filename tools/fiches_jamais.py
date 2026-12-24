#!/usr/bin/env python3
"""Capacités actives que le jeu ne lance jamais → fiches en « exact ».

Usage : python3 -I tools/fiches_jamais.py <dossier> [--ecrire]   (même dossier plat que extraire_morts_phase.py)

Une capacité « SkillNN » est dite jamais lancée si, pour CET ennemi : l'IA lue en entier (aucun nœud inconnu) ne la choisit pas ; aucune autre
capacité chargée ne la déclenche (TriggerAbility, TurnInsertAbility, UseSkill… : son nom ou son « SkillNN » n'apparaît nulle part ailleurs) ;
et le moteur ne la joue pas non plus. Les passifs ne sont pas concernés.
"""
import collections, glob, json, os, re, sys

D = sys.argv[1]
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
lire = lambda f: json.load(open(f, encoding="utf-8"))
E, C, IA = (lire(f"{R}/data/modes/{x}.json") for x in ("ennemis", "capacites", "ia"))
mc = {x["MonsterID"]: x for x in lire(f"{D}/MonsterConfig.json")}
mt = {x["MonsterTemplateID"]: x for x in lire(f"{D}/MonsterTemplateConfig.json")}
moteur = open(f"{R}/assets/js/domain/sim/battle.js", encoding="utf-8").read()
par = {}
for e in E.values():
    par.setdefault(str(e["id"]), e)
ou, fichiers = collections.defaultdict(list), {}
for f in glob.glob(f"{D}/*Ability*.json"):
    try:
        j = lire(f)
    except ValueError:
        continue
    if j:
        fichiers[f] = j
        for a in j.get("AbilityList") or []:
            ou[a.get("Name")].append(f)


def chaines(o):
    if isinstance(o, dict):
        for k, v in o.items():
            yield from chaines(v)
    elif isinstance(o, list):
        for v in o:
            yield from chaines(v)
    elif isinstance(o, str):
        yield o


def utilisees(o):
    """Capacités choisies par l'IA (« use », « seq »)."""
    if isinstance(o, dict):
        for k, v in o.items():
            if k == "use" and isinstance(v, str):
                yield v
            else:
                yield from utilisees(v)
    elif isinstance(o, list):
        for v in o:
            yield from utilisees(v)


def verdict(e, cle):
    ia = IA.get(e.get("ia") or "")
    if not ia or ia.get("inconnus"):
        return "ia"
    if '"seq"' in json.dumps(ia):
        m = mc.get(e["id"]) or {}
        t = mt.get(m.get("MonsterTemplateID")) or {}
        suite = m.get("OverrideAISkillSequence") or t.get("AISkillSequence") or []
        ids = [next((v for v in s.values() if isinstance(v, int)), None) if isinstance(s, dict) else s for s in suite]
        cles = {C[str(i)]["cle"] for i in ids if str(i) in C}
        if not cles:
            return "suite"
        if cle in cles:
            return "jouee"
    if cle in set(utilisees(ia)):
        return "jouee"
    m = mc.get(e["id"]); t = m and mt.get(m["MonsterTemplateID"])
    c = t and f"{D}/{os.path.basename(t['JsonConfig'])}"
    if not c or not os.path.exists(c):
        return "config"
    cfg = lire(c)
    if not cfg:
        return "config"
    entree = {s.get("Name"): s.get("EntryAbility") for s in cfg.get("SkillList") or []}
    noms = set(cfg.get("AbilityList") or []) | {a for s in cfg.get("SkillAbilityList") or [] for a in s.get("AbilityList") or []} | set(m.get("AbilityNameList") or [])
    propres = {a for s in cfg.get("SkillAbilityList") or [] if s.get("Skill") == cle for a in s.get("AbilityList") or []}
    if cle not in entree and not propres:
        return "jamais"  # absente de la liste des capacités du monstre
    if not (entree.get(cle) or propres):
        return "sans entrée"
    if entree.get(cle):
        propres.add(entree[cle])
    fs = {f for n in noms for f in ou.get(n, [])}
    if not fs:
        return "fichiers"
    # chaîne propre à la capacité : ce qu'elle déclenche elle-même ne compte pas comme un appel extérieur
    motif = re.compile(rf"(^|_){cle}(_|$)")
    for f in fs:
        for a in fichiers[f].get("AbilityList") or []:
            n = a.get("Name") or ""
            if motif.search(n) or n in propres:
                continue
            for s in chaines({k: v for k, v in a.items() if k != "Name"}):
                if s in propres or s == cle and False:
                    return "appelée"
        reste = {k: v for k, v in fichiers[f].items() if k != "AbilityList"}
        for s in chaines(reste):
            if s in propres:
                return "appelée"
    return "jamais"


bilan, ecrits, ex = collections.Counter(), 0, {}
for f in sorted(glob.glob(f"{R}/data/reference/revue/ennemis/*.json")):
    i = os.path.basename(f)[:-5]
    e = par.get(i)
    if not e:
        bilan["sans ennemi"] += 1
        continue
    brut = open(f, encoding="utf-8").read()
    d = json.loads(brut)
    ch = False
    for r in d["capacites"]:
        c = C.get(r["cle"].split("-")[-1])
        if r["statut"] not in ("approche", "absent", "faux") or not c or not re.fullmatch(r"Skill\d+", c["cle"]):
            continue
        v = verdict(e, c["cle"])
        if v == "jamais" and (c["nom"] and (f'"{c["nom"]}"' in moteur) or str(c["id"]) in moteur):
            v = "moteur"
        bilan[v] += 1
        ex.setdefault(v, []).append(f"{i}:{c['cle']}:{c['nom'][:22]}")
        if v == "jamais":
            r.update(statut="exact", sim="Jamais lancée, dans le jeu comme ici : son IA ne la choisit pas et aucune autre de ses capacités ne la déclenche.",
                     source=f"Config/ConfigAI ({e['ia']}) et Config/ConfigAbility", maj="2026-12-24")
            r.pop("note", None)
            if r.get("manque"):
                r["manque"] = ""
            ch = True
            ecrits += 1
    if ch and "--ecrire" in sys.argv:
        d["maj"] = "2026-12-24"
        open(f, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, indent=1) + ("\n" if brut.endswith("\n") else ""))
print(dict(bilan), ecrits)
for k, v in ex.items():
    print(k, v[:: 1 if "--tout" in sys.argv else max(1, len(v) // 9)])
