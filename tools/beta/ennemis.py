"""Ennemis et saisons de la bêta 5.0 (appelé par extraire.py). PV, VIT, robustesse : mêmes calculs que tools/extraire_modes.py.
Aucune source ne publie les multiplicateurs de DGT : ils viennent de la même attaque dans le jeu actuel, sinon d'attaques comparables (voir JUMELLES et degats)."""
import json, os
from statistics import median

ELEM = {"Physical": "phys", "Fire": "fire", "Ice": "ice", "Thunder": "light", "Wind": "wind", "Quantum": "quantum", "Imaginary": "imag"}
ELEM_FR = {"Physical": "physique", "Fire": "feu", "Ice": "glace", "Thunder": "foudre", "Wind": "vent", "Quantum": "quantique", "Imaginary": "imaginaire"}
CIBLES = {"unique": "une cible", "diffusion": "une cible et ses voisines", "tous": "toute l'équipe"}
U, D, A = "unique", "diffusion", "tous"
NIAN = [6023030, 6023010, 6023020]
AIMANT = [
    (1, U, "Inflige des DGT quantiques à une cible."),
    (2, A, "Inflige des DGT quantiques à toutes les cibles."),
    (3, A, "Dans l'état « Aimanté », inflige des DGT quantiques à toutes les cibles et réduit leur énergie d'un pourcentage par cumul d'« Encoche ». Il vise ensuite le dernier attaquant avec « Hypothermic Touch », puis utilise « Seeking Embrace ». Dans l'état « Enregistrement », il perd des PV selon les DGT enregistrés, puis inflige des DGT quantiques mineurs à toutes les cibles s'il est encore en vie. Cette capacité retire l'état « Aimanté » ou « Enregistrement », sauf si elle est déclenchée par « Encoche »."),
    (10, None, "Entre dans l'état « Aimanté », restaure toute sa robustesse et dissipe ses malus de contrôle. Chaque attaque subie donne 1 cumul d'« Encoche ». À 15 cumuls, s'il est encore « Aimanté », il dissipe ses malus de contrôle et utilise aussitôt « Murmurs on Repeat ». Les cumuls disparaissent à la fin de son tour."),
    (11, None, "Dans l'état « Aimanté », les DGT de contre-rupture réduisent beaucoup plus sa robustesse. Une Rupture de faiblesse retire cet état, le fait passer dans l'état « Enregistrement » et retarde sa prochaine action, où il utilise « Murmurs on Repeat ». Un pourcentage des DGT subis est alors enregistré, plus élevé pour les DGT de contretemps. Si les DGT enregistrés atteignent ses PV actuels, il utilise aussitôt « Murmurs on Repeat »."),
]
# id : (nom français provisoire, [(n° de capacité, cible, texte français)])
FICHES = {
    3024024: ("Luciole aux braises persistantes", [
        (12, U, "Inflige des DGT de feu mineurs à une cible."), (13, D, "Inflige des DGT de feu mineurs à une cible et aux cibles adjacentes."),
        (14, A, "Inflige des DGT de feu mineurs à toutes les cibles."),
        (16, A, "Inflige des DGT de feu à toutes les cibles, avec de fortes chances de les brûler."),
        (11, None, "Au début du combat, invoque 4 « Aiguillons inférieurs » et place « Déferlante de l'Essaim » dans l'ordre d'action, qui en invoque d'autres. Chaque Aiguillon inférieur vaincu donne 1 cumul de « Braises de l'Essaim ». Au maximum de cumuls, cette unité joue aussitôt et utilise « Secondary Combustion ». Un Aiguillon inférieur vaincu, ou en Rupture, lui inflige des DGT de robustesse massifs. Elle ne peut pas subir de Rupture avant « Secondary Combustion »."),
        (15, None, "Consomme ses PV pour entrer en « Combustion secondaire » et dissipe « Faiblesses protégées ». Elle devient bien plus puissante, mais chaque attaque consomme ses PV."),
        (17, None, "En « Combustion secondaire », embrase le terrain et les points de compétence. Consommer un point embrasé fait perdre des PV et inflige des DGT de feu supplémentaires. Les soins reçus d'une autre unité sont fortement réduits."),
        (18, None, "Une Rupture de faiblesse dissipe « Combustion secondaire », ce qui rend tous les points de compétence."),
        (1, U, "Phase 2. Inflige des DGT de feu mineurs à une cible."), (2, D, "Phase 2. Inflige des DGT de feu mineurs à une cible et aux cibles adjacentes."),
        (3, U, "Phase 2. Inflige des DGT de feu à une cible."),
        (4, None, "Phase 2. Entre dans l'état « Rempart de chitine » : sa robustesse max augmente et se restaure, elle ne peut plus être réduite normalement et les DGT subis par tous les ennemis baissent. Les DGT de contre-rupture réduisent beaucoup plus la robustesse. Une Rupture dissipe cet état."),
        (5, A, "Phase 2. Inflige des DGT de feu massifs à toutes les cibles."),
        (6, None, "Phase 2. Augmente la VIT des « Aiguillons juvéniles »."),
        (7, None, "Phase 2. Une partie des PV perdus devient « Corrosion », rendue en PV par « Primordial Tide, Swarm of Death »."),
        (9, None, "Phase 2. Invoque 4 « Aiguillons juvéniles » qui partagent ses PV et lui transmettent les DGT de robustesse. Leur Rupture ou contre-rupture lui inflige des DGT de robustesse massifs. Chaque attaque d'un Aiguillon juvénile donne 1 cumul d'« Instinct mortel » ; au maximum, elle joue aussitôt et utilise « Primordial Tide, Swarm of Death »."),
        (8, None, "Phase 2. « Rempart de chitine » embrase le terrain. Quand il est dissipé, « Corrosion » disparaît.")]),
    5023024: ("Descendant du théophage", [
        (1, U, "Inflige des DGT de feu mineurs à une cible, avec de fortes chances de réduire sa DÉF."),
        (7, None, "Dans l'état « Imitation : voracité frénétique », chaque attaque de feu reçue augmente les PV max restaurables des personnages en « Dévoration » et réduit les cumuls de « Voracité frénétique » du boss. Après un certain nombre d'attaques de feu, l'état disparaît et inflige des DGT au boss et à cette unité.")]),
    5024020: ("Final : Rejeton du théophage", [
        (1, U, "Inflige des DGT de feu mineurs à une cible, avec de fortes chances de réduire sa DÉF."), (4, A, "Inflige des DGT de feu mineurs à toutes les cibles."),
        (11, A, "Attaque avec le « Descendant du théophage » et inflige des DGT de feu massifs à toutes les cibles. Le Descendant est ensuite vaincu."),
        (2, None, "Gagne « Voracité frénétique », met tous les personnages en « Dévoration » et invoque un « Descendant du théophage », ou restaure celui qui est présent. « Repu » est ajouté à l'ordre d'action : à son tour, le boss utilise « Beckoning of the Feast » puis ces états disparaissent."),
        (3, None, "Quand « Voracité frénétique » est dissipée, tous les personnages gagnent de la PÉN de RÉS à tous les types et l'action du boss est retardée."),
        (7, None, "Dans l'état « Voracité frénétique », son ATQ augmente et les DGT subis baissent beaucoup. Après un certain nombre d'attaques reçues, l'état est dissipé et le boss subit une partie des DGT reçus pendant cet état, davantage pour les DGT de feu."),
        (8, None, "Utilise « Feast of the Living Offering » quand ses PV descendent sous un certain seuil.")]),
    6002010: ("Veilleur du feu de camp", [
        (2, U, "Inflige des DGT physiques à une cible, avec une chance de l'étourdir. Plus il a de cumuls de « Résonance », plus les DGT et les chances d'étourdir augmentent. Retire ensuite l'état « Sonorité »."),
        (1, None, "Entre dans l'état « Sonorité » : les DGT subis baissent et chaque attaque reçue donne de la « Résonance ». Pendant le Chœur de la Finalité, entre plutôt dans l'état « Désaccordé »."),
        (3, None, "Quand le Chœur de la Finalité commence, passe dans l'état « Désaccordé » : il ne peut plus agir et chaque attaque reçue réduit sa « Résonance ». À 0, il subit aussitôt une Rupture et perd un pourcentage de ses PV.")]),
    6002020: ("Combattant du feu de camp", [
        (1, U, "Inflige des DGT imaginaires à une cible."), (2, A, "Inflige des DGT imaginaires à toutes les cibles et réduit les points de compétence de l'équipe."),
        (3, None, "Possède en permanence une « Barrière sonore » qui réduit les DGT subis. Le Chœur de la Finalité la dissipe et rend l'unité vulnérable ; elle revient à la fin du Chœur.")]),
    6012010: ("Faiseur de derniers mots", [
        (1, U, "Inflige des DGT quantiques mineurs à une cible."),
        (2, None, "Entre dans l'état « Inspiration » et galvanise ses alliés, dont l'action avance quand ils sont attaqués. Des DGT de contre-rupture ou une Rupture dissipent cet état et retardent l'action de tous ses alliés.")]),
    6013010: ("Enregistreur égaré", AIMANT + [(13, None, "Dans l'état « Aimanté », les DGT subis baissent beaucoup. Quand une Rupture met fin à cet état, il subit un pourcentage des DGT reçus pendant l'état, plus élevé pour les DGT de contre-rupture.")]),
    6014010: ("Final : Enregistreur égaré", AIMANT + [(13, None, "Entre dans l'état « Aimanté » au début de chaque phase : les DGT subis baissent beaucoup. Quand une Rupture met fin à cet état, il subit un pourcentage des DGT reçus pendant l'état, plus élevé pour les DGT de contre-rupture.")]),
    6023010: ("Faux cœur palpitant", [(1, U, "Inflige des DGT imaginaires à une cible."), (2, A, "Inflige des DGT imaginaires à toutes les cibles.")]),
    6023020: ("Griffe droite de la complainte", [(1, A, "Inflige des DGT imaginaires mineurs à toutes les cibles.")]),
    6023030: ("Griffe gauche du nocturne", [(1, U, "Inflige des DGT imaginaires à une cible.")]),
    6024010: ("« Bête Nian »", [
        (4, A, "Inflige des DGT imaginaires à toutes les cibles."), (6, A, "Inflige des DGT imaginaires massifs à toutes les cibles."),
        (7, None, "Tant que le « Faux cœur palpitant » et les deux griffes ne sont pas tous vaincus, la Bête Nian ne peut pas être ciblée et ne subit pas de DGT."),
        (1, None, "Met le « Faux cœur palpitant » dans l'état « Forte »."), (2, None, "Met la « Griffe droite de la complainte » dans l'état « Forte »."),
        (3, None, "Met la « Griffe gauche du nocturne » dans l'état « Forte »."), (5, None, "Met toutes ses parties dans l'état « Forte »."),
        (9, None, "Les parties accumulent de la « Liesse » en agissant, davantage dans l'état « Forte ». À un certain niveau, la Bête utilise aussitôt « Midnight Trill » ou « Dimstar Curtain Call »."),
        (10, None, "Dans l'état « Forte », la robustesse d'une partie ne peut pas être réduite, ses DGT augmentent et ses PV se restaurent quand ils tombent à 1. Les DGT de contretemps dissipent cet état bien plus vite ; la partie subit alors des DGT massifs et son action est retardée."),
        (11, None, "Pendant le Chœur de la Finalité, un allié qui attaque une partie dans l'état « Forte » gagne « Groove » et inflige plus de DGT. Quand tous les alliés l'ont, l'équipe gagne de l'énergie de la Finalité, plus de DGT et plus de DGT de contretemps.")]),
    6042020: ("Grenouille à cymbales du dernier jour", [
        (1, U, "Inflige des DGT quantiques à une cible, avec de fortes chances d'appliquer « Son trouble : léger »."),
        (2, None, "Vaincue dans l'état « Bruit blanc », inflige des DGT quantiques à toutes les cibles, avec de fortes chances d'appliquer « Son trouble : fort »."),
        (3, None, "Commence le combat dans l'état « Bruit blanc », dissipé par des dégâts sur la durée ou des DGT de contretemps.")]),
    8002110: ("Poff", [
        (1, U, "Inflige des DGT physiques mineurs à une cible."), (2, None, "Inflige des DGT physiques à tous ses alliés selon sa charge de « Note finale »."),
        (3, None, "Les PV perdus deviennent « Note finale ». Au maximum, ou quand il est vaincu, il utilise « Meow... So Mad! » puis quitte le combat. Pendant le Chœur de la Finalité, ces DGT et ceux qu'il subit augmentent.")]),
    8002130: ("Poff (blues)", [
        (1, U, "Inflige des DGT physiques mineurs à une cible."), (2, None, "Inflige des DGT physiques à tous ses alliés selon sa charge de « Note finale (blues) »."),
        (3, None, "Les DGT subis sont réduits et les DGT de robustesse deviennent « Note finale (blues) ». Au maximum, ou quand il est vaincu, il utilise « Meow... So Mad! » puis quitte le combat. Pendant le Chœur de la Finalité, ces DGT et les DGT de robustesse subis augmentent.")]),
    8032011: ("Sbire : personnel de terrain", [(1, U, "Inflige des DGT physiques mineurs à une cible.")]),
    8032021: ("Sbire : personnel de sécurité", [(1, D, "Inflige des DGT physiques mineurs à une cible et aux cibles adjacentes.")]),
    8034020: ("Opale de l'Usure (Dix cœurs de pierre)", [
        (1, D, "Inflige des DGT de feu mineurs à une cible et aux cibles adjacentes."), (2, A, "Inflige des DGT de feu à toutes les cibles."), (5, A, "Inflige des DGT de feu massifs à toutes les cibles."),
        (8, None, "Possède un « Bouclier fiscal » qui réduit les DGT subis hors Rupture. Après sa restructuration, invoque un « Employé vedette » et ne peut plus être ciblé tant que celui-ci est présent."),
        (7, None, "Invoque des Sbires. En « Restructuration », utilise « Asset Restructuring » dès qu'il n'y a plus de Sbire."),
        (3, None, "Augmente ses barres de robustesse selon le nombre de Sbires absorbés."),
        (4, None, "Termine sa restructuration et gagne de la VIT, jusqu'à sa prochaine Rupture. Celle-ci réduit alors ses PV, vainc les Sbires et l'Employé vedette et augmente les DGT qu'il subit.")]),
}
# DGT des attaques : la bêta n'en publie aucun. Même attaque (nom et texte anglais identiques) chez un ennemi de la 4.8 : ses valeurs, lues dans le jeu.
# (ennemi, n) : (capacité du jeu, rang du multiplicateur, rang de celui des voisins). Sam : valeurs en « Combustion secondaire ».
SAM, ESSAIM, THEO, TERRAIN, SECU = (("Sam, le Chasseur de Stellaron", "Stellaron Hunter: Sam"), ("Messager de la mort : Cauchemar de l'Essaim", "Harbinger of Death: Swarm Nightmare"),
                                    ("Rejeton du théophage", "God-Devourer Offspring"), ("Agent de terrain", "Grunt: Field Personnel"), ("Agent de sécurité", "Grunt: Security Personnel"))
