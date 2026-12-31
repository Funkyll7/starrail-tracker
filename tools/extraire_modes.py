#!/usr/bin/env python3
"""
extraire_modes.py — base des modes PvE du jeu (hors Univers simulé et dérivés), depuis les
données brutes du jeu (DimbreathBot/TurnBasedGameData, ExcelOutput + TextMap FR).

    python3 tools/extraire_modes.py /chemin/vers/TurnBasedGameData

Écrit dans data/modes/ :
  index.json      la liste des modes et des saisons (dates, nom, buff de saison)
  chaos.json      Mémoire du Chaos : étages, cycles, objectifs, moitiés, vagues d'ennemis
  fiction.json    Pure fiction : buff de saison et buffs au choix, vagues, limite de tours, score
  ombre.json      Fantômes de l'apocalypse : buffs au choix, nœuds, boss
  arbitrage.json  Arbitre de l'instable : niveaux, boss, objectifs, malus de difficulté
  donjons.json    Calices, Ombres stagnantes, Cavernes de la corrosion, Échos de la guerre
  ennemis.json    stats de chaque ennemi au niveau et au groupe d'élite de la rencontre

Stats d'un ennemi (formule des données du jeu) :
  PV  = PV de base du modèle × ratio du monstre × ratio du niveau (HardLevelGroup) × ratio d'élite
  ATQ, DÉF, VIT : idem avec leurs ratios ; robustesse = robustesse du modèle × ratios / 3
  (les données comptent la robustesse en tiers : 2400 = 800 affichés, comme 30 = 10 pour une
  ATQ normale). Vérifié : Guide de la putréfaction (Fantômes de l'apocalypse 4.7, nœud 2, difficulté 4) → VIT 190,08,
  robustesse 800, valeurs utilisées par le simulateur.
"""
import json
import os
import re
import sys

RACINE = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/data-jeu/tbgd/repo"
EX = os.path.join(RACINE, "ExcelOutput")
SORTIE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "modes")
os.makedirs(SORTIE, exist_ok=True)


def charger(nom):
    with open(os.path.join(EX, nom + ".json"), encoding="utf-8") as f:
        return json.load(f)


TEXTES = {}
for f in ("TextMapFR.json", "TextMapMainFR.json"):
    p = os.path.join(RACINE, "TextMap", f)
    if os.path.exists(p):
        with open(p, encoding="utf-8") as fh:
            TEXTES.update(json.load(fh))


def txt(h):
    if isinstance(h, dict):
        h = h.get("Hash")
    return re.sub(r"</?(?:color|unbreak|u|i|b)[^>]*>", "", TEXTES.get(str(h), "")).replace("\xa0", " ").strip()


def V(x):
    if isinstance(x, dict):
        return x.get("Value", 0) or 0
    return x or 0


BALISES = re.compile(r"</?(color|unbreak|u|i|b)[^>]*>")


def remplir(texte, params):
    """Remplace #1[i]%, #2[f1]… par les valeurs des paramètres et retire les balises."""
    def sub(m):
        i = int(m.group(1)) - 1
        fmt, pct = m.group(2), m.group(3)
        v = params[i] if i < len(params) else 0
        if pct:
            v *= 100
        if fmt.startswith("f"):
            s = f"{v:.{int(fmt[1:] or 0)}f}"
        else:
            s = str(round(v)) if abs(v - round(v)) < 1e-6 or abs(v) >= 1 else f"{v:g}"
        return s.replace(".", ",") + ("%" if pct else "")
    t = re.sub(r"#(\d+)\[(i|f\d*)\](%?)", sub, texte or "")
    t = re.sub(r"#(\d+)(?![\d\[])", lambda m: sub(re.match(r"#(\d+)(i)?(%?)", f"#{m.group(1)}i")), t)
    t = BALISES.sub("", t).replace("\\n", "\n")
    return t.strip()


ELEM = {"Physical": "phys", "Fire": "fire", "Ice": "ice", "Thunder": "light", "Wind": "wind", "Quantum": "quantum", "Imaginary": "imag"}

