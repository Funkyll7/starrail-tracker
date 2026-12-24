#!/usr/bin/env python3
"""Malus infligés par les capacités ennemies, lus dans Config/ConfigAbility (AddModifier) → champ « malus » de
data/modes/capacites.json. Chaque valeur est reliée à son paramètre par ConfigCharacter/Monster/* (ReadInfo SkillParam :
TriggerKey + Index), donc jamais devinée d'après l'ordre des paramètres.

  « malus »: [{ type, chance, tours, v, sur, si?, max?, plaf?, retard?, vit? }]
     v      multiplicateur d'ATQ par tour (saignement : part des PV max, plafonnée à `plaf` × ATQ)
     sur    « principale », « voisins » ou « touches » (toutes les cibles touchées)
     si     condition du fichier (« choc », « pasEmpris », « sansBouclier », « mod:<modificateur> », « jamais »)
     max    cumuls maximum du modificateur
     choix  un seul des malus marqués est posé, tiré au hasard (RandomConfig)

usage : python3 tools/extraire_malus.py <dossier de cache>     (télécharge les fichiers manquants)
"""
import base64, concurrent.futures as cf, json, os, re, sys, urllib.request
ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = sys.argv[1]
B = "https://raw.githubusercontent.com/DimbreathBot/TurnBasedGameData/HEAD/"
ABI = "Config/ConfigAbility/Monster/"

def get(path):
    f = os.path.join(CACHE, path.split("/")[-1])
    if not os.path.exists(f) or os.path.getsize(f) < 20:
        try:
            with open(f, "wb") as o: o.write(urllib.request.urlopen(B + path, timeout=60).read())
        except Exception: open(f, "w").write("null")
    try: return json.load(open(f))
    except Exception: return None

# motif du modificateur → (type, clé de v, cumuls max)
TYPES = [
    (r"^Monster_W1_Mecha03_01_Frozen$", "congelation", "MDF_SpeedAddedDelta_PerLayer", 5),
    (r"^MCommon_CTRL_Sleep$", "reve", "MDF_HealPercentage", 1),
    (r"^MCommon_CTRL_Crazy$", "indignation", None, 1),
    (r"^MCommon_CTRL_Frozen$", "gel", "Modifier_Frozen_DamagePercentage", 1),
    (r"ConfineAndEntangle$", "fusion", "Modifier_Entangle_DamagePercentage", 1),
    (r"^MCommon_Confine$", "empris", None, 1),
    (r"^MCommon_Entangle$", "entrave", "Modifier_Entangle_DamagePercentage", 1),
    (r"^W1_Mecha02_ThunderDOT$", "saign", "Modifier_Bleed_DamagePercentage", 5),
    (r"_DOT_Poison$|_\d\d_Poison$", "faille", "Modifier_Poison_DamagePercentage", 5),
    (r"^MCommon_DOT_Tear$", "saign", "Modifier_Tear_DamageRatio", 1),
    (r"^MMonster_XP_Elite01_00_Burn$", "brulure", "MDF_DamagePercentage_Layer", 1),
    (r"_DOT_Burn$|_\d\d_Burn$", "brulure", "Modifier_Burn_DamagePercentage", 1),
    (r"_DOT_Electric$|_\d\d_Electric$", "choc", "Modifier_Electric_DamagePercentage", 1),
]
# Boss dont la capacité est déjà rejouée à la main dans battle.js : on n'écrit pas le champ.
MANUEL = {"4044010", "4044012", "4014020", "4014030", "8034010", "401401"}

def condition(conds):
    """Condition utile pour le simulateur (None = toujours)."""
    for c in conds:
        non = c.startswith("NON ")
        m = re.search(r"ByIsContainModifier:([A-Za-z0-9_]+)(/True)?", c)
        if m:
            n = m.group(1); non = non != bool(m.group(2))
            if n == "MCommon_Confine": return "pasEmpris" if non else "empris"
            if "MoreTarget" in n and not non: return "jamais"
            if "MoreTarget" in n: continue
            if n == "MCommon_CTRL_Frozen": return "gel"
            if n == "MCommon_DOT_Electric": return "choc"
            if n in ("MCommon_DOT_Poison", "MMonster_AML_Elite01_01_DOTAim"): return "faille"
            if "Skill02_Target" in n or "Skill07_Mark" in n: continue  # marque de visée de l'attaque elle-même
            return ("non:" if non else "mod:") + n
        if "Flag:Shield" in c or "BehaviorFlag:Shield" in c: return "sansBouclier" if non else "bouclier"
        if "Phase_Flag" in c: return "var:Phase_Flag=2"
    return None

