"""RÉFÉRENCE PYTHON du simulateur — le site utilise le portage assets/js/domain/sim/battle.js.
Toute modification de logique se fait DES DEUX CÔTÉS (voir PROJET.md).

Simulateur tour par tour — Ombre apocalyptique 4.7, Nœud 2 (Guide de la putréfaction), difficulté 4.

Mécaniques du boss (texte du jeu + wiki) :
- Rêve de mort : le Guide subit 90 % de DGT en moins et a une protection de robustesse. Chaque perte de PV
  d'un allié remplit la Bulle (0,2 % par 1 % de PV max perdu). Bulle pleine -> à son tour le boss lance
  « Mort dans la souffrance » : Parfum de mort + DGT d'atrophie 120 % PV max à tous.
- Parfum de mort : plus de réduction ni de protection ; chaque ATTAQUE contre le Guide ou un bras retire des
  cumuls de bulle et soigne les alliés ; VIT du boss +10 % (+5 % par tour ensuite).
- Bulle vidée OU robustesse à 0 : le boss subit 15 % de ses PV max et passe en Rupture.
- Protection inébranlable : DGT subis −50 % hors Rupture ; en Rupture +100 % (et action retardée).
- Résolution tenace (diff. 4) : DGT subis −20 %, +5 % par type de faiblesse.
- Braises destructrices : Rupture d'une cible avec Protection inébranlable -> tous les ultimes alliés se
  déclenchent ; DGT de compétence subis +25 %.
- Bras (×2, PV partagés, robustesse 60) : gauche faible Vent/Imaginaire, droite Glace/Quantique. Bras cassé :
  le boss gagne ses faiblesses, perd 70 de robustesse et 3 % de PV ; pendant le Parfum, toute l'équipe +30 % PV.
- Surcharge : les DGT dépassant les PV actuels deviennent de la surcharge (soins la retirent en priorité).
  En surcharge (Râle d'agonie) : DGT infligés −90 %, efficacité de Rupture −50 %.
Inconnues calées sur les runs : PV effectifs du boss par phase (H) et cumuls de bulle retirés par attaque (K).
"""
import random

RES = {'phys': .2, 'fire': .2, 'ice': 0, 'light': .2, 'wind': 0, 'quantum': 0, 'imag': 0}
ARM_W = {'L': {'wind', 'imag'}, 'R': {'ice', 'quantum'}}
BOSS_ATK = 663

class U:
    def __init__(s, **k):
        s.__dict__.update(dict(energy=0., ecost=0, over=0., cr=.05, cd=.5, dmg=0., brk=0., atk=0, df=1000,
                               buffs={}, mem=False, alive=True, stacks=0, cd_skill=0))
        s.__dict__.update(k); s.max = s.hp; s.av = 10000 / s.spd

