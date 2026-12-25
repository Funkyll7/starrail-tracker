#!/usr/bin/env python3
"""
extraire_ia.py — fichiers d'IA des ennemis (Config/ConfigAI) sous forme compacte et interprétable.

    python3 tools/extraire_ia.py [/chemin/vers/depot-git-du-jeu]

Lit data/modes/ennemis.json (champ « ia » = nom du fichier d'IA), récupère chaque fichier distinct
par `git show HEAD:Config/ConfigAI/<nom>` et écrit data/modes/ia.json. L'interpréteur est
assets/js/domain/sim/ia-ennemi.js. Valeurs initiales des variables (champs « vars » et « sources ») :
CustomValues du Config du monstre, puis OnStart des capacités passives (voir valeurs_initiales) ;
variable introuvable = 0, ou valeur devinée par ia-ennemi.js si cela évite un blocage (tools/ia_initiales.mjs).
Les modificateurs avec Inverse sont gérés (« non »).

Format (clés courtes, tout est du JSON simple) :
  ia[nom] = { "vars": {clé: valeur initiale}, "decisions": [D...], "etat": "complet"|"approx"|"partiel",
              "inconnus": [types non gérés] }
  D = décision  { "nom", "axes": [A...], "taches": [T...] }
    | groupe    { "groupe", "axes": [A...], "decisions": [décision...] }     (AIStepperDecisionGroupConfig)
  A = { "p": P, "s": score }                          CheckPredicateAxis
    | { "cd": "Skill02", "ini": InitialCD, "rech": CD, "s": CheckScore }   CheckSkillUsabilityAxis
  P = { "et": [P] } | { "ou": [P] } | { "non": P }
    | { "var": clé, "op": "==", "v": n }            ByCompareDynamicValue (clé préfixée « Cible: » si hors Caster)
    | { "phase": "==", "v": n }                      ByCompareMonsterPhase
    | { "nb": alias, "op": ">=", "v": n, "filtre": true }   ByCompareCharacterNumber / ByCompareTargetCount
    | { "mod": nom, "cible": alias }                 ByIsContainModifier
    | { "drap": drapeau, "cible": alias }            ByContainBehaviorFlag (« non » si Inverse)
    | { "alea": p } | { "pc": "<=", "v": n }         ByRandomChance / ByCompareBP
    | { "inconnu": type, "defaut": bool }            non évalué : valeur par défaut documentée
  T = { "def": clé, "v": n }   DefineDynamicValue avec ResetValue (affecte)
    | { "decl": clé }          DefineDynamicValue sans valeur (déclare)
    | { "set": clé, "v": n } | { "add": clé, "v": n, "min": n, "max": n }
    | { "compte": clé, "alias": a } | { "copie": de, "vers": clé }
    | { "use": "Skill01" }
    | { "si": P, "alors": [T], "sinon": [T] } | { "cas": clé|null, "cas": [[v, [T]]], "defaut": [T] }
    | { "modAj": nom, "cible": a } | { "modRet": nom, "cible": a }
    | { "seq": 1 }             UseSequencedSkill (ordre de la liste de compétences, non interprété)
Valeurs par défaut des prédicats non évalués (champ « defaut ») : modificateur absent, drapeau
absent, tirage non évalué = faux ; ByCompareSkillUsageLimit = vrai (limite non atteinte).
"""
import collections
import glob
import json
import os
import re
import subprocess
import sys
import tempfile

RACINE_JEU = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/data-jeu/tbgd/repo"
ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOSSIER = os.path.join(ICI, "data", "modes")

OPS = {"Equal": "==", "NotEqual": "!=", "Greater": ">", "GreaterEqual": ">=", "Less": "<", "LessEqual": "<="}
INCONNUS = set()


def court(t):
    return t.get("$type", "").split(".")[-1]


def val(x):
    """Valeur fixe d'un champ (dict IsDynamic / Value) ou None si dynamique."""
    if x is None:
        return None
    if isinstance(x, dict):
        if "IsDynamic" in x:
            return None if x["IsDynamic"] else (x.get("FixedValue") or {}).get("Value")
        if "Value" in x:
            return x["Value"]
        return None
    return x


