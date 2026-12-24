#!/usr/bin/env python3
"""Effets sans DGT des capacités ennemies, lus dans Config/ConfigAbility → champ « effets » de data/modes/capacites.json.

  « effets »: [{ op, sur, … , si?, tours?, debut?, chance?, max? }]   (debut : durée décomptée au début du tour du porteur, sinon à la fin)
     op « stat »    propriété `prop` (StackProperty d'un modificateur posé) : + `v` par cumul
     op « soin »    HealHP : `pct` des PV max de la cible (`base` : qui donne les PV max) et `fixe`
     op « action »  ModifyActionDelay (`v` > 0 : retard, < 0 : avance) ou SetActionDelay (`fixe`: vrai)
     op « energie » ModifySPNew : `v` (points) ou `pct` (de l'énergie d'ultime) ; op « pc » ModifyTeamBoostPoint
     op « dissipe » DispelStatus ; op « robustesse » DamageStance / ResetStance
     sur : cible du fichier (Caster, AbilityTargetEntity, AllEnemy = nos personnages, AllTeamMember = son camp…)
     si  : conditions du fichier, telles quelles (texte), quand il y en a

usage : python3 tools/extraire_effets.py <dossier de cache>     (après extraire_malus.py)
"""
import base64, glob, json, os, re, sys
ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = sys.argv[1]
def lire(f):
    try: return json.load(open(os.path.join(CACHE, f)))
    except Exception: return None
T = {str(x["MonsterTemplateID"]): x for x in lire("MonsterTemplateConfig.json")}
M = {str(x["MonsterID"]): x for x in lire("MonsterConfig.json")}
E = json.load(open(f"{ICI}/data/modes/ennemis.json"))
pc = f"{ICI}/data/modes/capacites.json"
C = json.load(open(pc))
MODS, ABI = {}, {}
COMMUNS = {} # GlobalModifier*.json (Config/GlobalModifier) : à côté du cache (dossier « plat ») ou dedans
for p in sorted(glob.glob(os.path.join(CACHE, "GlobalModifier*.json")) + glob.glob(os.path.join(CACHE, "..", "plat", "GlobalModifier*.json"))):
    try: x = json.load(open(p))
    except Exception: continue
    if isinstance(x, dict):
        for a, b in (x.get("ModifierMap") or x).items():
            if isinstance(b, dict): COMMUNS.setdefault(a, b)
MODS.update(COMMUNS)
for p in sorted(glob.glob(os.path.join(CACHE, "*_Ability*.json"))):
    d = lire(os.path.basename(p))
    if not isinstance(d, dict): continue
    if isinstance(d.get("GlobalModifiers"), dict):
        for a, b in d["GlobalModifiers"].items(): MODS.setdefault(a, b)
    for ab in d.get("AbilityList") or []:
        ABI.setdefault(ab.get("Name"), ab)
        for a, b in (ab.get("Modifiers") or {}).items(): MODS.setdefault(a, b)
nom = lambda v: v.get("Value") if isinstance(v, dict) else v
genre = lambda o: (o.get("$type") or "").split(".")[-1]
# types : hachage des noms de variables (FNV du jeu), pour relier « DynamicValues » d'un AddModifier au modificateur
sys.path.insert(0, f"{ICI}/tools/mesure")
from hash import h as HACHE

class Env:
    """Variables visibles : celles du personnage (ReadInfo) et celles passées au modificateur."""
    def __init__(s, dyn, comp, id=0): s.dyn, s.comp, s.loc, s.id, s.param_ = dyn, comp, {}, id, None
    def param(s, k, i):
        p = s.comp.get(k, {}).get("params", []); return p[i] if i < len(p) else 0
    def avec(s, d):
        e = Env(s.dyn, s.comp, s.id); e.loc = {**s.loc, **d}; e.param_ = s.param_; return e
    def var(s, x):
        x = str(x)
        if x in s.loc: return s.loc[x]
        if x in s.dyn: return s.param(*s.dyn[x])
        return None
