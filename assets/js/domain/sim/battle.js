/**
 * battle.js — simulateur tour par tour du Nœud 2 de l'Ombre apocalyptique 4.7
 * (« Guide de la putréfaction », difficulté 4).
 *
 * C'est un portage FIDÈLE de tools/battle.py, le simulateur Python qui a été
 * calé sur les runs mesurées en jeu (voir data/boss/as-4.7-noeud2.json). Toute
 * différence de logique entre les deux fichiers est un bug : on corrige les
 * deux en même temps, puis on relance `node tools/test_sim.mjs`.
 *
 * Ce qui change par rapport au Python :
 *   - les stats des personnages viennent du compte (import UID ou formulaire)
 *     au lieu d'être écrites en dur ; les valeurs en dur restent comme repli ;
 *   - le tirage aléatoire est un mulberry32 à graine, pour que deux évaluations
 *     de l'optimiseur voient les mêmes combats (nombres aléatoires communs) ;
 *   - le taux de régénération d'énergie (RÉG) multiplie les gains d'énergie.
 *     Il vaut 0 pour les persos qui ont servi au calage, donc rien ne bouge.
 *
 * Mécaniques du boss (texte du jeu + wiki), rappel :
 *   Rêve de mort : −90 % de DGT subis, robustesse protégée. Chaque PV perdu par
 *     un allié remplit la Bulle (0,2 % par 1 % de PV max). Bulle pleine → au
 *     tour du boss : Parfum de mort + atrophie 120 % PV max à tous.
 *   Parfum de mort : chaque ATTAQUE retire des cumuls de bulle et soigne ;
 *     VIT du boss +10 % puis +5 %/tour.
 *   Bulle vide OU robustesse à 0 : −15 % PV max, Rupture, tous les ultimes
 *     alliés se déclenchent (Braises destructrices).
 *   Bras (×2, robustesse 60) : gauche Vent/Imaginaire, droit Glace/Quantique.
 *   Surcharge : DGT au-delà des PV → surcharge (−90 % DGT infligés).
 */

export const RES = { phys: 0.2, fire: 0.2, ice: 0, light: 0.2, wind: 0, quantum: 0, imag: 0 };
const ARM_W = { L: new Set(["wind", "imag"]), R: new Set(["ice", "quantum"]) };
const BOSS_ATK = 663;
/** Constante de DGT de rupture au niveau 80 et multiplicateurs d'élément (formule du jeu). */
const NIV80 = 3767.55;
const MULT_ELEM = { phys: 2, fire: 2, ice: 1, light: 1, wind: 1.5, quantum: 0.5, imag: 0.5 };
const NW_MAX = 34000;

