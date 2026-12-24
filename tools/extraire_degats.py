#!/usr/bin/env python3
"""Multiplicateurs des attaques ennemies lus dans les capacités du jeu → champs « mult », « adj », « coups » de data/modes/capacites.json.

    python3 -I tools/extraire_degats.py /chemin/vers/depot-git-du-jeu

Le simulateur prenait toujours params[0] pour la cible et params[1], ou la moitié, pour les cibles adjacentes. Les fichiers disent autre chose pour
certaines attaques : ici, DamagePercentage × HitSplitRatio est additionné par cible (Config/ConfigAbility/Monster, SkillParam → ParamList).
 - adj : automatique, seulement si le total de la cible principale redonne params[0] et si rien n'est conditionnel ou inconnu ;
 - corr : Corrosion (MMonster_AML_Minion02_01_RallyHP_Controller_V2 posé par la capacité) ;
 - mult / coups : table MAIN, chaque ligne relue à la main dans l'Ability citée.
À relancer après extraire_modes.py et extraire_divisions.py.
"""
import base64, collections, json, os, re, subprocess, sys

ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JEU = sys.argv[1]
# (nom de la capacité, clé) : fonction des paramètres → (mult, coups)
MAIN = {
    ("Tempête de glace", "Skill06"): lambda p: (p[2], None),  # Monster_W1_Mecha_Ice : 5 coups, Skill06[2]
    ("Sectionnement de trancheuse du mal", "Skill02"): lambda p: (p[0] + p[1], None),  # Monster_W2_Valkyrie01_01 : deux coups, sans condition
    ("Mandat divin", "Skill04"): lambda p: (p[0] + p[1], None),  # Monster_W2_Valkyrie02_00 : jouée seulement contre Forte réverbération
    ("Synthèse de lupitoxine", "Skill04"): lambda p: (p[3], None),
    ("Ravage de la terre", "Skill04"): lambda p: (p[2], None),  # [0] = retard d'action
    ("Communion primordiale", "Skill04"): lambda p: (p[1], None),  # Monster_W5_Snakeman_00
    ("Détruire l'ancien, construire le nouveau", "Skill04"): lambda p: (p[1], None),
    ("Départ sans larmes", "Skill07"): lambda p: (p[2], None),  # + p[1] par cumul de Puissance de la calamité (non suivi)
    ("Méthode d'inférence de géométrie imaginaire", "Skill04"): lambda p: (p[0], 19),  # Monster_W4_Theoroi_00 : 3 + 2 × 8 coups
    ("FORMAT Zone_défectueuse", "Skill14"): lambda p: (p[0], 19),
    ("Pluie douce ❤ Comme tu me manques", "Skill02"): lambda p: (p[3], 5),  # 1 + 4 coups
    # Monster_XP_Elite02_03_Skill02_Phase03 : premier coup, deux coups aléatoires, coup final (plus 35 % par autre Ascendante, non suivi)
    ("Sourire joyeux", "Skill02"): lambda p: (p[0], 4),
}


def git(*a):
    return subprocess.run(["git", "-C", JEU, *a], capture_output=True, text=True).stdout


def lire(p):
    x = git("show", "HEAD:" + p)
    return json.loads(x) if x else None


def table(noms, cle):
    r = {}
    for f in noms:
        d = lire(f"ExcelOutput/{f}.json") or []
        for x in d if isinstance(d, list) else d.values():
            r[x[cle]] = x
    return r


mc = table(("MonsterConfig", "MonsterUniqueConfig"), "MonsterID")
mt = table(("MonsterTemplateConfig", "MonsterTemplateUniqueConfig"), "MonsterTemplateID")
ou, cache = {}, {}
for l in git("grep", "-n", "-E", r'"Name": "Monster_[A-Za-z0-9_]*Skill[A-Za-z0-9_]*_Phase0[0-9]"', "HEAD", "--", "Config/ConfigAbility/Monster").splitlines():
    p = l.split(":")[1]
    if "layout" not in p:
        ou.setdefault(re.search(r'"Name": "([^"]+)"', l).group(1), p)


