#!/usr/bin/env python3
"""Variables d'IA écrites par les capacités et par la Rupture (Config/ConfigAbility) → champ « etats » de data/modes/ia.json.

  « etats »: [{ quand, def: { variable: valeur }, si?: condition }]
     quand   clé de compétence (« Skill02 » : une fois lancée), « rupture » (OnBeingBreak) ou « fin » (OnEndBreak, OnStanceReset)
     si      ["et"|"ou", …] | ["non", c] | ["var", nom, op, valeur] | ["phase", op, valeur] | ["apres", clé]
             (« apres » : le modificateur qui porte la règle vient de la dernière compétence lancée)
     pose / retire : modificateur testé par l'IA, posé ou retiré à ce moment ; tours : durée ; quand « debut » : à l'entrée en combat
  « etatsAilleurs » : écritures d'une variable ou d'un modificateur testé, faites par un événement que ce lecteur ne suit pas (liste).
  Une règle dont une condition n'est pas traduisible n'est pas écrite : elle est comptée dans « etatsNonLus ».

usage : python3 tools/extraire_ia_etats.py <dossier de cache>     (même cache que extraire_malus.py, à lancer avant)
"""
import glob, json, os, re, sys
ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = sys.argv[1]
lire = lambda f: json.load(open(os.path.join(CACHE, f)))
pia = f"{ICI}/data/modes/ia.json"
IA, E = json.load(open(pia)), json.load(open(f"{ICI}/data/modes/ennemis.json"))
T = {x["MonsterTemplateID"]: x for x in lire("MonsterTemplateConfig.json")}
M = {str(x["MonsterID"]): x for x in lire("MonsterConfig.json")}
MODS, ABI = {}, {}
for p in sorted(glob.glob(os.path.join(CACHE, "*_Ability*.json"))):
    try: d = json.load(open(p))
    except Exception: continue
    if not isinstance(d, dict): continue
    if isinstance(d.get("GlobalModifiers"), dict):
        for a, b in d["GlobalModifiers"].items(): MODS.setdefault(a, b)
    for ab in d.get("AbilityList") or []:
        ABI.setdefault(ab.get("Name"), ab)
        for a, b in (ab.get("Modifiers") or {}).items(): MODS.setdefault(a, b)
OPS = {"Equal": "==", "NotEqual": "!=", "Greater": ">", "GreaterEqual": ">=", "Less": "<", "LessEqual": "<="}
INCONNU = "?"
nom = lambda v: v.get("Value") if isinstance(v, dict) else v
def val(v):
    if isinstance(v, (int, float)): return v
    if not isinstance(v, dict) or v.get("IsDynamic"): return None
    x = v.get("FixedValue", v); return x.get("Value") if isinstance(x, dict) else x
genre = lambda o: (o.get("$type") or "").split(".")[-1]
def cond(p, vars):
    n = genre(p)
    if n in ("ByAnd", "ByAny"):
        l = [cond(x, vars) for x in p.get("PredicateList", [])]
        if INCONNU in l: return INCONNU
        c = l[0] if len(l) == 1 else ["et" if n == "ByAnd" else "ou"] + l
    elif n == "ByNot":
        c = cond(p.get("Predicate") or {}, vars); c = INCONNU if c == INCONNU else ["non", c]
    elif n == "ByCompareDynamicValue" and nom(p.get("DynamicKey")) in vars and val(p.get("CompareValue")) is not None and p.get("CompareType") in OPS:
        c = ["var", nom(p["DynamicKey"]), OPS[p["CompareType"]], val(p["CompareValue"])]
    elif n == "ByCompareMonsterPhase" and p.get("CompareType") in OPS:
        v = next((val(p[k]) for k in ("Phase", "CompareValue", "PhaseIndex") if p.get(k) is not None), None)
        c = INCONNU if v is None else ["phase", OPS[p["CompareType"]], v]
    else: return INCONNU
    return ["non", c] if p.get("Inverse") and c != INCONNU else c