class Battle:
    def __init__(s, team, buff, P, seed=0, log=False):
        s.R = random.Random(seed); s.P = P; s.buff = buff; s.log = [] if log else None
        s.t = 0.; s.phase = 1; s.H = P['H']; s.pool = s.H
        s.bubble = 0.; s.frag = False; s.frag_pending = False; s.tough = 800.; s.broken = False
        s.arms = {'L': dict(t=60., br=False), 'R': dict(t=60., br=False)}
        s.boss = U(name='Boss', spd=190.08, hp=1); s.bact = 0
        s.armu = U(name='Bras', spd=158.4, hp=1)
        s.allies = []; s.extra = []   # extra = mnémosprites / unités invoquées
        s.g = dict(numi=0, zone=0, mem=0, memc=.3, sun=0, beat=0, rm=0, rmult=0, robin=0, conc=0,
                   jq=0, pela=0, bs=0, besot=0, newbud=0., talent=0, sdmg=0, sac=0, ff=0)
        for name in team: s.allies.append(KITS[name](s))
        s.nw = None
        s.attacks = 0
        if 'castorice' in team:      # technique : −40 % PV à tous, Newbud à 30 %
            s.g['newbud'] = 34000 * .3
            for a in s.allies: s.lose(a, a.hp * .4, consume=True)

    def say(s, m):
        if s.log is not None: s.log.append(f"{s.t:6.0f} AV | P{s.phase} {s.pool / s.H * 100:5.1f}% | bulle {s.bubble:5.1f}% | rob {s.tough:5.0f} | {m}")

    # ---------- PV, surcharge, soins ----------
    def lose(s, a, amt, consume=False, atrophy=False):
        sh = getattr(a, 'shield', 0)
        if not consume and sh > 0:
            ab = min(sh, amt); a.shield = sh - ab; amt -= ab
        real = min(amt, a.hp - 1); a.hp -= real
        if not consume and amt > real: a.over = min(a.max * s.P.get('OC', .5), a.over + amt - real)
        if real > 0:
            s.g['talent'] = 3
            if not s.frag and not s.broken: s.bubble = min(100., s.bubble + 0.2 * real / a.max * 100)
            if 'castorice' in s.names():
                if s.nw is not None: s.nw.hp = min(34000, s.nw.hp + real)
                else: s.g['newbud'] = min(34000, s.g['newbud'] + real)

    def heal(s, a, amt):
        if a.over > 0:
            c = min(a.over, amt); a.over -= c; amt -= c
        h = min(amt, a.max - a.hp); a.hp += h
        if h > 0 and 'castorice' in s.names():
            conv = min(h, 4080)
            if s.nw is not None: s.nw.hp = min(34000, s.nw.hp + conv)
            else: s.g['newbud'] = min(34000, s.g['newbud'] + conv)

    def names(s): return [a.name for a in s.allies]

    # ---------- dégâts ----------
    def nweak(s): return sum(2 for k in 'LR' if s.arms[k]['br'])

    def has_weak(s, target, elem):
        if target == 'boss': return any(s.arms[k]['br'] and elem in ARM_W[k] for k in 'LR')
        return elem in ARM_W[target]

    def hit(s, a, base, elem, targets, kind='other', tough=0, ignore_weak=False, attack=True,
            dmg_bonus=0., cd_bonus=0., cr_bonus=0., def_ign=0., res_pen=0., extra_mult=1.):
        """targets : liste de (cible, multiplicateur relatif, robustesse) ; cible = 'boss' | 'L' | 'R'."""
        P, g = s.P, s.g
        owner = a.owner if a.mem else a
        cr = a.cr + cr_bonus; cd = a.cd + cd_bonus; dmg = 1 + a.dmg + dmg_bonus
        # buffs d'équipe
        if 'rmc' in s.names():
            rmc = s.get('rmc'); cd += .12 * rmc.cd + .24
            if g['mem'] > 0 and owner.name == 'castorice': cr += .10
        if g['robin'] > 0: dmg += .50
        if 'robin' in s.names(): cd += .20
        if g['rm'] > 0: dmg += .32
        if g['sun'] > 0 and owner.name == g.get('sun_t'): dmg += .80; cr += .20
        if g['beat'] > 0 and owner.name == g.get('sun_t'): cd += .30 * s.get('sunday').cd + .12
        if g['sac'] > 0 and owner.name == g.get('sun_t'): cd += .36
        if a.name == 'castorice' or a.name == 'netherwing': dmg += .20 * g['talent']
        if kind == 'skill': dmg += .25 + (.30 if s.buff == 'innervation' else 0)
        if s.buff == 'momentum' and a.buffs.get('mom', 0) > 0: cd += .40
        if a.buffs.get('fx', 0) > 0: dmg += .0
        cr = min(cr, 1.)
        pen = res_pen + (.24 if g['numi'] > 0 else 0) + (.25 if g['rmult'] > 0 else 0) + (.24 if g['conc'] > 0 else 0)
        if s.nw is not None: pen += .20
        if a.name == 'acheron' and a.buffs.get('ult', 0) > 0: pen += .20
        vuln = 1 + (.30 if g['zone'] > 0 else 0) + (.35 if g['jq'] > 0 else 0)
        ign = def_ign + (.20 if s.buff == 'force' and a.mem else 0) + (.42 if g['pela'] > 0 else 0)
        if owner.name == 'castorice': ign += .30
        defm = 100 / ((90 + 20) * max(0, 1 - ign) + 100)
        over = .1 if owner.over > 0 else 1.
        brk_eff = 1 + owner.brk + (.5 if g['rm'] > 0 else 0) + (1. if s.buff == 'momentum' and owner.buffs.get('mom', 0) > 0 else 0)
        if owner.over > 0: brk_eff *= .5
        total = 0.
        tru = 1 + (.34 if (g['mem'] > 0 and owner.name == 'castorice' and 'rmc' in s.names()) else 0)
        for tgt, m, tg in targets:
            crit = 1 + cd if s.R.random() < cr else 1
            resm = 1 - RES[elem] + pen
            nw = s.nweak() if tgt == 'boss' else 2
            bossm = (2.0 if s.broken else .5) * (.8 + .05 * nw) * (1.0 if s.broken else .9)
            if tgt == 'boss' and not s.frag and not s.broken: bossm *= .1
            d = base * m * dmg * crit * defm * resm * vuln * bossm * over * tru * extra_mult
            total += d
            # robustesse
            if tg > 0:
                if tgt == 'boss':
                    if (s.frag or s.broken) and not s.broken and (ignore_weak or s.has_weak('boss', elem)):
                        s.tough -= tg * brk_eff
                else:
                    arm = s.arms[tgt]
                    if not arm['br'] and (ignore_weak or elem in ARM_W[tgt]):
                        arm['t'] -= tg * brk_eff
                        if arm['t'] <= 0: s.break_arm(tgt)
        # dégâts additionnels Tribbie (zone) et Robin (concerto)
        if attack and g['zone'] > 0 and 'tribbie' in s.names() and a.name != 'tribbie':
            tb = s.get('tribbie'); total += tb.max * .12 * (1 + tb.cr * tb.cd) * 1.1 * defm * (.5 if not s.broken else 2) * vuln
        if attack and g['conc'] > 0 and a.name != 'robin':
            rb = s.get('robin'); total += rb.atk * 1.2 * 2.5 * defm * .8 * (.5 if not s.broken else 2) * vuln
        s.pool -= total
        if attack:
            s.attacks += 1
            if s.frag:
                s.bubble -= s.P['K']
                for x in s.allies: s.heal(x, x.max * s.P.get('Hh', .05))
            if 'tribbie' in s.names() and a.name != 'tribbie': s.get('tribbie').energy += 1.5 * len(targets)
            if g['besot'] > 0:
                for x in [owner]: s.heal(x, 640)
            if 'luocha' in s.names() and s.get('luocha').buffs.get('field', 0) > 0:
                L = s.get('luocha'); s.heal(owner, L.atk * .18 + 240)
                for x in s.allies:
                    if x is not owner: s.heal(x, L.atk * .07 + 93)
            if 'feixiao' in s.names(): s.get('feixiao').stacks += .5
            if 'acheron' in s.names() and g['pela'] + g['jq'] + g['bs'] > 0: s.get('acheron').stacks = min(9, s.get('acheron').stacks + .5)
        s.check()
        return total

    def get(s, n):
        for a in s.allies:
            if a.name == n: return a

    def break_arm(s, k):
        arm = s.arms[k]; arm['br'] = True; arm['t'] = 0
        s.tough -= 70; s.pool -= .03 * s.H
        if s.frag:
            for x in s.allies: s.heal(x, x.max * .30)
        s.say(f"bras {k} cassé (−70 rob, −3 % PV)")
        s.check()

    def check(s):
        if s.frag and not s.broken and (s.bubble <= 0 or s.tough <= 0):
            s.pop()

    def pop(s):
        s.frag = False; s.broken = True; s.bubble = 0.; s.pool -= .15 * s.H
        s.boss.av += .5 * 10000 / s.boss.spd   # action retardée
        s.say("RUPTURE : bulle éclatée, −15 % PV, tous les ultimes partent")
        for a in s.allies:
            if a.alive: KITS_ULT[a.name](s, a, free=True)

    # ---------- tour du boss ----------
    def boss_turn(s):
        if s.broken:
            s.broken = False; s.tough = 800.; s.bubble = 0.; s.say("le boss sort de Rupture")
        if s.bubble >= 100 and not s.frag:
            s.frag = True; s.tough = 800.
            for a in s.allies: s.lose(a, a.max * 1.2, atrophy=True)
            s.boss.spd = 190.08 * 1.10; s.fturns = 0; s.say("Parfum de mort + 120 % PV max à tous"); return
        if s.frag:
            s.fturns = getattr(s, 'fturns', 0) + 1; s.boss.spd = 190.08 * min(1.6, 1.10 + .05 * s.fturns)
        else: s.boss.spd = 190.08
        if any(s.arms[k]['br'] for k in 'LR') and s.bact % 3 == 2:
            for k in 'LR': s.arms[k] = dict(t=60., br=False)
            s.armu.av = 0; s.say("le boss répare les bras"); s.bact += 1; return
        pat = ['stay', 'bury', 'mourn'] if s.phase == 1 else ['aoe', 'stay', 'bury', 'mourn']
        act = pat[s.bact % len(pat)]; s.bact += 1
        live = [a for a in s.allies if a.alive]
        # Réduction par la DÉF de la cible. Corrigée le 2026-11-29 : la version
        # d'origine l'avait inversée (plus de DÉF = plus de dégâts). Le calage
        # sur les runs réelles reste dans le bruit après correction.
        defm = lambda a: 1 - a.df / (a.df + 1100)
        if act == 'stay':
            a = s.R.choice(live); s.lose(a, BOSS_ATK * 4 * defm(a) + (a.max * .15 if s.frag else 0))
        elif act == 'bury':
            for a in live: s.lose(a, BOSS_ATK * 12 / len(live) * defm(a) + (a.max * .15 if s.frag else 0))
        elif act == 'mourn':
            for a in s.R.sample(live, min(3, len(live))): s.lose(a, a.max * .30)
        elif act == 'aoe':
            for a in live: s.lose(a, a.max * .80)
        for a in live:
            if a.energy is not None: a.energy += 10
        if s.buff == 'innervation':
            pass

    def arm_turn(s):
        for k in 'LR':
            if s.arms[k]['br']:
                s.arms[k] = dict(t=60., br=False)
        live = [a for a in s.allies if a.alive]
        for _ in range(2):
            a = s.R.choice(live)
            s.lose(a, BOSS_ATK * 3 * (1 - a.df / (a.df + 1100)) + (a.max * .08 if s.frag else 0))

    # ---------- boucle ----------
    def run(s, limit=2000):
        it = 0
        while s.t < limit and it < 20000:
            it += 1
            units = [a for a in s.allies if a.alive] + [x for x in s.extra if x.alive] + [s.boss, s.armu]
            u = min(units, key=lambda x: x.av)
            dt = max(0., u.av); s.t += dt
            for x in units: x.av -= dt
            if u is s.boss: s.boss_turn(); s.boss.av = 10000 / s.boss.spd
            elif u is s.armu: s.arm_turn(); s.armu.av = 10000 / s.armu.spd
            else:
                if s.buff == 'innervation' and not u.mem and u.hp <= u.max * .01: s.heal(u, u.max * .15)
                KITS_TURN[u.name](s, u)
                for k in list(u.buffs):
                    u.buffs[k] -= 1
                    if u.buffs[k] <= 0: del u.buffs[k]
                if u.alive and u.av <= 0: u.av = 10000 / u.spd
            if s.pool <= 0:
                if s.phase == 1:
                    s.say("=== fin de la phase 1 ==="); s.p1 = s.t
                    s.phase = 2; s.pool = s.H; s.broken = False; s.frag = False; s.tough = 800.
                    s.bubble = min(100., s.bubble + 40); s.bact = 0
                    for a in s.allies: s.lose(a, a.max * .8, atrophy=True)
                else:
                    s.say("=== boss vaincu ==="); return s.t
        return None