def alias(t):
    if not t:
        return "Caster"
    T = court(t)
    if T == "TargetAlias":
        return t.get("Alias", "Caster")
    if T == "TargetSequence":
        return ">".join(alias(x) for x in t.get("Sequence", []))
    return T


def cle_var(nom, cible=None):
    """Variable dynamique : celles du lanceur sont « nom », les autres « Cible:nom »."""
    c = alias(cible) if cible is not None else "Caster"
    return nom if c in ("Caster", "") else f"{c}:{nom}"


def filtre_de(t):
    """Filtres d'une suite de cibles (TargetFilter) : ajoutés au compte ou à la recherche d'un modificateur."""
    l = [vers_pred(x["Predicate"]) for x in t.get("Sequence", []) if court(x) == "TargetFilter" and x.get("Predicate")]
    return {} if not l else {"filtre": l[0] if len(l) == 1 else {"et": l}}


def vers_pred(p):
    T = court(p)
    if T in ("ByAnd", "ByAny"):
        r = {("et" if T == "ByAnd" else "ou"): [vers_pred(x) for x in p.get("PredicateList", [])]}
        return {"non": r} if p.get("Inverse") else r
    if T == "ByNot":
        return {"non": vers_pred(p["Predicate"])}
    if T == "ByCompareDynamicValue":
        return {"var": cle_var(val(p["DynamicKey"]), p.get("TargetType")), "op": OPS[p["CompareType"]], "v": val(p.get("CompareValue"))}
    if T == "ByCompareMonsterPhase":
        return {"phase": OPS[p["CompareType"]], "v": val(p.get("CompareValue"))}
    if T == "ByCompareCharacterNumber":
        r = {"nb": alias(p["TargetType"]), "op": OPS[p["CompareType"]], "v": val(p.get("CompareNumber"))}
        if p.get("Predicate"):
            r["filtre"] = vers_pred(p["Predicate"])  # évalué pour chaque unité comptée (cible « ParamEntity »)
        return r
    if T == "ByCompareTargetCount":
        return {"nb": alias(p["TargetType"]), "op": OPS[p["CompareType"]], "v": val(p.get("Number")), **filtre_de(p["TargetType"])}
    if T == "ByCompareAliveEnemyNumber":
        return {"nb": "AllEnemy", "op": OPS[p["CompareType"]], "v": val(p.get("CompareValue"))}
    if T == "ByIsContainModifier":
        r = {"mod": val(p["ModifierName"]), "cible": alias(p.get("TargetType")), **filtre_de(p.get("TargetType") or {})}
        return {"non": r} if p.get("Inverse") else r
    if T == "ByContainBehaviorFlag":
        r = {"drap": p.get("Flag") or "|".join(p.get("Flags") or []), "cible": alias(p.get("TargetType"))}
        return {"non": r} if p.get("Inverse") else r
    if T == "ByCompareMonsterID":
        r = {"id": val(p.get("TargetMonsterID")), "cible": alias(p.get("TargetType"))}
        return {"non": r} if p.get("Inverse") else r
    if T == "ByCompareMonsterRank":
        return {"rang": OPS[p["CompareType"]], "v": val(p.get("CompareValue")) if isinstance(p.get("CompareValue"), dict) else p.get("CompareValue", 0), "cible": alias(p.get("TargetType"))}
    if T == "ByCheckCustomValueBool":
        k = p.get("Key") or {}
        r = {"etiq": k.get("Hash") if isinstance(k, dict) else k, "cible": alias(p.get("TargetType"))}
        return {"non": r} if p.get("Inverse") else r
    if T == "ByRandomChance":
        return {"alea": val(p.get("Chance"))}
    if T == "ByCompareBP":
        return {"pc": OPS[p["CompareType"]], "v": val(p.get("CompareValue"))}
    if T == "ByTargetAliveState":
        # [AllLightTeam, TargetSortByFormation(HighestFirst ?), TargetIndex(n)] : l'allié à la place n de la formation est-il en vie ?
        t = p.get("TargetType") or {}
        seq = t.get("Sequence") or []
        base = alias(seq[0]) if seq else alias(t)
        desc = any(court(x) == "TargetSortByFormation" and x.get("HighestFirst") for x in seq)
        idx = next((val(x.get("IndexValue")) or 0 for x in seq if court(x) == "TargetIndex"), 0)
        r = {"vivant": base, "place": idx, "inverse": bool(desc)}
        return {"non": r} if p.get("Inverse") else r
    if T == "ByCompareModifierValue":
        r = {"couches": val(p.get("ModifierName")), "cible": alias(p.get("TargetType")), "op": OPS[p["CompareType"]], "v": val(p.get("CompareValue"))}
        return {"non": r} if p.get("Inverse") else r
    if T == "ByTargetListAny":
        q = p.get("Predicate") or {}
        if court(q) == "ByIsContainModifier":
            r = {"liste": alias(p.get("TargetType")), "listeMod": val(q.get("ModifierName")), "sans": bool(q.get("Inverse"))}
            return {"non": r} if p.get("Inverse") else r
    if T == "ByCompareSkillUsageLimit":
        INCONNUS.add(T)
        return {"inconnu": T, "defaut": True}
    INCONNUS.add(T)
    r = {"inconnu": T, "defaut": False}
    if p.get("Inverse"):
        r = {"non": r}
    return r


