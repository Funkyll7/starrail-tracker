#!/usr/bin/env python3
"""Invocations des capacités ennemies, lues dans Config/ConfigAbility (SummonMonster) → champ « appels » de data/modes/capacites.json.

  « appels » : liste de pas, joués dans l'ordre par battle.js (jouerAppels)
     { inv: [nom de CustomValue ou identifiant de monstre…], d: délai (part de la jauge), l: [LocationType de chacun] (absent : Last) }
     { si: condition, a: [pas si vraie], s: [pas si fausse] }   { n: répétitions, f: [pas] }   { choix: [[poids, [pas]]…] }
     { delai: v }  SetActionDelay sur les unités qui viennent d'arriver ; { avance: v } ModifyActionDelay
     { tue: 1 } ForceKill des invocations déjà là ; { perte: part, min } LoseHPByRatio sur l'invocateur
     { def|plus|init: variable, v }  variables de la capacité lues par ses propres conditions
  « appelsLies » : MCommon_Servant posé sur les arrivées, elles meurent avec leur invocateur.
  condition : { id: [ennemis] } ; { phase: op, v } ; { alea: p } ; { var, op, v } ; { nb: cible, op, v } nombre d'unités ; { et|ou: […] } ; { non: c } ; { mod, sur } modificateur présent ; { inconnu: texte }

usage : python3 tools/extraire_appels.py <dossier de cache> [--essai]     (après extraire_effets.py)
"""
import json, re, sys
import extraire_effets as X
from extraire_effets import nom, genre, expr, alias, ABI, M, T, E, C, Env, atteintes, lire
OP = {"Less": "<", "LessEqual": "<=", "Greater": ">", "GreaterEqual": ">=", "Equal": "==", "NotEqual": "!="}
NOMS = {}
def nomme(h):
    if isinstance(h, dict): h = h.get("Hash", h.get("Value"))
    return NOMS.get(h, h) if isinstance(h, int) else h
def porteurs(test):
    """Identifiants des ennemis (ennemis.json) pour lesquels le test sur leur fiche MonsterConfig est vrai."""
    return sorted({int(v["id"]) for v in E.values() if str(v["id"]) in M and test(M[str(v["id"])])})
VARS = set()
def cle_var(o):
    x = o.get("DynamicKey") or o.get("Key") or {}
    return str(nomme(x.get("Value", x.get("Hash"))) if isinstance(x, dict) else x)
def cond(p, env):
    n = genre(p); r = None; inv = p.get("Inverse")
    if n in ("ByAnd", "ByAny", "ByOr"):
        l = [cond(x, env) for x in p["PredicateList"]]; et = n == "ByAnd"
        if any(x.get("vrai") is (not et) for x in l): r = {"vrai": not et}
        else:
            l = [x for x in l if "vrai" not in x]
            r = {"vrai": et} if not l else l[0] if len(l) == 1 else {"et" if et else "ou": l}
    elif n == "ByNot": r = cond(p.get("Predicate") or {}, env); inv = not inv
    elif n in ("ByCompareTargetCount", "ByCompareCharacterNumber"):
        v = expr(p.get("Number", p.get("CompareNumber")), env)
        r = {"nb": alias(p), "op": OP.get(p.get("CompareType", "Equal")), "v": v if v is not None else 0}
        if r["nb"] == "TargetSequence": r = {"inconnu": "TargetSequence"}
    elif n == "ByIsContainModifier": r = {"mod": nom(p.get("ModifierName")), "sur": alias(p)}
    elif n in ("ByCompareMonsterTemplateID", "ByCompareMonsterID") and alias(p) == "Caster":
        k = n[9:]; x = expr(p.get("Target" + k), env)
        l = porteurs(lambda m: m["MonsterTemplateID" if "Template" in k else "MonsterID"] == x)
        r = {"id": l} if env.ids & set(l) else {"vrai": False}
        if env.ids <= set(l): r = {"vrai": True}
    elif n == "ByCheckCustomValueBool" and alias(p) in ("Caster", "ModifierOwnerEntity"):
        h = (p.get("Key") or {}).get("Hash"); l = porteurs(lambda m: any(X.HACHE(str(a.get("BFLIFKBEOPJ"))) == h and a.get("MNDFOPKBHKP") for a in m.get("CustomValues") or []))
        r = {"id": l} if env.ids & set(l) else {"vrai": False}
        if env.ids <= set(l): r = {"vrai": True}
    elif n == "ByCompareMonsterPhase": r = {"phase": OP.get(p.get("CompareType", "Equal")), "v": expr(p.get("CompareValue"), env)}
    elif n == "ByCompareMonsterRank" and alias(p) == "ParamEntity": r = {"vrai": True}; inv = False # filtre des sbires parmi les invocations
    elif n == "ByRandomChance": r = {"alea": expr(p.get("Chance"), env)}
    elif n == "ByCompareDynamicValue" and alias(p) in ("?", "Caster", "ModifierOwnerEntity"):
        r = {"var": cle_var(p), "op": OP.get(p.get("CompareType", "Equal")), "v": expr(p.get("CompareValue"), env)}
        if r["v"] is None: r = {"inconnu": X.pred(p)}
    if r is None: r = {"inconnu": X.pred(p)}
    if not inv: return r
    if "vrai" in r: return {"vrai": not r["vrai"]}
    return {"non": r}