# ======================= KITS =======================
KITS, KITS_TURN, KITS_ULT = {}, {}, {}
def kit(name):
    def deco(f): KITS[name] = f; return f
    return deco

def fwd(s, a, pct):
    a.av = max(0., a.av - pct * 10000 / a.spd)

def generic_ult_ready(a): return a.ecost and a.energy >= a.ecost

# --- Castorice + Netherwing ---
@kit('castorice')
def _(s): return U(name='castorice', elem='quantum', hp=8938, spd=91, cr=.515 + .32, cd=1.851, dmg=.244, df=1086, energy=None)
def castorice_ult(s, a, free=False):
    if s.nw is None and (s.g['newbud'] >= 34000 or free and s.g['newbud'] >= 17000):
        s.nw = U(name='netherwing', elem='quantum', hp=34000, spd=165, mem=True, owner=a, cr=a.cr, cd=a.cd, dmg=a.dmg)
        s.nw.max = 34000; s.nw.hp = max(s.g['newbud'], 17000); s.nw.av = 0; s.nw.turns = 0
        s.extra.append(s.nw); s.g['newbud'] = 0; s.say("Castorice ultime : Netherwing")
        if 'tribbie' in s.names(): tribbie_fua(s)
        if s.buff == 'momentum': a.buffs['mom'] = 3