def vers_taches(liste):
    out = []
    for t in liste or []:
        T = court(t)
        if T == "SequenceConfig":
            out += vers_taches(t.get("TaskList"))
        elif T == "UseSkill":
            out.append({"use": t["SkillName"]})
        elif T == "DefineDynamicValue":
            k = cle_var(val(t["DynamicKey"]), t.get("TargetType"))
            if "ResetValue" in t:
                out.append({"def": k, "v": val(t["ResetValue"])})
            else:
                out.append({"decl": k})
        elif T == "SetDynamicValue":
            out.append({"set": cle_var(val(t["DynamicKey"]), t.get("TargetType")), "v": val(t["Value"])})
        elif T == "SetDynamicValueByAddValue":
            out.append({"add": cle_var(val(t["Key"]), t.get("TargetType")), "v": val(t["AddValue"]),
                        "min": val(t.get("Min")), "max": val(t.get("Max"))})
        elif T == "SetDynamicValueByCharacterCount":
            out.append({"compte": cle_var(t["DynamicKey"]), "alias": alias(t.get("ReadTargetType"))})
        elif T == "SetDynamicValueByCopying":
            out.append({"copie": cle_var(val(t["FromDynamicKey"]) if isinstance(t["FromDynamicKey"], dict) else t["FromDynamicKey"]),
                        "vers": cle_var(val(t["ToDynamicKey"]) if isinstance(t["ToDynamicKey"], dict) else t["ToDynamicKey"])})
        elif T == "PredicateTaskList":
            r = {"si": vers_pred(t["Predicate"]), "alors": vers_taches(t.get("SuccessTaskList"))}
            if t.get("FailedTaskList"):
                r["sinon"] = vers_taches(t["FailedTaskList"])
            out.append(r)
        elif T == "SwitchCaseByDynamicValue":
            # La clé lue est donnée par un hachage que l'on ne sait pas résoudre : non interprété.
            INCONNUS.add(T)
        elif T == "Retarget":
            # Nouveau choix de cibles puis tâches : le choix de cible reste au simulateur, on garde les tâches.
            out += vers_taches(t.get("TaskList"))
        elif T == "AddModifier":
            out.append({"modAj": val(t["ModifierName"]), "cible": alias(t.get("TargetType"))})
        elif T == "RemoveModifier":
            out.append({"modRet": val(t["ModifierName"]), "cible": alias(t.get("TargetType"))})
        elif T == "UseSequencedSkill":
            out.append({"seq": 1})
        elif T in ("SelectAISkillTarget", "DebugLog"):
            pass  # le choix de la cible reste au simulateur
        else:
            INCONNUS.add(T)
    return out


