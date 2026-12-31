"""recolter_guides_hoyolab.py — guides officiels de HoYoLAB (outil « Guide stratégique ») → data/reference/guides-hoyolab.json
et les équipes proposées → data/reference/equipes-hoyolab.json (identifiants seulement)

  python3 -I tools/recolter_guides_hoyolab.py

Lecture publique, sans compte ni cookie (les mêmes requêtes que la page). Pour chaque personnage : la première équipe proposée,
celle que la page affiche par défaut ; ni titre ni auteur gardés. Objectifs : trois paliers (1 élémentaire, 2 intermédiaire, 3 avancé).
"""
import datetime, json, time, urllib.request

H = "https://sg-act-public-api.hoyolab.com/event/rpgcultivate/"
STAT = {"PV": "hp", "ATQ": "atk", "DÉF": "def", "VIT": "spd", "Chances de coup critique": "cr", "DGT CRIT": "cd", "Effet de Rupture": "brk",
        "Chances d'app. des effets": "ehr", "RÉS aux effets": "res", "Pourcentage de PV": "hp_pct", "Pourcentage d'ATQ": "atk_pct",
        "Pourcentage de DÉF": "def_pct", "Augm. des soins prodigués": "heal", "Taux de régénération d'énergie": "err"}
PIECE = {"BODY": "corps", "FOOT": "pieds", "SIDEBALL": "sphere", "ROPE": "corde"}
stat = lambda n: "dmg" if n.startswith("Augm. des DGT") else STAT[n]


def lire(u):
    for k in range(4):
        try:
            r = json.load(urllib.request.urlopen(f"{H}{u}game=hkrpg&lang=fr-fr", timeout=15))
            if r["retcode"] == 0:
                return r["data"]
            raise RuntimeError(r["message"])
        except Exception as e:
            if k == 3:
                raise
            time.sleep(2)


def entree(m):
    mains, cibles = {}, {"1": {}, "2": {}, "3": {}}
    for x in m["first_attr"]:
        l = mains.setdefault(PIECE[x["body_type"]], [])
        if stat(x["name"]) not in l:
            l.append(stat(x["name"]))
    for x in m["attribute_value"]:
        cibles[x["level"][-1]][stat(x["name"])] = float(x["num"]) if "." in x["num"] else int(x["num"])
    return {"nom": m["item_name"], "reliques": [int(x["set_id"]) for x in m["relics"]], "ornements": [int(x["set_id"]) for x in m["relic_sides"]],
            "cones": [int(m["equipment"]["item_id"])] + [int(x["item_id"]) for x in m["second_equips"]], "mains": mains,
            "subs": list(dict.fromkeys(stat(x["name"]) for x in m["second_attr"])), "cibles": cibles}


if __name__ == "__main__":
    persos, equipes = {}, {}
    for a in lire("avatar/list?")["avatars"]:
        i = a["item_id"]
        propos = lire(f"lineup/recommends?item_id={i}&auto_replace=true&")["lineups"]
        equipes[i] = [[x["item_id"] for x in l["avatar_group"][0]["group"]] for l in propos]
        for l in propos:
            m = [x for x in l["avatar_group"][0]["group"] if x["item_id"] == i]
            if m:
                persos[i] = entree(m[0])
                break
        time.sleep(.25)
    persos = dict(sorted(persos.items()))
    with open("data/reference/equipes-hoyolab.json", "w") as f:
        f.write('{\n "source": "HoYoLAB, outil « Guide stratégique » de HoYoverse (toutes les équipes proposées)",\n "consulte": "%s",\n "equipes": {\n' % datetime.date.today()
                + ",\n".join(f'  "{k}": {json.dumps(v)}' for k, v in sorted(equipes.items())) + "\n }\n}\n")
    with open("data/reference/guides-hoyolab.json", "w") as f:
        f.write('{\n "source": "HoYoLAB, outil « Guide stratégique » de HoYoverse (première équipe proposée)",\n "consulte": "%s",\n "persos": {\n' % datetime.date.today()
                + ",\n".join(f'  "{k}": {json.dumps(v, ensure_ascii=False)}' for k, v in persos.items()) + "\n }\n}\n")
    print(len(persos), "guides")