def expr(v, env):
    if v is None or isinstance(v, (int, float)): return v
    if not isinstance(v, dict): return None
    if "FixedValue" in v and not v.get("IsDynamic"):
        x = v["FixedValue"]; return x.get("Value") if isinstance(x, dict) else x
    if "Value" in v and not v.get("IsDynamic"): return v["Value"]
    p = v.get("PostfixExpr")
    if not p: return None
    op = list(base64.b64decode(p["OpCodes"])) if isinstance(p.get("OpCodes"), str) else p.get("OpCodes") or []
    fx = [f.get("Value") if isinstance(f, dict) else f for f in p.get("FixedValues", [])]; hs = p.get("DynamicHashes", [])
    pile, i = [], 0
    while i < len(op) and op[i] != 17:
        o = op[i]
        if o == 0: pile.append(fx[op[i + 1]]); i += 2
        elif o == 1:
            x = env.var(hs[op[i + 1]]); pile.append(x); i += 2
            if x is None: return None
        elif o in (2, 3, 4, 5):
            if len(pile) < 2: return None
            b, a = pile.pop(), pile.pop()
            pile.append(a + b if o == 2 else a - b if o == 3 else a * b if o == 4 else (a / b if b else 0)); i += 1
        else: return None
    return round(pile[-1], 6) if pile else None
def pred(p):
    if not isinstance(p, dict): return ""
    n = genre(p)
    if "PredicateList" in p: return ("et" if n == "ByAnd" else "ou") + "(" + ",".join(pred(x) for x in p["PredicateList"]) + ")"
    if n == "ByNot": return "non(" + pred(p.get("Predicate") or {}) + ")"
    ex = []
    for a in ("ModifierName", "DynamicKey", "Flag", "CompareType", "CompareValue", "Phase", "Chance"):
        if p.get(a) is not None:
            v = p[a]; x = (v.get("FixedValue") or {}).get("Value") if isinstance(v, dict) and isinstance(v.get("FixedValue"), dict) else nom(v)
            ex.append(str(x))
    al = (p.get("TargetType") or {}).get("Alias")
    t = n + ("@" + al if al else "") + (":" + "/".join(ex) if ex else "")
    return "non(" + t + ")" if p.get("Inverse") else t
def statique(p, env):
    """Condition décidable à la lecture (identité du monstre) : True, False, ou None."""
    n = genre(p); v = None
    if n == "ByCompareMonsterID" and ((p.get("TargetType") or {}).get("Alias") in ("Caster", None)):
        x = expr(p.get("MonsterID") or p.get("CompareValue") or p.get("ID"), env)
        if x is None: x = nom(p.get("MonsterID"))
        if isinstance(x, (int, float)): v = int(x) == env.id
    elif "PredicateList" in p:
        l = [statique(x, env) for x in p["PredicateList"]]
        if n == "ByAnd": v = False if False in l else (True if all(x is True for x in l) else None)
        else: v = True if True in l else (False if all(x is False for x in l) else None)
    elif n == "ByNot":
        x = statique(p.get("Predicate") or {}, env); v = None if x is None else not x
    return (not v) if (v is not None and p.get("Inverse")) else v
IGNORE = re.compile(r"ByInTurnBasedGameModeState|ByIsTargetValid")
def alias(o):
    t = o.get("TargetType") or {}
    return t.get("Alias") or genre(t) or "?"
def stat(o, env, modif):
    k = o.get("Property"); v = expr(o.get("PropertyValue", o.get("Value")), env)
    return k, v
JEU = {"DamageByAttackProperty", "ModifyActionDelay", "SetActionDelay", "StackProperty", "HealHP", "ModifySPNew", "ModifyTeamBoostPoint", "DispelStatus", "DamageStance", "ResetStance", "SummonMonster",
       "ForceKill", "SetDieImmediately", "SetHP", "LoseHPByRatio", "TurnInsertAbility", "TriggerAbility", "UseSkill", "OverrideSkill", "ModifyDamageData", "RevertDamage", "SetDamageAddRatio", "SetTurnEnd"}