JUMELLES = {(3024024, 12): (302402001, 0, None, SAM), (3024024, 13): (302402002, 2, 3, SAM), (3024024, 14): (302402003, 0, None, SAM), (3024024, 16): (302402005, 0, None, SAM),
            (3024024, 1): (302403001, 0, None, ESSAIM), (3024024, 2): (302403002, 0, 1, ESSAIM), (3024024, 3): (302403003, 0, None, ESSAIM), (3024024, 5): (302403005, 0, None, ESSAIM),
            (5023024, 1): (502302001, 0, None, THEO), (5024020, 1): (502302001, 0, None, THEO), (5024020, 4): (502302004, 0, None, THEO),
            (8032011, 1): (803201001, 0, None, TERRAIN), (8032021, 1): (803202001, 0, 1, SECU)}
PETITS = 4  # Cauchemar de l'Essaim : une frappe de plus par Aiguillon juvénile, 4 invoqués, dernier paramètre de l'attaque
# Ordre des attaques. Glowfly : celui de Sam en Combustion (deux actions par tour), puis celui du Cauchemar de l'Essaim (03, 01, 02, et 05 une fois par boucle).
ORDRE = {3024024: [12, 16, 14, 13, 3, 1, 2, 5]}
PHASES = {3024024: lambda n: [1] if n >= 11 else [2]}
OU = {3024024: "Fantômes de l'apocalypse — bêta 5.0", 6002010: "Mémoire du Chaos — bêta 5.0", 6013010: "Mémoire du Chaos — bêta 5.0", 6024010: "Mémoire du Chaos — bêta 5.0",
      6023010: "Mémoire du Chaos — bêta 5.0", 6023020: "Mémoire du Chaos — bêta 5.0", 6023030: "Mémoire du Chaos — bêta 5.0"}
