"""Variantes d'invocations désignées par les CustomValues d'un monstre (SummonID_1, SummonID01, AsatPramad01ID…) → champ « invocVar »
de data/modes/ennemis.json : { nom de la variable: clé de l'ennemi }, aux mêmes niveau, difficulté et groupe d'élite que l'invocateur.

  python3 tools/extraire_invocations.py <racine ExcelOutput>

SummonIDList ne donne que le monstre de base ; les capacités invoquent la variante (SummonMonster, MonsterIDFromCustomValue), dont les
PV, l'ATQ ou la robustesse diffèrent : HPModifyRatio 0,48 et 0,4 pour les Réceptacles d'anéantissement, 0,375 pour les corps d'Asat Pramad.
"""
import json
import os
import re
import sys

ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EX = sys.argv[1]
FICHIER = os.path.join(ICI, "data/modes/ennemis.json")


def charger(nom):
    d = json.load(open(os.path.join(EX, nom + ".json"), encoding="utf-8"))
    return d if isinstance(d, list) else list(d.values())


V = lambda x: x.get("Value", 0) if isinstance(x, dict) else (x or 0)
MC = {m["MonsterID"]: m for m in charger("MonsterConfig")}
MT = {m["MonsterTemplateID"]: m for m in charger("MonsterTemplateConfig")}
EG = {e["EliteGroup"]: e for e in charger("EliteGroup")}
for g in charger("InfiniteEliteGroup"):
    EG.setdefault(g["EliteGroup"], g)
HL = {(h["HardLevelGroup"], h["Level"]): h for h in charger("HardLevelGroup")}
CAP = json.load(open(os.path.join(ICI, "data/modes/capacites.json"), encoding="utf-8"))
ENN = json.load(open(FICHIER, encoding="utf-8"))
brut = open(FICHIER, encoding="utf-8").read()
EL = {"Physical": "phys", "Fire": "fire", "Ice": "ice", "Thunder": "light", "Wind": "wind", "Quantum": "quantum", "Imaginary": "imag"}


def variante(mid, suf):
    """Clé de la variante, aux mêmes niveau, difficulté et élite que l'invocateur (même calcul que tools/extraire_modes.py)."""
    cle = f"{mid}@{suf}"
    if cle in ENN:
        return cle
    m = MC[mid]
    t = MT[m["MonsterTemplateID"]]
    meme = lambda k: MC.get(int(k.split("@")[0]), {}).get("MonsterTemplateID") == m["MonsterTemplateID"]
    base = next((k for k in ENN if k.endswith("@" + suf) and meme(k)), None) or next((k for k in ENN if meme(k)), None)
    if not base or any(str(c) not in CAP for c in m.get("SkillList", [])):
        return None
    niv, hlg, el = (int(x) for x in suf.split("."))
    eg, hl = EG.get(el or m.get("EliteGroup") or 1, {}), HL.get((hlg or 1, niv), {})
    q = lambda k: (V(eg.get(k + "Ratio")) or 1) * (V(hl.get(k + "Ratio")) or 1)
    p = lambda k: V(t.get(k + "Base")) * (V(m.get(k + "ModifyRatio")) or 1)
    e = json.loads(json.dumps(ENN[base]))
    e.pop("invocations", None)
    e.update(id=mid, niveau=niv, pv=round(p("HP") * q("HP")), atq=round(p("Attack") * q("Attack"), 1), vitFixe=V(m.get("SpeedModifyValue")) or 0,
             vit=round(p("Speed") * q("Speed") + V(m.get("SpeedModifyValue")), 2), robustesse=round((p("Stance") + V(m.get("StanceModifyValue"))) * q("Stance") / 3, 1),
             competences=m.get("SkillList", []), resEffets=round(V(t.get("StatusResistanceBase")) + V(hl.get("StatusResistance")), 3),
             delaiInitial=V(t.get("InitialDelayRatio")) or 1)
    e["def"] = round(p("Defence") * q("Defence"))
    e["faiblesses"] = [EL.get(x, x) for x in m.get("StanceWeakList", [])]
    e["res"] = {EL.get(d["DamageType"], d["DamageType"]): round(V(d["Value"]), 3) for d in m.get("DamageTypeResistance", [])}
    ENN[cle] = e
    a_voir.append(cle)
    return cle


n, rates = 0, set()
IA = json.load(open("data/modes/ia.json", encoding="utf-8"))
IA = IA.get("ia", IA)
a_voir = list(ENN)  # grandit : une unité créée en route a aussi ses propres invocations
for cle in a_voir:
    mid, suf = cle.split("@")
    vals = [(c.get("BFLIFKBEOPJ"), c.get("MNDFOPKBHKP")) for c in MC.get(int(mid), {}).get("CustomValues") or []]
    r = {}
    for nom, v in vals:
        if not isinstance(v, int) or v not in MC or v == int(mid) or not re.search("ID", nom or "") or nom == "SummonerID":
            continue
        k = variante(v, suf)
        if k:
            r[nom] = k
        else:
            rates.add((int(mid), nom, v))
    # Variables d'IA redéfinies par la variante (CustomValues de MonsterConfig), différentes de celles du modèle.
    ia = IA.get(ENN[cle].get("ia") or "", {})
    iv = {k: v for k, v in vals if isinstance(v, int) and (k in ia.get("vars", {}) or '"%s"' % k in json.dumps(ia.get("decisions"))) and k != "HardLevel" and ia.get("vars", {}).get(k, 0) != v}
    ENN[cle].pop("iaVars", None)
    if iv:
        ENN[cle]["iaVars"] = iv
    if r:
        ENN[cle]["invocVar"] = r
        n += 1
compact = "\n" not in brut.strip()[:4000]
with open(FICHIER, "w", encoding="utf-8") as f:
    json.dump(ENN, f, ensure_ascii=False, **({"separators": (",", ":")} if compact else {"indent": 1}))
    if brut.endswith("\n"):
        f.write("\n")
print(n, "ennemis complétés ;", len(rates), "variantes sans capacités connues :", sorted(rates)[:30])