def castorice_turn(s, a):
    if s.nw is None and s.g['newbud'] >= 34000: castorice_ult(s, a)
    if s.nw is not None:
        for x in s.allies: s.lose(x, x.hp * .40, consume=True)
        s.hit(a, a.max * .30, 'quantum', [('boss', 1, 10), ('L', 1, 10), ('R', 1, 10)], kind='skill')
        s.hit(s.nw, a.max * .50, 'quantum', [('boss', 1, 10), ('L', 1, 10), ('R', 1, 10)], kind='skill', attack=False)
        s.say("Castorice compétence améliorée")
    else:
        for x in s.allies: s.lose(x, x.hp * .30, consume=True)
        tgt = 'R' if not s.arms['R']['br'] else 'boss'
        side = [t for t in ('boss', 'L', 'R') if t != tgt][:2]
        s.hit(a, a.max * .50, 'quantum', [(tgt, 1, 20), (side[0], .6, 10), (side[1], .6, 10)], kind='skill')
        s.say(f"Castorice compétence · Newbud {s.g['newbud'] / 340:.0f}%")
    if s.g['mem'] > 0: s.g['mem'] -= 1
    if s.g['sun'] > 0 and s.g.get('sun_t') == 'castorice': s.g['sun'] -= 1
    if 'rmc' in s.names(): s.g['memc'] += .03
    if s.g['newbud'] >= 34000 and s.nw is None: castorice_ult(s, a)
KITS_TURN['castorice'] = castorice_turn; KITS_ULT['castorice'] = castorice_ult