SOURCE = "Données de la bêta 5.0 (hsr.nanoka.cc, 4.8.52)"
BENEDICTION_1 = [
    ("beta1", "Fission de la Finalité", "Finality Fission", "Augmente les DGT critiques des DGT de contre-rupture infligés par tous les alliés de 40%, et de 40% supplémentaires pendant le Chœur de la Finalité.",
     "CRIT DMG of Contra-Break DMG dealt by all allies increases by 40%, and it additionally increases by 40% during Finality Chorus."),
    ("beta2", "Regard perçant", "Piercing Glare", "Les DGT de compétence infligés par tous les alliés ignorent 25% de la RÉS à tous les types de la cible ennemie.",
     "Skill DMG dealt by all allies ignores 25% of the enemy target's All-Type RES."),
]
BRAISES = ("Lorsqu'une cible ennemie qui bénéficie de Protection inébranlable subit une Rupture de faiblesse, dissipe les malus de contrôle de toutes les cibles alliées, avance leur action de 100% et remplit l'énergie de la Finalité.\nLes DGT de compétence subis par toutes les cibles ennemies augmentent de 15%, et leurs DGT de contretemps subis de 25%.",
           "When an enemy target with \"Steadfast Safeguard\" is Weakness Broken, dispels control debuffs for all ally targets, advances their actions by 100%, and fully charges allies' Finality Energy.\nSkill DMG taken by all enemy targets increases by 15% and Contra-Time DMG taken by all enemy targets increases by 25%.")
