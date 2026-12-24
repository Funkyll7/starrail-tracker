#!/usr/bin/env python3
"""traduire_jeu.py — dictionnaire français → anglais des textes du jeu affichés sur le site.

Usage : python3 tools/traduire_jeu.py DOSSIER
DOSSIER contient TextMapFR.json, TextMapMainFR.json, TextMapEN.json et TextMapMainEN.json (dossier TextMap/ de
DimbreathBot/TurnBasedGameData). Chaque texte des fichiers data/ est retrouvé dans les textes français du jeu
(balises retirées, valeurs remplacées par des repères), puis écrit avec le texte anglais officiel de la même
entrée et les mêmes valeurs. Aucune traduction n'est inventée : un texte introuvable est listé et reste à
ajouter à la main dans data/en/ui.json.

Sorties : data/en/noms.json (textes de 90 caractères au plus) et data/en/textes.json (les autres), sous la
forme empreinte du texte français → anglais (même empreinte que assets/js/core/langue.js).
"""
import collections
import json
import os
import re
import sys

RACINE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "")
TEXTES = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/data-jeu/tbgd/repo/TextMap"


def lire(chemin):
    with open(chemin, encoding="utf-8") as f:
        return json.load(f)


FR, EN = ({**lire(os.path.join(TEXTES, f"TextMap{l}.json")), **lire(os.path.join(TEXTES, f"TextMapMain{l}.json"))} for l in ("FR", "EN"))
BALISES = re.compile(r"</?(?:color|unbreak|u|i|b|size|align)[^>]*>")
RUBIS = re.compile(r"\{RUBY_B#[^}]*\}|\{RUBY_E#\}")


def net(s):
    s = BALISES.sub("", RUBIS.sub("", s)).replace("\\n", "\n").replace("’", "'")
    return re.sub(r"\s+", " ", s.replace("\xa0", " ").replace("\u202f", " ")).strip()


VALEUR = re.compile(r"#(\d+)\[([^\]]*)\](%?)|\$(\d+)\[([^\]]*)\](%?)|(\d+(?:[.,]\d+)?)(%?)")


def cle(s):
    return VALEUR.sub("N", net(s)).lower().replace(" :", ":").replace(" ;", ";").replace(" %", "%")


INDEX = collections.defaultdict(collections.Counter)
for h, v in FR.items():
    if v and len(v) <= 2500 and EN.get(h):
        INDEX[cle(v)][(v, EN[h])] += 1


def net_en(s):
    """Texte anglais : comme `net`, en gardant les retours à la ligne."""
    return "\n".join(net(x) for x in s.replace("\\n", "\n").split("\n")).strip()


GENRE = re.compile(r"\{([MF])#([^}]*)\}\{([MF])#([^}]*)\}")


def genres(s):
    """Texte au masculin, au féminin, puis avec les deux formes (« pionnier/pionnière »), comme genre() du site."""
    if not GENRE.search(s):
        return [s]
    m, f = (GENRE.sub(lambda m: m.group(2) if m.group(1) == g else m.group(4), s) for g in "MF")
    return [m, f, GENRE.sub(lambda m: m.group(2) if m.group(2) == m.group(4) else "/".join(m.group(i) for i in ((2, 4) if m.group(1) == "M" else (4, 2))), s)]


def modele(fr, en, s):
    """(texte anglais avec {n} = n-ième nombre du texte français, texte anglais rempli), ou None si les valeurs diffèrent."""
    reperes, valeurs = list(VALEUR.finditer(net(fr))), [m.group(0).rstrip("%") for m in VALEUR.finditer(net(s))]
    if len(reperes) != len(valeurs):
        return None
    pos = {}
    for n, (m, x) in enumerate(zip(reperes, valeurs)):
        i = m.group(1) or m.group(4)
        if i:
            pos.setdefault(i, n)
        elif m.group(7).replace(",", ".") != x.replace(",", "."):
            return None
    en = net_en(en)
    if any((m.group(1) or m.group(4)) and (m.group(1) or m.group(4)) not in pos for m in VALEUR.finditer(en)):
        return None

    def sub(val):
        def f(m):
            i = m.group(1) or m.group(4)
            return val(pos[i]) + (m.group(3) or m.group(6) or "") if i else m.group(0)
        return VALEUR.sub(f, en)
    return sub(lambda n: "{%d}" % n), sub(lambda n: valeurs[n].replace(",", "."))


def officiel(s):
    choix = collections.Counter()
    for (fr, en), n in INDEX.get(cle(s), {}).items():
        r = modele(fr, en, s)
        if r:
            choix[r] += n * (3 if net(fr) == net(s) else 1)
    return choix.most_common(1)[0][0] if choix else None


NOMBRE = re.compile(r"\d+(?:[.,]\d+)?")


def cle_nombres(s):
    """Texte français où chaque nombre devient « # » : une même phrase sert pour toutes les valeurs."""
    return NOMBRE.sub("#", VALEUR.sub(lambda m: "0" + (m.group(3) or m.group(6) or m.group(8) or ""), net(s))).replace(" %", "%")