def nw_turn(s, w):
    w.turns += 1
    burst = w.turns >= 3 or s.broken or (s.frag and s.has_weak('boss', 'quantum')) or s.g['sun'] > 0 or s.tough < 250
    if not burst and w.turns < 3:
        s.hit(w, w.owner.max * .40, 'quantum', [('boss', 1, 10), ('L', 1, 10), ('R', 1, 10)], kind='mem'); s.say("Netherwing : Griffe")
        return
    k = 0; mults = [.24, .28, .34]
    while w.hp > 0 and k < 8:
        m = mults[min(k, 2)]
        s.hit(w, w.owner.max * m, 'quantum', [('boss', 1, 10), ('L', 1, 10), ('R', 1, 10)], kind='mem', dmg_bonus=.30 * min(k, 6))
        w.hp -= 8500; k += 1
    tgts = [s.R.choice(['boss', 'L', 'R']) for _ in range(6)]
    for t_ in tgts: s.hit(w, w.owner.max * .40, 'quantum', [(t_, 1, 5)], kind='mem', dmg_bonus=.30 * min(k, 6), attack=False)
    s.attacks += 1
    if s.frag: s.bubble -= s.P['K']
    for x in s.allies: s.heal(x, w.owner.max * .06 + 800)
    s.say(f"Netherwing : {k} Souffles + explosion")
    w.alive = False; s.extra.remove(w); s.nw = None
    fwd(s, w.owner, .12)
KITS_TURN['netherwing'] = nw_turn

# --- Pionnier Souvenir (E6) + Mem ---
@kit('rmc')
def _(s): return U(name='rmc', elem='ice', hp=2733, spd=146, cr=.231, cd=2.214, atk=1490, df=983, energy=80, ecost=160)
def rmc_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.g['memc'] += .4
        s.hit(a, a.atk * 2.64, 'ice', [('boss', 1, 20), ('L', 1, 20), ('R', 1, 20)], kind='ult', cr_bonus=1)
        if s.buff == 'momentum': a.buffs['mom'] = 3
        if 'tribbie' in s.names(): tribbie_fua(s)
def rmc_turn(s, a):
    rmc_ult(s, a)
    tgt = 'R' if not s.arms['R']['br'] else 'boss'
    s.hit(a, a.atk * 1.0, 'ice', [(tgt, 1, 10)], kind='basic'); a.energy += 20
    s.g['memc'] += .20
    if s.g['memc'] >= 1:
        s.g['memc'] = 0; s.g['mem'] = 3; c = s.get('castorice')
        if c: c.av = 0; s.say("Mem : soutien sur Castorice (action immédiate)")
KITS_TURN['rmc'] = rmc_turn; KITS_ULT['rmc'] = rmc_ult

# --- Tribbie ---
@kit('tribbie')
def _(s): return U(name='tribbie', elem='quantum', hp=5216, spd=93, cr=.552 + .32, cd=1.767, dmg=.10, df=1459, energy=30, ecost=120)
def tribbie_fua(s):
    t = s.get('tribbie')
    s.hit(t, t.max * .18, 'quantum', [('boss', 1, 5), ('L', 1, 5), ('R', 1, 5)], kind='fua')
def tribbie_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.g['zone'] = 2; a.max = 5216 + .09 * sum(x.max for x in s.allies if x is not a)
        s.hit(a, a.max * .30, 'quantum', [('boss', 1, 20), ('L', 1, 20), ('R', 1, 20)], kind='ult')
        for x in s.allies: fwd(s, x, .24)     # Ça n'arrête pas de danser ! S5
        if s.buff == 'momentum': a.buffs['mom'] = 3
        s.say("Tribbie ultime : zone")
def tribbie_turn(s, a):
    tribbie_ult(s, a)
    if s.g['numi'] <= 1: s.g['numi'] = 3; a.energy += 30
    else:
        tgt = 'R' if not s.arms['R']['br'] else 'boss'
        s.hit(a, a.max * .30, 'quantum', [(tgt, 1, 10)], kind='basic'); a.energy += 20
    s.g['numi'] = max(0, s.g['numi'] - 1); s.g['zone'] = max(0, s.g['zone'] - 1)
    if a.max > 5216 and s.g['zone'] == 0: a.max = 5216; a.hp = min(a.hp, a.max)
KITS_TURN['tribbie'] = tribbie_turn; KITS_ULT['tribbie'] = tribbie_ult

# --- Luocha ---
@kit('luocha')
def _(s): return U(name='luocha', elem='imag', hp=3861, spd=143, atk=2749, df=934, cr=.205, cd=.849, energy=60, ecost=100)
def luocha_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.hit(a, a.atk * 2.0, 'imag', [('boss', 1, 20), ('L', 1, 20), ('R', 1, 20)], kind='ult'); a.stacks += 1
        if s.buff == 'momentum': a.buffs['mom'] = 3
        if 'tribbie' in s.names(): tribbie_fua(s)
