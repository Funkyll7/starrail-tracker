#!/usr/bin/env python3
"""Actions supplémentaires des ennemis (modificateur « OneMorePerTurn » du jeu) → champ « actions » de data/modes/ennemis.json.

Usage : python3 tools/extraire_actions.py <dossier>   (dossier plat : MonsterConfig.json, MonsterTemplateConfig.json,
        Config/ConfigCharacter/Monster/*.json et Config/ConfigAbility/Monster/*.json, copiés avec `git show HEAD:…`)

GlobalModifier_Common_Specific.json : OneMorePerTurn pose « OneMore » au début de chaque tour (OnPhase1), soit une action de plus.
Pour chaque monstre on suit les capacités passives posées au début du combat (OnStart / OnAdd, puis OnCreate / OnStack / OnEnterBattle des
modificateurs ajoutés au lanceur), en évaluant les conditions sur l'identifiant (ByCompareMonsterID / TemplateID), le type de mode et l'équipe.
Sortie : « actions » = 2 si l'action de plus existe dès le début ; « actionsPhase » = 2 si elle n'arrive qu'à la phase 2.
"""
import glob, json, os, re, sys

D = sys.argv[1]
ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, "..", "data", "modes")
lire = lambda f: json.load(open(f, encoding="utf-8"))
M = {m["MonsterID"]: m for m in lire(f"{D}/MonsterConfig.json")}
T = {t["MonsterTemplateID"]: t for t in lire(f"{D}/MonsterTemplateConfig.json")}

ABI, MOD, TPL = {}, {}, {}
for f in sorted(glob.glob(f"{D}/*Ability*.json")):
    d = lire(f)
    if not isinstance(d, dict):
        continue
    for a in d.get("AbilityList") or []:
        ABI.setdefault(a.get("Name"), a)
        MOD.update({k: v for k, v in (a.get("Modifiers") or {}).items() if k not in MOD})
    MOD.update({k: v for k, v in (d.get("GlobalModifiers") or {}).items() if k not in MOD})
    for t in d.get("TaskListTemplate") or []:
        TPL.setdefault(t.get("Name"), t)

val = lambda x: x.get("Value", x.get("FixedValue")) if isinstance(x, dict) else x
nom = lambda x: x.get("Value") if isinstance(x, dict) else x


def num(x):
    while isinstance(x, dict):
        x = x.get("FixedValue", x.get("Value"))
    return x


def pred(p, mid):
    """Vrai / faux si la condition ne dépend que de l'identifiant ; None sinon (inconnue)."""
    t = p.get("$type", "").split(".")[-1]
    inv = bool(p.get("Inverse"))
    r = None
    if t == "ByCompareMonsterID":
        r = num(p.get("TargetMonsterID")) == mid
    elif t == "ByCompareMonsterTemplateID":
        r = num(p.get("TargetMonsterTemplateID")) == M[mid]["MonsterTemplateID"]
    elif t == "ByCompareStageType":
        # modes de fin de jeu : les conditions du jeu les citent ensemble (Challenge, VerseSimulation…) ; « Challenge » sert de témoin
        r = p.get("CurrentStageType") == "Challenge"
    elif t == "ByTargetTeam":
        r = p.get("Team") == "TeamDark"
    elif t in ("ByAny", "ByAnd"):
        l = [pred(q, mid) for q in p.get("PredicateList") or []]
        if t == "ByAny":
            r = True if True in l else (None if None in l else False)
        else:
            r = False if False in l else (None if None in l else True)
    elif t == "ByNot":
        q = pred(p.get("Predicate") or {}, mid)
        r = None if q is None else not q
    return (not r) if (inv and r is not None) else r