# Le jeu omet DamageType sur une partie des coups (valeur par défaut non écrite) : l'élément est alors
# lu dans le texte, seulement pour les coups actifs (« Inflige des DGT … », « Retarde … et inflige … »).
ELEM_TEXTE = [("physiques", "phys"), ("de feu", "fire"), ("de glace", "ice"), ("de foudre", "light"), ("de vent", "wind"), ("quantiques", "quantum"), ("imaginaires", "imag")]


# Élément absent de MonsterSkillConfig et du texte, lu dans la capacité (Monster_W5_AsatPramad_00_Ability, Skill01 / Skill02 : quantique,
# feu ou imaginaire selon le visage ; quantique retenu).
ELEM_CAPACITE = {801503001: "quantum", 801503003: "quantum", 801503004: "quantum"}


def elem_du_texte(texte):
    t = texte or ""
    if re.search(r"en cas de coup fatal", t):
        return None
    if not re.match(r"(Inflige(nt)? (immédiatement )?des DGT|Retarde l'action[^.]*inflige|Tous les Échos[^.]*infligent)", t):
        return None
    for mot, el in ELEM_TEXTE:
        if re.search(r"DGT " + mot, t):
            return el
    return None


MT = {m["MonsterTemplateID"]: m for m in charger("MonsterTemplateConfig")}
SKM = {k["SkillID"]: k for k in charger("MonsterSkillConfig")}


def cible_de(texte):
    t = (texte or "").lower()
    if "tous les" in t or "toutes les" in t:
        return "tous"
    # Balayage : « touche 3 cibles consécutives » (de la gauche ou de la droite de l'équipe) ; sans cette
    # règle ces coups tombaient dans « autre » et le simulateur les frappait comme une cible unique.
    if re.search(r"3 cibles (?:alliées )?consécutives|balayage qui touche 3 cibles", t):
        return "balayage"
    if "adjacent" in t:
        return "diffusion"
    if re.search(r"quantiques mineurs successifs à une cible aléatoire", t):  # Zandar, version Fiction (404401204, 209) : même capacité que la version de base
        return "aleatoire"
    if "cible unique" in t or "une cible" in t or "un allié" in t:
        return "unique"
    if "aléatoire" in t or "rebond" in t:
        return "aleatoire"
    return "autre"


def competence(sid):
    """Capacité d'ennemi : élément, multiplicateurs (ParamList), énergie donnée, recharge IA, ciblage."""
    k = SKM.get(sid)
    if not k:
        return None
    texte = txt(k.get("SkillDesc"))
    return {
        "id": sid,
        "nom": txt(k.get("SkillName")),
        "elem": ELEM.get(k.get("DamageType"), k.get("DamageType")) or elem_du_texte(texte) or ELEM_CAPACITE.get(k["SkillID"]),
        "params": [round(V(x), 4) for x in k.get("ParamList", [])],
        "energie": V(k.get("SPHitBase")) or 0,
        "retard": V(k.get("DelayRatio")) or 1,
        "cd": k.get("AI_CD") or 0,
        "icd": k.get("AI_ICD") or 0,
        "cle": k.get("SkillTriggerKey"),
        "phases": k.get("PhaseList") or [],
        "cible": cible_de(texte),
        "texte": texte,
    }


CAPACITES = {}


def capacite(sid):
    """Enregistre la capacité dans CAPACITES (capacites.json) ; vrai si elle existe."""
    if sid not in CAPACITES:
        c = competence(sid)
        if not c:
            return False
        CAPACITES[sid] = c
    return True


def base_icone(p):
    return os.path.splitext(os.path.basename(p))[0] if p else None
MC = {m["MonsterID"]: m for m in charger("MonsterConfig")}
EG = {e["EliteGroup"]: e for e in charger("EliteGroup")}
# Groupes d'élite des rencontres « infinies » (Arbitre de l'instable, Pure fiction…) : table à part dans le jeu
# (InfiniteEliteGroup), sans recouvrement d'identifiants avec EliteGroup. Sans elle, ces ennemis
# gardaient PV et ATQ ×1 (Cavaliers de l'Arbitre de l'instable : PV ×8,6 à ×13 et ATQ ×1,1 en réalité).
for e in charger("InfiniteEliteGroup"):
    EG.setdefault(e["EliteGroup"], e)
HL = {(h["HardLevelGroup"], h["Level"]): h for h in charger("HardLevelGroup")}
ST = {s["StageID"]: s for s in charger("StageConfig")}
MB = {}
for b in charger("MazeBuff"):
    MB.setdefault(b["ID"], b)