/** Générateur à graine (mulberry32), mélangé pour que les graines voisines divergent. */
export function rng(seed) {
  let a = Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class U {
  constructor(k) {
    Object.assign(
      this,
      {
        energy: 0, ecost: 0, over: 0, cr: 0.05, cd: 0.5, dmg: 0, brk: 0, atk: 0, df: 1000,
        buffs: {}, mem: false, alive: true, stacks: 0, cd_skill: 0, err: 0, shield: 0,
      },
      k
    );
    this.max = this.hp;
    this.av = 10000 / this.spd;
  }
}

export class Battle {
  /**
   * @param {{kit: string, st?: object}[]} team  4 membres au plus, `kit` = clé de KITS.
   * @param {"force"|"innervation"|"momentum"} buff  bénédiction choisie.
   * @param {{H: number, K: number, Hh?: number, OC?: number}} P  paramètres calés.
   */
  constructor(team, buff, P, seed = 0, log = false) {
    this.rand = rng(seed);
    this.P = P;
    this.buff = buff;
    this.log = log ? [] : null;
    this.t = 0;
    this.phase = 1;
    this.H = P.H;
    this.pool = this.H;
    this.bubble = 0;
    this.frag = false;
    this.tough = 800;
    this.broken = false;
    this.fturns = 0;
    this.arms = { L: { t: 60, br: false }, R: { t: 60, br: false } };
    this.boss = new U({ name: "Boss", spd: 190.08, hp: 1 });
    this.bact = 0;
    this.armu = new U({ name: "Bras", spd: 158.4, hp: 1 });
    this.allies = [];
    this.extra = [];
    this.g = {
      numi: 0, zone: 0, mem: 0, memc: 0.3, sun: 0, beat: 0, rm: 0, rmult: 0, robin: 0, conc: 0,
      jq: 0, pela: 0, bs: 0, besot: 0, newbud: 0, talent: 0, sac: 0, sun_t: null,
    };
    /** Points de compétence partagés : 3 au départ, 5 au maximum. */
    this.sp = 3;
    /** DGT sur la durée : { clé: { src, elem, mult, tours, cible, … } }. */
    this.dots = {};
    this.kits = new Set(team.map((m) => m.kit));
    for (const m of team) {
      if (!KITS[m.kit] && m.st && m.st.auto) KITS[m.kit] = creerKitAuto(m.kit, m.st.auto);
      this.allies.push(KITS[m.kit].make(this, m.st || {}));
    }
    this.appliquerEffets(team);
    if (this.boucliersDepart) for (const x of this.allies) x.shield = this.boucliersDepart;
    if (this.torture) for (const x of this.allies) if ((x.ehr || 0) >= 0.75) x.atk += x.batk;
    if (this.departArcanes) ajoutArcanes(this, 1);
    if (this.has("ruanmei")) {
      for (const x of this.allies) {
        if (x.name === "ruanmei") continue;
        x.spd += 0.1 * x.vitBase;
        x.av = 10000 / x.spd;
        if (x.spd0) x.spd0 = x.spd; // Castorice : VIT de référence pour sa trace
      }
    }
    this.nw = null;
    this.attacks = 0;
    this.p1 = null;
    if (this.has("castorice")) {
      // Technique de Castorice : −40 % PV à tous, Newbud démarre à 30 %.
      this.g.newbud = NW_MAX * 0.3;
      for (const a of this.allies) this.lose(a, a.hp * 0.4, true);
    }
  }

  has(n) {
    return this.kits.has(n);
  }

  /**
   * Peut-on dépenser un point de compétence ? Les DPS prennent le dernier point ;
   * soutiens et soigneurs en laissent un pour eux (`reserve` = 1), sauf urgence.
   */
  peutPC(reserve = 0) {
    return this.sp >= 1 + reserve;
  }

  depensePC() {
    this.sp = Math.max(0, this.sp - 1);
  }

  gagnePC(n = 1) {
    this.sp = Math.min(5, this.sp + n);
  }

  /**
   * Effets de sets que le panneau ne montre pas (cf. domain/sim/sets.js),
   * déjà filtrés par leurs conditions dans profils.js. Appliqués une fois, au
   * début du combat.
   */
  appliquerEffets(team) {
    this.g.memoIgn = 0;
    this.g.suivant = null;
    team.forEach((m, i) => {
      const u = this.allies[i];
      for (const e of (m.st && m.st.effets) || []) {
        const v = e.v;
        switch (e.t) {
          case "cd": u.cd += v; break;
          case "cr": u.cr += v; break;
          case "dmg": u.dmg += v; break;
          case "heal": u.healB += v; break;
          case "spd": u.spd += v; u.av = 10000 / u.spd; break;
          case "atkAbs": u.atk += v; break;
          case "cdMemo": u.cdMemo = (u.cdMemo || 0) + v; break;
          case "dmgSiMemo": u.dmgMemo = (u.dmgMemo || 0) + v; break;
          case "memoIgnDef": this.g.memoIgn += v; break;
          case "equipeCd": case "cdEquipe": for (const x of this.allies) x.cd += v; break;
          case "crEquipe": for (const x of this.allies) x.cr += v; break;
          case "equipeDmg": for (const x of this.allies) x.dmg += v; break;
          case "equipeAtk": case "equipeAtkPct": for (const x of this.allies) x.atk += x.batk * v; break;
          case "premierAtk": if (i !== 0) this.allies[0].atk += this.allies[0].batk * v; break;
          case "memeElement": for (const x of this.allies) if (x !== u && x.elem === u.elem) x.dmg += v; break;
          case "memeElementTous": for (const x of this.allies) if (x.elem === u.elem) x.dmg += v; break;
          case "dmgAllieMem": {
            const c = this.allies.find((x) => x.name === "castorice") || this.allies[0];
            c.dmg += v;
            break;
          }
          case "avance": u.av = Math.max(0, u.av - (v * 10000) / u.spd); break;
          case "energieDebut": if (u.energy !== null) u.energy += v; break;
          case "energieEquipeDebut": for (const x of this.allies) if (x.energy !== null) x.energy += v; break;
          // Effets déclenchés en cours de combat : on les note sur le porteur.
          case "messager": u.messagerN = (u.messagerN || 0) + v; break;
          case "dmgEquipeSurUlt": u.lcPsm = (u.lcPsm || 0) + v; u.lcPsmTours = e.tours || 3; break;
          case "avanceEquipeSurUlt": u.lcDanse = (u.lcDanse || 0) + v; break;
          case "vitEquipeSurUlt": u.lcVitUlt = (u.lcVitUlt || 0) + v; break;
          case "dmgAllieSuivant": u.lcSuivant = (u.lcSuivant || 0) + v; break;
          case "energieParCible": u.lcEnergieCible = (u.lcEnergieCible || 0) + v; break;
          case "energieAttaque": u.lcEnergieAtt = (u.lcEnergieAtt || 0) + v; break;
          case "energieAllieTour": u.lcQuid = (u.lcQuid || 0) + v; break;
          case "energieEquipeCompetence": u.lcShared = (u.lcShared || 0) + v; break;
          case "avanceApresBasique": u.lcMult = (u.lcMult || 0) + v; break;
          default: break;
        }
      }
    });
  }

  /** Après l'ultime d'un allié : effets de cône déclenchés par l'ultime. */
  apresUlt(a) {
    if (a.lcPsm) a.buffs.psm = a.lcPsmTours;
    if (a.lcDanse) for (const x of this.allies) fwd(this, x, a.lcDanse);
    if (a.lcVitUlt) for (const x of this.allies) fwd(this, x, a.lcVitUlt / (x.spd + a.lcVitUlt));
  }

  get(n) {
    for (const a of this.allies) if (a.name === n) return a;
    return null;
  }

  rand01() {
    return this.rand();
  }

  choice(arr) {
    return arr[Math.floor(this.rand() * arr.length)];
  }

  sample(arr, k) {
    const c = arr.slice();
    const out = [];
    for (let i = 0; i < k && c.length; i++) out.push(c.splice(Math.floor(this.rand() * c.length), 1)[0]);
    return out;
  }

  say(m) {
    if (this.log) {
      this.log.push(
        `${this.t.toFixed(0).padStart(6)} AV | P${this.phase} ${((this.pool / this.H) * 100).toFixed(1).padStart(5)}% | bulle ${this.bubble.toFixed(1).padStart(5)}% | rob ${this.tough.toFixed(0).padStart(5)} | ${m}`
      );
    }
  }

  /* ----------------------- PV, surcharge, soins ----------------------- */

  lose(a, amt, consume = false) {
    const sh = a.shield || 0;
    if (!consume && sh > 0) {
      const ab = Math.min(sh, amt);
      a.shield = sh - ab;
      amt -= ab;
    }
    const real = Math.min(amt, a.hp - 1);
    a.hp -= real;
    // Aile du néant, « Enveloppe du Cocon lunaire » : tant qu'il est là, les alliés ne
    // descendent pas sous 1 PV ; l'excédent est retiré à Aile du néant à 500 %.
    if (amt > real && this.nw && a !== this.nw) {
      this.nw.hp -= 5 * (amt - real);
      if (this.nw.hp <= 0) this.nw.hp = 0;
    } else if (!consume && amt > real) a.over = Math.min(a.max * (this.P.OC ?? 0.5), a.over + amt - real);
    // Luocha : un allié qui tombe à 50 % de PV ou moins reçoit automatiquement
    // l'effet de la compétence (sans tour ni PC), puis 2 tours de recharge.
    if (real > 0 && this.has("luocha") && !a.mem) {
      const L = this.get("luocha");
      if (L.cdAuto <= 0 && (a.hp - a.over) / a.max <= 0.5) {
        L.cdAuto = 2;
        this.heal(a, (L.atk * 0.6 + 800) * (1 + L.healB));
        L.stacks += 1;
        if (L.stacks >= 2) {
          L.stacks = 0;
          L.buffs.field = 3;
        }
      }
    }
    if (real > 0) {
      this.g.talent = 3;
      if (!this.frag && !this.broken) this.bubble = Math.min(100, this.bubble + (0.2 * real) / a.max * 100);
      if (this.has("castorice")) {
        if (this.nw) this.nw.hp = Math.min(NW_MAX, this.nw.hp + real);
        else this.g.newbud = Math.min(NW_MAX, this.g.newbud + real);
      }
    }
  }

  heal(a, amt) {
    if (a.over > 0) {
      const c = Math.min(a.over, amt);
      a.over -= c;
      amt -= c;
    }
    const h = Math.min(amt, a.max - a.hp);
    a.hp += h;
    if (h > 0 && this.has("castorice")) {
      const conv = Math.min(h, 4080);
      if (this.nw) this.nw.hp = Math.min(NW_MAX, this.nw.hp + conv);
      else this.g.newbud = Math.min(NW_MAX, this.g.newbud + conv);
    }
  }

  gain(a, x) {
    if (a.energy !== null) a.energy += x * (1 + (a.err || 0));
  }

  /* ------------------------------ dégâts ------------------------------ */

  nweak() {
    return (this.arms.L.br ? 2 : 0) + (this.arms.R.br ? 2 : 0);
  }

  hasWeak(target, elem) {
    if (target === "boss" && elem === "fire" && this.g.feuFaible > 0) return true;
    if (target === "boss") return ["L", "R"].some((k) => this.arms[k].br && ARM_W[k].has(elem));
    return ARM_W[target].has(elem);
  }

  /**
   * targets : liste de [cible, multiplicateur relatif, robustesse], cible ∈ boss | L | R.
   */
  hit(a, base, elem, targets, o = {}) {
    const {
      kind = "other", ignore_weak = false, attack = true, dmg_bonus = 0, cd_bonus = 0,
      cr_bonus = 0, def_ign = 0, res_pen = 0, extra_mult = 1, dot = false,
    } = o;
    const g = this.g;
    const owner = a.mem ? a.owner : a;
    let cr = a.cr + cr_bonus;
    let cd = a.cd + cd_bonus;
    let dmg = 1 + a.dmg + dmg_bonus;
    // Concerto de Robin : ATQ + 22,8 % de l'ATQ de Robin + 200, pour les coups calculés sur l'ATQ.
    if (g.conc > 0 && owner.scaleAtk && owner.name !== "robin") {
      const rb = this.get("robin");
      if (rb) base *= 1 + (0.228 * rb.atk + 200) / Math.max(1, owner.atk);
    }
    if (this.has("rmc")) {
      const rmc = this.get("rmc");
      cd += 0.12 * rmc.cd + 0.24;
      if (g.mem > 0 && owner.name === "castorice") cr += 0.1;
    }
    if (g.robin > 0) dmg += 0.5;
    if (g.nerfs > 0) cd += 0.15;
    if (g.bsEquipe) dmg += g.bsEquipe; // Cygne noir : +60 % de ses chances d'app. (max 72 %)
    if (this.has("bronya")) {
      dmg += 0.1; // trace « Puissance militaire »
      if (g.bron > 0 && owner.name === g.bron_t) dmg += 0.66;
      if (g.bronUlt > 0) {
        cd += g.bronCd;
        if (owner.scaleAtk) base *= 1 + (0.55 * owner.batk) / Math.max(1, owner.atk);
      }
    }
    if (this.has("robin")) cd += 0.2;
    if (g.rm > 0) dmg += 0.32 + (g.rmBonus || 0);
    if (g.robinAtk && g.conc > 0) dmg += 0; // (l'ATQ du Concerto est ajoutée à la base, cf. atkConcerto)
    if (g.sun > 0 && owner.name === g.sun_t) { dmg += 0.8; cr += 0.2; }
    if (g.beat > 0 && owner.name === g.sun_t) cd += 0.3 * this.get("sunday").cd + 0.12;
    if (g.sac > 0 && owner.name === g.sun_t) cd += 0.36;
    if (a.name === "castorice" || a.name === "netherwing") dmg += 0.2 * g.talent;
    // Aile du néant invoqué : +10 % DGT à toute l'équipe pendant 3 tours (talent du mnémesprit).
    if (g.nwEquipe > 0) dmg += 0.1;
    // Feixiao : +60 % DGT 2 tours après son ATQ de suivi (talent) ; +36 % DGT CRIT
    // sur ses ATQ de suivi, ultime compris (trace « Transcendance spirituelle »).
    if (a.name === "feixiao") {
      if ((a.buffs.fxdmg || 0) > 0) dmg += 0.6;
      if (kind === "fua" || kind === "ult") cd += 0.36;
    }
    // Tribbie : +72 % DGT par cumul après son ATQ de suivi (3 max, 3 tours).
    if (a.name === "tribbie" && (a.buffs.agneau || 0) > 0) dmg += 0.72 * (a.agneau || 0);
    // Effets de cônes et de sets (cf. appliquerEffets).
    if (owner.dmgMemo && (owner.name === "rmc" || this.nw)) dmg += owner.dmgMemo;
    if (owner.tmpDmg) dmg += owner.tmpDmg;
    for (const x of this.allies) if (x.lcPsm && (x.buffs.psm || 0) > 0) dmg += x.lcPsm;
    if (kind === "skill") dmg += 0.25 + (this.buff === "innervation" ? 0.3 : 0);
    if (this.buff === "momentum" && (a.buffs.mom || 0) > 0) cd += 0.4;
    cr = Math.min(cr, 1);
    let pen = res_pen + (g.numi > 0 ? 0.24 : 0) + (g.rmult > 0 ? 0.25 : 0) + (g.conc > 0 ? 0.24 : 0);
    if (this.nw) pen += 0.2;
    if (a.name === "acheron" && (a.buffs.ult || 0) > 0) pen += 0.2;
    const vuln = 1 + (g.zone > 0 ? 0.3 : 0) + (g.jq > 0 ? 0.35 : 0);
    let ign = def_ign + (this.buff === "force" && a.mem ? 0.2 : 0) + (g.pela > 0 ? 0.42 : 0) + (g.bsDef > 0 ? 0.208 : 0);
    if (owner.name === "castorice" && owner.fleur) ign += 0.3; // cône signature
    if (a.mem) ign += g.memoIgn || 0;
    const defm = 100 / ((90 + 20) * Math.max(0, 1 - ign) + 100);
    const over = owner.over > 0 ? 0.1 : 1;
    // Efficacité de Rupture (réduction de robustesse). L'EFFET de Rupture (owner.brk)
    // augmente les DGT de rupture, pas la robustesse retirée : il n'entre pas ici.
    let brkEff = 1 + (g.rm > 0 ? 0.5 : 0) + (this.buff === "momentum" && (owner.buffs.mom || 0) > 0 ? 1 : 0);
    if (o.brk_bonus && !this.broken) brkEff += o.brk_bonus;
    if (owner.over > 0) brkEff *= 0.5;
    let total = 0;
    const tru = 1 + (g.mem > 0 && owner.name === "castorice" && this.has("rmc") ? 0.34 : 0);
    for (const [tgt, m, tg] of targets) {
      const crit = !dot && this.rand() < cr ? 1 + cd : 1;
      const resm = 1 - RES[elem] + pen;
      const nw = tgt === "boss" ? this.nweak() : 2;
      let bossm = (this.broken ? 2.0 : 0.5) * (0.8 + 0.05 * nw) * (this.broken ? 1.0 : 0.9);
      if (tgt === "boss" && !this.frag && !this.broken) bossm *= 0.1;
      total += base * m * dmg * crit * defm * resm * vuln * bossm * over * tru * extra_mult;
      // Super-rupture (Luciole en Combustion…) : la robustesse « retirée » à une cible
      // déjà en Rupture devient des DGT de super-rupture.
      if (tg > 0 && tgt === "boss" && this.broken && owner.superRupture > 0) {
        total += NIV80 * ((tg * brkEff) / 10) * (1 + owner.brk) * owner.superRupture * defm * resm * vuln * bossm;
      }
      if (tg > 0) {
        if (tgt === "boss") {
          if ((this.frag || this.broken) && !this.broken && (ignore_weak || this.hasWeak("boss", elem) || o.faible)) {
            this.tough -= tg * brkEff;
            this.casseur = { u: owner, elem };
          }
        } else {
          const arm = this.arms[tgt];
          if (!arm.br && (ignore_weak || ARM_W[tgt].has(elem))) {
            arm.t -= tg * brkEff;
            if (arm.t <= 0) this.breakArm(tgt, owner, elem);
          }
        }
      }
    }
    // Dégâts additionnels : zone de Tribbie, concerto de Robin.
    if (attack && g.zone > 0 && this.has("tribbie") && a.name !== "tribbie") {
      const tb = this.get("tribbie");
      // DGT additionnels de la zone : 12 % des PV max de Tribbie PAR cible touchée.
      total += targets.length * tb.max * 0.12 * (1 + tb.cr * tb.cd) * 1.1 * defm * (this.broken ? 2 : 0.5) * vuln;
    }
    if (attack && g.conc > 0 && a.name !== "robin" && this.has("robin")) {
      const rb = this.get("robin");
      total += rb.atk * 1.2 * 2.5 * defm * 0.8 * (this.broken ? 2 : 0.5) * vuln;
    }
    this.pool -= total;
    if (attack && a.lcEnergieCible) this.gain(a, a.lcEnergieCible * Math.min(3, targets.length));
    if (attack && a.lcEnergieAtt && !a.lcEnergieAttFait) {
      this.gain(a, a.lcEnergieAtt);
      a.lcEnergieAttFait = true;
    }
    if (attack) {
      this.attacks += 1;
      if (this.frag) {
        this.bubble -= this.P.K;
        for (const x of this.allies) this.heal(x, x.max * (this.P.Hh ?? 0.05));
      }
      if (this.has("tribbie") && a.name !== "tribbie") this.get("tribbie").energy += 1.5 * targets.length;
      if (this.has("robin") && owner.name !== "robin") this.get("robin").energy += 2; // talent de Robin
      if (g.besot > 0) this.heal(owner, 640);
      if (this.has("luocha") && (this.get("luocha").buffs.field || 0) > 0) {
        const L = this.get("luocha");
        this.heal(owner, (L.atk * 0.18 + 240) * (1 + L.healB));
        for (const x of this.allies) if (x !== owner) this.heal(x, (L.atk * 0.07 + 93) * (1 + L.healB));
      }
      if (this.has("feixiao") && !(a.name === "feixiao" && kind === "ult")) {
        const fx = this.get("feixiao");
        fx.stacks = Math.min(12, fx.stacks + 0.5);
        // Talent : après l'attaque d'un coéquipier, ATQ de suivi 110 % ATQ, 1 fois par tour de Feixiao.
        if (owner.name !== "feixiao" && !fx.fuaFaite) {
          fx.fuaFaite = true;
          this.fuaFeixiao = true;
        }
      }
      if (this.has("acheron") && g.pela + g.jq + g.bs > 0) {
        const ac = this.get("acheron");
        ac.stacks = Math.min(9, ac.stacks + 0.5);
      }
    }
    this.check();
    if (attack && owner.name !== "kafka" && this.has("kafka") && !a.dotEnCours) {
      const k = this.get("kafka");
      if (k.fua > 0 && !this.fuaKafkaEnCours) {
        this.fuaKafkaEnCours = true;
        k.fua -= 1;
        kafkaSuivi(this, k);
        this.fuaKafkaEnCours = false;
      }
    }
    if (attack && a.name === "blackswan" && targets.some((t) => t[0] === "boss") && this.rand() < 0.65) ajoutArcanes(this, 5);
    if (this.fuaFeixiao) {
      this.fuaFeixiao = false;
      const fx = this.get("feixiao");
      const cible = targets[0][0];
      this.hit(fx, atkFx(fx) * 1.1, "wind", [[cible, 1, 5]], { kind: "fua" });
      fx.buffs.fxdmg = 2;
    }
    return total;
  }

  breakArm(k, par = null, elem = null) {
    const arm = this.arms[k];
    arm.br = true;
    arm.t = 0;
    if (par) this.degatsRupture(par, elem, 60, k);
    this.tough -= 70;
    this.pool -= 0.03 * this.H;
    if (this.frag) for (const x of this.allies) this.heal(x, x.max * 0.3);
    this.say(`bras ${k} cassé (−70 rob, −3 % PV)`);
    this.check();
  }

  check() {
    if (this.frag && !this.broken && (this.bubble <= 0 || this.tough <= 0)) this.pop();
  }

  /**
   * DGT de rupture de faiblesse (formule du jeu) : 3767,55 (niv. 80) × multiplicateur
   * d'élément × (0,5 + robustesse max / 40) × (1 + effet de Rupture) × DÉF × RÉS ×
   * vulnérabilité × état du boss. Ruan Mei ajoute 120 % de ses propres DGT de rupture
   * de glace (talent) ; Ivresse de Gallagher : +12 %.
   */
  degatsRupture(u, elem, robMax, tgt = "boss") {
    const mult = (x, el) => {
      const defm = 100 / ((90 + 20) + 100);
      const resm = 1 - RES[el] + (this.g.numi > 0 ? 0.24 : 0) + (this.g.rmult > 0 ? 0.25 : 0) + (this.nw ? 0.2 : 0);
      const vuln = 1 + (this.g.zone > 0 ? 0.3 : 0) + (this.g.jq > 0 ? 0.35 : 0) + (this.g.besot > 0 ? 0.12 : 0);
      const nw = tgt === "boss" ? this.nweak() : 2;
      const bossm = (this.broken ? 2.0 : 0.5) * (0.8 + 0.05 * nw) * (this.broken ? 1.0 : 0.9);
      return NIV80 * MULT_ELEM[el] * (0.5 + robMax / 40) * (1 + x.brk) * defm * resm * vuln * bossm * (x.over > 0 ? 0.1 : 1);
    };
    let total = mult(u, elem);
    const rm = this.get("ruanmei");
    if (rm) total += 1.2 * mult(rm, "ice");
    this.pool -= total;
    this.say(`DGT de rupture (${elem}) : ${Math.round(total)}`);
  }

  pop() {
    const parRobustesse = this.tough <= 0 && this.casseur;
    this.frag = false;
    this.broken = true;
    if (parRobustesse) this.degatsRupture(this.casseur.u, this.casseur.elem, 800);
    this.casseur = null;
    this.bubble = 0;
    this.pool -= 0.15 * this.H;
    this.boss.av += (0.5 * 10000) / this.boss.spd; // action retardée
    this.say("RUPTURE : bulle éclatée, −15 % PV, tous les ultimes partent");
    for (const a of this.allies) if (a.alive) KITS[a.name].ult(this, a, true);
  }

  /* --------------------------- tour du boss --------------------------- */

  /** DGT sur la durée : chaque effet frappe au début du tour du boss. */
  dotsTick(cible = "boss") {
    for (const [k, d] of Object.entries(this.dots)) {
      if ((d.cible || "boss") !== cible) continue;
      this.dotFrappe(d, 1);
      if (d.tick) d.tick(this, d);
      d.tours -= 1;
      if (d.tours <= 0) delete this.dots[k];
    }
  }

  dotFrappe(d, fraction) {
    const src = d.src;
    const base = (typeof d.mult === "function" ? d.mult(this, d) : d.mult) * src.atk * fraction;
    const bonus = (d.bonus || 0) + (this.g.dotBonus || 0) + (this.g.kafkaE1 > 0 ? 0.3 : 0) + (this.g.epiphanie > 0 ? 0.25 : 0);
    this.hit(src, base, d.elem, [[d.cible || "boss", 1, 0]], { kind: "dot", attack: false, dot: true, dmg_bonus: bonus, def_ign: d.ign ? d.ign(this) : 0 });
    // Talent de Cygne noir : chaque instance de DoT a 65 % de chances d'ajouter 1 Arcane.
    if (this.has("blackswan") && this.rand() < 0.65) ajoutArcanes(this, 1);
  }

  /** Fait exploser immédiatement les DoT présents (Kafka). */
  detoner(fraction) {
    for (const d of Object.values(this.dots)) this.dotFrappe(d, fraction);
  }

  poserDot(cle, d) {
    this.dots[cle] = { ...(this.dots[cle] || {}), ...d };
  }

  bossTurn() {
    this.dotsTick();
    if (this.broken) {
      this.broken = false;
      this.tough = 800;
      this.bubble = 0;
      this.say("le boss sort de Rupture");
    }
    if (this.bubble >= 100 && !this.frag) {
      this.frag = true;
      this.tough = 800;
      for (const a of this.allies) this.lose(a, a.max * 1.2);
      this.boss.spd = 190.08 * 1.1;
      this.fturns = 0;
      this.say("Parfum de mort + 120 % PV max à tous");
      return;
    }
    if (this.frag) {
      this.fturns += 1;
      this.boss.spd = 190.08 * Math.min(1.6, 1.1 + 0.05 * this.fturns);
    } else this.boss.spd = 190.08;
    if ((this.arms.L.br || this.arms.R.br) && this.bact % 3 === 2) {
      this.arms.L = { t: 60, br: false };
      this.arms.R = { t: 60, br: false };
      this.armu.av = 0;
      this.say("le boss répare les bras");
      this.bact += 1;
      return;
    }
    const pat = this.phase === 1 ? ["stay", "bury", "mourn"] : ["aoe", "stay", "bury", "mourn"];
    const act = pat[this.bact % pat.length];
    this.bact += 1;
    const live = this.allies.filter((a) => a.alive);
    // Réduction par la DÉF de la cible (formule standard, boss niveau 95).
    // Le Python d'origine l'avait inversée ; corrigée des deux côtés, le
    // calage sur les runs réelles reste dans le bruit (voir PROJET.md).
    const defm = (a) => 1 - a.df / (a.df + 1100);
    if (act === "stay") {
      const a = this.choice(live);
      this.lose(a, BOSS_ATK * 4 * defm(a) + (this.frag ? a.max * 0.15 : 0));
    } else if (act === "bury") {
      for (const a of live) this.lose(a, ((BOSS_ATK * 12) / live.length) * defm(a) + (this.frag ? a.max * 0.15 : 0));
    } else if (act === "mourn") {
      for (const a of this.sample(live, Math.min(3, live.length))) this.lose(a, a.max * 0.3);
    } else if (act === "aoe") {
      for (const a of live) this.lose(a, a.max * 0.8);
    }
    for (const a of live) this.gain(a, 10);
  }

  armTurn() {
    this.dotsTick("L");
    this.dotsTick("R");
    for (const k of ["L", "R"]) if (this.arms[k].br) this.arms[k] = { t: 60, br: false };
    const live = this.allies.filter((a) => a.alive);
    for (let i = 0; i < 2; i++) {
      const a = this.choice(live);
      this.lose(a, BOSS_ATK * 3 * (1 - a.df / (a.df + 1100)) + (this.frag ? a.max * 0.08 : 0));
    }
  }

  /* ------------------------------ boucle ------------------------------ */

  /** @returns {number|null} AV au moment de la victoire, ou null si le boss survit. */
  run(limit = 2000) {
    let it = 0;
    while (this.t < limit && it < 20000) {
      it += 1;
      const units = [];
      for (const a of this.allies) if (a.alive) units.push(a);
      for (const x of this.extra) if (x.alive) units.push(x);
      units.push(this.boss, this.armu);
      let u = units[0];
      for (const x of units) if (x.av < u.av) u = x;
      const dt = Math.max(0, u.av);
      this.t += dt;
      for (const x of units) x.av -= dt;
      if (u === this.boss) {
        this.bossTurn();
        this.boss.av = 10000 / this.boss.spd;
      } else if (u === this.armu) {
        this.armTurn();
        this.armu.av = 10000 / this.armu.spd;
      } else {
        if (this.buff === "innervation" && !u.mem && u.hp <= u.max * 0.01) this.heal(u, u.max * 0.15);
        this.debutTour(u);
        KITS[u.name].turn(this, u);
        for (const k of Object.keys(u.buffs)) {
          u.buffs[k] -= 1;
          if (u.buffs[k] <= 0) delete u.buffs[k];
        }
        if (u.alive && u.av <= 0) u.av = 10000 / u.spd;
        this.finTour(u);
      }
      if (this.pool <= 0) {
        if (this.phase === 1) {
          this.say("=== fin de la phase 1 ===");
          this.p1 = this.t;
          this.phase = 2;
          this.pool = this.H;
          this.broken = false;
          this.frag = false;
          this.tough = 800;
          this.bubble = Math.min(100, this.bubble + 40);
          this.bact = 0;
          for (const a of this.allies) this.lose(a, a.max * 0.8);
        } else {
          this.say("=== boss vaincu ===");
          return this.t;
        }
      }
    }
    return null;
  }

  /** Début du tour d'un allié : effets de cônes. */
  debutTour(u) {
    if (u.name === "feixiao") u.fuaFaite = false;
    if (u.name === "tribbie" && (u.buffs.agneau || 0) <= 0) u.agneau = 0;
    if (u.name === "luocha" && u.cdAuto > 0) u.cdAuto -= 1;
    u.lastSkill = false;
    u.lastBasic = false;
    u.lcEnergieAttFait = false;
    const sv = this.g.suivant;
    if (sv && sv.src !== u && !u.mem) {
      u.tmpDmg = sv.v; // « le prochain allié à agir » (But the Battle Isn't Over…)
      this.g.suivant = null;
    }
    if (u.lcQuid) {
      const c = this.allies.filter((x) => x !== u && x.energy !== null && x.ecost && x.energy < 0.5 * x.ecost);
      if (c.length) this.choice(c).energy += u.lcQuid;
    }
  }

  finTour(u) {
    u.tmpDmg = 0;
    if (this.g.bron > 0 && u.name === this.g.bron_t) this.g.bron = 0;
    if (u.lastSkill && u.lcSuivant) this.g.suivant = { v: u.lcSuivant, src: u };
    if (u.lastSkill && u.lcShared) for (const x of this.allies) if (x.energy !== null) x.energy += u.lcShared;
    if (u.lastBasic && u.lcMult && u.alive) u.av = Math.max(0, u.av - (u.lcMult * 10000) / u.spd);
    if (u.avanceBasique) {
      u.avanceBasique = false;
      u.av = Math.max(0, u.av - (0.3 * 10000) / u.spd);
    }
  }

  /** Avancement 0..1 sur les deux phases (pour noter une run inachevée). */
  progress() {
    const p = Math.min(1, Math.max(0, 1 - this.pool / this.H));
    return Math.min(1, (this.phase - 1 + p) / 2);
  }
}

/* =============================== KITS =============================== */

/**
 * Chaque kit : `make(s, st)` crée l'unité à partir des stats du compte (repli
 * sur DEFAUTS), `turn(s, a)` joue son tour, `ult(s, a, free)` tente l'ultime
 * (free = déclenché par la Rupture, sans coût).
 *
 * Unités : fractions (0,515 = 51,5 %). `crCond` = bonus de CRIT conditionnel
 * (Poétesse 4p) ajouté par domain/sim/profils.js selon la VIT.
 */
export const DEFAUTS = {
  castorice: { hp: 8938, atk: 1622, df: 1086, spd: 91, cr: 0.515, cd: 1.851, dmg: 0.244, crCond: 0.32 },
  rmc: { hp: 2733, atk: 1490, df: 983, spd: 146, cr: 0.231, cd: 2.214 },
  tribbie: { hp: 5216, atk: 1553, df: 1459, spd: 93, cr: 0.552, cd: 1.767, dmg: 0.1, crCond: 0.32, danse: 5 },
  luocha: { hp: 3861, atk: 2749, df: 934, spd: 143, cr: 0.205, cd: 0.849 },
  sunday: { hp: 4541, atk: 1784, df: 1564, spd: 136, cr: 0.101, cd: 2.078 },
  ruanmei: { hp: 4420, atk: 1675, df: 2059, spd: 162, cr: 0.108, cd: 0.623, brk: 1.6 },
  gallagher: { hp: 4587, atk: 1414, df: 987, spd: 149, brk: 0.2 },
  aventurine: { hp: 3622, atk: 1337, df: 4344, spd: 114, cr: 0.224, cd: 0.869 },
  robin: { hp: 3500, atk: 3600, df: 1000, spd: 110 },
  feixiao: { hp: 3160, atk: 2638, df: 1121, spd: 137, cr: 0.82, cd: 1.692, dmg: 0.1 },
  moze: { hp: 2900, atk: 2800, df: 900, spd: 120, cr: 0.6, cd: 1.4 },
  acheron: { hp: 2965, atk: 3600, df: 1160, spd: 103, cr: 0.694, cd: 2.402, dmg: 0.1 },
  jiaoqiu: { hp: 3753, atk: 1894, df: 1100, spd: 139, cr: 0.1, cd: 1.0 },
  pela: { hp: 3000, atk: 2000, df: 1100, spd: 130, cr: 0.1, cd: 1.0 },
  blackswan: { hp: 3096, atk: 2763, df: 947, spd: 146, cr: 0.143, cd: 0.5, dmg: 0.532, ehr: 1.291 },
  kafka: { hp: 3467, atk: 3471, df: 1078, spd: 149, cr: 0.108, cd: 0.5, dmg: 0.628, ehr: 0.771 },
  theherta: { hp: 3613, atk: 3251, df: 1160, spd: 108, cr: 0.46, cd: 1.938, dmg: 0.22 },
  himeko: { hp: 3122, atk: 4047, df: 1033, spd: 98, cr: 0.25, cd: 1.744, dmg: 0.3 },
  bronya: { hp: 4682, atk: 1829, df: 1077, spd: 131, cr: 0.137, cd: 1.848 },
  luciole: { hp: 2750, atk: 2741, df: 1549, spd: 164, cr: 0.079, cd: 0.5, brk: 1.77 },
};

const CHAMPS = ["hp", "atk", "df", "spd", "cr", "cd", "dmg", "brk", "err", "ehr"];

/** VIT de base (données du jeu 4.7) et « ses dégâts dépendent de l'ATQ ? ». */
const VIT_ATQ = {
  castorice: [95, false], rmc: [103, true], tribbie: [96, false], luocha: [101, true], sunday: [96, true],
  ruanmei: [104, true], gallagher: [98, true], aventurine: [106, false], robin: [102, true], feixiao: [112, true],
  moze: [111, true], acheron: [101, true], jiaoqiu: [98, true], pela: [105, true], blackswan: [102, true],
  theherta: [99, true], himeko: [96, true], bronya: [99, true], luciole: [104, true], kafka: [100, true],
};

function unit(name, elem, st, extra = {}) {
  const v = { ...DEFAUTS[name] };
  for (const k of CHAMPS) if (Number.isFinite(st[k])) v[k] = st[k];
  if (Number.isFinite(st.crCond)) v.crCond = st.crCond;
  const cr = (v.cr ?? 0.05) + (v.crCond || 0);
  const batk = Number.isFinite(st.batk) ? st.batk : v.atk * 0.45;
  const healB = Number.isFinite(st.heal) ? st.heal : 0;
  const sacerdos = st.sacerdos !== false;
  const fleur = st.fleur !== false;
  const vitBase = Number.isFinite(st.vitBase) ? st.vitBase : VIT_ATQ[name] ? VIT_ATQ[name][0] : 100;
  const scaleAtk = VIT_ATQ[name] ? VIT_ATQ[name][1] : true;
  return new U({ name, elem, ...v, cr, hp0: v.hp, batk, healB, sacerdos, fleur, vitBase, scaleAtk, ...extra });
}

const KITS = {};
export const KITS_SIMULES = KITS;

function fwd(s, a, pct) {
  a.av = Math.max(0, a.av - (pct * 10000) / a.spd);
}

/**
 * Talent de Tribbie : après l'ultime d'un AUTRE allié, ATQ de suivi 18 % PV max
 * sur tous les ennemis — 1 fois par allié, compteur remis à zéro à son ultime.
 * Puis +72 % DGT par cumul (3 max, 3 tours).
 */
function tribbieFua(s, auteur = null) {
  if (!s.has("tribbie")) return;
  const t = s.get("tribbie");
  if (auteur) {
    if (auteur === t || t.fuaDeja.has(auteur.name)) return;
    t.fuaDeja.add(auteur.name);
  }
  s.hit(t, t.max * 0.18, "quantum", [["boss", 1, 5], ["L", 1, 5], ["R", 1, 5]], { kind: "fua" });
  t.agneau = Math.min(3, (t.agneau || 0) + 1);
  t.buffs.agneau = 3;
}

/** Appelée par chaque ultime qui part : bonus Élan, puis effets de cônes « après l'ultime ». */
function mom(s, a) {
  if (s.buff === "momentum") a.buffs.mom = 3;
  s.apresUlt(a);
}

const AOE = (tg) => [["boss", 1, tg], ["L", 1, tg], ["R", 1, tg]];

/* --- Castorice + Netherwing --- */
function castoriceUlt(s, a, free = false) {
  if (s.nw === null && (s.g.newbud >= NW_MAX || (free && s.g.newbud >= 17000))) {
    const w = new U({ name: "netherwing", elem: "quantum", hp: NW_MAX, spd: 165, mem: true, owner: a, cr: a.cr, cd: a.cd + (a.cdMemo || 0), dmg: a.dmg, energy: null });
    w.max = NW_MAX;
    w.hp = Math.max(s.g.newbud, 17000);
    w.av = 0;
    w.turns = 0;
    s.nw = w;
    s.extra.push(w);
    s.g.newbud = 0;
    s.g.nwEquipe = 3; // talent du mnémesprit : +10 % DGT à l'équipe pendant 3 tours
    s.say("Castorice ultime : Netherwing");
    tribbieFua(s, a);
    mom(s, a);
  }
}
KITS.castorice = {
  make: (s, st) => {
    const u = unit("castorice", "quantum", st, { energy: null });
    u.spd0 = u.spd;
    return u;
  },
  ult: castoriceUlt,
  turn(s, a) {
    if (s.nw === null && s.g.newbud >= NW_MAX) castoriceUlt(s, a);
    if (!s.peutPC()) {
      // Plus de point de compétence : attaque normale (50 % PV max, pas de ponction de PV).
      const tgt = !s.arms.R.br ? "R" : "boss";
      s.hit(a, a.max * 0.5, "quantum", [[tgt, 1, 10]], { kind: "basic" });
      s.gagnePC();
      a.lastBasic = true;
      s.say("Castorice attaque normale (plus de PC)");
    } else if (s.nw !== null) {
      s.depensePC();
      for (const x of s.allies) if (x !== s.nw) s.lose(x, x.hp * 0.4, true);
      s.hit(a, a.max * 0.3, "quantum", AOE(10), { kind: "skill" });
      s.hit(s.nw, a.max * 0.5, "quantum", AOE(10), { kind: "skill", attack: false });
      s.say("Castorice compétence améliorée");
    } else {
      s.depensePC();
      for (const x of s.allies) s.lose(x, x.hp * 0.3, true);
      const tgt = !s.arms.R.br ? "R" : "boss";
      const side = ["boss", "L", "R"].filter((t) => t !== tgt).slice(0, 2);
      s.hit(a, a.max * 0.5, "quantum", [[tgt, 1, 20], [side[0], 0.6, 10], [side[1], 0.6, 10]], { kind: "skill" });
      s.say(`Castorice compétence · Newbud ${(s.g.newbud / 340).toFixed(0)}%`);
    }
    if (s.g.mem > 0) s.g.mem -= 1;
    if (s.g.nwEquipe > 0) s.g.nwEquipe -= 1;
    // Trace « Torche inversée » : VIT +40 % (de la VIT de base) tant que PV ≥ 50 %.
    a.spd = a.spd0 + (a.hp >= 0.5 * a.max ? 0.4 * a.vitBase : 0);
    if (s.g.sun > 0 && s.g.sun_t === "castorice") s.g.sun -= 1;
    if (s.has("rmc")) s.g.memc += 0.03;
    if (s.g.newbud >= NW_MAX && s.nw === null) castoriceUlt(s, a);
  },
};

KITS.netherwing = {
  make: () => null,
  ult: () => {},
  turn(s, w) {
    w.turns += 1;
    const burst = w.turns >= 3 || s.broken || (s.frag && s.hasWeak("boss", "quantum")) || s.g.sun > 0 || s.tough < 250;
    if (!burst && w.turns < 3) {
      s.hit(w, w.owner.max * 0.4, "quantum", AOE(10), { kind: "mem" });
      s.say("Netherwing : Griffe");
      return;
    }
    let k = 0;
    const mults = [0.24, 0.28, 0.34];
    while (w.hp > 0 && k < 8) {
      s.hit(w, w.owner.max * mults[Math.min(k, 2)], "quantum", AOE(10), { kind: "mem", dmg_bonus: 0.3 * Math.min(k, 6) });
      w.hp -= 8500;
      k += 1;
    }
    const tgts = [];
    for (let i = 0; i < 6; i++) tgts.push(s.choice(["boss", "L", "R"]));
    for (const t of tgts) {
      s.hit(w, w.owner.max * 0.4, "quantum", [[t, 1, 5]], { kind: "mem", dmg_bonus: 0.3 * Math.min(k, 6), attack: false });
    }
    s.attacks += 1;
    if (s.frag) s.bubble -= s.P.K;
    for (const x of s.allies) s.heal(x, w.owner.max * 0.06 + 800);
    s.say(`Netherwing : ${k} Souffles + explosion`);
    w.alive = false;
    s.extra.splice(s.extra.indexOf(w), 1);
    s.nw = null;
    if (w.owner.fleur) fwd(s, w.owner, 0.12); // cône signature : avance quand le mnémosprite disparaît
  },
};

/* --- Pionnier Souvenir (E6) + Mem --- */
function rmcUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.g.memc += 0.4;
    s.hit(a, a.atk * 2.64, "ice", AOE(20), { kind: "ult", cr_bonus: 1 });
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.rmc = {
  make: (s, st) => {
    const u = unit("rmc", "ice", st, { energy: 80, ecost: 160 });
    u.av *= 0.7; // trace « Sceptre de la mémoire » : action avancée de 30 % au début du combat
    s.g.memc = 0.4; // Mem gagne 40 % de charge à sa première invocation
    return u;
  },
  ult: rmcUlt,
  turn(s, a) {
    rmcUlt(s, a);
    const tgt = !s.arms.R.br ? "R" : "boss";
    s.hit(a, a.atk, "ice", [[tgt, 1, 10]], { kind: "basic" });
    s.gain(a, 20);
    s.gagnePC();
    a.lastBasic = true;
    s.g.memc += 0.2;
    if (s.g.memc >= 1) {
      s.g.memc = 0;
      s.g.mem = 3;
      const c = s.get("castorice");
      if (c) {
        c.av = 0;
        s.say("Mem : soutien sur Castorice (action immédiate)");
      }
    }
  },
};

/* --- Tribbie --- */
function tribbieUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.g.zone = 2;
    a.fuaDeja.clear();
    a.max = a.hp0 + 0.09 * s.allies.filter((x) => x !== a).reduce((t, x) => t + x.max, 0);
    s.hit(a, a.max * 0.3, "quantum", AOE(20), { kind: "ult" });
    // « Ça n'arrête pas de danser ! » : avance de 16 % (S1) à 24 % (S5).
    if (a.danse) for (const x of s.allies) fwd(s, x, 0.14 + 0.02 * a.danse);
    mom(s, a);
    s.say("Tribbie ultime : zone");
  }
}
KITS.tribbie = {
  make: (s, st) => unit("tribbie", "quantum", st, { energy: 30, ecost: 120, danse: Number.isFinite(st.danse) ? st.danse : DEFAUTS.tribbie.danse, fuaDeja: new Set(), agneau: 0 }),
  ult: tribbieUlt,
  turn(s, a) {
    tribbieUlt(s, a);
    if (s.g.numi <= 1 && s.peutPC()) {
      s.depensePC();
      s.g.numi = 3;
      s.gain(a, 30);
      a.lastSkill = true;
    } else {
      s.gagnePC();
      const tgt = !s.arms.R.br ? "R" : "boss";
      const cotes = ["boss", "L", "R"].filter((x) => x !== tgt);
      s.hit(a, a.max * 0.3, "quantum", [[tgt, 1, 10], [cotes[0], 0.5, 5], [cotes[1], 0.5, 5]], { kind: "basic" });
      s.gain(a, 20);
      a.lastBasic = true;
    }
    s.g.numi = Math.max(0, s.g.numi - 1);
    s.g.zone = Math.max(0, s.g.zone - 1);
    if (a.max > a.hp0 && s.g.zone === 0) {
      a.max = a.hp0;
      a.hp = Math.min(a.hp, a.max);
    }
  },
};

