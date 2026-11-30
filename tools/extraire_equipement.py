#!/usr/bin/env python3
"""
extraire_equipement.py — TOUS les cônes de lumière et TOUS les sets de reliques du jeu, avec
leurs stats du panneau et leurs effets conditionnels chiffrés, pour le simulateur.

    python3 tools/extraire_equipement.py /chemin/vers/StarRailRes

Écrit assets/js/domain/sim/equipement-jeu.js :
  CONES_JEU[id] = { nom, nomEn, voie, r, base, stats: {clé: [S1..S5]}, effets: [{t, v: [S1..S5], equipe?, cond}] }
  SETS_JEU[id]  = { nom, nomEn, planaire, deux: {stats}, quatre: {stats}, effets: [{t, v, equipe?, cond}] }

- `stats` : ce que le jeu range dans les « propriétés » (bonus sans condition, affichés par le
  panneau) — exact.
- `effets` : lus phrase par phrase dans le texte du jeu ; chaque valeur « #k[i] % » est reliée
  au mot-clé de stat le plus proche avant elle (DGT CRIT, ATQ, DGT d'ultime, DÉF ignorée…), à
  sa portée (porteur ou toute l'équipe), et multipliée par le nombre de cumuls max s'il est
  écrit. Les conditions (« après l'ultime », « contre un ennemi sous malus »…) sont SUPPOSÉES
  remplies : c'est un plafond, marqué « ≈ » dans l'interface, avec la phrase d'origine.
  Les soins, boucliers, DGT additionnels et réductions de DGT subis ne sont pas lus ici.
"""
import json
import os
import re
import sys

RACINE = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/data-jeu/StarRailRes"
FR = os.path.join(RACINE, "index_new", "fr")
EN = os.path.join(RACINE, "index_new", "en")
SORTIE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "js", "domain", "sim", "equipement-jeu.js")


def charger(d, nom):
    with open(os.path.join(d, nom + ".json"), encoding="utf-8") as f:
        return json.load(f)


VOIES = {"Warrior": "Destruction", "Rogue": "Chasse", "Mage": "Érudition", "Shaman": "Harmonie", "Warlock": "Nihilité",
         "Knight": "Préservation", "Priest": "Abondance", "Memory": "Souvenir", "Elation": "Allégresse"}

# Propriétés du jeu → clés du site (mêmes unités que le compte : % en points, VIT plate).
PROP = {
    "AttackAddedRatio": ("atk_pct", 100), "HPAddedRatio": ("hp_pct", 100), "DefenceAddedRatio": ("def_pct", 100),
    "CriticalChanceBase": ("cr", 100), "CriticalDamageBase": ("cd", 100), "SpeedAddedRatio": ("spd_pct", 100),
    "SpeedDelta": ("spd", 1), "StatusProbabilityBase": ("ehr", 100), "StatusResistanceBase": ("res", 100),
    "BreakDamageAddedRatioBase": ("brk", 100), "HealRatioBase": ("heal", 100), "SPRatioBase": ("err", 100),
    "AllDamageTypeAddedRatio": ("dmg", 100), "ElationDamageAddedRatioBase": ("elation", 100),
    "PhysicalAddedRatio": ("dmg_physical", 100), "FireAddedRatio": ("dmg_fire", 100), "IceAddedRatio": ("dmg_ice", 100),
    "ThunderAddedRatio": ("dmg_lightning", 100), "WindAddedRatio": ("dmg_wind", 100), "QuantumAddedRatio": ("dmg_quantum", 100),
    "ImaginaryAddedRatio": ("dmg_imaginary", 100),
}