def lire(path):
    c = get(path)
    if not c: return path, None
    dyn = {}
    for h, r in ((c.get("DynamicValues") or {}).get("Floats") or {}).items():
        ri = r.get("ReadInfo") or {}
        if ri.get("Type") == "SkillParam": dyn[h] = [ri.get("TriggerKey"), ri.get("Index", 0)]
    def expr(v):
        if v is None or isinstance(v, (int, float)): return v
        if "FixedValue" in v:
            x = v["FixedValue"]; return x.get("Value") if isinstance(x, dict) else x
        if "Value" in v and not v.get("IsDynamic"): return v["Value"]
        p = v.get("PostfixExpr")
        if not p: return None
        op = list(base64.b64decode(p["OpCodes"])) if isinstance(p.get("OpCodes"), str) else p.get("OpCodes")
        l = [dyn.get(str(x), 0) for x in p.get("DynamicHashes", [])]  # variable sans source : 0 (valeur initiale du jeu)
        if op == [1, 0, 17]: return l[0]
        if op == [1, 0, 1, 1, 4, 17]: return ["*", l[0], l[1]]
        return None
    noms = set()
    def nm(o):
        if isinstance(o, dict): [nm(x) for x in o.values()]
        elif isinstance(o, list): [nm(x) for x in o]
        elif isinstance(o, str) and "/" not in o: noms.add(o)
    nm({k: v for k, v in c.items() if k in ("SkillAbilityList", "AbilityList", "SkillList")})
    vm, suf = path.rsplit("_Config", 1)[0].split("/")[-1], path.rsplit("_Config", 1)[1].replace(".json", "")
    bases = [vm] + [m.group(1) for x in sorted(noms) if (m := re.match(r"(Monster_[A-Za-z0-9]+_[A-Za-z0-9]+?_\d\d(?:_Part\d)?)", x))]
    par = {}
    for x in dict.fromkeys(bases):
        for sf in dict.fromkeys([suf, "", "_IF", "_RL", "_IF_02", "_IF_03", "_IF02", "_IF03", "_RLElite", "_RLBoss", "*IF", "*RL"]):
            f = f"{x}_{sf[1:]}_Ability.json" if sf[:1] == "*" else f"{x}_Ability{sf}.json"
            for a in (get(ABI + f) or {}).get("AbilityList", []): par.setdefault(a.get("Name"), a)
    if not par: return path, None
    out = []
    def pred(p):
        if not isinstance(p, dict): return ""
        n = p.get("$type", "").split(".")[-1]
        if "PredicateList" in p: return n + "(" + ",".join(pred(x) for x in p["PredicateList"]) + ")"
        ex = [str(p[a].get("Value", "") if isinstance(p[a], dict) else p[a]) for a in ("ModifierName", "DynamicKey", "Flag", "Inverse") if p.get(a) is not None]
        return n + ":" + "/".join(ex)
    def marche(o, nom, conds, abi="", fois=1, nb=None):
        if isinstance(o, list):
            for x in o: marche(x, nom, conds, abi, fois, nb)
        if not isinstance(o, dict): return
        if o.get("$type", "").endswith(".AddModifier"):
            n = o.get("ModifierName"); n = (n.get("Value") if isinstance(n, dict) else n) or ""
            t = next((t for t in TYPES if re.search(t[0], n)), None)
            if t and o.get("Chance") is not None:
                dv = o.get("DynamicValues") or {}; dv = dv.get("Floats") or dv
                d = {k: expr(v) for k, v in dv.items() if isinstance(v, (dict, int, float))}
                out.append({"cle": nom, "type": t[1], "chance": expr(o["Chance"]), "tours": expr(o.get("LifeTime")), "v": d.get(t[2]) if t[2] else None, "max": t[3], "aj": expr(o["LayerAddWhenStack"]) if o.get("LayerAddWhenStack") else None, "mx": expr(o["MaxLayer"]) if o.get("MaxLayer") else None,
                    "plaf": d.get("Modifier_Tear_MaxPercentage"), "retard": d.get("MDF_ActionDelayRatio"), "vit": d.get("MDF_SpeedDownRatio"), "subis": d.get("MDF_AllDamageAddedRatio"), "resGlace": d.get("MDF_IceResistanceRatio_PerLayer"),
                    "sur": {"AbilityTargetEntity": "principale", "AbilityTargetAdjoinEntity": "voisins"}.get((o.get("TargetType") or {}).get("Alias"), "touches"), "conds": conds, "abi": abi, "fois": fois, "nb": nb if (o.get("TargetType") or {}).get("Alias") == "ParamEntity" else None})
        pr = pred(o["Predicate"]) if o.get("Predicate") else None
        if o.get("$type", "").endswith(".RandomConfig"): conds = conds + ["CHOIX"] # RandomConfig : une seule branche est jouée
        if o.get("$type", "").startswith("RPG.GameCore.LoopExecute"): k = expr(o.get("MaxLoopCount")); fois *= int(k) if isinstance(k, (int, float)) and k > 1 else 1
        if o.get("$type", "").endswith(".Retarget"): # cibles tirées dans l'équipe : au plus MaxNumber
            k = expr(o.get("MaxNumber")); nb = int(k) if isinstance(k, (int, float)) and k > 0 and re.match("AllEnemy|AllLightTeam", (o.get("TargetType") or {}).get("Alias", "")) else None
        for k, v in o.items():
            marche(v, nom, conds + [pr] if pr and k in ("SuccessTaskList", "TaskList") else conds + ["NON " + pr] if pr and k == "FailedTaskList" else conds, abi, fois, nb)
    for n, a in par.items():
        if n not in noms: continue
        m = re.search(r"_((?:SkillP|PassiveSkill|Skill)\d+)(?:_|$)", n)
        if m: marche(a, m.group(1), [], n)
    return path, out