ENNEMIS = {}


def ennemi(mid, niveau, hlg, elite):
    """Clé de l'ennemi (stats au niveau de la rencontre) dans ENNEMIS, ou None."""
    m = MC.get(mid)
    if not m:
        return None
    tp = MT.get(m["MonsterTemplateID"])
    if not tp:
        return None
    eg = EG.get(elite or m.get("EliteGroup") or 1, {})
    hl = HL.get((hlg or 1, niveau), {})
    cle = f"{mid}@{niveau}.{hlg}.{elite or 0}"
    if cle in ENNEMIS:
        return cle
    r = lambda k: V(eg.get(k + "Ratio")) or 1
    h = lambda k: V(hl.get(k + "Ratio")) or 1
    ENNEMIS[cle] = {
        "id": mid,
        "nom": txt(m["MonsterName"]) or txt(tp["MonsterName"]),
        "rang": tp.get("Rank"),
        "niveau": niveau,
        "pv": round(V(tp.get("HPBase")) * (V(m.get("HPModifyRatio")) or 1) * h("HP") * r("HP")),
        "atq": round(V(tp.get("AttackBase")) * (V(m.get("AttackModifyRatio")) or 1) * h("Attack") * r("Attack"), 1),
        "def": round(V(tp.get("DefenceBase")) * (V(m.get("DefenceModifyRatio")) or 1) * h("Defence") * r("Defence")),
        "vit": round(V(tp.get("SpeedBase")) * (V(m.get("SpeedModifyRatio")) or 1) * h("Speed") * r("Speed") + V(m.get("SpeedModifyValue")), 2),
        # VIT fixe propre au monstre (SpeedModifyValue), ajoutée après les ratios ; l'ordre exact
        # n'est documenté nulle part de façon sûre, donc on l'expose à part.
        "vitFixe": V(m.get("SpeedModifyValue")) or 0,
        "robustesse": round((V(tp.get("StanceBase")) * (V(m.get("StanceModifyRatio")) or 1) + V(m.get("StanceModifyValue"))) * r("Stance") * h("Stance") / 3, 1),
        # StanceCount : nombre de barres de robustesse (de « robustesse » chacune) à vider avant la Rupture.
        **({"barresRobustesse": tp["StanceCount"]} if (tp.get("StanceCount") or 1) > 1 else {}),
        "faiblesses": [ELEM.get(x, x) for x in m.get("StanceWeakList", [])],
        "res": {ELEM.get(d["DamageType"], d["DamageType"]): round(V(d["Value"]), 3) for d in m.get("DamageTypeResistance", [])},
        "resEffets": round(V(tp.get("StatusResistanceBase")) + V(hl.get("StatusResistance")), 3),
        "resControle": {d["Key"]: round(V(d["Value"]), 3) for d in m.get("DebuffResist", [])},
        # IA : capacités (MonsterSkillConfig) et séquence de l'IA (AISkillSequence, ou celle propre au monstre).
        "competences": [x for x in m.get("SkillList", []) if capacite(x)],
        "sequence": [list(x.values())[0] for x in (m.get("OverrideAISkillSequence") or tp.get("AISkillSequence") or []) if x],
        "ia": os.path.basename(m.get("OverrideAIPath") or tp.get("AIPath") or "") or None,
        "delaiInitial": V(tp.get("InitialDelayRatio")) or 0,
        "icone": base_icone(tp.get("RoundIconPath") or tp.get("IconPath")),
        "figure": base_icone(tp.get("ImagePath")),
    }
    # Invocations possibles (SummonIDList), aux mêmes niveau / difficulté / élite que l'invocateur.
    inv = []
    for sid in m.get("SummonIDList") or []:
        k = ennemi(sid, niveau, hlg, elite)
        if k and k != cle:
            inv.append(k)
    if inv:
        ENNEMIS[cle]["invocations"] = inv
    return cle


IG = {g["WaveGroupID"]: g for g in charger("StageInfiniteGroup")}
IW = {w["InfiniteWaveID"]: w for w in charger("StageInfiniteWaveConfig")}
IM = {m["InfiniteMonsterGroupID"]: m for m in charger("StageInfiniteMonsterGroup")}