# Mots-clés de stat (texte FR du jeu) → type d'effet du simulateur. Ordre : du plus précis au
# plus général ; on garde celui qui finit le plus près de la valeur.
MOTS = [
    (r"DGT d'ultime|DGT infligés par (?:son |l')ultime|DGT de l'ultime", "dmgUlt"),
    (r"DGT (?:de (?:la )?|infligés par (?:la |sa )?)compétence", "dmgSkill"),
    (r"DGT (?:infligés par (?:son |sa |l'|les |leur )?|d'|de l')ATQ normales?", "dmgBasic"),
    (r"DGT (?:infligés par (?:son |sa |l'|les |leur )?|d'|de l'|des )ATQ de suivi", "dmgFua"),
    (r"DGT sur la durée|dégâts sur la durée", "dmgDot"),
    (r"comidégâts", "dmgElation"),
    (r"DGT de rupture(?: extrême)?|DGT de super-rupture", "dmgRupture"),
    (r"DGT critiques", "cd"),
    (r"chances? de coup critique|taux de coup critique", "cr"),
    (r"ignor\w* (?:de )?\S*\s*(?:% )?de la DÉF|DÉF des? (?:cibles? |ennemis? )?(?:est |sont )?ignorée|réduit la DÉF|DÉF\s+(?:de la cible |des ennemis )?diminue", "defIgn"),
    (r"PÉN de RÉS", "resPen"),
    (r"DÉF (?:de la cible |des ennemis |de l'ennemi )?(?:est |sont )?réduite|DÉF (?:de la cible |des cibles |de l'ennemi )?diminue", "defIgn"),
    (r"DGT subis|subissent .{0,30}DGT", "vuln"),
    (r"Effet de Rupture", "brkPct"),
    (r"soins prodigués", "heal"),
    (r"taux de régénération d'énergie|régénération d'énergie", "errPct"),
    (r"chances d'appliquer des effets|chances d'application", "ehr"),
    (r"Allégresse", "elation"),
    (r"\bATQ\b(?! normale| de suivi)", "atkPct"),
    (r"\bPV max\b", "hpPct"),
    (r"\bDÉF\b", "defPct"),
    (r"\bVIT\b", "spdPct"),
    (r"DGT infligés|\bDGT\b", "dmg"),
]
EQUIPE = re.compile(r"tous les alliés|toutes les cibles alliées|tous les personnages alliés|l'équipe|tous les coéquipiers|alliés|alliées")
EXCLURE = re.compile(r"restaure|soign|bouclier|absorb|DGT additionnels|inflige|réduit les DGT subis|subis sont réduits|réduction des DGT|DGT qu'il subit|PV perdus|PV consommés|consomm|perd |chances de base|il y a \S+ de chances|probabilité", re.I)
# Phrases dont la condition n'arrive jamais sur un boss seul, ou ne dure qu'un instant.
JAMAIS = re.compile(r"élimin|nombre d'alliés|première attaque|premier tour|vague", re.I)
SEUIL = re.compile(r"inférieur|supérieur|égale? à|atteign|atteint|au moins|au-delà|chaque tranche|pour chaque \S+ ?%", re.I)
CUMULS = re.compile(r"(?:cumulable|cumulé|empilable) (#\d+\[i\]|\d+) fois|(?:cumulable|cumul\w*|empilable) jusqu'à (#\d+\[i\]|\d+) (?:fois|cumuls)|jusqu'à (#\d+\[i\]|\d+) cumuls|(?:maximum|max\.?) de (#\d+\[i\]|\d+) (?:cumuls|fois)")
PH = re.compile(r"#(\d+)\[(i|f\d*)\](%?)")


def val(tok, params):
    m = PH.fullmatch(tok)
    if m:
        return params[int(m.group(1)) - 1]
    return float(tok.replace(",", "."))


def phrases(texte):
    return [p.strip() for p in re.split(r"(?<=[.!])\s+|\n+", texte) if p.strip()]