VUS = set() # écritures suivies (id des objets)
ECRIT = ("SetDynamicValue", "DefineDynamicValue", "SetDynamicValueByAddValue", "SetDynamicValueByCopying", "SetDynamicValueByProperty", "SetDynamicValueByCharacterCount", "SetDynamicValueByModifierValue", "SetDynamicValueByHPRatio")
def marche(o, vars, ev, quand, conds, vus, sortie):
    """ev : événement en cours ; quand : ce qui l'active vraiment (None = pas encore actif)."""
    if isinstance(o, list):
        for x in o: marche(x, vars, ev, quand, conds, vus, sortie)
        return
    if not isinstance(o, dict): return
    n = genre(o)
    if n in ("SetDynamicValue", "DefineDynamicValue") and quand:
        k, v = nom(o.get("DynamicKey")), val(o.get("Value", o.get("ResetValue")))
        if k in vars and v is not None: sortie.append((quand, k, v, conds)); VUS.add(id(o))
    if n in ("AddModifier", "RemoveModifier"):
        m = nom(o.get("ModifierName"))
        if "mod:" + str(m) in vars and quand and (o.get("TargetType") or {}).get("Alias") in ("Caster", "ModifierOwnerEntity", None):
            tr = val(o.get("LifeTime")) if o.get("LifeTime") else None
            if not (o.get("LifeTime") and tr is None) and n == "AddModifier" or n == "RemoveModifier":
                sortie.append((quand, ("+" if n == "AddModifier" else "-") + m, tr if tr and tr > 0 else 0, conds)); VUS.add(id(o))
        if m in MODS and m not in vus and quand: evenements(MODS[m], vars, {"OnCreate", "OnStack", "OnStart"} if n == "AddModifier" else {"OnDestroy"}, quand, conds, vus | {m}, sortie)
    if n in ("SwitchCaseByDynamicValue", "SwitchCase", "RandomConfig"): conds = conds + [[INCONNU, id(o), True]] # une seule branche est jouée
    for k, v in o.items():
        if k in ("ModifierName", "Predicate", "Modifiers", "_CallbackList"): continue
        c = conds
        if k in ("SuccessTaskList", "FailedTaskList") and o.get("Predicate"):
            x = cond(o["Predicate"], vars)
            c = conds + [[INCONNU, id(o), k == "SuccessTaskList"] if x == INCONNU else x if k == "SuccessTaskList" else ["non", x]]
        marche(v, vars, ev, quand, c, vus, sortie)
def evenements(m, vars, evs, quand, conds, vus, sortie):
    for cb in m.get("_CallbackList") or []:
        if cb.get("Event") in evs: marche(cb.get("CallbackConfig"), vars, cb["Event"], quand, conds, vus, sortie)
def portes(o, l):
    """Modificateurs posés quelque part dans l'objet."""
    if isinstance(o, list): [portes(x, l) for x in o]
    elif isinstance(o, dict):
        if genre(o) == "AddModifier" and nom(o.get("ModifierName")) in MODS and nom(o["ModifierName"]) not in l:
            l.append(nom(o["ModifierName"])); portes(MODS[l[-1]], l)
        for v in o.values(): portes(v, l)
    return l
def testes(o, l):
    """Variables et modificateurs réellement testés par les décisions de l'IA."""
    if isinstance(o, list): [testes(x, l) for x in o]
    elif isinstance(o, dict):
        if isinstance(o.get("var"), str): l.add(o["var"])
        if isinstance(o.get("mod"), str) and o.get("cible") in ("Caster", "ModifierOwnerEntity") and not o["mod"].startswith("OneMore") and not re.search(r"_Phase\d+$", o["mod"]): l.add("mod:" + o["mod"])
        for x in o.values(): testes(x, l)
    return l
def ecritures(o, cles, l, ou):
    if isinstance(o, list): [ecritures(x, cles, l, ou) for x in o]
    elif isinstance(o, dict):
        n = genre(o)
        if n in ECRIT and nom(o.get("DynamicKey")) in cles: l.append((o, nom(o["DynamicKey"]), ou))
        if n in ("AddModifier", "RemoveModifier") and "mod:" + str(nom(o.get("ModifierName"))) in cles: l.append((o, nom(o["ModifierName"]), ou))
        for k, v in o.items():
            ecritures(v, cles, l, o["Event"] if k == "CallbackConfig" and o.get("Event") else ou)
    return l
INSERES = set() # capacités lancées par une autre (TurnInsertAbility, TriggerAbility…) : leur OnStart n'est pas l'entrée en combat
def inseres(o):
    if isinstance(o, list): [inseres(x) for x in o]
    elif isinstance(o, dict):
        if genre(o) in ("TurnInsertAbility", "TriggerAbility", "OwnerEntityAddAbility", "InsertAbility") and nom(o.get("AbilityName")): INSERES.add(nom(o["AbilityName"]))
        for x in o.values(): inseres(x)
cfg = {}
for v in E.values():
    if v.get("ia") in IA and str(v["id"]) in M: cfg.setdefault(v["ia"], T[M[str(v["id"])]["MonsterTemplateID"]]["JsonConfig"].split("/")[-1])