def param_stage(st, cle):
    for p in st.get("StageConfigData", []):
        vals = list(p.values())
        if len(vals) >= 2 and vals[0] == cle:
            return vals[1]
    return None


def vagues(stage_id):
    """Vagues d'une rencontre : liste de listes de clés d'ennemis."""
    st = ST.get(stage_id)
    if not st:
        return []
    niv, hlg, el = st["Level"], st.get("HardLevelGroup", 1), st.get("EliteGroup")
    inf = param_stage(st, "_StageInfiniteGroup")
    out = []
    if inf and int(inf) in IG:
        # Pure fiction / Arbitre de l'instable : vagues « infinies » (groupes d'ennemis qui arrivent en continu).
        for w in IG[int(inf)]["WaveIDList"]:
            vague = []
            for g in IW.get(w, {}).get("MonsterGroupIDList", []):
                mg = IM.get(g)
                if not mg:
                    continue
                for mid in mg["MonsterList"]:
                    k = ennemi(mid, niv, hlg, mg.get("EliteGroup") or el)
                    if k:
                        vague.append(k)
            out.append(vague)
        if any(out):
            return out
    for w in st.get("MonsterList", []):
        vague = [ennemi(mid, niv, hlg, el) for mid in w.values() if mid]
        out.append([k for k in vague if k])
    return out


def buff(bid):
    b = MB.get(bid)
    if not b:
        return None
    params = [V(p) for p in b.get("ParamList", [])]
    return {"id": bid, "nom": BALISES.sub("", txt(b["BuffName"])), "texte": remplir(txt(b["BuffDesc"]), params)}


def dates(sched, sid):
    d = sched.get(sid)
    return {"debut": d["BeginTime"], "fin": d["EndTime"]} if d else None


def objectifs(table, ids):
    out = []
    for i in ids:
        o = table.get(i)
        if o:
            out.append(remplir(txt(o["ChallengeTargetName"]), [o.get("ChallengeTargetParam1", 0), o.get("ChallengeTargetParam2", 0)]))
    return out


def infos_vagues(stage_id):
    """Pure fiction : pour chaque vague « infinie », les chiffres de StageInfiniteWaveConfig.
    MaxTeammateCount = ennemis simultanés sur le terrain, MaxMonsterCount = ennemis qui peuvent apparaître
    dans la vague ; si Ability = FantasticStory_Wave_Ability_0001, ParamList = [bonus d'ATQ, bonus de PV] :
    le modificateur MFantasticStory_Wave_Ability_0001_Enemy (FantasticStoryHard_Ability_*.json / FantasticStory_Wave_Ability.json)
    applique AttackAddedRatio = ParamList[0] et HPAddedRatio = ParamList[1] à chaque ennemi de la vague."""
    st = ST.get(stage_id)
    inf = param_stage(st, "_StageInfiniteGroup") if st else None
    if not inf or int(inf) not in IG:
        return None
    out = []
    for w in IG[int(inf)]["WaveIDList"]:
        c = IW.get(w, {})
        p = [V(x) for x in c.get("ParamList", [])]
        i = {"champ": c.get("MaxTeammateCount"), "max": c.get("MaxMonsterCount")}
        if c.get("Ability") == "FantasticStory_Wave_Ability_0001" and len(p) >= 2:
            i["atq"], i["pv"] = p[0], p[1]
        out.append(i)
    return out


def moities(m, infos=False):
    res = []
    for k in (1, 2):
        evts = m.get(f"EventIDList{k}") or []
        if not evts:
            continue
        st = ST.get(evts[0], {})
        r = {
            "faiblesses": [ELEM.get(x, x) for x in m.get(f"DamageType{k}", [])],
            "niveau": st.get("Level"),
            "vagues": vagues(evts[0]),
        }
        if infos:
            r["vaguesInfo"] = infos_vagues(evts[0])
        res.append(r)
    return res