/* --- Luocha --- */
function luochaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.hit(a, a.atk * 2.0, "imag", AOE(20), { kind: "ult" });
    a.stacks += 1;
    mom(s, a);
    tribbieFua(s, a);
  }
}
function plusBas(s) {
  let low = s.allies[0];
  const r = (x) => (x.hp - x.over) / x.max;
  for (const x of s.allies) if (r(x) < r(low)) low = x;
  return low;
}
KITS.luocha = {
  make: (s, st) => unit("luocha", "imag", st, { energy: 60, ecost: 100, cdAuto: 0 }),
  ult: luochaUlt,
  turn(s, a) {
    luochaUlt(s, a);
    const low = plusBas(s);
    if (a.cd_skill <= 0 && ((low.hp - low.over) / low.max < 0.5 || low.over > 0) && s.peutPC(1)) {
      s.depensePC();
      s.heal(low, (a.atk * 0.6 + 800) * (1 + a.healB));
      a.cd_skill = 2;
      a.stacks += 1;
      s.gain(a, 30);
      a.lastSkill = true;
    } else {
      const tgt = !s.arms.L.br ? "L" : "boss";
      s.hit(a, a.atk, "imag", [[tgt, 1, 10]], { kind: "basic" });
      s.gain(a, 20);
      s.gagnePC();
      a.cd_skill -= 1;
      a.lastBasic = true;
    }
    if (a.stacks >= 2) {
      a.stacks = 0;
      a.buffs.field = 3;
    }
  },
};

