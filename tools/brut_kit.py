"""brut_kit.py — lit un fichier d'aptitudes du jeu (ConfigAbility) et résume ce qui compte pour le simulateur.

    python3 tools/brut_kit.py <dépôt du jeu> <Avatar_X_00_Ability | chemin> [filtre de nom d'aptitude]

Pour chaque aptitude (AbilityList) : les attaques (type, % de DGT, robustesse, part d'énergie SPHitRatio), les
gains / pertes d'énergie (ModifySPNew), de PC (ModifySkillPoint…), les modificateurs posés (avec durée) et les
valeurs fixes trouvées. Les valeurs « dynamiques » sont des renvois (#hash) vers les paramètres de la compétence
(AvatarSkillConfig.ParamList) : on affiche l'expression telle quelle.
"""
import json, subprocess, sys

R, nom = sys.argv[1], sys.argv[2]
filtre = sys.argv[3] if len(sys.argv) > 3 else ""
chemin = nom if "/" in nom else f"Config/ConfigAbility/Avatar/{nom}.json"
d = json.loads(subprocess.run(["git", "-C", R, "show", "HEAD:" + chemin], capture_output=True).stdout)


def val(x):
    if not isinstance(x, dict):
        return x
    if x.get("IsDynamic"):
        p = x.get("PostfixExpr") or {}
        fv = [f.get("Value") for f in p.get("FixedValues", [])]
        return f"dyn{p.get('DynamicHashes')}{'×' + str(fv) if fv else ''}"
    if "FixedValue" in x:
        return (x["FixedValue"] or {}).get("Value")
    if "Value" in x:
        return x["Value"]
    return x


def court(t):
    return str(t.get("$type", "")).split(".")[-1]


def resume(x, out, prof=0):
    if isinstance(x, list):
        for v in x:
            resume(v, out, prof)
        return
    if not isinstance(x, dict):
        return
    t = court(x)
    if t == "AttackData":
        out.append(f"ATTAQUE {((x.get('DamageType') or {}).get('DamageType'))} %DGT={val(x.get('DamagePercentage'))} robustesse={val(x.get('StanceValue'))} énergie×{val(x.get('SPHitRatio'))} {x.get('AttackType', '')}")
    elif t == "ModifySPNew":
        out.append(f"ÉNERGIE {x.get('TargetType', {}).get('Alias', '')} +{val(x.get('Value') or x.get('AddValue'))} ratio={val(x.get('AddRatio'))}")
    elif "SkillPoint" in t or t in ("ModifyBP", "AddBP"):
        out.append(f"PC {t} {json.dumps({k: val(v) for k, v in x.items() if k != '$type'}, ensure_ascii=False)[:200]}")
    elif t == "AddModifier":
        out.append(f"MODIF+ {x.get('ModifierName')} cible={(x.get('TargetType') or {}).get('Alias', '')} durée={val(x.get('LifeTime'))} cumuls={val(x.get('StackCount'))}")
    elif t == "RemoveModifier":
        out.append(f"MODIF- {x.get('ModifierName')}")
    elif t in ("DefineDynamicValue", "SetDynamicValue"):
        out.append(f"VAR {x.get('Key') or x.get('ValueName') or ''} = {val(x.get('Value'))}")
    for k, v in x.items():
        if k != "$type":
            resume(v, out, prof + 1)


for ab in d.get("AbilityList", []):
    n = ab.get("Name", "")
    if filtre and filtre.lower() not in n.lower():
        continue
    out = []
    resume(ab, out)
    if out:
        print("==", n)
        for l in out:
            print("   ", l)
mods = d.get("GlobalModifiers") or {}
for n, m in mods.items():
    if filtre and filtre.lower() not in n.lower():
        continue
    out = []
    resume(m, out)
    print("== [modificateur]", n, "durée", val(m.get("LifeTime")) if isinstance(m, dict) else "")
    for l in out[:40]:
        print("   ", l)