def tierce(fichier, pre_ids, table, cycles=False, score=False, infos=False):
    """Nœud supplémentaire (« Tierce ») qui suit un étage de la saison. Les clés de ce fichier
    sont obfusquées dans les données : on ne lit que celles dont le sens est sûr (étage
    précédent, rencontre, faiblesses, objectifs, cycles ou score)."""
    out = []
    try:
        lignes = charger(fichier)
    except FileNotFoundError:
        return out
    for x in lignes:
        if x.get("DLCKKJFMJOB") not in pre_ids:
            continue
        evt = (x.get("HFIAAGAKFMD") or [None])[0]
        st = ST.get(evt, {})
        n = {
            "id": x.get("PHFMCACHFIJ"), "nom": "Nœud supplémentaire", "etage": 99, "apres": x.get("DLCKKJFMJOB"),
            "objectifs": objectifs(table, x.get("OGEOMCGNNMP", [])),
            "objectifSpecial": (objectifs(table, [x["GNGENMHNLAH"]]) or [None])[0] if x.get("GNGENMHNLAH") else None,
            "moities": [{"faiblesses": [ELEM.get(e, e) for e in x.get("LOJCIDLKPKG", [])], "niveau": st.get("Level"), "vagues": vagues(evt) if evt else [], **({"vaguesInfo": infos_vagues(evt)} if evt and infos else {})}],
        }
        if cycles and x.get("GNOOAGPBNLD"):
            n["cycles"] = x["GNOOAGPBNLD"]
        if score and x.get("IDBJENCBJHM"):
            n["score"] = x["IDBJENCBJHM"]
        out.append(n)
    return out


INDEX = {"version": "4.7", "source": "DimbreathBot/TurnBasedGameData (OSPRODWin4.7.0)", "modes": []}

# --- Mémoire du Chaos ---
S_MAZE = {s["ID"]: s for s in charger("ScheduleDataChallengeMaze")}
TGT = {t["ID"]: t for t in charger("ChallengeTargetConfig")}
TOUS_OBJ = {}
GRP = charger("ChallengeGroupConfig")
MAZ = charger("ChallengeMazeConfig")
chaos = []
for g in GRP:
    if g.get("ChallengeGroupType") != "Memory":
        continue
    etages = []
    for m in sorted([x for x in MAZ if x["GroupID"] == g["GroupID"]], key=lambda x: x.get("Floor", 0)):
        etages.append({
            "id": m["ID"], "nom": txt(m.get("Name")), "etage": m.get("Floor"), "cycles": m.get("ChallengeCountDown"),
            "objectifs": objectifs(TGT, m.get("ChallengeTargetID", [])),
            "buff": buff(m.get("MazeBuffID")), "moities": moities(m),
        })
    etages += tierce("ChallengeMazeTierce", {e["id"] for e in etages}, TGT, cycles=True)
    chaos.append({"id": g["GroupID"], "nom": txt(g.get("GroupName")), "dates": dates(S_MAZE, g.get("ScheduleDataID")), "etages": etages})

# --- Pure fiction ---
S_STORY = {s["ID"]: s for s in charger("ScheduleDataChallengeStory")}
TGT_S = {t["ID"]: t for t in charger("ChallengeStoryTargetConfig")}
SGX = {g["GroupID"]: g for g in charger("ChallengeStoryGroupExtra")}
SMX = {m["ID"]: m for m in charger("ChallengeStoryMazeExtra")}
fiction = []
for g in charger("ChallengeStoryGroupConfig"):
    x = SGX.get(g["GroupID"], {})
    etages = []
    for m in sorted([y for y in charger("ChallengeStoryMazeConfig") if y["GroupID"] == g["GroupID"]], key=lambda y: y.get("Floor", 0)):
        mx = SMX.get(m["ID"], {})
        etages.append({
            "id": m["ID"], "nom": txt(m.get("Name")), "etage": m.get("Floor"), "tours": mx.get("TurnLimit"), "score": mx.get("ClearScore"),
            "objectifs": objectifs(TGT_S, m.get("ChallengeTargetID", [])), "moities": moities(m, True),
        })
    etages += tierce("ChallengeStoryMazeTierce", {e["id"] for e in etages}, TGT_S, score=True, infos=True)
    fiction.append({
        "id": g["GroupID"], "nom": txt(g.get("GroupName")), "type": x.get("StoryType"), "dates": dates(S_STORY, g.get("ScheduleDataID")),
        "buff": buff(g.get("MazeBuffID")), "buffsAuChoix": [b for b in (buff(i) for i in x.get("BuffList", [])) if b],
        "buffsSecondaires": [b for b in (buff(i) for i in x.get("SubMazeBuffList", [])) if b], "etages": etages,
    })