def luocha_turn(s, a):
    luocha_ult(s, a)
    low = min(s.allies, key=lambda x: (x.hp - x.over) / x.max)
    if a.cd_skill <= 0 and ((low.hp - low.over) / low.max < .5 or low.over > 0):
        s.heal(low, a.atk * .60 + 800); a.cd_skill = 2; a.stacks += 1; a.energy += 30
    else:
        tgt = 'L' if not s.arms['L']['br'] else 'boss'
        s.hit(a, a.atk, 'imag', [(tgt, 1, 10)], kind='basic'); a.energy += 20; a.cd_skill -= 1
    if a.stacks >= 2: a.stacks = 0; a.buffs['field'] = 3
KITS_TURN['luocha'] = luocha_turn; KITS_ULT['luocha'] = luocha_ult

# --- Sunday ---
@kit('sunday')
def _(s): return U(name='sunday', elem='imag', hp=4541, spd=136, cr=.101, cd=2.078, atk=1784, df=1564, energy=25, ecost=130)
def sunday_target(s):
    for n in ('castorice', 'feixiao', 'acheron', 'theherta'):
        if s.get(n): return s.get(n)
def sunday_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        t = sunday_target(s); s.g['beat'] = 3; s.g['sun_t'] = t.name; s.g['sac'] = 2
        if s.buff == 'momentum': a.buffs['mom'] = 3
def sunday_turn(s, a):
    sunday_ult(s, a)
    t = sunday_target(s); s.g['sun_t'] = t.name; s.g['sun'] = 2; s.g['sac'] = 2; a.energy += 30
    if s.g['beat'] > 0: s.g['beat'] -= 1
    t.av = 0
    if s.nw is not None and t.name == 'castorice': s.nw.av = 0
KITS_TURN['sunday'] = sunday_turn; KITS_ULT['sunday'] = sunday_ult

# --- Ruan Mei ---
@kit('ruanmei')
def _(s):
    s.g['rm'] = 0
    return U(name='ruanmei', elem='ice', hp=4420, spd=162, cr=.108, cd=.623, atk=1675, df=2059, energy=60, ecost=130, brk=1.6)
def rm_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.g['rmult'] = 2
        if s.buff == 'momentum': a.buffs['mom'] = 3
        if 'tribbie' in s.names(): tribbie_fua(s)
def rm_turn(s, a):
    rm_ult(s, a)
    if s.g['rm'] <= 1: s.g['rm'] = 3; a.energy += 30
    else:
        tgt = 'R' if not s.arms['R']['br'] else 'boss'
        s.hit(a, a.atk, 'ice', [(tgt, 1, 10)], kind='basic'); a.energy += 20
    s.g['rm'] -= 1; s.g['rmult'] = max(0, s.g['rmult'] - 1)
KITS_TURN['ruanmei'] = rm_turn; KITS_ULT['ruanmei'] = rm_ult

# --- Gallagher (E6) ---
@kit('gallagher')
def _(s): return U(name='gallagher', elem='fire', hp=4587, spd=149, atk=1414, df=987, energy=60, ecost=110, brk=.2)
def gal_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.g['besot'] = 2; s.hit(a, a.atk * 1.5, 'fire', [('boss', 1, 20), ('L', 1, 20), ('R', 1, 20)], kind='ult')
        if s.buff == 'momentum': a.buffs['mom'] = 3
        if 'tribbie' in s.names(): tribbie_fua(s)
def gal_turn(s, a):
    gal_ult(s, a)
    low = min(s.allies, key=lambda x: (x.hp - x.over) / x.max)
    if (low.hp - low.over) / low.max < .6 or low.over > 0: s.heal(low, 1600 * 1.4); a.energy += 30
    else: s.hit(a, a.atk, 'fire', [('boss', 1, 10)], kind='basic'); a.energy += 20
    s.g['besot'] = max(0, s.g['besot'] - 1)
KITS_TURN['gallagher'] = gal_turn; KITS_ULT['gallagher'] = gal_ult

# --- Aventurine (boucliers) ---
@kit('aventurine')
def _(s): return U(name='aventurine', elem='imag', hp=3622, spd=114, cr=.224, cd=.869, df=4344, energy=60, ecost=110)
def av_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.hit(a, a.df * 2.7, 'imag', [('boss', 1, 30)], kind='ult', cd_bonus=0)
        if s.buff == 'momentum': a.buffs['mom'] = 3
def av_turn(s, a):
    av_ult(s, a)
    for x in s.allies: x.shield = a.df * .24 + 320
    a.energy += 30
    # contre-attaque (Blind Bet) : 7 rebonds de 25 % DÉF
    a.stacks += 3
    if a.stacks >= 7:
        a.stacks = 0
        for _ in range(7): s.hit(a, a.df * .25, 'imag', [(s.R.choice(['boss', 'L', 'R']), 1, 3)], kind='fua', attack=False)
        s.attacks += 1