def empreinte(s):
    """cyrb53, comme assets/js/core/langue.js (unités UTF-16)."""
    M = 0xFFFFFFFF
    a, b = 0xDEADBEEF, 0x41C6CE57
    o = s.encode("utf-16-le")
    for i in range(0, len(o), 2):
        c = o[i] | o[i + 1] << 8
        a = (a ^ c) * 2654435761 & M
        b = (b ^ c) * 1597334677 & M
    a = ((a ^ a >> 16) * 2246822507 & M) ^ ((b ^ b >> 13) * 3266489909 & M)
    b = ((b ^ b >> 16) * 2246822507 & M) ^ ((a ^ a >> 13) * 3266489909 & M)
    n = 4294967296 * (2097151 & b) + a
    r = ""
    while n:
        n, x = divmod(n, 36)
        r = "0123456789abcdefghijklmnopqrstuvwxyz"[x] + r
    return r or "0"


def textes(d, k=None):
    if isinstance(d, str):
        yield k, d
    elif isinstance(d, list):
        for x in d:
            yield from textes(x, k)
    elif isinstance(d, dict):
        for kk, x in d.items():
            yield from textes(x, kk)


def noms_anglais(d, out):
    """Couples nom / nomEn déjà présents dans les données : prioritaires."""
    if isinstance(d, dict):
        if isinstance(d.get("nomEn"), str) and d.get("nom"):
            out[d["nom"]] = net(d["nomEn"])
        d = list(d.values())
    if isinstance(d, list):
        for x in d:
            noms_anglais(x, out)


FICHIERS = ["reference/persos", "reference/cones", "reference/sets", "reference/ex-eidolons", "modes/chaos", "modes/fiction", "modes/ombre",
            "modes/arbitrage", "modes/donjons", "modes/index", "modes/ennemis", "modes/capacites", "modes/corruption", "modes/boss", "affiches", "decors"]
# Champs internes, jamais montrés tels quels.
IGNORES = {"nomEn", "source", "sourceJeu", "_note", "conversion", "aRelever", "nonSimule", "mecanique", "simule", "note", "ia", "pourquoiInactif", "dot"}

def textes_js():
    """Descriptions à repères (« #1[i]% ») rangées dans les modules générés du simulateur."""
    d = os.path.join(RACINE, "assets/js/domain/sim")
    for f in sorted(os.listdir(d)):
        if f.endswith("-jeu.js"):
            with open(os.path.join(d, f), encoding="utf-8") as o:
                for m in re.finditer(r'"((?:[^"\\]|\\.)*#\d+\[(?:[^"\\]|\\.)*)"', o.read()):
                    yield "texte", json.loads(f'"{m.group(1)}"')


if __name__ == "__main__":
    noms, exacts, modeles, manque = {}, {}, collections.defaultdict(collections.Counter), set()
    sources = [(f, lire(f"{RACINE}data/{f}.json")) for f in FICHIERS]
    for f, d in sources:
        noms_anglais(d, noms)
    for f, liste in [(f, textes(d)) for f, d in sources] + [("modules du simulateur", textes_js())]:
        for k, brut in set(liste):
            if k in IGNORES or not re.search(r"[A-Za-zÀ-ÿ]{3}", brut):
                continue
            if re.fullmatch(r"[\w.\-/@+]+", brut) and k not in ("nom", "texte", "titre", "passif"):
                continue
            if brut in noms:
                exacts[brut] = noms[brut]
                continue
            r = officiel(brut)
            if not r:
                manque.add((f, k, brut))
                continue
            for s, m, plein in zip(genres(brut), genres(r[0]) * 3, genres(r[1]) * 3):
                exacts[s] = plein
                if NOMBRE.search(s):
                    modeles[cle_nombres(s)][m] += 1
    # Un texte à nombres n'est gardé en toutes lettres que si le modèle commun ne le rend pas.
    choisis = {k: c.most_common(1)[0][0] for k, c in modeles.items()}
    sortie = {k: m for k, m in choisis.items()}
    for s, plein in exacts.items():
        m = choisis.get(cle_nombres(s)) if NOMBRE.search(s) else None
        if m is not None:
            v = [x.group(0).replace(",", ".") for x in NOMBRE.finditer(VALEUR.sub(lambda q: "0" if q.group(1) or q.group(4) else q.group(0), net(s)))]
            if "#" in s and re.search(r"#\d+\[", s) or re.sub(r"\{(\d+)\}", lambda q: v[int(q.group(1))], m) == plein:
                continue
        sortie[net(s)] = plein
    os.makedirs(f"{RACINE}data/en", exist_ok=True)
    for nom, garde in (("noms", lambda s: len(s) <= 90), ("textes", lambda s: len(s) > 90)):
        d = {empreinte(s): en for s, en in sorted(sortie.items()) if garde(s)}
        with open(f"{RACINE}data/en/{nom}.json", "w", encoding="utf-8") as o:
            json.dump(d, o, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        print(nom, len(d))
    for m in sorted(manque, key=str):
        print("  sans texte officiel :", *m)