TURBULENCE = ("Augmente les DGT critiques du personnage en position 1 dans l'équipe de 60%.\nAu début de chaque vague ou cycle, l'équipe gagne 300 points d'énergie de la Finalité.",
              "The CRIT DMG of the character in position 1 of the ally lineup increases by 60%.\nAt the start of each wave or Cycle, gains a fixed amount of 300 Finality Energy.")
ico = lambda m: os.path.basename(m["image_path"])[:-4]
nb = lambda v: f"{v:,}".replace(",", "\u202f") if isinstance(v, int) else str(v).replace(".", ",")
pc = lambda v: f"{round(v * 100)} %"


def construire(src, site, paire):
    lire = lambda n: json.load(open(os.path.join(src, "..", n), encoding="utf-8"))
    ref = lambda n: json.load(open(os.path.join(site, "data/modes", n), encoding="utf-8"))
    HL = {(h["HardLevelGroup"], h["Level"]): h for h in lire("HardLevelGroup.json")}
    EG = {e["EliteGroup"]: e for e in lire("EliteGroup.json")}
    MV = {c["Id"]: (m, c) for m in lire("monstervalue.json").values() for c in m["child"]}
    site_ennemis = ref("ennemis.json")
    connus = {e["id"]: (e, *k.split("@")[1].split(".")) for k, e in site_ennemis.items()}
    ennemis, capacites, index, fiches = {}, {}, [], {}
    site_capas = ref("capacites.json")
    rangs = {str(i): e["rang"] for e in site_ennemis.values() for i in e["competences"]}
    force = lambda t: next((m for m in ("mineurs", "massifs") if m in t[:80]), "")
    # Attaque nouvelle : médiane des attaques du jeu de même rang, même cible et même force annoncée (« mineurs », rien, « massifs »).
    familles = {}
    for i, c in site_capas.items():
        p, t = c["params"], c.get("texte") or ""
        if c["elem"] and t.startswith("Inflige des DGT") and p and 0.5 <= p[0] <= 12:
            familles.setdefault((rangs.get(i), c["cible"], force(t)), []).append((p[0], p[1] if c["cible"] == "diffusion" and len(p) > 1 and 0 < p[1] <= p[0] else None))

    def degats(tid, n, cible, texte, rang):
        """Multiplicateurs d'une attaque et leur origine : { mult, adj, effets, malus }, phrase française, phrase anglaise."""
        if (tid, n) in JUMELLES:
            i, a, b, (fr, en) = JUMELLES[tid, n]
            c = site_capas[str(i)]
            p = c["params"]
            plus = PETITS * p[-1] if 302403001 <= i <= 302403005 else 0
            x = {"mult": round(p[a] + plus, 2), "effets": c.get("effets") if tid != 3024024 else [], "malus": [{k: v for k, v in m.items() if k != "si"} for m in c.get("malus") or []]}
            if b is not None:
                x["adj"] = round(p[b] + plus, 2)
            return x, f"Estimation : « {fr} » a la même attaque dans le jeu actuel.", f"Estimate: \"{en}\" has the same attack in the current game."
        l = familles[rang, cible, force(texte)]
        if len(l) < 10:  # trop peu d'exemples : toutes les forces du même rang et de la même cible
            l = [v for k, w in familles.items() if k[:2] == (rang, cible) for v in w]
        x = {"mult": round(median(v for v, _ in l), 2)}
        if cible == D:
            x["adj"] = round(x["mult"] * median(b / a for a, b in l if b), 2)
        return x, f"Estimation : milieu des {len(l)} attaques comparables du jeu actuel.", f"Estimate: middle value of {len(l)} comparable attacks in the current game."

    def stats(mid, niv, hlg, elite):
        m, c = MV[mid]
        r = lambda k: HL[(hlg, niv)].get(k + "Ratio", 1) * EG[elite].get(k + "Ratio", 1)
        return {"niveau": niv, "pv": round(m["HPBase"] * (c["HPModifyRatio"] or 1) * r("HP")), "atq": round(m["AttackBase"] * (c["AttackModifyRatio"] or 1) * r("Attack"), 1),
                "def": round(m["DefenceBase"] * (c["DefenceModifyRatio"] or 1) * r("Defence")), "vit": round((m["SpeedBase"] or 0) * (c["SpeedModifyRatio"] or 1) * r("Speed") + (c["SpeedModifyValue"] or 0), 2),
                "robustesse": round((m["StanceBase"] or 0) * (c["StanceModifyRatio"] or 1) * r("Stance") / 3, 1), "resEffets": round((m["StatusResistanceBase"] or 0) + (HL[(hlg, niv)].get("StatusResistance") or 0), 3)}

    def ennemi(mid, niv, hlg, elite, plus=()):
        cle = f"{mid}@{niv}.{hlg}.{elite}"
        if cle in ennemis:
            return cle
        if mid in connus:  # déjà dans le jeu : seules ses statistiques changent avec la rencontre
            e, _, _, g0 = connus[mid]
            st = stats(mid, niv, hlg, elite)
            st["robustesse"] = round(e["robustesse"] * EG[elite]["StanceRatio"] / EG.get(int(g0), {}).get("StanceRatio", 1), 1)  # valeur du jeu : la source oublie StanceModifyValue
            ennemis[cle] = {**e, **st}
            autre = lambda k: ennemi(int(k.split("@")[0]), niv, hlg, elite)
            if e.get("invocations"):
                ennemis[cle]["invocations"] = [autre(k) for k in e["invocations"]]
            if e.get("invocVar"):
                ennemis[cle]["invocVar"] = {n: autre(k) for n, k in e["invocVar"].items()}
            return cle
        tid = next(t for t in FICHES if str(mid).startswith(str(t)) or MV[mid][0] is MV[t][0])
        m = json.load(open(os.path.join(src, "monster", f"{tid}.json"), encoding="utf-8"))
        c, base = m["child"][0], m["child"][0]["skill_list"][0]["id"] // 100 * 100
        sk = {s["id"]: s for s in c["skill_list"]}
        coups = []
        for n, cible, texte in sorted(FICHES[tid][1], key=lambda x: ORDRE[tid].index(x[0]) if x[0] in ORDRE.get(tid, []) else 99):
            s = sk[base + n]
            if not cible:
                continue
            coups.append(s["id"])
            d, dit, dit_en = degats(tid, n, cible, texte.replace("Phase 2. ", ""), m["rank"])
            paire(dit, dit_en)
            capacites[str(s["id"])] = {"id": s["id"], "nom": s["skill_name"], "elem": ELEM[s["damage_type"]], "params": [d["mult"]] + ([d["adj"]] if "adj" in d else []), "energie": s.get("sp_hit_base") or 0, "retard": 1, "cd": 1, "icd": 1,
                                       "cle": f"Beta{n:02d}", "phases": PHASES[tid](n) if tid in PHASES else [1], "cible": cible, "texte": "", "effets": [], **{k: v for k, v in d.items() if v}, "dgtLu": "estimé", "estime": dit}
        comp = list(coups)
        if tid == 3024024:  # seul paramètre publié du boss : Protection inébranlable
            capacites["302402419"] = {"id": 302402419, "nom": "SkillEX01", "elem": None, "params": [0.5, 1, 1.5], "energie": 0, "retard": 1, "cd": 1, "icd": 1, "cle": "SkillEX01", "phases": [1], "cible": "autre", "texte": "", "effets": []}
            comp.append(302402419)
        ennemis[cle] = {"id": mid, "nom": FICHES[tid][0], "beta": True, "rang": m["rank"], **stats(mid, niv, hlg, elite), "vitFixe": 0, "faiblesses": [ELEM[x] for x in c["stance_weak_list"]],
                        "res": {ELEM[d["damage_type"]]: d["value"] for d in c["damage_type_resistance"] or []}, "resControle": {}, "competences": comp, "sequence": coups, "ia": None, **({"actions": 2} if tid == 3024024 else {}),
                        "delaiInitial": m["initial_delay_ratio"] or 0, "icone": ico(m), "figure": ico(m), **({"barresRobustesse": m["stance_count"]} if m["stance_count"] > 1 else {})}
        return cle

    def vague(e, liste):
        l = [ennemi(x, e["level"], e["hard_level_group"], e["elite_group"]) for x in liste]
        # La Bête Nian se bat avec ses trois parties : elle ne devient ciblable qu'une fois toutes vaincues.
        return [k for x, c in zip(liste, l) for k in ([ennemi(p, e["level"], e["hard_level_group"], e["elite_group"]) for p in NIAN] if x == 6024010 else []) + [c]]

    def moitie(e, faibles):
        return {"faiblesses": [ELEM[x] for x in faibles], "niveau": e["level"], "vagues": [vague(e, list(v.values())) for v in e["monster_list"]]}

    # Fantômes de l'apocalypse 3024, difficulté 4 et nœud supplémentaire.
    boss = lire("t_boss_3024.json")
    vieux = {b["nom"]: b for s in ref("ombre.json") for l in s["buffsAuChoix"] for b in (l if isinstance(l, list) else [l])}
    s4, s5 = boss["level"][3], boss["level"][4]
    pts = lambda l: [f"Obtenir {c['param']} points" for c in l]
    paire("Chevalier éphémère", "Mayfly Knight"), paire("Chevalier éphémère : difficulté 4", "Mayfly Knight: Difficulty 4")
    paire(*BRAISES), paire(*TURBULENCE)
    for _, n, en, t, ten in BENEDICTION_1:
        paire(n, en), paire(t, ten)
    ombre = {"id": 3024, "nom": "Chevalier éphémère", "beta": True, "dates": {"debut": "2027-02-08 04:00:00", "fin": "2027-04-08 04:00:00"},
             "buffsAuChoix": [[{"id": i, "nom": n, "texte": t} for i, n, _, t, _ in BENEDICTION_1] + [vieux["Tempête rapide"]], [vieux[n] for n in ("Terre de fertilité", "Génie littéraire", "Félicité rayonnante")],
                              [vieux[n] for n in ("Heure magique", "Empire de la richesse", "Chute de la cité des démons")]],
             "etages": [{"id": 30244, "nom": "Chevalier éphémère : difficulté 4", "etage": 4, "objectifs": pts(s4["challenge"]), "buff": {"id": "beta3024", "nom": "Braises destructrices", "texte": BRAISES[0]},
                         "moities": [moitie(s4["event_id_list1"][0], s4["damage_type1"]), moitie(s4["event_id_list2"][0], s4["damage_type2"])]},
                        {"id": 30245, "nom": "Nœud supplémentaire", "etage": 99, "apres": 30244, "objectifs": pts(s5["challenge"]), "objectifSpecial": f"Obtenir {s5['challenge_special']['param']} points",
                         "moities": [moitie(s5["event_id_list"][0], s5["damage_type"])]}]}
    # Mémoire du Chaos 1039. Dates : la source ne donne qu'une période de test ; la saison suit la 1038, six semaines comme les autres.
    maze = lire("maze1039.json")
    ROM = "I II III IV V VI VII VIII IX X XI XII".split()
    cyc = lambda l: [f"Gagner avec au moins {c['param']} cycles restants" for c in l[:2]] + ["Pas plus de 0 personnage à terre"]
    paire("Nouvel An de Taiping", "Taiping New Year")
    etages = []
    for i, l in enumerate(maze[:12]):
        nom = f"Nouvel An de Taiping ({ROM[i]})"
        paire(nom, f"Taiping New Year ({ROM[i]})")
        etages.append({"id": l["id"], "nom": nom, "etage": i + 1, "cycles": l["countdown"], "objectifs": cyc(l["challenge"]), "buff": {"id": "beta1039", "nom": "Turbulence mémorielle", "texte": TURBULENCE[0]},
                       "moities": [moitie(l[f"event_id_list{k}"][0], l[f"damage_type{k}"]) for k in (1, 2)]})
    x = maze[12]
    etages.append({"id": x["id"], "nom": "Nœud supplémentaire", "etage": 99, "apres": x["pre_id"], "objectifs": cyc(x["challenge"]), "objectifSpecial": f"Obtenir 3 étoiles et gagner avec {x['challenge_special']['param']} cycles ou plus restants",
                   "moities": [moitie(x["event_id_list"][0], x["damage_type"])], "cycles": x["countdown"]})
    chaos = {"id": 1039, "nom": "Nouvel An de Taiping", "beta": True, "dates": {"debut": "2027-03-08 04:00:00", "fin": "2027-04-19 04:00:00"}, "etages": etages}

    # Fiches « Infos du jeu », ennemis absents des deux saisons compris (niveau 95, sans groupe d'élite).
    pris = {e["id"] for e in ennemis.values()}
    for tid, (nom, caps) in FICHES.items():
        m = json.load(open(os.path.join(src, "monster", f"{tid}.json"), encoding="utf-8"))
        paire(nom, m["name"])
        cle = next((k for k, e in ennemis.items() if e["id"] == tid or MV[e["id"]][0] is MV[tid][0]), None) or ennemi(tid, 95, 1, 1)
        s, sk = ennemis[cle], {x["id"]: x for x in m["child"][0]["skill_list"]}
        base, g = m["child"][0]["skill_list"][0]["id"] // 100 * 100, OU.get(tid, "Bêta 5.0 — hors des modes")
        det = []
        for n, cible, t in caps:
            y = sk[base + n]
            en = nettoyer(y["skill_desc"])
            paire(t, en)
            el = f" Élément : {ELEM_FR[y['damage_type']]}." if cible else ""
            det.append({"cle": f"{'coup' if cible else 'passif'}-{y['id']}", "groupe": "Coups" if cible else "Passifs", "titre": y["skill_name"], "jeu": f"« {y['skill_name']} » — {t}{el}" + (f" Cible : {CIBLES[cible]}." if cible else ""),
                        **({"estime": capacites[str(y["id"])]["estime"]} if cible else {}),
                        "sim": f"DGT : ATQ de l'ennemi × {capacites[str(y['id'])]['mult']}" if cible else ("Reproduit : ciblable seulement après la mort de ses trois parties." if (tid, n) == (6024010, 7) else "Pas simulé : valeurs non publiées."),
                        "statut": "approche" if cible or (tid, n) == (6024010, 7) else "absent", "source": SOURCE})
        fiches[str(s["id"])] = {"id": str(s["id"]), "nom": nom, "groupe": g, "sous": "Ennemi de la bêta 5.0 : tout peut changer avant la sortie.", "maj": "2026-12-31", "resume": "Ennemi de la bêta 5.0. Statistiques de la bêta ; DGT des attaques estimés.",
                                "capacites": [{"cle": "stats", "groupe": "Statistiques", "titre": "PV, ATQ, DÉF, VIT, robustesse, faiblesses, RÉS", "jeu": f"Niveau {s['niveau']} : PV {nb(s['pv'])}, ATQ {nb(s['atq'])}, DÉF {nb(s['def'])}, VIT {nb(s['vit'])}, robustesse {nb(s['robustesse'])}, RÉS aux effets {pc(s['resEffets'])}.",
                                               "sim": "Le code lit ces valeurs telles quelles.", "statut": "approche", "source": SOURCE}] + det}
        index.append({"id": str(s["id"]), "nom": nom, "beta": True, "groupe": g, "sous": fiches[str(s["id"])]["sous"], "n": len(det) + 1})
    for f, e in (("Reproduit : ciblable seulement après la mort de ses trois parties.", "Reproduced: targetable only once its three parts are defeated."), ("Pas simulé : valeurs non publiées.", "Not simulated: values not published."),
                 ("Ennemi de la bêta 5.0 : tout peut changer avant la sortie.", "5.0 beta enemy: everything may change before release."), ("Bêta 5.0", "5.0 beta"), ("bêta 5.0", "5.0 beta"), ("hors des modes", "outside game modes")):
        paire(f, e)
    return {"data/modes/ennemis.json": {k: e for k, e in ennemis.items() if k not in site_ennemis}, "data/modes/capacites.json": capacites, "data/modes/ombre.json": [ombre], "data/modes/chaos.json": [chaos], "data/reference/revue/index.json": {"ennemis": index},
            **{f"data/reference/revue/ennemis/{i}.json": f for i, f in fiches.items()}}


def nettoyer(t):
    import re
    return re.sub(r"<[^>]+>", "", t or "").replace("\\n", "\n")