/* --- Sunday --- */
function sundayTarget(s) {
  for (const n of ["castorice", "feixiao", "acheron", "theherta"]) if (s.get(n)) return s.get(n);
  return s.allies.find((x) => x.name !== "sunday");
}
function sundayUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    const t = sundayTarget(s);
    s.g.beat = 3;
    s.g.sun_t = t.name;
    if (a.sacerdos) s.g.sac = 2;
    // Messager 4p : ultime sur un allié → +12 % VIT à l'équipe pendant 1 tour,
    // soit environ 10,7 % d'avance sur le prochain tour de chacun.
    if (a.messagerN) for (const x of s.allies) fwd(s, x, 0.107 * a.messagerN);
    mom(s, a);
  }
}
KITS.sunday = {
  make: (s, st) => unit("sunday", "imag", st, { energy: 25, ecost: 130 }),
  ult: sundayUlt,
  turn(s, a) {
    sundayUlt(s, a);
    const t = sundayTarget(s);
    if (!s.peutPC()) {
      s.hit(a, a.atk, "imag", [[!s.arms.L.br ? "L" : "boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, 20);
      if (s.g.beat > 0) s.g.beat -= 1;
      a.lastBasic = true;
      return;
    }
    s.depensePC();
    if (s.g.beat > 0) s.gagnePC(); // compétence sur le Béatifié : 1 PC récupéré
    s.g.sun_t = t.name;
    s.g.sun = 2;
    if (a.sacerdos) s.g.sac = 2;
    s.gain(a, 30);
    if (s.g.beat > 0) s.g.beat -= 1;
    a.lastSkill = true;
    t.av = 0;
    if (s.nw !== null && t.name === "castorice") s.nw.av = 0;
  },
};

/* --- Ruan Mei --- */
function rmUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.g.rmult = 2;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.ruanmei = {
  make: (s, st) => {
    const u = unit("ruanmei", "ice", st, { energy: 60, ecost: 130 });
    // Trace « Bougie sur les flots » : +6 % DGT par 10 % d'effet de Rupture au-delà de 120 % (max +36 %).
    s.g.rmBonus = Math.min(0.36, Math.max(0, Math.floor((u.brk - 1.2) * 10)) * 0.06);
    return u;
  },
  ult: rmUlt,
  turn(s, a) {
    s.gain(a, 5); // trace « Rêveries du temps qui passe »
    rmUlt(s, a);
    if (s.g.rm <= 1 && s.peutPC()) {
      s.depensePC();
      s.g.rm = 3;
      s.gain(a, 30);
      a.lastSkill = true;
    } else {
      s.gagnePC();
      const tgt = !s.arms.R.br ? "R" : "boss";
      s.hit(a, a.atk, "ice", [[tgt, 1, 10]], { kind: "basic" });
      s.gain(a, 20);
      a.lastBasic = true;
    }
    s.g.rm -= 1;
    s.g.rmult = Math.max(0, s.g.rmult - 1);
  },
};

/* --- Gallagher (E6) --- */
function galUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.g.besot = 2;
    s.hit(a, a.atk * 1.5, "fire", AOE(20), { kind: "ult" });
    a.fouet = true;
    a.av = 0; // trace « Levure de bière »
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.gallagher = {
  make: (s, st) => unit("gallagher", "fire", st, { energy: 60, ecost: 110 }),
  ult: galUlt,
  turn(s, a) {
    galUlt(s, a);
    const low = plusBas(s);
    if (((low.hp - low.over) / low.max < 0.6 || low.over > 0) && s.peutPC(1)) {
      s.depensePC();
      s.heal(low, 1600 * 1.4 * (1 + a.healB));
      s.gain(a, 30);
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * (a.fouet ? 2.5 : 1), "fire", [["boss", 1, a.fouet ? 30 : 10]], { kind: "basic" });
      a.fouet = false;
      s.gagnePC();
      s.gain(a, 20);
      a.lastBasic = true;
    }
    s.g.besot = Math.max(0, s.g.besot - 1);
  },
};

/* --- Aventurine (boucliers : ils bloquent le remplissage de la bulle) --- */
function avUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.g.nerfs = 3; // « Sur les nerfs » : +15 % DGT CRIT des alliés, 3 tours
    s.hit(a, a.df * 2.7, "imag", [["boss", 1, 30]], { kind: "ult" });
    mom(s, a);
  }
}
KITS.aventurine = {
  make: (s, st) => {
    const u = unit("aventurine", "imag", st, { energy: 60, ecost: 110 });
    s.boucliersDepart = u.df * 0.24 + 320; // trace « En veine » (posés après la création de l'équipe)
    return u;
  },
  ult: avUlt,
  turn(s, a) {
    if (s.g.nerfs > 0) s.g.nerfs -= 1;
    avUlt(s, a);
    if (s.peutPC(1)) {
      s.depensePC();
      for (const x of s.allies) x.shield = Math.min(2 * (a.df * 0.24 + 320), (x.shield || 0) + a.df * 0.24 + 320);
      s.gain(a, 30);
    } else {
      s.hit(a, a.df, "imag", [[!s.arms.L.br ? "L" : "boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, 20);
    }
    a.stacks += 3; // contre-attaque (Blind Bet) : 7 rebonds de 25 % DÉF
    if (a.stacks >= 7) {
      a.stacks = 0;
      for (let i = 0; i < 7; i++) s.hit(a, a.df * 0.25, "imag", [[s.choice(["boss", "L", "R"]), 1, 3]], { kind: "fua", attack: false });
      s.attacks += 1;
    }
  },
};

/* --- Robin --- */
function robinUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.g.conc = 1;
    for (const x of s.allies) if (x !== a) x.av = 0;
    a.av = 10000 / 90;
    mom(s, a);
  }
}
KITS.robin = {
  make: (s, st) => {
    const u = unit("robin", "phys", st, { energy: 60, ecost: 160 });
    u.av *= 0.75; // trace « Cadence colorée »
    return u;
  },
  ult: robinUlt,
  turn(s, a) {
    if (s.g.conc > 0) s.g.conc = 0;
    robinUlt(s, a);
    if (s.g.robin <= 1 && s.peutPC()) {
      s.depensePC();
      s.g.robin = 3;
      s.gain(a, 35);
      a.lastSkill = true;
    } else {
      s.gagnePC();
      s.hit(a, a.atk, "phys", [["boss", 1, 10]], { kind: "basic" });
      s.gain(a, 20);
      a.lastBasic = true;
    }
    s.g.robin -= 1;
  },
};

/* --- Feixiao (kit officiel 4.7, E0) ---
 * Ultime à 6 points de Chimère volante (max 12, 3 au départ) ; 1 point toutes les
 * 2 attaques alliées, hors ses ultimes. Ultime : 6 × 60 % (+30 % selon la Rupture :
 * on prend la meilleure variante, donc 90 %) puis 160 %, robustesse réduite sans
 * tenir compte des faiblesses, efficacité de Rupture +100 % hors Rupture, compte comme
 * ATQ de suivi (+36 % DGT CRIT). Compétence : 200 % + ATQ de suivi du talent, puis
 * ATQ +48 % pendant 3 tours. Talent : ATQ de suivi 110 % après l'attaque d'un
 * coéquipier (1 fois par tour), puis +60 % DGT 2 tours (cf. hit()).
 */
function atkFx(a) {
  return a.atk + ((a.buffs.fxatk || 0) > 0 ? a.batk * 0.48 : 0);
}
function fxUlt(s, a, free = false) {
  if (a.stacks >= 6 || free) {
    if (!free) a.stacks -= 6;
    const atk = atkFx(a);
    const tgt = "boss";
    for (let i = 0; i < 6; i++) s.hit(a, atk * 0.9, "wind", [[tgt, 1, 5]], { kind: "ult", ignore_weak: true, brk_bonus: 1, attack: i === 0 });
    s.hit(a, atk * 1.6, "wind", [[tgt, 1, 10]], { kind: "ult", ignore_weak: true, brk_bonus: 1, attack: false });
    mom(s, a);
    tribbieFua(s, a);
    s.say("Feixiao ultime");
  }
}
KITS.feixiao = {
  make: (s, st) => unit("feixiao", "wind", st, { energy: null, stacks: 3 }),
  ult: fxUlt,
  turn(s, a) {
    fxUlt(s, a);
    const tgt = !s.arms.L.br ? "L" : "boss";
    if (!s.peutPC()) {
      s.hit(a, atkFx(a), "wind", [[tgt, 1, 10]], { kind: "basic" });
      s.gagnePC();
      a.lastBasic = true;
      fxUlt(s, a);
      return;
    }
    s.depensePC();
    s.hit(a, atkFx(a) * 2.0, "wind", [[tgt, 1, 20]], { kind: "skill" });
    a.buffs.fxatk = 3;
    a.lastSkill = true;
    s.hit(a, atkFx(a) * 1.1, "wind", [[tgt, 1, 5]], { kind: "fua" });
    a.buffs.fxdmg = 2;
    fxUlt(s, a);
  },
};

/* --- Moze (4★ E6) --- */
function mozeUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.hit(a, a.atk * 2.7, "light", [["boss", 1, 30]], { kind: "ult" });
  }
}
KITS.moze = {
  make: (s, st) => unit("moze", "light", st, { energy: 60, ecost: 120 }),
  ult: mozeUlt,
  turn(s, a) {
    mozeUlt(s, a);
    if (!s.peutPC()) {
      s.hit(a, a.atk, "light", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, 20);
      return;
    }
    s.depensePC();
    s.hit(a, a.atk * 1.5, "light", [["boss", 1, 20]], { kind: "skill" });
    s.gain(a, 30);
    for (let i = 0; i < 2; i++) s.hit(a, a.atk * 1.6, "light", [["boss", 1, 10]], { kind: "fua" });
  },
};