def capacite(n):
    p = ou.get(n)
    if not p:
        return None
    if p not in cache:
        cache[p] = lire(p)
    return next((a for a in cache[p].get("AbilityList", []) if a.get("Name") == n), None)


def val(v, idx, par):
    """Valeur d'un nombre du jeu (constante ou expression postfixe) ; None = inconnue."""
    if not v.get("IsDynamic"):
        return (v.get("FixedValue") or {}).get("Value", 0)
    pe = v.get("PostfixExpr") or {}
    b, F, H, st, i = base64.b64decode(pe.get("OpCodes", "")), pe.get("FixedValues") or [], pe.get("DynamicHashes") or [], [], 0
    while i < len(b):
        o = b[i]
        if o == 0:
            st.append(F[b[i + 1]].get("Value", 0)); i += 2; continue
        if o == 1:
            k = idx.get(H[b[i + 1]]); m = k and par.get(k[0])
            if not m or k[1] >= len(m):
                return None
            st.append(m[k[1]]); i += 2; continue
        if o in (2, 3, 4, 5):
            y, x = st.pop(), st.pop()
            st.append(x + y if o == 2 else x - y if o == 3 else x * y if o == 4 else x / y if y else 0)
        elif o == 17:
            break
        else:
            return None
        i += 1
    return st[-1] if st else None


def somme(o, idx, par, tot, etat, cible=""):
    if isinstance(o, list):
        for x in o:
            somme(x, idx, par, tot, etat, cible)
    elif isinstance(o, dict):
        t = str(o.get("$type", ""))
        al = re.findall(r'"Alias": "([^"]+)"', json.dumps(o.get("TargetType") or {}))
        if "DamageByAttackProperty" in t:
            ap = o.get("AttackProperty", {})
            p, h = val(ap.get("DamagePercentage") or {}, idx, par), val(ap["HitSplitRatio"], idx, par) if ap.get("HitSplitRatio") else 1
            if p is None or h is None or ap.get("DamageValue"):
                etat.add("inconnu"); return
            tot[al[0] if al and al[0] != "ParamEntity" else cible] += p * (h or 1); return
        if "Loop" in t and "DamageByAttackProperty" in json.dumps(o):
            etat.add("boucle")
        if "PredicateTaskList" in t and "DamageByAttackProperty" in json.dumps(o):
            etat.add("condition"); return
        if "Retarget" in t and al:
            cible = al[0]
        for v in o.values():
            somme(v, idx, par, tot, etat, cible)


def corrosion(e, c, cfg, idx, par):
    """Corrosion (RallyHP) : [part des PV perdus convertie, soin par cible touchée, 0, Renouveau] si la capacité pose le contrôleur V2."""
    p = c.get("params") or []
    if c["nom"] == "Contre de couple" and len(p) > 3:
        return [p[1], p[2], 0, p[3]]  # Mnémesprit d'ichor : Serpentes volans, capacité insérée
    if c["nom"] == "Rituel partagé : Destin déclinant" and len(p) == 4:
        return [p[1], p[3], 0, p[2]]  # Monster_W4_FireProwler_01_Skill02_Phase02_FantasticStory
    noms = [s.get("EntryAbility") for s in cfg.get("SkillList") or [] if s.get("Name") == c["cle"]]
    for n in noms:
        base = re.sub(r"_Phase0\d$", "", n or "")
        for i in range(1, 6):
            a = capacite(f"{base}_Phase0{i}")
            if not a:
                continue
            pile = [a.get("OnStart")]
            while pile:
                o = pile.pop()
                if isinstance(o, list):
                    pile += o
                elif isinstance(o, dict):
                    if "RallyHP_Controller_V2" in json.dumps(o.get("ModifierName") or "") and "AddModifier" in str(o.get("$type")):
                        d = o.get("DynamicValues") or {}
                        d = d.get("Floats") or d
                        v = {k: val(x, idx, par) for k, x in d.items()}
                        q = [v.get("MDF_RallyTransferRatio"), v.get("MDF_Rally_HealPercentage"), v.get("MDF_Rally_HealUpRatio"), v.get("MDF_Rally_Strongth_AllDamageTypeAddedRatio")]
                        if q[0] and q[1]:
                            return [x or 0 for x in q]
                    pile += list(o.values())
    return None