ACTIF = {}
def actif(m):
    """Vrai si ce modificateur agit ailleurs qu'à sa pose (tâche de jeu dans un autre événement) : à coder à part."""
    if m not in ACTIF:
        ACTIF[m] = False
        def w(o):
            if isinstance(o, list): return any(w(x) for x in o)
            if not isinstance(o, dict): return False
            if genre(o) in JEU: return True
            if genre(o) == "AddModifier" and nom(o.get("ModifierName")) in MODS and actif(nom(o["ModifierName"])): return True
            return any(w(v) for v in o.values())
        ACTIF[m] = any(cb.get("Event") not in ("OnCreate", "OnStack", "OnStart", "OnDestroy") and w(cb.get("CallbackConfig")) for cb in MODS[m].get("_CallbackList") or [])
    return ACTIF[m]
AUTRES, DGT = set(), []
# Tâches de jeu que ce lecteur ne traduit pas : leur présence interdit le statut « exact ».
NON_LUES = {"LoseHPByRatio", "LoseHP", "SetHP", "ModifyShield", "ModifyShieldMax", "StackWeakness", "SetStanceCount", "TriggerStanceCountDown", "TurnInsertAbility", "TurnInsertAction", "TurnInsertAbilityCondition",
            "ModifyCurrentSkillDelayCost", "DefineHPSharedGroup", "ClearHPSharedGroup", "SetBossPluralityHP", "ModifySpecialSP", "SetActionDelayNearTarget", "ForceKill", "SetDieImmediately", "EscapeFromBattle",
            "SetupActionDelayLink", "CreateBattleEvent", "SwitchBattleArea", "AddStageAbilityByName", "ApplyOperation", "SetModifierValue", "OwnerEntityAddAbility", "UnlockTargetHP", "ReinitProperty", "SummonMonster"}
CHOIX = {"SwitchCaseByDynamicValue", "SwitchCase", "RandomConfig"} # une seule branche est jouée
def compare(c):
    """DGT du fichier face à ce que joue battle.js : « ok », « aucun » (ni l'un ni l'autre), sinon « ecart »."""
    p = c["params"] or [0]; frappe = bool(c["elem"] and p[0] > 0)
    if not DGT: return "ecart" if frappe else "aucun"
    if any(x[1] is None or x[3] or x[4] for x in DGT): return "ecart"
    m = {}
    for al, v, sp, *_ in DGT: m[al] = m.get(al, 0) + v * sp
    t = {"tous": ("AllEnemy", "AllLightTeam", "AllEnemyWithUnSelectable"), "unique": ("AbilityTargetEntity",), "diffusion": ("AbilityTargetEntity",)}.get(c["cible"])
    if not t: return "ecart"
    m0 = c.get("mult", p[0]); adj = 0
    if c["cible"] == "diffusion": adj = c["adj"] if c.get("adj") is not None else p[1] if len(p) > 1 and 0 < p[1] < m0 else m0 / 2
    deux = m.get("AbilityTargetAndAdjoinEntity", 0) + (m.get("SkillTargetEntityList", 0) if c["cible"] == "diffusion" else 0)
    vus = set(t) | {"AbilityTargetAdjoinEntity", "AbilityTargetAndAdjoinEntity", "SkillTargetEntityList"}
    ok = abs(max(m.get(x, 0) for x in t) + deux - m0) < .01 and abs(m.get("AbilityTargetAdjoinEntity", 0) + deux - adj) < .01 and not set(m) - vus
    return "ok" if ok else "ecart"