def sans_lieu(l): return re.sub(r', "l": \[[^\]]*\]', "", json.dumps(l))
def pas(o, env, vus=frozenset()):
    if isinstance(o, list): return [y for x in o for y in pas(x, env, vus)]
    if not isinstance(o, dict): return []
    g = genre(o)
    if g == "SummonMonster":
        l = []
        for x in o.get("SummonMonsterDataList") or []:
            if x.get("MonsterIDFromCustomValue"): l.append(nomme(x["MonsterIDFromCustomValue"]))
            else:
                v = expr(x.get("MonsterID"), env)
                if v is None:
                    h = ((x.get("MonsterID") or {}).get("PostfixExpr") or {}).get("DynamicHashes") or [None]
                    v = nomme(h[0])
                l.append(int(v) if isinstance(v, float) else v)
        r = {"inv": l}; d = expr(o.get("DelayRatio"), env)
        if d is not None: r["d"] = d
        elif o.get("DelayRatio"): r["d"] = "?"
        lx = [nom(x.get("LocationType")) for x in o.get("SummonMonsterDataList") or []]
        if any(isinstance(x, str) and x != "Last" for x in lx): r["l"] = lx
        return [r] + pas(o.get("OnSummonTaskList") or [], env, vus)
    if g == "PredicateTaskList":
        a, s = pas(o.get("SuccessTaskList") or [], env, vus), pas(o.get("FailedTaskList") or [], env, vus)
        if not a and not s: return []
        if sans_lieu(a) == sans_lieu(s): return a # caméra, place selon le terrain : mêmes invocations
        c = cond(o.get("Predicate") or {}, env)
        if "vrai" in c: return a if c["vrai"] else s
        return [{"si": c, "a": a, **({"s": s} if s else {})}]
    if g in ("LoopExecuteTaskList", "LoopExecuteTaskListWithInterval"):
        f = pas(o.get("TaskList") or [], env, vus)
        return [{"n": expr(o.get("MaxLoopCount"), env), "f": f}] if f else []
    if g in ("RandomConfig", "SwitchCaseByDynamicValue"):
        if g != "RandomConfig":
            cs = o.get("CaseTaskList") or []; k = nomme((((o.get("Switch") or o.get("SwitchValue") or {}).get("PostfixExpr") or {}).get("DynamicHashes") or ["?"])[0])
            l = [(expr(x.get("Case", x.get("CaseValue")), env), pas(x.get("TaskList") or x.get("CaseTaskList") or [], env, vus)) for x in cs]; f = pas(o.get("DefaultTaskList") or [], env, vus)
            if l and all(sans_lieu(b) == sans_lieu(l[0][1]) for _, b in l): return l[0][1]
            if not any(b for _, b in l) and not f: return []
            r = f
            for v, b in reversed(l): r = [{"si": {"var": str(k), "op": "==", "v": v}, "a": b, **({"s": r} if r else {})}]
            return r
        l = [pas(x, env, vus) for x in (o.get("TaskList") or [])]
        if not any(l): return []
        w = [expr(x, env) for x in o.get("OddsList") or []] or [1] * len(l)
        return [{"choix": [[a, b] for a, b in zip(w, l)]}]
    if g in ("SetDynamicValue", "DefineDynamicValue", "SetDynamicValueByAddValue") and alias(o) in ("?", "Caster", "ModifierOwnerEntity") and cle_var(o) not in ("AIFlag",):
        v = expr(o.get("AddValue") if g.endswith("AddValue") else o.get("Value", o.get("ResetValue")), env)
        return [{"plus" if g.endswith("AddValue") else "def" if g != "DefineDynamicValue" or o.get("ResetValue") else "init": cle_var(o), "v": v if v is not None else 0 if g == "DefineDynamicValue" else "?"}]
    if g == "SetDynamicValueByCharacterCount": return [{"def": cle_var(o), "nbDe": (o.get("ReadTargetType") or {}).get("Alias", "?")}]
    if g == "CharacterChangePhase" and alias(o) == "Caster": return []
    if g in ("ForceKill", "SetDieImmediately") and str(alias(o)).startswith("CasterSummonedMinions"): return [{"tue": 1}]
    if g == "LoseHPByRatio" and alias(o) == "Caster" and nom(o.get("RatioType")) == "MaxHP": return [{"perte": expr(o.get("Ratio"), env), "min": expr(o.get("Floor"), env) or 0}]
    if g == "TriggerAbility":
        n = nom(o.get("AbilityName"))
        return pas({k: v for k, v in ABI[n].items() if k != "Modifiers"}, env, vus | {n}) if n in ABI and n not in vus else []
    if g in ("SetActionDelay", "ModifyActionDelay") and "SummonMonsters" in str(alias(o)):
        v = expr(o.get("Value", o.get("AddNormalizedValue")), env)
        return [{"delai" if g == "SetActionDelay" else "avance": "?" if v is None else v}]
    return [y for k, v in o.items() if k not in ("Modifiers", "Predicate") for y in pas(v, env, vus)]