pc = f"{ICI}/data/modes/capacites.json"
brut = open(pc, encoding="utf-8").read()
doc = json.loads(brut)
cap = doc.get("capacites", doc)
en = json.load(open(f"{ICI}/data/modes/ennemis.json", encoding="utf-8"))
for c in cap.values():
    for k in ("mult", "adj", "coups", "corr"):
        c.pop(k, None)
faits = collections.Counter()
for i, e in {v["id"]: v for v in en.values()}.items():
    cfg = i in mc and mc[i]["MonsterTemplateID"] in mt and lire(mt[mc[i]["MonsterTemplateID"]]["JsonConfig"])
    if not cfg:
        continue
    idx = {}
    for k, v in ((cfg.get("DynamicValues") or {}).get("Floats") or {}).items():
        r = v.get("ReadInfo") or {}
        if r.get("Type") == "SkillParam":
            x = r.get("Index") or 0
            idx[int(k)] = (r.get("TriggerKey"), x.get("Value", 0) if isinstance(x, dict) else x)
    miennes = [cap[str(c)] for c in e.get("competences", []) if str(c) in cap]
    par = {c["cle"]: c["params"] for c in miennes}
    for c in miennes:
        p = c.get("params") or []
        q = corrosion(e, c, cfg, idx, par)
        if q:
            c["corr"] = q; faits["corr"] += 1
        f = MAIN.get((c["nom"], c["cle"]))
        s4 = par.get("Skill04") or []
        if c["nom"] == "Immolation du jour et de la nuit" and not p and len(s4) > 2:
            c["mult"], c["coups"] = s4[0], round(s4[2])  # Monster_W4_Nikadory_00_Skill14_Phase02 : Skill04[0], Skill04[2] coups
            faits["mult"] += 1
            continue
        if f and p:
            m, n = f(p)
            c["mult"] = m
            if n:
                c["coups"] = n
            faits["mult"] += 1
            continue
        if c.get("cible") != "diffusion" or not p or not p[0] > 0:
            continue
        base = next((s.get("EntryAbility", "") for s in cfg.get("SkillList", []) if s.get("Name") == c["cle"]), "")
        if not base:
            continue
        racine, tot, etat = base.rsplit("_Phase", 1)[0], collections.Counter(), set()
        for q in sorted({base, racine + "_Phase01", racine + "_Phase02", racine + "_Phase03"}):
            a = capacite(q)
            if a:
                somme(a.get("OnStart"), idx, par, tot, etat)
        voisins = [v for k, v in tot.items() if re.search("Adjoin|Left|Right", k)]
        moi = sum(v for k, v in tot.items() if not re.search("Adjoin|Left|Right", k))
        if etat or not voisins or abs(moi - p[0]) > 0.03 * p[0]:
            continue
        moteur = p[1] if len(p) > 1 and 0 < p[1] < p[0] else p[0] * 0.5
        if abs(max(voisins) - moteur) > 0.03 * moteur:
            c["adj"] = round(max(voisins), 4)
            faits["adj"] += 1
            print("adj", i, e["nom"][:30], "|", c["nom"], p, moteur, "→", c["adj"])
open(pc, "w", encoding="utf-8").write(json.dumps(doc, ensure_ascii=False, separators=(",", ":") if '": ' not in brut[:300] else None) + ("\n" if brut.endswith("\n") else ""))
print(dict(faits))