def marche(o, env, cs, sortie, cible=None, vus=frozenset(), meta=None):
    if isinstance(o, list):
        for x in o: marche(x, env, cs, sortie, cible, vus, meta)
        return
    if not isinstance(o, dict): return
    n = genre(o)
    def pousse(**k):
        r = {a: b for a, b in k.items() if b is not None}
        if meta: r.update({a: b for a, b in meta.items() if b is not None})
        if cs: r["si"] = list(dict.fromkeys(cs))
        if r not in sortie: sortie.append(r)
    def ou():
        a = alias(o)
        if cible and a in ("ModifierOwnerEntity", "?"): return cible
        return env.param_ if a == "ParamEntity" and env.param_ else a
    if n in ("Retarget", "RetargetList", "RetargetPerSequence"):
        a = alias(o); e2 = env.avec({}); e2.param_ = env.param_ if a == "ParamEntity" else a
        mx_ = expr(o.get("MaxNumber"), env)
        if mx_: e2.param_ += f"#{int(mx_)}"
        c2 = cs + ([pred(o["Predicate"])] if o.get("Predicate") and not IGNORE.search(pred(o["Predicate"])) else [])
        for k in ("TaskList", "SuccessTaskList", "FailedTaskList", "NoTargetTaskList"):
            if k in o and k != "NoTargetTaskList" and k != "FailedTaskList": marche(o[k], e2, c2, sortie, cible, vus, meta)
        return
    if n in NON_LUES: AUTRES.add(n)
    if n in CHOIX: cs = cs + [n]
    if n == "AddModifier":
        m = nom(o.get("ModifierName")); d = MODS.get(m)
        if d is None and not re.search("Effect|Camera|HUD|HPBar|MuteHitFly|APShow|BGM", str(m)): AUTRES.add(m) # définition introuvable : jamais « exact »
        if d is not None and m not in vus:
            if m not in COMMUNS and actif(m) and not re.search("STAT_(DOT|CTRL_Frozen|Confine|Entangle)", ",".join(map(str, d.get("BehaviorFlagList") or []))): AUTRES.add(m) # DoT et contrôles : champ « malus »
            dv = o.get("DynamicValues") or {}; dv = dv.get("Floats") or dv
            loc = {str(HACHE(k)): expr(v, env) for k, v in dv.items() if isinstance(v, (dict, int, float))}
            e2 = env.avec({k: v for k, v in loc.items() if v is not None})
            tours = expr(o.get("LifeTime"), env) if o.get("LifeTime") else expr(d.get("LifeTime"), env) if d.get("LifeTime") else None
            mx = expr(d.get("MaxLayer"), env) if d.get("MaxLayer") else None
            # un cumul = une couche : valeur d'une couche
            e2.loc.setdefault(str(HACHE("_Layer")), 1); e2.loc.setdefault(str(HACHE("ModifierLayers")), 1); e2.loc.setdefault(str(HACHE("MDF_Layer")), 1)
            mt = {"mod": m, "tours": tours, "debut": True if tours and d.get("LifeStepMoment") == "ModifierPhase1End" else None, "chance": expr(o.get("Chance"), env), "max": mx if mx and mx > 1 else None,
                  "drap": ",".join(x for x in d.get("BehaviorFlagList") or [] if str(x).startswith(("STAT_", "Disable"))) or None}
            avant = len(sortie)
            for cb in d.get("_CallbackList") or []:
                if cb.get("Event") in ("OnCreate", "OnStack", "OnStart"): marche(cb.get("CallbackConfig"), e2, cs, sortie, ou(), vus | {m}, mt)
            if len(sortie) == avant and mt["drap"]: # drapeau seul (Peur, Fureur…)
                r = {"op": "etat", "sur": ou(), **{a: b for a, b in mt.items() if b is not None}}
                if cs: r["si"] = list(dict.fromkeys(cs))
                if r not in sortie: sortie.append(r)
        return
    if n == "DamageByAttackProperty":
        a = o.get("AttackProperty") or {}; sp = expr(a.get("HitSplitRatio"), env); al = alias(o)
        DGT.append((env.param_ if al == "ParamEntity" and env.param_ else al, expr(a.get("DamagePercentage"), env), 1 if sp is None else sp,
                    bool(a.get("FormulaType") or a.get("FinalFormulaType") or a.get("DamageValue")), bool(cs) or bool(vus)))
    if n == "SetDynamicValue" and nom(o.get("DynamicKey")):
        v = expr(o.get("Value"), env)
        if v is not None: env.loc[str(HACHE(nom(o["DynamicKey"])))] = v
    if n == "StackProperty":
        k, v = stat(o, env, meta)
        pousse(op="stat", sur=ou(), prop=k, v=v)
    elif n == "HealHP":
        d = o.get("HealData") or o
        pousse(op="soin", sur=ou(), pct=expr(d.get("HealPercentage") or d.get("Percentage"), env), fixe=expr(d.get("HealValue"), env), base=d.get("FormulaType"))
    elif n in ("ModifyActionDelay", "SetActionDelay"):
        pousse(op="action", sur=ou(), v=expr(o.get("AddNormalizedValue", o.get("NormalizedValue", o.get("Value"))), env), fixe=True if n[0] == "S" else None)
    elif n == "ModifySPNew":
        pousse(op="energie", sur=ou(), **{a.lower(): expr(o.get(a), env) for a in ("AddValue", "AddRatio", "AddMaxSPRatio", "FixedAddValue", "FixedAddMaxSPRatio", "SetValue")})
    elif n == "ModifyTeamBoostPoint": pousse(op="pc", v=expr(o.get("ModifyValue"), env))
    elif n == "DispelStatus": pousse(op="dissipe", sur=ou(), quoi=str(o.get("DispelType") or o.get("BuffType") or ""), nb=expr(o.get("DispelCount") or o.get("Count"), env), drap=",".join(map(str, o.get("BehaviorFlagList") or [])) or None)
    elif n in ("DamageStance", "ResetStance"): pousse(op="robustesse", sur=(o.get("DefenderTargetType") or {}).get("Alias") if n[0] == "D" else ou(), v=expr(o.get("StanceValue") or o.get("ConstantValue"), env), plein=True if n[0] == "R" else None)
    elif n == "SummonMonster": pousse(op="invoque", nb=len(o.get("SummonMonsterDataList") or o.get("MonsterDataList") or [1]))
    for k, v in o.items():
        if k in ("ModifierName", "Predicate", "Modifiers", "_CallbackList", "DynamicValues"): continue
        c = cs
        if k in ("SuccessTaskList", "FailedTaskList") and o.get("Predicate"):
            st = statique(o["Predicate"], env)
            if st is not None:
                if st == (k == "SuccessTaskList"): marche(v, env, cs, sortie, cible, vus, meta)
                continue
            x = pred(o["Predicate"])
            if not IGNORE.search(x): c = cs + [x if k == "SuccessTaskList" else "non(" + x + ")"]
        marche(v, env, c, sortie, cible, vus, meta)