def vers_axes(liste):
    out = []
    for a in liste or []:
        T = court(a)
        if T == "CheckPredicateAxis":
            out.append({"p": vers_pred(a["Predicate"]), "s": val(a.get("SuccessScore"))})
        elif T == "CheckSkillUsabilityAxis":
            out.append({"cd": a["SkillName"], "ini": a.get("InitialCD", 0), "rech": a.get("CD", 0), "s": val(a.get("CheckScore"))})
        elif T == "ChoseSequencedSkillAxis":
            out.append({"p": {"et": []}, "s": val(a.get("CheckScore"))})
        else:
            INCONNUS.add(T)
    return out


def vers_decision(d):
    T = court(d)
    if T == "AIStepperDecisionGroupConfig":
        return {"groupe": d.get("DecisionGroupName"), "axes": vers_axes(d.get("ConsiderAxisList")),
                "decisions": [vers_decision(x) for x in d.get("DecisionList", [])]}
    r = {"nom": d.get("DecisionName"), "axes": vers_axes(d.get("ConsiderAxisList")), "taches": vers_taches([d.get("RootTask")])}
    w = (d.get("Weight") or {}).get("Value")  # poids de la décision : seuls les poids > 1 changent un choix (Cerf d'ébène : 99 pour Coup de corne flamboyant)
    if isinstance(w, (int, float)) and w > 1:
        r["poids"] = w
    return r


def convertir(brut):
    INCONNUS.clear()
    decisions = [vers_decision(d) for d in brut.get("DecisionList", [])]
    inc = sorted(INCONNUS)
    return {"vars": {}, "decisions": decisions, "inconnus": inc}


def etat_de(ia):
    """complet : tout est évalué ; approx : modificateurs/drapeaux/comptes à valeurs par défaut ; partiel : tâches non gérées."""
    graves = [t for t in ia["inconnus"] if t in ("SwitchCaseByDynamicValue",) or not t.startswith("By")]
    if graves or json.dumps(ia["decisions"]).count('"seq"'):
        return "partiel"
    txt = json.dumps(ia["decisions"], ensure_ascii=False)
    if ia["inconnus"] or any(f'"{c}"' in txt for c in ("mod", "drap", "alea", "filtre")):
        return "approx"
    return "complet"


# ───────────── Valeurs initiales : sources réelles du jeu ─────────────
# 1. CustomValues du fichier Config/ConfigCharacter/Monster/<monstre>_Config.json (JsonConfig du
#    MonsterTemplateConfig) ; 2. DefineDynamicValue/SetDynamicValue à valeur fixe dans l'OnStart
#    d'une capacité passive du monstre (Config/ConfigAbility/Monster, hors capacités de compétence),
#    qui prime car il s'exécute au début du combat. Sinon : 0 (variable non définie).
EXCEL = os.environ.get("IA_EXCEL") or os.path.join(RACINE_JEU, "ExcelOutput")


def cache_config():
    """Extrait Config/ConfigAbility/Monster et ConfigCharacter/Monster du dépôt (git archive, lent) dans un cache."""
    d = os.environ.get("IA_CACHE") or os.path.join(tempfile.gettempdir(), "ia_config_cache")
    if not os.path.isdir(os.path.join(d, "Config", "ConfigAbility", "Monster")):
        os.makedirs(d, exist_ok=True)
        ar = subprocess.run(["git", "-C", RACINE_JEU, "archive", "HEAD", "Config/ConfigAbility/Monster", "Config/ConfigCharacter/Monster"], capture_output=True)
        subprocess.run(["tar", "-x", "-C", d], input=ar.stdout)
    return d


def valeur_fixe(x):
    if isinstance(x, dict) and "IsDynamic" in x:
        return None if x["IsDynamic"] else (x.get("FixedValue") or {}).get("Value")
    return x