# --- Fantômes de l'apocalypse ---
S_BOSS = {s["ID"]: s for s in charger("ScheduleDataChallengeBoss")}
TGT_B = {t["ID"]: t for t in charger("ChallengeBossTargetConfig")}
for _t in (TGT, TGT_S, TGT_B):
    TOUS_OBJ.update(_t)
BGX = {g["GroupID"]: g for g in charger("ChallengeBossGroupExtra")}
ombre = []
for g in charger("ChallengeBossGroupConfig"):
    x = BGX.get(g["GroupID"], {})
    etages = []
    for m in sorted([y for y in charger("ChallengeBossMazeConfig") if y["GroupID"] == g["GroupID"]], key=lambda y: y.get("Floor", 0)):
        etages.append({
            "id": m["ID"], "nom": txt(m.get("Name")), "etage": m.get("Floor"),
            "objectifs": objectifs(TGT_B, m.get("ChallengeTargetID", [])), "buff": buff(m.get("MazeBuffID")), "moities": moities(m),
        })
    etages += tierce("ChallengeBossMazeTierce", {e["id"] for e in etages}, TGT_B)
    ombre.append({
        "id": g["GroupID"], "nom": txt(g.get("GroupName")), "dates": dates(S_BOSS, g.get("ScheduleDataID")),
        "buffsAuChoix": [[b for b in (buff(i) for i in x.get(f"BuffList{k}", [])) if b] for k in (1, 2, 3) if x.get(f"BuffList{k}")],
        "etages": etages,
    })

# --- Arbitre de l'instable ---
PKC = {p["ID"]: p for p in charger("ChallengePeakConfig")}
BTG = {b["ID"]: b for b in charger("BattleTargetConfig")}
CONST_PK = {c["ConstValueName"]: c["Value"].get("IntValue") for c in charger("ChallengePeakCommonConst")}


def objectifs_pk(ids):
    """Objectifs de l'Arbitre de l'instable (table BattleTargetConfig)."""
    return [remplir(txt(BTG[i]["TargetName"]), [BTG[i].get("TargetParam", 0)]) for i in ids if i in BTG]

PKB = {p["ID"]: p for p in charger("ChallengePeakBossConfig")}
arbitrage = []
for g in charger("ChallengePeakGroupConfig"):
    niveaux = []
    for lid in g.get("PreLevelIDList", []) + [g.get("BossLevelID")]:
        p = PKC.get(lid)
        if not p:
            continue
        evt = (p.get("EventIDList") or [None])[0]
        st = ST.get(evt, {})
        n = {
            "id": lid, "nom": txt(p["Title"]), "boss": lid == g.get("BossLevelID"),
            "faiblesses": [ELEM.get(x, x) for x in p.get("DamageType", [])],
            "objectifs": objectifs_pk(p.get("NormalTargetList", [])),
            "cycles": CONST_PK.get("ChallengePeak_Boss_Turn_Limit" if lid == g.get("BossLevelID") else "ChallengePeak_Mob_Turn_Limit"),
            "particularites": [b for b in (buff(i) for i in p.get("TagList", [])) if b],
            "niveau": st.get("Level"), "vagues": vagues(evt) if evt else [],
        }
        pb = PKB.get(lid)
        if pb:
            hevt = (pb.get("HardEventIDList") or [None])[0]
            n["difficile"] = {
                "nom": txt(pb.get("HardTitle")), "objectifs": objectifs_pk([pb.get("HardTarget")]),
                "cycles": CONST_PK.get("ChallengePeak_HardBoss_Turn_Limit"), "buffsAuChoix": [b for b in (buff(i) for i in pb.get("BuffList", [])) if b],
                "particularites": [b for b in (buff(i) for i in pb.get("HardTagList", [])) if b],
                "niveau": ST.get(hevt, {}).get("Level"), "vagues": vagues(hevt) if hevt else [],
            }
        niveaux.append(n)
    arbitrage.append({"id": g["ID"], "nom": txt(g["Title"]), "niveaux": niveaux})