/* --- Acheron (E1) + Nihilité --- */
function achUlt(s, a, free = false) {
  if (a.stacks >= 9 || free) {
    if (!free) a.stacks = 0;
    a.buffs.ult = 1;
    const nih = ["jiaoqiu", "pela", "blackswan", "kafka"].filter((n) => s.get(n)).length;
    const mult = nih >= 2 ? 1.6 : 1.15;
    for (let i = 0; i < 3; i++) s.hit(a, a.atk * (0.24 + 0.15 * 3), "light", [["boss", 1, 5]], { kind: "ult", ignore_weak: true, extra_mult: mult, dmg_bonus: 0.9, attack: i === 0 });
    s.hit(a, a.atk * 1.2, "light", AOE(5), { kind: "ult", ignore_weak: true, extra_mult: mult, dmg_bonus: 0.9, attack: false });
    for (let i = 0; i < 6; i++) s.hit(a, a.atk * 0.25, "light", [[s.choice(["boss", "L", "R"]), 1, 0]], { kind: "ult", extra_mult: mult, dmg_bonus: 0.9, attack: false });
    mom(s, a);
    tribbieFua(s, a);
    s.say("Acheron ultime");
  }
}
KITS.acheron = {
  make: (s, st) => unit("acheron", "light", st, { energy: null, stacks: 5 }),
  ult: achUlt,
  turn(s, a) {
    achUlt(s, a);
    if (!s.peutPC()) {
      s.hit(a, a.atk, "light", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      return;
    }
    s.depensePC();
    s.hit(a, a.atk * 1.6, "light", [["boss", 1, 20], ["L", 0.6, 10], ["R", 0.6, 10]], { kind: "skill" });
    a.stacks = Math.min(9, a.stacks + 1);
    achUlt(s, a);
  },
};

function nihil(name, elem, key, dmgmult) {
  const ult = (s, a, free = false) => {
    if (free || a.energy >= a.ecost) {
      if (!free) a.energy = 5;
      s.g[key] = 3;
      s.hit(a, a.atk * dmgmult, elem, AOE(20), { kind: "ult" });
      const ac = s.get("acheron");
      if (ac) ac.stacks = Math.min(9, ac.stacks + 1);
      mom(s, a);
    }
  };
  KITS[name] = {
    make: (s, st) => unit(name, elem, st, { energy: 60, ecost: 110 }),
    ult,
    turn(s, a) {
      ult(s, a);
      if (!s.peutPC()) {
        s.hit(a, a.atk, elem, [["boss", 1, 10]], { kind: "basic" });
        s.gagnePC();
        s.gain(a, 20);
        return;
      }
      s.depensePC();
      s.hit(a, a.atk * 1.5, elem, [["boss", 1, 20], ["L", 0.6, 10], ["R", 0.6, 10]], { kind: "skill" });
      s.gain(a, 30);
      s.g[key] = Math.max(s.g[key], 2);
      const ac = s.get("acheron");
      if (ac) ac.stacks = Math.min(9, ac.stacks + 1);
      s.g[key] = s.g[key] > 2 ? Math.max(0, s.g[key] - 1) : s.g[key];
    },
  };
}
nihil("jiaoqiu", "fire", "jq", 1.0);
nihil("pela", "ice", "pela", 1.0);
/* --- Kafka (version renforcée, E2 — données du jeu 4.7) ---
 * Compétence 160 % + 60 % adjacents, fait exploser les DoT de la cible à 75 %.
 * Ultime 80 % sur tous, Stupéfaction (290 % ATQ par tour, 2 tours) puis explosion à 120 %.
 * Talent : ATQ de suivi 140 % après l'attaque d'un coéquipier (2 charges, +1 à la fin de
 * son tour, +1 après l'ultime), applique Stupéfaction et fait exploser les DoT à 80 %.
 * Trace : alliés à ≥ 75 % de chances d'app. → ATQ +100 %. E1 : DoT subis +30 % 2 tours
 * après le suivi. E2 : DoT des alliés +25 %.
 */
function stupefier(s, k, cibles) {
  for (const c of cibles) s.poserDot(`choc:${c}`, { src: k, elem: "light", mult: 2.9, tours: 2, cible: c });
}
function kafkaSuivi(s, k) {
  s.hit(k, k.atk * 1.4, "light", [["boss", 1, 10]], { kind: "fua" });
  stupefier(s, k, ["boss"]);
  s.detoner(0.8);
  if (k.eidolon >= 1) s.g.kafkaE1 = 2;
  s.gain(k, 10);
}
function kafkaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.hit(a, a.atk * 0.8, "light", AOE(20), { kind: "ult" });
    stupefier(s, a, ["boss", "L", "R"]);
    s.detoner(1.2);
    a.fua = Math.min(2, a.fua + 1);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.kafka = {
  make: (s, st) => {
    const u = unit("kafka", "light", st, { energy: 60, ecost: 120, fua: 2, eidolon: st.eidolon ?? 0 });
    if ((st.eidolon ?? 0) >= 2) s.g.dotBonus = (s.g.dotBonus || 0) + 0.25;
    s.torture = true;
    return u;
  },
  ult: kafkaUlt,
  turn(s, a) {
    kafkaUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * 1.6, "light", [["boss", 1, 20], ["L", 0.375, 10], ["R", 0.375, 10]], { kind: "skill" });
      s.detoner(0.75);
      s.gain(a, 30);
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk, "light", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, 20);
      a.lastBasic = true;
    }
    a.fua = Math.min(2, a.fua + 1);
    if (s.g.kafkaE1 > 0) s.g.kafkaE1 -= 1;
  },
};