def ecritures_onstart(corps, cles):
    """(clé, valeur) des Define/Set à valeur fixe placés directement dans l'OnStart de la capacité."""
    out = []

    def w(o, dans):
        if isinstance(o, dict):
            T = court(o)
            if dans and T in ("DefineDynamicValue", "SetDynamicValue"):
                k = o.get("DynamicKey", {}).get("Value")
                v = valeur_fixe(o.get("ResetValue") if T == "DefineDynamicValue" else o.get("Value"))
                if k in cles and v is not None:
                    out.append((k, v))
            for kk, v in o.items():
                if kk in ("SuccessTaskList", "FailedTaskList", "CaseTaskList", "Modifiers"):
                    continue  # conditionnel ou dépendant d'un événement : pas une valeur de départ
                w(v, dans or kk == "OnStart")
        elif isinstance(o, list):
            for v in o:
                w(v, dans)
    w(corps, False)
    return out


# Capacités insérées en cours de combat (relève, changement de phase) : leur OnStart ne donne pas la valeur de départ
# mais celle posée au passage de phase. Phase visée : « 02to03 », « 2T3 », « Phase02toPhase03 », « Insert2 » → 3, sinon 2.
INSEREE = re.compile(r"Insert|ChangePhase|PhaseChange|Phase\d+(?:to|T)(?:Phase)?\d")
VERS_3 = re.compile(r"0?2(?:to|T)(?:Phase)?0?3|Insert0?2$")


# Phase 3 d'Asat Pramad (…_Phase02toPhase03) : les visages non ciblables reçoivent AIFlag 12 (sans action), le visage ciblable
# (dernier invoqué, W5_AsatPramad_02) AIFlag 1 et OneMorePerTurn ; le simulateur ne joue que ce dernier.
AU_PHASE_CIBLABLE = {"Monster_W5_AsatPramad_00_AI.json": {"3": {"AIFlag": 1}}}


def valeurs_initiales(ia_par_nom):
    d = cache_config()
    ens = json.load(open(os.path.join(DOSSIER, "ennemis.json"), encoding="utf-8"))
    mc = {x["MonsterID"]: x for x in json.load(open(os.path.join(EXCEL, "MonsterConfig.json"), encoding="utf-8"))}
    tp = {x["MonsterTemplateID"]: x for x in json.load(open(os.path.join(EXCEL, "MonsterTemplateConfig.json"), encoding="utf-8"))}
    abil = {}
    for f in glob.glob(os.path.join(d, "Config", "ConfigAbility", "**", "*.json"), recursive=True):
        if f.endswith(".layout.json"):
            continue
        try:
            j = json.load(open(f, encoding="utf-8-sig"))
        except Exception:
            continue
        for a in (j.get("AbilityList") or []) if isinstance(j, dict) else []:
            if isinstance(a, dict) and a.get("Name"):
                abil.setdefault(a["Name"], []).append((os.path.basename(f), a))
    cfg_cache = {}

    def cfg(jc):
        if jc not in cfg_cache:
            p = os.path.join(d, jc)
            cfg_cache[jc] = json.load(open(p, encoding="utf-8-sig")) if os.path.exists(p) else {}
        return cfg_cache[jc]
    par_ia = collections.defaultdict(list)
    for v in ens.values():
        m = mc.get(v["id"])
        t = m and tp.get(m["MonsterTemplateID"])
        if v.get("ia") and t:
            par_ia[v["ia"]].append((m, t))
    for nom, ia in ia_par_nom.items():
        cles = set(re.findall(r'"(?:var|def|set|add|compte|vers)": ?"([^"]+)"', json.dumps(ia["decisions"], ensure_ascii=False)))
        vals, src, tardives, au_phase = {}, {}, {}, {}
        vus = set()
        for m, t in par_ia[nom]:
            if t["JsonConfig"] in vus:
                continue
            vus.add(t["JsonConfig"])
            c = cfg(t["JsonConfig"])
            for k, v in (c.get("CustomValues") or {}).items():
                if k in cles and k not in vals:
                    vals[k], src[k] = v, "CustomValues de " + os.path.basename(t["JsonConfig"])
            noms = list(m["AbilityNameList"]) + list(c.get("AbilityList", []))
            for sa in c.get("SkillAbilityList", []):
                if not str(sa.get("Skill", "")).startswith("Skill"):
                    noms += sa.get("AbilityList", [])
            for n in noms:
                for f, corps in abil.get(n, []):
                    for k, v in ecritures_onstart(corps, cles):
                        if INSEREE.search(n):
                            au_phase.setdefault("3" if VERS_3.search(n) else "2", {})[k] = v
                            tardives[k] = (v, f"OnStart de la capacité {n} ({f}) : aucune valeur de départ dans les données")
                            continue
                        vals[k], src[k] = v, f"OnStart de la capacité {n} ({f})"
        for k, (v, d0) in tardives.items():
            if k not in vals:
                vals[k], src[k] = v, d0
        for k in sorted(cles):
            if k not in vals:
                src[k] = "non définie dans les données : 0"
        ia["vars"] = {k: vals[k] for k in vals}
        ia["sources"] = src
        for ph, v in AU_PHASE_CIBLABLE.get(nom, {}).items():
            au_phase.setdefault(ph, {}).update(v)
        if au_phase:
            ia["auPhase"] = au_phase