def lire_effets(desc, rangs, sans):
    """desc : texte à #k[..] ; rangs : liste de listes de params (1 par superposition) ;
    sans : ensemble de valeurs déjà comptées dans les stats (par rang), à ignorer."""
    effets = []
    cum_prec = None
    liste = phrases(desc)
    for i_ph, ph in enumerate(liste):
        n_avant = len(effets)
        suivante = liste[i_ph + 1] if i_ph + 1 < len(liste) else ""
        cum_suiv = CUMULS.search(suivante) if re.match(r"(?:Cet effet|Cet état|Ce bonus|Il|Elle)\b", suivante) and len(PH.findall(suivante)) <= 1 else None
        if JAMAIS.search(ph):
            continue
        cum = CUMULS.search(ph) or (cum_prec if re.search(r"chaque cumul", ph, re.I) else None)
        cum_prec = CUMULS.search(ph)
        sans_condition = not re.search(r"Lorsqu|Après|Si |Quand|Pour chaque|pendant|contre|au début|en début|chaque fois|tant que|cumul", ph)
        prec = 0
        for m in PH.finditer(ph):
            k = int(m.group(1)) - 1
            avant = ph[prec:m.start()]
            prec = m.end()
            if not m.group(3):
                # valeurs sans % : énergie au départ seulement
                if re.search(r"énergie", ph[max(0, m.start() - 60):m.end() + 40]) and re.search(r"début du combat|entrée en combat|en début de combat", ph):
                    effets.append({"t": "energieDebut", "v": [r[k] for r in rangs], "cond": court(ph)})
                continue
            if cum and m.group(0) in cum.group(0):
                continue
            ctx = avant[-90:]
            apres = ph[m.end():m.end() + 40]
            if re.search(r"équivalente?s? à\s*$|à hauteur de\s*$", ctx) or re.search(r"chaque tranche|chaque point|par point", ph[:m.start()], re.I) or re.match(r"\s*(?:pour chaque|par) (?:point|tranche)|\s*du total|\s*de (?:ses|leurs|ces) PV|\s*des (?:soins|PV)", apres, re.I):
                continue  # bonus proportionnel (par point d'énergie, par tranche de VIT…)
            if SEUIL.search(ctx[-35:]) or re.match(r"\s*(?:ou (?:plus|moins)|par (?:point|tranche))", apres, re.I) or re.match(r"\s*/", apres):
                continue  # seuil ou proportionnel, pas un bonus
            if re.search(r"avanc", ctx):
                if re.search(r"début du combat|entrée en combat", ph):
                    effets.append({"t": "avance", "v": [r[k] for r in rangs], "cond": court(ph)})
                continue
            meilleur, pos = None, -1
            if re.match(r"\s*(?:de (?:la |sa |leur )?DÉF|de DÉF)", apres) and re.search(r"ignor|réduit|diminu", ctx, re.I):
                meilleur, pos = "defIgn", len(ctx)
            if meilleur is None:
                for motif, t in MOTS:
                    for mm in re.finditer(motif, ctx, re.I):
                        if mm.end() > pos:
                            meilleur, pos = t, mm.end()
            if re.search(r"ugmente(?:nt)? de\s*$", ctx) and (meilleur is None or len(ctx) - pos > 45):
                # « Augmente de X % les DGT critiques… » : la stat est juste après la valeur.
                proche, ou = None, 99
                for motif, t in MOTS:
                    mm = re.search(motif, apres[:14], re.I)
                    if mm and mm.start() < ou:
                        proche, ou = t, mm.start()
                if proche:
                    meilleur, pos = proche, len(ctx)
            if not meilleur:
                continue
            if EXCLURE.search(ctx[max(0, pos - 40):]):
                continue
            if meilleur != "defIgn" and re.search(r"réduit|diminu", ctx[max(0, pos - 25):], re.I):
                continue  # malus sur l'ennemi (VIT réduite…), pas un bonus
            v = [r[k] for r in rangs]
            if sans_condition and meilleur in sans and all(abs(abs(x) - abs(s)) < 1e-9 for x, s in zip(v, sans[meilleur])):
                continue  # déjà dans les stats du panneau
            if cum:
                n = [val(next(g for g in cum.groups() if g), r) for r in rangs]
                v = [a * b for a, b in zip(v, n)]
            e = {"t": meilleur, "v": [round(x, 5) for x in v], "cond": court(ph)}
            N = r"(#\d+\[i\]%?|\d+)"
            for motif, cle in ((r"VIT (?:du porteur )?(?:est )?supérieure? ou égale? à " + N, "spdMin"),
                               (r"chances de coup critique (?:actuelles )?(?:du porteur )?(?:sont |atteignent )?(?:supérieures? ou égales? à |au moins )?" + N, "crMin"),
                               (r"RÉS aux effets (?:du porteur )?(?:est )?supérieure? ou égale? à " + N, "resMin"),
                               (r"effet de Rupture (?:du porteur )?(?:est )?supérieur ou égal à " + N, "brkMin"),
                               (r"ATQ (?:du porteur )?(?:est )?supérieure? ou égale? à " + N, "atkMin")):
                mm = re.search(motif, ph[:m.start()], re.I)
                if mm and mm.group(1) != m.group(0):
                    tok = mm.group(1)
                    x = val(tok.rstrip("%"), rangs[0]) if tok.startswith("#") else float(tok)
                    e[cle] = round(x * 100, 2) if tok.startswith("#") else x
            if EQUIPE.search(ctx[max(0, pos - 70):]) or EQUIPE.search(ph[:ph.find(m.group(0))][-60:] if False else ""):
                e["equipe"] = True
            effets.append(e)
        if cum_suiv and not cum:
            # « … augmente de 5 %. Cet effet est cumulable 5 fois. » : cumuls max.
            for e in effets[n_avant:]:
                n = [val(next(g for g in cum_suiv.groups() if g), r) for r in rangs]
                e["v"] = [round(a * b, 5) for a, b in zip(e["v"], n)]
    return effets