def capacite(noms, env):
    s = []
    for a in noms:
        ab = ABI.get(a)
        if ab and "Camera" not in a: marche({k: v for k, v in ab.items() if k != "Modifiers"}, env, [], s)
    return s
AMI = re.compile("Team|Friend|Dark|Summon|Caster")
def garde(l, vise):
    """Ce que le moteur utilise : sans les états (champ « malus »), les invocations (texte) ni le mode Guerre monétaire."""
    r = []
    for x in l:
        if x["op"] in ("etat", "invoque") or "GridFight" in str(x.get("sur")): continue
        if re.search("STAT_(CTRL|DOT|Confine|Entangle)", x.get("drap") or "") and not x.get("prop", "").endswith("ResistanceDelta"): continue
        y = {k: v for k, v in x.items() if k != "drap"}
        if str(y.get("sur")).startswith("AbilityTarget") and AMI.search(vise or ""): y["sur"] = y["sur"].replace("AbilityTarget", "Allie")
        if y not in r: r.append(y)
    return r
NOM_RES = {"Physical": "physique", "Fire": "feu", "Ice": "glace", "Thunder": "foudre", "Wind": "vent", "Quantum": "quantique", "Imaginary": "imaginaire"}
def branche_res(l, texte):
    """RÉS choisie par un SwitchCase sur l'identité du monstre : la branche est celle que nomme le texte de sa capacité."""
    m = re.search(r"RÉS (?:au |à la |à |aux )?(?:types? |DGT )?(physique|feu|glace|foudre|vent|quantique|imaginaire)", texte)
    r = []
    for x in l:
        el = re.fullmatch(r"(\w+)ResistanceDelta", x.get("prop") or "")
        if el and m and x.get("si") == ["SwitchCaseByDynamicValue"]:
            if NOM_RES.get(el.group(1)) != m.group(1): continue
            x = {k: v for k, v in x.items() if k != "si"}
        r.append(x)
    # même effet dans plusieurs branches du SwitchCase : il ne dépend pas de la branche
    cle = lambda x: json.dumps({k: v for k, v in x.items() if k not in ("mod", "si")}, sort_keys=True)
    ch = [cle(x) for x in r if x.get("si") == ["SwitchCaseByDynamicValue"]]; s = []
    for x in r:
        if x.get("si") == ["SwitchCaseByDynamicValue"] and ch.count(cle(x)) > 1:
            x = {k: v for k, v in x.items() if k != "si"}
            if cle(x) in [cle(y) for y in s]: continue
        s.append(x)
    return s