def decisions_seules(dossier):
    """python3 tools/extraire_ia.py --decisions <dossier Config/ConfigAI> : ne réécrit que les décisions de ia.json (variables et états conservés)."""
    p = os.path.join(ICI, "data", "modes", "ia.json")
    ia = json.load(open(p, encoding="utf-8"))
    n = 0
    for nom, x in ia.items():
        f = os.path.join(dossier, nom)
        if not os.path.exists(f):
            continue
        y = convertir(json.load(open(f, encoding="utf-8")))
        n += y["decisions"] != x["decisions"]
        x["decisions"], x["inconnus"], x["etat"] = y["decisions"], y["inconnus"], etat_de(y)
    json.dump(ia, open(p, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(n, "IA dont les décisions changent")


def main():
    if len(sys.argv) > 2 and sys.argv[1] == "--decisions":
        return decisions_seules(sys.argv[2])
    ennemis = json.load(open(os.path.join(DOSSIER, "ennemis.json"), encoding="utf-8"))
    noms = sorted({v["ia"] for v in ennemis.values() if v.get("ia")})
    sortie = {}
    ancien = os.path.join(DOSSIER, "ia.json")
    cibles = json.load(open(ancien, encoding="utf-8")).get("_cibles") if os.path.exists(ancien) else None  # tools/extraire_cibles_auto.mjs
    for n in noms:
        r = subprocess.run(["git", "-C", RACINE_JEU, "show", f"HEAD:Config/ConfigAI/{n}"], capture_output=True)
        if r.returncode or not r.stdout:
            print("introuvable :", n, file=sys.stderr)
            continue
        ia = convertir(json.loads(r.stdout.decode("utf-8-sig")))
        ia["etat"] = etat_de(ia)
        sortie[n] = ia
    chemin = os.path.join(DOSSIER, "ia.json")
    with open(chemin, "w", encoding="utf-8") as f:
        json.dump(sortie, f, ensure_ascii=False, separators=(",", ":"))
    valeurs_initiales(sortie)
    with open(chemin, "w", encoding="utf-8") as f:
        json.dump(sortie, f, ensure_ascii=False, separators=(",", ":"))
    # Test de jouabilité par l'interpréteur (les fichiers d'IA ne les contiennent pas).
    sub = subprocess.run(["node", os.path.join(ICI, "tools", "ia_initiales.mjs")], capture_output=True, text=True)
    print(sub.stdout.strip(), sub.stderr.strip())
    if cibles:
        tout = json.load(open(chemin, encoding="utf-8"))
        tout["_cibles"] = cibles
        with open(chemin, "w", encoding="utf-8") as f:
            json.dump(tout, f, ensure_ascii=False, separators=(",", ":"))
    comptes = {}
    for ia in sortie.values():
        comptes[ia["etat"]] = comptes.get(ia["etat"], 0) + 1
    print(len(sortie), "fichiers d'IA :", comptes)


if __name__ == "__main__":
    main()