/* --- Cygne noir (version renforcée, E0 — données du jeu 4.7) ---
 * Arcanes : DoT de vent 240 % ATQ + 12 % par cumul (50 max), ignore 20 % DÉF, 180 % ATQ
 * aux adjacents (les bras), puis cumuls divisés par 2 (sauf Épiphanie). +1 cumul (65 %)
 * à chaque instance de DoT ; +5 cumuls (65 %) quand elle attaque ; 1 au départ.
 * Compétence 90 % éventail, DÉF −20,8 % 3 tours. Ultime : Épiphanie 2 tours (+25 % DGT
 * subis pendant le tour ennemi, cumuls non divisés, +1 cumul bonus à 50 %), 120 % zone.
 * Trace : DGT de tous les alliés +60 % de ses chances d'app. (max 72 %).
 */
function ajoutArcanes(s, n) {
  let ajout = n;
  if (s.g.epiphanie > 0) for (let i = 0; i < n; i++) if (s.rand() < 0.5) ajout += 1;
  s.g.arcanes = (s.g.arcanes || 0) + ajout;
  const bs = s.get("blackswan");
  if (bs && !s.dots.arcanes) {
    s.poserDot("arcanes", {
      src: bs, elem: "wind", tours: 99, cible: "boss",
      mult: (b) => 2.4 + 0.12 * Math.min(50, b.g.arcanes || 0),
      ign: () => 0.2,
      tick: (b) => {
        // 180 % aux cibles adjacentes (les deux bras, PV partagés).
        for (const c of ["L", "R"]) b.hit(bs, bs.atk * 1.8, "wind", [[c, 1, 0]], { kind: "dot", attack: false, dot: true, def_ign: 0.2, dmg_bonus: (b.g.dotBonus || 0) + (b.g.epiphanie > 0 ? 0.25 : 0) });
        b.g.arcanes = Math.min(50, b.g.arcanes);
        if (!(b.g.epiphanie > 0)) b.g.arcanes = Math.max(1, Math.floor(b.g.arcanes / 2));
        if (b.g.epiphanie > 0) b.g.epiphanie -= 1;
      },
    });
  }
}
function bsUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.g.epiphanie = 2;
    s.hit(a, a.atk * 1.2, "wind", AOE(20), { kind: "ult" });
    s.g.bsDef = 3;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.blackswan = {
  make: (s, st) => {
    const u = unit("blackswan", "wind", st, { energy: 60, ecost: 120 });
    s.g.bsEquipe = Math.min(0.72, 0.6 * (st.ehr || 0));
    s.g.bsDef = 3;
    s.departArcanes = true;
    return u;
  },
  ult: bsUlt,
  turn(s, a) {
    bsUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * 0.9, "wind", AOE(10), { kind: "skill" });
      s.g.bsDef = 3;
      s.gain(a, 30);
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk, "wind", [[!s.arms.L.br ? "L" : "boss", 1, 10]], { kind: "basic" });
      s.g.bsDef = 3;
      s.gagnePC();
      s.gain(a, 20);
      a.lastBasic = true;
    }
    if (s.g.bsDef > 0) s.g.bsDef -= 1;
  },
};