# XP_Elite01_00 / _01 (Brasier, Glace tombée du ciel) : la Rupture retire l'état chargé (PassiveSkill01, OnBeingBreak, RemoveModifier sous
# StanceBreak_Sign, variable interne vraie quand l'état est actif), dont OnDestroy remet Phase_Flag à 1.
SUPPLEMENT = {"Monster_XP_Elite01_00_AI": {"Phase_Flag": 1, "AIFlag": 1}, "Monster_XP_Elite01_01_AI": {"Phase_Flag": 1}}
inseres(list(ABI.values())); inseres(list(MODS.values()))
# Aptitude insérée à la fin du duel (Champion de la Marée noire), pas après Skill02 : codée dans ennemis-propres.js.
FIN_DE_DUEL = {f"Monster_W4_Claymore_01_Skill02_InsertAbility_Phase0{i}" for i in (1, 2)}
nr = nn = 0
for ia, d in IA.items():
    d.pop("etats", None); d.pop("etatsNonLus", None); d.pop("etatsAilleurs", None)
    try: c = lire(cfg[ia])
    except Exception: continue
    T_ = testes(d.get("decisions"), set())
    vars = set(d.get("vars", {})) | {x for x in T_ if x.startswith("mod:")}; s = []; VUS.clear(); tous = []
    for x in c.get("SkillAbilityList") or []:
        for a in x["AbilityList"]:
            ab = ABI.get(a)
            if not ab or a in FIN_DE_DUEL or not re.fullmatch(r"Skill\d+", x["Skill"]): continue
            marche({k: v for k, v in ab.items() if k != "Modifiers"}, vars, "", x["Skill"], [], frozenset(), s)
            for m in portes(ab, []):
                evenements(MODS[m], vars, {"OnBeingBreak"}, "rupture", [["apres", x["Skill"]]], frozenset({m}), s)
    for x in c.get("SkillAbilityList") or []:
        for a in x["AbilityList"]: tous.append(a)
    pas = [a for a in c.get("AbilityList") or [] if isinstance(a, str)] + [a for x in c.get("SkillAbilityList") or [] if not re.fullmatch(r"Skill\d+", x["Skill"]) for a in x["AbilityList"]]
    vusm = set()
    for a in dict.fromkeys(pas):
        if a not in INSERES: marche([v for k, v in (ABI.get(a) or {}).items() if k == "OnStart"], vars, "", "debut", [], frozenset(), s)
        for m in portes(ABI.get(a) or {}, []):
            if m in vusm: continue
            vusm.add(m)
            evenements(MODS[m], vars, {"OnBeingBreak"}, "rupture", [], frozenset({m}), s)
            evenements(MODS[m], vars, {"OnEndBreak", "OnStanceReset"}, "fin", [], frozenset({m}), s)
    regles, non = [], []
    faits, reste = set(), []
    for a in dict.fromkeys(tous + pas):
        ab = ABI.get(a)
        if not ab or a in faits: continue
        faits.add(a)
        for o, k, ou in ecritures(ab, T_, [], "OnStart"):
            if id(o) in VUS or (genre(o) == "DefineDynamicValue"): continue # valeur initiale : « vars » (extraire_ia.py)
            reste.append(f"{k} ({ou})")
    # Même valeur écrite dans les deux branches d'un test non traduisible : le test ne compte pas.
    suite = True
    while suite:
        suite = False
        for r in list(s):
            u = [c for c in r[3] if c[0] == INCONNU]
            if not u: continue
            autre = (r[0], r[1], r[2], [[INCONNU, c[1], not c[2]] if c is u[-1] else c for c in r[3]])
            if autre in s:
                s = [x for x in s if x != r and x != autre] + [(r[0], r[1], r[2], [c for c in r[3] if c is not u[-1]])]; suite = True; break
    for q, k, v, cs in s:
        if any(c[0] == INCONNU for c in cs): non.append(k.lstrip("+-")); continue
        if q == "debut" and k[0] not in "+-": continue # valeur initiale déjà dans « vars »
        r = {"quand": q, "def": {k: v}} if k[0] not in "+-" else {"quand": q, "pose" if k[0] == "+" else "retire": k[1:], **({"tours": v} if v else {})}
        if cs: r["si"] = cs[0] if len(cs) == 1 else ["et"] + cs
        if r not in regles: regles.append(r)
    for k, v in SUPPLEMENT.get(re.sub(r"(_AI).*$", r"\1", ia), {}).items():
        if k in vars: regles.append({"quand": "rupture", "def": {k: v}})
    if regles: d["etats"] = regles; nr += len(regles)
    if non: d["etatsNonLus"] = sorted(set(non)); nn += 1
    if reste: d["etatsAilleurs"] = sorted(set(reste))
open(pia, "w").write(json.dumps(IA, ensure_ascii=False, separators=(",", ":")))
print(nr, "règles pour", sum("etats" in d for d in IA.values()), "IA ;", nn, "IA avec une condition non traduite")