KITS_TURN['aventurine'] = av_turn; KITS_ULT['aventurine'] = av_ult

# --- Robin (E2) ---
@kit('robin')
def _(s): return U(name='robin', elem='phys', hp=3500, spd=110, atk=3600, df=1000, energy=60, ecost=160)
def robin_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.g['conc'] = 1
        for x in s.allies:
            if x is not a: x.av = 0
        a.av = 10000 / 90
        if s.buff == 'momentum': a.buffs['mom'] = 3
def robin_turn(s, a):
    if s.g['conc'] > 0: s.g['conc'] = 0
    robin_ult(s, a)
    if s.g['robin'] <= 1: s.g['robin'] = 3; a.energy += 35
    else: s.hit(a, a.atk, 'phys', [('boss', 1, 10)], kind='basic'); a.energy += 20
    s.g['robin'] -= 1
KITS_TURN['robin'] = robin_turn; KITS_ULT['robin'] = robin_ult

# --- Feixiao ---
@kit('feixiao')
def _(s): return U(name='feixiao', elem='wind', hp=3160, spd=137, atk=2638, cr=.82, cd=1.692, dmg=.10, df=1121, energy=None)
def fx_ult(s, a, free=False):
    if a.stacks >= 6 or free:
        if not free: a.stacks -= 6
        for i in range(6): s.hit(a, a.atk * .9, 'wind', [('boss', 1, 5)], kind='ult', ignore_weak=True, dmg_bonus=.6, attack=(i == 0))
        s.hit(a, a.atk * 1.6, 'wind', [('boss', 1, 10)], kind='ult', ignore_weak=True, dmg_bonus=.6, attack=False)
        if s.buff == 'momentum': a.buffs['mom'] = 3
        if 'tribbie' in s.names(): tribbie_fua(s)
        s.say("Feixiao ultime")
def fx_turn(s, a):
    fx_ult(s, a)
    tgt = 'L' if not s.arms['L']['br'] else 'boss'
    s.hit(a, a.atk * 2.0, 'wind', [(tgt, 1, 20)], kind='skill')
    s.hit(a, a.atk * 1.1, 'wind', [(tgt, 1, 5)], kind='fua')
    fx_ult(s, a)
KITS_TURN['feixiao'] = fx_turn; KITS_ULT['feixiao'] = fx_ult

# --- Moze (4★ E6) ---
@kit('moze')
def _(s): return U(name='moze', elem='light', hp=2900, spd=120, atk=2800, cr=.6, cd=1.4, df=900, energy=60, ecost=120)
def moze_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.hit(a, a.atk * 2.7, 'light', [('boss', 1, 30)], kind='ult')
def moze_turn(s, a):
    moze_ult(s, a)
    s.hit(a, a.atk * 1.5, 'light', [('boss', 1, 20)], kind='skill'); a.energy += 30
    for _ in range(2): s.hit(a, a.atk * 1.6, 'light', [('boss', 1, 10)], kind='fua')
KITS_TURN['moze'] = moze_turn; KITS_ULT['moze'] = moze_ult

# --- Acheron (E1) + Nihilité ---
@kit('acheron')
def _(s): return U(name='acheron', elem='light', hp=2965, spd=103, atk=3600, cr=.514 + .18, cd=2.402, dmg=.10, df=1160, energy=None)
def ach_ult(s, a, free=False):
    if a.stacks >= 9 or free:
        if not free: a.stacks = 0
        a.buffs['ult'] = 1; nih = sum(1 for n in ('jiaoqiu', 'pela', 'blackswan') if s.get(n))
        mult = 1.6 if nih >= 2 else 1.15
        for i in range(3): s.hit(a, a.atk * (.24 + .15 * 3), 'light', [('boss', 1, 5)], kind='ult', ignore_weak=True, extra_mult=mult, dmg_bonus=.9, attack=(i == 0))
        s.hit(a, a.atk * 1.2, 'light', [('boss', 1, 5), ('L', 1, 5), ('R', 1, 5)], kind='ult', ignore_weak=True, extra_mult=mult, dmg_bonus=.9, attack=False)
        for i in range(6): s.hit(a, a.atk * .25, 'light', [(s.R.choice(['boss', 'L', 'R']), 1, 0)], kind='ult', extra_mult=mult, dmg_bonus=.9, attack=False)
        if s.buff == 'momentum': a.buffs['mom'] = 3
        if 'tribbie' in s.names(): tribbie_fua(s)
        s.say("Acheron ultime")
def ach_turn(s, a):
    ach_ult(s, a)
    s.hit(a, a.atk * 1.6, 'light', [('boss', 1, 20), ('L', .6, 10), ('R', .6, 10)], kind='skill'); a.stacks = min(9, a.stacks + 1)
    ach_ult(s, a)