/* --- La Grande Herta (E0) + Himeko --- */
function hertaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.hit(a, a.atk * 2.0, "ice", AOE(20), { kind: "ult", dmg_bonus: s.get("himeko") ? 0.8 : 0.4 });
    a.buffs.enh = 2;
    fwd(s, a, 1.0);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.theherta = {
  make: (s, st) => unit("theherta", "ice", st, { energy: 60, ecost: 220 }),
  ult: hertaUlt,
  turn(s, a) {
    hertaUlt(s, a);
    if (!s.peutPC()) {
      s.hit(a, a.atk, "ice", [[!s.arms.R.br ? "R" : "boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, 20);
      return;
    }
    s.depensePC();
    if ((a.buffs.enh || 0) > 0) {
      s.hit(a, a.atk * (0.8 + 0.08 * 25), "ice", [["boss", 1, 15], ["L", 0.8, 10], ["R", 0.8, 10]], { kind: "skill", dmg_bonus: 0.5 });
      s.hit(a, (a.atk * 0.4 * 25) / 10, "ice", AOE(5), { kind: "skill", dmg_bonus: 0.5, attack: false });
      s.gain(a, 30);
    } else {
      const tgt = !s.arms.R.br ? "R" : "boss";
      s.hit(a, a.atk * 0.8, "ice", [[tgt, 1, 20], ["L", 0.5, 10], ["boss", 0.5, 10]], { kind: "skill" });
      s.gain(a, 30);
    }
  },
};
function himekoUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.hit(a, a.atk * 2.3, "fire", AOE(20), { kind: "ult" });
    mom(s, a);
  }
}
KITS.himeko = {
  make: (s, st) => unit("himeko", "fire", st, { energy: 60, ecost: 120 }),
  ult: himekoUlt,
  turn(s, a) {
    himekoUlt(s, a);
    if (!s.peutPC()) {
      s.hit(a, a.atk, "fire", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, 20);
      return;
    }
    s.depensePC();
    s.hit(a, a.atk * 2.0, "fire", [["boss", 1, 20], ["L", 0.4, 10], ["R", 0.4, 10]], { kind: "skill" });
    s.gain(a, 30);
  },
};

/* --- Bronya (kit officiel 4.7) ---
 * Compétence : un allié (le DPS) agit immédiatement, +66 % DGT pendant son tour.
 * Ultime : ATQ +55 % et DGT CRIT +(16 % de ses DGT CRIT + 20 %) à toute l'équipe, 2 tours.
 * Trace : +10 % DGT à toute l'équipe tant qu'elle est là (cf. hit()).
 */
function bronyaCible(s, a) {
  for (const n of ["castorice", "feixiao", "acheron", "theherta", "luciole"]) if (s.get(n)) return s.get(n);
  return s.allies.find((x) => x !== a && x.role === "dps") || s.allies.find((x) => x !== a);
}
function bronyaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 5;
    s.g.bronUlt = 2;
    s.g.bronCd = 0.16 * a.cd + 0.2;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.bronya = {
  make: (s, st) => unit("bronya", "wind", st, { energy: 60, ecost: 120 }),
  ult: bronyaUlt,
  turn(s, a) {
    if (s.g.bronUlt > 0) s.g.bronUlt -= 1;
    bronyaUlt(s, a);
    if (!s.peutPC()) {
      s.hit(a, a.atk, "wind", [[!s.arms.L.br ? "L" : "boss", 1, 10]], { kind: "basic", cr_bonus: 1 });
      s.gagnePC();
      s.gain(a, 20);
      a.lastBasic = true;
      a.avanceBasique = true;
      return;
    }
    s.depensePC();
    const t = bronyaCible(s, a);
    s.g.bron = 1;
    s.g.bron_t = t.name;
    t.av = 0;
    if (s.nw && t.name === "castorice") s.nw.av = 0;
    s.gain(a, 30);
    a.lastSkill = true;
  },
};

/* --- Luciole / SAM (kit officiel 4.7, simplifié) ---
 * Normal : compétence = −40 % PV max (remplit la bulle), +60 % d'énergie, 200 % ATQ.
 * Ultime (240) : Combustion complète, avance de 100 %, VIT +60, compétence renforcée :
 * soin 25 % PV max, Faiblesse au feu implantée 2 tours, (0,2 × effet de Rupture + 200 %)
 * ATQ + (0,1 × effet de Rupture + 100 %) aux adjacents, efficacité de Rupture +50 %.
 * Fin quand le compte à rebours (VIT 70) joue. Super-rupture NON modélisée.
 */
function lucioleUlt(s, a, free = false) {
  if (a.cc) return;
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 0;
    a.cc = true;
    a.ccFin = s.t + 10000 / 70;
    a.superRupture = a.brk >= 3 ? 0.5 : a.brk >= 1.5 ? 0.35 : 0;
    a.spd += 60;
    a.av = 0;
    mom(s, a);
    tribbieFua(s, a);
    s.say("Luciole : Combustion complète");
  }
}
KITS.luciole = {
  make: (s, st) => unit("luciole", "fire", st, { energy: 120, ecost: 240 }),
  ult: lucioleUlt,
  turn(s, a) {
    if (a.cc && s.t >= a.ccFin) {
      a.cc = false;
      a.superRupture = 0;
      a.spd -= 60;
    }
    lucioleUlt(s, a);
    if (!s.peutPC()) {
      if (a.cc) s.heal(a, a.max * 0.2);
      s.hit(a, a.atk * (a.cc ? 2 : 1), "fire", [["boss", 1, a.cc ? 15 : 10]], { kind: "basic", brk_bonus: a.cc ? 0.5 : 0, faible: a.cc });
      s.gagnePC();
      if (!a.cc) s.gain(a, 20);
      a.lastBasic = true;
      return;
    }
    s.depensePC();
    if (a.cc) {
      s.heal(a, a.max * 0.25);
      s.g.feuFaible = 2;
      const be = a.brk;
      s.hit(a, a.atk * (0.2 * be + 2), "fire", [["boss", 1, 30]], { kind: "skill", brk_bonus: 0.5, faible: true });
      s.hit(a, a.atk * (0.1 * be + 1), "fire", [["L", 1, 15], ["R", 1, 15]], { kind: "skill", brk_bonus: 0.5, attack: false, ignore_weak: true });
    } else {
      s.lose(a, a.max * 0.4, true);
      a.energy += 0.6 * 240;
      s.hit(a, a.atk * 2, "fire", [["boss", 1, 20]], { kind: "skill" });
    }
    if (s.g.feuFaible > 0) s.g.feuFaible -= 1;
    a.lastSkill = true;
  },
};