def court(t):
    t = re.sub(r"<[^>]+>", "", t)
    return t if len(t) <= 160 else t[:157] + "…"


def remplir(desc, params):
    def sub(m):
        v = params[int(m.group(1)) - 1]
        if m.group(3):
            v *= 100
        s = f"{v:.1f}" if m.group(2).startswith("f") else (str(round(v)) if abs(v - round(v)) < 1e-6 else f"{v:g}")
        return s.replace(".", ",") + ("%" if m.group(3) else "")
    return PH.sub(sub, desc)


def stats_props(props_par_rang):
    out = {}
    for i, props in enumerate(props_par_rang):
        for p in props:
            if p["type"] in PROP:
                cle, f = PROP[p["type"]]
                out.setdefault(cle, [0] * len(props_par_rang))[i] += round(p["value"] * f, 4)
    return out


# Stat de panneau (clé site) → type d'effet, pour ne pas compter deux fois une valeur.
EQUIV = {"cd": "cd", "cr": "cr", "atk_pct": "atkPct", "hp_pct": "hpPct", "def_pct": "defPct", "spd_pct": "spdPct",
         "brk": "brkPct", "heal": "heal", "err": "errPct", "ehr": "ehr", "elation": "elation", "dmg": "dmg",
         **{f"dmg_{e}": "dmg" for e in ("physical", "fire", "ice", "lightning", "wind", "quantum", "imaginary")}}

cones_fr = charger(FR, "light_cones")
rangs_fr = charger(FR, "light_cone_ranks")
cones_en = charger(EN, "light_cones") if os.path.isdir(EN) else {}
promo = charger(FR, "light_cone_promotions")


def base80(pid):
    p = promo.get(pid)
    if not p:
        return None
    v = p["values"][-1]
    return {k: round(v[k]["base"] + v[k]["step"] * 79, 1) for k in ("hp", "atk", "def")}


sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from corrections_cones import CORR, CORR_SETS, VIT_BASE  # noqa: E402

OPTS = ("equipe", "cible", "si", "debut", "seuil", "spdMin", "brkMin", "crMin", "ehrMin", "atkMin", "energieMin", "elationMin", "parEnergie", "parVit", "parCd", "auDela", "plafondV")


def effets_relus(liste, rangs):
    """Effets relus à la main (corrections_cones.py) → format du simulateur, par superposition."""
    out = []
    for item in liste:
        t, p, o = (item + ({},))[:3] if len(item) == 2 else item
        v = []
        for r in rangs:
            x = r[p - 1]
            if o.get("n"):
                x *= r[o["n"] - 1]
            x *= o.get("x", 1)
            v.append(round(x, 6))
        e = {"t": t, "v": v, "relu": True}
        if o.get("plafond"):
            e["plafondV"] = [round(r[o["plafond"] - 1], 6) for r in rangs]
        for k in OPTS:
            if k in o:
                e[k] = list(o[k]) if isinstance(o[k], tuple) else o[k]
        out.append(e)
    return out