KITS_TURN['acheron'] = ach_turn; KITS_ULT['acheron'] = ach_ult
def nihil(name, elem, hp, spd, atk, key, dmgmult):
    @kit(name)
    def _(s): return U(name=name, elem=elem, hp=hp, spd=spd, atk=atk, cr=.1, cd=1.0, df=1100, energy=60, ecost=110)
    def ult(s, a, free=False):
        if free or a.energy >= a.ecost:
            if not free: a.energy = 5
            s.g[key] = 3; s.hit(a, a.atk * dmgmult, elem, [('boss', 1, 20), ('L', 1, 20), ('R', 1, 20)], kind='ult')
            if s.get('acheron'): s.get('acheron').stacks = min(9, s.get('acheron').stacks + 1)
            if s.buff == 'momentum': a.buffs['mom'] = 3
    def turn(s, a):
        ult(s, a)
        s.hit(a, a.atk * 1.5, elem, [('boss', 1, 20), ('L', .6, 10), ('R', .6, 10)], kind='skill'); a.energy += 30
        s.g[key] = max(s.g[key], 2)
        if s.get('acheron'): s.get('acheron').stacks = min(9, s.get('acheron').stacks + 1)
        s.g[key] = max(0, s.g[key] - 1) if s.g[key] > 2 else s.g[key]
    KITS_TURN[name] = turn; KITS_ULT[name] = ult
nihil('jiaoqiu', 'fire', 3753, 139, 1894, 'jq', 1.0)
nihil('pela', 'ice', 3000, 130, 2000, 'pela', 1.0)
nihil('blackswan', 'wind', 3096, 146, 2763, 'bs', 1.2)

# --- La Grande Herta (E0) + Himeko ---
@kit('theherta')
def _(s): return U(name='theherta', elem='ice', hp=3613, spd=108, atk=3251, cr=.46, cd=1.938, dmg=.22, df=1160, energy=60, ecost=220)
def herta_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.hit(a, a.atk * 2.0, 'ice', [('boss', 1, 20), ('L', 1, 20), ('R', 1, 20)], kind='ult', dmg_bonus=.8 if s.get('himeko') else .4)
        a.buffs['enh'] = 2; fwd(s, a, 1.0)
        if s.buff == 'momentum': a.buffs['mom'] = 3
        if 'tribbie' in s.names(): tribbie_fua(s)
def herta_turn(s, a):
    herta_ult(s, a)
    if a.buffs.get('enh', 0) > 0:
        s.hit(a, a.atk * (0.8 + 0.08 * 25), 'ice', [('boss', 1, 15), ('L', .8, 10), ('R', .8, 10)], kind='skill', dmg_bonus=.5)
        s.hit(a, a.atk * .4 * 25 / 10, 'ice', [('boss', 1, 5), ('L', 1, 5), ('R', 1, 5)], kind='skill', dmg_bonus=.5, attack=False)
        a.energy += 30
    else:
        tgt = 'R' if not s.arms['R']['br'] else 'boss'
        s.hit(a, a.atk * .8, 'ice', [(tgt, 1, 20), ('L', .5, 10), ('boss', .5, 10)], kind='skill'); a.energy += 30
KITS_TURN['theherta'] = herta_turn; KITS_ULT['theherta'] = herta_ult
@kit('himeko')
def _(s): return U(name='himeko', elem='fire', hp=3122, spd=98, atk=4047, cr=.25, cd=1.744, dmg=.3, df=1033, energy=60, ecost=120)
def himeko_ult(s, a, free=False):
    if free or a.energy >= a.ecost:
        if not free: a.energy = 5
        s.hit(a, a.atk * 2.3, 'fire', [('boss', 1, 20), ('L', 1, 20), ('R', 1, 20)], kind='ult')
        if s.buff == 'momentum': a.buffs['mom'] = 3
def himeko_turn(s, a):
    himeko_ult(s, a)
    s.hit(a, a.atk * 2.0, 'fire', [('boss', 1, 20), ('L', .6, 10), ('R', .6, 10)], kind='skill'); a.energy += 30
KITS_TURN['himeko'] = himeko_turn; KITS_ULT['himeko'] = himeko_ult

# ======================= exécution =======================
def simulate(team, buff, P, n=60, seed0=0):
    res, p1s = [], []
    for i in range(n):
        b = Battle(team, buff, P, seed=seed0 + i)
        r = b.run()
        res.append(r if r is not None else 2000.0); p1s.append(getattr(b, 'p1', 2000.0))
    res.sort(); p1s.sort()
    return dict(med=res[n // 2], p10=res[n // 10], p90=res[(9 * n) // 10], p1=p1s[n // 2], fail=sum(1 for x in res if x >= 2000) / n)
