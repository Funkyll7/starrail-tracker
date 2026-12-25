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
    def __init__(s, dyn, comp, id=0): s.dyn, s.comp, s.loc, s.id, s.param_, s.reparti, s.conds, s.nc = dyn, comp, {}, id, None, False, (), 0; s.vars, s.mods = set(), set()
    def param(s, k, i):
        p = s.comp.get(k, {}).get("params", []); return p[i] if i < len(p) else 0
    def avec(s, d):
        e = Env(s.dyn, s.comp, s.id); e.loc = {**s.loc, **d}; e.vars, e.mods = s.vars, s.mods; e.param_ = s.param_; e.reparti = s.reparti; e.conds = s.conds; e.nc = s.nc; return e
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
            if hs[op[i + 1]] == -1226284721: pile.append("ent"); i += 2; continue # fonction « partie entière »
            x = env.var(hs[op[i + 1]]); pile.append(x); i += 2
            if x is None: return None
        elif o in (2, 3, 4, 5):
            if len(pile) < 2: return None
            b, a = pile.pop(), pile.pop()
            pile.append(a + b if o == 2 else a - b if o == 3 else a * b if o == 4 else (a / b if b else 0)); i += 1
        elif o == 14 and pile: pile.append(-pile.pop()); i += 1
        elif o == 16 and op[i + 1] == 1 and len(pile) > 1 and pile[-2] == "ent": x = pile.pop(); pile[-1] = int(x // 1); i += 2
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
    if n == "ByCompareMonsterID" and ((p.get("TargetType") or {}).get("Alias") in ("Caster", "ModifierOwnerEntity", None)):
        mid = p.get("TargetMonsterID") or p.get("MonsterID")
        x = expr(mid or p.get("CompareValue") or p.get("ID"), env)
        if x is None: x = nom(mid)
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
def ou_simple(o, env):
    a = alias(o); return env.param_ if a == "ParamEntity" and env.param_ else "Caster" if a == "?" and not o.get("TargetType") else a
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
# Opérations aux noms brouillés dans les fichiers : décor, caméra, sons, bulles de texte. Toute autre bloque « exact ».
DECOR = {"PBEMMHIOJBO", "EONGCCMIMIJ", "EPJLDNFONEE", "BENHFIGIMGL", "FFHMNHPIJNH", "OPBLGCPAKKI", "LHOKPKHEBIK", "CLMMOEFOCNP", "MBFDBNPKBBM", "FKNPFPOFKPI", "ACNFHAKPMIK",
         "MHJOIIOMENF", "GIFBHKAGPEG", "MOPOKJECALI", "EOCFKGFAPHJ", "OCGIILEOOKF", "BMLOBBDPFCO"}
CHOIX = {"SwitchCaseByDynamicValue", "SwitchCase", "RandomConfig"} # une seule branche est jouée
def coups_par_cible(l):
    """[coups sur la cible principale, coups sur un voisin ou sur chaque cible d'une attaque de zone], coups sous condition exclus (OnAfterBeingHit)."""
    pr = sum(1 for x in l if not x[4] and str(x[0]).split(".")[0] in ("AbilityTargetEntity", "AllEnemy", "AllLightTeam", "AbilityTargetList", "AbilityTargetEntityList"))
    au = sum(1 for x in l if not x[4] and str(x[0]).split(".")[0] in ("AbilityTargetAdjoinEntity", "AllEnemy", "AllLightTeam", "AbilityTargetList", "AbilityTargetEntityList"))
    return [max(1, pr), max(1, au)]
def entiers():
    """HitSplitRatio découpe UN coup ; quand l'animation répète la frappe (total lu < 1), le coup entier est joué."""
    s = {}
    for x in DGT: s[(x[0], x[1])] = s.get((x[0], x[1]), 0) + x[2]
    for j, x in enumerate(DGT):
        if s[(x[0], x[1])] < .97 and not x[3] and x[1]: DGT[j] = (x[0], x[1], x[2] / s[(x[0], x[1])], x[3], x[4], x[5])
sans = lambda x, r: None if x[5] is None else x[5][:r] + x[5][r + 1:]  # conditions du coup, sans le test de rang r
simple = lambda i, j, r: [(x[:4], str(sans(x, r))) for x in DGT[i:j]]
MALUS_COMMUNS = {"MCommon_CTRL_Frozen": "gel", "MCommon_DOT_Poison": "faille", "MCommon_DOT_Electric": "choc", "MCommon_DOT_Burn": "brulure", "MCommon_DOT_Bleed": "saign", "MCommon_Confine": "empris"}
def atome(p, env):
    """Condition d'un coup, évaluable par le moteur (siDgt) : « type@cible », {"var", "op", "v"}, {"et"|"ou"|"non"} ; « ? » si le moteur ne sait pas."""
    if not isinstance(p, dict): return "?"
    n = genre(p); r = "?"; al = (p.get("TargetType") or {}).get("Alias")
    if al == "ParamEntity": ou_ = "cible"
    elif al in ("AbilityTargetEntity", "ProjectileHitEntity"): ou_ = "principale"
    else: ou_ = "lanceur" if al in (None, "Caster") else None
    if "PredicateList" in p:
        l = [atome(x, env) for x in p["PredicateList"]]
        if n == "ByAnd": l = [x for x in l if x != "vrai"]; r = "vrai" if not l else {"et": l}
        else: r = "vrai" if "vrai" in l else {"ou": l}
    elif n == "ByNot": r = {"non": atome(p.get("Predicate"), env)}
    elif n == "ByIsContainModifier" and ou_:
        m = str(nom(p.get("ModifierName")))
        if m in MALUS_COMMUNS and ou_ != "lanceur": r = MALUS_COMMUNS[m] + "@" + ou_
        elif ou_ == "lanceur" and m in env.mods: r = "mod:" + m
    elif n == "ByContainBehaviorFlag" and nom(p.get("Flag")) == "Shield" and ou_ in ("cible", "principale"): r = "bouclier@" + ou_
    elif n == "ByCompareHPRatio" and p.get("CompareType") == "Greater" and expr(p.get("CompareValue"), env) in (0, None): r = "vrai"
    elif n == "ByCompareDynamicValue" and ou_ == "lanceur" and nom(p.get("DynamicKey")) in env.vars and expr(p.get("CompareValue"), env) is not None:
        r = {"var": nom(p["DynamicKey"]), "op": p.get("CompareType") or "Equal", "v": expr(p["CompareValue"], env)}
    return {"non": r} if p.get("Inverse") else r
def inconnu(a):
    if isinstance(a, dict): return any(inconnu(x) for k in ("et", "ou") for x in a.get(k, [])) or "non" in a and inconnu(a["non"])
    return a == "?"
SUR = {"AbilityTargetEntity": "principale", "ProjectileHitEntity": "principale", "AbilityTargetAdjoinEntity": "voisins", "AbilityTargetAndAdjoinEntity": "touches", "AllEnemy": "tous", "AllLightTeam": "tous"}
def conditionnels(c):
    """Coups avec leur condition : [{sur, v, si}], ou None s'il reste un coup que le moteur ne saurait pas jouer."""
    if not DGT or re.search("Passive|SkillP", c["cle"]) or not any(x[5] for x in DGT): return None
    r = []
    for al, v, part, form, _, cs in DGT:
        if v is None or form or cs is None or al not in SUR or any(inconnu(x) for x in cs): return None
        si = [x for x in cs if x != "vrai"]
        d = next((y for y in r if y["sur"] == SUR[al] and y.get("si", []) == si), None)
        if d: d["v"] += v * part
        else: r.append({"sur": SUR[al], "v": v * part, **({"si": si} if si else {})})
    for y in r: y["v"] = round(y["v"], 3)
    for y in list(r): # mêmes DGT que le test soit vrai ou faux : pas de condition
        for j, k in enumerate(y.get("si", [])):
            z = next((z for z in r if z is not y and z["sur"] == y["sur"] and z["v"] == y["v"] and z.get("si") == y["si"][:j] + [{"non": k}] + y["si"][j + 1:]), None)
            if z:
                r.remove(z); y["si"] = y["si"][:j] + y["si"][j + 1:]
                if not y["si"]: del y["si"]
                break
    return r
HASARD = re.compile(r"(AllEnemy|AllLightTeam|TauntOrRandomEnemy)#1$")
def deriver(c):
    """(cible, mult, adj, coups) lus dans le fichier quand les coups sont sans ambiguïté, sinon None."""
    if not DGT or any(x[1] is None or x[3] or x[4] for x in DGT) or re.search("Passive|SkillP", c["cle"]): return None
    al = {x[0] for x in DGT}
    tot = lambda a: round(sum(x[1] * x[2] for x in DGT if x[0] in a), 3)
    if all(HASARD.match(a) for a in al):
        v = {round(x[1], 4) for x in DGT}; n = round(sum(x[2] for x in DGT))
        return ("aleatoire", v.pop(), None, n) if len(v) == 1 and n > 1 else None
    if al <= {"AbilityTargetEntity"}: return ("unique", tot(al), None, None)
    if al <= {"AllEnemy", "AllLightTeam"} and len(al) == 1: return ("tous", tot(al), None, None)
    if "AbilityTargetEntity" in al and al <= {"AbilityTargetEntity", "AbilityTargetAdjoinEntity"}: return ("diffusion", tot({"AbilityTargetEntity"}), tot({"AbilityTargetAdjoinEntity"}), None)
    return None
def relire(c):
    """Corrige cible et multiplicateurs d'après le fichier ; « avant » garde les valeurs d'origine (relecture possible)."""
    d = deriver(c)
    if not d or c["cible"] == "balayage" or not d[1]: return
    arr = lambda x: None if x is None else round(round(x / .05) * .05, 4) if abs(x / .05 - round(x / .05)) < .21 else round(x, 4) # parts 0,33 + 0,33 + 0,34 : arrondi
    k = ("cible", "mult", "adj", "coups"); n = {a: arr(b) if a in ("mult", "adj") else b for a, b in zip(k, d) if b is not None}
    c["avant"] = {a: c[a] for a in k if a in c}
    for a in k: c.pop(a, None)
    c.update(n)
def compare(c):
    """DGT du fichier face à ce que joue battle.js : « ok », « aucun » (ni l'un ni l'autre), sinon « ecart »."""
    p = c["params"] or [0]; frappe = bool(c["elem"] and p[0] > 0)
    if not DGT: return "ecart" if frappe else "aucun"
    if c.get("cible") == "aleatoire" and deriver(c): return "ok" if deriver(c)[3] == c.get("coups") and deriver(c)[1] == c.get("mult", p[0]) else "ecart"
    if any(x[1] is None or x[3] for x in DGT): return "ecart"
    D = [tuple(x[:5]) for x in DGT]
    if any(x[4] for x in D): # deux branches d'un même test avec les mêmes coups (cinématique, cible au milieu…) : une seule est jouée
        k = [x for x in D if x[4]]
        if any(k.count(x) % 2 for x in k) or re.search(r"\bfois\b", c.get("texte") or ""): return "ecart"
        D = [x for x in D if not x[4]] + [x for x in dict.fromkeys(k) for _ in range(k.count(x) // 2)]
    m = {}
    for al, v, sp, *_ in D: m[al] = m.get(al, 0) + v * sp
    if c["cible"] == "balayage": # trois cibles consécutives, même part chacune
        g = [m.get(x, 0) for x in ("AbilityTargetLeftEntity", "AbilityTargetEntity", "AbilityTargetRightEntity")]
        return "ok" if len(m) == 3 and all(abs(x - p[0]) < .01 for x in g) else "ecart"
    t = {"autre": ("AbilityTargetEntity",), "tous": ("AllEnemy", "AllLightTeam", "AllEnemyWithUnSelectable"), "unique": ("AbilityTargetEntity",), "diffusion": ("AbilityTargetEntity",)}.get(c["cible"])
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
    n = genre(o); deb = None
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
        if o.get("Predicate"): e2.conds += (atome(o["Predicate"], e2),)
        c2 = cs + ([pred(o["Predicate"])] if o.get("Predicate") and not IGNORE.search(pred(o["Predicate"])) else [])
        for k in ("TaskList", "SuccessTaskList", "FailedTaskList", "NoTargetTaskList"):
            if k in o and k != "NoTargetTaskList" and k != "FailedTaskList": marche(o[k], e2, c2, sortie, cible, vus, meta)
        return
    if n in ("ForceKill", "SetDieImmediately", "EscapeFromBattle") and ou_simple(o, env) in ("Caster", "CasterSummonedMinions"):
        pousse(op="meurt", sur=ou_simple(o, env)); return
    if n == "LoseHPByRatio" and ou_simple(o, env) == "Caster" and expr(o.get("Ratio"), env) is not None:
        pousse(op="perte", sur="Caster", pct=expr(o["Ratio"], env), base=o.get("RatioType"), plancher=expr(o.get("Floor"), env)); return
    if n == "ModifyCurrentSkillDelayCost" and expr(o.get("NormalizedValue"), env) is not None:
        pousse(op="action", sur="Caster", v=expr(o["NormalizedValue"], env), fixe=True if o.get("ModifyFunction") == "Set" else None); return
    if n == "FireWaveProjectile" and not isinstance(o.get("_vu"), bool): # PerProjectileDamage : une fois par projectile (Bombardement efficace : 12 × 20 %)
        i = len(DGT); marche({**o, "_vu": True}, env, cs, sortie, cible, vus, meta)
        k = expr(o.get("Count"), env) or o.get("Count") or 1
        DGT.extend(DGT[i:] * (int(k) - 1)); return
    if re.match(r"(Condition)?Loop", n or "") and not (isinstance(o.get("_vu"), bool)):
        i = len(DGT); marche({**o, "_vu": True}, env, cs, sortie, cible, vus, meta)
        k = expr(o.get("MaxLoopCount"), env) if n.startswith("LoopExecute") else None
        for j in range(i, len(DGT)): DGT[j] = (*DGT[j][:2], DGT[j][2] * (k or 1), DGT[j][3], DGT[j][4] or not k, DGT[j][5] if k else None) # frappes répétées ; nombre inconnu : « ecart »
        return
    if n == "JDOLDFECMPL": # points de Panache (variables nommées d'après les textes « accorde du Panache »)
        v = expr(o.get("AJHHCOHFIFA"), env)
        if o.get("FKCKKFALPBK") == "EGFCFCBHJJP" and v is not None: pousse(op="panache", sur="AllEnemy", v=v)
        else: AUTRES.add(n)
        return
    if n in NON_LUES or re.fullmatch(r"[A-Z]{11}", n or "") and n not in DECOR: AUTRES.add(n)
    if n in CHOIX: cs = cs + [n]
    if n == "AddModifier":
        m = nom(o.get("ModifierName")); d = MODS.get(m)
        if m in ("MCommon_CTRL_Sleep", "Monster_W1_Mecha03_01_Frozen"): d = None # Congélation (« congelation ») et Rêve étrange : défini dans l'Ability de Dimanche ; lu par extraire_malus.py (« reve »)
        elif d is None and not re.search("Effect|Camera|HUD|HPBar|MuteHitFly|APShow|BGM", str(m)): AUTRES.add(m) # définition introuvable : jamais « exact »
        if d is not None and m not in vus:
            if m not in COMMUNS and actif(m) and not re.search("STAT_(DOT|CTRL_Frozen|CTRL_Sleep|Crazy|Confine|Entangle)", ",".join(map(str, d.get("BehaviorFlagList") or []))): AUTRES.add(m) # DoT et contrôles : champ « malus »
            dv = o.get("DynamicValues") or {}; dv = dv.get("Floats") or dv
            loc = {str(HACHE(k)): expr(v, env) for k, v in dv.items() if isinstance(v, (dict, int, float))}
            e2 = env.avec({k: v for k, v in loc.items() if v is not None})
            tours = expr(o.get("LifeTime"), env) if o.get("LifeTime") else expr(d.get("LifeTime"), env) if d.get("LifeTime") else None
            mx = expr(o.get("MaxLayer") or d.get("MaxLayer"), env) if o.get("MaxLayer") or d.get("MaxLayer") else None # AddModifier passe avant la définition
            # un cumul = une couche : valeur d'une couche
            e2.loc.setdefault(str(HACHE("_Layer")), 1); e2.loc.setdefault(str(HACHE("ModifierLayers")), 1); e2.loc.setdefault(str(HACHE("MDF_Layer")), 1)
            mt = {"mod": m, "tours": tours, "debut": True if tours and d.get("LifeStepMoment") == "ModifierPhase1End" else None, "chance": expr(o.get("Chance"), env), "max": mx if mx and mx > 1 else None,
                  "drap": ",".join(x for x in d.get("BehaviorFlagList") or [] if str(x).startswith(("STAT_", "Disable"))) or None}
            e2.nc = len(cs) # les conditions de la pose valent pour tout le modificateur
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
                    bool(a.get("FormulaType") or a.get("FinalFormulaType") or a.get("DamageValue")), bool(cs) or bool(vus), None if vus else env.conds))
    if n == "SetDynamicValueByModifierValue" and o.get("ValueType") == "Layer" and nom(o.get("DynamicKey")):
        env.loc[str(HACHE(nom(o["DynamicKey"])))] = expr(o.get("Multiplier"), env) or 1 # un cumul = une couche
    if n == "SetDynamicValue" and nom(o.get("DynamicKey")):
        v = None if len(cs) > env.nc and not env.reparti else expr(o.get("Value"), env) # sous condition : valeur inconnue (« répartis » : le moteur divise lui-même)
        if v is not None or cs: env.loc[str(HACHE(nom(o["DynamicKey"])))] = v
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
            if not IGNORE.search(x):
                c = cs + [x if k == "SuccessTaskList" else "non(" + x + ")"]; at = atome(o["Predicate"], env)
                av, env.conds = env.conds, env.conds + (at if k == "SuccessTaskList" else {"non": at},); i = len(DGT)
                marche(v, env, c, sortie, cible, vus, meta); env.conds = av
                # test sans effet sur les DGT (cinématique, plan de caméra) : les deux branches ont les mêmes coups, une seule est gardée
                if k == "SuccessTaskList": deb = i, len(DGT)
                elif inconnu(at) and deb and DGT[deb[0]:deb[1]] and simple(deb[0], deb[1], len(av)) == simple(i, len(DGT), len(av)):
                    DGT[deb[0]:] = [(*x[:4], bool(sans(x, len(av))) or bool(vus), sans(x, len(av))) for x in DGT[deb[0]:deb[1]]]
                continue
        marche(v, env, c, sortie, cible, vus, meta)
def lancees(entree):
    """Capacités jouées par le lancer lui-même (TriggerAbility en chaîne) : les versions « Insert » sont d'autres lancers."""
    vu, pile = set(), [entree]
    def f(o):
        if isinstance(o, dict):
            if genre(o) == "TriggerAbility": pile.append(nom(o.get("AbilityName")))
            for x in o.values(): f(x)
        elif isinstance(o, list): [f(x) for x in o]
    while pile:
        n = pile.pop()
        if n in ABI and n not in vu: vu.add(n); f(ABI[n])
    return vu
def capacite(noms, env, entree=None):
    s = []; direct = lancees(entree); blocs = []
    for a in noms:
        ab = ABI.get(a); n = len(DGT)
        if ab and "Camera" not in a: marche({k: v for k, v in ab.items() if k != "Modifiers"}, env, [], s)
        tot = {}
        for x in DGT[n:]: tot[(x[0], x[1], x[3])] = round(tot.get((x[0], x[1], x[3]), 0) + x[2], 2)
        if direct and a not in direct or tot and tot in blocs: del DGT[n:] # effets gardés ; coups d'un autre lancer, ou de l'autre branche (cible avec ou sans bouclier), écartés
        blocs.append(tot)
    return s
AMI = re.compile("Team|Friend|Dark|Summon|Caster")
def garde(l, vise):
    """Ce que le moteur utilise : sans les états (champ « malus »), les invocations (texte) ni le mode Guerre monétaire."""
    r = []
    for x in l:
        if x["op"] in ("etat", "invoque") or "GridFight" in str(x.get("sur")): continue
        if re.search("STAT_(CTRL|DOT|Confine|Entangle)", x.get("drap") or "") and not x.get("prop", "").endswith("ResistanceDelta"): continue
        y = {k: v for k, v in x.items() if k != "drap"}
        if y.get("sur") == "AbilityTargetEntity" and vise == "Caster": y["sur"] = "Caster" # capacité lancée sur soi
        elif str(y.get("sur")).startswith("AbilityTarget") and AMI.search(vise or ""): y["sur"] = y["sur"].replace("AbilityTarget", "Allie")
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
def cites(o, r):
    if isinstance(o, dict): [cites(x, r) for x in o.values()]
    elif isinstance(o, list): [cites(x, r) for x in o]
    elif isinstance(o, str) and (o in ABI or o in MODS): r.add(o)
    return r
def atteintes(liste, entree):
    """Capacités de AbilityList vraiment lancées depuis EntryAbility : une config IF liste aussi les versions de base, jamais jouées."""
    if entree not in ABI: return liste
    vu, pile = set(), [entree]
    while pile:
        n = pile.pop()
        if n in vu: continue
        vu.add(n); pile += list(cites(ABI.get(n) or MODS.get(n), set()))
    base = lambda n: re.sub(r"_(IF|RL|RS|LL|RLElite|RLBoss|FateRin|FantasticStory|Weekly)(?=_|$)", "", n)
    jouees = {base(n) for n in liste if n in vu}
    return [n for n in liste if n in vu or base(n) not in jouees]
if __name__ == "__main__":
    B = json.load(open(f"{ICI}/data/modes/boss.json")); code = open(f"{ICI}/assets/js/domain/sim/battle.js").read()
    # capacités codées à la main dans le moteur : elles gardent leur propre code
    MAIN = {str(x) for v in E.values() if v["nom"] in B for x in v.get("competences", [])}
    MAIN |= {k for k, c in C.items() if (c["nom"] and c["nom"] in code) or k in code}
    # … sauf celles dont le code à la main ne joue pas les effets (son nom n'y apparaît que pour l'ordre d'IA ou les DGT)
    LUS = {100202002, 202303005, 801221201, 801221401, 405301002, 502302001, 801202001, 503401004, 100401005, 501402004, 501402304}
    MAIN -= {str(x) for x in LUS}
    DGTS = {} # coups lus, par capacité (--comparer)
    LUES = {} # capacités codées à la main : lues pour comparaison (--comparer), jamais écrites
    for c in C.values(): # état d'origine avant relecture
        if "avant" in c:
            for a in ("cible", "mult", "adj", "coups"): c.pop(a, None)
            c.update(c.pop("avant"))
    for c in C.values(): c.pop("frappes", None); c.pop("cumul", None); c.pop("effets", None); c.pop("autres", None); c.pop("dgtLu", None)
    faits, vus = set(), set(); IA = json.load(open(f"{ICI}/data/modes/ia.json"))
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
            ent = next((x.get("EntryAbility") for x in c.get("SkillList") or [] if x.get("Name") == s["Skill"]), None)
            en = Env(dyn, comp, int(i)); en.reparti = bool(re.search("répartis", cap.get("texte") or ""))
            ia = IA.get(v.get("ia")) or {}; en.vars = set(ia.get("vars") or {}) - set(ia.get("etatsNonLus") or []) | ({"Phase_Flag"} if "Phase_Flag" in (ia.get("vars") or {}) else set())
            en.mods = {m for x in ia.get("etats") or [] for k in ("pose", "retire") for m in ([x[k]] if isinstance(x.get(k), str) else x.get(k) or [])}
            env2 = en.avec({})
            l = capacite(atteintes(s["AbilityList"], ent), en, ent)
            if not DGT: AUTRES.clear(); l = capacite(atteintes(s["AbilityList"], ent), env2) # coups lancés autrement que par TriggerAbility (Asat, phase 3)
            for x in l: # Poubelle vénérable : MDF_AttackAddRatioCurrent = paramètre × 2 par pose précédente
                if x.get("mod") == "Monster_W3_Junk_00_AttackAddRatio1": x["v"] = cap["params"][0]; x["double"] = True
            entiers()
            vise = next(((x.get("TargetInfo") or {}).get("TargetType") for x in c.get("SkillList") or [] if x.get("Name") == s["Skill"]), "")
            if str(cap["id"]) not in MAIN: cap["effets"] = branche_res(garde(l, vise), cap.get("texte") or "")
            if str(cap["id"]) not in MAIN:
                cap["dgtLu"] = compare(cap)
                if cap["dgtLu"] == "ecart":
                    relire(cap)
                    if "avant" in cap: cap["dgtLu"] = compare(cap)
                    f = conditionnels(cap) if cap["dgtLu"] == "ecart" else None
                    if f:
                        cap["frappes"] = f; cap["dgtLu"] = "ok"; t = {y["sur"] for y in f}
                        cap["avant"] = {"cible": cap["cible"]}; cap["cible"] = "tous" if "tous" in t else "diffusion" if t & {"voisins", "touches"} else "unique"
                for x in l: # états que ni « malus » ni « effets » ne couvrent (Fureur, Sommeil, Provocation…)
                    if x["op"] == "etat" and re.search("STAT_(?!DOT|CTRL_Frozen|CTRL_Sleep|Crazy|Confine|Entangle|CTRL(,|$))", x.get("drap") or "") and not re.search("STAT_(DOT|CTRL_Frozen|CTRL_Sleep|Crazy|Confine|Entangle)", x["drap"]): AUTRES.add(x["mod"])
            if s["AbilityList"] and any(x == "Monster_W3_Dinosaur_01_Skill07_Phase02" for x in s["AbilityList"]) and i[:7] != "3013013": # nombre de frappes = paramètre + cumuls de Brasier obscur
                cap.setdefault("avant", {"cible": cap["cible"]}); cap["cible"] = "aleatoire"; cap["cumul"] = True; cap["dgtLu"] = "ok"
            if cap.get("corr"): AUTRES.discard("MMonster_AML_Minion02_01_RallyHP_Controller_V2") # Corrosion : champ « corr »
            DGTS[str(cap["id"])] = [list(x[:5]) for x in DGT]
            cap.pop("nh", None); nh = coups_par_cible(DGT)
            if nh != [1, 1]: cap["nh"] = nh # coups par cible
            if str(cap["id"]) in MAIN: LUES[str(cap["id"])] = {"effets": branche_res(garde(l, vise), cap.get("texte") or ""), "etats": sorted({x["mod"] for x in l if x["op"] == "etat" and x.get("mod")}), "autres": sorted(AUTRES), "dgtLu": compare(cap), "dgt": [str(x) for x in DGT]}
            if str(cap["id"]) not in MAIN and AUTRES: cap["autres"] = sorted(AUTRES)
    if "--comparer" in sys.argv: json.dump(DGTS, open(os.path.join(CACHE, "dgts.json"), "w"), ensure_ascii=False)
    if "--comparer" in sys.argv: json.dump(LUES, open(os.path.join(CACHE, "main.json"), "w"), ensure_ascii=False)
    if "--essai" in sys.argv:
        json.dump({k: c.get("effets") for k, c in C.items() if k in faits}, open(os.path.join(CACHE, "effets.json"), "w"), ensure_ascii=False)
    else: open(pc, "w").write(json.dumps(C, ensure_ascii=False, separators=(",", ":")))
    print(len(faits), "capacités lues,", sum(bool(c.get("effets")) for c in C.values()), "avec effets")