/* --- Kit AUTOMATIQUE (tous les autres persos du jeu) ---
 * Lu dans les textes officiels par tools/extraire_donnees.py (kits-auto.js) :
 * multiplicateurs, cibles (unique / éventail / zone / rebonds), coût en PV, soins,
 * boucliers, énergie. Politique : ultime dès que prêt ; soigneurs soignent un allié
 * bas (< 55 % ou surcharge), sinon compétence si elle fait des DGT, sinon attaque
 * normale. NON modélisé : buffs, malus, ATQ de suivi, transformations, talents.
 */
const BRAS_DE = (elem) => (elem === "wind" || elem === "imag" ? "L" : elem === "ice" || elem === "quantum" ? "R" : null);
export function creerKitAuto(nomKit, A) {
  const elem = A.elem || "phys";
  const cibleMain = (s) => {
    const b = BRAS_DE(elem);
    return b && !s.arms[b].br ? b : "boss";
  };
  const statDe = (a, st) => (st === "hp" ? a.max : st === "df" ? a.df : a.atk);
  const frapper = (s, a, sk, kind, rob) => {
    if (!sk || !sk.mult) return false;
    const base = statDe(a, sk.stat);
    const main = cibleMain(s);
    const autres = ["boss", "L", "R"].filter((x) => x !== main);
    if (sk.cible === "aoe") s.hit(a, base * sk.mult, elem, AOE(rob[1]), { kind });
    else if (sk.cible === "blast") {
      const r = (sk.adj || sk.mult * 0.5) / sk.mult;
      s.hit(a, base * sk.mult, elem, [[main, 1, rob[0]], [autres[0], r, rob[1]], [autres[1], r, rob[1]]], { kind });
    } else if (sk.cible === "rebond") {
      for (let i = 0; i < (sk.n || 3); i++) s.hit(a, base * sk.mult, elem, [[s.choice(["boss", "L", "R"]), 1, 5]], { kind, attack: i === 0 });
    } else s.hit(a, base * sk.mult, elem, [[main, 1, rob[0]]], { kind });
    return true;
  };
  const soigner = (s, a, so) => {
    const v = statDe(a, so.stat) * so.k + so.plat;
    if (so.tous) for (const x of s.allies) s.heal(x, v * (1 + a.healB));
    else s.heal(plusBas(s), v * (1 + a.healB));
  };
  const proteger = (s, a, b) => {
    const v = statDe(a, b.stat) * b.k + b.plat;
    for (const x of s.allies) x.shield = Math.max(x.shield || 0, v);
  };
  const ult = (s, a, free = false) => {
    const pret = a.ecost ? a.energy >= a.ecost : (a.ultTours || 0) >= 4;
    if (!(free || pret)) return;
    if (!free) {
      a.energy = 5;
      a.ultTours = 0;
    }
    const U = A.ultime || {};
    frapper(s, a, U, "ult", [30, 20]);
    if (U.soin) soigner(s, a, U.soin);
    if (U.bouclier) proteger(s, a, U.bouclier);
    mom(s, a);
    tribbieFua(s, a);
  };
  return {
    make: (s, st) => {
      const u = unit(nomKit, elem, st, { energy: A.energie ? A.energie / 2 : null, ecost: A.energie || 0, role: A.role });
      u.scaleAtk = (A.competence && A.competence.stat ? A.competence.stat : A.basique && A.basique.stat) !== "hp";
      u.tours = 0;
      return u;
    },
    ult,
    turn(s, a) {
      a.tours += 1;
      a.ultTours = (a.ultTours || 0) + 1;
      ult(s, a);
      const C = A.competence || {};
      const low = plusBas(s);
      const reserve = A.role === "dps" ? 0 : 1;
      if (C.soin && ((low.hp - low.over) / low.max < 0.55 || low.over > 0) && s.peutPC()) {
        s.depensePC();
        soigner(s, a, C.soin);
        a.lastSkill = true;
        s.gain(a, 30);
      } else if (C.bouclier && a.tours % 3 === 1 && s.peutPC(reserve)) {
        s.depensePC();
        proteger(s, a, C.bouclier);
        a.lastSkill = true;
        s.gain(a, 30);
      } else if (C.mult && s.peutPC(reserve)) {
        s.depensePC();
        if (C.coutPv) {
          if (C.coutPv.tous) for (const x of s.allies) s.lose(x, (C.coutPv.actuels ? x.hp : x.max) * C.coutPv.k, true);
          else s.lose(a, (C.coutPv.actuels ? a.hp : a.max) * C.coutPv.k, true);
        }
        frapper(s, a, C, "skill", [20, 10]);
        a.lastSkill = true;
        s.gain(a, 30);
      } else if (A.role === "soutien" && C.effet && s.peutPC(reserve)) {
        s.depensePC();
        a.lastSkill = true; // buff non modélisé
        s.gain(a, 30);
      } else {
        frapper(s, a, A.basique, "basic", [10, 5]);
        s.gagnePC();
        a.lastBasic = true;
        s.gain(a, 20);
      }
    },
  };
}

/* ============================ exécution ============================ */

/** Score du nœud : 4000 − AV si le boss tombe, sinon points de PV (≤ 2000). */
export function scoreDe(av, prog = 1) {
  if (av !== null && av < 2000) return Math.round(4000 - av);
  return Math.round(2000 * prog);
}

/**
 * Lance n combats. Renvoie la distribution triée des AV (2000 = échec) et des
 * scores, plus les repères usuels.
 */
export function simulate(team, buff, P, n = 60, seed0 = 0) {
  const av = [];
  const sc = [];
  const p1 = [];
  for (let i = 0; i < n; i++) {
    const b = new Battle(team, buff, P, seed0 + i);
    const r = b.run();
    av.push(r ?? 2000);
    sc.push(scoreDe(r, b.progress()));
    p1.push(b.p1 ?? 2000);
  }
  return resume(av, sc, p1);
}

/** Même chose sur plusieurs jeux de paramètres (l'ensemble calé), regroupés. */
export function simulateEnsemble(team, buff, PS, n = 60, seed0 = 1000) {
  const av = [];
  const sc = [];
  const p1 = [];
  const moyParP = [];
  for (const P of PS) {
    const r = simulate(team, buff, P, n, seed0);
    av.push(...r.av);
    sc.push(...r.scores);
    p1.push(...r.p1s);
    moyParP.push(r.scores.reduce((a, b) => a + b, 0) / r.n);
  }
  // Score moyen PAR jeu de paramètres calé : sert à vérifier qu'un gain tient
  // sous les trois calages, et pas seulement en moyenne.
  return { ...resume(av, sc, p1), moyParP };
}

function resume(av, sc, p1) {
  av.sort((a, b) => a - b);
  sc.sort((a, b) => a - b);
  p1.sort((a, b) => a - b);
  const n = av.length;
  const q = (arr, f) => arr[Math.min(arr.length - 1, Math.floor(f * arr.length))];
  return {
    n,
    av,
    scores: sc,
    p1s: p1,
    med: q(av, 0.5),
    p10: q(av, 0.1),
    p90: q(av, 0.9),
    p1: q(p1, 0.5),
    fail: av.filter((x) => x >= 2000).length / n,
    scoreMed: q(sc, 0.5),
    scoreP90: q(sc, 0.9),
    scoreP10: q(sc, 0.1),
  };
}

/** Part des combats qui atteignent au moins `cible` points. */
export function chance(res, cible) {
  return res.scores.filter((x) => x >= cible).length / res.n;
}

/** Un combat avec son journal, pour l'affichage « tour par tour ». */
export function combatDetaille(team, buff, P, seed = 1) {
  const b = new Battle(team, buff, P, seed, true);
  const r = b.run();
  return { av: r, score: scoreDe(r, b.progress()), p1: b.p1, log: b.log };
}