T = {str(x["MonsterTemplateID"]): x for x in get("ExcelOutput/MonsterTemplateConfig.json")}
M = {str(x["MonsterID"]): x for x in get("ExcelOutput/MonsterConfig.json")}
E = json.load(open(f"{ICI}/data/modes/ennemis.json"))
pc = f"{ICI}/data/modes/capacites.json"
brut = open(pc).read(); C = json.loads(brut)
ids = {str(v["id"]): v for v in E.values()}
chars = {i: T[str(M[i]["MonsterTemplateID"])]["JsonConfig"] for i in ids if i in M}
with cf.ThreadPoolExecutor(12) as ex: R = dict(ex.map(lire, sorted(set(chars.values()))))

pose, lus = {}, set()
for i, path in chars.items():
    if R.get(path) is None: continue
    comp = {C[str(x)]["cle"]: C[str(x)] for x in ids[i].get("competences", []) if str(x) in C and C[str(x)].get("cle")}
    def val(x):
        if isinstance(x, list) and x and x[0] == "*":
            a, b = val(x[1]), val(x[2]); return round(a * b, 4) if a and b else a or b or 0
        if isinstance(x, list): p = comp.get(x[0], {}).get("params", []); return p[x[1]] if x[1] < len(p) else 0
        return x
    for x in ids[i].get("competences", []):
        x = str(x); c = C.get(x)
        if not c or x in pose and pose[x]: continue
        l, jets = [], {}
        for m in R[path]:
            if m["cle"] != c.get("cle"): continue
            e = {k: val(m[k]) for k in ("chance", "tours", "v", "plaf", "retard", "vit", "subis", "resGlace")}
            if not e["chance"]: continue  # variable jamais remplie dans cette variante : l'effet n'est pas posé
            e = {"type": m["type"], **{k: v for k, v in e.items() if v}, "sur": m["sur"]}
            if m["max"] > 1:
                e["max"] = val(m["mx"]) or m["max"]
                if (val(m["aj"]) or 0) > 1: e["aj"] = val(m["aj"]) # LayerAddWhenStack : cumuls ajoutés par application
            if m.get("nb") and m["type"] == "gel" and c.get("cible") == "tous": # gel de quelques cibles tirées au hasard : 2 s'il reste plus de 2 alliés, sinon 1
                if any(x["type"] == "gel" for x in l): continue
                e["nb"] = m["nb"]
            si = condition([x for x in m["conds"] if x != "CHOIX"])
            if "CHOIX" in m["conds"]: e["choix"] = 1
            if si == "jamais": continue
            if si: e["si"] = si
            e.setdefault("tours", 99 if m["type"] == "congelation" else 1)
            # un jet par frappe : boucles et poses répétées d'une même capacité sur la cible principale, sans condition
            n = m["fois"] if m["sur"] != "touches" and not m["conds"] else 1
            deja = next((x for x in l if x == e), None)
            if deja is None: l.append(e); jets[id(e)] = [m["abi"], n, e]
            elif m["sur"] != "touches" and not m["conds"] and jets[id(deja)][0] == m["abi"]: jets[id(deja)][1] += n
        for _, n, e in jets.values():
            if n > 1: e["jets"] = n
        pose[x] = l; lus.add(x)
n = 0
for x, l in pose.items():
    C[x].pop("malus", None)
    if any(x.startswith(m) for m in MANUEL): continue
    if l: C[x]["malus"] = l; n += 1
    elif re.search(r"(appliquer|infliger|provoquer|geler)", C[x].get("texte") or ""): C[x]["malus"] = []  # lu : rien n'est posé
sep = (",", ":") if '","' in brut[:3000] or '":"' in brut[:3000] else (", ", ": ")
ind = 1 if brut.startswith("{\n ") else None
open(pc, "w").write(json.dumps(C, ensure_ascii=False, separators=sep if ind is None else None, indent=ind) + ("\n" if brut.endswith("\n") else ""))
print(n, "capacités avec malus ;", len(lus), "capacités lues ;", len(C), "au total")