if __name__ == "__main__":
    B = json.load(open(f"{ICI}/data/modes/boss.json")); code = open(f"{ICI}/assets/js/domain/sim/battle.js").read()
    # capacités codées à la main dans le moteur : elles gardent leur propre code
    MAIN = {str(x) for v in E.values() if v["nom"] in B for x in v.get("competences", [])}
    MAIN |= {k for k, c in C.items() if (c["nom"] and c["nom"] in code) or k in code}
    for c in C.values(): c.pop("effets", None); c.pop("autres", None); c.pop("dgtLu", None)
    faits, vus = set(), set()
    for v in E.values():
        i = str(v["id"])
        if i in vus or i not in M: continue
        vus.add(i)
        c = lire(T[str(M[i]["MonsterTemplateID"])]["JsonConfig"].split("/")[-1])
        if not c: continue
        dyn = {k: (r["ReadInfo"].get("TriggerKey"), r["ReadInfo"].get("Index", 0)) for k, r in ((c.get("DynamicValues") or {}).get("Floats") or {}).items() if (r.get("ReadInfo") or {}).get("Type") == "SkillParam"}
        comp = {C[str(x)]["cle"]: C[str(x)] for x in v.get("competences", []) if str(x) in C}
        for s in c.get("SkillAbilityList") or []:
            cap = comp.get(s["Skill"])
            if not cap or str(cap["id"]) in faits: continue
            faits.add(str(cap["id"]))
            AUTRES.clear(); DGT.clear()
            l = capacite(s["AbilityList"], Env(dyn, comp, int(i)))
            vise = next(((x.get("TargetInfo") or {}).get("TargetType") for x in c.get("SkillList") or [] if x.get("Name") == s["Skill"]), "")
            if str(cap["id"]) not in MAIN: cap["effets"] = branche_res(garde(l, vise), cap.get("texte") or "")
            if str(cap["id"]) not in MAIN:
                cap["dgtLu"] = compare(cap)
                for x in l: # états que ni « malus » ni « effets » ne couvrent (Fureur, Sommeil, Provocation…)
                    if x["op"] == "etat" and re.search("STAT_(?!DOT|CTRL_Frozen|Confine|Entangle|CTRL(,|$))", x.get("drap") or "") and not re.search("STAT_(DOT|CTRL_Frozen|Confine|Entangle)", x["drap"]): AUTRES.add(x["mod"])
            if cap.get("corr"): AUTRES.discard("MMonster_AML_Minion02_01_RallyHP_Controller_V2") # Corrosion : champ « corr »
            if str(cap["id"]) not in MAIN and AUTRES: cap["autres"] = sorted(AUTRES)
    if "--essai" in sys.argv:
        json.dump({k: c.get("effets") for k, c in C.items() if k in faits}, open(os.path.join(CACHE, "effets.json"), "w"), ensure_ascii=False)
    else: open(pc, "w").write(json.dumps(C, ensure_ascii=False, separators=(",", ":")))
    print(len(faits), "capacités lues,", sum(bool(c.get("effets")) for c in C.values()), "avec effets")