def cherche(o, k, r):
    if isinstance(o, dict):
        if k in o and isinstance(o[k], str): r.add(o[k])
        for v in o.values(): cherche(v, k, r)
    elif isinstance(o, list):
        for v in o: cherche(v, k, r)
    return r
def elague(l):
    """Retire les écritures de variables que aucune condition gardée ne lit, et les branches devenues vides."""
    while True:
        lues = cherche(l, "var", set()); avant = json.dumps(l)
        def f(l):
            r = []
            for x in l:
                k = next((x[a] for a in ("def", "plus", "init") if a in x), None)
                if k is not None and k not in lues: continue
                x = dict(x)
                for a in ("a", "s", "f"):
                    if a in x: x[a] = f(x[a])
                if "choix" in x: x["choix"] = [[w, f(b)] for w, b in x["choix"]]
                if "si" in x:
                    if not x["a"] and not x.get("s"): continue
                    if x["a"] == x.get("s"): r += x["a"]; continue
                    if x.get("s") == []: del x["s"]
                if x.get("f") == []: continue
                r.append(x)
            return r
        l = f(l)
        if json.dumps(l) == avant: return l
def contient(l): return any("inv" in x or any(contient(x.get(k) or []) for k in ("a", "s", "f")) or any(contient(b) for _, b in x.get("choix") or []) for x in l)
if __name__ == "__main__":
    import glob, os
    mots = set()
    for f in glob.glob(os.path.join(X.CACHE, "Monster_*.json")): mots |= set(re.findall(r'"([A-Za-z_][A-Za-z0-9_#]{2,60})"', open(f).read()))
    for m in M.values():
        for a in m.get("CustomValues") or []: mots.add(str(a.get("BFLIFKBEOPJ")))
    for x in mots: NOMS[X.HACHE(x)] = x
    for c in C.values(): c.pop("appels", None); c.pop("appelsLies", None)
    vus, faits, sortie = set(), set(), {}
    for v in E.values():
        i = str(v["id"])
        if i in vus or i not in M: continue
        vus.add(i); c = lire(T[str(M[i]["MonsterTemplateID"])]["JsonConfig"].split("/")[-1])
        if not c: continue
        dyn = {k: (r["ReadInfo"].get("TriggerKey"), r["ReadInfo"].get("Index", 0)) for k, r in ((c.get("DynamicValues") or {}).get("Floats") or {}).items() if (r.get("ReadInfo") or {}).get("Type") == "SkillParam"}
        comp = {C[str(x)]["cle"]: C[str(x)] for x in v.get("competences", []) if str(x) in C}
        for s in c.get("SkillAbilityList") or []:
            cap = comp.get(s["Skill"])
            if not cap or str(cap["id"]) in faits: continue
            faits.add(str(cap["id"])); env = Env(dyn, comp, int(i)); env.ids = {int(z['id']) for z in E.values() if cap['id'] in (z.get('competences') or []) or str(cap['id']) in map(str, z.get('competences') or [])}
            ent = next((x.get("EntryAbility") for x in c.get("SkillList") or [] if x.get("Name") == s["Skill"]), None)
            # TriggerAbility est déjà déroulé : partir de la capacité d'entrée, puis de celles que personne n'appelle
            l = []
            noms = [n for n in atteintes(s["AbilityList"], ent) if n in ABI and "Camera" not in n and "Insert" not in n]
            appelees = set()
            for n in noms: appelees |= X.lancees(n) - {n}
            for n in noms:
                if n in appelees: continue
                l += pas({k: y for k, y in ABI[n].items() if k != "Modifiers"}, env, frozenset([n]))
            l = elague(l)
            if contient(l):
                cap["appels"] = l
                if any('"MCommon_Servant"' in json.dumps(ABI[n]) for n in noms): cap["appelsLies"] = True
                sortie[str(cap["id"])] = (v.get("ia"), cap["cle"], cap["nom"], v["nom"], l)
    if "--essai" in sys.argv:
        for k, (ia, cle, n, e, l) in sorted(sortie.items(), key=lambda x: str(x[1][0])): print(k, str(ia)[8:-5], cle, "|", e[:34], "|", n[:30], "|", json.dumps(l, ensure_ascii=False))
    else: open(X.pc, "w").write(json.dumps(C, ensure_ascii=False, separators=(",", ":")))
    print(len(sortie), "capacités avec invocations")