CONES = {}
for cid, c in cones_fr.items():
    r = rangs_fr[cid]
    st = stats_props(r["properties"])
    sans = {EQUIV[k]: [x / 100 for x in v] for k, v in st.items() if k in EQUIV}
    CONES[cid] = {
        "nom": c["name"], "nomEn": cones_en.get(cid, {}).get("name", c["name"]), "voie": VOIES.get(c["path"], c["path"]),
        "r": c["rarity"], "base": base80(cid), "passif": r["skill"], "stats": st,
        "effets": effets_relus(CORR[cid], r["params"]) if cid in CORR else lire_effets(r["desc"], r["params"], sans),
        "relu": cid in CORR,
        "textes": [remplir(r["desc"], p) for p in r["params"]],
    }
    if cid in VIT_BASE:
        CONES[cid]["stats"]["spd"] = [round(p[VIT_BASE[cid] - 1], 2) for p in r["params"]]

sets_fr = charger(FR, "relic_sets")
sets_en = charger(EN, "relic_sets") if os.path.isdir(EN) else {}
SETS = {}
for sid, s in sets_fr.items():
    planaire = len(s["desc"]) == 1
    deux = stats_props([s["properties"][0]])
    quatre = stats_props([s["properties"][1]]) if len(s["properties"]) > 1 else {}
    effets = []
    for i, d in enumerate(s["desc"]):
        # Valeurs littérales → pseudo-paramètres, pour réutiliser la lecture des cônes.
        params = []

        def ph(m):
            params.append(float(m.group(1).replace(",", ".")) / 100)
            return f"#{len(params)}[i]%"
        modele = re.sub(r"(\d+(?:[,.]\d+)?)\s?%", ph, d)
        props = stats_props([s["properties"][i]]) if i < len(s["properties"]) else {}
        sans = {EQUIV[k]: [x / 100] for k, x2 in props.items() for x in x2 if k in EQUIV}
        for e in lire_effets(modele, [params], sans):
            e["v"] = e["v"][0]
            e["piece"] = 2 if i == 0 else 4
            effets.append(e)
    if sid in CORR_SETS:
        effets = []
        for item in CORR_SETS[sid]:
            piece, t, v, o = (item + ({},))[:4] if len(item) == 3 else item
            e = {"t": t, "v": round(v * o.get("x", 1), 6), "piece": piece, "relu": True}
            for k in OPTS:
                if k in o:
                    e[k] = o[k]
            effets.append(e)
    SETS[sid] = {
        "relu": sid in CORR_SETS,
        "nom": s["name"], "nomEn": sets_en.get(sid, {}).get("name", s["name"]), "planaire": planaire,
        "deux": {k: v[0] for k, v in deux.items()}, "quatre": {k: v[0] for k, v in quatre.items()}, "effets": effets,
        "textes": s["desc"],
    }

entete = """/**
 * equipement-jeu.js — GÉNÉRÉ par tools/extraire_equipement.py (données du jeu 4.7) : ne pas éditer.
 * Tous les cônes et tous les sets : stats du panneau exactes, effets conditionnels lus dans les
 * textes (conditions supposées remplies, cf. l'en-tête de l'outil).
 */
"""
with open(SORTIE, "w", encoding="utf-8") as f:
    f.write(entete)
    f.write("export const CONES_JEU = " + json.dumps(CONES, ensure_ascii=False, separators=(",", ":")) + ";\n")
    f.write("export const SETS_JEU = " + json.dumps(SETS, ensure_ascii=False, separators=(",", ":")) + ";\n")
n_e = sum(1 for c in CONES.values() if c["effets"])
print(f"{len(CONES)} cônes ({n_e} avec effets lus), {len(SETS)} sets ({sum(1 for s in SETS.values() if s['effets'])} avec effets lus) → {SORTIE} ({os.path.getsize(SORTIE) // 1024} Ko)")