# --- Donjons (Calices, Ombres stagnantes, Cavernes, Échos de la guerre) : niveau d'équilibre max ---
MI = {}
for m in charger("MappingInfo"):
    MI.setdefault(m["ID"], []).append(m)
TYPES = {"COCOON_AVATAR_EXP": "Calice doré (EXP)", "COCOON_EQUIPMENT_EXP": "Calice doré (cônes)", "COCOON_COIN": "Calice doré (crédits)",
         "COCOON3": "Calice pourpre (traces)", "COCOON2": "Écho de la guerre", "RELIC": "Caverne de la corrosion"}
meilleur = {}
for c in charger("CocoonConfig"):
    k = c["ID"]
    if k not in meilleur or c.get("WorldLevel", 0) > meilleur[k].get("WorldLevel", 0):
        meilleur[k] = c
donjons = []
for c in sorted(meilleur.values(), key=lambda c: (c.get("FarmType", ""), c["ID"])):
    nom = txt(MI.get(c.get("MappingInfoID"), [{}])[0].get("Name")) if c.get("MappingInfoID") in MI else ""
    stage = (c.get("StageIDList") or [c.get("StageID")])[-1]
    donjons.append({
        "id": c["ID"], "type": TYPES.get(c.get("FarmType"), c.get("FarmType")), "nom": nom, "equilibre": c.get("WorldLevel"),
        "energie": c.get("StaminaCost"), "faiblesses": [ELEM.get(x, x) for x in c.get("DamageType", [])],
        "effet": remplir(txt(c.get("BuffDesc")), [V(p) for p in c.get("ParamList", [])]) if c.get("BuffDesc") else None,
        "niveau": ST.get(stage, {}).get("Level"), "vagues": vagues(stage),
    })
    donjons[-1]["ennemisResume"] = sorted({ENNEMIS[k]["nom"] for v in donjons[-1]["vagues"] for k in v})
meilleur = {}
for f in charger("FarmElementConfig"):
    k = f["ID"]
    if k not in meilleur or f.get("WorldLevel", 0) > meilleur[k].get("WorldLevel", 0):
        meilleur[k] = f
for f in sorted(meilleur.values(), key=lambda f: f["ID"]):
    nom = txt(MI.get(f.get("MappingInfoID"), [{}])[0].get("Name")) if f.get("MappingInfoID") in MI else ""
    donjons.append({
        "id": f["ID"], "type": "Ombre stagnante (matériaux d'élévation)", "nom": nom, "equilibre": f.get("WorldLevel"),
        "energie": f.get("StaminaCost"), "faiblesses": [ELEM.get(x, x) for x in f.get("DamageType", [])],
        "niveau": ST.get(f.get("StageID"), {}).get("Level"), "vagues": vagues(f.get("StageID")),
    })
    donjons[-1]["ennemisResume"] = sorted({ENNEMIS[k]["nom"] for v in donjons[-1]["vagues"] for k in v})


def ecrire(nom, obj):
    with open(os.path.join(SORTIE, nom), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{nom}: {os.path.getsize(os.path.join(SORTIE, nom)) // 1024} Ko")


resume = lambda l: [{"id": s["id"], "nom": s["nom"], "dates": s.get("dates")} for s in l]
INDEX["modes"] = [
    {"id": "chaos", "nom": "Mémoire du Chaos", "fichier": "chaos.json", "saisons": resume(chaos)},
    {"id": "fiction", "nom": "Pure fiction", "fichier": "fiction.json", "saisons": resume(fiction)},
    {"id": "ombre", "nom": "Fantômes de l'apocalypse", "fichier": "ombre.json", "saisons": resume(ombre)},
    {"id": "arbitrage", "nom": "Arbitre de l'instable", "fichier": "arbitrage.json", "saisons": resume(arbitrage)},
    {"id": "donjons", "nom": "Donjons (Calices, Ombres, Cavernes, Échos)", "fichier": "donjons.json", "nombre": len(donjons)},
]
ecrire("chaos.json", chaos)
ecrire("fiction.json", fiction)
ecrire("ombre.json", ombre)
ecrire("arbitrage.json", arbitrage)
ecrire("donjons.json", donjons)
ecrire("ennemis.json", ENNEMIS)
ecrire("capacites.json", CAPACITES)
ecrire("index.json", INDEX)