def taches(l, mid, sur, vus, out):
    for x in l or []:
        if not isinstance(x, dict):
            continue
        t = x.get("$type", "").split(".")[-1]
        if t == "PredicateTaskList":
            r = pred(x.get("Predicate") or {}, mid)
            if r is not False:
                taches(x.get("SuccessTaskList"), mid, sur and r is True, vus, out)
            if r is not True:
                taches(x.get("FailedTaskList"), mid, sur and r is False, vus, out)
            continue
        if t in ("AddModifier", "RemoveModifier"):
            n = nom(x.get("ModifierName"))
            if n == "OneMorePerTurn":
                out.append((t[:3], sur))
            elif t == "AddModifier" and n in MOD and ("m", n) not in vus:
                vus.add(("m", n))
                for cb in MOD[n].get("_CallbackList") or []:
                    imm = cb.get("Event") in ("OnCreate", "OnStack", "OnEnterBattle", "OnBeforeEnterBattle")
                    taches(cb.get("CallbackConfig"), mid, sur and imm, vus, out)
            continue
        if t == "IncludeTaskListTemplate":
            n = nom(x.get("Name"))
            if n in TPL and ("t", n) not in vus:
                vus.add(("t", n))
                taches(TPL[n].get("TaskList"), mid, sur, vus, out)
            continue
        for k, v in x.items():
            if isinstance(v, list) and k.endswith("TaskList"):
                taches(v, mid, sur, vus, out)


INITIAL = re.compile(r"passive|initiate|skillp0", re.I)
PAS_INITIAL = re.compile(r"insert|phase0?\dtophase|changephase|phasechange|\dt\d", re.I)
res, absents, douteux = {}, [], []
for mid in sorted({e["id"] for e in lire(f"{SORTIE}/ennemis.json").values()}):
    if mid not in M:
        continue
    j = f"{D}/" + T[M[mid]["MonsterTemplateID"]]["JsonConfig"].split("/")[-1]
    if not os.path.exists(j):
        absents.append(mid)
        continue
    c = lire(j)
    l = []

    def chaines(x):
        if isinstance(x, dict):
            for v in x.values():
                chaines(v)
        elif isinstance(x, list):
            for v in x:
                chaines(v)
        elif isinstance(x, str) and x not in l and (x in ABI or INITIAL.search(x)):
            l.append(x)

    chaines([c.get("AbilityList"), c.get("SkillAbilityList"), c.get("SkillList")])
    o, manque = [], False
    for n in l:
        if n not in ABI:
            manque = manque or bool(INITIAL.search(n))
            continue
        ini = bool(INITIAL.search(n)) and not PAS_INITIAL.search(n)
        for k in ("OnAdd", "OnStart"):
            taches(ABI[n].get(k), mid, ini, set(), o)
    if any(t == "Add" and s for t, s in o):
        res[mid] = 2
    elif any(t == "Add" for t, s in o) or manque:
        douteux.append(mid)
f = f"{SORTIE}/ennemis.json"
brut = open(f, encoding="utf-8").read()
E = json.loads(brut)
# Action supplémentaire à partir d'une phase seulement (lu à la main dans la capacité de changement de phase).
PHASE = {
    "Monster_W5_Fallen_00_Config": 2,  # Yabuli : Monster_W5_Fallen_00_PassiveSkill_Insert (passage en phase 2)
    "Monster_W4_Hearse_00_Config": 2,  # Le Donateur : Monster_W4_Hearse_00_PassiveSkill_Insert
}
# Présente dès le début, mais posée par une aptitude passive au nom inattendu (lu à la main).
DEBUT = {
    "Monster_W1_CocoliaP1_00_Config",  # Cocolia : Boss_Cocolia_IceValue → Boss_Cocolia_IceValueManage (OnCreate)
    "Monster_W5_AsatPramad_00_Config",  # Asat Pramad : Monster_W5_AsatPramad_00_SkillP01, hors des étages 2344 à 2350 de l'histoire
}
for m in M:
    if T[M[m]["MonsterTemplateID"]]["JsonConfig"].split("/")[-1][:-5] in DEBUT:
        res[m] = 2
for e in E.values():
    if e["id"] not in M:  # monstre plus récent que ce MonsterConfig : valeur gardée
        continue
    e.pop("actions", None)
    e.pop("actionsPhase", None)
    if e["id"] in res:
        e["actions"] = 2
    elif e["id"] in M:
        ph = PHASE.get(T[M[e["id"]]["MonsterTemplateID"]]["JsonConfig"].split("/")[-1][:-5])
        if ph:
            e["actions"], e["actionsPhase"] = 2, ph
open(f, "w", encoding="utf-8").write(json.dumps(E, ensure_ascii=False, separators=(",", ":")) + brut[len(brut.rstrip("\n")):])
print(len(res), "monstres avec 2 actions par tour dès le début ; à lire à la main :", len(douteux), douteux[:60])
