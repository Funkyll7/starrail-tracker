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

import { nv, E, tableNiveaux, effetsGeneriques, ID_KIT, rapportNiveau } from "./eidolons.js";
import { AGGRO, KITS_AUTO } from "./kits-auto.js";
import { P as PJ, bonusRegles, declencher as declencherRegles, decompter as decompterRegles, multJoueur } from "./regles-joueur.js";
import { creerEtat as creerEtatIA, prochaine as prochaineIA, preparer as preparerIA } from "./ia-ennemi.js";
import { effetsDe as effetsEnnemi } from "./effets-ennemi.js";

export const RES = { phys: 0.2, fire: 0.2, ice: 0, light: 0.2, wind: 0, quantum: 0, imag: 0 };
const ARM_W = { L: new Set(["wind", "imag"]), R: new Set(["ice", "quantum"]) };
const BOSS_ATK = 663;
/** Constante de DGT de rupture au niveau 80 et multiplicateurs d'élément (formule du jeu). */
const NIV80 = 3767.55;
/** Bonus de DoT propre au porteur. Rives enivrantes (set 322) : +12 % à 2 400 d'ATQ, +24 % à 3 600, ATQ du moment et non du panneau
 *  (RelicAbility.json, MRelic_322_Main : OnAbilityPropertyChange Attack ; ParamList [0,12, 2400, 3600, 0,12, 0,24]). */
const dotPersoDe = (u) => (u.dotPerso || 0) + (u.revelry ? (u.atk >= 3600 ? 0.24 : u.atk >= 2400 ? 0.12 : 0) : 0);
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
        buffs: {}, mem: false, alive: true, stacks: 0, cd_skill: 0, err: 0, shield: 0, elation: 0,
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
    this.globaux = (P && P.globaux) || GLOBAUX;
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
    this.spMax = team.some((m) => m.kit === "archer" && !(m.st && m.st.traces && m.st.traces[1] === false)) ? 7 : 5; // Archer : trace « Magie de projection » +2
    this.spMaxBonus = 0;
    /** DGT sur la durée : { clé: { src, elem, mult, tours, cible, … } }. */
    this.dots = {};
    this.kits = new Set(team.map((m) => m.kit));
    if (P.rencontre) installerRencontre(this, P.rencontre);
    for (const m of team) {
      if (!KITS[m.kit] && m.st && m.st.auto) KITS[m.kit] = creerKitAuto(m.kit, m.st.auto);
      this.allies.push(KITS[m.kit].make(this, m.st || {}));
    }
    this.appliquerEffets(team);
    // Aide d'Aha (jeu 4.6-4.7, MazeBuff 3034011-3034013) : dans les étapes touchées par la Corrosion de la Voracité,
    // ATQ, DÉF, PV max et VIT plats, DGT CRIT en %, pour tous les alliés.
    const aha = P.rencontre && P.rencontre.aideAha;
    if (aha) for (const x of this.allies) {
      x.atk += aha.atk; x.df += aha.def; x.max += aha.pv; x.hp += aha.pv; x.cd += aha.cd;
      if (aha.vit) changerVit(x, aha.vit);
    }
    /** Techniques lancées hors combat (cf. TECHNIQUES / choisirTechniques). */
    this.techChoix = choisirTechniques(team, P);
    this.spMax += this.spMaxBonus || 0; // Sparkle : limite de PC +2
    if (this.boucliersDepart) for (const x of this.allies) { x.shield = this.boucliersDepart; x.avSh = this.boucliersDepart; x.avT = 3; }
    const pe = this.get("pela");
    if (pe && T(pe, 2)) { // Pela, trace « Stratégie secrète » : chances d'app. de tous +10 %
      const jq = this.get("jiaoqiu");
      const bonusJq = (e) => Math.min(2.4, Math.max(0, Math.floor(((e || 0) - 0.8) / 0.15 + 1e-9)) * 0.6);
      const avant = jq && T(jq, 2) ? bonusJq(jq.ehr) : 0;
      const a4Pela = PJ(pe, "a4.valeur", 0.1);
      for (const x of this.allies) x.ehr = (x.ehr || 0) + a4Pela;
      if (jq && T(jq, 2)) jq.atk += jq.batk * (bonusJq(jq.ehr) - avant);
    }
    for (const x of this.allies) {
      // Traces d'aggro (même convention que les kits : « augmentée » ×3, « réduite » ×0,5).
      if (x.name === "gepard" && T(x, 1)) x.aggro = (x.aggro || 100) * 3; // « Intégrité »
      if ((x.name === "sushang" || x.name === "danheng") && T(x, 1)) x.aggroBas = true; // « Cœur pur » / « Dragon caché »
      // Résistances données par les traces (voir malusAllie : ce boss n'inflige ni contrôle ni malus à résister).
      const RC = { luocha: [3, 0.7], hook: [2, 0.35], clara: [2, 0.35], dhil: [2, 0.35], lynx: [2, 0.35], herta: [2, 0.35] };
      if (RC[x.name] && T(x, RC[x.name][0])) x.resCtrl = (x.resCtrl || 0) + RC[x.name][1];
      x.resEff = (x.resEff || 0) + (x.name === "hyacine" && T(x, 2) ? 0.5 : 0); // « Caresse tempétueuse »
      if (E(this.get("gepard"), 4)) x.resEff += PJ(this.get("gepard"), "e4.valeur", 0.2); // Gepard E4 : RÉS aux effets +20 % pour tous les alliés
      if (x.name === "arlan" && T(x, 2)) x.resDot = 0.5; // « Endurance »
      if (x.name === "yukong" && T(x, 1)) x.blocage = true; // « Archerion »
    }
    if (this.torture) for (const x of this.allies) if ((x.ehr || 0) >= 0.75) x.atk += x.batk;
    if (this.enc) entrees(this, true);
    else if (this.departArcanes) ajoutArcanes(this, 1);
    if (this.zoneDepartHys) hysZone(this, this.get("hysilens")); // trace : zone au début du combat
    if (this.m7pDepart) { // March 7th E2, texte du jeu : bouclier 24 % DÉF + 320 à l'allié aux PV% les plus bas en entrant en combat, 3 tours
      const m7 = this.get("march7p");
      const bas = plusBas(this);
      bas.m7pSh2 = m7.df * PJ(m7, "e2.valeur", 0.24) + PJ(m7, "e2.valeur2", 320);
      bas.shield = Math.max(bas.shield || 0, bas.m7pSh2);
      bas.buffs.m7pBouclierE2 = PJ(m7, "e2.duree", 3) + 1;
      this.cibler(m7, [bas], true);
    }
    if (this.huoVitDepart) huoVit(this, this.get("huohuo"), true);
    if (this.yukongE1) for (const x of this.allies) { changerVit(x, PJ(this.get("yukong"), "e1.valeur", 0.1) * x.vitBase); x.buffs.yukE1 = 2; } // Yukong E1, texte du jeu : VIT +10 % de tous les alliés pendant 2 tours au début du combat
    if (this.hertaE4) for (const x of this.allies) if (x.voie === "Mage") changerVit(x, PJ(this.get("theherta"), "e4.valeur", 0.12) * x.vitBase);
    // Bronya, trace « À l'épreuve du combat » : DÉF de tous les alliés +20 % pendant 2 tours en début de combat.
    if (this.has("bronya") && T(this.get("bronya"), 2)) for (const x of this.allies) {
      this.effetGenerique(x, "defPct", 0.2);
      (x.lcTemp ||= []).push({ t: "defPct", v: 0.2, fin: 2 });
    }
    // La Grande Herta, trace « Message aux confins du savoir » : ≥ 2 persos de l'Érudition → DGT CRIT +80 % à tous.
    if (this.hertaA4 && this.allies.filter((x) => x.voie === "Mage").length >= 2) for (const x of this.allies) x.cd += 0.8;
    if (this.nocDepart) noxInvoque(this, this.get("nocterna"));
    if (this.gilDepart) gilInteret(this, this.get("gilgamesh"), 5);
    if (this.cyreneDepart) {
      const cy = this.get("cyrene");
      const n = this.allies.filter((x) => x !== cy && (x.voie === "Memory" || CHRYSEENS.includes(x.name))).length;
      cy.remi = (T(cy, 2) ? [0, 2, 3, 6, 6][Math.min(4, n)] : 0) + (E(cy, 2) ? 12 : 0); // trace « Vagues du Temps »
      for (const x of this.allies) if (x !== cy) x.avenir = true;
      for (const x of this.extra) if (x.mem && x.owner && x.owner !== cy) x.avenir = x.avenirMemo = true;
    }
    if (this.has("himekonova") && this.techOK("himekonova")) hnDepart(this);
    if (this.has("robinest") && this.techOK("robinest")) {
      // Technique de Robin • Estivaria : avance de 20 %, +6 d'entrain, DGT de tous +30 % 2 tours.
      const re = this.get("robinest");
      re.av *= 1 - PJ(re, "technique.avance", 0.2);
      re.entrain = PJ(re, "technique.cumuls", 6);
      re.rythme = 0;
      for (const x of this.allies) x.buffs.reTech = PJ(re, "technique.duree", 2);
    }
    if (this.anaxaDepart) {
      // Anaxa E2 (texte du jeu) : quand un ennemi entre sur le champ de bataille, l'Implant de Faiblesse du talent se déclenche 1 fois
      const an = this.get("anaxa");
      for (const c of ["boss", "L", "R"]) {
        const manquants = ELEMS7.filter((e) => !this.hasWeak(c, e));
        implanter(this, c, manquants.length ? manquants[Math.floor(this.rand() * manquants.length)] : ELEMS7[0], PJ(an, "talent.duree", 3));
      }
    }
    if (this.dahliaDepart) {
      const d = this.get("dahlia");
      const p = this.allies.filter((x) => x !== d).sort((x, y) => y.brk - x.brk)[0];
      if (p) this.g.partenaire = p.name;
      // trace « Encore des obsèques » (texte du jeu) : effet de Rupture des autres +24 % de celui du Dahlia + 50 % pendant 1 tour au début du combat (3 tours si un coéquipier la soigne / protège : voir heal)
      if (T(d, 1)) for (const x of this.allies) if (x !== d) x.buffs.dahBrk = PJ(d, "a2.duree", 1);
      this.g.dahBrkV = PJ(d, "a2.valeur", 0.24) * d.brk + PJ(d, "a2.valeur2", 0.5);
      // E2 (texte du jeu) : à l'entrée en combat des ennemis, Flétrissement 3 tours (DÉF −18 %, Faiblesses des Partenaires)
      if (E(d, 2)) {
        this.g.fletri = Math.max(this.g.fletri || 0, PJ(d, "e2.duree", 3));
        if (p) implanter(this, "boss", p.elem, PJ(d, "e2.duree", 3));
        if (!p || p.elem !== "fire") implanter(this, "boss", "fire", PJ(d, "e2.duree", 3));
      }
    }
    // Effets d'eidolons « à toute l'équipe » des kits génériques.
    for (const ef of this.effetsEquipe || []) {
      if (ef.stat === "vuln") this.g.vulnGen = (this.g.vulnGen || 0) + ef.v; // DGT subis par les ennemis
      else for (const x of this.allies) appliquerEffetStat(x, ef);
    }
    if (this.has("ruanmei")) {
      // Trace « Respiration inerte » : effet de Rupture de tous les alliés +20 %.
      if (T(this.get("ruanmei"), 1)) for (const x of this.allies) x.brk += 0.2;
      for (const x of this.allies) {
        if (x.name === "ruanmei") continue;
        // texte du jeu : VIT +10 % (niveau du talent) ; la jauge d'action est conservée (A2 de Robin, Pionnier…).
        const dVit = PJ(this.get("ruanmei"), "talent.valeur", nv(this.get("ruanmei"), 0.1, "Talent")) * x.vitBase;
        changerVit(x, dVit);
        if (x.spd0) x.spd0 += dVit; // Castorice : VIT de référence pour sa trace
      }
    }
    this.nw = null;
    this.attacks = 0;
    this.p1 = null;
    if (this.has("castorice") && this.techOK("castorice")) {
      // Technique (Avatar_Castorice_00_SkillMazeInLevel, 140707) : elle engage le combat → Aile du néant invoquée tout de suite avec 50 % de ses PV,
      // action immédiate, puis −40 % des PV actuels des alliés, convertis en PV du dragon. Les 30 % de Nouvelle pousse ne valent que SANS cette invocation.
      castoriceInvoque(this, this.get("castorice"), NW_MAX * 0.5);
      if (E(this.get("castorice"), 2)) this.get("castorice").av = 0;
    }
    initAllegresse(this); // Voie de l'Allégresse : Panache, Banger absolu, Aha
    appliquerTechniques(this);
    if (this.has("castorice") && this.techOK("castorice")) for (const a of this.allies) if (a !== this.nw) this.lose(a, a.hp * 0.4, true); // priorité −81 : après les autres techniques
  }

  /** La technique de ce perso a-t-elle été utilisée avant le combat ? */
  techOK(n) {
    return !!(this.techChoix && this.techChoix.noms.has(n));
  }

  has(n) {
    return this.kits.has(n);
  }

  /**
   * Peut-on dépenser un point de compétence ? Comme le combat auto du jeu, orienté DPS :
   *   - un DPS (ou une urgence : `reserve` = 0) prend le point dès qu'il y en a un ;
   *   - un soutien / soigneur (`reserve` ≥ 1) ne le prend que s'il en reste assez pour que chaque
   *     tour de DPS d'ici son prochain tour ait le sien ; sans DPS à servir, il le prend.
   * Ainsi un soutien qui a besoin de sa compétence tous les n tours l'obtient quand c'est
   * possible, et les DPS passent d'abord quand les points manquent.
   */
  peutPC(reserve = 0) {
    const gratuit = !!this.acteur && COMP_GRATUITE.has(this.acteur.name);
    if (this.sp < 1 && !gratuit) return false;
    if (this.enc) {
      // Auto-combat du jeu (Global_FactorGroups, DefaultBPSkill_PreCheck) : pas de réserve pour les DPS. Seule retenue : avec un soigneur dans
      // l'équipe et un allié sous 50 % de PV, les autres gardent le dernier point de compétence (sauf étiquette IgnoreBPFail : Luciole, Sparxie).
      const a = this.acteur;
      if (a && reservePC(this, a)) return false;
      if (a && CHOIX_AUTO[a.name] && this.enc.prefereNormale && this.enc.prefereNormale(a)) return false;
      if (this.sp >= 2 || !a || SOIGNEURS_AUTO.has(a.name) || a.name === "luciole" || a.name === "sparxie") return true;
      return !this.allies.some((x) => x.alive && SOIGNEURS_AUTO.has(x.name)) || this.allies.every((x) => !x.alive || x.hp >= 0.5 * x.max);
    }
    if (!reserve || gratuit) return true;
    const u = this.acteur;
    if (!u || u.mem || !this.allies.includes(u)) return this.sp >= 1 + reserve;
    const horizon = 10000 / Math.max(1, u.spd); // jusqu'à son prochain tour
    let besoin = 0;
    for (const x of this.allies) {
      if (x === u || !x.alive || !estDps(x)) continue;
      const premier = Math.max(0, x.av);
      if (premier < horizon) besoin += 1 + Math.floor((horizon - premier) / (10000 / Math.max(1, x.spd)));
    }
    return this.sp - 1 >= Math.min(besoin, (this.spMax || 5) - 1);
  }

  depensePC(frisson = false) {
    if (!frisson && this.acteur && COMP_GRATUITE.has(this.acteur.name)) return; // compétence sans coût (AvatarSkillConfig, BPNeed)
    this.pcAction = true;
    dhilExCompte(this); // Dan Heng • IL, Ex : chaque PC consommé par un allié compte pour l'ATQ de suivi (tous les 5)
    const sw = this.get("sw999");
    if (sw && sw.mvp && cbTotal(sw) > 0 && !this.butinEnCours && this.rand() < sw.chance) {
      // Louve d'argent Niv. 999 : PC consommé dans la zone → Butin légendaire.
      sw.chance *= 0.2;
      this.butinEnCours = true;
      swButin(this, sw);
      this.butinEnCours = false;
    }
    if (frisson) {
      this.rinPC();
      return; // Frisson (Sparxie) : compte comme une consommation de PC, sans en retirer
    }
    this.rinPC();
    if (this.has("sparkle")) {
      const spk0 = this.get("sparkle");
      this.g.fanta = Math.min(PJ(spk0, "talent.cumuls", 3), (this.g.fanta || 0) + 1);
      this.g.fantaT = PJ(spk0, "talent.duree", 2) + 1;
      // trace « Chroniques » (texte du jeu) : un allié sous le bonus de DGT CRIT de la compétence qui consomme 1 PC rend 1 d'énergie à Sparkle
      if (T(spk0, 1) && this.acteur && (this.g.sparkT === this.acteur.name || this.acteur.sparkProp > 0)) this.gain(spk0, PJ(spk0, "a2.energie2", 1));
    }
    const mi = this.get("micha");
    if (mi) {
      mi.frappes = Math.min(10, mi.frappes + 1);
      this.gain(mi, PJ(mi, "talent.energie", 2));
    }
    nikGloire(this);
    this.sp = Math.max(0, this.sp - 1);
    if (this.acteur) {
      this.pcTour = (this.pcTour || 0) + 1;
      if (this.pcTour === 4) for (const x of this.allies) if (x.lcEtoiles) x.buffs.lcEtoiles = 3; // Couronne radieuse
      if (this.pcTour === 3) for (const x of this.allies) if (x.lcTengoku) x.buffs.lcTengoku = 3; // Tengoku@Stream
      const spk = this.get("sparkle");
      if (this.pcTour === 3 && spk && T(spk, 2)) spk.gratuit = true; // Sparkle, trace « Fleur artificielle »
    }
  }

  /** Rin Tohsaka : chaque PC dépensé ou récupéré → +1 Puissance minérale, DGT CRIT +70 % à l'allié. */
  rinPC() {
    const rin = this.get("rin");
    if (!rin) return;
    rin.pm += PJ(rin, "talent.valeur2", 1);
    const x = this.acteur && !this.acteur.mem ? this.acteur : null;
    if (x && x.buffs) {
      // E4, texte du jeu : l'augmentation de DGT CRIT du talent se cumule jusqu'à 2 fois
      x.rinCdN = E(rin, 4) ? Math.min(PJ(rin, "e4.cumuls", 2), (x.buffs.rinCd > 0 ? x.rinCdN || 1 : 0) + 1) : 1;
      x.buffs.rinCd = PJ(rin, "talent.duree", 2) + 1;
    }
  }

  gagnePC(n = 1) {
    for (let i = 0; i < n; i++) this.rinPC();
    this.sp = Math.min(this.spMax || 5, this.sp + n);
    // Archer, trace « Gardien » : un allié gagne un PC et il y en a ≥ 4 → DGT CRIT +120 %, 1 tour.
    const ar = this.get("archer");
    if (ar && T(ar, 3) && this.sp >= 4) ar.buffs.gardien = 1;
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
        let v = e.v;
        if (e.energieMin && !((u.ecost || 0) >= e.energieMin)) continue;
        if (e.parEnergie) {
          // « +x % par point d'énergie max » (au-delà d'un seuil éventuel), plafonné.
          const seuil = e.auDela || 0;
          v *= Math.max(0, Math.min(u.ecost || 0, seuil + e.parEnergie) - seuil);
          if (e.plafondV !== undefined) v = Math.min(v, e.plafondV);
        }
        // Cônes déclenchés en éliminant un ennemi (mode rencontre) : appliqués dans ennemiVaincu.
        if (e.tue) {
          (u.lcTue ||= []).push({ t: e.t, v, tours: e.tours || 999, max: e.max || 1 });
          continue;
        }
        // Cônes à condition suivie en combat (cf. lcPred) : appliqués au moment du coup.
        if (e.si) {
          if (e.equipe) (this.g.lcEquipe ||= []).push({ src: u, t: e.t, v, si: e.si });
          else (u.lcCond ||= []).push({ t: e.t, v, si: e.si });
          continue;
        }
        // Bonus des N premiers tours : posé maintenant, retiré à la fin du N-ième tour de l'unité.
        if (e.debut) {
          if (e.t === "dgtSubisEquipeDebut") {
            this.g.lcWildfire = { v: Math.max(v, (this.g.lcWildfire && this.g.lcWildfire.v) || 0), fin: e.debut };
            continue;
          }
          for (const x of e.equipe ? this.allies : [u]) {
            if (e.t === "spd") changerVit(x, v);
            else this.effetGenerique(x, e.t, v);
            (x.lcTemp ||= []).push({ t: e.t, v, fin: e.debut });
          }
          continue;
        }
        // « Lumières nocturnes » (23026) sur Robin : ATQ et DGT d'équipe seulement après l'ultime, jusqu'à la fin de son tour
        // suivant ; recharge d'énergie par attaque alliée (5 cumuls, perdus à l'ultime). MEquip_23026_Main / _Sub / _Sub2.
        if (e.t.startsWith("noct")) {
          if (u.name === "robin") {
            const c = (u.lcNoct ||= { n: 0, actif: false });
            c[e.t.slice(4).toLowerCase()] = e.t === "noctErr" ? v / 5 : v;
          } else if (e.t === "noctDmg") for (const x of this.allies) x.dmg += v;
          else if (e.t === "noctAtk") u.atk += u.batk * v;
          else u.err += v;
          continue;
        }
        if (e.hymne && u.name === "sunday") { u.lcHymne = v / 3; continue; } // Hymne : cumuls gagnés en combat (cumulsDimanche)
        if (e.cible) {
          // Bonus que le porteur donne à l'allié qu'il soutient : celui que visent ses capacités (le DPS
          // principal, comme la compétence de Sunday), pas l'allié qui a le plus d'ATQ (c'était Robin, 4 208 ATQ,
          // au lieu de Phaénon : Hymne d'Ascension terrestre, +45 % de DGT, sur la mauvaise cible).
          const d = sundayTarget(this, u);
          const t = d && d !== u ? d : this.allies.filter((x) => x !== u).sort((a, b) => b.atk - a.atk)[0];
          if (t) this.effetGenerique(t, e.t, v);
          continue;
        }
        if (e.t === "cdParElation") { u.cd += v * this.allies.filter((x) => PID_ELATION[x.name]).length; continue; }
        if (e.t === "cdSiAha") { if (this.has("aion")) u.cd += v; continue; }
        // Effets lus dans les textes du jeu (cf. tools/extraire_equipement.py) : porteur, ou
        // toute l'équipe si `equipe`.
        if (TYPES_GENERIQUES.has(e.t) || (e.equipe && ["cd", "cr", "dmg", "heal"].includes(e.t))) {
          for (const x of e.equipe ? this.allies : [u]) this.effetGenerique(x, e.t, v);
          continue;
        }
        switch (e.t) {
          case "cd": u.cd += v; break;
          case "cdSiPv": u.cdSiPv = { min: e.seuil, v }; break; // Tranquille demeure des os (MRelic_319_Main) : PV max du moment, porteur et mnémesprit
          case "dmgSiCr": (u.dmgSiCr ||= []).push({ min: e.seuil, k: e.kind, v }); break; // Arène rutilante, Salsotto (MRelic_309 / 306_Main) : CRIT du moment
          case "cr": u.cr += v; break;
          case "dmg": u.dmg += v; break;
          case "dmgKhaslana": u.lcSoleil = (u.lcSoleil || 0) + v; break; // Thus Burns the Dawn : DGT + pendant Khaslana
          case "heal": u.healB += v; break;
          case "spd": changerVit(u, v); break; // garde les avances de départ (Robin : 25 %)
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
          case "ascension": u.lcAscension = v; break; // Ascension terrestre : +v énergie, 1 PC toutes les 2 utilisations
          case "envoutement": this.g.lcEnvout = { src: u, v }; break; // cône de Hysilens : DoT subis + v/6 par malus du porteur (6 max)
          case "envoutementVit": this.g.lcEnvoutVit = v; break;
          case "vitParAttaque": u.lcVitAtt = v; u.lcVitAttN = 0; u.lcVitAttMax = e.max || 3; break; // Juste de la patience : VIT + par attaque
          case "energieVague": this.g.lcEnergieVague = Math.max(this.g.lcEnergieVague || 0, v); break; // Reflet du passé : même effet non cumulable
          case "pcUltRupture": u.lcPcUlt = v; break; // Reflet du passé : 1 PC à l'ultime si effet de Rupture ≥ v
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
          case "bulleVide": u.lcBulle = true; break;
          case "prisonnier": u.prisonnier = (u.prisonnier || 0) + v; break;
          case "avanceApresUlt": u.lcAvUlt = (u.lcAvUlt || 0) + v; break;
          case "revelry": u.revelry = true; break; // Rives enivrantes : voir dotPersoDe
          case "dmgVit": u.dmgVit = true; break; // Glamoth : voir hit
          case "dotPerso": u.dotPerso = (u.dotPerso || 0) + v; break;
          case "erosion": u.lcErosion = (u.lcErosion || 0) + v; break; // Juste de la patience : Érosion (DoT de foudre, 1 tour)
          case "vulnDot": this.g.vulnDotLc = Math.max(this.g.vulnDotLc || 0, v); break; // Envoûtement : DoT subis +X % (vulnérabilité)
          case "cdBouclierEquipe": this.g.recluseCd = (this.g.recluseCd || 0) + v; break;
          case "cavalerie": u.cavalerie = (u.cavalerie || 0) + v; break;
          case "crMemeVoie": if (this.allies.some((x) => x !== u && x.voie && x.voie === u.voie)) u.cr += v; break;
          // Cônes à condition (relus le 2026-11-30) : état noté sur le porteur, suivi par les hooks.
          case "defPvBas": u.lcAmber = (u.lcAmber || 0) + v; u.lcAmberSeuil = e.seuil ?? 0.5; break;
          case "soinUlt": u.lcSoinUlt = (u.lcSoinUlt || 0) + v; break;
          case "energieAttaqueTouche": u.lcCogs = (u.lcCogs || 0) + v; break;
          case "energieCompetence": u.lcPasskey = (u.lcPasskey || 0) + v; break;
          case "soinRupture": u.lcSoinRupt = (u.lcSoinRupt || 0) + v; break;
          case "addBasiqueApresCompetence": u.lcOmbre = (u.lcOmbre || 0) + v; break;
          case "addApresBasiqueCompetence": u.lcRevoir = (u.lcRevoir || 0) + v; break;
          case "resEquipe": this.g.lcRes = Math.max(this.g.lcRes || 0, v); break; // effets du même type : non cumulables
          case "aggroPct": u.aggroLc = (u.aggroLc || 0) + v; break;
          case "dgtSubis": u.lcDgtSubis = (u.lcDgtSubis || 0) + v; break;
          case "brulureTouche": u.lcTrend = (u.lcTrend || 0) + v; break;
          case "riviereVit": (u.lcRiv ||= { vit: 0, dmg: 0, actif: true }).vit += v; changerVit(u, v * u.vitBase); break;
          case "riviereDgt": (u.lcRiv ||= { vit: 0, dmg: 0, actif: true }).dmg += v; break;
          case "defUlt": u.lcMoi = (u.lcMoi || 0) + v; break;
          case "flammes": u.lcFlammes = (u.lcFlammes || 0) + v; u.lcFlammesCd = 0; break;
          case "dmgParDef": u.dmg += Math.min(e.plafondV ?? Infinity, Math.floor((u.df + 1e-9) / 100) * v); break;
          case "cdDeuxFaibles": u.lcCosmos = (u.lcCosmos || 0) + v; break;
          case "cdMemeVoie2": this.g.lcBloom = Math.max(this.g.lcBloom || 0, v); break;
          case "energieRupture": u.lcMontage = (u.lcMontage || 0) + v; break;
          case "energieDefReduite": u.lcTuto = (u.lcTuto || 0) + v; break;
          case "inaccessible": u.lcInacc = { v: ((u.lcInacc && u.lcInacc.v) || 0) + v, actif: false, servi: false }; break;
          case "dormir": u.lcDormir = (u.lcDormir || 0) + v; u.lcDormirCd = 0; break;
          case "etoiles": u.lcEtoiles = (u.lcEtoiles || 0) + v; break;
          case "etoilesIgn": u.lcEtoilesIgn = Math.max(u.lcEtoilesIgn || 0, v); this.g.lcEtoilesIgn = true; break;
          case "texture": u.lcTexture = (u.lcTexture || 0) + v; u.lcTextureCd = 0; break;
          case "textureReduc": u.lcTextureReduc = (u.lcTextureReduc || 0) + v; break;
          case "dotApresUlt": u.lcSolitaire = (u.lcSolitaire || 0) + v; break;
          case "soinEquipeBasComp": u.lcChaleur = (u.lcChaleur || 0) + v; break;
          case "soinBasique": u.lcReel = (u.lcReel || 0) + v; break;
          case "soinsUlt": u.lcPostOp = (u.lcPostOp || 0) + v; break;
          case "dissipeBonusCrit": u.lcTenebres = (u.lcTenebres || 0) + v; break;
          case "tempsAdd": u.lcTemps = (u.lcTemps || 0) + v; u.lcTempsRec = 0; break;
          // Sets à condition suivie en combat (relus le 2026-11-30).
          case "pcDebut": this.g.pcDebut = (this.g.pcDebut || 0) + v; break;
          case "soinDebutTourPvBas": u.lc106Soin = (u.lc106Soin || 0) + v; break;
          case "energieDebutTourPvBas": u.lc106Energie = (u.lc106Energie || 0) + v; break;
          case "energieRuptureFaite": u.lcEnergieRupt = (u.lcEnergieRupt || 0) + v; break;
          case "brkFeu": u.lcKalpagni = (u.lcKalpagni || 0) + v; break;
          case "crPremiereAttaque": if (u.cd >= 1.2 - 1e-9) u.lcDiff = { v, servi: false }; break;
          case "arcadie": u.lcArcadie = true; break;
          case "tengoku": u.lcTengoku = (u.lcTengoku || 0) + v; break;
          case "ancrage": if (this.allies.some((x) => x !== u && COMPAGNONS.has(x.name))) u.cd += v; break;
          case "bruineCd": u.lcBruine = (u.lcBruine || 0) + v; break;
          case "bruineVit": u.lcBruineVit = (u.lcBruineVit || 0) + v; break;
          case "cdApresUlt": u.lcCdUlt = (u.lcCdUlt || 0) + v; break;
          case "atkCumulAttaque": u.lcBoxe = (u.lcBoxe || 0) + v; u.lcBoxeN = 0; break;
          case "dmgApresUlt": u.lcForge = (u.lcForge || 0) + v; break;
          case "japper": u.lcJapper = (u.lcJapper || 0) + v; u.lcJapperN = 1; break; // 1 cumul en entrant en combat
          case "duran": u.lcDuran = (u.lcDuran || 0) + v; u.lcDuranN = 0; break;
          case "duranCd": u.lcDuranCd = (u.lcDuranCd || 0) + v; u.lcDuranN = u.lcDuranN || 0; break;
          case "amphoreus": this.g.lcAmphoreus = { src: u, v: Math.max(v, (this.g.lcAmphoreus && this.g.lcAmphoreus.v) || 0), actif: false }; break;
          case "atkNormale": u.lcAtkNormale = (u.lcAtkNormale || 0) + v; break; // Hérétique vorace 4p (MRelic_134_Sub) : posé avant l'ATQ normale, 2 tours
          case "encasAtk": u.lcEncas = { atk: v, ign: (u.lcEncas && u.lcEncas.ign) || 0 }; u.buffs.lcBoisson = 3; break; // Boisson glacée dès le début du combat
          case "boissonIgn": u.lcEncas = { atk: (u.lcEncas && u.lcEncas.atk) || 0, ign: v }; break;
          case "melodieCd": u.lcMelodie = { cd: v, avance: (u.lcMelodie && u.lcMelodie.avance) || 0 }; this.g.lcMelodie = true; break;
          case "melodieAvance": u.lcMelodie = { cd: (u.lcMelodie && u.lcMelodie.cd) || 0, avance: v }; break;
          case "atkApresFua": u.lcEpicentre = (u.lcEpicentre || 0) + v; break;
          case "dmgUltApresFua": u.lcVaillance = (u.lcVaillance || 0) + v; break;
          case "dmgSkillApresUlt": u.lcErudit = (u.lcErudit || 0) + v; break;
          case "crParPertePv": u.lcLongevite = (u.lcLongevite || 0) + v; u.lcLongeviteN = 0; break;
          case "atkCumulFua": u.lcDuc = (u.lcDuc || 0) + v; u.lcDucN = 0; break;
          case "panacheComp": u.lcPanComp = (u.lcPanComp || 0) + v; break; // Au premier écho d'Aha (Equip47, MEquip_23065_Main)
          case "panacheUltSoi": u.lcPanUlt = (u.lcPanUlt || 0) + v; u.lcPanUltN = 0; break; // Terrain de jeu universel (Equip42, MEquip_23057_Main)
          case "aide": u.lcAide = (u.lcAide || 0) + v; u.lcAideN = 0; break;
          default: break;
        }
      }
    });
    // Prête à éclore : les persos qui partagent leur Voie avec un autre allié, DGT CRIT + (non cumulable).
    if (this.g.lcBloom) for (const x of this.allies) if (x.voie && this.allies.some((y) => y !== x && y.voie === x.voie)) x.cd += this.g.lcBloom;
    for (const x of this.allies) x.lcActif = Object.keys(x).some((k) => k.startsWith("lc") && x[k]);
    if (this.g.pcDebut) this.sp = Math.min(this.spMax || 5, this.sp + this.g.pcDebut); // Passant du nuage errant
  }

  /** Un effet « générique » (stat ou bonus de DGT par type de capacité) sur une unité. */
  effetGenerique(x, t, v) {
    switch (t) {
      case "cd": x.cd += v; break;
      case "cr": x.cr += v; break;
      case "dmg": x.dmg += v; break;
      case "heal": x.healB += v; break;
      case "atkPct": x.atk += x.batk * v; break;
      case "hpPct": { const d = x.bhp * v; x.max += d; x.hp += d; break; }
      case "defPct": x.df += x.bdef * v; break;
      case "spdPct": changerVit(x, x.vitBase * v); break;
      case "brkPct": x.brk += v; break;
      case "errPct": x.err += v; break;
      case "ehr": x.ehr += v; break;
      case "elation": x.elation += v; break;
      case "defIgn": x.defIgn = (x.defIgn || 0) + v; break;
      case "resPen": x.resPen = (x.resPen || 0) + v; break;
      case "vuln": this.g.vulnGen = (this.g.vulnGen || 0) + v; break;
      case "defIgnUlt": case "defIgnSkill": case "defIgnBasic": case "defIgnFua": case "defIgnDot": case "defIgnElation": case "defIgnRupture": {
        const k = { defIgnUlt: "ult", defIgnSkill: "skill", defIgnBasic: "basic", defIgnFua: "fua", defIgnDot: "dot", defIgnElation: "elation", defIgnRupture: "rupture" }[t];
        x.defIgnKind = x.defIgnKind || {};
        x.defIgnKind[k] = (x.defIgnKind[k] || 0) + v;
        break;
      }
      case "dmgUlt": case "dmgSkill": case "dmgBasic": case "dmgFua": case "dmgDot": case "dmgElation": case "dmgRupture": {
        const k = { dmgUlt: "ult", dmgSkill: "skill", dmgBasic: "basic", dmgFua: "fua", dmgDot: "dot", dmgElation: "elation", dmgRupture: "rupture" }[t];
        x.dmgKind = x.dmgKind || {};
        x.dmgKind[k] = (x.dmgKind[k] || 0) + v;
        break;
      }
      default: break;
    }
  }

  /**
   * « Ce pourquoi chantent les océans » (23047, MEquip_23047_Sub2) : +5 % de DoT subis par malus du porteur sur la cible, 6 au plus ;
   * l'Envoûtement lui-même est un malus du porteur. Une cible sans malus du porteur n'est pas envoûtée.
   */
  envoutement(cible) {
    const { src, v } = this.g.lcEnvout;
    let n = 0;
    const suf = cible && typeof cible === "object" ? `#${cible.id}` : `:${cible}`;
    for (const k in this.dots) if (this.dots[k] && this.dots[k].src === src && k.endsWith(suf)) n += 1;
    if (src.name === "hysilens") n += (this.g.hysVuln > 0 ? 1 : 0) + (this.g.hysZone > 0 ? 1 : 0);
    return n ? (v / 6) * Math.min(6, n + 1) : 0;
  }

  /** Après l'ultime d'un allié : effets de cône déclenchés par l'ultime. */
  /** Cérydra, trace « Vidi » : +1 charge au premier ultime du décoré (une fois par combat, si la limite de 8 n'est pas atteinte). */
  vidi(a) {
    const ce = this.g.deco === a.name ? this.get("cerydra") : null;
    if (ce && T(ce, 2) && !ce.vidiFait && ce.charge < 8) { ce.vidiFait = true; cerCharge(this, ce, 1); }
  }

  apresUlt(a) {
    ellenAllie(this, a);
    if (a.lcMelodie) { // D'une même lueur (MEquip_23067) : tous les alliés avancent de 24 %, DGT CRIT de tous pendant 4 tours du porteur
      for (const x of avecMnemesprits(this)) fwd(this, x, a.lcMelodie.avance);
      a.buffs.lcMelodie = 4;
    }
    if (!a.mem) this.vidi(a);
    glutCompetence(this, a);
    if (this.enc && this.enc.panacheUlt && !a.mem) gainPanache(this, this.enc.panacheUlt); // bénédiction de l'étage
    if (this.buff === "chute" && !a.mem) gainPanache(this, 10); // Chute de la cité des démons : +10 Panache par ultime
    if (this.enc && this.enc.roi === "joie" && !a.mem && !a.joieRoi) { a.joieRoi = true; gainPanache(this, 30); } // Joie suprême (1 fois par perso)
    if (this.enc && this.enc.pa && !a.mem) paUltAllie(this, a);
    if (a.lcSoinUlt) this.heal(a, a.max * a.lcSoinUlt); // Défense
    if (a.lcSolitaire) a.buffs.lcSolitaire = 2; // Guérison solitaire : DoT +x % 2 tours
    a.lcMoiCibles = null; // C'est moi ! : un nouvel ultime, de nouvelles cibles
    if (a.lcCdUlt) a.buffs.lcCdUlt = 2; // Chasseur de la forêt glaciaire
    if (a.lcAide && a.lcAideN >= 2) {
      a.lcAideN = 0; // Capitaine : ultime avec 2 cumuls → ATQ + x % 1 tour
      a.buffs.lcAide = 1;
    }
    if (a.lcForge) a.lcForgeArme = true; // Lave de Forgefeu : l'attaque suivante
    if (a.lcErudit) a.lcEruditArme = true; // Érudit : la compétence suivante
    if (a.lcJapper) a.lcJapperN = Math.max(0, a.lcJapperN - 1); // Japper Soie : −1 cumul après l'ultime
    if (a.lcAvUlt > 0) fwd(this, a, a.lcAvUlt); // Aigle de la frontière du crépuscule 4p
    if (a.lcPsm) a.buffs.psm = a.lcPsmTours;
    if (a.lcPcUlt && (a.brk || 0) >= a.lcPcUlt - 1e-9) this.gagnePC(); // MEquip_23019_Main
    if (a.lcDanse) for (const x of avecMnemesprits(this)) fwd(this, x, a.lcDanse);
    if (a.lcVitUlt) for (const x of this.allies) fwd(this, x, a.lcVitUlt / (x.spd + a.lcVitUlt));
  }

  get(n) {
    // Index par nom (appelé des centaines de milliers de fois par recherche) ; reconstruit si la liste change.
    let ix = this._ixNoms;
    if (!ix || ix.n !== this.allies.length) {
      ix = this._ixNoms = { n: this.allies.length, m: new Map() };
      for (const a of this.allies) if (!ix.m.has(a.name)) ix.m.set(a.name, a);
    }
    const a = ix.m.get(n);
    return a && a.name === n ? a : null;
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
        `${this.t.toFixed(0).padStart(6)} AV | P${this.phase} ${((this.pool / this.H) * 100).toFixed(1).padStart(5)}% | bulle ${this.bubble.toFixed(1).padStart(5)}% | rob ${this.tough.toFixed(0).padStart(5)} | ${m}${this.pvBarre()}`
      );
    }
  }

  /** Journal du mode « rencontre » : barre de PV en cours (par phase, comme à l'écran) du boss ou des élites présents. */
  pvBarre() {
    const l = this.enc && this.enc.champ ? this.enc.champ.filter((e) => e.alive && (e.elite || e.bossData)) : [];
    return l.length ? ` [${l.map((e) => `${e.nom} ph${e.phase || 1} ${((e.hp / e.max) * 100).toFixed(1)}%`).join(" ; ")}]` : "";
  }

  /* ----------------------- PV, surcharge, soins ----------------------- */

  /** Alliés et mnémesprits ciblables (AllTeamMember du jeu), sauf Aile du néant (« - CasterServant »). */
  equipe() {
    return [...this.allies.filter((x) => x.alive !== false), ...(this.extra || []).filter((x) => x !== this.nw && x.alive && x.max > 0 && (x.name === "mem" || x.ciblable))];
  }

  /** Castorice, talent (Passive02_OnListenHPChange, posé sur AllLightTeamWithAllLightTeamUnselectable) : +1 cumul par perte de PV, celles d'Aile du néant comprises. */
  cumulCastorice() {
    this.g.talent = Math.min(3, (this.g.talent || 0) + 1);
    this.g.talentT = 3;
  }

  /** Castorice, talent (MAvatar_Castorice_00_Passive, OnListenHPChange) : tout PV perdu par l'équipe, mnémesprits compris, donne de la Nouvelle pousse. */
  pousse(real) {
    this.cumulCastorice();
    if (!this.has("castorice")) return;
    if (this.nw) this.nw.hp = Math.min(NW_MAX, this.nw.hp + real);
    else this.g.newbud = Math.min(nwPlafond(this), this.g.newbud + real);
  }

  lose(a, amt, consume = false) {
    // Le Marteau et l'Enclume (Arbitrage, bénédiction du Roi) : après un bouclier ou un soin d'un allié,
    // DGT subis −25 % et PÉN de RÉS +20 % pendant 2 tours. Bouclier détecté quand il a grossi depuis le dernier coup.
    if (this.enc && this.enc.roi === "marteau" && !consume) {
      if ((a.shield || 0) > (a.shVu || 0) + 1e-6) a.buffs.marteau = 2;
      if ((a.buffs.marteau || 0) > 0) amt *= 0.75;
      a.shVu = Math.max(0, (a.shield || 0) - amt);
    }
    if (a.name === "mem" || a.ciblable) {
      const ab = consume ? 0 : Math.min(a.shield || 0, amt);
      a.shield = (a.shield || 0) - ab;
      // Guide de la putréfaction : la Surcharge (NegativeBlood_Controller) est posée sur AllLightTeam, mnémesprits compris : PV bloqués à 1, le reste s'accumule.
      const surcharge = this.enc && this.enc.guide && a !== this.nw;
      const real = Math.min(surcharge ? Math.max(0, a.hp - 1) : a.hp, amt - ab);
      a.hp -= real;
      if (surcharge && !consume && amt - ab > real) a.over = (a.over || 0) + amt - ab - real;
      if (real > 0 && a !== this.nw && this.has("castorice")) this.pousse(real);
      if (real > 0 && this.enc) polluxPerte(this, a, real);
      if (real > 0 && !this.frag && !this.broken) this.bubble = Math.min(100, this.bubble + ((0.2 * real) / a.max) * 100);
      if (a.hp <= 0) (a.disparition ? a.disparition(this) : memDisparait(this));
      if (real > 0) luoAuto(this);
      return;
    }
    if (a.name === "yanqing" && !consume && amt > 0 && (a.buffs.osmose || 0) > 0) {
      a.buffs.osmose = 0;
      a.aggroMult = 1;
    }
    // Matrice de prémonition (Fu Xuan) : 65 % des DGT subis par un coéquipier lui sont transférés.
    const fx = this.g.matrice > 0 && !consume ? this.get("fuxuan") : null;
    if (fx && fx !== a && fx.alive && !a.mem && !this.transfertEnCours) {
      const part = amt * PJ(fx, "comp.valeur2", 0.65);
      amt -= part;
      this.transfertEnCours = true;
      this.lose(fx, part);
      this.transfertEnCours = false;
    }
    const pe = !consume && !a.mem ? this.get("perle") : null;
    if (pe && amt > 0 && cbTotal(pe) > 0) {
      // Perle : 1 Banger absolu = 200 de Répulsion, qui bloque 60 % des DGT subis.
      const bloque = Math.min(PJ(pe, "talent.valeur", 0.6) * amt, PJ(pe, "talent.repulsion", 200) * cbTotal(pe));
      consommerCB(pe, bloque / PJ(pe, "talent.repulsion", 200));
      amt -= bloque;
    }
    const sh = a.shield || 0;
    if (!consume && sh > 0) {
      const ab = Math.min(sh, amt);
      a.shield = sh - ab;
      amt -= ab;
    }
    // Mode rencontre : un allié peut tomber à terre (sauf Aile du néant / Cocon lunaire, ci-dessous).
    const fatal = this.enc && !this.enc.guide && !a.mem && !consume && amt >= a.hp && !(this.nw && a !== this.nw); // Guide : Surcharge, PV négatifs
    const real = fatal ? a.hp : Math.min(amt, a.hp - 1);
    a.hp -= real;
    if (real > 0 && this.enc) polluxPerte(this, a, real);
    if (fatal) this.coupFatal(a);
    // Aile du néant, « Enveloppe du Cocon lunaire » : tant qu'il est là, les alliés ne
    // descendent pas sous 1 PV ; l'excédent est retiré à Aile du néant à 500 %.
    if (amt > real && this.nw && a !== this.nw) {
      this.nw.hp -= 5 * (amt - real);
      if (this.nw.hp <= 0) this.nw.hp = 0;
    } else if (!consume && amt > real) a.over = this.enc && this.enc.guide ? a.over + amt - real : Math.min(a.max * (this.P.OC ?? 0.5), a.over + amt - real); // Guide : « continue de s'accumuler » (ExtraEffectConfig), aucun plancher dans les fichiers
    if (real > 0 && !a.mem && this.g.matrice > 0) this.pvPerdus = (this.pvPerdus || 0) + real; // E6 de Fu Xuan : PV perdus enregistrés tant que la Matrice est active
    if (real > 0 && !a.mem) lcPerte(this, a, real, consume);
    if (real > 0 && (a.name === "nocterna" || a.name === "nox")) {
      const nc = a.name === "nox" ? a.owner : a;
      nc.buffs.nocTalent = 3;
      nc.buffs.nocCd = Math.max(nc.buffs.nocCd || 0, 1);
      nocVest(this, nc, PJ(nc, "talent.vestiges", 2));
    }
    if (real > 0 && !a.mem && this.ica) a.blesseIca = true;
    // Hyacine E2 (texte du jeu) : les PV d'un allié diminuent → sa VIT +30 % pendant 2 tours
    const hyE2 = real > 0 && !a.mem && this.has("hyacine") ? this.get("hyacine") : null;
    if (hyE2 && E(hyE2, 2) && this.allies.includes(a)) {
      if (!((a.buffs.hyaE2 || 0) > 0)) { a.hyaE2V = PJ(hyE2, "e2.valeur", 0.3) * (a.vitBase || a.spd); changerVit(a, a.hyaE2V); }
      a.buffs.hyaE2 = PJ(hyE2, "e2.duree", 2) + 1;
    }
    if (real > 0 && a.name === "bladem" && E(a, 6) && a.courroux) bmCharge(this, a);
    if (real > 0 && a.name === "mydei") mydeiCharge(this, a, ((100 * real) / a.max) * (consume ? 1 : 1 + PJ(a, "a6.valeur2", 0.025) * Math.min(40, Math.max(0, Math.floor((a.max - 4000) / 100)))));
    if (real > 0 && a.name === "mydei" && !consume && a.vendetta && E(a, 4) && a.alive !== false && !this.mydeiSoinE4) { // E4 (texte du jeu) : en Vendetta, soigne 10 % des PV max après avoir subi une attaque
      this.mydeiSoinE4 = true;
      this.heal(a, PJ(a, "e4.soin", 0.1) * a.max);
      this.mydeiSoinE4 = false;
    }
    if (real > 0 && a.name === "blade") {
      a.perdu = Math.min(0.9 * a.max, (a.perdu || 0) + real);
      bladeCharge(this, a);
      if (E(a, 4) && (a.e4N || 0) < PJ(a, "e4.cumuls", 2) && (a.hp - a.over) / a.max <= 0.5) { // E4, texte du jeu : PV ≤ 50 % → PV max +20 %, 2 cumuls (sans durée dans le texte : permanent)
        a.maxBase ||= a.max;
        a.e4N = (a.e4N || 0) + 1;
        const d = PJ(a, "e4.valeur", 0.2) * a.maxBase;
        a.max += d;
        a.hp += d;
      }
    }
    if (real > 0 && !a.mem && this.has("jingliu")) {
      const jl = this.get("jingliu");
      if (jl.migration && jl.renforce) jl.lune = Math.min(5, (jl.lune || 0) + 1);
      if (jl.renforce && ++jl.pertes >= 20) {
        jl.pertes = 0;
        jlSyz(this, jl, 1);
      }
    }
    if (real > 0 && this.fuyuan && !this.fuyuanUrg) {
      const l = this.fuyuan.owner;
      if (T(l, 3) && !(l.cdUrg > 0) && this.allies.some((x) => (x.hp - x.over) / x.max <= 0.6)) { // trace « Écho des cendres »
        l.cdUrg = 2;
        this.fuyuanUrg = true;
        fuyuanAttaque(this, l);
        this.fuyuanUrg = false;
      }
    }
    // Fu Xuan : à ≤ 50 % PV, récupère 90 % de ses PV manquants (charges).
    if (a.name === "fuxuan" && a.soins > 0 && a.hp <= 0.5 * a.max) {
      a.soins -= 1;
      this.heal(a, PJ(a, "talent.valeur2", 0.9) * (a.max - a.hp));
    }
    // Bailu : Revigoration — un allié touché récupère 5,4 % des PV max de Bailu + 144 (3 fois).
    if (!consume && real > 0 && a.revig > 0 && a.revigN > 0) {
      const bl = this.get("bailu");
      if (bl) {
        a.revigN -= 1;
        this.heal(a, (bl.max * PJ(bl, "talent.valeur3", nv(bl, 0.054, "Talent")) + PJ(bl, "talent.valeur4", nv(bl, 144, "Talent"))) * (1 + bl.healB));
      }
    }
    if (real > 0) {
      if (a.name === "castorice") torcheCastorice(a);
      // texte du jeu (talent de Castorice) : +20 % de DGT par perte de PV d'un allié, 3 cumuls max, 3 tours (décompté à la fin de chaque tour de Castorice, tourAllie).
      this.g.talent = Math.min(3, (this.g.talent || 0) + 1);
      this.g.talentT = 3;
      if (!this.frag && !this.broken) this.bubble = Math.min(100, this.bubble + (0.2 * real) / a.max * 100);
      if (this.has("castorice")) {
        if (this.nw) this.nw.hp = Math.min(NW_MAX, this.nw.hp + real);
        else this.g.newbud = Math.min(nwPlafond(this), this.g.newbud + real);
      }
      luoAuto(this); // après le gain d'Aile du néant, qui peut elle-même être la cible la plus basse
    }
  }

  heal(a, amt) {
    if (this.enc && this.enc.roi === "marteau" && amt > 0 && this.acteur && this.acteur !== a && a.buffs) a.buffs.marteau = 2;
    if (this.enc && this.enc.pa && this.enc.pa.soins) amt *= 1 - this.enc.pa.soins; // Anéantissement
    if (E(this.get("castorice"), 4)) amt *= 1.2; // Castorice E4 : soins reçus +20 %
    if (a.name === "bladem" && a.courroux && T(a, 2)) amt *= 1.5; // trace « Âme par mille fois reforgée »
    if (a.name === "blade" && T(a, 2) && amt > 0) { // trace « Morts sans fin »
      amt *= 1.2;
      a.perdu = (a.perdu || 0) + 0.25 * amt;
    }
    if (this.acteur && this.acteur.lcTemps && amt > 0) this.acteur.lcTempsRec += amt; // Le temps n'attend personne
    // Valkyrie du soleil et de la foudre : le porteur (ou son mnémesprit) soigne un autre allié → Bruine 2 tours.
    const soigneur = this.acteur && (this.acteur.mem && this.acteur.owner ? this.acteur.owner : this.acteur);
    if (soigneur && a.lcAide && a !== soigneur && amt > 0 && a.lcAideT !== this.t) {
      a.lcAideT = this.t; // Capitaine des mers déchaînées : cible d'une capacité alliée → 1 cumul d'Aide (2 max)
      a.lcAideN = Math.min(2, a.lcAideN + 1);
    }
    if (soigneur && soigneur.lcBruine && a !== soigneur && amt > 0 && soigneur.lcBruineT !== this.t) {
      soigneur.lcBruineT = this.t;
      soigneur.buffs.lcBruine = 2;
      this.g.lcBruineActif = true;
      lcBruineVit(this, soigneur);
    }
    // Le Dahlia, trace « Encore des obsèques » (texte du jeu) : un coéquipier la soigne → l'effet de Rupture est réactivé 3 tours, 1 fois par tour
    if (a.name === "dahlia" && T(a, 1) && amt > 0 && soigneur && soigneur !== a && a.dahA2T !== this.t) {
      a.dahA2T = this.t;
      for (const x of this.allies) if (x !== a) x.buffs.dahBrk = PJ(a, "a2.duree2", 3);
    }
    if (a.name === "aion" && T(a, 2) && amt > 0 && !a.soinSouh && this.acteur && this.acteur !== a) {
      a.soinSouh = true; // trace : soin d'un coéquipier → +1 Souhaissence (1 fois par ultime)
      a.souh = Math.min(10, a.souh + 1);
    }
    if (amt > 0 && this.has("robinest")) reSoin(this, a, soigneur);
    if (amt > 0 && a.cocon) { a.cocon = null; this.say(`${a.name} : Cocon lunaire dissipé`); }
    if (a.over > 0) {
      const c = Math.min(a.over, amt);
      a.over -= c;
      amt -= c;
    }
    const recu = amt; // valeur du soin, excédent compris
    const h = Math.max(0, Math.min(amt, siphonPlafond(a) - a.hp));
    a.hp += h;
    if (h > 0 && a.name === "castorice") torcheCastorice(a);
    if (h > 0 && a.rally && a.hp / a.max >= a.rally.r - 1e-9) { a.renouveau = a.rally.ren; a.rally = null; }
    if (h > 0 && a.name === "mydei" && E(a, 2) && !a.sansCharge) { // E2 (texte du jeu) : 40 % des soins reçus convertis en charge, 40 points au plus par action
      const conv = Math.min(PJ(a, "e2.valeur", 0.4) * ((100 * h) / a.max), PJ(a, "e2.max", 40) - (a.e2Conv || 0));
      if (conv > 0) { a.e2Conv = (a.e2Conv || 0) + conv; mydeiCharge(this, a, conv); }
    }
    const cas = recu > 0 && a !== this.nw ? this.get("castorice") : null;
    if (cas && T(cas, 1)) {
      // Trace « Marée noire confinée » (MAvatar_Castorice_00_PointB1_HealTaxesListen) : 100 % de la valeur du soin, 12 % du maximum de
      // Nouvelle pousse au plus par allié ; le total de chacun est remis à zéro après chaque capacité (compétence ou capacité insérée).
      const cle = `${this.nActions || 0}|${this.attacks}`;
      if (a.pousseCle !== cle) { a.pousseCle = cle; a.pousseSoin = 0; }
      const conv = Math.max(0, Math.min(recu * PJ(cas, "a2.valeur", 1), PJ(cas, "a2.valeur2", 0.12) * NW_MAX - a.pousseSoin));
      a.pousseSoin += conv;
      if (this.nw) this.nw.hp = Math.min(NW_MAX, this.nw.hp + conv);
      else this.g.newbud = Math.min(nwPlafond(this), this.g.newbud + conv);
    }
  }

  gain(a, x) {
    // Phaénon, A4 « Feu interne » (SkillTree02, OnSPChange → Phainon_00_Passive_ChargeEnergyToGainSP) : l'énergie régénérée par une capacité
    // d'un coéquipier lui donne 1 Flamme divine (une fois par capacité), même s'il n'a pas de barre d'énergie.
    if (a.energy === null && a.name === "phainon" && x > 0 && !a.khaslana && T(a, 2) && this.acteur && this.acteur !== a && this.allies.includes(this.acteur)) {
      const cle = `${this.nActions || 0}|${this.acteur.name}`;
      if (a.feuEnergieCle !== cle) { a.feuEnergieCle = cle; phFlammes(this, a, 1); }
    }
    if (a.energy === null) return;
    let e = x * (1 + (a.err || 0) + (a.name === "yanqing" && E(a, 2) && (a.buffs.osmose || 0) > 0 ? PJ(a, "e2.valeur", 0.1) : 0)); // Yanqing E2 : +10 % de régénération sous Osmose
    // Diminution (Arbitrage) : régénération d'énergie réduite hors de son tour pendant 2 tours.
    if (this.enc && this.enc.pa && this.enc.pa.diminution && (a.buffs.diminution || 0) > 0 && this.acteur !== a) e *= 1 - this.enc.pa.diminution;
    if (a.name === "evanescia" && !a.miroir) {
      evaEnergie(this, a, e, true); // énergie régénérée → autant de Banger absolu
      return;
    }
    const avant = a.energy;
    a.energy += e;
    // Yukong E2 « Commandement céleste » (AvatarRankConfig 120702 [5]) : l'énergie d'un allié atteint sa limite → Yukong +5 énergie (1 fois par allié, remis à zéro à son ultime)
    if (a.ecost && !a.mem && a.name !== "yukong" && avant < a.ecost && a.energy >= a.ecost && this.has("yukong")) {
      const yk = this.get("yukong");
      if (yk && E(yk, 2) && !(yk.e2Allies && yk.e2Allies.has(a.name))) {
        (yk.e2Allies ||= new Set()).add(a.name);
        this.gain(yk, PJ(yk, "e2.valeur", 5));
      }
    }
    if (this.memU) memCharge(this, e / 1000); // Mem : +1 % de charge par 10 énergie régénérée
  }

  /* ------------------------------ dégâts ------------------------------ */

  nweak() {
    return (this.arms.L.br ? 2 : 0) + (this.arms.R.br ? 2 : 0);
  }

  hasWeak(target, elem) {
    if (target === "boss" && elem === "fire" && this.g.feuFaible > 0) return true;
    if (elem === "phys" && this.g.tombeau) return true; // Tombeau de fer (Khaslana) : Faiblesse physique à tous
    if (this.g.toutesFaiblesses) return true; // Louve d'argent Niv. 999 E6
    if (this.g.sublime > 0) return true; // Sublimation (Anaxa) : toutes les Faiblesses
    if (this.enc) { const e = this.enc.slot(target); if (e && e.implants && e.implants[elem] > 0) return true; }
    else if (this.g.implant && this.g.implant[target] && this.g.implant[target][elem] > 0) return true;
    if (elem === "quantum" && this.g.archerE2 > 0) return true; // Archer E2 : Faiblesse quantique
    if (this.enc) { const e = this.enc.slot(target); return !!(e && e.faibles.has(elem)); }
    if (target === "boss") return ["L", "R"].some((k) => this.arms[k].br && ARM_W[k].has(elem));
    return ARM_W[target].has(elem);
  }

  /**
   * targets : liste de [cible, multiplicateur relatif, robustesse], cible ∈ boss | L | R.
   */
  /**
   * Corrosion (MMonster_AML_Minion02_01_RallyHP_V2) : en attaquant, un allié récupère, par cible touchée, 20 % de l'écart entre ses PV et ses PV
   * corrodés ; quand tout est récupéré (soins compris), Renouveau : DGT +50 % pendant sa prochaine attaque. Voir corroder() et heal().
   */
  hit(a, base, elem, targets, o = {}) {
    const bt = this.enc && this.enc.idole && this.enc.idole.idole.boost;
    if (bt && !this.enAha && (auteurDe(a) === bt.allie) !== idoleTerrain(this.enc)) {
      // Battle Boost : une riposte ou un suivi part sur le terrain de son auteur (SwitchInField), pas sur celui de l'unité qui joue.
      const ac = this.acteur, cible = this.enc.cible;
      this.acteur = a; this.enc.cible = null;
      const v = this.enc.vivants(), n = new Set(targets.map((x) => x[0])).size;
      const vus = new Map();
      const cib = targets.map((x) => { if (typeof x[0] === "string") return x; if (!vus.has(x[0])) vus.set(x[0], v[vus.size]); return [vus.get(x[0]), ...x.slice(1)]; }).filter((x) => x[0]);
      const res = v.length ? this.hit(a, base, elem, cib.length ? cib : n ? [["boss", ...targets[0].slice(1)]] : targets, o) : 0;
      this.acteur = ac; this.enc.cible = cible && cible.alive ? cible : null;
      return res;
    }
    // Numéro de la capacité en cours pour le verrou du talent d'Achéron (RuondDeBuffCD) : une Rupture pendant le coup et un malus posé après comptent ensemble.
    const avant = this.capaEnCours;
    if (o.attack !== false && !o.dot && o.kind !== "dot") this.capaEnCours = this.attacks + 1;
    if (!o.dot && o.kind !== "dot") bulleVide(this, a, targets);
    const res = this.hitCorr(a, base, elem, targets, o);
    this.capaEnCours = avant;
    return res;
  }

  hitCorr(a, base, elem, targets, o = {}) {
    if (!this.corrosion || !a || o.dot || o.kind === "dot") return this.hit0(a, base, elem, targets, o);
    const attaque = o.attack !== false;
    if (attaque) { a.renActif = a.renouveau || 0; a.renouveau = 0; }
    const n = attaque && a.rally ? (targets.length >= 3 ? this.enc.vivants().length : new Set(targets.map((x) => this.enc.slot(x[0])).filter(Boolean)).size || 1) : 0;
    const r = this.hit0(a, base, elem, targets, a.renActif ? { ...o, dmg_bonus: (o.dmg_bonus || 0) + a.renActif } : o);
    if (n && a.rally && a.alive !== false) this.heal(a, Math.min(1, n * a.rally.soin) * Math.max(0, a.rally.r - a.hp / a.max) * a.max);
    return r;
  }

  /** Un coup ennemi porteur de Corrosion vient de faire passer les PV de la part « avant » à la part actuelle. */
  corroder(a, avant, q) {
    const apres = a.hp / a.max;
    if (!(apres < avant) || a.hp <= 0) return;
    this.corrosion = true;
    a.rally = { r: a.rally ? a.rally.r + (1 - q[0]) * (apres - avant) : q[0] * avant + (1 - q[0]) * apres, soin: q[1], ren: q[3] };
  }

  hit0(a, base, elem, targets, o = {}) {
    if (this.enc && o.attack !== false && !o.dot && o.kind !== "dot") {
      // Nouvelle capacité → les renforts sont entrés. Les coups suivants de la même capacité (rebonds) ne les touchent pas.
      const cle = `${a.name}|${o.kind || ""}|${this.nActions || 0}`;
      if (this.enc.aFrais && this.enc.cleCapacite !== cle) this.enc.arrivees();
      this.enc.cleCapacite = cle;
    }
    const cleT = this.enc && !o.dot && o.kind !== "dot" ? `${a.name}|${o.kind || ""}|${this.nActions || 0}` : null;
    if (cleT && o.attack !== false && this.touchesCle !== cleT) { this.touches = new Set(); this.touchesCle = cleT; }
    o = { ...o };
    const oInit = { ...o }; // options d'origine (Coup de main de Cérydra : la copie repart des mêmes options)
    if (this.enc && targets.length === 1 && !this.enc.slot(targets[0][0])) {
      // Cible unique vers un emplacement vide (rebond ou cible aléatoire « L » / « R » avec 1 ou 2
      // ennemis) : le coup part sur un ennemi présent au lieu d'être perdu.
      const v = this.enc.vivants();
      if (v.length) targets = [[this.choice(v), targets[0][1], targets[0][2]]];
    }
    if (this.enc && o.reparti) {
      // DGT « répartis de manière équitable entre tous les ennemis » : le total est partagé entre les
      // ennemis présents (le modèle à 3 emplacements perdait 1/3 ou 2/3 avec 1 ou 2 ennemis).
      const n = targets.filter(([t]) => this.enc.slot(t)).length;
      if (n > 0 && n < targets.length) targets = targets.map(([t, m, tg]) => [t, (m * targets.length) / n, tg]);
    }
    if (this.enc && !o.reparti && !o.adjacents && targets.length === 3 && targets.every(([t, m]) => (t === "boss" || t === "L" || t === "R") && m === targets[0][1]) && new Set(targets.map(([t]) => t)).size === 3) {
      // Jusqu'à 5 ennemis sur le terrain, dans tous les modes. Une attaque de zone (boss / L / R à
      // multiplicateurs égaux) touche tous les ennemis, pas seulement les 3 emplacements du moteur (« adjacents : true » = cible + adjacents à multiplicateurs égaux, pas une zone).
      const deja = new Set(targets.map(([t]) => this.enc.slot(t)).filter(Boolean));
      const autres = this.enc.vivants().filter((e) => !deja.has(e));
      if (autres.length) targets = [...targets, ...autres.map((e) => [e, targets[0][1], targets[0][2]])];
    }
    // Cibles touchées par l'attaque (SetDynamicValueByAttackTargetCount) : ennemis distincts, emplacements vides exclus.
    const nTouches = o.touches ? o.touches.size : (this.enc ? Math.max(1, new Set(targets.map(([t]) => this.enc.slot(t)).filter(Boolean)).size) : targets.length);
    // Attaque de zone : mêmes multiplicateurs sur boss / L / R (une attaque « cible + adjacents » a un multiplicateur principal, ou « adjacents : true »).
    const estZone = !o.adjacents && targets.length >= 3 && targets.every(([, m]) => m === targets[0][1]);
    const ela = o.elation != null; // comidégâts (Voie de l'Allégresse)
    const base0 = base;
    let augAtk = 0, plat = 0; // bonus d'ATQ : dans le jeu ils s'ajoutent (ATQ de base × (1 + Σ %) + Σ fixes), ils ne se multiplient pas entre eux
    const {
      kind = "other", ignore_weak = false, attack = true, dmg_bonus = 0, cd_bonus = 0,
      cr_bonus = 0, def_ign = 0, res_pen = 0, extra_mult = 1, dot = false,
    } = o;
    const g = this.g;
    const owner = a.mem ? a.owner : a;
    this.dernierAttaquant = a;
    if (attack && !dot) {
      if (this.has("ellen") && this.get("ellen").alive) ellenMarque(this); // Traces de morsure : posées avant l'action si aucun ennemi ne les porte
      astraAvantAttaque(this, a, kind, o);
      if (owner.lcAtkNormale && kind === "basic" && a === owner) owner.buffs.lcAtkNormale = 2;
      if (owner.lcEncas && kind === "basic" && a === owner) owner.buffs.lcEncas = 2; // Pas de service les jours de pluie : avant l'attaque
      if (owner.lcEncas && kind === "ult" && a === owner) owner.buffs.lcBoisson = 3;
    }
    // Réglages du joueur (regles-joueur.js) : multiplicateur par type de DGT, règles « après … »
    if (owner.surcharge) base *= multJoueur(owner, kind, o);
    if (attack && !dot && this.acteur === a && !this.reglesAtq) {
      const cle = `${this.nActions || 0}|${a.name}|${kind}`;
      if (a.derAtqRegle !== cle) {
        a.derAtqRegle = cle;
        this.reglesAtq = true;
        if (kind === "skill") declencherRegles(this, "apresCompetence", owner, apiRegles(this));
        for (const x of this.allies) if (x !== owner && !x.mem && x.surcharge) declencherRegles(this, "apresAttaqueAllie", x, apiRegles(this));
        this.reglesAtq = false;
      }
    }
    // Fan (Plus5AddOn_Servant : OnAfterAttack du mnémesprit) : toute attaque d'un mnémesprit compte, même l'ultime du Pionnier que Mem porte.
    if (this.enc && this.enc.cfg.fever && attack && !dot && (a.mem || this.acteur === a)) feverAttaque(this, a, kind, targets, o.touches);
    if (this.enc && this.enc.pa && attack && !dot) paAttaqueAllie(this, a);
    if (this.enc && this.enc.turb && attack && !dot && !a.mem) turbAction(this, a, kind);
    if (this.enc && this.enc.folie && attack && !dot) folieAttaqueAllie(this, a, kind);
    let cr = a.cr + cr_bonus;
    let vulnProie = 0;
    let cd = a.cd + cd_bonus;
    if (this.enc && this.enc.nik) cd += this.enc.nik.nik.cd * (((owner.mem ? owner.owner : owner) || {}).gloire || 0); // Gloire (CriticalDamageBase)
    let dmg = 1 + a.dmg + dmg_bonus;
    if (a.dmgVit) dmg += a.spd >= 160 ? 0.18 : a.spd >= 135 ? 0.12 : 0; // Glamoth : VIT du moment
    const bReg = this.allies.some((x) => x.reglesTemp && x.reglesTemp.length) ? bonusRegles(this, owner) : null;
    if (bReg) { dmg += bReg.dmg; o.def_ign2 = (o.def_ign2 || 0) + bReg.ign; }
    const rb = this.get("robin");
    // Concerto de Robin : ATQ + 22,8 % de l'ATQ de Robin + 200, pour les coups calculés sur l'ATQ.
    if (g.conc > 0 && owner.scaleAtk && owner.name !== "robin" && rb) {
      augAtk += (PJ(rb, "ult.valeur", nv(rb, 0.228, "Ultra")) * rb.atk + PJ(rb, "ult.valeur2", nv(rb, 200, "Ultra"))) / Math.max(1, owner.atk);
    }
    const ay = this.has("astrayao") && (a.mem || owner === a) ? astraBonus(this, a, owner, kind, o) : null; // Astra Yao : Arc-en-ciel, Syncope, zone
    if (ay) { if (ay.atk && owner.scaleAtk) augAtk += ay.atk / Math.max(1, owner.atk); cr += ay.cr; cd += ay.cd; dmg += ay.dmg; o.res_pen = (o.res_pen || 0) + ay.pen; }
    if (a.name === "ellen" && T(a, 1)) { // trace « Mode exploration » (PointB1 [0,64 ; 0,48])
      const nb = ellenDonneurs(this, a);
      cd += PJ(a, "a2.valeur", 0.64) * nb;
      if (nb >= 2) dmg += PJ(a, "a2.valeur2", 0.48);
    }
    // Luocha E1 : zone active → ATQ +20 % à tous les alliés.
    const lu = this.get("luocha");
    if (lu && E(lu, 1) && (lu.buffs.field || 0) > 0 && owner.scaleAtk) augAtk += (0.2 * owner.batk) / Math.max(1, owner.atk);
    // Ruan Mei E2 : ATQ +40 % contre un ennemi en Rupture.
    const rmu = this.get("ruanmei");
    if (rmu && E(rmu, 2) && this.broken && owner.scaleAtk) augAtk += (0.4 * owner.batk) / Math.max(1, owner.atk);
    if (this.memU && this.memU.alive) {
      const rmc = this.memU.owner;
      // Mem présent : DGT CRIT de tous les alliés +12 % de ses DGT CRIT + 24 %.
      cd += PJ(rmc, "memo-talent-amis.mult", nv(rmc, 0.12, "MemospriteTalent")) * this.memU.cd + PJ(rmc, "memo-talent-amis.valeur", nv(rmc, 0.24, "MemospriteTalent"));
      // E1 : +10 % de CRIT pour l'allié soutenu par Mem (et son mnémesprit).
      if (g.mem > 0 && E(rmc, 1) && owner.name === g.memCible) cr += 0.1;
    }
    if (g.robin > 0 && rb) dmg += PJ(rb, "comp.valeur", nv(rb, 0.5, "BPSkill"));
    if (g.conc > 0 && (kind === "fua" || o.commeFua) && rb && T(rb, 2)) cd += 0.25; // Robin, trace « Ornement improvisé »
    if (!this.enc && g.nerfs > 0 && (this.enc || targets.some((t) => t[0] === "boss"))) { // « Sur les nerfs » : seulement contre la cible sous le malus (le boss)
      const av = this.get("aventurine");
      cd += PJ(av, "ult.valeur", nv(av, 0.15, "Ultra"));
    }
    if (this.has("aventurine")) {
      const av = this.get("aventurine");
      if (a === av && T(av, 1)) cr += ricochet(av) - (av.ricochet0 || 0); // MAvatar_Aventurine_SkillTree01 : recalculé à chaque changement de DÉF
      if (E(av, 1) && sousMise(owner)) cd += 0.2; // E1 : DGT CRIT +20 % sous Mise renforcée
      if (E(av, 6) && a === av) dmg += Math.min(1.5, 0.5 * this.allies.filter((x) => x !== av && (x.shield || 0) > 0).length);
    }
    // Moze E2 : DGT CRIT +40 % de tous les alliés contre la Proie ; E4 : +30 % DGT après l'ultime.
    if (g.proie > 0 && E(this.get("moze"), 2)) cd += PJ(this.get("moze"), "e2.valeur", 0.4);
    if (g.proie > 0 && (kind === "fua" || o.commeFua) && T(this.get("moze"), 3)) vulnProie = PJ(this.get("moze"), "a6.valeur", 0.25); // trace « Vengeance » de Moze
    if (a.name === "moze" && (a.buffs.mozeE4 || 0) > 0) dmg += PJ(a, "e4.valeur", 0.3);
    // Jiaoqiu E1 : DGT +40 % des alliés contre une cible sous Charbons ardents.
    if (!this.enc && g.jq > 0 && E(this.get("jiaoqiu"), 1)) dmg += PJ(this.get("jiaoqiu"), "e1.valeur", 0.4);
    // Achéron E1 : CRIT +18 % contre les ennemis sous malus (Étreinte écarlate en permanence).
    if (a.name === "acheron" && E(a, 1)) cr += 0.18;
    // Himeko E2 : +15 % DGT contre un ennemi à ≤ 50 % PV.
    if (a.name === "himeko" && E(a, 2) && this.fracPV() <= 0.5) dmg += PJ(a, "e2.valeur", 0.15);
    // Seele : état renforcé (+80 % DGT, PÉN quantique +20 / 25 %), E1 CRIT +15 % sous 80 % PV.
    if (a.name === "seele") {
      if ((a.buffs.renf || 0) > 0) dmg += PJ(a, "talent.valeur", nv(a, 0.8, "Talent"));
      if (E(a, 1) && this.fracPV() <= 0.8) cr += PJ(a, "e1.valeur", 0.15);
    }
    // Archer : compétence +100 % par cumul (Connexion de circuits), Gardien DGT CRIT +120 %, E4 ultime +150 %.
    if (a.name === "archer") {
      if (kind === "skill") dmg += PJ(a, "comp.valeur", nv(a, 1, "BPSkill")) * (a.circuit || 0);
      if ((a.buffs.gardien || 0) > 0) cd += PJ(a, "a6.valeur", 1.2);
      if (kind === "ult" && E(a, 4)) dmg += PJ(a, "e4.valeur", 1.5);
    }
    // Phaénon / Khaslana : DGT CRIT +30 % (capacité d'un coéquipier), Feu interne +45 % DGT, E1 DGT CRIT +50 %.
    if (a.name === "phainon") {
      if ((a.buffs.phCd || 0) > 0) cd += nv(a, 0.3, "Talent");
      if ((a.buffs.feuInterne || 0) > 0) dmg += 0.45; // Phaénon, trace « Feu interne »
      if ((a.buffs.phE1 || 0) > 0) cd += 0.5;
      if (a.khaslana && a.lcSoleil) dmg += a.lcSoleil; // Thus Burns the Dawn, Soleil ardent
    }
    // Hanya : ultime ATQ +60 % ; talent +30 % DGT (E6 +10 %) après avoir frappé la cible sous Fardeau.
    if ((a.buffs.hanyaUlt || 0) > 0) augAtk += (PJ(this.get("hanya"), "ult.valeur", nv(this.get("hanya"), 0.6, "Ultra")) * a.batk) / Math.max(1, a.atk);
    if ((a.buffs.hanyaDgt || 0) > 0) dmg += PJ(this.get("hanya"), "talent.valeur", nv(this.get("hanya"), 0.3, "Talent")) + (E(this.get("hanya"), 6) ? PJ(this.get("hanya"), "e6.valeur", 0.1) : 0);
    if ((a.buffs.hanyaAtq || 0) > 0) augAtk += (PJ(this.get("hanya"), "a2.valeur", 0.1) * a.batk) / Math.max(1, a.atk);
    if ((a.buffs.bailuE4 || 0) > 0) dmg += PJ(this.get("bailu"), "e4.valeur", 0.1) * (a.bailuE4 || 1);
    if (a.name === "yanqing") {
      const os = (a.buffs.osmose || 0) > 0;
      if (os) { cr += PJ(a, "talent-osmose.valeur", nv(a, 0.2, "Talent")); cd += PJ(a, "talent-osmose.valeur2", nv(a, 0.3, "Talent")); }
      if ((a.buffs.yqUlt || 0) > 0) { cr += PJ(a, "ult.valeur", nv(a, 0.6, "Ultra")); if (os) cd += PJ(a, "ult.valeur2", nv(a, 0.5, "Ultra")); }
    }
    // March 7th : le Maître gagne DGT CRIT +60 % (et Rupture +36 %) après l'ATQ renforcée.
    if ((owner.buffs.marchCd || 0) > 0) cd += PJ(this.get("march"), "a6.valeur", 0.6);
    // Aglaé : cible marquée (E1 +15 % DGT subis), E2 DÉF ignorée, E6 PÉN foudre en Posture.
    if (owner.name === "aglaea") {
      if (E(owner, 6) && owner.posture) o.res_pen = (o.res_pen || 0) + 0.2;
    }
    // Clara E2 : ATQ +30 % 2 tours après l'ultime.
    if (a.name === "clara" && (a.buffs.claraE2 || 0) > 0) augAtk += (PJ(a, "e2.valeur", 0.3) * a.batk) / Math.max(1, a.atk);
    // Feixiao E6 : son ATQ de suivi compte comme DGT d'ultime.
    const commeUlt = kind === "ult" || o.commeUlt;
    if (g.bsEquipe) dmg += g.bsEquipe; // Cygne noir : +60 % de ses chances d'app. (max 72 %)
    if (this.has("bronya")) {
      const br = this.get("bronya");
      if (T(br, 3)) dmg += PJ(br, "a6.valeur", 0.1); // trace « Puissance militaire »
      if (g.bron > 0 && owner.name === g.bron_t) dmg += PJ(br, "comp.valeur", nv(br, 0.66, "BPSkill"));
      if ((owner.buffs.bronUlt || 0) > 0) { // texte du jeu : 2 tours de chaque allié
        cd += g.bronCd;
        if (owner.scaleAtk) augAtk += (PJ(br, "ult.valeur", nv(br, 0.55, "Ultra")) * owner.batk) / Math.max(1, owner.atk);
      }
    }
    if (rb) cd += PJ(rb, "talent.valeur", nv(rb, 0.2, "Talent"));
    if (g.rm > 0) dmg += PJ(rmu, "comp.valeur", nv(rmu, 0.32, "BPSkill")) + (g.rmBonus || 0);
    const sd = this.get("sunday");
    // Bonus de Sunday : posés sur la cible et sur l'invocation PRÉSENTE au lancer (AbilityTargetServantOrSummoner). Une invocation créée ensuite n'en
    // hérite pas : aucun de ses modificateurs n'a ServantInherit_ModifierContinuation, et Castorice ne copie au dragon que son propre talent (InfectModifier).
    const dimComp = !a.mem || g.sunInv === a, dimUlt = !a.mem || g.beatInv === a;
    if (g.sun > 0 && owner.name === g.sun_t && dimComp) dmg += PJ(sd, "comp.valeur", nv(sd, 0.3, "BPSkill")) + (g.sunInv || (owner.invoc && !estInvocateurMem(owner)) ? PJ(sd, "comp.valeur2", nv(sd, 0.5, "BPSkill")) : 0);
    if ((g.sunCr || 0) > 0 && owner.name === g.sun_t && dimComp) {
      cr += PJ(sd, "talent.valeur", nv(sd, 0.2, "Talent")) * (g.sunCrN || 1);
      // Sunday E6 : chaque 1 % de CRIT au-delà de 100 % donne +2 % de DGT CRIT.
      if (E(sd, 6) && cr > 1) cd += 2 * (cr - 1);
    }
    if (g.beat > 0 && owner.name === g.sun_t && dimUlt) cd += PJ(sd, "ult.valeur", nv(sd, 0.3, "Ultra")) * sd.cd + PJ(sd, "ult.valeur2", nv(sd, 0.12, "Ultra"));
    // Sunday E2 : DGT des Béatifiés +30 %.
    if (g.beat > 0 && owner.name === g.sun_t && dimUlt && E(sd, 2)) dmg += 0.3;
    // Supplice du prêtre (MRelic_121_Sub : DGT CRIT +18 % par cumul, 2 max, 2 tours) et Hymne (MEquip_23034_Sub : DGT +15 %, 3 max, 3 tours) : la cible
    // et l'invocation présente au lancer ont chacune leurs cumuls.
    if (g.sac > 0 && owner.name === g.sun_t) cd += 0.18 * (a.mem ? (g.sacInv === a ? g.sacInvN : 0) : g.sacN);
    if (g.hym > 0 && owner.name === g.sun_t) dmg += (sd.lcHymne || 0) * (a.mem ? (g.hymInv === a ? g.hymInvN : 0) : g.hymN);
    const cas = this.get("castorice");
    if (a.name === "castorice" || a.name === "netherwing") dmg += PJ(cas, "talent.valeur", nv(cas, 0.2, "Talent")) * g.talent;
    // Aile du néant invoqué : +10 % DGT à toute l'équipe pendant 3 tours (talent du mnémesprit).
    if (g.nwEquipe > 0) dmg += PJ(cas, "memo-talent-hurlement.valeur", nv(cas, 0.1, "MemospriteTalent"));
    // Feixiao : +60 % DGT 2 tours après son ATQ de suivi (talent) ; +36 % DGT CRIT
    // sur ses ATQ de suivi, ultime compris (trace « Transcendance spirituelle »).
    if (a.name === "feixiao") {
      if ((a.buffs.fxdmg || 0) > 0) dmg += PJ(a, "talent.valeur", nv(a, 0.6, "Talent"));
      if ((kind === "fua" || kind === "ult") && T(a, 2)) cd += PJ(a, "a4.valeur", 0.36);
    }
    // Tribbie : +72 % DGT par cumul après son ATQ de suivi (3 max, 3 tours).
    if (a.name === "acheron" && (a.buffs.tonnerre || 0) > 0) dmg += PJ(a, "a6.valeur", 0.3) * (a.tonnerre || 0); // trace « Âme de tonnerre »
    if (a.name === "tribbie" && T(a, 1) && (a.buffs.agneau || 0) > 0) dmg += 0.72 * (a.agneau || 0); // trace « Agneau égaré »
    // Effets de cônes et de sets (cf. appliquerEffets).
    if (owner.dmgMemo && (owner.name === "rmc" || this.nw)) dmg += owner.dmgMemo;
    if (owner.tmpDmg) dmg += owner.tmpDmg;
    if (owner.lcActif || this.g.lcMelodie || this.g.lcEtoilesIgn || this.g.lcEquipe || this.g.lcBruineActif) {
      const r = lcCondHit(this, owner, a, kind, targets, o, elem, attack);
      dmg += r.dmg;
      cr += r.cr;
      cd += r.cd;
      if (r.atk && owner.scaleAtk) augAtk += (r.atk * owner.batk) / Math.max(1, owner.atk);
      plat += r.base;
      if (r.ign) o.def_ign2 = (o.def_ign2 || 0) + r.ign;
    }
    for (const x of this.allies) if (x.lcPsm && (x.buffs.psm || 0) > 0) dmg += x.lcPsm;
    if (kind === "skill" && this.buff === "innervation") dmg += 0.3;
    if ((kind === "skill" || kind === "ult") && this.buff === "chute") dmg += 0.5; // Ombre : Chute de la cité des démons
    if ((kind === "skill" || kind === "ult") && this.buff === "fertilite") dmg += 0.3 + (owner === this.allies[0] ? 0.3 : 0); // Ombre : Terre de fertilité
    if (this.buff === "momentum" && (a.buffs.mom || 0) > 0) cd += 0.4;
    if (this.buff === "colere" && kind === "skill" && (owner.buffs.colere || 0) > 0) cd += 0.5; // Ombre : Colère alpine
    if (this.buff === "reverie" && this.extra.filter((x) => x.alive && x.mem).length >= 3) dmg += 0.6; // Ombre : Rêverie noire d'une vie passée
    if (this.buff === "esprit" && kind === "basic") dmg += 0.5; // Ombre : Bataille de l'esprit
    if (this.buff === "pret" && elem === "phys") dmg += 0.5; // Ombre : Prêt au combat
    let vulnEla = 0;
    if (this.elation && this.elation.length) {
      o.crAvant = cr;
      o.elem = elem;
      const r = modsAllegresse(this, a, owner, kind, o);
      cr += r.cr;
      cd += r.cd;
      o.res_pen = (o.res_pen || 0) + r.pen;
      o.def_ign2 = (o.def_ign2 || 0) + r.ign;
      vulnEla = r.vuln;
    }
    if (o.pur) {
      dmg = 1;
      cr = 0;
    }
    cr = Math.min(cr, 1);
    const tb = this.get("tribbie");
    // PÉN de RÉS : celle de l'équipe ici ; celle de `o.res_pen` (option du coup + bonus ajoutés
    // plus bas par les kits) est ajoutée juste avant le calcul (cf. « pen += o.res_pen »).
    let pen = this.penEquipe(elem, owner !== this.ahaRire) + (this.enc && this.enc.roi === "marteau" && (owner.buffs.marteau || 0) > 0 ? 0.2 : 0)
      + ((owner.buffs.glutPen || 0) > 0 ? owner.glutPenV : 0) // Grande main du destin
      + (this.enc && this.enc.roi === "nettoyage" && kind === "basic" ? 0.6 : 0) // Place au nettoyage (saison 12)
      + (this.enc && this.enc.roi === "serment" && owner === this.allies[0] && (kind === "skill" || kind === "ult") ? 0.5 : 0); // Serment du navigateur (saison 10) : PÉN de RÉS +50 % (compétence, ultime) du perso en position 1
    if (this.buff === "genie" && (elem === "wind" || elem === "light")) pen += 0.4;
    if (this.buff === "pret" && elem === "phys") pen += 0.2; // Ombre : Prêt au combat (RÉS physique −20 %)
    if (this.buff === "souplesse" && kind === "elation") pen += 0.15; // Ombre : La souplesse vainc la fermeté
    // Ombre : Génie littéraire (RÉS vent / foudre −40 %)
    if (a.name === "yanqing" && E(a, 4) && a.hp >= 0.8 * a.max) pen += PJ(a, "e4.valeur", 0.12);
    if (owner.name === "castorice" && E(owner, 6)) pen += 0.2; // Castorice E6 : PÉN de RÉS quantique +20 %
    if (a.name === "acheron" && ((a.buffs.ult || 0) > 0 || (commeUlt && E(a, 6)))) pen += nv(a, 0.2, "Talent") + (E(a, 6) ? 0.2 : 0);
    if (a.name === "feixiao" && commeUlt && E(a, 6)) pen += 0.2;
    if (a.name === "luciole" && a.cc && E(a, 6)) pen += 0.2;
    if (a.name === "seele" && (a.buffs.renf || 0) > 0 && T(a, 2)) pen += PJ(a, "a4.valeur", a.renforce ? 0.25 : 0.2); // trace « Lacération »
    if (a.name === "phainon" && a.khaslana && E(a, 2)) pen += 0.2; // E2 : PÉN de RÉS physique de Khaslana
    if (elem === "quantum" && this.g.archerE2 > 0) pen += 0.2;
    pen += owner.resPen || 0;
    let vuln = 1 + (this.buff === "felicite" && kind === "elation" ? 0.3 : 0) + (g.zone > 0 ? PJ(tb, "ult.valeur", nv(tb, 0.3, "Ultra")) : 0) + this.vulnJiaoqiu() + (g.vulnGen || 0) + vulnProie + (o.vuln_add || 0);
    if (ay) vuln += ay.vuln;
    if (!this.enc && this.has("ellen") && targets[0][0] === g.morsure && (kind === "basic" || o.commeBasique)) vuln += PJ(this.get("ellen"), "comp.valeur", nv(this.get("ellen"), 0.2, "BPSkill"));
    if (commeUlt && g.jqZone > 0 && this.has("jiaoqiu")) vuln += PJ(this.get("jiaoqiu"), "ult.valeur", nv(this.get("jiaoqiu"), 0.15, "Ultra")); // Jiaoqiu, zone d'ultime : +15 % de DGT d'ultime subis (texte du jeu)
    // Braises destructrices (Nœud 2) : DGT de compétence subis +25 %, comidégâts subis +15 % (vulnérabilité).
    // Rencontre (Ombre) : valeurs lues dans le texte de la bénédiction de l'étage (saison 3022 : compétence +25 %, comidégâts +15 % ;
    // saison 3021 : ultime +25 %, comidégâts +15 %).
    const br = this.enc ? this.enc.braises : { skill: 0.25, ult: 0, comi: 0.15 };
    if (br) {
      if (kind === "skill") vuln += br.skill;
      if (kind === "basic" || o.commeBasique) vuln += br.basic || 0;
      if (kind === "ult") vuln += br.ult;
      if (kind === "elation") vuln += br.comi;
    }
    const hy = this.get("hysilens");
    if (!this.enc && g.hysVuln > 0) vuln += PJ(hy, "comp.valeur", nv(hy, 0.2, "BPSkill"));
    if (!this.enc && g.lukaVuln > 0 && targets[0][0] === "boss") vuln += PJ(this.get("luka"), "ult.valeur", nv(this.get("luka"), 0.2, "Ultra"));
    if (!this.enc && g.weltVuln > 0) vuln += 0.12;
    if (this.bsEpiTous && !this.enc && g.epiphanie > 0) vuln += 0.25; // Épiphanie (Cygne noir renforcée) : tous les DGT subis
    if (!this.enc && g.dahVuln > 0) vuln += PJ(this.get("dahlia"), "e4.valeur", 0.12);
    if ((owner.buffs.rinCd || 0) > 0) cd += PJ(this.get("rin"), "talent.valeur", nv(this.get("rin"), 0.7, "Talent")) * (owner.rinCdN || 1);
    if (g.rinVuln > 0) vuln += PJ(this.get("rin"), "ult.valeur", 0.2);
    if (this.has("rin") && (owner.name === "rin" || owner.name === "archer")) o.res_pen = (o.res_pen || 0) + PJ(this.get("rin"), "a2.valeur", 0.15);
    if (this.has("rin") && owner.name === "archer" && !owner.rinAtk) { owner.rinAtk = true; owner.atk += PJ(this.get("rin"), "a2.valeur2", 1.5) * owner.batk; }
    if (this.has("rin") && E(this.get("rin"), 2) && kind === "skill" && owner.name !== "rin") o.extra2 = (o.extra2 || 1) * (1 + PJ(this.get("rin"), "e2.valeur", 0.3));
    if (this.has("gilgamesh")) {
      const gi = this.get("gilgamesh");
      const sup = Math.min(1, Math.max(0, ((owner.ecost || 0) - 140) / 100));
      if (T(gi, 3)) { // trace « Dispute pour l'hégémonie »
        if (owner.scaleAtk) augAtk += ((PJ(gi, "a6.valeur", 0.2) + sup) * owner.batk) / Math.max(1, owner.atk);
        cd += PJ(gi, "a6.valeur", 0.2) + sup;
      }
      if (E(gi, 6)) o.res_pen = (o.res_pen || 0) + PJ(gi, "e6.valeur3", 0.2);
      if (E(gi, 1) && (gi.buffs.roi || 0) > 0 && owner !== gi) o.def_ign2 = (o.def_ign2 || 0) + PJ(gi, "comp.valeur", 0.3);
      // E1, texte du jeu : Reconnaissance du roi augmente l'ATQ de Gilgamesh de 60 % supplémentaires
      if (E(gi, 1) && (gi.buffs.roi || 0) > 0 && owner === gi && owner.scaleAtk) augAtk += (PJ(gi, "e1.valeur", 0.6) * owner.batk) / Math.max(1, owner.atk);
    }
    const hn = this.get("himekonova");
    if (hn) {
      if (hn.semaphore > 0) dmg += PJ(hn, "comp.valeur", nv(hn, 0.2, "BPSkill")); // Sémaphore de navigation
      if (hn.protocole === "verdict" && owner === hn) dmg += PJ(hn, "verdict.valeur", 0.5) + (kind === "ult" ? PJ(hn, "verdict.valeur2", 0.5) : 0);
      if (hn.protocole === "aneant") cd += PJ(hn, "aneant.valeur", 0.5) + (kind === "skill" ? PJ(hn, "aneant.valeur2", 0.5) : 0);
      if (g.hnE4 && owner !== hn) o.res_pen = (o.res_pen || 0) + PJ(hn, "talent.valeur", nv(hn, 0.2, "Talent")); // E4
    }
    const re = this.get("robinest");
    if (re && re.liesse) {
      o.def_ign2 = (o.def_ign2 || 0) + PJ(re, "talent.valeur", nv(re, 0.15, "Talent")) + PJ(re, "talent.valeur2", 0.005) * re.entrain;
      if (a === re || a.name === "gazouilleurs") dmg += PJ(re, "memo-talent.valeur", nv(re, 0.6, "MemospriteTalent")) + PJ(re, "memo-talent.valeur2", nv(re, 0.02, "MemospriteTalent")) * re.entrain;
    }
    if (re && this.gaz) vuln += [0, PJ(re, "memo-talent.vuln1", nv(re, 0.08, "MemospriteTalent")), PJ(re, "memo-talent.vuln2", nv(re, 0.12, "MemospriteTalent")), PJ(re, "memo-talent.vuln3", nv(re, 0.16, "MemospriteTalent"))][this.gaz.n];
    if ((owner.buffs.reCd || 0) > 0) cd += owner.reCdV || 0; // Robin • Estivaria, « Accord d'emprunt »
    if ((owner.buffs.reAtk || 0) > 0 && owner.scaleAtk) augAtk += (owner.reAtkV || 0) / Math.max(1, owner.atk);
    if ((owner.buffs.reTech || 0) > 0) dmg += PJ(re, "technique.valeur", 0.3); // technique de Robin • Estivaria
    if ((owner.buffs.seeleOmbre || 0) > 0) dmg += PJ(owner, "a2.valeur", 0.5) * (owner.seeleOmbre || 0); // Seele, « Ombre dans la nuit »
    if ((owner.buffs.servalManiaque || 0) > 0 && owner.scaleAtk) augAtk += (PJ(owner, "a6.valeur", 0.2) * owner.batk) / Math.max(1, owner.atk); // Serval, « Maniaque »
    if (re && E(re, 2)) o.res_pen = (o.res_pen || 0) + 0.18; // Robin • Estivaria E2
    if (g.lienInc > 0 || (this.has("bladem") && this.get("bladem").courroux)) {
      const bm = this.get("bladem");
      if (g.lienInc > 0) { vuln += PJ(bm, "ult.valeur", 0.5); o.def_ign2 = (o.def_ign2 || 0) + PJ(bm, "ult.valeur2", 0.3); }
      if (bm && bm.courroux) {
        if (T(bm, 3)) { // trace « Cœur par mille fois endurci »
          dmg += PJ(bm, "a6.valeur", 0.5);
          const autresNih = this.allies.some((x) => x !== bm && x.voie === "Warlock");
          if (autresNih ? kind === "ult" : a === bm) dmg += PJ(bm, "a6.valeur2", 0.75);
        }
        if (E(bm, 4)) dmg += PJ(bm, "e4.valeur", 0.5);
        if (E(bm, 1)) o.res_pen = (o.res_pen || 0) + PJ(bm, "e1.valeur", 0.2);
        if (E(bm, 2) && (kind === "fua" || kind === "ult")) dmg += PJ(bm, "e2.valeur", 0.75); // E2, texte du jeu : les ultimes alliés comptent comme des ATQ de suivi
      }
    }
    if (a.name === "mcdestru" && a.ruptN > 0 && a.scaleAtk) augAtk += (PJ(a, "talent.valeur", 0.2) * a.ruptN * a.batk) / Math.max(1, a.atk);
    const ci = this.get("cipher");
    if (ci) {
      if (T(ci, 3)) vuln += PJ(ci, "a6.valeur2", 0.4); // trace « Habileté céleste »
      if (a === ci && (a.buffs.cipherAtk || 0) > 0) augAtk += (PJ(ci, "comp.valeur", 0.3) * a.batk) / Math.max(1, a.atk);
      if (a === ci && (a.buffs.cipherE1 || 0) > 0) augAtk += (PJ(ci, "e1.valeur2", 0.8) * a.batk) / Math.max(1, a.atk);
      if (E(ci, 2)) vuln += PJ(ci, "e2.valeur", 0.3);
    }
    if (owner.name === "cerydra" && E(owner, 6) && g.deco) o.res_pen = (o.res_pen || 0) + 0.2; // E6, texte du jeu : PÉN de RÉS +20 % de Cérydra
    if (g.deco === owner.name && this.has("cerydra")) {
      const ce = this.get("cerydra");
      if (owner.scaleAtk) augAtk += (g.decoAtk || 0) / Math.max(1, owner.atk);
      if (g.noblesse && kind === "skill") { cd += PJ(ce, "coup-de-main.valeur", nv(ce, 0.72, "BPSkill")); o.res_pen = (o.res_pen || 0) + 0.1; }
      if (E(ce, 1)) o.def_ign2 = (o.def_ign2 || 0) + 0.16 + (g.noblesse && kind === "skill" ? 0.2 : 0);
      if (E(ce, 2)) dmg += 0.4;
      if (E(ce, 6)) o.res_pen = (o.res_pen || 0) + 0.2;
    }
    if (this.nox && this.nox.alive && (a.name === "nocterna" || a.name === "nox")) {
      dmg += PJ(this.get("nocterna"), "talentmem.valeur", 0.5);
      if (g.enigmeSib > 0) dmg += PJ(this.get("nocterna"), "ult.valeur2", nv(this.get("nocterna"), 0.6, "Ultra")); // texte du jeu : l'ultime monte avec son niveau (60 % au niv. 10)
    }
    if (g.enigmeSib > 0 && this.has("nocterna")) vuln += PJ(this.get("nocterna"), "ult.valeur", nv(this.get("nocterna"), 0.3, "Ultra"));
    if (this.has("nocterna") && E(this.get("nocterna"), 6) && (a.mem || this.allies.includes(a))) o.res_pen = (o.res_pen || 0) + PJ(this.get("nocterna"), "e6.valeur", 0.2); // E6, texte du jeu : PÉN de RÉS +20 % pour tous les alliés
    if (a.mem && this.has("nocterna")) {
      const nc = this.get("nocterna");
      if (g.nocMemoCd > 0) cd += PJ(nc, "comp.valeur", nv(nc, 0.24, "BPSkill")) * nc.cd + (T(nc, 3) ? [0, 0.05, 0.15, 0.5, 0.65][Math.min(4, this.allies.filter((x) => x.voie === "Memory").length)] : 0); // « Averse à l'aube »
      if (E(nc, 1)) { const ne = this.enc ? this.enc.champ.filter((x) => x.alive && !x.intouchable).length : 1; o.extra2 = ne >= 4 ? 1.2 : ne === 3 ? 1.25 : ne === 2 ? 1.3 : PJ(nc, "e1.valeur", 1.5); } // rang 141301 : 120/125/130/150 % selon 4+/3/2/1 ennemis
    }
    if ((a.name === "nocterna" || a.name === "nox") && ((a.mem ? a.owner : a).buffs.nocCd || 0) > 0) cd += (T(a.mem ? a.owner : a, 1) ? PJ(a.mem ? a.owner : a, "a2.cd", 0.15) : 0) + ((a.mem ? a.owner : a).buffs.nocTalent > 0 ? PJ(a.mem ? a.owner : a, "talent.valeur", nv(a.mem ? a.owner : a, 0.6, "Talent")) : 0);
    if ((a.buffs && a.buffs.livre > 0)) dmg += a.livreDgt || 0; // Philosophe éliminé
    if (a.buffs && a.buffs.honneurMort > 0) dmg += a.honneurV || 0; // « L'Honneur » vaincue
    if (this.has("cyrene")) {
      dmg += PJ(this.get("cyrene"), "talent.valeur", nv(this.get("cyrene"), 0.2, "Talent")); // niveau du talent : 22 % à E3 (AvatarSkillConfig 141504 niveau 12 : 0,22)
      if (this.get("cyrene").spd >= PJ(this.get("cyrene"), "a6.seuil", 180) && T(this.get("cyrene"), 3)) dmg += PJ(this.get("cyrene"), "a6.valeur", 0.2); // trace « Causalité dans la trichotomie »
      // texte du jeu (A6) : PÉN de RÉS à la glace de Cyrène et du Démiurge +2 % par point de VIT en excédent (60 points au plus)
      if (a.name === "cyrene" && elem === "ice" && T(this.get("cyrene"), 3)) o.res_pen = (o.res_pen || 0) + PJ(this.get("cyrene"), "a6.valeur2", 0.02) * Math.min(PJ(this.get("cyrene"), "a6.max", 60), Math.max(0, this.get("cyrene").spd - PJ(this.get("cyrene"), "a6.seuil", 180)));
      if ((owner.buffs.demiurge || 0) > 0) dmg += PJ(this.get("cyrene"), "poeme.valeur", 0.4);
      if (g.benit === owner.name && owner.name === "cipher") dmg += 0.36;
      if (g.benit === owner.name && owner.name === "aglaea") { dmg += 0.72; o.def_ign2 = (o.def_ign2 || 0) + 0.36; }
      if (g.benit === owner.name && owner.name === "hysilens") dmg += 1.2;
      if (g.benit === owner.name && owner.name === "tribbie") o.def_ign2 = (o.def_ign2 || 0) + 0.12;
      if (g.benit === "cerydra" && g.deco === owner.name) cd += 0.3; // Ode à la Loi
      if (g.benit === "nocterna" && a.name === "nox") dmg += 0.18; // Ode au Temps
      if (g.benit === "danhengpt" && g.alterEgo === owner.name) dmg += 0.24; // Ode à la Terre : l'Alter ego
      if (g.benit === "phainon" && owner.name === "phainon" && owner.khaslana && owner.odePorteMonde) cr += 0.16; // Ode au Porte-Monde
      if (g.odeVerite > 0 && owner.voie === "Mage") {
        if (owner.scaleAtk) augAtk += (0.6 * owner.batk) / Math.max(1, owner.atk); // Véritable connaissance
        if (kind === "skill") dmg += 0.4;
      }
    }
    if (this.has("ashveil")) {
      const as = this.get("ashveil");
      if (T(as, 3)) cd += PJ(as, "a6.valeur", 0.4) + (kind === "fua" ? PJ(as, "a6.valeur2", 0.8) : 0); // trace « Alpha »
      if (E(as, 1)) vuln += this.fracPV() <= 0.5 ? PJ(as, "e1.valeur2", 0.36) : PJ(as, "e1.valeur", 0.24);
      if (g.appat) o.def_ign2 = (o.def_ign2 || 0) + PJ(as, "comp.valeur", 0.4);
      if (g.appat && E(as, 6)) o.res_pen = (o.res_pen || 0) + PJ(as, "e6.valeur", 0.2);
      if (a === as && E(as, 6)) dmg += PJ(as, "e6.valeur2", 0.04) * (as.gourTot || 0); // E6, texte du jeu : tous les DGT d'Ashveil +4 % par cumul de Gourmandise obtenu (30 max)
      if (a === as && (a.buffs.ashE4 || 0) > 0) augAtk += (PJ(as, "e4.valeur", 0.4) * a.batk) / Math.max(1, a.atk);
    }
    if (this.ica && E(this.get("hyacine"), 6)) o.res_pen = (o.res_pen || 0) + 0.2;
    if (g.confront > 0 && owner.name === "boothill") dmg += 0; // (bonus porté par bhOpts)
    // trace « Vide nécessaire » (texte du jeu) : ≥ 2 Érudition → DGT de tous +50 % ; E6 : cet effet est toujours actif (une seule fois, pas de cumul avec la condition d'équipe)
    if (this.anaxaErudition && (this.allies.filter((x) => x.voie === "Mage").length >= 2 || E(this.get("anaxa"), 6))) dmg += PJ(this.get("anaxa"), "a4.valeur2", 0.5);
    if (a.name === "anaxa" && (a.buffs.anaxaE4 || 0) > 0 && a.scaleAtk) augAtk += (PJ(a, "e4.valeur", 0.3) * (a.e4N || 1) * a.batk) / Math.max(1, a.atk);
    const sk = this.get("sparkle");
    if (sk) {
      if (g.fanta > 0) vuln += (PJ(sk, "talent.valeur", nv(sk, 0.04, "Talent")) + (g.enigme > 0 ? PJ(sk, "ult.valeur", E(sk, 5) ? 0.0648 : 0.06) : 0)) * g.fanta; // Énigme : 6 % par cumul au niveau 10, 6,48 % au niveau 12 avec E5 (AvatarSkillConfigLD 1130603 ParamList #3)
      if (owner.scaleAtk) augAtk += ((!T(sk, 3) ? 0 : PJ(sk, "a6.valeur", sk.renforce ? 0.45 : 0.15)) * owner.batk + (E(sk, 1) && g.enigme > 0 ? PJ(sk, "e1.valeur", 0.4) * owner.batk : 0)) / Math.max(1, owner.atk);
      // texte du jeu (E6) : le bonus de DGT CRIT de la compétence se propage aux alliés qui ont Énigme (owner.sparkProp = tours restants)
      if (g.sparkT === owner.name || owner.sparkProp > 0) { cd += g.sparkCd || 0; if (sk.renforce && T(sk, 3)) o.res_pen = (o.res_pen || 0) + PJ(sk, "a6.valeur2", 0.1); }
      if (E(sk, 2)) o.def_ign2 = (o.def_ign2 || 0) + PJ(sk, "e2.valeur", 0.08) * (g.fanta || 0);
    }
    if (!this.enc && g.fugueDef > 0) o.def_ign2 = (o.def_ign2 || 0) + PJ(this.get("fugue"), "comp.valeur2", nv(this.get("fugue"), 0.18, "BPSkill"));
    if (!this.enc && g.michaDef > 0) o.def_ign2 = (o.def_ign2 || 0) + PJ(this.get("micha"), "e2.valeur", 0.16); // Micha E2, texte du jeu : DÉF −16 % (3 tours)
    if (g.cordes > 0 && this.has("yukong")) {
      const yk = this.get("yukong");
      if (owner.scaleAtk) augAtk += (PJ(yk, "comp.valeur", nv(yk, 0.8, "BPSkill")) * owner.batk) / Math.max(1, owner.atk);
      if (g.yukongCrit) { cr += PJ(yk, "ult.valeur", nv(yk, 0.28, "Ultra")); cd += PJ(yk, "ult.valeur2", nv(yk, 0.65, "Ultra")); }
      if (a === yk && E(yk, 4)) dmg += PJ(yk, "e4.valeur", 0.3);
    }
    if (elem === "imag" && this.has("yukong") && T(this.get("yukong"), 2)) dmg += PJ(this.get("yukong"), "a4.valeur", 0.12); // Yukong, trace « Archère émérite »
    if ((owner.buffs.huoAtk || 0) > 0 && owner.scaleAtk) augAtk += ((owner.huoAtk || 0.4) * owner.batk) / Math.max(1, owner.atk);
    if ((owner.buffs.huoE6 || 0) > 0) dmg += 0.5;
    if (a.name === "blade" && (a.buffs.enfer || 0) > 0) { dmg += PJ(a, "comp.mult", nv(a, 0.4, "BPSkill")); if (E(a, 2)) cr += PJ(a, "e2.valeur", 0.15); }
    if (this.fuyuan && E(this.fuyuan.owner, 6)) o.res_pen = (o.res_pen || 0) + 0.2;
    if (g.dette && (kind === "fua" || o.commeFua) && targets[0][0] === "boss" && this.has("topaz")) {
      const tpz = this.get("topaz");
      vuln += PJ(tpz, "comp.valeur", nv(tpz, 0.5, "BPSkill"));
      if (E(tpz, 1)) cd += PJ(tpz, "e1.valeur", 0.25) * Math.min(PJ(tpz, "e1.cumuls", 2), g.debiteur || 0); // E1, texte du jeu : Débiteur, DGT CRIT des ATQ de suivi sur la cible +25 % par cumul (2 max), pour tous les alliés
    }
    if (g.jyE6 > 0) vuln += 0.12 * g.jyE6;
    if (a.name === "dhil" && (a.buffs.dhilEx || 0) > 0) dmg += PJ(a, "ex.valeur", 2.4); // Ex, texte du jeu : DGT de Dan Heng • IL +240 % pendant 3 tours
    // Ex de Jing Yuan : « DGT infligés par Jing Yuan +240 % » (fandom, gamerant, huskyboost : 4 tours, relancé au début du
    // combat et à chaque action du Seigneur, donc toujours actif) → aussi sur son ATQ normale, sa compétence et son ultime.
    if (a.name === "jingyuan" && a.ex) dmg += PJ(a, "ex.valeur", 2.4);
    if (a.name === "saber" && (a.buffs.saberUlt || 0) > 0) dmg += PJ(a, "talent.valeur", nv(a, 0.6, "Talent"));
    if (a.name === "herta" && (a.buffs.hertaE6 || 0) > 0 && a.scaleAtk) augAtk += (PJ(a, "e6.valeur", 0.25) * a.batk) / Math.max(1, a.atk);
    if (g.couture && g.couture === targets[0][0] && E(this.get("aglaea"), 1)) vuln += PJ(this.get("aglaea"), "e1.valeur", 0.15); // E1 : DGT subis +15 % par la cible marquée seulement
    if (g.apesanteur > 0 && T(this.get("welt"), 1)) dmg += PJ(this.get("welt"), "a2.valeur", 0.1) * (owner.apesN || 0); // Welt renforcé, trace « Acharnement » : cumuls par allié (texte du jeu)
    if (!this.enc && g.baiser > 0 && g.baiserTours > 0) vuln += PJ(this.get("guinaifen"), "talent.valeur", nv(this.get("guinaifen"), 0.07, "Talent")) * g.baiser;
    const asta = this.get("asta");
    if (asta) {
      if (elem === "fire" && T(asta, 2)) dmg += PJ(asta, "a4.valeur", 0.18); // Asta, trace « Mettre le feu aux poudres »
      if (asta.charge > 0 && owner.scaleAtk) augAtk += (PJ(asta, "talent.valeur", nv(asta, 0.14, "Talent")) * asta.charge * owner.batk) / Math.max(1, owner.atk);
    }
    if (g.benedit > 0 && owner.name === g.beni && owner.scaleAtk) augAtk += (g.beniAtk || 0) / Math.max(1, owner.atk);
    if ((a.buffs.tingUlt || 0) > 0) dmg += PJ(this.get("tingyun"), "ult.valeur", nv(this.get("tingyun"), 0.5, "Ultra"));
    if (a.name === "luka") {
      if ((a.buffs.lukaE1 || 0) > 0) dmg += PJ(a, "e1.valeur", 0.15);
      if (E(a, 4)) augAtk += (PJ(a, "e4.valeur", 0.05) * a.soif * a.batk) / Math.max(1, a.atk);
    }
    if (E(this.get("acheron"), 4) && commeUlt) vuln += 0.08; // E4, texte du jeu : +8 % de DGT d'ultime subis, pour tous les alliés
    vuln += vulnEla;
    base = base * (1 + augAtk) + plat;
    if (ela) {
      base = base0; // les comidégâts ne profitent pas des bonus d'ATQ…
      if (E(this.get("yaoguang"), 1)) o.def_ign2 = (o.def_ign2 || 0) + PJ(this.get("yaoguang"), "e1.valeur", 0.2);
      if (this.g.ygE4Tour) o.extra2 = (o.extra2 || 1) * 1.5;
    }
    let ign = def_ign + (this.buff === "force" && a.mem ? 0.2 : 0) + (!this.enc && g.pela > 0 ? PJ(this.get("pela"), "ult.valeur", nv(this.get("pela"), 0.4, "Ultra")) : 0);
    if (!this.enc && g.bsDef > 0) ign += PJ(this.get("blackswan"), "comp.valeur", nv(this.get("blackswan"), 0.208, "BPSkill"));
    if (owner.name === "castorice" && owner.fleur) ign += 0.3; // cône signature
    // Prisonnier enchaîné 4p : 6 % de DÉF ignorée par DoT sur la cible (3 max).
    if (owner.prisonnier > 0) ign += 0.06 * Math.min(3, this.nbDotsSur(targets[0][0]));
    if (g.recluseCd > 0 && (owner.shield || 0) > 0) cd += g.recluseCd; // Ermite des étoiles 4p
    if (a.mem) ign += g.memoIgn || 0;
    if (g.rmult > 0 && E(rmu, 1)) ign += 0.2; // Ruan Mei E1
    if (!this.enc && g.apesanteur > 0) ign += 0.4; // Apesanteur (Welt) : DÉF −40 %
    if (!this.enc && g.swDef > 0) ign += PJ(this.get("silverwolf"), "ult.valeur", nv(this.get("silverwolf"), 0.45, "Ultra"));
    if (!this.enc && g.bugDef > 0) ign += PJ(this.get("silverwolf"), "talent.valeur2", this.get("silverwolf")?.renforce === false ? 0.08 : 0.12);
    if (!this.enc && g.fletri > 0) ign += PJ(this.get("dahlia"), "ult.valeur", nv(this.get("dahlia"), 0.18, "Ultra"));
    if (!this.enc && g.anaxaDef > 0) ign += PJ(this.get("anaxa"), "e1.valeur", 0.16);
    if (!this.enc && g.tech) { ign += techSomme(this, "def"); vuln += techSomme(this, "vuln", elem); } // techniques (Pela, Himeko)
    if (a.name === "yanqing" && (a.buffs.yqTech || 0) > 0 && this.fracPV() >= 0.5) dmg += PJ(a, "technique.valeur", 0.3); // technique de Yanqing
    if (g.cyE6def && this.has("cyrene")) ign += PJ(this.get("cyrene"), "e6.valeur", 0.2); // E6, texte du jeu : DÉF des ennemis −20 % tant que le Démiurge est là
    if (g.benit === "cipher" && this.has("cyrene")) ign +=targets.length && targets[0][0] === "boss" ? 0.2 : 0.12; // Cyrène, Ode à la Ruse
    if ((owner.name === "aglaea") && E(owner, 2)) ign += PJ(owner, "e2.valeur", 0.14) * Math.min(PJ(owner, "e2.cumuls", 3), owner.e2Act || 0);
    if (g.numi > 0 && E(tb, 4)) ign += 0.18; // Tribbie E4
    if ((g.sunIgn || 0) > 0 && owner.name === g.sun_t) ign += a.mem ? 0.4 : 0.16; // Sunday E1
    if (g.hysZone > 0) ign += nv(hy, 0.25, "Ultra"); // zone de Hysilens : DÉF −25 %
    if (g.hysZone > 0 && E(hy, 2) && owner !== hy) dmg += hy.violon || 0; // Hysilens E2
    // Dan Heng • PT : Alter ego (E1 PÉN de RÉS +18 %, E6 DÉF ignorée 12 %).
    if (owner.name === g.alterEgo) {
      const dh = this.get("danhengpt");
      if (g.dhE1 > 0) pen += 0.18;
      if (E(dh, 6)) ign += 0.12;
    }
    ign += (owner.defIgn || 0) + (o.def_ign2 || 0) + ((owner.defIgnKind && owner.defIgnKind[ela ? "elation" : o.dot ? "dot" : kind]) || 0) + (owner.defIgnKind && o.commeFua && kind !== "fua" ? owner.defIgnKind.fua || 0 : 0) + (owner.defIgnKind && o.commeUlt && kind !== "ult" ? owner.defIgnKind.ult || 0 : 0); // A4 / E6 de Feixiao : l'ultime compte comme ATQ de suivi, le suivi comme ultime
    pen += o.res_pen || 0;
    const defm = 100 / ((90 + 20) * Math.max(0, 1 - ign) + 100);
    const over = (a.mem ? a.over || 0 : owner.over) > 0 ? 0.1 : 1; // le Râle d'agonie est propre à chaque unité
    // Efficacité de Rupture (réduction de robustesse). L'EFFET de Rupture (owner.brk)
    // augmente les DGT de rupture, pas la robustesse retirée : il n'entre pas ici.
    let brkEff = 1 + (g.rm > 0 ? PJ(rmu, "comp.valeur2", nv(rmu, 0.5, "BPSkill")) : 0) + (this.buff === "momentum" && (owner.buffs.mom || 0) > 0 ? 1 : 0);
    if (owner.name === "gallagher" && E(owner, 6)) brkEff += 0.2;
    if (E(this.get("fugue"), 1) && this.estBeni(owner.name)) brkEff += PJ(this.get("fugue"), "e1.valeur", 0.5); // Pérégrine E1, texte du jeu : efficacité de Rupture +50 % du béni (aussi robustesse initiale et rupture extrême)
    if (g.dahZone > 0) brkEff += PJ(this.get("dahlia"), "comp.valeur", 0.5);
    { const nc = this.get("nocterna"); if (nc && E(nc, 4) && a.mem) brkEff += PJ(nc, "e4.valeur", 0.25) + (a.name === "nox" ? PJ(nc, "e4.valeur2", 0.25) : 0); } // Nocterna E4 (rang 141304 [0,25, 0,25])
    if (this.buff === "felicite" && this.allies.some((x) => x.voie === "Elation")) brkEff += 0.5; // Ombre : Félicité rayonnante
    if (owner.name === "rappa" && owner.sceau) brkEff += PJ(owner, "ult.valeur", 0.5); // forme du sceau : efficacité de Rupture +50 % (comptée ici une seule fois)
    if (o.brk_bonus) brkEff += o.brk_bonus; // compte aussi pour la conversion en rupture extrême contre une cible en Rupture
    if ((a.mem ? a.over || 0 : owner.over) > 0) brkEff *= 0.5;
    if (owner.dmgKind) dmg += owner.dmgKind[o.dot ? "dot" : kind] || 0; // bonus par type de capacité (équipement)
    // Seuils suivis en continu par le jeu (OnAbilityPropertyChange) ; un bonus de CRIT propre au coup (cr_bonus) n'entre pas dans la propriété.
    if (owner.cdSiPv && owner.max >= owner.cdSiPv.min) cd += owner.cdSiPv.v;
    if (a.dmgSiCr && !o.dot) for (const x of a.dmgSiCr) if (cr - cr_bonus >= x.min / 100 - 1e-9 && (x.k === kind || (x.k === "fua" && o.commeFua) || (x.k === "ult" && o.commeUlt))) dmg += x.v;
    if (owner.dmgKind && o.commeFua && kind !== "fua") dmg += owner.dmgKind.fua || 0; // compte aussi comme ATQ de suivi (Moze, ultime de Feixiao A4)
    if (owner.dmgKind && o.commeUlt && kind !== "ult") dmg += owner.dmgKind.ult || 0; // E6 de Feixiao : le suivi compte comme DGT d'ultime
    // … ni des bonus de DGT : (1 + Allégresse) × Panache × (1 + « s'égaient »).
    if (ela) dmg = (1 + (o.allegresse ?? allegresse(this, owner))) * plMult(o.elation) * (1 + egaie(this, owner, o) + ((owner.dmgKind && owner.dmgKind.elation) || 0));
    // DoT de Rupture (Saignement, Brûlure… posés par la Rupture) : ce sont des DGT de rupture, sans bonus de
    // DGT (formule du wiki : base × (1 + effet de Rupture, déjà compté) × DÉF × RÉS × vulnérabilité × réduction).
    if (o.rupture) dmg = 1 + ((owner.dmgKind && owner.dmgKind.rupture) || 0);
    let total = 0;
    let totalBoucle = 0;
    // Soutien de Mem : DGT réels = 28 % des DGT infligés (+6 % à l'E4 du Pionnier).
    const rmcU = this.get("rmc");
    let tru = 1;
    if (g.mem > 0 && owner.name === g.memCible && rmcU && (!a.mem || E(rmcU, 1))) { // mnémesprit de la cible : seulement avec l'E1 (UltraBuff_Rank01Copy)
      // Soutien de Mem ; trace « Magnétisme » : +2 % par 10 d'énergie max au-delà de 100 (max +20 %).
      const magn = !T(rmcU, 3) ? 0 : Math.min(0.2, Math.max(0, Math.floor(((owner.ecost || 0) - 100) / 10)) * 0.02);
      tru += PJ(rmcU, "memo-soutien.valeur", nv(rmcU, 0.28, "MemospriteSkill")) + (E(rmcU, 4) && !(owner.ecost > 0) ? 0.06 : 0) + magn; // E4 : +6 % seulement pour une cible à 0 d'énergie max (texte du jeu)
    }
    if (cleT && cleT === this.touchesCle) for (const [c] of targets) { const e = this.enc.slot(c); if (e) this.touches.add(e); }
    for (const [tgt, m, tg] of targets) {
      const crit = !dot && this.rand() < cr ? 1 + cd : 1;
      if (crit > 1 && attack) a.lcCritAction = true;
      if (this.enc) {
        total += encCoup(this, { tgt, m, tg, crit, base, dmg, ign, pen, vuln, over, tru, extra_mult, owner, elem, brkEff, ignore_weak, o, kind, ela, mem: !!a.mem, attack: attack && !dot, a });
        continue;
      }
      const resm = 1 - RES[elem] + pen;
      const nw = tgt === "boss" ? this.nweak() : 2;
      let bossm = (this.broken ? 2.0 : 0.5) * (0.8 + 0.05 * nw) * (this.broken ? 1.0 : 0.9);
      if (tgt === "boss" && !this.frag && !this.broken) bossm *= this.P.reve ?? 0.1; // Rêve de mort : −90 % (wiki)
      total += base * m * dmg * crit * defm * resm * vuln * bossm * over * tru * extra_mult * (o.extra2 || 1);
      // Super-rupture (Luciole en Combustion…) : la robustesse « retirée » à une cible
      // déjà en Rupture devient des DGT de super-rupture.
      if (tg > 0 && tgt === "boss") {
        // DGT de rupture extrême (super-rupture) : Luciole, Pérégrine (100 %), Rappa en forme du sceau
        // (60 %), Partenaire de danse du Dahlia (60 %, aussi hors Rupture quand sa zone est active).
        let sb = 0;
        const dah = this.get("dahlia");
        if (this.broken) {
          sb += owner.superRupture > 0 ? owner.superRupture : 0;
          if (this.has("fugue")) sb += PJ(this.get("fugue"), "talent.valeur", nv(this.get("fugue"), 1, "Talent")); // texte du jeu : rupture extrême 100 % du talent (110 % à E5, niveau 12)
          if (owner.name === "rappa" && owner.sceau && T(owner, 2)) sb += 0.6; // trace « Résonance des mers »
          if (g.soutienScene > 0) sb += mchSuper(this); // Pionnier (Harmonie) : rupture extrême ; trace « Danse avec moi » +20 à +60 % selon le nombre d'ennemis
          // texte du jeu : Le Dahlia est elle-même Partenaire de danse (avec le coéquipier) : 60 % de rupture extrême aussi pour ses propres attaques (sauf son ATQ de suivi, qui a sa conversion à 200 %)
          if (dah && (dahPart(this, owner.name, kind) || E(dah, 1))) sb += PJ(dah, "talent.valeur", 0.6) * (E(dah, 1) && dahPart(this, owner.name, kind) ? 1 + PJ(dah, "e1.valeur", 0.4) : 1);
        } else if (dah && this.frag && g.dahZone > 0 && dahPart(this, owner.name, kind)) sb += PJ(dah, "talent.valeur", 0.6);
        if (sb) total += NIV80 * ((tg * brkEff) / 10) * (1 + owner.brk + (dah && dahPart(this, owner.name, kind) && E(dah, 6) ? PJ(dah, "e6.valeur", 1.5) : 0)) * sb * (1 + (owner.dgtRupture || 0)) * defm * resm * vuln * bossm;
      }
      if (tg > 0) {
        if (tgt === "boss") {
          const fu = this.get("fugue");
          const beni = fu && this.estBeni(owner.name);
          if (this.broken && fu && g.marque > 0) {
            // Marque de feu des nuages : 40 % de robustesse en plus, seconde Rupture.
            g.marque -= tg * brkEff; // (E1 : déjà dans brkEff)
            if (g.marque <= 0) this.degatsRupture(owner, elem, 800);
          }
          if (this.frag && !this.broken && beni && !(ignore_weak || this.hasWeak("boss", elem) || o.faible)) {
            this.tough -= 0.5 * tg * brkEff;
            this.casseur = { u: owner, elem };
          }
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
    totalBoucle = total;
    // Dégâts additionnels : zone de Tribbie, concerto de Robin.
    if (attack && g.zone > 0 && tb) { // MAvatar_Tribbie_00_SKL03_Buff_Buff : aura sur toute l'équipe, Tribbie comprise
      // DGT additionnels de la zone : 12 % des PV max de Tribbie PAR cible touchée.
      // E2 : 120 % des DGT initiaux et 1 instance de plus. E1 : DGT réels = 24 % de l'attaque.
      const fois = E(tb, 2) ? 2 * 1.2 : 1;
      if (this.enc) {
        // MAvatar_Tribbie_00_SKL03_Buff_Buff (OnAfterAttack) : une instance par cible touchée, toutes sur LA cible touchée encore en vie qui a
        // le plus de PV (choisie une fois), formule des vrais ennemis.
        const zt = targets.map(([t]) => this.enc.slot(t)).filter(Boolean).sort((x, y) => y.hp - x.hp)[0];
        for (let i = 0; zt && zt.alive && i < nTouches; i++) {
          // Coup complet de Tribbie (AttackType Pursued) : CRIT tirée à chaque instance, avec ses bonus du moment (« Agneau égaré » passe par
          // AllDamageTypeAddedRatio, DGT CRIT de l'équipe, PÉN). Vidéo du 2026-12-23 : ATQ normale 10 921 dont 2 × 1 091 lus à l'écran ; ultime 29 107 (sim 29 462 si tout est critique).
          const d = this.hit(tb, fois * tb.max * PJ(tb, "ult.mult2", nv(tb, 0.12, "Ultra")), "quantum", [[zt, 1, 0]], { kind: "other", attack: false }) || 0;
          total += d; totalBoucle += d;
        }
      } else {
        // texte du jeu : DGT additionnels quantiques de Tribbie → formule complète (bonus de DGT de Tribbie, RÉS quantique et PÉN d'équipe,
        // multiplicateur du boss comme dans la boucle principale) à la place de la constante 1,1 ; CRIT en espérance.
        const nwT = this.nweak();
        let bossT = (this.broken ? 2.0 : 0.5) * (0.8 + 0.05 * nwT) * (this.broken ? 1.0 : 0.9);
        if (!this.frag && !this.broken) bossT *= this.P.reve ?? 0.1;
        const resT = 1 - RES.quantum + this.penEquipe("quantum");
        total += fois * targets.length * tb.max * PJ(tb, "ult.mult2", nv(tb, 0.12, "Ultra")) * (1 + Math.min(1, tb.cr) * tb.cd) * (1 + (tb.dmg || 0)) * defm * resT * vuln * bossT;
      }
      if (E(tb, 1)) total *= 1.24;
    }
    if (attack && g.conc > 0 && a.name !== "robin" && rb) {
      // DGT additionnels physiques du Concerto : CRIT fixe 100 %, DGT CRIT 150 % ;
      // E6 : +450 % de DGT CRIT, 8 fois par ultime.
      let critR = 2.5;
      if (E(rb, 6) && (g.robinE6 || 0) > 0) {
        critR = 7;
        g.robinE6 -= 1;
      }
      // texte du jeu : DGT additionnels physiques de Robin → PÉN de toute l'équipe (Tribbie, Ruan Mei, E1…) et bonus de DGT (+50 % de la compétence, DGT physiques).
      const penR = this.penEquipe("phys");
      const dmgR = 1 + (rb.dmg || 0) + (g.robin > 0 ? PJ(rb, "comp.valeur", nv(rb, 0.5, "BPSkill")) : 0);
      if (this.enc) {
        // Rencontre : DGT additionnels physiques sur la cible principale, formule des vrais ennemis.
        const d = encCoup(this, { tgt: targets[0][0], m: 1, tg: 0, crit: critR, base: rb.atk * PJ(rb, "ult.mult", nv(rb, 1.2, "Ultra")), dmg: dmgR, ign: 0, pen: penR, vuln, over: 1, tru: 1, extra_mult: 1, owner: rb, elem: "phys", brkEff: 1, ignore_weak: false, o: {}, kind: "other", ela: false, mem: false, attack: false, a: rb });
        total += d; totalBoucle += d;
      } else total += rb.atk * PJ(rb, "ult.mult", nv(rb, 1.2, "Ultra")) * critR * dmgR * defm * (0.8 + penR) * (this.broken ? 2 : 0.5) * vuln;
    }
    if (this.cipherCompte && this.has("cipher")) {
      const ci = this.get("cipher");
      // texte du jeu (E6) : l'ATQ de suivi du talent enregistre 16 % de DGT en plus (hors débordement)
      const f = (targets[0][0] === "boss" ? PJ(ci, "talent.valeur", 0.12) : T(ci, 2) ? PJ(ci, "a4.valeur", 0.08) : 0) + (E(ci, 6) && owner === ci && kind === "fua" ? PJ(ci, "e6.valeur2", 0.16) : 0); // trace « Trois cents roublards »
      ci.record = (ci.record || 0) + total * f * (1 + PJ(ci, "a2.valeur", 0.5) * cipherVit(ci)) * (E(ci, 1) ? PJ(ci, "e1.valeur", 1.5) : 1);
    }
    if (re && E(re, 1) && this.gaz) re.e1Rec = (re.e1Rec || 0) + total; // Robin • Estivaria E1 : les Gazouilleurs enregistrent
    if (g.cyreneZone > 0) {
      const cz = this.get("cyrene");
      // zone de Cyrène : DGT réels par instance (niveau de la compétence) ; E2, texte du jeu : +6 % par allié différent béni, 24 % au plus
      total *= 1 + PJ(cz, "comp.valeur", nv(cz, 0.24, "BPSkill")) + (E(cz, 2) ? Math.min(PJ(cz, "e2.max", 0.24), PJ(cz, "e2.valeur", 0.06) * (g.cyBenis ? g.cyBenis.size : 0)) : 0);
    }
    if (this.enAha) this.ahaDegats = (this.ahaDegats || 0) + total;
    if (this.enc) this.enc.degats(targets[0][0], total - totalBoucle); // le reste (additionnels) : sur la cible principale
    else this.pool -= total;
    (this.dgtPar ||= {})[owner.name] = (this.dgtPar[owner.name] || 0) + total; // répartition des DGT par perso
    if (attack) lcApresCoup(this, a, owner, targets, elem, kind);
    if (attack && a.lcEnergieCible) this.gain(a, a.lcEnergieCible * Math.min(3, targets.length));
    if (attack && a.lcEnergieAtt && !a.lcEnergieAttFait) {
      this.gain(a, a.lcEnergieAtt);
      a.lcEnergieAttFait = true;
    }
    if (attack && a.lcVitAtt && a.lcVitAttN < a.lcVitAttMax) { // MEquip_23006_Main (OnAfterAttack) : un cumul par attaque
      const cleV = `${this.nActions || 0}|${kind || ""}`;
      if (a.lcVitAttCle !== cleV) { a.lcVitAttCle = cleV; a.lcVitAttN += 1; changerVit(a, a.lcVitAtt * a.vitBase); }
    }
    if (attack && owner.lcErosion) {
      // Juste de la patience : une cible touchée qui n'a pas d'Érosion la reçoit (DoT de foudre
      // de X % ATQ au début de son tour, 1 tour ; compte comme Stupéfaction).
      for (const [c] of targets) if (!this.dots[cleDot("erosion", c)]) this.poserDot(cleDot("erosion", c), { src: owner, elem: "light", mult: owner.lcErosion, tours: 1, cible: c });
    }
    if (attack) {
      this.attacks += 1;
      this.hysRaz();
      if (hy && hy.alive) { hysEtats(this, hy, targets.map((t) => t[0])); reveAcheron(this); } // états posés dans la capacité de l'assaillant → Rêve flétri
      if (g.alterEgo && owner.name === g.alterEgo) {
        const dh = this.get("danhengpt");
        // texte du jeu : trace A4 requise, et une seule fois par action de l'Alter ego (pas par coup)
        const cleAe = `${this.nActions || 0}|${owner.name}`;
        if (dh && T(dh, 2) && dh.aeAction !== cleAe) {
          dh.aeAction = cleAe;
          this.gain(dh, PJ(dh, "a4.energie", 6));
          if (this.draco) fwd(this, this.draco, PJ(dh, "a4.avance", 0.15));
        }
      }
      if (this.frag) {
        this.bubble -= this.P.K;
        for (const x of this.equipe()) this.heal(x, x.max * (this.P.Hh ?? 0.05));
      }
      if (this.has("tribbie") && a.name !== "tribbie" && T(this.get("tribbie"), 3)) this.gain(this.get("tribbie"), 1.5 * nTouches); // non fixe
      if (g.lcEnvoutVit && !owner.mem && owner.vitBase && !(owner.lcTemp || []).some((b) => b.env && b.fin > (owner.toursJoues || 0) + 2)) {
        // Envoûtement : attaquer une cible envoûtée → VIT +10 % pendant 3 tours, renouvelé à chaque attaque.
        const b = (owner.lcTemp || []).find((x) => x.env);
        const fin = (owner.toursJoues || 0) + 3;
        if (b) b.fin = fin;
        else {
          const dv = owner.vitBase * g.lcEnvoutVit;
          changerVit(owner, dv);
          (owner.lcTemp ||= []).push({ t: "spd", v: dv, fin, env: true });
        }
      }
      if (rb && rb.lcNoct && rb.lcNoct.n < 5) { rb.lcNoct.n += 1; rb.err += rb.lcNoct.err || 0; }
      if (rb && owner.name !== "robin") this.gain(rb, PJ(rb, "talent.energie", E(rb, 2) ? 3 : 2)); // talent de Robin (E2 : +1), non fixe
      if (g.besot > 0) {
        const ga = this.get("gallagher");
        // MWAvatar_Gallagher_00_Skill03_DeBuffModifier est posé sur chaque ennemi (OnAfterBeingAttacked) : un soin par ennemi ivre touché.
        const nIvres = this.enc ? new Set(targets.map((t) => this.enc.slot(t[0])).filter((e) => e && e.malus && e.malus.besot > 0)).size : 1;
        this.heal(owner, nIvres * PJ(ga, "talent.valeur2", nv(ga, 640, "Talent")) * (1 + (ga.healB || 0))); // bonus de soins de Gallagher (texte : soin de Gallagher)
        // Trace « Santé ! » : Coup de fouet sur un ennemi ivre → le soin du talent s'applique aussi aux coéquipiers.
        if (owner === ga && ga.fouet && kind === "basic" && T(ga, 3)) for (const x of this.allies) if (x !== ga) this.heal(x, nIvres * PJ(ga, "talent.valeur2", nv(ga, 640, "Talent")) * (1 + (ga.healB || 0)));
      }
      if (lu && (lu.buffs.field || 0) > 0) {
        // MAvatar_Luocha_00_Passive01_HealHP (OnAfterAttack) : le soin va à l'attaquant lui-même (Mem, pas le Pionnier), la trace à tous les autres.
        const att = a.mem && a.max > 0 ? a : owner;
        // Aile du néant compris : StackCustomUnselectable ne vise que TeamDark, et le jeu écrit « AllTeamMember - CasterServant » quand il veut l'exclure.
        if (att.alive !== false) this.heal(att, (lu.atk * PJ(lu, "talent.mult", nv(lu, 0.18, "Talent")) + PJ(lu, "talent.valeur", nv(lu, 240, "Talent"))) * (1 + lu.healB));
        // Trace « Sanctifié » : les autres alliés récupèrent 7 % de l'ATQ de Luocha + 93.
        if (T(lu, 2)) for (const x of [...this.equipe(), ...(this.nw ? [this.nw] : [])]) if (x !== att && x.alive !== false) this.heal(x, (lu.atk * PJ(lu, "a4.mult", 0.07) + PJ(lu, "a4.valeur", 93)) * (1 + lu.healB));
        // (texte du jeu : le soin « Sanctifié » n'existe qu'avec la trace ; doublon sans condition supprimé)
      }
      // Feixiao E2 : +1 point de Chimère volante à chaque ATQ de suivi alliée (6 fois par tour).
      if (kind === "fua" && this.has("feixiao")) {
        const fx = this.get("feixiao");
        if (E(fx, 2) && (fx.e2Tour || 0) < PJ(fx, "e2.cumuls", 6)) {
          fx.stacks = Math.min(12, fx.stacks + 1);
          fx.e2Tour = (fx.e2Tour || 0) + 1;
        }
      }
      // Cygne noir E6 : les attaques des coéquipiers ont 65 % de chances d'ajouter 1 Arcane.
      if (owner.name !== "blackswan" && E(this.get("blackswan"), 6)) { const bs = this.get("blackswan"); const ok = targets.map((t) => t[0]).filter((c) => appliqueSi(this, bs, 0.65, c)); if (ok.length) ajoutArcanes(this, 1, ok); } // chance de base : chances d'app. et RÉS aux effets
      if (this.has("feixiao") && !(a.name === "feixiao" && kind === "ult")) {
        const fx = this.get("feixiao");
        fx.stacks = Math.min(12, fx.stacks + 0.5);
        // Talent : après l'attaque d'un coéquipier, ATQ de suivi 110 % ATQ, 1 fois par tour de Feixiao.
        if (owner.name !== "feixiao" && !fx.fuaFaite) {
          fx.fuaFaite = true;
          this.fuaFeixiao = true;
        }
      }
    }
    this.check();
    if (attack && owner.name !== "acheron" && this.has("acheron")) acheronEx(this, targets.map((t) => t[0]));
    if (attack && owner.name !== "kafka" && this.has("kafka") && !a.dotEnCours) {
      const k = this.get("kafka");
      // une seule ATQ de suivi par attaque (action) d'un coéquipier, même si l'attaque touche en plusieurs coups
      const cleAtq = `${this.nActions || 0}|${owner.name}|${o.kind || ""}`;
      if (k.fua > 0 && !k.parti && !this.fuaKafkaEnCours && k.derniereAtq !== cleAtq) { // texte du jeu : un allié en Retrait (Khaslana) ne déclenche pas de suivi
        k.derniereAtq = cleAtq;
        this.fuaKafkaEnCours = true;
        k.fua -= 1;
        // M_Kafka_Passive (Avatar_Advanced_Kafka_00) : plusieurs cibles visées → une au hasard (Retarget ByRandom, MaxNumber 1), sinon la cible principale.
        let visee = targets[0] && targets[0][0];
        if (estZone && this.enc) {
          const v = targets.map(([x]) => this.enc.slot(x)).filter((e, i, l) => e && e.alive && !e.inselectable && l.indexOf(e) === i);
          if (v.length) visee = this.enc.cleDe(this.choice(v));
        }
        kafkaSuivi(this, k, visee);
        this.fuaKafkaEnCours = false;
      }
    }
    // Moze (talent) : un allié attaque la Proie → DGT additionnels 30 %, −1 charge, suivi tous les 3 points
    if (attack && g.proie > 0 && owner.name !== "moze" && !a.dotEnCours && this.allies.includes(owner) && targets.some((t) => t[0] === "boss")) {
      const mz = this.get("moze");
      if (mz && mz.alive && mz.charge > 0) mozeAttaqueAllie(this, mz);
    }
    if (attack && !a.dotEnCours && this.allies.includes(owner) && this.get("himeko")) this.himekoSuivi(); // Himeko : suivi si Charge max
    // La Grande Herta (talent, A2, A4) : chaque attaque alliée applique de l'Interprétation et rend de l'énergie (combat de boss)
    if (attack && !this.enc && !a.dotEnCours && this.allies.includes(owner)) {
      const hh = this.get("theherta");
      if (hh && hh.alive && hh.interp) hertaAttaque(this, hh, owner, targets);
    }
    if (attack && a.name === "blackswan" && T(a, 1) && (this.enc || targets.some((t) => t[0] === "boss"))) { const ok = (this.enc ? targets.map((t) => t[0]) : ["boss"]).filter((c) => appliqueSi(this, a, 0.65, c)); if (ok.length) ajoutArcanes(this, PJ(a, "a2.cumuls", 5), ok); } // trace « Inquiétude viscérale »
    // Seele E6 : Volée de papillons → DGT additionnels = 15 % des DGT de son ultime à chaque attaque.
    if (attack && this.g.papillons > 0 && targets.some((t) => t[0] === "boss")) this.pool -= this.g.papillonsDgt || 0;
    if (attack && owner.name !== "seele" && this.has("seele")) {
      const se = this.get("seele");
      // Talent (version renforcée) : un allié attaque une cible à ≤ 50 % PV → compétence gratuite, 1 fois par tour.
      if (se.renforce && se.alive && !se.autoFait && this.fracPV() <= 0.5 && !this.seeleEnCours) {
        se.autoFait = true;
        this.seeleEnCours = true;
        seeleCompetence(this, se, true);
        this.seeleEnCours = false;
      }
    }
    if (attack && owner.name !== "archer" && this.has("archer") && !this.archerEnCours) {
      const ar = this.get("archer");
      if (ar.charges > 0) {
        // Talent : 1 charge → ATQ de suivi 200 % ATQ sur la cible principale, +1 PC.
        ar.charges -= 1;
        this.archerEnCours = true;
        this.hit(ar, ar.atk * PJ(ar, "talent.mult", nv(ar, 2, "Talent")), "quantum", [[targets[0][0], 1, PJ(ar, "talent.robustesse", 10)]], { kind: "fua" });
        this.gagnePC(PJ(ar, "talent.pc", 1));
        this.gain(ar, PJ(ar, "talent.energie", 5)); // énergie de l'ATQ de suivi (prydwen.gg)
        this.archerEnCours = false;
      }
    }
    // Fardeau (Hanya) : toutes les 2 ATQ normales / compétences / ultimes sur la cible → +1 PC.
    // Bénédiction de Tingyun : DGT de foudre additionnels = 40 % de l'ATQ du béni (E4 : 60 %).
    if (attack && g.benedit > 0 && owner.name === g.beni && !this.tingEnCours) {
      const ty = this.get("tingyun");
      this.tingEnCours = true;
      this.hit(owner, owner.atk * (PJ(ty, "comp.mult", nv(ty, 0.4, "BPSkill")) + (E(ty, 4) ? PJ(ty, "e4.valeur", 0.2) : 0)), "light", [[targets[0][0], 1, 0]], { kind: "other", attack: false });
      this.tingEnCours = false;
    }
    if (g.fardeau > 0 && ["basic", "skill", "ult"].includes(kind) && targets.some((t) => t[0] === "boss") && !a.mem) {
      const hn = this.get("hanya");
      a.buffs.hanyaDgt = PJ(hn, "talent.duree", 2);
      g.fardeauCoups = (g.fardeauCoups || 0) + 1;
      if (g.fardeauCoups % 2 === 0) {
        this.gagnePC();
        g.fardeau -= 1;
        if (hn && T(hn, 3)) this.gain(hn, PJ(hn, "a6.energie", 2)); // trace « Résurrection »
        if (T(hn, 1)) a.buffs.hanyaAtq = 1; // trace « Consignation »
      }
    }
    if (attack && owner.name === "aglaea" && this.costu) {
      // Point de couture ; frapper la cible marquée → +30 % ATQ de foudre.
      if (g.couture === targets[0][0]) {
        this.hit(owner, owner.atk * PJ(owner, "talent.mult", nv(owner, 0.3, "Talent")), "light", [[targets[0][0], 1, 0]], { kind: "other", attack: false });
        if (E(owner, 1)) this.gain(owner, PJ(owner, "e1.energie", 20)); // E1 : +20 énergie par attaque d'Aglaé / de la Costumière sur la cible marquée
      }
      g.couture = targets[0][0];
      // E4 : quand Aglaé attaque, la Costumière gagne aussi un cumul de VIT du talent du mnémesprit
      if (E(owner, 4) && a === owner && this.costu && this.costu.alive) { costuVit(this, this.costu); if (owner.posture) aglaeVitPosture(this, owner); }
    }
    if (attack && g.apesanteur > 0 && targets.some((t) => t[0] === "boss")) {
      owner.apesN = Math.min(10, (owner.apesN || 0) + 1); // Acharnement : cumuls de l'allié qui attaque (10 max)
      // texte du jeu : cible attaquée en Apesanteur → action retardée de 4 % (8 fois par tour au plus)
      if ((g.apesRetards || 0) < 8) {
        g.apesRetards = (g.apesRetards || 0) + 1;
        if (!this.enc) this.boss.av += (0.04 * 10000) / this.boss.spd;
      }
    }
    if (attack && this.enc && g.apesanteur > 0) for (const c of new Set(targets.map((x) => x[0]))) { // par cible en rencontre
      const e = this.enc.slot(c);
      if (e && e.alive && e.malus && e.malus.apesanteur > 0 && (e.apesRetards || 0) < 8) {
        e.apesRetards = (e.apesRetards || 0) + 1;
        e.av += (0.04 * 10000) / e.spd;
      }
    }
    if (attack && this.has("herta")) hertaTalent(this);
    if (kind === "skill" && owner.name === "archer" && this.has("rin") && this.sp <= 3 && !this.get("rin").jointeFaite && !this.rinEnCours) {
      const rin = this.get("rin");
      rin.jointeFaite = true;
      this.rinEnCours = true;
      this.hit(rin, rin.atk * PJ(rin, "talent.mult", 3), "quantum", AOE(20), { kind: "fua" });
      this.hit(owner, owner.atk * PJ(rin, "talent.mult2", 3), "quantum", AOE(0), { kind: "fua", attack: false }); // robustesse : seule Rin retire 20 (Avatar_TohsakaRin_00_Insert_Phase02 Stance_All ; les coups d'Archer n'ont pas de robustesse)
      this.gagnePC(PJ(rin, "talent.pc", 4));
      this.rinEnCours = false;
    }
    if (attack && this.has("gilgamesh") && (owner.name === "gilgamesh" || owner.name === "saber") && !this.gilEnCours) {
      const gi = this.get("gilgamesh");
      if (++gi.attaquesGS >= 8) {
        gi.attaquesGS = 0;
        gilJointe(this);
      }
    }
    if (attack && this.elation && this.elation.length) apresAttaqueAllegresse(this, a, owner, kind, targets);
    if (attack && hn && hn.protocole === "aneant" && !o.hnLibre) {
      hn.charge += targets.length; // 1 charge par ennemi touché
      if (hn.charge >= (E(hn, 1) ? 6 : 9) && hn.libres < 2) {
        hn.charge = 0;
        hnLibre(this, hn);
      }
    }
    if (attack && kind === "fua" && this.has("aventurine") && sousMise(owner)) {
      const av = this.get("aventurine");
      if (av !== owner && av.alive && T(av, 3) && (av.bingo || 0) < 3) { av.bingo = (av.bingo || 0) + 1; avParis(this, av, 1); } // « Bingo ! » : même compteur que le talent (plafond 10, riposte à 7)
    }
    if (attack && this.has("robinest")) {
      const re = this.get("robinest");
      reEntrain(this, re, 1 + (g.invite === owner.name ? 2 : 0), owner);
    }
    if (attack && this.has("bladem") && this.get("bladem").courroux && owner.name !== "bladem") {
      g.lienInc = 2;
      bmCharge(this, this.get("bladem"));
    }
    if (attack && owner.name !== "cipher" && this.has("cipher") && targets[0][0] === "boss") {
      const ci = this.get("cipher");
      if (E(ci, 4)) this.hit(ci, ci.atk * PJ(ci, "e4.valeur", 0.5), "quantum", [["boss", 1, 0]], { kind: "other", attack: false });
      if (!ci.suiviFait && !this.cipherEnCours) {
        ci.suiviFait = true;
        this.cipherEnCours = true;
        // texte du jeu (AvatarSkillConfig 140604) : l'ATQ de suivi retire 20 de robustesse et rend 5 d'énergie
        this.hit(ci, ci.atk * (PJ(ci, "talent.mult", nv(ci, 1.5, "Talent")) + (E(ci, 6) ? PJ(ci, "e6.valeur", 3.5) : 0)), "quantum", [["boss", 1, PJ(ci, "talent.robustesse", 20)]], { kind: "fua", cd_bonus: T(ci, 3) ? PJ(ci, "a6.valeur", 1) : 0 });
        this.gain(ci, PJ(ci, "talent.energie", 5));
        if (E(ci, 1)) ci.buffs.cipherE1 = PJ(ci, "e1.duree", 2) + 1;
        this.cipherEnCours = false;
      }
    }
    if (attack && g.appat && owner.name !== "ashveil" && this.has("ashveil") && targets[0][0] === "boss" && !this.ashEnCours) {
      const as = this.get("ashveil");
      this.gain(as, PJ(as, "talent.energie", 8) / (1 + (as.err || 0)));
      if (as.charges > 0) {
        as.charges -= 1;
        ashSuivi(this, as);
      }
    }
    if (attack && g.deco === owner.name && this.has("cerydra") && !this.cerEnCours) {
      const ce = this.get("cerydra");
      if (["basic", "skill"].includes(kind) && !this.cerCopie && !oInit.contre) { // contre de la Calamité : pas une utilisation de compétence
        if (!(g.noblesse && kind === "skill")) cerCharge(this, ce, 1);
      }
      if (["basic", "skill"].includes(kind) && !oInit.contre && T(ce, 3)) this.gain(ce, PJ(ce, "talent.energie", 5)); // PointB3_RecoverEnergy : OnBeforeSkillUse, copie comprise
      if (g.noblesse && kind === "skill" && !this.cerCopie && owner.name !== "phainon") { // Phaénon : capacité entière rejouée, voir phCompetence
        // Coup de main, texte du jeu : la compétence du décoré est copiée et lancée une fois de plus (sans charge pour Cérydra), puis −6 charges.
        this.cerCopie = true;
        this.hit(a, base0, elem, targets, oInit);
        this.cerCopie = false;
        ce.charge -= 6;
        g.noblesse = ce.charge >= 6;
      }
      if (ce.addN > 0) {
        ce.addN -= 1;
        this.cerEnCours = true;
        this.hit(ce, ce.atk * (PJ(ce, "talent.mult", nv(ce, 0.6, "Talent")) + (E(ce, 6) ? 3 : 0)), "wind", [[targets[0][0], 1, 0]], { kind: "other", attack: false });
        this.cerEnCours = false;
      }
    }
    if (attack && g.partenaire === owner.name && this.has("dahlia")) dahliaSuivi(this, this.get("dahlia"));
    // Hyacine E1 (texte du jeu) : en Pétrichor, un allié qui vient d'attaquer récupère 8 % des PV max de Hyacine (soins de Hyacine : bonus compris)
    if (attack && !a.mem && kind !== "mem" && this.ica && this.has("hyacine") && this.allies.includes(owner)) {
      const hyE1 = this.get("hyacine");
      if (E(hyE1, 1) && hyE1.petrichor > 0 && !this.hyaE1En) {
        this.hyaE1En = true;
        hyaSoin(this, hyE1, owner, PJ(hyE1, "e1.soin", 0.08), 0);
        this.hyaE1En = false;
      }
    }
    // Le Dahlia E1 (texte du jeu) : après l'attaque d'un Partenaire de danse, réduction de robustesse fixe = 25 % de la robustesse max de la cible (10 min, 300 max), 1 fois par ennemi
    if (attack && !this.dahE1EnCours && this.has("dahlia") && E(this.get("dahlia"), 1) && (owner.name === g.partenaire || owner.name === "dahlia") && targets.length) {
      const cib = targets[0][0];
      const e1 = this.enc ? this.enc.slot(cib) : null;
      const cle = e1 || this;
      if (cle && !cle.dahE1Fait && !(cib === "boss" && this.broken)) {
        cle.dahE1Fait = true;
        const tm = e1 ? e1.toughMax : 800;
        this.dahE1EnCours = true;
        this.hit(owner, 0, owner.elem, [[cib, 0, Math.min(PJ(this.get("dahlia"), "e1.max", 300), Math.max(PJ(this.get("dahlia"), "e1.min", 10), PJ(this.get("dahlia"), "e1.robustesse", 0.25) * tm))]], { kind: "other", attack: false, ignore_weak: true });
        this.dahE1EnCours = false;
      }
    }
    if (attack && this.estBeni(owner.name)) g.fugueDef = 2;
    if (attack && g.folie > 0 && owner.name !== "ratio" && targets[0][0] === "boss" && !this.ratioEnCours) {
      g.folie -= 1;
      ratioSuivi(this, this.get("ratio"));
    }
    if (attack && this.has("jade") && (owner.name === g.agent || owner.name === "jade") && !this.jadeEnCours) {
      const jd = this.get("jade");
      if (owner.name === g.agent || (owner === jd && E(jd, 6))) { // E6 : Jade bénéficie aussi de l'effet Agent (sans perte de PV ni VIT)
        this.hit(jd, jd.atk * PJ(jd, "comp.mult", nv(jd, 0.25, "BPSkill")) * targets.length, "quantum", [[targets[0][0], 1, 0]], { kind: "other", attack: false, ...jadeOpts(this, jd) }); // texte du jeu : le coup additionnel profite des bonus de Jade
        if (owner !== jd) this.lose(owner, owner.max * 0.02, true);
        jadeCharge(this, jd, targets.length + (E(jd, 1) && targets.length <= 2 ? targets.length : 0)); // E1 : 1 ou 2 charges de plus pour 1 ou 2 cibles touchées
      }
    }
    if (this.compti && targets[0][0] === "boss" && !this.comptiTour) {
      const t = this.compti.owner;
      // Compti avance de 50 % : suivi allié sur la cible (talent) ; en Inflation, aussi ATQ normale / compétence / ultime.
      if (kind === "fua" || (t.inflation > 0 && ["basic", "skill", "ult"].includes(kind))) fwd(this, this.compti, PJ(t, "talent.avance", 0.5));
      if (kind === "fua" && E(t, 1)) g.debiteur = Math.min(PJ(t, "e1.cumuls", 2), (g.debiteur || 0) + 1);
    }
    if (attack && g.maitre && owner.name === g.maitre && this.has("march")) {
      const mc = this.get("march");
      marchCharge(this, mc, 1);
      if (E(mc, 2) && ["basic", "skill"].includes(kind) && !mc.e2Tour && !this.marchEnCours) {
        mc.e2Tour = true;
        this.marchEnCours = true;
        marchFrappe(this, mc, owner, PJ(mc, "e2.mult", 0.6), { kind: "fua", attack: false });
        this.gain(mc, PJ(mc, "e2.energie", 5)); // énergie du suivi d'E2 : 2 coups à 40 % + 60 % de 5 (Avatar_Mar_7th_10_Rank02_Insert_Phase02 ModifySPNew ; AvatarRankConfig 122402 Param [0.6, 5, 1, 15])
        marchCharge(this, mc, 1);
        this.marchEnCours = false;
      }
    }
    if (attack && owner.name !== "xueyi" && this.has("xueyi") && targets.some((t) => t[2] > 0)) xueyiKarma(this, this.get("xueyi"), 1);
    if (kind === "basic" && owner.name !== "bronya" && this.has("bronya")) {
      const br = this.get("bronya");
      const cible = targets[0][0];
      if (E(br, 4) && !br.e4Tour && this.hasWeak(cible, "wind")) {
        br.e4Tour = true;
        this.hit(br, br.atk * nv(br, 1, "Normal") * 0.8, "wind", [[cible, 1, 10]], { kind: "fua", cr_bonus: T(br, 1) ? 1 : 0 }); // 80 % des DGT d'ATQ normale de Bronya : CRIT garanti seulement avec la trace « Commandement »
      }
    }
    if ((attack || o.cap) && !dot && (kind === "basic" || o.commeBasique)) total += astraApresNormale(this, a, kind, o, targets, totalBoucle);
    if (this.fuaFeixiao) {
      this.fuaFeixiao = false;
      const fx = this.get("feixiao");
      const cible = targets[0][0];
      fxSuivi(this, fx, cible);
    }
    return total;
  }

  /** Pérégrine : le perso est-il « béni » par la Prière (E6 : tous les alliés pendant l'état Ardente) ? */
  estBeni(nom) {
    const fu = this.get("fugue");
    return !!fu && (nom === this.g.priere || (E(fu, 6) && fu.ardente > 0));
  }

  /** PÉN de RÉS / réductions de RÉS appliquées à toute l'équipe. */
  penEquipe(elem, allie = true) { // allie = false : Aha n'est pas un allié, il n'a que les baisses de RÉS des ennemis, pas les PÉN de l'équipe
    const g = this.g;
    let pen = 0;
    if (allie && g.numi > 0) pen += PJ(this.get("tribbie"), "comp.valeur", nv(this.get("tribbie"), 0.24, "BPSkill"));
    if (allie && g.rmult > 0) pen += PJ(this.get("ruanmei"), "ult.valeur", nv(this.get("ruanmei"), 0.25, "Ultra"));
    if (allie && g.conc > 0 && E(this.get("robin"), 1)) pen += 0.24; // Robin E1
    if (this.nw) pen += nv(this.get("castorice"), 0.2, "Ultra"); // territoire : RÉS −20 % (relevé avec le niveau de l'ultime)
    if (!this.enc && g.luoE6 > 0) pen += 0.2; // Luocha E6 : toutes les RÉS −20 %
    if (g.hysZone > 0 && E(this.get("hysilens"), 4)) pen += PJ(this.get("hysilens"), "e4.valeur", 0.2); // Hysilens E4
    if (!this.enc && g.avE2 > 0) pen += PJ(this.get("aventurine"), "e2.valeur", 0.12); // Aventurine E2 : toutes les RÉS −12 %
    if (!this.enc && g.swTous > 0) pen += g.swTousV || 0.13;
    if (!this.enc && g.swRes && g.swRes.tours > 0 && g.swRes.elem === elem) pen += 0.2;
    if (E(this.get("dahlia"), 2)) pen += PJ(this.get("dahlia"), "e2.valeur", 0.2);
    if (E(this.get("anaxa"), 2)) pen += PJ(this.get("anaxa"), "e2.valeur", 0.2);
    if (!this.enc && g.pelaE4 > 0 && elem === "ice") pen += PJ(this.get("pela"), "e4.valeur", 0.12); // Pela E4 : RÉS à la glace −12 %
    const jq = this.get("jiaoqiu");
    if (!this.enc && g.jq > 0 && E(jq, 6)) pen += 0.03 * (this.g.jqN || 0); // Jiaoqiu E6 : −3 % RÉS par cumul
    // Cygne noir E1 : RÉS au vent (Arcanes = Faille du vent) et à la foudre (Stupéfaction) −25 %.
    if (E(this.get("blackswan"), 1)) {
      // texte du jeu : Arcanes compte comme Faille du vent, Saignement, Brûlure et Stupéfaction → −25 % de RÉS vent, physique, feu ET foudre
      const arc = this.dots.arcanes || (this.enc && Object.values(this.dots).some((d) => d.arc));
      if (arc && (elem === "wind" || elem === "phys" || elem === "fire" || elem === "light")) pen += 0.25;
      else {
        if (elem === "light" && Object.keys(this.dots).some((k) => k.startsWith("choc:"))) pen += 0.25;
        if (elem === "fire" && Object.keys(this.dots).some((k) => k.startsWith("charbons"))) pen += 0.25;
      }
    }
    return pen;
  }

  /** Charbons ardents de Jiaoqiu : 5 cumuls au plus (9 à l'E6). */
  cumulsJiaoqiu() {
    const jq = this.get("jiaoqiu");
    return jq ? (E(jq, 6) ? 9 : 5) : 0;
  }

  /** Vulnérabilité des Charbons ardents : 15 % + 5 % par cumul au-delà du premier. */
  vulnJiaoqiu() {
    if (this.enc && !this.malE) return 0; // rencontre : par ennemi (malusCoup, encRupture)
    if (!(this.g.jq > 0) || !(this.g.jqN > 0)) return 0;
    const jq = this.get("jiaoqiu");
    return PJ(jq, "talent.valeur", nv(jq, 0.15, "Talent")) + PJ(jq, "talent.valeur2", nv(jq, 0.05, "Talent")) * (this.g.jqN - 1); // texte du jeu : 15 % à 1 cumul, +5 % par cumul suivant
  }

  /** PV restants de la phase en cours (0..1). */
  fracPV() {
    return Math.max(0, Math.min(1, this.pool / this.H));
  }

  /** Multiplicateur des DGT infligés par le boss (Luocha E4, Jiaoqiu E4). */
  reducBoss(attaqueAtq = true) {
    let f = 1;
    if (attaqueAtq && this.g.bugAtk > 0) f *= 1 - PJ(this.get("silverwolf"), "talent.valeur", 0.1); // Bug de Louve d'argent : ATQ −10 %
    if (this.g.affaibli > 0) f *= 1 - PJ(this.get("cipher"), "comp.valeur2", 0.1); // Affaiblissement (Cipher)
    if (this.enc || this.g.tech) f *= (1 - (attaqueAtq ? techSomme(this, "atk") : 0)) * (1 - techSomme(this, "dgt")); // techniques (Huohuo, Natasha)
    const lu = this.get("luocha");
    if (lu && E(lu, 4) && (lu.buffs.field || 0) > 0) f *= 0.88;
    if (attaqueAtq && this.g.jqZone > 0 && E(this.get("jiaoqiu"), 4)) f *= 0.85;
    if (attaqueAtq && this.g.fouetAtk > 0) f *= 0.85; // Gallagher, Coup de fouet : ATQ de la cible −15 %
    if (attaqueAtq && this.g.hysZone > 0) f *= 1 - nv(this.get("hysilens"), 0.15, "Ultra");
    return f;
  }

  /** Rupture de faiblesse d'un ennemi : Charge de Himeko, E4 de Ruan Mei. */
  surRupture(par, e = null) {
    // Le Fossoyeur (texte du jeu) : la cible en Confrontation subit une Rupture (par n'importe qui) → +1 Avantage en poche, fin de la Confrontation
    const bhr = this.get("boothill");
    if (bhr && this.g.confront > 0) bhPoche(this, bhr);
    if (par && par.lcSoinRupt) this.heal(par, par.max * par.lcSoinRupt); // Pionnier
    if (par && par.lcEnergieRupt) this.gain(par, par.lcEnergieRupt); // Voleur de météorite filante
    const mcd = this.get("mcdestru");
    if (mcd && par === mcd && mcd.ruptN < 2) {
      mcd.ruptN += 1;
      if (T(mcd, 2)) mcd.df += PJ(mcd, "a4.valeur", 0.1) * (mcd.bdef || mcd.df / 2); // trace « Ténacité » : DÉF +10 % par cumul (texte du jeu : seulement avec la trace ; la ligne en double a été supprimée)
    }
    const mch = this.get("mcharmo");
    if (mch) {
      this.gain(mch, PJ(mch, "talent.energie", 10));
      if (T(mch, 3)) retarder(this, PJ(mch, "a6.valeur", 0.3), e ? [e] : null); // trace « Chapeau bas »
    }
    const rp = this.get("rappa");
    if (rp) {
      const poser = () => { this.g.rappaBrk = PJ(rp, "a6.duree", 2); };
      if (e) avecMalusDe(this, e, poser); else poser();
      // Trace « Hauteurs célestes » : ennemi élite → +1 charge de plus et +10 énergie.
      rp.charge = Math.min(PJ(rp, "talent.cumuls", 10) + (E(rp, 6) ? PJ(rp, "e6.cumuls", 5) : 0), rp.charge + 1 + (T(rp, 1) ? PJ(rp, "a2.cumuls", 1) : 0));
      if (T(rp, 1)) this.gain(rp, PJ(rp, "a2.energie", 10));
    }
    const sw = this.get("silverwolf");
    if (sw && T(sw, 1) && appliqueSi(this, sw, sw.renforce ? 1 : 0.65)) {
      const poser = () => { this.g[["bugAtk", "bugDef", "bugVit"][Math.floor(this.rand() * 3)]] = 4; };
      if (e) avecMalusDe(this, e, poser); else poser();
    }
    const su = this.get("sushang");
    if (su) {
      // texte du jeu : VIT +20 % pendant 2 tours à chaque Rupture (E6 : 2 cumuls), durée relancée
      if (su.vitN < (E(su, 6) ? 2 : 1)) {
        su.vitN += 1;
        su.vitUnite = PJ(su, "talent.valeur", nv(su, 0.2, "Talent")) * su.vitBase;
        changerVit(su, su.vitUnite);
      }
      su.buffs.suVit = this.acteur === su ? PJ(su, "talent.duree", 2) + 1 : PJ(su, "talent.duree", 2);
    }
    const rm = this.get("ruanmei");
    if (rm && E(rm, 4)) rm.buffs.rmE4 = 3;
    const hm = this.get("himeko");
    if (hm) {
      hm.charge = Math.min(PJ(hm, "talent.cumuls", 3), hm.charge + 1 + (E(hm, 4) && par === hm && hm.lastSkill ? 1 : 0));
      // texte du jeu : le suivi part quand une cible alliée attaque et que la Charge est au maximum (voir hit())
    }
  }

  /** Talent de Himeko : Charge au maximum + attaque alliée → ATQ de suivi 140 % sur tous, +10 énergie, Brûlure (A2), E1. */
  himekoSuivi() {
    const hm = this.get("himeko");
    if (!hm || !hm.alive || hm.charge < PJ(hm, "talent.cumuls", 3) || this.himekoEnCours) return;
    this.himekoEnCours = true;
    hm.charge = 0;
    this.hit(hm, hm.atk * PJ(hm, "talent.mult", nv(hm, 1.4, "Talent")), "fire", AOE(PJ(hm, "talent.robustesse", 10)), { kind: "fua" });
    himekoBrulure(this, hm, tousEnnemis(this)); // trace « Feu d'étoile » : après une attaque
    this.gain(hm, PJ(hm, "talent.energie", 10)); // énergie du suivi
    if (E(hm, 1)) {
      if (!((hm.buffs.e1Vit || 0) > 0)) changerVit(hm, PJ(hm, "e1.valeur", 0.2) * hm.vitBase);
      hm.buffs.e1Vit = 3;
    }
    this.himekoEnCours = false;
  }

  breakArm(k, par = null, elem = null) {
    const arm = this.arms[k];
    arm.br = true;
    arm.t = 0;
    if (par) this.degatsRupture(par, elem, 60, k);
    this.surRupture(par);
    this.tough -= 70;
    this.pool -= 0.03 * this.H;
    if (this.frag) for (const x of this.equipe()) this.heal(x, x.max * 0.3);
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
  degatsRupture(u, elem, robMax, tgt = "boss", facteur = 1, sansTalent = false) {
    if (this.enc) return encRupture(this, u, elem, robMax, tgt, facteur);
    const mult = (x, el) => {
      // Brigade de fer 4p : Rupture ≥ 150 % → DGT de rupture ignorent 10 % de DÉF.
      const ignC = x.cavalerie > 0 && x.brk >= 1.5 ? 0.1 : 0;
      const defm = 100 / ((90 + 20) * (1 - ignC) + 100);
      const resm = 1 - RES[el] + (this.g.numi > 0 ? PJ(this.get("tribbie"), "comp.valeur", nv(this.get("tribbie"), 0.24, "BPSkill")) : 0) + (this.g.rmult > 0 ? PJ(this.get("ruanmei"), "ult.valeur", nv(this.get("ruanmei"), 0.25, "Ultra")) : 0) + (this.nw ? nv(this.get("castorice"), 0.2, "Ultra") : 0);
      const rp = this.get("rappa");
      const vuln = 1 + (this.g.zone > 0 ? PJ(this.get("tribbie"), "ult.valeur", 0.3) : 0) + this.vulnJiaoqiu() + (this.g.besot > 0 ? PJ(this.get("gallagher"), "talent.valeur", nv(this.get("gallagher"), 0.12, "Talent")) : 0) + (this.g.embrume > 0 ? 0.25 : 0)
        + (rp && this.g.rappaBrk > 0 && T(rp, 3) ? PJ(rp, "a6.valeur", 0.02) + Math.min(PJ(rp, "a6.max", 0.08), Math.max(0, Math.floor((rp.atk - PJ(rp, "a6.seuil", 2400)) / 100)) * PJ(rp, "a6.valeur2", 0.01)) : 0);
      const nw = tgt === "boss" ? this.nweak() : 2;
      const bossm = (this.broken ? 2.0 : 0.5) * (0.8 + 0.05 * nw) * (this.broken ? 1.0 : 0.9);
      const fu = this.get("fugue");
      const bonusFu = (fu ? (this.estBeni(x.name) ? PJ(fu, "comp.valeur", nv(fu, 0.3, "BPSkill")) : 0) + ((x.buffs && x.buffs.fugueBrk) > 0 && T(fu, 3) ? (fu.brk >= 2.2 ? PJ(fu, "a6.valeur2", 0.12) : PJ(fu, "a6.valeur", 0.06)) * Math.min(2, x.fugueN || 1) : 0) : 0)
        + ((x.buffs && x.buffs.dahBrk) > 0 ? this.g.dahBrkV || 0 : 0)
        + (this.g.soutienScene > 0 ? PJ(this.get("mcharmo"), "ult.valeur", 0.3) : 0) + (E(this.get("mcharmo"), 4) && x.name !== "mcharmo" ? PJ(this.get("mcharmo"), "e4.valeur", 0.15) * this.get("mcharmo").brk : 0);
      const ignE = Math.min(1, (x.defIgn || 0) + ignC + ((x.defIgnKind && x.defIgnKind.rupture) || 0));
      const defm2 = 100 / ((90 + 20) * (1 - ignE) + 100);
      const vulnG = this.g.vulnGen || 0;
      const kindB = (x.dmgKind && x.dmgKind.rupture) || 0; // « DGT de rupture +X % » (équipement)
      return (defm2 / defm) * (1 + vulnG / vuln) * (1 + kindB) * NIV80 * MULT_ELEM[el] * (0.5 + robMax / 40) * (1 + x.brk + bonusFu + ((x.buffs && x.buffs.lingE2) > 0 ? 0.4 : 0)) * (fu && E(fu, 4) && this.estBeni(x.name) ? PJ(fu, "e4.valeur", 1.2) : 1) * (1 + (x.dgtRupture || 0)) * defm * resm * vuln * bossm * (x.over > 0 ? 0.1 : 1); // dgtRupture : Luciole, DGT de rupture +20 % pendant l'attaque renforcée
    };
    let total = facteur * mult(u, elem);
    const rm = this.get("ruanmei");
    // Talent de Ruan Mei : 120 % de DGT de rupture de glace (E6 : +200 %).
    // E4 : effet de Rupture +100 % pendant 3 tours après une Rupture de faiblesse.
    if (rm && !sansTalent) {
      const brk0 = rm.brk;
      if ((rm.buffs.rmE4 || 0) > 0) rm.brk += 1;
      total += (PJ(rm, "talent.mult", nv(rm, 1.2, "Talent")) + (E(rm, 6) ? 2 : 0)) * mult(rm, "ice");
      rm.brk = brk0;
    }
    this.pool -= total;
    this.say(`DGT de rupture (${elem}) : ${Math.round(total)}`);
  }

  pop() {
    const parRobustesse = this.tough <= 0 && this.casseur ? this.casseur : null;
    this.frag = false;
    this.broken = true;
    if (parRobustesse) this.degatsRupture(this.casseur.u, this.casseur.elem, 800);
    if (parRobustesse) this.surRupture(parRobustesse.u);
    const fug = this.get("fugue");
    if (fug) {
      this.g.marque = this.g.marqueMax || 320;
      if (T(fug, 1)) this.boss.av += (PJ(fug, "a2.avance", 0.15) * 10000) / this.boss.spd; // trace « Renaissance de Verdoyaume »
      if (E(fug, 2)) this.gain(fug, PJ(fug, "e2.energie", 3));
      for (const x of this.allies) if (x !== fug) {
        x.fugueN = (x.buffs.fugueBrk || 0) > 0 ? Math.min(2, (x.fugueN || 1) + 1) : 1; // texte du jeu (A6) : cumulable 2 fois
        x.buffs.fugueBrk = 3;
      }
    }
    this.casseur = null;
    this.bubble = 0;
    this.pool -= 0.15 * this.H;
    this.boss.av += (0.5 * 10000) / this.boss.spd; // action retardée
    this.say("RUPTURE : bulle éclatée, −15 % PV, tous les ultimes partent");
    for (const a of this.allies) if (a.alive && !a.parti) KITS[a.name].ult(this, a, true);
  }

  /* --------------------------- tour du boss --------------------------- */

  /** DGT sur la durée : chaque effet frappe au début du tour du boss. */
  dotsTick(cible = "boss") {
    this.hysRaz(cible);
    this.tourEnnemiEnCours = cible;
    for (const [k, d] of Object.entries(this.dots)) {
      if ((d.cible || "boss") !== cible) continue;
      this.dotFrappe(d, 1);
      if (d.tick) d.tick(this, d);
      d.tours -= 1;
      if (d.tours <= 0) delete this.dots[k];
    }
    this.tourEnnemiEnCours = null;
  }

  /** Nombre de DoT sur une cible (emplacement, ou ennemi en mode rencontre). */
  nbDotsSur(t) {
    if (this.enc) {
      const e = this.enc.slot(t);
      if (!e) return 0;
      let n = 0;
      const D = this.dotsBrut || this.dots;
      for (const k in D) if (D[k].ennemi === e) n++;
      return n;
    }
    let n = 0;
    for (const k in this.dots) if ((this.dots[k].cible || "boss") === t) n++;
    return n;
  }

  /** Compteur de la zone de Hysilens (8 DGT au plus par cible) : remis à zéro au début du tour de la cible, ou pour toutes après une attaque alliée. */
  hysRaz(cle = null) {
    if (!this.hysCpt || cle === null) this.hysCpt = new Map();
    else this.hysCpt.delete(cle);
  }

  dotFrappe(d, fraction) {
    const src = d.src;
    // Mode rencontre : le DoT reste sur l'ennemi où il a été posé (les emplacements bougent quand un ennemi tombe).
    if (this.enc && d.ennemi && !d.ennemi.alive) return;
    const cible = this.enc && d.ennemi ? this.enc.cleDe(d.ennemi) : d.cible || "boss"; // emplacement actuel de l'ennemi (ou l'ennemi lui-même hors des 3 emplacements)
    const base = (typeof d.mult === "function" ? d.mult(this, d) : d.mult) * src.atk * fraction;
    if (d.choc && E(src, 4)) this.gain(src, 2); // Kafka E4 : +2 énergie à chaque DGT de Stupéfaction
    if (d.guinai && fraction === 1) {
      // Guinaifen : Baiser enflammé (DGT subis +7 % par cumul) après chaque tic de Brûlure.
      const poser = () => {
        this.g.baiser = Math.min(E(src, 6) ? 4 : PJ(src, "talent.cumuls", 3), (this.g.baiser || 0) + 1);
        this.g.baiserTours = PJ(src, "talent.duree", 3);
      };
      if (this.enc && d.ennemi) avecMalusDe(this, d.ennemi, poser); else poser();
      if (E(src, 4)) this.gain(src, PJ(src, "e4.energie", 2));
    }
    const bonus = (d.bonus || 0) + (this.g.dotBonus || 0) + dotPersoDe(src);
    // « DoT subis +X % » et « DGT subis pendant leur tour » : vulnérabilité (même catégorie que les
    // autres DGT subis, additionnée), pas bonus de DGT. Kafka E1 (30 %, après chacune de ses
    // attaques), Sampo (30 %), Envoûtement du cône de Hysilens (5 % par malus, 30 % max),
    // Épiphanie du Cygne noir (25 % pendant le tour de l'ennemi).
    const surCible = this.enc && d.ennemi ? d.ennemi : null;
    const epi = !this.bsEpiTous && this.tourEnnemiEnCours && (surCible ? surCible === this.tourEnnemiEnCours && surCible.epi > 0 : this.g.epiphanie > 0);
    const vulnDot = ((surCible ? surCible.kafkaE1 > 0 : this.g.kafkaE1 > 0) ? 0.3 : 0) + (this.g.dotVuln > 0 ? this.g.dotVulnV || 0.3 : 0) + (this.g.vulnDotLc || 0) + (this.g.lcEnvout ? this.envoutement(d.cible) : 0) + (epi ? 0.25 : 0);
    const e1 = E(this.get("hysilens"), 1) ? PJ(this.get("hysilens"), "e1.valeur", 1.16) : 1; // Hysilens E1 : DoT des alliés ×1,16
    this.hit(src, base, d.elem, [[cible, 1, 0]], { kind: "dot", attack: false, dot: true, dmg_bonus: bonus, vuln_add: vulnDot, def_ign: d.ign ? d.ign(this, d) : 0, extra_mult: d.rupture ? 1 : e1, rupture: !!d.rupture });
    // Talent de Cygne noir : chaque instance de DoT a 65 % de chances d'ajouter 1 Arcane (à cette cible).
    if (this.has("blackswan") && (!d.arc || (this.enc && this.get("blackswan").renforce))) { const c = this.enc ? cible : d.cible || "boss"; if (appliqueSi(this, this.get("blackswan"), 0.65, c)) ajoutArcanes(this, 1, [c]); } // chance de base
    // Zone de Hysilens : chaque DoT subi par un ennemi de la zone → 80 % ATQ de DoT physique sur lui,
    // 8 fois au plus par cible entre deux remises à zéro (début de son tour, ou attaque d'un allié).
    const hy = this.get("hysilens");
    if (hy && this.g.hysZone > 0 && !d.hysZone) {
      const cle = surCible || d.cible || "boss";
      const n = (this.hysCpt && this.hysCpt.get(cle)) || 0;
      if (n < (E(hy, 6) ? 12 : 8)) {
        (this.hysCpt ||= new Map()).set(cle, n + 1);
        this.dotFrappe({ src: hy, elem: "phys", mult: PJ(hy, "ult.mult2", nv(hy, 0.8, "Ultra")) * (E(hy, 6) ? PJ(hy, "e6.valeur", 1.2) : 1), cible: d.cible || "boss", ennemi: d.ennemi, hysZone: true }, 1);
      }
    }
  }

  /** Fait exploser immédiatement les DoT présents (tous, ou ceux d'une cible). */
  detoner(fraction, cible = null) {
    const e = cible && this.enc ? this.enc.slot(cible) : null;
    if (cible && this.enc && !e) return;
    for (const d of Object.values(this.dots)) {
      if (cible && (this.enc ? d.ennemi !== e : (d.cible || "boss") !== cible)) continue;
      this.dotFrappe(d, fraction);
      if (d.arc && this.enc && d.src.renforce) d.n = Math.min(50, d.n || 0); // OnCustomEvent : l'excédent se dissipe aussi après une explosion
    }
  }

  poserDot(cle, d) {
    this.dots[cle] = { ...(this.dots[cle] || {}), ...d };
  }

  bossTurn(autoriseFlo = false) {
    this.dotsTick();
    if (this.g.baiserTours > 0) this.g.baiserTours -= 1;
    if (this.g.gel) {
      // Gel (Gepard) : DGT de glace au début du tour, puis le tour est perdu.
      const { src, mult } = this.g.gel;
      this.g.gel = null;
      this.hit(src, (src.name === "jingliu" && src.renforce ? src.max : src.atk) * mult, "ice", [["boss", 1, 0]], { kind: "other", attack: false }); // Jingliu renforcée : le gel inflige des % de ses PV max (texte du jeu)
      if (E(src, 2) && src.name === "gepard") this.boss.spd *= 1 - PJ(src, "e2.valeur", 0.2); // E2 « Froid persistant » : VIT −20 % pendant 1 tour après le dégel (la VIT est recalculée à l'action suivante)
      this.say("boss gelé : tour perdu");
      return;
    }
    if (this.g.papillons > 0) this.g.papillons -= 1;
    if (this.g.archerE2 > 0) this.g.archerE2 -= 1;
    const rmF = this.get("ruanmei");
    if (this.broken && autoriseFlo && rmF && this.g.rmult > 0 && !this.floFait) {
      // Ultime de Ruan Mei, texte du jeu : « Floraison incomplète » à la tentative de sortie de Rupture : l'état est
      // prolongé, l'action retardée de 20 % de l'effet de Rupture de Ruan Mei + 10 %, DGT de rupture = 50 % des siens (1 fois par Rupture).
      this.floFait = true;
      this.floRetard = Math.min(1.5, 0.2 * rmF.brk + 0.1) * 10000 / this.boss.spd;
      this.degatsRupture(rmF, "ice", 800, "boss", 0.5, true);
      this.say("Floraison incomplète : Rupture prolongée, action retardée");
      return;
    }
    if (this.broken) {
      this.broken = false;
      this.floFait = false;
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
    // Ralentissements (Welt, Dan Heng) : VIT du boss réduite.
    const lent = (this.g.lent > 0 ? this.g.lentV ?? 0.1 : 0) + (this.g.prison > 0 ? 0.1 : 0) + (this.g.apesanteur > 0 ? 0.05 : 0) + (this.g.bugVit > 0 ? PJ(this.get("silverwolf"), "talent.valeur3", 0.06) : 0);
    for (const k of ["swDef", "bugAtk", "bugDef", "bugVit", "swTous", "fletri", "dahVuln", "anaxaDef", "rappaBrk", "murmure", "foxVuln", "mcVuln"]) if (this.g[k] > 0) this.g[k] -= 1;
    if (this.g.swRes && this.g.swRes.tours > 0) this.g.swRes.tours -= 1;
    if (this.g.sublime > 0) this.g.sublime = 0;
    if (this.g.implant) for (const e of Object.keys(this.g.implant.boss)) if (this.g.implant.boss[e] > 0) this.g.implant.boss[e] -= 1;
    const lentT = lent + techSomme(this, "vit"); // technique de Dr Ratio
    if (this.g.tech) for (const m of this.g.tech) m.n -= 1;
    if (this.g.provoc && this.g.provoc.n > 0) this.g.provoc.n -= 1;
    if (lentT) this.boss.spd *= 1 - Math.min(0.5, lentT);
    for (const k of ["lent", "prison", "apesanteur", "weltVuln", "fugueDef", "pela", "jq", "besot", "fouetAtk", "nerfs", "hysVuln", "michaDef", "guinaiE1"]) if (this.g[k] > 0) this.g[k] -= 1;
    this.g.apesRetards = 0;
    this.g.fxCtrlVu = false; // A6 de Fu Xuan : l'effet vaut pour l'action ennemie en cours seulement
    if (!(this.g.apesanteur > 0)) for (const x of this.allies) x.apesN = 0; // fin de l'Apesanteur : cumuls d'Acharnement perdus
    if (!(this.g.jq > 0)) this.g.jqN = 0; // Charbons ardents : durée 2 tours, cumuls perdus à l'expiration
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
    const live = this.cibles(); // alliés présents + Mem (« en Retrait » : hors d'atteinte)
    // Réduction par la DÉF de la cible (formule standard, boss niveau 90 : 200 + 10 × 90 = 1100).
    // Le Python d'origine l'avait inversée ; corrigée des deux côtés, le
    // calage sur les runs réelles reste dans le bruit (voir PROJET.md).
    const defm = (a) => 1 - dfEff(a) / (dfEff(a) + 1100);
    const fA = this.reducBoss(true);
    const fP = this.reducBoss(false);
    const r = (a) => this.reducSubie(a);
    let cibles = [];
    if (act === "stay") {
      const a = this.cibleBoss(live);
      cibles = [a];
      this.lose(a, (BOSS_ATK * 4 * defm(a) * fA + (this.frag ? a.max * 0.15 * fP : 0)) * r(a));
    } else if (act === "bury") {
      cibles = live;
      // Attaque de zone : DGT par cible fixes (12 × ATQ répartis sur une équipe de 4), même si
      // des alliés sont absents (Retrait de Khaslana, persos à terre).
      for (const a of live) this.lose(a, (((BOSS_ATK * 12) / 4) * defm(a) * fA + (this.frag ? a.max * 0.15 * fP : 0)) * r(a));
    } else if (act === "mourn") {
      cibles = this.sample(live, Math.min(3, live.length));
      for (const a of cibles) this.lose(a, a.max * 0.3 * fP * r(a));
    } else if (act === "aoe") {
      cibles = live;
      for (const a of live) this.lose(a, a.max * 0.8 * fP * r(a));
    }
    this.apresAttaqueEnnemie("boss", cibles);
    // Cygne noir E4 : +8 énergie au début du tour d'un ennemi sous Épiphanie (1 fois par Épiphanie).
    const bsw = this.get("blackswan");
    if (bsw && E(bsw, 4) && this.g.epiphanie > 0 && !this.g.bsE4) {
      this.g.bsE4 = true;
      this.gain(bsw, 8);
    }
    for (const a of live) this.gain(a, 10);
  }

  armTurn() {
    if (this.g.implant) for (const c of ["L", "R"]) for (const e of Object.keys(this.g.implant[c])) if (this.g.implant[c][e] > 0) this.g.implant[c][e] -= 1;
    this.dotsTick("L");
    this.dotsTick("R");
    for (const k of ["L", "R"]) if (this.arms[k].br) this.arms[k] = { t: 60, br: false };
    const live = this.cibles(); // alliés présents + Mem (« en Retrait » : hors d'atteinte)
    for (let i = 0; i < 2; i++) {
      const a = this.cibleBoss(live);
      this.lose(a, (BOSS_ATK * 3 * (1 - dfEff(a) / (dfEff(a) + 1100)) * this.reducBoss(true) + (this.frag ? a.max * 0.08 * this.reducBoss(false) : 0)) * this.reducSubie(a, "bras"));
      this.apresAttaqueEnnemie(i === 0 ? "L" : "R", [a]);
    }
  }

  /**
   * Un allié est la cible d'une capacité d'un coéquipier (buff, soin, bouclier) : Phaénon
   * gagne 1 Flamme divine et DGT CRIT +30 % 3 tours ; soin ou bouclier → Feu interne (+45 % DGT,
   * 4 tours, 1 fois par tour).
   */
  /**
   * Malus infligé à un allié par l'ennemi (prêt pour les ennemis qui en infligent ; le boss du Nœud 2
   * n'inflige que Mort hâtée, indissipable, et Râle d'agonie, qui part avec le soin de la Surcharge).
   * m = { nom, chance (base), controle, dot, dissipable }. Résistances : RÉS aux effets (dont les
   * traces de Hyacine et de Yanqing sous Osmose), RÉS au contrôle (traces de Luocha, Hook, Clara,
   * Dan Heng • IL, Lynx, Herta), aux DoT (Arlan) ; Mydei sous Vendetta immunisé au contrôle ; Yukong
   * bloque 1 malus tous les 2 tours ; Matrice de Fu Xuan : le contrôle déjà subi est ensuite résisté.
   */
  malusAllie(u, m) {
    if (m.controle && u.name === "mydei" && T(u, 2) && u.vendetta) return false; // « Trente tyrans »
    if (m.controle && u.khaslana) return false; // talent de Khaslana : « immunisé aux malus de contrôle »
    const fx = this.get("fuxuan");
    if (m.controle && fx && T(fx, 3) && this.g.matrice > 0) {
      if (this.g.fxCtrlVu) return false; // « Liu Ren et le cycle sexagésimal »
      this.g.fxCtrlVu = true;
    }
    const res = (u.resEff || 0) + (u.name === "yanqing" && T(u, 2) && (u.buffs.osmose || 0) > 0 ? PJ(u, "a4.valeur", 0.2) : 0);
    const p = (m.chance ?? 1) * (1 - res) * (1 - (m.controle ? u.resCtrl || 0 : 0)) * (1 - (m.dot ? u.resDot || 0 : 0));
    if (this.rand() >= p) return false;
    if (u.blocage && !((u.buffs.blocageCd || 0) > 0)) { // Yukong : 1 malus bloqué, une fois tous les 2 tours
      u.buffs.blocageCd = 3;
      return false;
    }
    (u.malus || (u.malus = [])).push(m);
    return true;
  }
  /**
   * Un ennemi est vaincu par l'action de `par` (ici seulement le boss, à la toute fin : les bras se
   * brisent sans mourir). Effets de traces prêts pour les combats à plusieurs vagues.
   */
  ennemiVaincu(par) {
    const tueur = par && (par.mem ? par.owner : par);
    const ka = this.get("kafka");
    if (ka && T(ka, 2) && Object.values(this.dots).some((d) => d.choc)) this.gain(ka, 5); // « Pillage »
    const hy = this.get("hanya");
    if (hy && T(hy, 2) && this.g.fardeau > 0 && (this.g.fardeauPcVaincu || 0) < 1) { // « Au-delà »
      this.g.fardeauPcVaincu = (this.g.fardeauPcVaincu || 0) + 1;
      this.gagnePC();
    }
    if (!tueur) return;
    for (const l of tueur.lcTue || []) {
      // Cônes « en éliminant un ennemi » : bonus de stat (cumuls / durée) ou soin.
      if (l.t === "soinAtk") { this.heal(tueur, l.v * tueur.atk); continue; }
      const actifs = (tueur.lcTemp || []).filter((b) => b.tag === l && b.fin > (tueur.toursJoues || 0));
      if (actifs.length >= l.max) { actifs.sort((x, y) => x.fin - y.fin)[0].fin = (tueur.toursJoues || 0) + l.tours; continue; }
      if (l.t === "spdPct") changerVit(tueur, l.v * tueur.vitBase);
      else this.effetGenerique(tueur, l.t, l.v);
      (tueur.lcTemp ||= []).push({ t: l.t === "spdPct" ? "spd" : l.t, v: l.t === "spdPct" ? l.v * tueur.vitBase : l.v, fin: (tueur.toursJoues || 0) + l.tours, tag: l });
    }
    if (tueur.name === "seele" && T(tueur, 1)) { // « Ombre dans la nuit » : +50 % DGT, 3 cumuls, 3 tours
      tueur.seeleOmbre = Math.min(PJ(tueur, "a2.cumuls", 3), (tueur.seeleOmbre || 0) + 1);
      tueur.buffs.seeleOmbre = 3;
    }
    if (tueur.name === "serval" && T(tueur, 3)) tueur.buffs.servalManiaque = 2; // « Maniaque » : ATQ +20 %
    if (tueur.name === "arlan" && T(tueur, 1) && (tueur.hp - tueur.over) / tueur.max <= 0.3) this.heal(tueur, PJ(tueur, "a2.valeur", 0.2) * tueur.max); // « Second souffle »
  }
  /** Dissipe jusqu'à n malus dissipables de l'allié u. */
  dissiper(u, n = 1) {
    const l = u.malus || [];
    let k = 0;
    for (let i = l.length - 1; i >= 0 && k < n; i--) if (l[i].dissipable !== false) {
      if (l[i].vit) changerVit(u, l[i].vit); // Emprisonnement dissipé : VIT rendue
      if (l[i].df) u.df += l[i].df; // DÉF − dissipée : DÉF rendue
      if (l[i].atk) u.atk += l[i].atk;
      if (l[i].dmg) u.dmg += l[i].dmg;
      l.splice(i, 1);
      k++;
    }
    return k;
  }
  /** Capacité d'une unité sur des alliés. `vise` : ils sont la cible de la capacité (TargetInfo du jeu) ; sinon ils n'en reçoivent que le soin ou le bouclier. */
  cibler(src, cibles, soinOuBouclier = false, vise = true) {
    for (const x of cibles) {
      if (vise && x.name === "danheng" && x !== src && !(x.cdTalent > 0)) {
        x.penPrete = true;
        x.cdTalent = E(x, 2) ? 1 : PJ(x, "talent.duree", 2);
      }
      if (x.name === "aion" && soinOuBouclier && T(x, 2) && x !== src && !x.soinSouh) {
        x.soinSouh = true; // texte du jeu (A4) : soin OU bouclier d'un coéquipier → +1 Souhaissence (1 fois, remis à zéro à l'ultime)
        x.souh = Math.min(10, x.souh + 1);
      }
      if (x.name !== "phainon" || x === src || x.khaslana) continue;
      if (vise) {
        phFlammes(this, x, 1);
        if (!src || src.name !== "draco") x.buffs.phCd = 3; // DGT CRIT : seulement si la source est un personnage de l'équipe (Phainon_00_Passive_AsSkillTarget)
      }
      if (soinOuBouclier && !x.feuFait && T(x, 2)) {
        x.feuFait = true;
        x.buffs.feuInterne = 4;
      }
    }
  }

  /** Unités que les ennemis peuvent viser : alliés présents et Mem (mnémesprit sur le terrain). */
  cibles() {
    let l = this.allies.filter((a) => a.alive && !a.parti);
    const sansMoze = l.filter((a) => !(a.name === "moze" && this.g.proie > 0)); // texte du jeu : Moze en Retrait ne peut pas être ciblé
    if (sansMoze.length) l = sansMoze;
    if (this.memU && this.memU.alive) l.push(this.memU);
    for (const x of this.extra) if (x.ciblable && x.alive && x !== this.memU) l.push(x);
    if (this.tourDe && this.tourDe.terrain) { const b = idoleDe(this.tourDe).idole.boost; return b ? l.filter((x) => auteurDe(x) === b.allie) : []; }
    return l;
  }

  /** Cible d'une attaque unique : tirée au prorata de l'aggro (Destruction 125, Préservation 150…). */
  cibleBoss(live) {
    const pv = this.g.provoc; // Provocation (technique de Mydei / Blade • Mortenax)
    if (pv && pv.n > 0) { const c = live.find((x) => x.name === pv.cible); if (c) return c; }
    const poids = live.map((a) => (a.aggro || 100) * (1 + (a.aggroLc || 0)) * (a.aggroMult || 1) * (a.aggroBas && (a.hp - (a.over || 0)) / a.max <= 0.5 ? 0.5 : 1));
    let x = this.rand() * poids.reduce((t, v) => t + v, 0);
    for (let i = 0; i < live.length; i++) {
      x -= poids[i];
      if (x < 0) return live[i];
    }
    return live[live.length - 1];
  }

  /** Réduction des DGT subis propre à l'allié (Clara…). */
  reducSubie(a, src = "boss") {
    let f = 1;
    // Le Fossoyeur, trace « Panier de crabes » : en Confrontation (avec le boss), DGT des autres (les bras) −30 %.
    if (a.name === "boothill" && this.g.confront > 0 && src !== "boss" && T(a, 2)) f *= 1 - PJ(a, "a4.valeur", 0.3);
    // Luciole, talent : DGT subis −40 % au plus bas des PV (≤ 20 %), toujours au maximum en Combustion complète (progression linéaire supposée entre 100 % et 20 % des PV)
    if (a.name === "luciole") f *= 1 - nv(a, 0.4, "Talent") * (a.cc ? 1 : Math.min(1, Math.max(0, (1 - (a.hp - (a.over || 0)) / a.max) / 0.8)));
    // Cônes : DGT subis réduits (Choix de Landau, Texture des souvenirs sous bouclier), RÉS de type de
    // toute l'équipe (Premier jour de ma nouvelle vie), Nous sommes le feu (5 premiers tours).
    if (a.lcDgtSubis) f *= 1 - a.lcDgtSubis;
    if ((a.buffs.resilience || 0) > 0) f *= 1 - (a.resilienceV || 0.7); // Résilience (Rancune enflammée, Murata)
    if (a.lcTextureReduc && (a.shield || 0) > 0) f *= 1 - a.lcTextureReduc;
    if (this.g.lcRes) f *= 1 - this.g.lcRes;
    if (this.g.lcWildfire && (a.toursJoues || 0) < this.g.lcWildfire.fin) f *= 1 - this.g.lcWildfire.v;
    if (a.name === "phainon" && this.g.calcin > 0) f *= 1 - 0.75; // Calcinâme : DGT subis −75 %
    if (a.name === this.g.alterEgo && E(this.get("danhengpt"), 4)) f *= 0.8; // Dan Heng • PT E4
    const fu = this.get("fuxuan");
    if (fu && fu.alive) f *= 1 - PJ(fu, "talent.valeur", nv(fu, 0.18, "Talent")); // Évitement d'infortune
    if (a.revig > 0 && T(this.get("bailu"), 3)) f *= 1 - PJ(this.get("bailu"), "a6.valeur", 0.1); // Bailu, trace « Bénédiction aquatique » : revigorés −10 %
    if (a.name === "yunli" && a.parade && T(a, 2)) f *= 0.8; // trace « Répression du mal »
    if (a.name === "sampo" && T(a, 3) && dotSur(this, "boss", ["wind"])) f *= PJ(a, "a6.valeur", 0.85); // trace « Pimenter les choses »
    if (this.g.mcpReduc > 0 && T(this.get("mcpreserv"), 1)) f *= 1 - PJ(this.get("mcpreserv"), "a2.valeur", 0.15); // Pionnier Préservation, trace « Le fort défend le faible »
    if (this.has("perle") && (a.hp - (a.over || 0)) / a.max <= 0.5) f *= 1 - PJ(this.get("perle"), "talent.valeur2", nv(this.get("perle"), 0.3, "Talent"));
    if (a.name === "mcpreserv" && (a.buffs.mcpProv || 0) > 0) f *= 1 - PJ(a, "comp.valeur", 0.5);
    if (a.name === "bladem" && a.courroux && T(a, 2)) f *= 0.5; // trace « Âme par mille fois reforgée »
    if ((a.buffs.techReduc || 0) > 0) f *= 0.1; // technique de Blade • Mortenax : DGT subis −90 % 2 tours
    // texte du jeu : le Fossoyeur subit +15 % de la cible en Confrontation ; E4 : cette augmentation est RÉDUITE de 12 % (15 % → 3 %), pas majorée
    if (a.name === "boothill" && this.g.confront > 0) f *= 1 + PJ(a, "comp.valeur2", 0.15) - (E(a, 4) ? PJ(a, "e4.valeur2", 0.12) : 0);
    if (a.name === "clara") {
      if (T(a, 1) && (a.malus || []).length && this.rand() < 0.35) this.dissiper(a); // « Une vraie famille »
      f *= 1 - PJ(a, "talent.valeur", 0.1); // talent : sous la protection de Svarog
      if ((a.buffs.claraUlt || 0) > 0) f *= 1 - PJ(a, "ult.valeur", nv(a, 0.25, "Ultra"));
      if (a.e4Garde) f *= 1 - PJ(a, "e4.valeur", 0.3);
    }
    return f;
  }

  /** Après une attaque ennemie (src = boss | L | R) : contres (Clara). */
  apresAttaqueEnnemie(src, cibles) {
    for (const x of cibles) if (x && x.surcharge && !x.mem) declencherRegles(this, "touche", x, apiRegles(this));
    for (const x of cibles) lcAttaque(this, x, src);
    const ph = this.get("phainon");
    if (ph && ph.alive && !ph.khaslana && cibles.includes(ph)) phFlammes(this, ph, 1); // talent : ciblé par la capacité d'une autre unité
    if (this.g.mcpReduc > 0) this.g.mcpReduc -= 1;
    const mp = this.get("mcpreserv");
    if (mp && cibles.includes(mp)) mp.magma = Math.min(PJ(mp, "talent.cumuls", 8), mp.magma + 1);
    const bmz = this.get("bladem");
    if (bmz && bmz.courroux && T(bmz, 2) && cibles.includes(bmz)) {
      this.g.lienInc = 2;
      bmCharge(this, bmz);
    }
    const avP = this.get("aventurine");
    const mises = this.misesAvant || new Set(this.allies.filter(sousMise)); this.misesAvant = null;
    if (avP && avP.alive) for (const x of cibles) if (mises.has(x) && !x.mem) avParis(this, avP, x === avP ? 2 : 1); // talent : +1 Pari par attaque subie sous Mise renforcée, +1 de plus pour Aventurine
    const m7 = this.get("march7p");
    if (m7) for (const x of cibles) if ((x.shield || 0) > 0 && m7.contres < PJ(m7, "talent.cumuls", E(m7, 4) ? 3 : 2)) {
      m7.contres += 1;
      this.hit(m7, m7.atk * PJ(m7, "talent.mult", nv(m7, 1, "Talent")) + (E(m7, 4) ? PJ(m7, "e4.valeur", 0.3) * m7.df : 0), "ice", [[src, 1, PJ(m7, "talent.robustesse", 10)]], { kind: "fua" });
      this.gain(m7, PJ(m7, "talent.energie", 10)); // données du jeu (AvatarSkillConfig 100104) : +10 énergie par contre
    }
    const yl = this.get("yunli");
    if (yl && cibles.includes(yl)) {
      this.gain(yl, PJ(yl, "talent.energie", 15));
      const renf = yl.parade;
      if (renf) {
        yl.parade = false;
        yl.aggroMult = 1;
      }
      yunliContre(this, yl, src, renf);
    } else if (yl && yl.alive && yl.parade && E(yl, 6)) {
      // E6, texte du jeu : sous Parade, dès qu'un ennemi utilise une capacité (visant Yunli ou non), Sens de l'éradication se déclenche et supprime la Parade
      yl.parade = false;
      yl.aggroMult = 1;
      yunliContre(this, yl, src, true);
    }
    const ly = this.get("lynx");
    if (ly && T(ly, 1)) for (const x of cibles) if (x.instinct) this.gain(ly, PJ(ly, "a2.energie", 2)); // trace « Connaissance du terrain »
    const na = this.get("natasha");
    if (na && cibles.includes(na)) {
      if (E(na, 4)) this.gain(na, PJ(na, "e4.energie", 5));
      if (E(na, 1) && !na.e1Fait && (na.hp - na.over) / na.max <= 0.3) {
        na.e1Fait = true;
        this.heal(na, na.max * PJ(na, "e1.valeur", 0.15) + PJ(na, "e1.valeur2", 400));
      }
    }
    const fu = this.get("fuxuan");
    if (fu && E(fu, 4) && this.g.matrice > 0 && cibles.some((x) => x !== fu)) this.gain(fu, PJ(fu, "e4.energie", 5));
    const cl = this.get("clara");
    if (!cl || !cl.alive || !cibles.length) return;
    const surClara = cibles.includes(cl);
    if (surClara && E(cl, 4)) cl.e4Garde = true;
    if (cl.contreRenf > 0) {
      // Contre renforcé (ultime) : n'importe quel allié attaqué, multiplicateur +160 %, 50 % aux adjacents.
      cl.contreRenf -= 1;
      claraContre(this, cl, src, true);
    } else if (surClara) claraContre(this, cl, src, false);
    else if (E(cl, 6) && this.rand() < PJ(cl, "e6.chance", 0.5)) claraContre(this, cl, src, false);
  }

  /* ------------------------------ boucle ------------------------------ */

  /** @returns {number|null} AV au moment de la victoire, ou null si le boss survit. */
  run(limit = 2000) {
    let it = 0;
    let ci = 0; // points de contrôle de l'abandon (recherche seulement, voir poserAbandon)
    const traj = (DERNIERE_TRAJ = []);
    while (this.t < limit && it < 20000) {
      it += 1;
      { const p = this.progress(); if (traj.length === 0 || traj[traj.length - 1] !== p) traj.push(this.t, p); }
      if (ABANDON && ci < ABANDON.length && this.t >= ABANDON[ci].t) {
        if (this.progress() < ABANDON[ci].p) break;
        ci += 1;
      }
      const units = [];
      for (const a of this.allies) if (a.alive && !a.parti) units.push(a);
      for (const x of this.extra) if (x.alive) units.push(x); // le Draco spiritus de Dan Heng • PT agit aussi pendant Khaslana (confirmé en jeu)
      units.push(this.boss, this.armu);
      let u = units[0];
      for (const x of units) if (x.av < u.av) u = x;
      const dt = Math.max(0, u.av);
      this.t += dt;
      for (const x of units) x.av -= dt;
      finPostOp(this);
      const reB = this.has("robinest") ? this.allies.map((x) => x.shield || 0).concat(this.gaz ? [this.gaz.shield || 0] : []) : null;
      if (reB) this.g.reSoinTour = this.g.reEntrainTour = this.g.reE2Tour = false; // « durant le tour de n'importe quelle unité »
      if (u === this.boss) {
        this.bossTurn(true);
        this.boss.av = this.floRetard != null ? this.floRetard : 10000 / this.boss.spd; // Floraison incomplète : action retardée
        this.floRetard = null;
        this.ultsPrets();
      } else if (u === this.armu) {
        this.armTurn();
        this.armu.av = 10000 / this.armu.spd;
      } else if (u === this.aha) {
        this.acteur = u;
        ahaInstant(this);
        this.acteur = null;
        if (u.av <= 0) u.av = 10000 / u.spd;
      } else { this.tourAllie(u); this.ultsPrets(); }
      if (reB && !this.g.reSoinTour) {
        // Premier bouclier accordé pendant ce tour → +1 d'entrain (et Rythme s'il protège Robin / les Gazouilleurs).
        const apres = this.allies.map((x) => x.shield || 0).concat(this.gaz ? [this.gaz.shield || 0] : []);
        const cibles = this.allies.concat(this.gaz ? [this.gaz] : []);
        const i = apres.findIndex((v, k) => v > (reB[k] || 0) + 1e-9);
        if (i >= 0) reSoin(this, cibles[i], this.allies.includes(u) ? u : u.owner || null);
      }
      if (this.pool - this.dette() <= 0) {
        if (this.phase === 1) {
          this.say("=== fin de la phase 1 ===");
          this.p1 = this.t;
          this.phase = 2;
          this.detteReport = Math.min(0.1 * this.H, this.dette()); // Dette d'Allégresse conservée (10 % max)
          this.pool = this.H;
          this.broken = false; this.floFait = false;
          this.frag = false;
          this.tough = 800;
          this.bubble = Math.min(100, this.bubble + 40);
          this.bact = 0;
          for (const a of this.allies) this.lose(a, a.max * 0.8);
        } else {
          this.say("=== boss vaincu ===");
          this.ennemiVaincu(u);
          return this.t;
        }
      }
    }
    return null;
  }

  /** Tour d'un allié (ou d'un mnémesprit / d'une invocation) : début de tour, kit, buffs, fin de tour. */
  /**
   * Coup fatal sur un allié (mode rencontre). Effet exclusif de Castorice (compte ou équipe) : une fois
   * par combat, tous les alliés qui subissent un coup fatal pendant cette action passent en Cocon
   * lunaire (PV à 1). MAvatar_GlobalSkill_Castorice_DeathTime : tout gain de PV ou bouclier le dissipe aussitôt ; sinon l'allié agit
   * une fois et tombe au début de son 2e tour (MDF_LifeTime >= 2). Il ne protège pas des coups fatals suivants (aucun verrou de PV).
   */
  coupFatal(a) {
    if (!a.alive) return; // déjà à terre : les autres coups de l'attaque ne comptent plus
    if (a.khaslana) {
      // Khaslana, talent (AvatarSkillConfig 140805 [4, 0,25, 0,125…]) : ne tombe pas, récupère 25 % des PV max, frappe finale immédiate (−12,5 % par tour restant).
      a.hp = PJ(a, "khaslana-talent.valeur2", 0.25) * a.max;
      this.say("Khaslana : coup fatal annulé");
      phFin(this, a, Math.max(0, 8 - (a.toursKh || 0)));
      return;
    }
    if (a.name === "mydei" && a.vendetta) {
      // Mydei, talent (texte du jeu) : un coup fatal en Vendetta ne le fait pas tomber ; il perd toute sa charge, quitte la Vendetta et récupère 50 % de ses PV max ;
      // trace « Terre et eau » : il reste en Vendetta (3 fois par combat).
      const gardeV = T(a, 1) && (a.terreEau || 0) < PJ(a, "a2.cumuls", 3);
      const pv = PJ(a, "talent.valeur2", 0.5) * a.max;
      a.charge = 0;
      if (gardeV) a.terreEau = (a.terreEau || 0) + 1;
      else {
        a.vendetta = false;
        a.max -= a.pvV || 0;
        a.pvV = 0;
        if (a.dfAvant != null) a.df = a.dfAvant;
      }
      a.hp = Math.min(a.max, pv);
      return;
    }
    const cle = `${this.t}|${this.acteur ? this.acteur.name : ""}|${this.nActions || 0}`;
    const fu = this.get("fuxuan");
    if (fu && E(fu, 2) && this.g.matrice > 0 && (!this.fxE2Fait || this.fxE2Fait === cle)) {
      // E2 de Fu Xuan : sous Matrice, les alliés frappés d'un coup fatal pendant cette action survivent à 70 % PV max (1 fois par combat)
      this.fxE2Fait = cle;
      a.hp = PJ(fu, "e2.valeur", 0.7) * a.max;
      return;
    }
    const hh = this.get("huohuo");
    if (hh && hh.alive && E(hh, 2) && hh.divine > 0 && (hh.e2N || 0) < PJ(hh, "e2.cumuls", 2)) {
      // E2 de Huohuo, texte du jeu : sous Intervention divine, un coup fatal est annulé, l'allié récupère 50 % de ses PV max, −1 tour d'Intervention (2 fois par combat)
      hh.e2N = (hh.e2N || 0) + 1;
      a.hp = Math.min(a.max, PJ(hh, "e2.valeur", 0.5) * a.max);
      hh.divine = Math.max(0, hh.divine - 1);
      return;
    }
    const pe = this.get("perle");
    if (pe && pe.alive && E(pe, 1) && (pe.e1Sauves || 0) < PJ(pe, "e1.nb", 2)) {
      // Perle E1 (rang 150301 [.., 0,5, 2] ; Pearl_Rank01_ReviveCount) : un coup fatal est annulé, l'allié revient à 50 % des PV max, 2 fois par combat
      pe.e1Sauves = (pe.e1Sauves || 0) + 1;
      a.hp = PJ(pe, "e1.soin", 0.5) * a.max;
      return;
    }
    const bl = this.get("bailu");
    if (bl && bl.alive && a !== bl && (bl.sauves || 0) < (E(bl, 6) ? 2 : 1)) {
      // Talent de Bailu : un coéquipier frappé d'un coup fatal est soigné de 18 % des PV max de Bailu + 480 (1 fois par combat, E6 : 2)
      bl.sauves = (bl.sauves || 0) + 1;
      a.hp = Math.min(a.max, (bl.max * PJ(bl, "talent.valeur", nv(bl, 0.18, "Talent")) + PJ(bl, "talent.valeur2", nv(bl, 480, "Talent"))) * (1 + bl.healB));
      return;
    }
    const boost = this.enc && this.enc.idole && this.enc.idole.idole.boost;
    if (boost && boost.allie === a) { a.hp = 1; boost.echec = true; return; } // InField_Mark, OnLimboWaitHeal : PV remis à 1, le Battle Boost est perdu
    const castorice = (this.globaux && this.globaux.castorice) || this.has("castorice");
    if (castorice && (!this.coconFait || this.coconFait === cle)) {
      this.coconFait = cle;
      a.hp = 1;
      a.cocon = { n: 0, shield: a.shield || 0 };
      this.say(`${a.name} : Cocon lunaire (effet exclusif de Castorice)`);
      return;
    }
    a.hp = 0;
    a.alive = false;
    a.cocon = null;
    this.say(`${a.name} à terre`);
    if (this.memU && this.memU.owner === a) memDisparait(this); // un mnémesprit part avec son invocateur
    if (this.enc) zandarElimination(this);
  }

  /**
   * Le Dahlia, trace « Encore des obsèques » (PointB1 [0,24, 1, 0,5, 3], texte du jeu) : réactivée aussi quand un
   * coéquipier lui accorde un bouclier. Pas de fonction de bouclier commune : on détecte la hausse de son bouclier
   * entre deux actions (1 fois par tour, comme pour le soin).
   */
  dahliaBouclier() {
    const a = this.get("dahlia");
    if (!a || !a.alive || !T(a, 1)) return;
    const sh = a.shield || 0;
    if (sh > (a.shVu || 0) + 1e-9 && this.acteurPrec && this.acteurPrec !== a && a.dahA2T !== this.t) {
      a.dahA2T = this.t;
      for (const x of this.allies) if (x !== a) x.buffs.dahBrk = PJ(a, "a2.duree2", 3);
    }
    a.shVu = sh;
  }

  tourAllie(u) {
    // Auto-combat, DefaultUltra : au premier tour allié, si l'unité qui joue porte l'étiquette DamageIncreaseTypeBP (soutien), les alliés
    // qui ne la portent pas gardent leur ultime ; ils le lancent dès que l'unité suivante prend la main.
    if (this.enc && !globalThis.SANSPT) {
      this.nToursAllies = (this.nToursAllies || 0) + 1;
      this.ultsRetenus = this.nToursAllies === 1 && SOUTIENS_BP.has(u.name);
      if (this.nToursAllies === 2) this.ultsPrets();
    }
    if (this.enc) this.enc.arrivees();
    this.dahliaBouclier();
    this.acteurPrec = u;
    if (this.enc && this.enc.roi === "baiser" && !this.enc.baiserFait && !u.mem) {
      // Baiser de fin : au début du 1er tour d'un allié, tous les alliés régénèrent 25 % d'énergie (1 fois).
      this.enc.baiserFait = true;
      for (const a of this.allies) if (a.alive && a.energy !== null && a.energy !== undefined) a.energy += 0.25 * (a.ecost || 100);
    }
    if (u.avT > 0 && --u.avT <= 0) { u.shield = Math.max(0, (u.shield || 0) - (u.avSh || 0)); u.avSh = 0; } // Mise renforcée : 3 tours (texte du jeu)
    if (u.cocon) {
      const sauve = (u.shield || 0) > u.cocon.shield; // les soins le dissipent dans heal
      u.cocon.n += 1;
      const fini = u.cocon.n >= 2;
      if (sauve || fini) u.cocon = null;
      if (!sauve && fini) { u.hp = 0; u.alive = false; this.say(`${u.name} à terre (Cocon lunaire)`); if (this.memU && this.memU.owner === u) memDisparait(this); return; }
      if (sauve) this.say(`${u.name} : Cocon lunaire dissipé`);
    }
    if (this.enc && this.enc.pa) { paDebutTourAllie(this, u); if (!u.alive) return; }
    if (this.enc && this.enc.guide && u !== this.nw) { guideRale(this, u); if (!u.alive) return; }
    if (u.malus && u.malus.length && malusDebutTour(this, u)) return; // gelé : le tour est perdu
    if (this.buff === "innervation" && !u.mem && u.hp <= u.max * 0.01) this.heal(u, u.max * 0.15);
    this.debutTour(u);
    if (!this.reglesDebutFait) { this.reglesDebutFait = true; declencherRegles(this, "debutCombat", null, apiRegles(this)); }
    if (u.surcharge || u.reglesTemp) { decompterRegles(this, u, apiRegles(this)); declencherRegles(this, "debutTour", u, apiRegles(this)); }
    this.acteur = u;
    this.nActions = (this.nActions || 0) + 1;
    this.pcAction = false;
    if (this.enc) this.enc.cibleAuto(u);
    const jouer = () => { if (!hnAllie(this, u)) KITS[u.name].turn(this, u); };
    if (this.enc && aType(u, "indignation")) indigneTour(this, u, jouer); else jouer();
    if (u.lastSkill || u.lastBasic) ellenAllie(this, u);
    this.acteur = null;
    if (this.dhilExFile > 0) dhilExSuivi(this, u);
    // Phaénon transformé pendant ce tour : ses bonus restent figés pendant toute la transformation, sans perdre
    // de tour à la fin de celui-ci (relevé en jeu par le joueur, 2026-12-16).
    const gele = u.name === "phainon" && u.khaslana;
    // Sunday, texte du jeu : compétence (et E1) durent 2 tours de la cible → décompte générique à la fin de son tour.
    if (!gele && this.g.sun > 0 && u.name === this.g.sun_t) this.g.sun -= 1;
    if (!gele && this.g.sac > 0 && u.name === this.g.sun_t) this.g.sac -= 1;
    if (!gele && this.g.hym > 0 && u.name === this.g.sun_t) this.g.hym -= 1;
    if (!gele && this.g.sunIgn > 0 && u.name === this.g.sun_t) this.g.sunIgn -= 1;
    if (!gele && this.g.sunCr > 0 && u.name === this.g.sun_t) this.g.sunCr -= 1;
    if (this.g.benedit > 0 && u.name === this.g.beni) this.g.benedit -= 1; // Tingyun : Bénédiction, 3 tours du béni (texte du jeu)
    if (u.mem && u.name !== "mem" && this.allies.includes(u.owner)) { // Pionnier E2, texte du jeu : +8 énergie quand un mnémesprit allié (hors Mem) agit, 1 fois par tour du Pionnier
      const rmcE2 = this.get("rmc");
      if (rmcE2 && E(rmcE2, 2) && !rmcE2.e2Fait) { rmcE2.e2Fait = true; this.gain(rmcE2, 8); }
    }
    if (!u.mem && !u.owner && !(u.ecost > 0) && E(this.get("rmc"), 4) && this.allies.includes(u)) memCharge(this, 0.03); // Pionnier E4, texte du jeu : allié à 0 énergie max qui agit → Mem +3 % de charge
    if (u.name === "castorice" && this.g.talentT > 0 && --this.g.talentT <= 0) this.g.talent = 0; // talent de Castorice : 3 tours
    if (!gele) for (const k of Object.keys(u.buffs)) {
      u.buffs[k] -= 1;
      if (u.buffs[k] <= 0) {
        delete u.buffs[k];
        // Bouclier de March 7th (Préservation) arrivé à expiration : ce qu'il en reste disparaît.
        if (k === "livre") changerVit(u, -(u.livreV || 0)); // Flamme de vie éternelle
        if (k === "yukE1") changerVit(u, -0.1 * u.vitBase); // fin de l'E1 de Yukong
        if (k === "avE4") { u.df -= u.avE4Df || 0; u.avE4Df = 0; } // fin de la DÉF +40 % de l'E4 d'Aventurine
        if (k === "fxVit") changerVit(u, -0.08 * u.vitBase); // texte du jeu : VIT +8 % de l'E4 pendant 2 tours de Feixiao (retirée à l'expiration)
        if (k === "xyE4") { u.brk -= PJ(u, "e4.valeur", 0.4); u.dmg -= u.xyE4Dmg || 0; u.xyE4Dmg = 0; } // fin de l'E4 de Xueyi
        if (k === "statueB") u.shield = Math.max(0, (u.shield || 0) - (u.statueBv || 0));
        if (k === "m7pBouclier") u.shield = Math.max(0, (u.shield || 0) - (u.m7pSh || 0));
        if (k === "m7pBouclierE2") u.shield = Math.max(0, (u.shield || 0) - (u.m7pSh2 || 0));
        if (k === "claraTech") u.aggroLc = (u.aggroLc || 0) - (u.claraTechAggro || 0); // fin de la technique de Clara
        if (k === "hyaE2") { changerVit(u, -(u.hyaE2V || 0)); u.hyaE2V = 0; } // fin de la VIT +30 % de l'E2 de Hyacine
        if (k === "phVit") { changerVit(u, -(u.phVitV || 0)); u.phVitV = 0; } // fin de la VIT +15 % laissée par Khaslana
        if (k === "dahVit") { changerVit(u, -(u.dahVitV || 0)); u.dahVitV = 0; } // texte du jeu : VIT +30 % pendant 2 tours (trace « Changement de cavalier »), retirée à l'expiration
      }
    }
    // Mem à 100 % de charge pendant son propre tour : ModifyCurrentSkillDelayCost 0 (MServant_PlayerBoyServant_30_Passive), il rejoue aussitôt.
    if (u.alive && u.av <= 0 && !(u === this.memU && this.g.memPret)) u.av = 10000 / u.spd;
    this.finTour(u);
  }

  /** Début du tour d'un allié : effets de cônes. */
  debutTour(u) {
    collabDebutTour(this, u);
    const myd = this.get("mydei");
    if (myd && myd.e2Conv) myd.e2Conv = 0; // E2 de Mydei : le plafond de conversion est remis à zéro après chaque action d'une unité
    const m7e6 = this.get("march7p");
    if (m7e6 && E(m7e6, 6) && (u.buffs.m7pBouclier || 0) > 0 && !u.mem) this.heal(u, u.max * PJ(m7e6, "e6.valeur", 0.04) + PJ(m7e6, "e6.valeur2", 106)); // E6, texte du jeu : alliés protégés par le bouclier de la compétence : +4 % PV max + 106 au début de chaque tour
    if (this.elation && this.elation.length && !u.mem && !u.owner) {
      const pe = this.get("perle");
      if (pe && u !== pe && pe.cbTour < 50 && T(pe, 2)) { // trace « Latitude sensorielle »
        pe.cbTour += 5; // Perle : +5 Banger absolu au début du tour d'un allié (50 par tour de Perle)
        gainCB(this, pe, 5);
      }
      const ai = this.get("aion");
      if (ai && this.g.emanateur === u.name) ai.souh = Math.min(10, ai.souh + 1);
    }
    if (u.name === "feixiao") {
      if (!u.fuaFaite && T(u, 1) && u.toursJoues > 0) u.stacks = Math.min(12, u.stacks + 0.5); // A2, texte du jeu : pas d'ATQ de suivi au tour précédent → +1 attaque comptée (0,5 point)
      u.fuaFaite = false;
      u.e2Tour = 0;
    }
    if (u.name === "sunday" && E(u, 4)) this.gain(u, 8); // Sunday E4
    if (u.name === "acheron" && E(u, 2)) gagneReve(u, 1); // Achéron E2
    if (this.g.invite === u.name) { // Invité d'honneur : −1 tour au début du tour de l'invité
      if (this.g.inviteT <= 0) this.g.invite = null;
      else this.g.inviteT -= 1;
    }
    if (u.name === "rmc") u.e2Fait = false;
    if (u.name === "seele") u.autoFait = false;
    if (this.has("gilgamesh") && u.name !== "gilgamesh" && !u.mem && !u.owner) gilInteret(this, this.get("gilgamesh"), 1);
    if (this.ica && u.blesseIca) {
      // Ica soigne l'allié blessé (2 % des PV de Hyacine + 20), et tous en Pétrichor.
      const hy = this.get("hyacine");
      u.blesseIca = false;
      this.ica.hp -= PJ(hy, "ica.pv", 0.04) * this.ica.hp;
      hyaSoin(this, hy, u, PJ(hy, "ica.soin", 0.02), PJ(hy, "ica.soin2", 20));
      if (hy.petrichor > 0) for (const x of this.allies) hyaSoin(this, hy, x, PJ(hy, "ica.soin", 0.02), PJ(hy, "ica.soin2", 20));
    }
    if (this.has("cyrene") && u.name !== "cyrene") {
      const cy = this.get("cyrene");
      // Les mnémesprits reçoivent aussi Avenir ; avec la trace « Enfant du Souvenir », le leur ne se consomme pas.
      const memo = u.mem && u.owner && u.owner !== cy;
      if (u.avenir || (memo && T(cy, 1) && u.avenirMemo)) {
        if (!memo || !T(cy, 1)) u.avenir = false;
        cy.remi = Math.min(27, cy.remi + 1);
        (cy.remiSources ||= new Set()).add(memo ? u.owner.name : u.name);
      }
    }
    const hn = this.get("himekonova");
    if (hn && !u.mem && !u.owner) {
      if (u === hn && T(hn, 1) && u.hnUses >= hnCap(hn)) this.gain(hn, 5); // trace « Où l'humanité… »
      if (hn.semaphore > 0) u.hnUses = Math.min(hnCap(hn), (u.hnUses || 0) + 1 + (E(hn, 2) ? 1 : 0));
    }
    if (this.g.agent === u.name && this.has("jade") && T(this.get("jade"), 1)) jadeBien(this.get("jade"), 3); // trace « Accord de rachat »
    if (this.g.sparkT === u.name && u.sparkVu) { this.g.sparkT = null; u.sparkVu = false; } else if (this.g.sparkT === u.name) u.sparkVu = true;
    if (u.sparkProp > 0) u.sparkProp -= 1; // Sparkle E6 : bonus de DGT CRIT propagé, compté en tours de l'allié
    if (this.has("huohuo") && !u.mem && !u.owner) huoDivine(this, this.get("huohuo"), u);
    if (u.name === "march") u.e2Tour = false;
    if (u.name === "aglaea" || u.name === "costumiere") (u.name === "aglaea" ? u : u.owner).e2Act = ((u.name === "aglaea" ? u : u.owner).e2Act || 0) + 1;
    else if (this.has("aglaea") && !u.mem) this.get("aglaea").e2Act = 0;
    if (this.has("qingque") && !u.mem) qqPioche(this, this.get("qingque"), 1);
    if (u.name === "phainon") u.feuFait = false;
    if (u.hot && u.hot.tours > 0) {
      // Soin continu (Natasha) au début du tour de l'allié.
      const h = u.hot;
      h.tours -= 1;
      if (h.fn) h.fn(this, u);
      else natSoin(this, h.src, u, h.k, h.plat);
      if (h.tours <= 0) u.hot = null;
    }
    if (u.name === "clara") u.e4Garde = false;
    if (u.name === "archer" && E(u, 6)) this.gagnePC(); // Archer E6 : +1 PC en début de tour
    if (u.name === "bronya") u.e4Tour = false;
    if (u.energieTour) this.gain(u, u.energieTour);
    if (u.name === "tribbie" && (u.buffs.agneau || 0) <= 0) u.agneau = 0;
    if (u.name === "acheron" && (u.buffs.tonnerre || 0) <= 0) u.tonnerre = 0;
    if (u.name === "luocha" && u.cdAuto > 0) u.cdAuto -= 1;
    u.lastSkill = false;
    u.lastBasic = false;
    u.lcEnergieAttFait = false;
    u.lcCritAction = false;
    u.lcMoiCibles = null;
    this.pcTour = 0;
    this.malusDebutAction = nbMalus(this);
    if (u.lcJapper) u.lcJapperN = Math.max(0, u.lcJapperN - 1); // Japper Soie : −1 cumul au début du tour
    // Garde des neiges hurlantes : PV ≤ 50 % au début du tour → soin 8 % PV max, +5 énergie.
    if ((u.lc106Soin || u.lc106Energie) && (u.hp - (u.over || 0)) / u.max <= 0.5) {
      if (u.lc106Soin) this.heal(u, u.max * u.lc106Soin);
      if (u.lc106Energie) this.gain(u, u.lc106Energie);
    }
    lcAmphoreus(this);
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

  /**
   * Combat auto du jeu : un ultime chargé part dès qu'une action se termine (alliée ou ennemie),
   * sans attendre le tour de son propriétaire. Chaque kit garde ses propres conditions dans ult().
   */
  ultsPrets() {
    if (this.enc) this.enc.arrivees();
    if (this.enc && !this.enUlts) zandarSuite(this);
    if (this.enUlts) return;
    // Un ultime peut en recharger un autre, placé avant lui dans l'ordre : la liste est reprise tant qu'un ultime est parti
    // (avant la 1.141.0 : un seul passage, l'allié rechargé attendait la fin de l'action suivante).
    for (let i = 0; i < 20; i++) {
      const avant = this.empreinteUlts();
      this.passeUlts();
      if (this.empreinteUlts() === avant || (this.enc && this.enc.finie)) break;
      if (this.enc) this.enc.arrivees();
    }
  }

  /** État des ressources d'ultime : inchangé après un passage = aucun ultime lancé. */
  empreinteUlts() {
    return `${this.g.newbud || 0}|${this.nw ? 1 : 0}|` + this.allies.map((x) => `${x.energy},${x.stacks || 0},${x.flammes || 0},${x.score || 0},${x.souh || 0},${x.remi || 0},${x.mvp ? 1 : 0},${x.khaslana ? 1 : 0},${x.alive ? 1 : 0}`).join("|");
  }

  passeUlts() {
    if (this.enc) for (const e of this.enc.champ || []) if (e.barriereArmee) this.enc.poserBarriere(e); // insérée avant tout ultime
    this.enUlts = true;
    const ordre = this.enc ? this.allies.map((x, i) => [x, i]).sort((p, q) => (PRIO_ULT[q[0].name] || 1) - (PRIO_ULT[p[0].name] || 1) || p[1] - q[1]).map((p) => p[0]) : this.allies;
    for (const x of ordre) {
      if (!x.alive || x.parti || x.mem || !KITS[x.name] || typeof KITS[x.name].ult !== "function") continue;
      if (this.enc && allieBloque(x)) continue;
      if (this.ultsRetenus && !SOUTIENS_BP.has(x.name) && x.name !== "cyrene" && x.name !== "nocterna") continue; // DefaultUltra (voir tourAllie)
      if (x.name === "sw999") {
        // Ultime au Score caché (60) : à tout moment, puis avance de 100 % (elle rejoue tout de suite).
        if (!x.mvp && (x.score || 0) >= 60 && !this.tourEnnemiEnCours) { const av = this.acteur; this.acteur = x; swMvp(this, x); fwd(this, x, 1); this.acteur = av; }
        // E2 (MAvatar_SilverWolf999_00_Rank02_SumScore) : tour inséré dès que 120 de Score sont réunis, après n'importe quelle action.
        while (x.mvp && x.tourE2 > 0 && !this.tourEnnemiEnCours && !this.tourSupEnCours && x.alive && !(this.enc && this.enc.finie)) { x.tourE2 -= 1; tourSup(this, x); }
        continue;
      }
      if (x.name === "phainon") {
        // Ultime sans énergie : part dès que 12 Flammes divines sont réunies, à tout moment (pas seulement à son tour).
        if (!x.khaslana && (x.flammes || 0) >= 12 && !this.tourEnnemiEnCours) { const av = this.acteur; this.acteur = x; x.ultHorsTour = av !== x; KITS.phainon.ult(this, x); x.ultHorsTour = false; this.acteur = av; }
        continue;
      }
      if (x.name === "feixiao") {
        // Ultime sans énergie : part dès 6 points de Chimère volante, à tout moment (texte du jeu).
        if ((x.stacks || 0) >= 6 && !this.tourEnnemiEnCours) { const av = this.acteur; this.acteur = x; KITS.feixiao.ult(this, x); this.acteur = av; }
        continue;
      }
      if (x.name === "castorice") {
        // Ultime sans énergie : part dès que Nouvelle pousse est pleine, à tout moment (texte du jeu), pas seulement à son tour.
        if (this.enc && this.nw && this.nw.hp <= 0 && !this.enc.verrou && !this.tourEnnemiEnCours) { const av = this.acteur; this.acteur = this.nw; ailesRuines(this, this.nw); this.acteur = av; }
        if (this.enc && this.nw === null && this.g.newbud >= NW_MAX && !this.tourEnnemiEnCours) { const av = this.acteur; this.acteur = x; castoriceUlt(this, x); this.acteur = av; }
        continue;
      }
      if (x.name === "acheron") {
        // Ultime sans énergie : part dès 9 Rêves flétris, à tout moment (texte du jeu), pas seulement à son tour.
        if ((x.stacks || 0) >= 9 && !this.tourEnnemiEnCours) { const av = this.acteur; this.acteur = x; KITS.acheron.ult(this, x); this.acteur = av; }
        continue;
      }
      if (x.name === "cyrene") {
        // Ultime sans énergie (Réminiscence) : le seuil est vérifié dans cyreneUlt.
        if (!this.tourEnnemiEnCours) { const av = this.acteur; this.acteur = x; KITS.cyrene.ult(this, x); this.acteur = av; }
        continue;
      }
      if (x.name === "aion") {
        // Ultime sans énergie : part dès 8 Souhaissence, à tout moment (Avatar_Nihilux_10_ComplexSkillAI : Ultra_Common_ImmediateRelease).
        if ((x.souh || 0) >= 8 && !this.tourEnnemiEnCours) { const av = this.acteur; this.acteur = x; KITS.aion.ult(this, x); this.acteur = av; }
        continue;
      }
      if (x.energy === null || x.energy === undefined || !x.ecost || x.energy < x.ecost) continue;
      const av = this.acteur;
      this.acteur = x;
      KITS[x.name].ult(this, x);
      this.acteur = av;
      if (this.enc && globalThis.KBUF === 'alea') this.enc.buffAleaVague(); // test seulement (ancienne lecture « un seul ennemi »)
    }
    this.enUlts = false;
  }

  finTour(u) {
    if (u.name === "ellen") ellenFinTour(this, u);
    u.tmpDmg = 0;
    lcFinTour(this, u);
    if (u.cb) tickCB(this, u);
    if (this.g.pcReserve > 0 && this.sp < this.spMax) {
      const n = Math.min(this.g.pcReserve, this.spMax - this.sp);
      this.g.pcReserve -= n;
      this.sp += n;
    }
    if (this.g.cordes > 0 && !u.mem && !u.owner) {
      const yk = this.get("yukong");
      if (yk && T(yk, 3)) this.gain(yk, PJ(yk, "a6.energie", 2)); // trace « Majesté »
      if (this.g.cordesGarde) this.g.cordesGarde = false;
      else if (--this.g.cordes <= 0) this.g.yukongCrit = false;
    }
    if (this.g.mem > 0 && u.name === this.g.memCible) this.g.mem -= 1;
    if (this.g.bron > 0 && u.name === this.g.bron_t) this.g.bron -= 1;
    if (u.bronE2) {
      u.bronE2 = false;
      changerVit(u, 0.3 * u.vitBase);
      u.bronE2Fin = true;
    } else if (u.bronE2Fin) {
      u.bronE2Fin = false;
      changerVit(u, -0.3 * u.vitBase);
    }
    if (u.lastSkill && u.lcSuivant) this.g.suivant = { v: u.lcSuivant, src: u };
    if (u.lastSkill && u.lcShared) for (const x of this.allies) if (x.energy !== null) x.energy += u.lcShared;
    if (u.lastBasic && u.lcMult && u.alive) u.av = Math.max(0, u.av - (u.lcMult * 10000) / u.spd);
    if (u.avanceBasique) {
      const f = u.avanceBasique === true ? 0.3 : u.avanceBasique;
      u.avanceBasique = false;
      u.av = Math.max(0, u.av - (f * 10000) / u.spd);
    }
  }

  /** Avancement 0..1 sur les deux phases (pour noter une run inachevée). */
  /**
   * Aiôn ★ Aha, trace « La véritable histoire d'Aha » : chaque DGT ajoute une Dette d'Allégresse de
   * 25 % des PV perdus, qui occupe une partie des PV max (la cible tombe quand PV restants ≤ Dette).
   * Au changement de phase, la Dette est conservée dans la limite de 10 % des PV max. E6 : la Dette
   * vaut toujours au moins 20 % des PV max.
   */
  dette() {
    const ah = this.get("aion");
    if (!ah || !T(ah, 4)) return 0;
    const d = (this.detteReport || 0) + 0.25 * Math.max(0, this.H - this.pool);
    return E(ah, 6) ? Math.max(d, 0.2 * this.H) : d;
  }
  progress() {
    const p = Math.min(1, Math.max(0, 1 - (this.pool - this.dette()) / this.H));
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
  seele: { hp: 931, atk: 819, df: 409, spd: 115, cr: 0.05, cd: 0.74 },
  clara: { hp: 3007, atk: 3254, df: 919, spd: 95, cr: 0.263, cd: 1.705 },
  archer: { hp: 2717, atk: 3590, df: 1132, spd: 105, cr: 0.634, cd: 0.973 },
  hysilens: { hp: 2895, atk: 3285, df: 1150, spd: 163, cr: 0.079, cd: 0.551 },
  danhengpt: { hp: 2926, atk: 3037, df: 1901, spd: 149, cr: 0.111, cd: 1.199, brk: 0.291 },
  phainon: { hp: 3406, atk: 2955, df: 1324, spd: 136, cr: 0.664, cd: 1.901 },
  fuxuan: { hp: 6000, atk: 1100, df: 1100, spd: 120, cr: 0.1, cd: 0.6 },
  hanya: { hp: 2600, atk: 1800, df: 900, spd: 140 },
  bailu: { hp: 4500, atk: 1200, df: 900, spd: 120 },
  gepard: { hp: 3500, atk: 1100, df: 2500, spd: 110 },
  luka: { hp: 2085, atk: 2003, df: 1050, spd: 113, cr: 0.435, cd: 0.5 },
  hook: { hp: 1249, atk: 575, df: 328, spd: 94 },
  natasha: { hp: 1352, atk: 595, df: 555, spd: 98 },
  guinaifen: { hp: 3000, atk: 2500, df: 900, spd: 130, ehr: 0.3 },
  sampo: { hp: 3000, atk: 2500, df: 900, spd: 130, ehr: 0.3 },
  serval: { hp: 3000, atk: 2500, df: 900, spd: 120, ehr: 0.3 },
  asta: { hp: 3000, atk: 1800, df: 900, spd: 140 },
  tingyun: { hp: 3000, atk: 2500, df: 900, spd: 140 },
  lynx: { hp: 5000, atk: 1200, df: 900, spd: 120 },
  rin: { hp: 3200, atk: 2400, df: 900, spd: 120, cr: 0.6, cd: 1.4 },
  ellen: { hp: 3200, atk: 3400, df: 1000, spd: 110, cr: 0.7, cd: 1.6, dmg: 0.144 },
  astrayao: { hp: 3500, atk: 3600, df: 1000, spd: 120, cr: 0.05, cd: 1.0, dmg: 0.224 },
  gilgamesh: { hp: 3500, atk: 3000, df: 1000, spd: 110, cr: 0.6, cd: 1.4 },
  himekonova: { hp: 3200, atk: 3000, df: 900, spd: 120, cr: 0.6, cd: 1.2 },
  robinest: { hp: 7000, atk: 1200, df: 900, spd: 130, cr: 0.3, cd: 1.4 },
  march7p: { hp: 3500, atk: 1500, df: 2500, spd: 120 },
  mcdestru: { hp: 3500, atk: 3000, df: 1000, spd: 110, cr: 0.6, cd: 1.4 },
  mcpreserv: { hp: 3500, atk: 1500, df: 2500, spd: 110 },
  mcharmo: { hp: 3500, atk: 1500, df: 900, spd: 145, brk: 2.4 },
  bladem: { hp: 8000, atk: 1200, df: 900, spd: 120, cr: 0.5, cd: 1.5 },
  cipher: { hp: 3200, atk: 2600, df: 900, spd: 170, cr: 0.3, cd: 1.6 },
  hyacine: { hp: 6000, atk: 1200, df: 900, spd: 200, cd: 1.2 },
  cerydra: { hp: 3200, atk: 3500, df: 900, spd: 135 },
  nocterna: { hp: 7000, atk: 1200, df: 900, spd: 120, cr: 0.4, cd: 1.6 },
  cyrene: { hp: 6000, atk: 1200, df: 900, spd: 180, cr: 0.4, cd: 1.2 },
  ashveil: { hp: 3200, atk: 3200, df: 900, spd: 120, cr: 0.6, cd: 1.4 },
  silverwolf: { hp: 3200, atk: 2400, df: 900, spd: 135, ehr: 0.6 },
  boothill: { hp: 3200, atk: 2000, df: 900, spd: 140, brk: 2.5, cr: 0.3, cd: 1.0 },
  rappa: { hp: 3200, atk: 3000, df: 900, spd: 130, brk: 2.5 },
  dahlia: { hp: 3200, atk: 2000, df: 900, spd: 145, brk: 2.4 },
  mydei: { hp: 8000, atk: 1200, df: 900, spd: 110, cr: 0.4, cd: 2.0 },
  anaxa: { hp: 3200, atk: 3000, df: 900, spd: 120, cr: 0.7, cd: 1.4 },
  fugue: { hp: 3500, atk: 2000, df: 900, spd: 140, brk: 2.2 },
  argenti: { hp: 3000, atk: 3200, df: 900, spd: 110, cr: 0.5, cd: 1.6 },
  ratio: { hp: 3000, atk: 3200, df: 900, spd: 110, cr: 0.6, cd: 1.5 },
  sparkle: { hp: 3500, atk: 1500, df: 900, spd: 135, cd: 2.0 },
  micha: { hp: 3500, atk: 3000, df: 1000, spd: 110, cr: 0.6, cd: 1.4 },
  jade: { hp: 3000, atk: 3000, df: 900, spd: 110, cr: 0.5, cd: 1.5 },
  blade: { hp: 8000, atk: 1500, df: 900, spd: 120, cr: 0.6, cd: 1.6 },
  yukong: { hp: 3000, atk: 2000, df: 900, spd: 140 },
  jingliu: { hp: 7500, atk: 1700, df: 900, spd: 110, cr: 0.5, cd: 1.6 },
  huohuo: { hp: 6000, atk: 1200, df: 900, spd: 130 },
  yunli: { hp: 3500, atk: 3000, df: 1000, spd: 95, cr: 0.6, cd: 1.6 },
  lingsha: { hp: 3500, atk: 2500, df: 900, spd: 130, brk: 1.6 },
  herta: { hp: 3000, atk: 2800, df: 900, spd: 120, cr: 0.6, cd: 1.2 },
  saber: { hp: 3500, atk: 3000, df: 1000, spd: 110, cr: 0.6, cd: 1.6 },
  topaz: { hp: 3000, atk: 3000, df: 900, spd: 125, cr: 0.6, cd: 1.4 },
  jingyuan: { hp: 3000, atk: 3200, df: 900, spd: 110, cr: 0.6, cd: 1.4 },
  aglaea: { hp: 3000, atk: 2500, df: 900, spd: 122, cr: 0.5, cd: 1.0 },
  dhil: { hp: 3000, atk: 2500, df: 900, spd: 122, cr: 0.5, cd: 1.0 },
  yanqing: { hp: 3000, atk: 2500, df: 900, spd: 129, cr: 0.5, cd: 1.0 },
  welt: { hp: 3000, atk: 2500, df: 900, spd: 122, cr: 0.5, cd: 1.0 },
  march: { hp: 3000, atk: 2500, df: 900, spd: 122, cr: 0.5, cd: 1.0 },
  qingque: { hp: 3000, atk: 2500, df: 900, spd: 118, cr: 0.5, cd: 1.0 },
  sushang: { hp: 3000, atk: 2500, df: 900, spd: 127, cr: 0.5, cd: 1.0 },
  arlan: { hp: 3000, atk: 2500, df: 900, spd: 122, cr: 0.5, cd: 1.0 },
  danheng: { hp: 3000, atk: 2500, df: 900, spd: 130, cr: 0.5, cd: 1.0 },
  xueyi: { hp: 3000, atk: 2500, df: 900, spd: 123, cr: 0.5, cd: 1.0 },
  sparxie: { hp: 3500, atk: 3200, df: 1000, spd: 135, cr: 0.6, cd: 1.4, elation: 0.28 },
  yaoguang: { hp: 3800, atk: 2200, df: 1100, spd: 160, cr: 0.5, cd: 1.2, elation: 0.1 },
  perle: { hp: 4000, atk: 1200, df: 3600, spd: 130, cr: 0.3, cd: 1.0, elation: 0.1 },
  evanescia: { hp: 3500, atk: 3000, df: 1000, spd: 120, cr: 0.5, cd: 2.0, elation: 0.18 },
  sw999: { hp: 3300, atk: 2800, df: 1000, spd: 170, cr: 0.4, cd: 1.4, elation: 0.1 },
  aion: { hp: 3500, atk: 2000, df: 1000, spd: 152, cr: 0.6, cd: 1.4, elation: 0 },
  avw: { hp: 3500, atk: 2800, df: 1300, spd: 150, cr: 0.6, cd: 1.4, elation: 0.1 },
  mcelation: { hp: 3400, atk: 2400, df: 1000, spd: 135, cr: 0.6, cd: 1.3, elation: 0 },
};

const CHAMPS = ["hp", "atk", "df", "spd", "cr", "cd", "dmg", "brk", "err", "ehr", "elation"];

/** VIT de base (données du jeu 4.7) et « ses dégâts dépendent de l'ATQ ? ». */
const VIT_ATQ = {
  castorice: [95, false], rmc: [103, true], tribbie: [96, false], luocha: [101, true], sunday: [96, true],
  ruanmei: [104, true], gallagher: [98, true], aventurine: [106, false], robin: [102, true], feixiao: [112, true],
  moze: [111, true], acheron: [101, true], jiaoqiu: [98, true], pela: [105, true], blackswan: [102, true],
  theherta: [99, true], himeko: [96, true], bronya: [99, true], luciole: [104, true], kafka: [100, true],
  seele: [115, true], clara: [90, true], archer: [105, true], hysilens: [102, true], danhengpt: [97, true], phainon: [94, true],
  fuxuan: [100, false], hanya: [110, true], bailu: [98, false], gepard: [92, true],
  luka: [103, true], hook: [94, true], natasha: [98, false], rin: [102, true], gilgamesh: [97, true], ellen: [96, true], astrayao: [99, true], himekonova: [98, true], robinest: [95, false], march7p: [101, true], mcdestru: [100, true], mcpreserv: [95, true], mcharmo: [105, true], bladem: [107, false], cipher: [106, true], hyacine: [110, false], cerydra: [99, true], nocterna: [99, false], cyrene: [101, false], ashveil: [106, true], silverwolf: [107, true], boothill: [107, true], rappa: [96, true], dahlia: [96, true], mydei: [95, false], anaxa: [97, true], fugue: [102, true], argenti: [103, true], ratio: [103, true], sparkle: [101, true], micha: [96, true], jade: [103, true], blade: [97, false], yukong: [107, true], jingliu: [96, false], huohuo: [98, false], yunli: [94, true], lingsha: [98, true], herta: [100, true], saber: [101, true], topaz: [110, true], jingyuan: [99, true],
  guinaifen: [106, true], sampo: [102, true], serval: [104, true], asta: [106, true], tingyun: [112, true], lynx: [100, false],
  sparxie: [107, true], yaoguang: [101, true], perle: [99, false], evanescia: [104, true], sw999: [110, true], aion: [94, true], avw: [107, true], mcelation: [106, true],
  aglaea: [102, true], dhil: [102, true], yanqing: [109, true], welt: [102, true], march: [102, true], qingque: [98, true], sushang: [107, true], arlan: [102, true], danheng: [110, true], xueyi: [103, true],
};

/**
 * Énergie de départ (règle commune, 2026-11-30) : dans les modes de fin de jeu, chaque perso entre
 * en combat avec 50 % de son énergie max, plus les bonus « au début du combat » (traces, cônes,
 * sets). Les traces « remonte à 50 % » (Luciole, Aglaé) ne changent donc rien ici.
 */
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
  const eid = Number.isFinite(st.eidolon) ? Math.max(0, Math.min(6, st.eidolon)) : 0;
  const idJeu = st.idJeu || ID_KIT[name] || null;
  const niv = idJeu ? tableNiveaux(idJeu) : null;
  const aggro = Number.isFinite(st.aggro) ? st.aggro : (idJeu && AGGRO[idJeu]) || 100;
  if (!extra.voie && idJeu && KITS_AUTO[idJeu]) extra.voie = KITS_AUTO[idJeu].voie;
  const renforce = st.renforce !== false;
  const ex = st.exEidolon === true; // eidolon d'affinité « Ex » (Achéron, Jing Yuan, Dan Heng • IL)
  const traces = st.traces || null; // { 1: false, … } : traces majeures désactivées (A2 = 1, A4 = 2, A6 = 3)
  const lvComp = st.niveauxComp && Object.keys(st.niveauxComp).length ? { ...st.niveauxComp } : null; // niveaux de compétence réglés
  const bhp = Number.isFinite(st.bhp) ? st.bhp : v.hp * 0.45;
  const bdef = Number.isFinite(st.bdef) ? st.bdef : v.df * 0.45;
  return new U({ name, elem, ...v, cr, hp0: v.hp, batk, bhp, bdef, healB, sacerdos, fleur, vitBase, scaleAtk, eid, idJeu, niv, lvComp, aggro, renforce, ex, traces, surcharge: st.surcharge || null, ...extra });
}

/** Énergie rendue par l'ultime : SPBase 5 (AvatarSkillConfig, AttackType Ultra), multipliée par la régénération d'énergie comme toute compétence. */
const energieUlt = (a) => (globalThis.SANS_RER_ULT ? 5 : 5 * (1 + (a.err || 0)));
/** Change la VIT d'une unité en conservant la part de jauge déjà parcourue. */
function changerVit(x, delta) {
  if (!delta) return;
  const v0 = x.spd;
  x.spd = Math.max(1, x.spd + delta);
  x.av *= v0 / x.spd;
}

/** Étiquette d'IA DamageIncreaseTypeBP (Config/ConfigCharacter/Avatar/*_Config.json, clé dynamique −2136914891). */
const SOUTIENS_BP = new Set(["asta", "astrayao", "bronya", "fuxuan", "fugue", "hanya", "hysilens", "rmc", "robinest", "robin", "ruanmei", "silverwolf", "sparkle", "sunday", "tingyun", "tribbie", "yaoguang", "yukong"]);
/** Étiquette d'IA DamageCarry (mêmes fichiers, clé dynamique 762466). */
const PORTEURS = new Set(["acheron", "ellen", "aglaea", "aion", "anaxa", "archer", "argenti", "arlan", "ashveil", "aventurine", "avw", "blackswan", "blade", "bladem", "boothill", "castorice", "cerydra", "cipher", "clara", "cyrene", "dahlia", "danheng", "danhengpt", "dhil", "evanescia", "feixiao", "gilgamesh", "guinaifen", "herta", "himeko", "himekonova", "hook", "hyacine", "hysilens", "jade", "jingliu", "jingyuan", "kafka", "lingsha", "luciole", "luka", "march", "mcdestru", "micha", "moze", "mydei", "nocterna", "perle", "phainon", "qingque", "rappa", "ratio", "rin", "saber", "sampo", "seele", "serval", "sparxie", "sushang", "sw999", "theherta", "topaz", "welt", "xueyi", "yanqing", "yunli"]);
/**
 * Allié choisi par l'auto-combat pour un événement à cibler (20029, 20040 : ComplexSkillAI, Base_Common_CompareDPTWithDamageCarry =
 * IsCombatPowerWeightedRandomTarget, PowerOfDamageCarry 2) : tirage au hasard, un DamageCarry compte double.
 * Approche : la puissance de combat, calculée par le jeu, est prise égale pour tous les alliés.
 */
function tirePorteur(s, l) {
  const w = l.map((a) => (PORTEURS.has(a.name) ? 2 : 1));
  let q = s.rand() * w.reduce((x, y) => x + y, 0);
  for (let i = 0; i < l.length; i++) if ((q -= w[i]) < 0) return l[i];
  return l[l.length - 1];
}
const KITS = {};
export const KITS_SIMULES = KITS;

/** AllLightTeam : les persos et leurs mnémesprits (Ability21018 ; vidéo du 2026-12-23 : Mem avancé par le cône de Tribbie). */
const avecMnemesprits = (s) => [...s.allies, ...s.extra.filter((x) => x.mem && x.alive && !s.allies.includes(x))];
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
  s.hit(t, t.max * PJ(t, "talent.mult", nv(t, 0.18, "Talent")), "quantum", [["boss", 1, 5], ["L", 1, 5], ["R", 1, 5]], { kind: "fua", dmg_bonus: E(t, 6) ? 7.29 : 0 });
  if (s.g.benit === "tribbie" && s.g.zone > 0 && s.has("cyrene")) s.hit(t, t.max * PJ(t, "ult.mult2", nv(t, 0.12, "Ultra")), "quantum", [["boss", 1, 0], ["L", 1, 0], ["R", 1, 0]], { kind: "other", attack: false }); // Ode au Passage
  s.gain(t, PJ(t, "talent.energie", 5)); // texte du jeu : l'ATQ de suivi rend 5 énergie (SPBase 140304)
  t.agneau = Math.min(3, (t.agneau || 0) + 1);
  t.buffs.agneau = 3;
}

/** Conversation post-opératoire : soins prodigués + x % pendant l'ultime (jusqu'à l'action suivante). */
function finPostOp(s) {
  for (const a of s.allies) if (a.postOpActif) { a.healB -= a.postOpActif; a.postOpActif = 0; }
}

/** Appelée par chaque ultime qui part : bonus Élan, puis effets de cônes « après l'ultime ». */
/** Actions que les règles du joueur peuvent déclencher. */
function apiRegles(s) {
  return {
    gain: (x, v) => s.gain(x, v),
    avance: (x, p) => fwd(s, x, p),
    pc: () => s.gagnePC(),
    vit: (x, p) => changerVit(x, p * (x.vitBase || x.spd)),
    dgtAdd: (x, p) => s.hit(x, x.atk * p, x.elem, [["boss", 1, 0]], { kind: "other", attack: false }),
  };
}

function mom(s, a) {
  if (a && a.surcharge && !a.mem) declencherRegles(s, "apresUltime", a, apiRegles(s));
  if (a.lcPostOp && !a.postOpActif) { a.postOpActif = a.lcPostOp; a.healB += a.lcPostOp; }
  if (s.buff === "momentum") a.buffs.mom = 3;
  if (s.buff === "colere" && !a.mem) a.buffs.colere = 2;
  const gi = s.get("gilgamesh");
  if (gi && a !== gi) {
    gi.buffs.gilUlt = PJ(gi, "talent.duree", 3) + 1;
    if (E(gi, 6)) gi.regle = Math.min(PJ(gi, "e6.cumuls", 3), (gi.regle || 0) + 1); // E6, texte du jeu : Règle d'or +1 par ultime allié (3 max)
    if (T(gi, 1)) { // trace « Incipit épique »
      gilInteret(s, gi, PJ(gi, "a2.valeur2", 2));
      s.gain(gi, (PJ(gi, "a2.valeur3", 0.3) * (a.ecost || 0)) / (1 + (gi.err || 0)));
    }
  }
  const hh = s.get("huohuo");
  if (hh && a !== hh) huoDivine(s, hh, a);
  const hn = s.get("himekonova");
  if (hn && a !== hn && !a.mem && hn.protocole === "verdict" && ++hn.ultsEq >= (E(hn, 1) ? 1 : 2) && hn.libres < 2) {
    hn.ultsEq = 0;
    hnLibre(s, hn); // Verdict : soutien gratuit après 2 ultimes de coéquipiers
  }
  const sb = s.get("saber");
  if (sb && a !== sb) {
    saberRes(s, sb, PJ(sb, "talent.cumuls", 3));
    sb.buffs.saberUlt = PJ(sb, "talent.duree", 2) + 1;
  }
  const dl = s.get("dhil");
  if (dl && a !== dl && E(dl, 6)) dl.e6 = Math.min(3, (dl.e6 || 0) + 1);
  const pe = s.get("perle");
  if (pe && pe.firewall && a.name === pe.canon && PID_ELATION[a.name]) {
    pe.firewall = false;
    pe.energy += 90; // Perle, trace : 90 énergie fixes quand le Canon esthétique lance son ultime
  }
  tribbieFua(s, a); // texte du jeu : tout ultime d'un autre allié déclenche l'ATQ de suivi de Tribbie (1 fois par allié : sans double emploi avec les appels des kits)
  s.apresUlt(a);
}

/** Cibles d'un effet « à tous les ennemis » : les 3 emplacements, plus les ennemis au-delà en mode rencontre (5 sur le terrain). */
const tousEnnemis = (s) => (s.enc ? s.enc.vivants().map((e) => s.enc.cleDe(e)) : ["boss", "L", "R"]);
/** Action des ennemis retardée de r (ModifyActionDelay). Mode rencontre : `cibles` ou tous les ennemis présents ; sinon le boss (et les bras). s.boss est factice en rencontre. */
function retarder(s, r, cibles = null, bras = false) {
  if (s.enc) { for (const e of cibles || s.enc.vivants()) e.av += (r * 10000) / e.spd; return; }
  for (const u of bras ? [s.boss, s.armu] : [s.boss]) u.av += (r * 10000) / u.spd;
}
/** Emprisonnement posé par Welt : VIT −10 % jusqu'au prochain tour de l'ennemi, action retardée de r. */
function emprisonner(s, r) {
  s.g.prison = Math.max(s.g.prison || 0, 1);
  if (s.enc) for (const e of s.enc.vivants()) if (!e.prison) { e.prison = 1; changerVit(e, -0.1 * e.vitBase); }
  retarder(s, r);
}
/** Ennemis adjacents à la cible `c` (emplacement ou ennemi). Hors rencontre : les deux autres emplacements. */
function adjacents(s, c) {
  if (!s.enc) return ["boss", "L", "R"].filter((x) => x !== c);
  const v = s.enc.vivants(), i = v.indexOf(s.enc.slot(c));
  return i < 0 ? [] : [v[i - 1], v[i + 1]].filter(Boolean).map((e) => s.enc.cleDe(e));
}
/** « Unité ennemie aléatoire » : même chance pour chaque ennemi ciblable présent (et non pour chacun des 3 emplacements). */
function cibleAlea(s) {
  if (!s.enc) return s.choice(["boss", "L", "R"]);
  const v = s.enc.vivants().filter((e) => !e.inselectable);
  return v.length ? s.enc.cleDe(s.choice(v)) : "boss";
}
const AOE = (tg) => [["boss", 1, tg], ["L", 1, tg], ["R", 1, tg]];

/* --- Castorice + Netherwing --- */
/** Trace « Torche inversée » (MServant_Castorice_PointB2_OnListen, OnAbilityPropertyChange CurrentHP) : VIT +40 % dès que les PV repassent à 50 %, perdue dès qu'ils passent dessous. */
function torcheCastorice(a) {
  if (!T(a, 2)) return;
  const oui = a.hp >= 0.5 * a.max;
  if (oui === !!a.torche) return;
  a.torche = oui;
  changerVit(a, (oui ? 0.4 : -0.4) * a.vitBase);
}
function castoriceInvoque(s, a, pv) {
  const w = new U({ name: "netherwing", elem: "quantum", hp: NW_MAX, spd: 165, mem: true, owner: a, cr: a.cr, cd: a.cd + (a.cdMemo || 0), dmg: a.dmg, energy: null });
  w.max = NW_MAX;
  w.hp = pv;
  w.av = 0;
  w.turns = 0;
  s.nw = w;
  s.extra.push(w);
  // Cyrène, Ode à la Vie et à la Mort : l'excédent consommé renforce « Ailes ravageuses de ruines »
  // (+0,24 % de multiplicateur par 1 % d'excédent, +0,48 % de plus avec ≤ 2 ennemis).
  if (s.g.benit === "castorice" && s.g.newbud > NW_MAX) {
    const exc = ((s.g.newbud - NW_MAX) / NW_MAX) * 100;
    const nEnn = 1 + (s.arms.L.br ? 0 : 1) + (s.arms.R.br ? 0 : 1);
    w.odeMult = 1 + exc * (0.0024 + (nEnn <= 2 ? 0.0048 : 0));
  }
  s.g.newbud = 0;
  s.g.nwEquipe = 3; // talent du mnémesprit : +10 % DGT à l'équipe pendant 3 tours
  if (E(a, 2)) {
    // E2 : 2 cumuls d'Ardeur des flammes (Souffles sans perte de PV, Castorice avancée
    // de 100 %), et +30 % de Nouvelle pousse à la prochaine compétence renforcée.
    w.ardeur = 2;
    s.g.casE2 = true;
  }
}
function castoriceUlt(s, a, free = false) {
  if (s.nw === null && (s.g.newbud >= NW_MAX || free)) {
    castoriceInvoque(s, a, free ? NW_MAX : s.g.newbud);
    s.say("Castorice ultime : Netherwing");
    tribbieFua(s, a);
    mom(s, a);
  }
}
KITS.castorice = {
  make: (s, st) => {
    const u = unit("castorice", "quantum", st, { energy: null, invoc: true });
    u.spd0 = u.spd;
    if (T(u, 2)) { u.torche = true; changerVit(u, 0.4 * u.vitBase); } // trace « Torche inversée » : VIT +40 % dès le début (PV pleins ≥ 50 %)
    return u;
  },
  ult: castoriceUlt,
  turn(s, a) {
    if (s.nw === null && s.g.newbud >= NW_MAX) castoriceUlt(s, a);
    if (!s.peutPC()) {
      // Plus de point de compétence : attaque normale (50 % PV max, pas de ponction de PV).
      const tgt = !s.enc && !s.arms.R.br ? "R" : "boss";
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "quantum", [[tgt, 1, 10]], { kind: "basic" });
      s.gagnePC();
      a.lastBasic = true;
      s.say(`Castorice attaque normale (PC ${s.sp})`);
    } else if (s.nw !== null) {
      // Compétence renforcée « Étreinte du dragon funeste » (E1 : ×1,2 / ×1,4 sous 80 % / 50 % PV).
      s.depensePC();
      const visees = s.enc ? new Set(s.enc.vivants()) : null;
      const e1 = castoriceE1(s, a);
      for (const x of s.equipe()) s.lose(x, x.hp * PJ(a, "comp-renforcee.pv", 0.4), true);
      s.hit(a, a.max * PJ(a, "comp-renforcee.mult", nv(a, 0.3, "BPSkill")), "quantum", AOE(10), { kind: "skill", extra_mult: e1 });
      s.hit(s.nw, a.max * PJ(a, "comp-renforcee.mult2", nv(a, 0.5, "BPSkill")), "quantum", AOE(10), { kind: "skill", attack: false, extra_mult: e1, ignore_weak: E(a, 6) });
      conjointeMem(s, s.nw, visees);
      if (s.g.casE2) {
        s.g.casE2 = false;
        s.g.newbud = Math.min(NW_MAX, s.g.newbud + 0.3 * NW_MAX);
      }
      s.say("Castorice compétence améliorée");
    } else {
      s.depensePC();
      for (const x of s.equipe()) s.lose(x, x.hp * PJ(a, "comp.pv", 0.3), true);
      const tgt = !s.enc && !s.arms.R.br ? "R" : "boss";
      const side = ["boss", "L", "R"].filter((t) => t !== tgt).slice(0, 2);
      const cm = PJ(a, "comp.mult", nv(a, 0.5, "BPSkill"));
      const cm2 = PJ(a, "comp.mult2", 0.6 * cm) / cm; // adjacents : 30 % des PV max (soit 0,6 × 50 %)
      s.hit(a, a.max * cm, "quantum", [[tgt, 1, 20], [side[0], cm2, 10], [side[1], cm2, 10]], { kind: "skill" });
      s.say(`Castorice compétence · Newbud ${(s.g.newbud / 340).toFixed(0)}%`);
    }
    if (s.g.nwEquipe > 0) s.g.nwEquipe -= 1;
    // Trace « Torche inversée » : VIT +40 % suivie à chaque changement de PV (torcheCastorice).
    // (décompte de g.sun désormais générique dans tourAllie)
    // (E4 du Pionnier : charge de Mem +3 % pour tout allié à 0 énergie max, désormais dans tourAllie)
    if (s.g.newbud >= NW_MAX && s.nw === null) castoriceUlt(s, a);
  },
};

/** Castorice E1 : DGT ×1,2 si la cible est à ≤ 80 % PV, ×1,4 à ≤ 50 %. */
function castoriceE1(s, c) {
  if (!E(c, 1)) return 1;
  const f = s.fracPV();
  return f <= 0.5 ? 1.4 : f <= 0.8 ? 1.2 : 1;
}
/**
 * « Ailes ravageuses de ruines » : à la fin d'une série de Souffles (Skill23) ou, hors de son tour, dès que le Cocon lunaire a vidé ses PV
 * (MServant_CastoriceServant_Deathrattle : capacité insérée après l'action en cours, mêmes 6 rebonds et même soin).
 */
function ailesRuines(s, w, k = 0, regler = null) {
  const c = w.owner, e1 = castoriceE1(s, c), e6 = E(c, 6);
  const tgts = []; // « Ailes ravageuses » (Skill23) : non insérable aussi, donc sans les renforts
  const rebonds = PJ(c, "memo-talent-ailes.cumuls", nv(c, 6, "MemospriteSkill")) + (e6 ? 3 : 0);
  for (let i = 0; i < rebonds; i++) tgts.push(cibleAlea(s));
  for (const t of tgts) {
    s.hit(w, c.max * PJ(c, "memo-talent-ailes.mult", nv(c, 0.4, "MemospriteTalent")), "quantum", [[t, 1, 5]], { kind: "mem", dmg_bonus: T(c, 3) ? 0.3 * Math.min(k, 6) : 0, attack: false, extra_mult: e1 * (w.odeMult || 1), ignore_weak: e6 });
  }
  if (regler) regler();
  else s.hit(w, 0, "quantum", AOE(0), { kind: "mem", ignore_weak: e6 });
  if (s.enc) s.enc.verrou = false;
  for (const x of s.equipe()) s.heal(x, c.max * PJ(c, "memo-talent-ailes.soin", nv(c, 0.06, "MemospriteSkill")) + PJ(c, "memo-talent-ailes.soin-plat", nv(c, 800, "MemospriteSkill")));
  s.say(k || regler ? `Netherwing : ${k} Souffles + explosion` : "Netherwing : PV à 0, explosion");
  w.alive = false;
  s.extra.splice(s.extra.indexOf(w), 1);
  s.nw = null;
  if (s.g.luoAttente) { s.g.luoAttente = false; luoAuto(s); }
  if (w.owner.fleur) fwd(s, w.owner, 0.12); // cône signature : avance quand le mnémosprite disparaît
}
KITS.netherwing = {
  make: () => null,
  ult: () => {},
  turn(s, w) {
    w.turns += 1;
    // Auto-combat (Servant_CastoriceServant_00_ComplexSkillAI) : Souffle (base 2) toujours préféré à la Griffe (0,2).
    const burst = !!s.enc || w.turns >= 3 || s.broken || (s.frag && s.hasWeak("boss", "quantum")) || s.g.sun > 0 || s.tough < 250;
    const c = w.owner;
    const e1 = castoriceE1(s, c);
    const e6 = E(c, 6); // E6 : ignore le type de faiblesse ; +3 rebonds
    // Pionnier Souvenir E2 : +8 énergie quand un mnémesprit allié (autre que Mem) agit, 1 fois par tour.
    // (désormais générique dans tourAllie pour tout mnémesprit allié hors Mem)
    if (!burst && w.turns < 3) {
      s.hit(w, c.max * PJ(c, "memo-comp-griffe.mult", nv(c, 0.4, "MemospriteSkill")), "quantum", AOE(10), { kind: "mem", extra_mult: e1, ignore_weak: e6 });
      s.say("Netherwing : Griffe");
      return;
    }
    if (w.vitDouble) { w.vitDouble = false; w.spd /= 2; }
    let k = 0;
    const mults = [["mult", 0.24], ["mult2", 0.28], ["mult3", 0.34]].map(([k, m]) => PJ(c, `memo-comp-souffle.${k}`, nv(c, m, "MemospriteSkill")));
    // Servant_CastoriceServant_00_Ability : chaque Souffle retire 25 % des PV max (minimum 1), frappe, puis BP_OneMore_SkillChange contrôle les PV,
    // soins reçus pendant le Souffle compris. À 25 % ou moins (BPCost_3), le Souffle suivant est le dernier (BP_Explode), sauf si un soin
    // le fait repasser au-dessus : BP_Explode et BPCost_3 sont alors retirés. Souffles « IsSkillInsertable: false » : ultimes et renforts attendent.
    const cout = 0.25 * NW_MAX;
    let bas = w.hp <= cout, fini = !!w.explose && bas;
    w.explose = false;
    if (s.enc) s.enc.verrou = true;
    // Toute la série est UNE attaque (SkillPerformFinish, SkipAttackSettlement: true ; texte du jeu « lors d'une même attaque » ; guides KQM et
    // Honey Hunter : un seul soin de Luocha) : Souffles et explosion sans règlement, puis regler() une fois (soins, Tribbie, Ferveur : OnAfterAttack).
    const touches = new Set();
    const regler = () => {
      const o = { kind: "mem", ignore_weak: e6, touches };
      if (touches.size) s.hit(w, 0, "quantum", AOE(0), o);
    };
    while (!fini && k < 30) {
      const gratuit = (w.ardeur || 0) > 0;
      fini = bas && !gratuit;
      if (!gratuit) {
        const avant = w.hp;
        w.hp = Math.max(1, w.hp - cout);
        if (w.hp < avant) s.cumulCastorice();
      }
      if (s.enc) for (const e of s.enc.vivants()) touches.add(e);
      else touches.add("boss").add("L").add("R");
      s.hit(w, c.max * mults[Math.min((w.niveau || 0) + k, 2)], "quantum", AOE(10), { kind: "mem", attack: false, dmg_bonus: T(c, 3) ? 0.3 * Math.min(k + 1, 6) : 0, extra_mult: e1, ignore_weak: e6 }); // trace « Aux confins du vent d'ouest » : cumul posé avant les DGT de chaque Souffle (Servant_CastoriceServant_Skill02_Phase02)
      if (gratuit) {
        w.ardeur -= 1; // Castorice E2 : le cumul paie le Souffle, Castorice avance de 100 %
        fwd(s, c, 1.0);
      }
      k += 1;
      bas = w.hp <= cout;
      if (!bas) fini = false;
      if (s.enc && s.enc.finie) break;
      if (s.enc && w.turns < 3 && !s.enc.vivants().length) {
        // Plus aucun ennemi : fin du tour, Aile du néant reste. Trace « Torche inversée » : VIT +100 % pendant 1 tour.
        w.explose = fini;
        s.enc.verrou = false;
        w.niveau = Math.min(2, (w.niveau || 0) + k);
        if (T(c, 2)) { w.spd *= 2; w.vitDouble = true; }
        regler();
        s.g.luoAttente = false;
        luoAuto(s); // les PV perdus par les Souffles peuvent déclencher le soin automatique de Luocha, une fois la série finie
        s.say(`Netherwing : ${k} Souffles, plus d'ennemi, tour terminé`);
        return;
      }
    }
    ailesRuines(s, w, k, () => regler());
  },
};

/* --- Pionnier Souvenir + Mem (mnémesprit : une vraie unité liée à son invocateur) ---
 * Mem : PV max = 80 % des PV max du Pionnier + 640, VIT initiale 130 ; ATQ, CRIT et DGT CRIT
 * du Pionnier. Tant qu'il est là : DGT CRIT de tous les alliés +12 % de ses DGT CRIT + 24 %.
 * Charge : +1 % tous les 10 points d'énergie régénérés par l'équipe, +50 % à l'invocation
 * (+40 % la première fois, trace), +5 % par « Du balai », +40 % par l'ultime, +10 % par la
 * compétence (si Mem est là) et par l'ATQ normale renforcée. Tour de Mem : « Du balai les
 * méchants ! » (4 × 36 % sur un ennemi aléatoire + 90 % sur tous) ; à 100 % de charge il agit
 * immédiatement, puis « Laisse-moi t'aider ! » : le DPS avance de 100 % et reçoit Soutien de Mem
 * 3 tours (DGT réels = 28 % de ses DGT ; +2 % par tranche de 10 d'énergie max au-delà de 100,
 * max +20 %). Mem peut être visé ; à 0 PV il disparaît et le Pionnier avance de 25 %.
 * Pionnier : compétence = invoque Mem (ou le soigne de 60 % + 10 % de charge) ; ultime = invoque
 * Mem, +40 % de charge, Mem inflige 240 % de son ATQ à tous, +1 Épopée (2 max) ; avec Épopée et
 * Mem présent, l'ATQ normale devient « Ensemble, traçons demain ! » (120 % + 120 % sur tous).
 * E1 CRIT +10 % à l'allié soutenu ; E2 +8 énergie quand un autre mnémesprit agit ; E4 +3 % de
 * charge quand un allié sans énergie agit, DGT réels +6 % ; E6 CRIT de l'ultime 100 %.
 */
/** Attaque conjointe : le mnémesprit co-attaquant a aussi son OnAfterAttack (Fiction « Fan », Plus5AddOn_Servant ; vidéo du joueur du 2026-12-23 : Panache d'Aha 33). */
function conjointeMem(s, m, visees) {
  if (s.enc && s.enc.cfg.fever && visees && visees.size) feverAttaque(s, m, "mem", null, visees);
}
function memCharge(s, x) {
  const m = s.memU;
  if (!m || !m.alive) return;
  s.g.memc = Math.min(1, s.g.memc + x);
  if (s.g.memc >= 1 && !s.g.memPret) {
    s.g.memPret = true;
    m.av = 0; // à 100 % de charge, Mem agit immédiatement
  }
}
function invoquerMem(s, p) {
  if (s.memU && s.memU.alive) return s.memU;
  const m = new U({
    name: "mem", elem: "ice", hp: PJ(p, "talent.pv", nv(p, 0.8, "Talent")) * p.max + PJ(p, "talent.pv-plat", nv(p, 640, "Talent")), spd: 130, mem: true, owner: p,
    atk: p.atk, cr: p.cr, cd: p.cd, dmg: p.dmg, df: p.df, energy: null, aggro: 100,
  });
  m.av = 10000 / 130;
  s.memU = m;
  s.extra.push(m);
  s.g.memc = 0;
  memCharge(s, PJ(p, "memo-talent-go.valeur", nv(p, 0.5, "MemospriteTalent")) + (s.memDejaVu || !T(p, 1) ? 0 : 0.4));
  s.memDejaVu = true;
  s.say("Pionnier : Mem invoqué");
  return m;
}
function memDisparait(s) {
  const m = s.memU;
  if (!m) return;
  m.alive = false;
  s.extra.splice(s.extra.indexOf(m), 1);
  s.memU = null;
  s.g.memPret = false;
  if (m.owner.alive === false) { s.say("Mem disparaît avec le Pionnier"); return; }
  fwd(s, m.owner, PJ(m.owner, "memo-talent-regret.avance", nv(m.owner, 0.25, "MemospriteTalent")));
  s.say("Mem disparaît (Pionnier avancé de 25 %)");
}
function rmcUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    const m = invoquerMem(s, a);
    memCharge(s, PJ(a, "ult.charge", nv(a, 0.4, "Ultra")));
    s.hit(m, m.atk * PJ(a, "ult.mult", nv(a, 2.4, "Ultra")), "ice", AOE(20), { kind: "ult", cr_bonus: E(a, 6) ? 1 : 0 });
    if (T(a, 4)) a.epopee = Math.min(2, (a.epopee || 0) + 1); // trace « Épilogue à écrire »
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.rmc = {
  make: (s, st) => {
    const u = unit("rmc", "ice", st, { energy: 80, ecost: 160, epopee: 0 });
    if (T(u, 1)) u.av *= 0.7; // trace « Sceptre de la mémoire » : action avancée de 30 % au début du combat
    s.g.memc = 0;
    return u;
  },
  ult: rmcUlt,
  turn(s, a) {
    rmcUlt(s, a);
    const m = s.memU;
    s.say(`Pionnier joue (énergie ${Math.round(a.energy)}, charge de Mem ${Math.round(100 * (s.g.memc || 0))} %, PC ${s.sp})`);
    const tgt = !s.enc && !s.arms.R.br ? "R" : "boss";
    if (!m && s.peutPC()) {
      s.depensePC();
      invoquerMem(s, a);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else if (m && (m.hp < 0.5 * m.max || (s.enc && s.sp >= 4 && !(a.epopee > 0))) && s.peutPC(1)) { // auto-combat (AddNP_PlayerBoy_30_BPSkill) : dès 4 points de compétence, sinon pour soigner Mem ; l'ATQ renforcée passe avant (Skill11, poids 10)
      s.depensePC();
      s.heal(m, m.max * PJ(a, "comp.soin", nv(a, 0.6, "BPSkill")));
      memCharge(s, PJ(a, "comp.charge", nv(a, 0.1, "BPSkill")));
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else if (m && a.epopee > 0) {
      // « Ensemble, traçons demain ! » : ATQ conjointe du Pionnier et de Mem.
      a.epopee -= 1;
      const mr = PJ(a, "atq-renforcee.mult", nv(a, 1.2, "Normal"));
      const visees = s.enc ? new Set(s.enc.vivants()) : null;
      s.hit(a, a.atk * mr, "ice", AOE(5), { kind: "basic" }); // Avatar_PlayerBoy_30_Skill11 : StanceValue = robustesse / 2 pour lui, l'autre moitié pour Mem (Skill11_Stance)
      s.hit(m, m.atk * mr, "ice", AOE(5), { kind: "basic", attack: false });
      conjointeMem(s, m, visees);
      if (s.g.benit === "rmc" && s.has("cyrene")) cyreneMenuet(s, s.get("cyrene")); // Ode à la Création
      memCharge(s, PJ(a, "atq-renforcee.charge", nv(a, 0.1, "Normal")));
      s.gagnePC();
      s.gain(a, PJ(a, "atq-renforcee.energie", 30)); // texte du jeu : SPBase 30 (AvatarSkillConfig 800808)
      a.lastBasic = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [[tgt, 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};
KITS.mem = {
  make: () => null,
  ult: () => {},
  turn(s, m) {
    const p = m.owner;
    m.atk = p.atk;
    m.cr = p.cr;
    m.cd = p.cd;
    if (s.g.memPret) {
      // « Laisse-moi t'aider ! » sur le DPS.
      const t = sundayTarget(s, p);
      s.g.memPret = false;
      s.g.memc = 0;
      s.g.mem = 3;
      s.g.memCible = t.name;
      if (t !== m) t.av = 0; // ModifyActionDelay sur la seule cible (Skill11_Phase02) : Aile du néant n'est pas avancé
      s.gain(p, 10); // SPBase 1800707 : 10 énergie pour le Pionnier
      s.cibler(p, [t]);
      s.say(`Mem : Soutien de Mem sur ${t.name}`);
      return;
    }
    // Une seule attaque (Skill01_Phase02) : 4 rebonds puis la zone, réglée une fois avec tous les ennemis touchés.
    const touches = new Set();
    const noter = (c) => { const e = s.enc ? s.enc.slot(c) : c; if (e) touches.add(e); };
    for (let i = 0; i < 4; i++) { const c = cibleAlea(s); noter(c); s.hit(m, m.atk * PJ(p, "memo-comp.mult", nv(p, 0.36, "MemospriteSkill")), "ice", [[c, 1, 5]], { kind: "mem", attack: false }); }
    for (const c of tousEnnemis(s)) noter(c);
    s.hit(m, m.atk * PJ(p, "memo-comp.mult2", nv(p, 0.9, "MemospriteSkill")), "ice", AOE(10), { kind: "mem", touches });
    s.gain(p, 10); // SPBase 1800701 : 10 énergie pour le Pionnier
    if (T(p, 2)) memCharge(s, 0.05); // trace « Petite parabole »
  },
};

/* --- Tribbie --- */
function tribbieUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.g.zone = PJ(a, "ult.duree", 2);
    a.fuaDeja.clear();
    if (T(a, 2)) { // trace « Boule de cristal ailée » : PV max +9 % de la somme des PV max alliés ; texte du jeu : les PV actuels augmentent du même montant
      const max0 = a.max;
      a.max = a.hp0 + 0.09 * s.allies.reduce((t, x) => t + (x === a ? a.hp0 : x.max), 0); // SKL03_PointB2 : somme de tous les personnages, Tribbie comprise (sans son propre bonus)
      if (a.max > max0) a.hp += a.max - max0;
    }
    s.hit(a, a.max * PJ(a, "ult.mult", nv(a, 0.3, "Ultra")), "quantum", AOE(20), { kind: "ult" });
    if (E(a, 6)) tribbieFua(s); // E6 : ATQ de suivi du talent après son ultime
    // « Ça n'arrête pas de danser ! » : avance de 16 % (S1) à 24 % (S5).
    if (a.danse) for (const x of avecMnemesprits(s)) fwd(s, x, 0.14 + 0.02 * a.danse);
    mom(s, a);
    s.say("Tribbie ultime : zone");
  }
}
KITS.tribbie = {
  make: (s, st) => {
    const u = unit("tribbie", "quantum", st, { energy: 60, ecost: 120, danse: Number.isFinite(st.danse) ? st.danse : DEFAUTS.tribbie.danse, fuaDeja: new Set(), agneau: 0 });
    if (!(st.traces && st.traces[3] === false)) u.energy += 30 * (1 + (u.err || 0)); // trace : 30 énergie au départ (non fixe)
    return u;
  },
  ult: tribbieUlt,
  turn(s, a) {
    tribbieUlt(s, a);
    // Révélation et zone : LifeStepMoment ModifierPhase1End, un tour de moins au DÉBUT du tour de Tribbie (texte du jeu).
    s.g.numi = Math.max(0, s.g.numi - 1);
    s.g.zone = Math.max(0, s.g.zone - 1);
    if (a.max > a.hp0 && s.g.zone === 0) {
      a.max = a.hp0;
      a.hp = Math.min(a.hp, a.max);
    }
    if (s.g.numi <= 1 && s.peutPC()) {
      s.depensePC();
      s.g.numi = PJ(a, "comp.duree", 3);
      s.say("Tribbie compétence : Révélation");
      // compétence de Tribbie : cible « Caster » dans le jeu (Avatar_Tribbie_00_Config), elle ne vise pas les alliés
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.say("Tribbie attaque normale");
      s.gagnePC();
      const tgt = !s.enc && !s.arms.R.br ? "R" : "boss";
      const cotes = ["boss", "L", "R"].filter((x) => x !== tgt);
      const m = PJ(a, "atq.mult", nv(a, 0.3, "Normal"));
      const m2 = PJ(a, "atq.mult2", nv(a, 0.15, "Normal"));
      s.hit(a, a.max * m, "quantum", [[tgt, 1, 10], [cotes[0], m2 / m, 5], [cotes[1], m2 / m, 5]], { kind: "basic" });
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Luocha --- */
function luochaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2, "Ultra")), "imag", AOE(20), { kind: "ult" });
    if (E(a, 6)) s.g.luoE6 = 2; // E6 : toutes les RÉS −20 % pendant 2 tours
    luoFleur(s, a);
    s.say("Luocha ultime");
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
/** Effet de la compétence de Luocha (manuelle ou automatique) : soin (E2 : +30 % sous 50 % de PV, sinon bouclier), dissipation (A2), cumul de Fleur de l'abîme. */
function luoSoin(s, L, cible, auto) {
  const bas = (cible.hp - cible.over) / cible.max <= 0.5 || auto;
  const soin = (L.atk * PJ(L, "comp.mult", nv(L, 0.6, "BPSkill")) + PJ(L, "comp.valeur", nv(L, 800, "BPSkill"))) * (1 + L.healB);
  s.heal(cible, soin * (E(L, 2) && bas ? 1.3 : 1));
  if (T(L, 1)) s.dissiper(cible); // « Renouveau de purification »
  s.cibler(L, [cible], true);
  if (E(L, 2) && !bas) cible.shield = Math.max(cible.shield || 0, L.atk * 0.18 + 240); // E2 : bouclier
  luoFleur(s, L);
  if (auto) s.gain(L, PJ(L, "comp.energie", 30)); // ModifySPNew est dans Skill02_Phase02, commune à la compétence et au soin automatique (Prydwen : +30 énergie)
}
/** Fleur de l'abîme : aucun cumul tant que la zone est là (Skill02/Skill03_Phase02 : ByIsContainModifier HealHPArea). Zone de 2 tours, sans compter le tour en cours de Luocha. */
function luoFleur(s, L) {
  if ((L.buffs.field || 0) > 0) return;
  L.stacks += 1;
  if (L.stacks < 2) return;
  L.stacks = 0;
  L.buffs.field = PJ(L, "talent.duree", 2) + (s.acteur === L ? 1 : 0);
  s.say("Luocha : zone déployée");
}
/** Soin automatique (Passive01_QuickHealthHP) : à chaque perte de PV de l'équipe, mnémesprits compris, l'allié au plus bas % de PV est soigné s'il est à 50 % ou moins ; 2 tours de recharge. */
function luoAuto(s) {
  const L = s.get("luocha");
  if (!L || !L.alive || L.cdAuto > 0) return;
  if (s.enc && s.enc.verrou) { s.g.luoAttente = true; return; } // série de Souffles : la capacité insérée attend la fin
  const r = (x) => (x.hp - (x.over || 0)) / x.max;
  const bas = [...s.equipe(), ...(s.nw ? [s.nw] : [])].filter((x) => x.hp > 0).sort((x, y) => r(x) - r(y))[0]; // AllTeammate + Caster : Aile du néant aussi
  if (!bas || r(bas) > 0.5) return;
  L.cdAuto = 2;
  s.say(`Luocha soin automatique : ${bas.name}`);
  luoSoin(s, L, bas, true); // texte du jeu : l'effet complet de la compétence (E2, A2, cumuls de Fleur) se déclenche tout seul
}
KITS.luocha = {
  make: (s, st) => unit("luocha", "imag", st, { energy: 50, ecost: 100, cdAuto: 0 }),
  ult: luochaUlt,
  turn(s, a) {
    luochaUlt(s, a);
    const excedent = soinExcedent(s);
    const low = excedent || plusBas(s);
    // texte du jeu : seul le déclenchement AUTOMATIQUE a 2 tours de recharge (cdAuto) ; la compétence manuelle n'en a pas.
    if ((excedent || (low.hp - low.over) / low.max < 0.5 || low.over > 0) && (excedent || s.peutPC(reserveSoin(low)))) {
      s.depensePC();
      s.say(`Luocha compétence : ${low.name}`);
      luoSoin(s, a, low, false);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      const tgt = !s.arms.L.br ? "L" : "boss";
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "imag", [[tgt, 1, 10]], { kind: "basic" });
      s.gain(a, PJ(a, "atq.energie", 20));
      s.gagnePC();
      a.cd_skill -= 1;
      a.lastBasic = true;
    }
    if (!s.enc && s.g.luoE6 > 0) s.g.luoE6 -= 1;
  },
};

/** DPS principal (cible des buffs à cible unique : Sunday, Bronya), par ordre de priorité. */
const PRIORITE_DPS = ["castorice", "feixiao", "acheron", "theherta", "luciole", "archer", "phainon", "seele", "clara", "kafka", "himeko", "moze"];
/** Persos qui frappent avec leur compétence (combat auto : ils passent d'abord pour les PC). */
const DPS = new Set([...PRIORITE_DPS, "blackswan", "jingliu", "blade", "bladem", "danheng", "dhil", "yunli", "argenti", "jingyuan", "topaz", "ratio", "boothill",
  "rappa", "ellen", "mydei", "aglaea", "anaxa", "hysilens", "cipher", "saber", "rin", "gilgamesh", "himekonova", "ashveil", "xueyi", "qingque", "herta", "serval",
  "sushang", "yanqing", "welt", "guinaifen", "sampo", "luka", "hook", "march", "mcdestru", "nocterna", "evanescia", "sparxie", "dahlia", "silverwolf", "aion"]);
function estDps(x) {
  if (x.role) return x.role === "dps";
  return DPS.has(x.name) || ["Warrior", "Rogue", "Mage"].includes(x.voie) && !["silverwolf"].includes(x.name);
}

/* --- Sunday --- */
function sundayTarget(s, soi = null) {
  for (const n of PRIORITE_DPS) if (s.get(n)) return s.get(n);
  const autre = (x) => x.name !== "sunday" && x !== soi;
  return s.allies.find((x) => autre(x) && x.role === "dps") || s.allies.find(autre);
}
/** Mnémesprit présent d'un allié (celui qui reçoit les bonus « et à son invocation » au moment du lancer). */
function mnemespritDe(s, t) {
  return (s.extra || []).find((x) => x.mem && x.owner === t && x.alive !== false) || null;
}
/** Invocateurs de mnémesprit : le bonus « a une invocation » n'existe que si le mnémesprit est là ; les autres invocations (Seigneur de la foudre, Numby…) sont permanentes. */
const estInvocateurMem = (u) => ["castorice", "rmc", "aglaea", "hyacine", "nocterna", "cyrene"].includes(u.name);
/** Cumuls posés par chaque compétence ou ultime de Sunday sur sa cible et sur l'invocation présente : « Supplice du prêtre » (relique) et Hymne (cône 23034). */
function cumulsDimanche(s, a, t) {
  const g = s.g, inv = mnemespritDe(s, t);
  const poser = (k, max, duree) => {
    const actif = g[k] > 0;
    g[`${k}InvN`] = inv ? Math.min(max, (actif && g[`${k}Inv`] === inv ? g[`${k}InvN`] : 0) + 1) : 0;
    g[`${k}Inv`] = inv;
    g[`${k}N`] = Math.min(max, (actif ? g[`${k}N`] : 0) + 1);
    g[k] = duree;
  };
  if (a.sacerdos) poser("sac", 2, 2);
  if (a.lcHymne) poser("hym", 3, 3);
}
function sundayUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    const t = sundayTarget(s);
    s.cibler(a, [t]);
    if (a.techSun) { a.techSun = false; techTempo(s, t, "dmg", 0.5, 2); } // technique : « une capacité » sur un allié, l'ultime comprise (AvatarSkillConfig 131307 : DGT +50 % 2 tours)
    s.g.beat = PJ(a, "ult.duree", 3);
    s.g.sun_t = t.name;
    s.g.beatInv = mnemespritDe(s, t);
    s.say(`Sunday ultime : Béatifié sur ${t.name}`);
    // Ultime : régénère 20 % de l'énergie max de la cible ; trace « Quête du repos » : au moins 40.
    if (t.energy !== null && t.ecost) t.energy += Math.max(PJ(a, "ult.energie", 0.2) * t.ecost, T(a, 1) ? 40 : 0);
    // Phaénon A4 « Feu interne », 2e partie : bénéficier de la régénération d'énergie d'une capacité d'un coéquipier → +1 Flamme divine.
    if (t.name === "phainon" && !t.khaslana && T(t, 2) && t.feuEnergieCle !== `${s.nActions || 0}|${a.name}`) { t.feuEnergieCle = `${s.nActions || 0}|${a.name}`; phFlammes(s, t, 1); }
    cumulsDimanche(s, a, t);
    if (E(a, 2) && !a.e2Fait) {
      a.e2Fait = true; // E2 : 2 PC récupérés après la première utilisation de l'ultime
      s.gagnePC(2);
    }
    if (E(a, 6)) sundayTalent(s, a); // E6 : l'ultime applique aussi le CRIT du talent
    // Messager 4p : ultime sur un allié → +12 % VIT à l'équipe pendant 1 tour,
    // soit environ 10,7 % d'avance sur le prochain tour de chacun.
    if (a.messagerN) for (const x of s.allies) fwd(s, x, 0.107 * a.messagerN);
    coneAscension(s, a);
    tribbieFua(s, a); // texte du jeu : l'ATQ de suivi de Tribbie part après l'ultime d'un allié
    mom(s, a);
  }
}
/** « Ascension terrestre » (23034, MEquip_23034_Main) : compétence ou ultime sur un seul allié → énergie, et 1 PC toutes les 2 fois. */
function coneAscension(s, a) {
  if (!a.lcAscension) return;
  s.gain(a, a.lcAscension);
  a.lcAscN = (a.lcAscN || 0) + 1;
  if (a.lcAscN >= 2) { a.lcAscN = 0; s.gagnePC(); }
}
/** Talent de Sunday : CRIT +20 % pour la cible, 3 tours (E6 : 3 cumuls, 4 tours). */
function sundayTalent(s, a) {
  s.g.sunCrN = E(a, 6) ? Math.min(3, (s.g.sunCr > 0 ? s.g.sunCrN || 0 : 0) + 1) : 1;
  s.g.sunCr = PJ(a, "talent.duree", E(a, 6) ? 4 : 3);
}
KITS.sunday = {
  make: (s, st) => { const u = unit("sunday", "imag", st, { energy: 65, ecost: 130 }); if (!(st.traces && st.traces[2] === false)) u.energy += 25 * (1 + (u.err || 0)); return u; }, // trace « Exaltation de la purification » (énergie non fixe)
  ult: sundayUlt,
  turn(s, a) {
    sundayUlt(s, a);
    if (s.g.beat > 0) s.g.beat -= 1; // Béatifié : un tour de moins au DÉBUT du tour de Sunday (Skill03_Link_ForCaster, ModifierPhase1End ; texte du jeu)
    const t = sundayTarget(s);
    // Auto-combat (Mul_Sunday_10_CheckBPSkill) : avec un seul PC, compétence seulement si le Béatifié est actif (elle rend son PC) ; sinon attaque normale.
    if (!s.peutPC() || (s.sp < 1.5 && !(s.g.beat > 0))) {
      s.say(`Sunday attaque normale (PC ${s.sp})`);
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "imag", [[!s.arms.L.br ? "L" : "boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
      return;
    }
    s.depensePC();
    if (s.g.beat > 0) s.gagnePC(); // compétence sur le Béatifié : 1 PC récupéré
    s.cibler(a, [t]);
    if (T(a, 3)) s.dissiper(t); // « Paume de la rédemption »
    s.g.sun_t = t.name;
    s.g.sun = PJ(a, "comp.duree", 2);
    s.g.sunInv = mnemespritDe(s, t);
    s.say(`Sunday compétence sur ${t.name} (Béatifié ${s.g.beat}, PC ${s.sp})`);
    if (a.techSun) { a.techSun = false; techTempo(s, t, "dmg", 0.5, 2); } // technique : +50 % DGT 2 tours
    sundayTalent(s, a); // CRIT : décompté à la fin des tours de la cible (tourAllie), texte du jeu : 3 tours de la cible
    if (E(a, 1)) s.g.sunIgn = 2; // E1 : la cible ignore 16 % de DÉF (invocations 40 %), 2 tours (décompté dans tourAllie, tour de la cible)
    cumulsDimanche(s, a, t);
    s.gain(a, PJ(a, "comp.energie", 30));
    coneAscension(s, a);
    a.lastSkill = true;
    t.av = 0;
    if (s.nw !== null && t.name === "castorice") s.nw.av = 0;
  },
};

/* --- Ruan Mei --- */
function rmUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.g.rmult = PJ(a, "ult.duree", E(a, 6) ? 3 : 2); // E6 : zone prolongée d'1 tour
    s.cibler(a, s.allies); // cible « AllTeamMember » dans le jeu
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.ruanmei = {
  make: (s, st) => {
    const u = unit("ruanmei", "ice", st, { energy: 65, ecost: 130 });
    // Trace « Bougie sur les flots » : +6 % DGT par 10 % d'effet de Rupture au-delà de 120 % (max +36 %).
    s.g.rmBonus = T(u, 3) ? Math.min(0.36, Math.max(0, Math.floor((u.brk - 1.2) * 10)) * 0.06) : 0;
    return u;
  },
  ult: rmUlt,
  turn(s, a) {
    if (T(a, 2)) s.gain(a, 5); // trace « Rêveries du temps qui passe »
    rmUlt(s, a);
    if (s.g.rm <= 1 && s.peutPC()) {
      s.depensePC();
      s.g.rm = PJ(a, "comp.duree", 3);
      // compétence de Ruan Mei : cible « Caster » dans le jeu, elle ne vise pas les alliés
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.gagnePC();
      const tgt = !s.enc && !s.arms.R.br ? "R" : "boss";
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [[tgt, 1, 10]], { kind: "basic" });
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    s.g.rm -= 1;
    s.g.rmult = Math.max(0, s.g.rmult - 1);
  },
};

/* --- Gallagher (E1 énergie de départ, E4 Ivresse +1 tour, E6 effet et efficacité de Rupture +20 %) --- */
/**
 * Ordre des ultimes en auto-combat quand plusieurs sont prêts : AIUltraSkillPriority des Avatar_*_ComplexSkillAI, dans l'ordre des paliers
 * de la page « Auto-Battle » du wiki (7 : sans étiquette ou ChargeAllOtherSP ; 6 : OnlyBuff ; 5 : DamageAndBuff ; 4 : DamageBeforeHeal ;
 * 3 : AddHP ; 2 : DamageAfterHeal ; 1 : le reste). À palier égal : ordre de l'équipe, de gauche à droite.
 */
const PRIO_ULT = {};
for (const [n, noms] of Object.entries({
  7: "tribbie aion cyrene",
  6: "asta bronya castorice gepard hanya clara march7p mcpreserv robin ruanmei sparkle topaz perle yunli bladem luciole sw999",
  5: "avw aventurine boothill jiaoqiu anaxa danhengpt rin cerydra gallagher lingsha luka luocha march sampo silverwolf welt blackswan hysilens pela yukong mcelation",
  4: "ellen astrayao evanescia gilgamesh argenti ashveil jingyuan theherta arlan cipher dhil herta jingliu mydei mcdestru qingque sparxie himeko jade kafka blade xueyi",
  3: "bailu lynx natasha serval hyacine",
  2: "rappa acheron archer danheng ratio nocterna fuxuan guinaifen himekonova hook misha moze seele sushang yanqing feixiao rmc saber aglaea fugue",
})) for (const x of noms.split(" ")) PRIO_ULT[x] = Number(n);

/**
 * Ultimes de soin (Natasha, Bailu, Lynx, Gallagher : Ultra_*_TeamHPCheck) : gardés jusqu'à ce qu'un allié soit à 50 % de ses PV ou moins.
 * Exception du jeu pour Gallagher : lancé tout de suite si l'équipe a un buff de super rupture (STAT_SuperBreakBuff).
 */
function ultSoinRetenu(s, a) {
  if (!s.enc) return false;
  if (a.name === "gallagher" && ((a.superRupture || 0) > 0 || s.has("fugue") || s.has("mcharmo"))) return false;
  return !s.allies.some((x) => x.alive && !x.parti && x.hp - (x.over || 0) <= 0.5 * x.max);
}

function galUlt(s, a, free = false) {
  if (free || (a.energy >= a.ecost && !ultSoinRetenu(s, a))) {
    if (!free) a.energy = energieUlt(a);
    s.g.besot = PJ(a, "ult.duree", E(a, 4) ? 3 : 2);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.5, "Ultra")), "fire", AOE(20), { kind: "ult" });
    reveAcheron(s); // Ivresse
    a.fouet = true;
    if (T(a, 2)) { if (PJ(a, "a4.avance", 1) >= 1) a.av = 0; else fwd(s, a, PJ(a, "a4.avance", 1)); } // trace « Levure de bière »
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.gallagher = {
  make: (s, st) => {
    const u = unit("gallagher", "fire", st, { energy: 55, ecost: 110 });
    if (E(u, 6)) u.brk += 0.2; // E6 avant la trace : l'effet de Rupture +20 % compte dans les soins
    if (T(u, 1)) u.healB += Math.min(PJ(u, "a2.max", 0.75), PJ(u, "a2.valeur", 0.5) * (u.brk || 0)); // trace « Cocktail signature »
    if (E(u, 1)) u.energy += PJ(u, "e1.energie", 20) * (1 + (u.err || 0));
    return u;
  },
  ult: galUlt,
  turn(s, a) {
    galUlt(s, a);
    const excedent = soinExcedent(s);
    let low = excedent || plusBas(s);
    let soigne = excedent || (low.hp - low.over) / low.max < 0.6 || low.over > 0;
    if (s.enc && !excedent) {
      // Base_Gallagher_SingleHeal : allié à 50 % de PV ou moins, le plus blessé d'abord ; poids ×0,1 sur lui-même (l'attaque l'emporte alors).
      const r = (x) => (x.hp - (x.over || 0)) / x.max;
      low = s.allies.filter((x) => x.alive && !x.parti && x !== a && r(x) <= 0.5).sort((p, q) => r(p) - r(q))[0];
      // ATQ normale renforcée sur une cible en Ivresse : 500 × 2 avec la trace A6 (Gallagher_Common_FindDebuff_Skill11), devant le soin (500 à 600).
      soigne = !!low && !(a.fouet && s.g.besot > 0 && T(a, 3));
    }
    if (soigne && (excedent || s.peutPC(reserveSoin(low)))) {
      s.depensePC();
      s.heal(low, PJ(a, "comp.valeur", nv(a, 1600, "BPSkill")) * (1 + a.healB));
      s.cibler(a, [low], true);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      const fouet0 = a.fouet;
      s.hit(a, a.atk * (a.fouet ? PJ(a, "atq-renforcee.mult", nv(a, 2.5, "Normal")) : PJ(a, "atq.mult", nv(a, 1, "Normal"))), "fire", [["boss", 1, a.fouet ? 30 : 10]], { kind: "basic" });
      if (a.fouet) { reveAcheron(s); s.g.fouetAtk = s.enc ? 2 : 3; } // Coup de fouet : ATQ de la cible −15 % pendant 2 tours (3 = décompté au début de chaque tour du boss, 2 attaques touchées)
      a.fouet = false;
      s.gagnePC();
      s.gain(a, fouet0 ? PJ(a, "atq-renforcee.energie", 20) : PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    // (Ivresse : décomptée dans bossTurn, en tours de l'ennemi)
  },
};

/* --- Aventurine (boucliers : ils bloquent le remplissage de la bulle) --- */
function avUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.g.nerfs = PJ(a, "ult.duree", 3); // « Sur les nerfs » : +15 % DGT CRIT des alliés, 3 tours
    s.hit(a, a.df * PJ(a, "ult.mult", nv(a, 2.7, "Ultra")), "imag", [["boss", 1, 30]], { kind: "ult" });
    reveAcheron(s); // Sur les nerfs
    if (E(a, 1)) for (const x of s.allies) avBouclier(a, x, bouclierAv(a)); // E1
    avParis(s, a, 1 + Math.floor(s.rand() * 7)); // texte du jeu : l'ultime récupère entre 1 et 7 Paris aveugles au hasard
    mom(s, a);
    tribbieFua(s, a);
  }
}
/** Allié protégé par une Mise renforcée d'Aventurine (et pas par le bouclier d'un autre). */
const sousMise = (x) => (x.avSh || 0) > 0 && (x.shield || 0) > 0;
/** Trace « Par ricochet » : CRIT +2 % par tranche de 100 de DÉF au-delà de 1 600 (48 % au plus). */
const ricochet = (a) => Math.min(PJ(a, "a2.max", 0.48), Math.max(0, Math.floor((a.df - 1600) / 100)) * PJ(a, "a2.valeur", 0.02));
function bouclierAv(a) {
  return a.df * PJ(a, "comp.valeur", nv(a, 0.24, "BPSkill")) + PJ(a, "comp.valeur2", nv(a, 320, "BPSkill"));
}
/** Mise renforcée posée par Aventurine : cumul plafonné à 2 × la valeur de la compétence, durée 3 tours de l'allié (texte du jeu). */
function avBouclier(a, x, v, cap = 2 * bouclierAv(a)) {
  const avant = x.shield || 0;
  x.shield = Math.min(cap, avant + v);
  x.avSh = (x.avSh || 0) + Math.max(0, x.shield - avant);
  x.avT = 3;
}
/** Paris aveugles : +n (10 au plus) ; à 7, l'ATQ de suivi part tout de suite (le surplus est conservé). */
function avParis(s, a, n) {
  a.stacks = Math.min(10, (a.stacks || 0) + n);
  while (a.stacks >= 7 && a.alive) {
    a.stacks -= 7;
    avContre(s, a);
  }
}
/** ATQ de suivi d'Aventurine : 7 rebonds de 25 % DÉF (E4 : +3 rebonds, DÉF +40 %). */
function avContre(s, a) {
  if (E(a, 4)) {
    // texte du jeu (E4) : DÉF +40 % (de la DÉF de base) pendant 2 tours d'Aventurine, retirée à l'expiration (tourAllie)
    if (!((a.buffs.avE4 || 0) > 0)) { a.avE4Df = 0.4 * (a.dfBase || a.df / 2.5); a.df += a.avE4Df; }
    a.buffs.avE4 = 2;
  }
  const n = PJ(a, "talent.coups", 7) + (E(a, 4) ? 3 : 0);
  for (let i = 0; i < n; i++) {
    s.hit(a, a.df * PJ(a, "talent.mult", nv(a, 0.25, "Talent")), "imag", [[cibleAlea(s), 1, 3]], { kind: "fua", attack: false });
    s.gain(a, 1); // AvatarSkillConfig 130404 SPBase 1, SPHitRatio 1 par frappe (PassiveSkill01_InsertAbilityPhase02) : +1 énergie par rebond
  }
  s.attacks += 1;
  if (T(a, 3)) { // trace « Bingo ! » : Mise renforcée de 7 % DÉF + 96 à tous, et autant au plus faible
    const v = a.df * PJ(a, "a6.valeur", 0.072) + PJ(a, "a6.valeur2", 96); // 7,2 % DÉF + 96 (AvatarSkillTreeConfig 1304 PointB3 [0.072, 96, 3, 0.072, 96])
    // PointB3_ShieldMark, choisi AVANT la pose : l'allié sans bouclier aux PV les plus bas, sinon le plus petit bouclier.
    const vifs = s.allies.filter((x) => x.alive && !x.parti), nus = vifs.filter((x) => !((x.shield || 0) > 0));
    const bas = nus.length ? nus.reduce((m, x) => (x.hp < m.hp ? x : m)) : vifs.reduce((m, x) => (x.shield < m.shield ? x : m), vifs[0]);
    for (const x of vifs) avBouclier(a, x, v);
    if (bas) avBouclier(a, bas, v);
  }
}
KITS.aventurine = {
  make: (s, st) => {
    const u = unit("aventurine", "imag", st, { energy: 55, ecost: 110 });
    u.dfBase = Number.isFinite(st.bdef) ? st.bdef : 654.8; // DÉF de base (E4 : +40 % de la DÉF de base)
    // Trace « Par ricochet » : CRIT +2 % par tranche de 100 DÉF au-delà de 1600 (max 48 %).
    if (T(u, 1)) u.cr += u.ricochet0 = ricochet(u);
    if (T(u, 2)) s.boucliersDepart = bouclierAv(u); // trace « En veine » (posés après la création de l'équipe)
    return u;
  },
  ult: avUlt,
  turn(s, a) {
    a.bingo = 0; // trace « Bingo ! » : compteur remis à zéro au début de son tour (OnPhase1)
    avUlt(s, a);
    // Auto-combat (Mul_Aventurine_BuffBPSkill) : compétence si un allié n'a pas sa Mise renforcée, sinon à partir de 4 points de compétence
    if ((!s.enc || s.sp >= 4 || s.allies.some((x) => x.alive && !((x.avSh || 0) > 0 && (x.shield || 0) > 0))) && s.peutPC(1)) {
      s.depensePC();
      for (const x of s.allies) avBouclier(a, x, bouclierAv(a));
      s.cibler(a, s.allies, true);
      s.gain(a, PJ(a, "comp.energie", 30));
    } else {
      s.hit(a, a.df * PJ(a, "atq.mult", nv(a, 1, "Normal")), "imag", [[!s.arms.L.br ? "L" : "boss", 1, 10]], { kind: "basic" });
      if (E(a, 2)) s.g.avE2 = PJ(a, "e2.duree", 3); // E2 : toutes les RÉS −12 % pendant 3 tours
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
    }
    if (!s.enc && s.g.avE2 > 0) s.g.avE2 -= 1;
    // Paris aveugles : +1 par attaque subie par un allié sous Mise renforcée (apresAttaqueEnnemie), ATQ de suivi dès 7.
  },
};

/* --- Robin --- */
/** Cône « Lumières nocturnes » : posé à l'ultime, retiré à la fin du tour suivant de Robin. */
function nocturne(s, a, actif) {
  const c = a.lcNoct;
  if (actif) { a.err -= c.n * (c.err || 0); c.n = 0; }
  if (c.actif === actif) return;
  c.actif = actif;
  const k = actif ? 1 : -1;
  a.atk += k * a.batk * (c.atk || 0);
  for (const x of s.allies) x.dmg += k * (c.dmg || 0);
}
/**
 * Auto-combat, Ultra_Robin_CheckTopAction : pas d'ultime quand Robin est elle-même la prochaine à jouer (« TargetIsActor » = le lanceur,
 * comme dans Ultra_Tingyun_RemoveSelf et Add_Jade_SelfSource) : elle joue d'abord, puis lance son ultime, qui avance les autres.
 */
function robinAttend(s, a) {
  if (!s.enc || globalThis.SANSROB) return false;
  if (s.acteur === a && !s.enUlts) return true; // début de son propre tour
  for (const x of [...s.allies, ...(s.extra || [])]) if (x !== a && x.alive && !x.parti && x.av < a.av) return false;
  return true;
}
function robinUlt(s, a, free = false) {
  if (free || (a.energy >= a.ecost && !robinAttend(s, a))) {
    if (a.lcNoct) nocturne(s, a, true);
    if (!free) a.energy = energieUlt(a);
    s.g.conc = 1;
    // ultime de Robin : cible « Caster » dans le jeu (Avatar_Robin_00_Config), il ne vise pas les alliés
    s.g.robinE6 = 8; // E6 : 8 déclenchements renforcés par ultime
    // E2 : VIT +16 % de tous les alliés pendant le Concerto.
    if (E(a, 2) && !a.e2Vit) {
      a.e2Vit = true;
      for (const x of s.allies) if (x !== a) changerVit(x, 0.16 * x.vitBase);
    }
    for (const x of s.allies) if (x !== a) x.av = 0;
    a.av = 10000 / PJ(a, "ult.vitesse", nv(a, 90, "Ultra"));
    tribbieFua(s, a); // texte du jeu : ATQ de suivi de Tribbie après l'ultime d'un allié
    mom(s, a);
  }
}
KITS.robin = {
  make: (s, st) => {
    const u = unit("robin", "phys", st, { energy: 80, ecost: 160 });
    if (T(u, 1)) u.av *= 0.75; // trace « Cadence colorée »
    return u;
  },
  ult: robinUlt,
  turn(s, a) {
    if (s.g.conc > 0) {
      s.g.conc = 0;
      if (a.e2Vit) {
        a.e2Vit = false;
        for (const x of s.allies) if (x !== a) changerVit(x, -0.16 * x.vitBase);
      }
    }
    robinUlt(s, a);
    if (s.g.robin <= 1 && s.peutPC()) {
      s.depensePC();
      s.g.robin = PJ(a, "comp.duree", 3);
      // compétence de Robin : cible « Caster » dans le jeu, elle ne vise pas les alliés
      s.gain(a, PJ(a, "comp.energie", T(a, 3) ? 35 : 30)); // trace « Passage séquentiel » : +5
      a.lastSkill = true;
    } else {
      s.gagnePC();
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, 10]], { kind: "basic" });
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    s.g.robin -= 1;
    if (a.lcNoct && !(s.g.conc > 0)) nocturne(s, a, false);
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
  return a.atk + ((a.buffs.fxatk || 0) > 0 && T(a, 3) ? a.batk * PJ(a, "a6.valeur", 0.48) : 0); // trace « Fulgurance de la foudre »
}
/**
 * ATQ de suivi du talent : 110 % ATQ (E6 : +140 %, compte comme DGT d'ultime),
 * puis +60 % DGT 2 tours. E4 : réduction de robustesse ×2, VIT +8 % 2 tours.
 */
function fxSuivi(s, fx, cible) {
  const mult = PJ(fx, "talent.mult", nv(fx, 1.1, "Talent")) + (E(fx, 6) ? PJ(fx, "e6.mult", 1.4) : 0);
  s.hit(fx, atkFx(fx) * mult, "wind", [[cible, 1, E(fx, 4) ? 10 : PJ(fx, "talent.robustesse", 5)]], { kind: "fua", commeUlt: E(fx, 6) });
  fx.buffs.fxdmg = PJ(fx, "talent.duree", 2);
  if (E(fx, 4)) {
    if (!((fx.buffs.fxVit || 0) > 0)) changerVit(fx, PJ(fx, "e4.valeur", 0.08) * fx.vitBase);
    fx.buffs.fxVit = 2;
  }
}
function fxUlt(s, a, free = false) {
  if (a.stacks >= 6 || free) {
    if (!free) a.stacks -= 6;
    const atk = atkFx(a);
    const tgt = "boss";
    // 6 frappes (Éclair tonitruant ou Hache : 60 % + 30 %, meilleure variante), puis 160 %.
    // E1 : +10 % des DGT initiaux par frappe déjà portée (5 cumuls max).
    const coup = PJ(a, "ult.mult", nv(a, 0.6, "Ultra")) + PJ(a, "ult.mult2", nv(a, 0.3, "Ultra"));
    for (let i = 0; i < 6; i++) s.hit(a, atk * coup, "wind", [[tgt, 1, PJ(a, "ult.robustesse", 5)]], { kind: "ult", commeFua: T(a, 2), ignore_weak: true, brk_bonus: 1, attack: i === 0, extra_mult: E(a, 1) ? 1 + PJ(a, "e1.valeur", 0.1) * Math.min(i, 5) : 1 });
    s.hit(a, atk * PJ(a, "ult.valeur", nv(a, 1.6, "Ultra")), "wind", [[tgt, 1, 0]], { kind: "ult", commeFua: T(a, 2), ignore_weak: true, brk_bonus: 1, attack: false, extra_mult: E(a, 1) ? 1.5 : 1 });
    mom(s, a);
    tribbieFua(s, a);
    s.say("Feixiao ultime");
  }
}
KITS.feixiao = {
  make: (s, st) => unit("feixiao", "wind", st, { energy: null, stacks: st.traces && st.traces[1] === false ? 0 : 3 }), // trace « Connexion céleste »
  ult: fxUlt,
  turn(s, a) {
    fxUlt(s, a);
    const tgt = !s.arms.L.br ? "L" : "boss";
    if (!s.peutPC()) {
      s.hit(a, atkFx(a) * PJ(a, "atq.mult", nv(a, 1, "Normal")), "wind", [[tgt, 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      a.lastBasic = true;
      fxUlt(s, a);
      return;
    }
    s.depensePC();
    s.hit(a, atkFx(a) * PJ(a, "comp.mult", nv(a, 2, "BPSkill")), "wind", [[tgt, 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill" });
    a.buffs.fxatk = PJ(a, "a6.duree", 3);
    a.lastSkill = true;
    fxSuivi(s, a, tgt);
    fxUlt(s, a);
  },
};

/* --- Moze (E1 énergie, E2 DGT CRIT +40 % contre la Proie, E4 DGT +30 %, E6 suivi +25 %) --- */
/** ATQ de suivi du talent de Moze (texte du jeu : 160 %, E6 +25 %, +10 énergie, A2 : +1 PC, recharge 1 tour). */
function mozeSuivi(s, a, cible = "boss") {
  s.hit(a, a.atk * PJ(a, "talent.mult", nv(a, 1.6, "Talent")) * (E(a, 6) ? PJ(a, "e6.valeur", 1.25) : 1), "light", [[cible, 1, 10]], { kind: "fua" });
  s.gain(a, PJ(a, "talent.energie", 10));
  // Trace « Plume nocturne » : 1 PC récupéré après l'ATQ de suivi (recharge 1 tour de Moze).
  if (T(a, 1) && !(a.plumeCd > 0)) {
    s.gagnePC();
    a.plumeCd = 1;
  }
}
/** Dissipation de la Proie : Moze quitte le Retrait ; A4 : action avancée de 20 % (texte du jeu). */
function mozeDissipe(s, a) {
  s.g.proie = 0;
  a.charge = 0;
  a.conso = 0;
  a.av = 10000 / a.spd;
  if (T(a, 2)) fwd(s, a, PJ(a, "a4.avance", 0.2));
}
/** Une attaque alliée touche la Proie : DGT additionnels 30 % ATQ, −1 charge, suivi tous les 3 points (texte du jeu). */
function mozeAttaqueAllie(s, a) {
  s.hit(a, a.atk * PJ(a, "talent.valeur", nv(a, 0.3, "Talent")), "light", [["boss", 1, 0]], { kind: "other", attack: false });
  if (E(a, 1)) s.gain(a, PJ(a, "e1.valeur", 2));
  a.charge -= 1;
  a.conso = (a.conso || 0) + 1;
  if (a.conso >= PJ(a, "talent.cumuls", 3)) {
    a.conso = 0;
    mozeSuivi(s, a);
  }
  if (a.charge <= 0) mozeDissipe(s, a);
}
function mozeUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    // Trace « Vengeance » : l'ultime compte comme une ATQ de suivi.
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2.7, "Ultra")), "light", [["boss", 1, 30]], { kind: "ult", commeFua: T(a, 3) });
    if (E(a, 4)) a.buffs.mozeE4 = 2;
    // texte du jeu : l'ultime déclenche l'ATQ de suivi du talent sur cette cible (sans consommer de charge)
    mozeSuivi(s, a);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.moze = {
  make: (s, st) => {
    const u = unit("moze", "light", st, { energy: 60, ecost: 120 });
    if (E(u, 1)) u.energy += PJ(u, "e1.energie", 20) * (1 + (u.err || 0));
    if (T(u, 2)) u.av *= 1 - PJ(u, "a4.valeur", 0.3); // trace « Pointe de dague » : avance de 30 % au début de la vague
    u.charge = 0;
    u.conso = 0;
    return u;
  },
  ult: mozeUlt,
  turn(s, a) {
    mozeUlt(s, a);
    if (s.g.proie > 0 && a.charge > 0) { a.av = Infinity; return; } // Retrait : avance d'action reçue d'un allié sans effet
    if (a.plumeCd > 0) a.plumeCd -= 1;
    // texte du jeu : pas de compétence s'il n'y a aucun autre allié en état de combattre (Proie dissipée)
    const autres = s.allies.some((x) => x !== a && x.alive && !x.parti);
    if (!s.peutPC() || !autres) {
      if (!autres && s.g.proie > 0) mozeDissipe(s, a);
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      return;
    }
    s.depensePC();
    s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.5, "BPSkill")), "light", [["boss", 1, 20]], { kind: "skill" });
    s.g.proie = 1; // Proie jusqu'à charge 0 ; Moze en Retrait (aucun tour) tant qu'elle existe
    a.charge += PJ(a, "comp.cumuls", 9); // texte du jeu : +9 points de charge
    s.gain(a, PJ(a, "comp.energie", 30));
    a.av = Infinity; // Retrait : il ne joue plus (son ultime reste possible) jusqu'à la dissipation de la Proie
  },
};

/* --- Achéron (E1 CRIT +18 %, E2 Abîme −1 perso + Rêve flétri par tour, E4 vulnérabilité, E6 PÉN de RÉS) + Nihilité --- */
function achUlt(s, a, free = false) {
  if (a.stacks >= 9 || free) {
    if (s.enc) s.enc.arrivees(); // capacité distincte, même si elle suit un autre de ses ultimes
    if (!free) a.stacks = 0;
    a.buffs.ult = 1;
    const mult = abime(s, a);
    // Lame de pluie × 3 : 24 % sur la cible, puis Étreinte écarlate retirée → 60 % au maximum sur TOUS
    // les ennemis (total du jeu : 372 % sur la cible, 300 % sur les autres avec Vengeance du Styx).
    // Trace « Âme de tonnerre » : +30 % DGT par Lame de pluie sur une cible sous Étreinte (3 cumuls),
    // et 6 frappes de 25 % ATQ sur des ennemis aléatoires.
    const alea = () => (s.enc ? s.choice(s.enc.vivants()) || "boss" : s.choice(["boss", "L", "R"]));
    for (let i = 0; i < 3; i++) {
      if (T(a, 3)) { a.tonnerre = Math.min(3, (a.tonnerre || 0) + 1); a.buffs.tonnerre = 3; } // PointB3_DamageUp : posé avant le coup, 3 tours, tous ses DGT
      s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 0.24, "Ultra")), "light", [["boss", 1, 5]], { kind: "ult", ignore_weak: true, extra_mult: mult, attack: i === 0 });
      s.hit(a, a.atk * PJ(a, "ult.mult2", nv(a, 0.6, "Ultra")), "light", AOE(0), { kind: "ult", ignore_weak: true, extra_mult: mult, attack: false });
    }
    s.hit(a, a.atk * PJ(a, "ult.mult3", nv(a, 1.2, "Ultra")), "light", AOE(5), { kind: "ult", ignore_weak: true, extra_mult: mult, attack: false });
    if (T(a, 3)) for (let i = 0; i < 6; i++) s.hit(a, a.atk * PJ(a, "a6.mult", 0.25), "light", [[alea(), 1, 0]], { kind: "ult", extra_mult: mult, attack: false });
    mom(s, a);
    tribbieFua(s, a);
    delete a.buffs.ult; // texte du jeu : RÉS −20 % seulement jusqu'à la fin de l'ultime (E6 : normale/compétence via commeUlt)
    if (a.chemin) { a.stacks = Math.min(9, a.stacks + a.chemin); a.chemin = 0; } // Chemin de la réalisation : autant de Rêves flétris que de cumuls, puis l'effet disparaît
    if (a.reveApres) { gagneReve(a, a.reveApres); a.reveApres = 0; }
    s.say("Acheron ultime");
  }
}
/**
 * Talent d'Achéron : quand une unité applique un malus à un ennemi avec une de ses capacités, Achéron
 * gagne 1 Rêve flétri (1 fois par capacité utilisée).
 */
function reveAcheron(s, neuve = false) {
  const ac = s.get("acheron");
  if (!ac || !ac.alive || ac.buffs.ult) return; // rien pendant son propre ultime (Skill03_Special)
  // 1 fois par capacité (RuondDeBuffCD, levé à chaque compétence ou capacité insérée) : même attaque = même capacité.
  const capa = s.capaEnCours ?? s.attacks;
  if (!neuve && ac.reveCap === capa) return;
  ac.reveCap = capa;
  gagneReve(ac, 1);
}
/**
 * « Le long de la rive » (MEquip_23024_Main, OnBeforeHit) : chaque attaque du porteur pose la Bulle du vide (malus, 1 tour) avant le coup.
 * OnListenBeforeSkillUse lève l'écoute d'Achéron pour toute compétence, les siennes comprises (sauf l'ultime) : +1 Rêve flétri par capacité.
 * Le malus posé double aussi l'Exploratrice des abîmes (MRelic_117_Sub, 1 tour du porteur).
 */
function bulleVide(s, a, targets) {
  if (!a || !a.lcBulle) return;
  if (s.enc) for (const [c] of targets) { const e = s.enc.slot(c); if (e) malusPoser(s, e, "bulleVide", 1); }
  poseurMalus(s, a);
  reveAcheron(s);
}
/** Exploratrice des abîmes 4 pièces : un malus posé par le porteur → effets doublés jusqu'à la fin de son prochain tour (ou du tour en cours s'il n'agit pas). */
const poseurMalus = (s, a) => { a.buffs.plongeur = Math.max(a.buffs.plongeur || 0, s.acteur === a ? 2 : 1); };
/** Rêve flétri : 9 au plus ; trace « Démon écarlate » : l'excédent devient Chemin de la réalisation (3 au plus), rendu après l'ultime. */
function gagneReve(ac, n) {
  const avant = ac.stacks || 0;
  ac.stacks = Math.min(9, avant + n);
  if (T(ac, 1)) ac.chemin = Math.min(PJ(ac, "a2.max", 3), (ac.chemin || 0) + avant + n - ac.stacks);
}
/**
 * Eidolon d'affinité d'Achéron « Regard omniscient » (jeu 4.7, AvatarExRankConfig 130801, params 3 / 1 / 1 / 0,8) :
 * après qu'un coéquipier a attaqué une cible sous Étreinte écarlate, ATQ de suivi 300 % ATQ sur tous les
 * ennemis puis 6 frappes de 80 % sur des ennemis aléatoires ; +1 Rêve flétri et +1 Étreinte écarlate.
 * Ses DGT sont considérés comme des DGT d'ultime (bonus d'ultime, E4, Abîme), pas comme des DGT d'ATQ de
 * suivi. 1 fois par tour, compteur remis à zéro au début du tour d'Achéron.
 * Étreinte écarlate : le simulateur ne suit pas les cumuls ennemi par ennemi ; la cible principale en
 * porte tant qu'Achéron a des points de Rêve flétri (chaque point gagné en pose un, l'ultime les retire).
 * Robustesse retirée : 30 dans le jeu (StanceValue de l'attaque ExRank01), soit 10 ici, sur chaque ennemi.
 */
function acheronEx(s, cibles) {
  const ac = s.get("acheron");
  if (!ac || !ac.alive || ac.parti || !ac.ex || ac.exFait || s.exAchEnCours) return;
  if (!(ac.stacks > 0) || !cibles.includes("boss")) return;
  s.exAchEnCours = true;
  ac.exFait = true;
  const mult = abime(s, ac);
  const alea = () => (s.enc ? s.choice(s.enc.vivants()) || "boss" : s.choice(["boss", "L", "R"]));
  s.hit(ac, ac.atk * 3, "light", AOE(10), { kind: "ult", extra_mult: mult, attack: true });
  for (let i = 0; i < 6; i++) s.hit(ac, ac.atk * 0.8, "light", [[alea(), 1, 0]], { kind: "ult", extra_mult: mult, attack: false });
  gagneReve(ac, 1);
  s.say("Achéron ATQ de suivi (eidolon d'affinité)");
  s.exAchEnCours = false;
}
/** Trace « Abîme » : 1 ou 2 persos de la Nihilité en plus → ×1,15 / ×1,6 (E2 : un de moins requis). */
function abime(s, a) {
  if (!T(a, 2)) return 1;
  const nih = s.allies.filter((x) => x.alive && x.name !== "acheron" && !x.mem && x.voie === "Warlock").length + (E(a, 2) ? 1 : 0); // texte du jeu : tout perso de la Nihilité autre qu'Achéron
  return nih >= 2 ? PJ(a, "a4.valeur2", 1.6) : nih >= 1 ? PJ(a, "a4.valeur", 1.15) : 1;
}
KITS.acheron = {
  make: (s, st) => unit("acheron", "light", st, { energy: null, stacks: st.traces && st.traces[1] === false ? 0 : 5 }), // trace « Démon écarlate »
  ult: achUlt,
  turn(s, a) {
    a.exFait = false; // eidolon d'affinité : compteur remis à zéro au début de son tour
    achUlt(s, a);
    if (!s.peutPC()) {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, 10]], { kind: "basic", extra_mult: abime(s, a), commeUlt: E(a, 6), ignore_weak: E(a, 6) });
      s.gagnePC();
      return;
    }
    s.depensePC();
    const r = PJ(a, "comp.mult2", nv(a, 0.6, "BPSkill")) / PJ(a, "comp.mult", nv(a, 1.6, "BPSkill"));
    s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.6, "BPSkill")), "light", [["boss", 1, 20], ["L", r, 10], ["R", r, 10]], { kind: "skill", extra_mult: abime(s, a), commeUlt: E(a, 6), ignore_weak: E(a, 6) });
    gagneReve(a, 1);
    achUlt(s, a);
  },
};

/** Ennemis touchés par la dernière attaque (tous ceux présents avant la première). */
const cibleTouchees = (s) => s.enc.vivants().filter((e) => !s.touches || s.touches.has(e));
/** Charbons ardents de Jiaoqiu : compte comme Brûlure, DoT de feu 180 % ATQ (E2 : +300 %). */
function charbons(s, jq, cibles = null) {
  if (s.enc) {
    for (const e of cibles || cibleTouchees(s)) s.poserDot(cleDot("charbons", s.enc.cleDe(e)), { src: jq, elem: "fire", mult: PJ(jq, "talent.mult", nv(jq, 1.8, "Talent")) + (E(jq, 2) ? PJ(jq, "e2.valeur", 3) : 0), tours: 2, cible: s.enc.cleDe(e), brulure: true });
    return;
  }
  s.poserDot("charbons", { src: jq, elem: "fire", mult: PJ(jq, "talent.mult", nv(jq, 1.8, "Talent")) + (E(jq, 2) ? PJ(jq, "e2.valeur", 3) : 0), tours: 2, cible: "boss", brulure: true });
}
/** Jiaoqiu, texte du jeu : +n cumuls de Charbons ardents (5 max, 9 à E6), durée 2 tours rafraîchie ; E1 : +1 cumul via le talent. */
function jqCumul(s, a, n, talent = true, cibles = null) {
  const max = E(a, 6) ? 9 : 5;
  if (s.enc) {
    for (const e of cibles || cibleTouchees(s)) avecMalusDe(s, e, () => { if (s.g.jqZone > 0) s.g.jqMax = Math.max(s.g.jqMax || 0, Math.min(max, (s.g.jq > 0 ? s.g.jqN || 0 : 0) + n + (talent && E(a, 1) ? 1 : 0))); s.g.jqN = Math.min(max, (s.g.jq > 0 ? s.g.jqN || 0 : 0) + n + (talent && E(a, 1) ? 1 : 0)); s.g.jq = 2; });
    return;
  }
  s.g.jqN = Math.min(max, (s.g.jq > 0 ? s.g.jqN || 0 : 0) + n + (talent && E(a, 1) ? 1 : 0));
  s.g.jq = 2;
}
function nihil(name, elem, key, dmgmult) {
  const ult = (s, a, free = false) => {
    if (free || a.energy >= a.ecost) {
      if (!free) a.energy = energieUlt(a);
      if (!s.enc || name === "pela") s.g[key] = name === "pela" ? PJ(a, "ult.duree", 2) : name === "jiaoqiu" ? 2 : 3; // Pela, texte du jeu : Exposé (DÉF −40 %) posé par l'ultime seulement, 2 tours de l'ennemi (décompté dans bossTurn)
      if (name === "jiaoqiu") {
        s.g.jqZone = PJ(a, "ult.duree", 3);
        s.g.jqZoneN = 0;
        s.g.jqMax = s.g.jqN || 0;
        if (s.enc) { // texte du jeu : cumuls portés au maximum présent sur le terrain, puis le talent en applique un à chacun
          const tous = s.enc.vivants();
          const n = s.g.jqN || 0;
          for (const e of tous) avecMalusDe(s, e, () => { s.g.jqN = n; s.g.jq = 2; });
          jqCumul(s, a, 1, true, tous);
          charbons(s, a, tous);
        } else {
          jqCumul(s, a, 1);
          charbons(s, a);
        }
      }
      s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, dmgmult, "Ultra")), elem, AOE(20), { kind: "ult" });
      if (name === "pela") s.gain(a, PJ(a, "talent.energie", nv(a, 10, "Talent"))); // talent : +10 énergie si l'ennemi subit un malus (Exposé) après l'attaque
      reveAcheron(s);
      mom(s, a);
    }
  };
  KITS[name] = {
    make: (s, st) => {
      const u = unit(name, elem, st, name === "jiaoqiu" ? { energy: 50, ecost: 100 } : { energy: 55, ecost: 110 }); // Jiaoqiu : coût d'ultime 100 (AvatarConfig 1218)
      if (name === "jiaoqiu" && T(u, 1)) u.energy += PJ(u, "a2.energie", 15) * (1 + (u.err || 0)); // trace « Feu sacré » : +15 énergie au départ
      // Jiaoqiu, trace « Feu de la fournaise » : ATQ +60 % par tranche de 15 % de chances d'app. au-delà de 80 % (max 240 %).
      if (name === "jiaoqiu" && T(u, 2)) u.atk += u.batk * Math.min(2.4, Math.max(0, Math.floor(((u.ehr || 0) - 0.8) / 0.15 + 1e-9)) * 0.6);
      // Pela, trace « Frappe douloureuse » : +20 % DGT contre une cible sous malus.
      if (name === "pela" && T(u, 1)) (u.lcCond ||= []).push({ t: "dmg", v: PJ(u, "a2.valeur", 0.2), si: "malus" });
      if (name === "pela" && T(u, 1)) u.lcActif = true;
      return u;
    },
    ult,
    turn(s, a) {
      ult(s, a);
      if (s.g.jqZone > 0 && name === "jiaoqiu") s.g.jqZone -= 1;
      if (!s.enc && s.g.pelaE4 > 0 && name === "pela") s.g.pelaE4 -= 1;
      // Pela E6 : DGT additionnels de glace = 40 % ATQ quand elle attaque une cible sous malus.
      const pelaE6 = () => {
        if (name === "pela" && E(a, 6) && nbMalus(s) > 0) s.hit(a, a.atk * PJ(a, "e6.mult", 0.4), "ice", [["boss", 1, 0]], { kind: "other", attack: false });
      };
      if (!s.peutPC()) {
        s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), elem, [["boss", 1, 10]], { kind: "basic" });
        pelaE6();
        if (name === "pela" && nbMalus(s) > 0) s.gain(a, PJ(a, "talent.energie", nv(a, 10, "Talent"))); // talent de Pela : +10 énergie si l'ennemi subit un malus
        if (name === "jiaoqiu") { // talent : l'ATQ normale applique aussi Charbons ardents (+1 Rêve d'Achéron)
          jqCumul(s, a, 1);
          charbons(s, a);
          const ac0 = s.get("acheron");
          if (ac0) ac0.stacks = Math.min(9, ac0.stacks + 1);
        }
        s.gagnePC();
        s.gain(a, PJ(a, "atq.energie", 20));
        return;
      }
      s.depensePC();
      const mComp = PJ(a, "comp.mult", name === "pela" ? nv(a, 2.1, "BPSkill") : nv(a, 1.5, "BPSkill"));
      const adj = name === "jiaoqiu" ? PJ(a, "comp.mult2", nv(a, 0.9, "BPSkill")) / mComp : 0.6;
      s.hit(a, a.atk * mComp, elem, name === "pela" ? [["boss", 1, 20]] : [["boss", 1, 20], ["L", adj, 10], ["R", adj, 10]], { kind: "skill" });
      pelaE6();
      if (name === "jiaoqiu") { jqCumul(s, a, 1); jqCumul(s, a, 1, false, s.enc ? [s.enc.slot("boss")].filter(Boolean) : null); charbons(s, a); } // compétence : 1 cumul du talent + 1 cumul de la compétence
      if (name === "pela" && E(a, 4)) s.g.pelaE4 = 2; // E4 : RÉS à la glace −12 %, 2 tours
      s.gain(a, PJ(a, "comp.energie", 30));
      if (name === "pela" && nbMalus(s) > 0) s.gain(a, PJ(a, "talent.energie", nv(a, 10, "Talent"))); // talent de Pela : +10 énergie si l'ennemi subit un malus
      if (name !== "pela" && !s.enc) s.g[key] = Math.max(s.g[key], 2); // (Pela : la compétence ne pose pas Exposé)
      reveAcheron(s);
      if (name !== "pela" && !s.enc) s.g[key] = s.g[key] > 2 ? Math.max(0, s.g[key] - 1) : s.g[key];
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
 * après chacune de ses attaques (vulnérabilité). E2 : DoT des alliés +33 %. Compétence : DoT de la
 * cible à 75 %, des adjacents à 50 % ; suivi : DoT de sa cible à 80 % (Prydwen, kit renforcé).
 */
function stupefier(s, k, cibles) {
  // E6 : multiplicateur +156 %, 1 tour de plus.
  const mult = PJ(k, "ult.choc", nv(k, 2.9, "Ultra")) + (E(k, 6) ? 1.56 : 0);
  for (const c of cibles) s.poserDot(cleDot("choc", c), { src: k, elem: "light", mult, tours: (E(k, 6) ? 3 : 2) + (PJ(k, "ult.duree", 2) - 2), cible: c, choc: true });
}
/** Kafka E1 : DoT subis +30 % pendant 2 tours — sur les cibles touchées (par ennemi en rencontre). */
function kafkaE1Pose(s, k, cibles) {
  if (!E(k, 1)) return;
  // Version renforcée (Prydwen) : « When using an attack, 100% base chance… target takes 30% more DoT for 2 turns ».
  if (s.enc) { for (const c of cibles) { const e = s.enc.slot(c); if (e && appliqueSi(s, k, 1, c)) e.kafkaE1 = 2; } } else s.g.kafkaE1 = 2;
}
/** ATQ de suivi du talent : sur la cible principale de l'attaque du coéquipier (texte du jeu). */
function kafkaSuivi(s, k, cible = "boss") {
  if (s.enc && !s.enc.slot(cible)) cible = "boss";
  s.hit(k, k.atk * PJ(k, "talent.mult", nv(k, 1.4, "Talent")), "light", [[cible, 1, 10]], { kind: "fua" });
  stupefier(s, k, [cible]);
  reveAcheron(s); // Stupéfaction appliquée
  kafkaE1Pose(s, k, [cible]);
  if (T(k, 3)) s.detoner(PJ(k, "a6.valeur", 0.8), cible); // trace « Épines » : DoT de la cible à 80 %, sans les retirer
  s.gain(k, PJ(k, "talent.energie", 10));
}
function kafkaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 0.8, "Ultra")), "light", AOE(20), { kind: "ult" });
    kafkaE1Pose(s, a, tousEnnemis(s)); // E1 : après chacune de ses attaques, DoT subis +30 % 2 tours
    stupefier(s, a, tousEnnemis(s));
    reveAcheron(s);
    s.detoner(PJ(a, "ult.valeur", 1.2));
    if (T(a, 3)) a.fua = Math.min(2, a.fua + 1); // A6 « Épines » : 1 activation de suivi rendue après l'ultime
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.kafka = {
  make: (s, st) => {
    const u = unit("kafka", "light", st, { energy: 60, ecost: 120, fua: 2 });
    if (E(u, 2)) s.g.dotBonus = (s.g.dotBonus || 0) + PJ(u, "e2.valeur", 0.33); // E2 (version renforcée) : DoT des alliés +33 %
    if (T(u, 1)) s.torture = true; // trace « Torture »
    return u;
  },
  ult: kafkaUlt,
  turn(s, a) {
    kafkaUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      const m = PJ(a, "comp.mult", nv(a, 1.6, "BPSkill"));
      s.hit(a, a.atk * m, "light", [["boss", 1, 20], ["L", PJ(a, "comp.mult2", nv(a, 0.6, "BPSkill")) / m, 10], ["R", PJ(a, "comp.mult2", nv(a, 0.6, "BPSkill")) / m, 10]], { kind: "skill" });
      kafkaE1Pose(s, a, ["boss", "L", "R"]);
      // DoT de la cible à 75 %, des cibles adjacentes à 50 %.
      const dtExp = PJ(a, "comp.valeur", nv(a, 0.75, "BPSkill"));
      s.detoner(dtExp, "boss");
      s.detoner(dtExp * (0.5 / 0.75), "L");
      s.detoner(dtExp * (0.5 / 0.75), "R");
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, 10]], { kind: "basic" });
      kafkaE1Pose(s, a, ["boss"]);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    a.fua = Math.min(2, a.fua + 1);
    if (s.g.kafkaE1 > 0) s.g.kafkaE1 -= 1;
  },
};

/* --- Cygne noir (version renforcée, E0 — données du jeu 4.7) ---
 * Arcanes : DoT de vent 240 % ATQ + 12 % par cumul (50, excédent compté au tic puis dissipé), ignore 20 % DÉF, 180 % ATQ
 * aux adjacents (les bras), puis cumuls divisés par 2 (sauf Épiphanie). +1 cumul (65 %)
 * à chaque instance de DoT ; +5 cumuls (65 %) quand elle attaque ; 1 au départ.
 * Compétence 90 % éventail, DÉF −20,8 % 3 tours. Ultime : Épiphanie 2 tours (+25 % DGT
 * subis pendant le tour ennemi, cumuls non divisés, +1 cumul bonus à 50 %), 120 % zone.
 * Trace : DGT de tous les alliés +60 % de ses chances d'app. (max 72 %).
 */
/** Soigneur : sous 50 % de PV, le soin passe avant les DPS (urgence : pas de réserve de PC). */
/**
 * Auto-combat avec Castorice (Global_FactorGroups, DefaultBPSkill) : elle porte l'étiquette « OverHeal » si sa trace « Marée noire confinée » est
 * active. Un soigneur étiqueté « BPHealingSkill » (Luocha, Gallagher, Bailu, Natasha, Lynx, Huohuo…) utilise alors sa compétence sur elle dès
 * 2 points de compétence, tant que tous les alliés ont 50 % de leurs PV ou plus.
 */
function soinExcedent(s) {
  if (!s.enc || s.sp < 2) return null;
  const ca = s.get("castorice"), nc = s.get("nocterna"); // Évernuit porte la même étiquette (AITagList), sans condition de trace
  const c = ca && ca.alive && T(ca, 1) ? ca : nc && nc.alive ? nc : null;
  return c && s.allies.every((x) => !x.alive || x.hp >= 0.5 * x.max) ? c : null;
}
/**
 * Auto-combat, points de compétence gardés pour un coéquipier (DefaultBPSkill_PreCheck, ComplexSkillAIPostProcessPreCheckFail) :
 * - « AdvancedBPReserve » (Archer avec sa trace PointB1, Rin) : les autres n'utilisent leur compétence qu'à partir de 7 PC, sauf les soigneurs
 *   étiquetés et la Préservation (AvatarBaseType 6) ;
 * - « AlwaysNeedBP » (Fu Xuan, posée quand il ne reste qu'un tour de Matrice) : les autres lui laissent le dernier PC (sauf Luciole, Sparxie).
 */
function reservePC(s, a) {
  const x = a.mem && a.owner ? a.owner : a;
  if (s.sp <= 6 && x.name !== "archer" && x.name !== "rin" && x.voie !== "Knight" && !SOIGNEURS_AUTO.has(x.name)) {
    const ar = s.get("archer"), ri = s.get("rin");
    if ((ar && ar.alive && T(ar, 1)) || (ri && ri.alive)) return true;
  }
  if (s.sp <= 1 && x.name !== "fuxuan" && x.name !== "luciole" && x.name !== "sparxie") {
    const fx = s.get("fuxuan");
    if (fx && fx.alive && s.g.matrice === 1) return true;
  }
  return false;
}
function reserveSoin(low) {
  return low && (low.hp - (low.over || 0)) / low.max < 0.5 ? 0 : 1;
}

/**
 * Malus posés aux ennemis qui entrent en combat (OnListenCharacterCreate des fichiers) : Cygne noir, trace « Marc de café »
 * (M_BlackSwan_00_SkillTree02_AddDotOnCreate : 65 % de chances de base d'1 Arcane, 100 % de DÉF réduite) ; Jiaoqiu, trace B3
 * (MAvatar_Jiaoqiu_00_Aura : zone active → Charbons ardents au maximum de cumuls atteint pendant la zone, 1 au moins) ; Le Dahlia E2.
 */
function entrees(s, debut = false) {
  const neufs = s.enc.champ.filter((e) => e.alive && !e.entree && !e.intouchable);
  if (!neufs.length) return;
  for (const e of neufs) e.entree = true;
  const bs = s.get("blackswan");
  if (bs && bs.alive && T(bs, 2)) for (const e of neufs) {
    if (appliqueSi(s, bs, PJ(bs, "a4.chance", 0.65), s.enc.cleDe(e))) ajoutArcanes(s, 1, [s.enc.cleDe(e)]);
    avecMalusDe(s, e, () => { s.g.bsDef = PJ(bs, "comp.duree", 3); });
  }
  if (debut) return;
  const jq = s.g.jqZone > 0 && s.get("jiaoqiu");
  if (jq && T(jq, 3)) {
    for (const e of neufs) avecMalusDe(s, e, () => { s.g.jqN = Math.max(1, s.g.jqMax || 0); s.g.jq = 2; });
    charbons(s, jq, neufs);
  }
  const da = s.get("dahlia");
  if (da && da.alive && E(da, 2)) for (const e of neufs) avecMalusDe(s, e, () => { s.g.fletri = PJ(da, "e2.duree", 3); });
  if ((bs && T(bs, 2)) || jq) reveAcheron(s, true); // l'arrivée est une capacité insérée : 1 Rêve flétri par groupe de renforts
}
function ajoutArcanes(s, n, cibles = ["boss"]) {
  const bs = s.get("blackswan");
  if (s.enc) {
    // Mode rencontre : chaque ennemi a ses propres Arcanes (cumuls, tic au début de SON tour).
    if (!bs) return;
    for (const c of cibles) {
      const e = s.enc.slot(c);
      if (!e) continue;
      let ajout = n;
      if (e.epi > 0) for (let i = 0; i < n; i++) if (s.rand() < 0.5) ajout += 1;
      if (E(bs, 6) && s.rand() < 0.5) ajout += 1; // E6 : 50 % de chances d'1 cumul de plus
      const cle = `arcanes#${e.id}`;
      if (!s.dots[cle]) {
        s.poserDot("arcanes", {
          src: bs, elem: "wind", tours: 99, cible: s.enc.cleDe(e), ennemi: e, arc: true, n: 0,
          // Version renforcée : les cumuls peuvent dépasser 50 ; l'excédent compte pour ce tic puis se dissipe.
          mult: (b, d) => PJ(bs, "talent.mult", nv(bs, 2.4, "Talent")) + PJ(bs, "talent.valeur", nv(bs, 0.12, "Talent")) * (d.n || 0),
          ign: () => 0.2,
          tick: (b, d) => {
            // 180 % ATQ aux ennemis adjacents.
            const v = b.enc.vivants();
            const i = v.indexOf(d.ennemi);
            // Version renforcée (MAvatar_Advanced_BlackSwan_00_DOT) : éclats de type « DOT », donc comme tout DGT sur la durée ils peuvent ajouter
            // 1 Arcane au voisin et déclenchent la zone de Hysilens ; DÉF ignorée (20 %) seulement si le voisin porte Arcanes (OnBeforeBeingHitAll).
            if (bs.renforce) {
              if (i >= 0) for (const x of [v[i - 1], v[i + 1]]) if (x) b.dotFrappe({ src: bs, elem: "wind", ennemi: x, cible: x, mult: PJ(bs, "talent.mult2", nv(bs, 1.8, "Talent")), ign: () => (b.dots[`arcanes#${x.id}`] ? 0.2 : 0) }, 1);
            } else for (const x of [v[i - 1], v[i + 1]]) if (x && i >= 0) b.hit(bs, bs.atk * PJ(bs, "talent.mult2", nv(bs, 1.8, "Talent")), "wind", [[x, 1, 0]], { kind: "dot", attack: false, dot: true, def_ign: 0.2, dmg_bonus: (b.g.dotBonus || 0) + dotPersoDe(bs), vuln_add: (b.g.kafkaE1 > 0 ? 0.3 : 0) + (b.g.dotVuln > 0 ? 0.3 : 0) + (b.g.vulnDotLc || 0), extra_mult: E(b.get("hysilens"), 1) ? 1.16 : 1 });
            d.n = Math.min(50, d.n || 0);
            if (!(d.ennemi.epi > 0)) d.n = Math.max(1, Math.floor(d.n / 2));
          },
        });
      }
      if (s.dots[cle]) s.dots[cle].n = (s.dots[cle].n || 0) + ajout;
    }
    s.g.arcanes = Math.max(0, ...Object.values(s.dots).filter((d) => d.arc).map((d) => d.n || 0));
    return;
  }
  let ajout = n;
  if (s.g.epiphanie > 0) for (let i = 0; i < n; i++) if (s.rand() < 0.5) ajout += 1;
  if (E(bs, 6) && s.rand() < 0.5) ajout += 1; // E6 : 50 % de chances d'1 cumul de plus
  s.g.arcanes = (s.g.arcanes || 0) + ajout;
  if (bs && !s.dots.arcanes) {
    s.poserDot("arcanes", {
      src: bs, elem: "wind", tours: 99, cible: "boss", arc: true,
      mult: (b) => PJ(bs, "talent.mult", nv(bs, 2.4, "Talent")) + PJ(bs, "talent.valeur", nv(bs, 0.12, "Talent")) * (b.g.arcanes || 0), // excédent > 50 compté puis dissipé
      ign: () => 0.2,
      tick: (b) => {
        // 180 % aux cibles adjacentes (les deux bras, PV partagés).
        for (const c of ["L", "R"]) b.hit(bs, bs.atk * PJ(bs, "talent.mult2", nv(bs, 1.8, "Talent")), "wind", [[c, 1, 0]], { kind: "dot", attack: false, dot: true, def_ign: 0.2, dmg_bonus: (b.g.dotBonus || 0) + dotPersoDe(bs) + (b.g.epiphanie > 0 ? 0.25 : 0) });
        b.g.arcanes = Math.min(50, b.g.arcanes);
        if (!(b.g.epiphanie > 0)) b.g.arcanes = Math.max(1, Math.floor(b.g.arcanes / 2));
        if (b.g.epiphanie > 0) b.g.epiphanie -= 1;
      },
    });
  }
}
function bsUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.g.epiphanie = PJ(a, "ult.duree", 2);
    s.g.bsE4 = false;
    if (s.enc) for (const e of s.enc.vivants()) e.epi = PJ(a, "ult.duree", 2); // Épiphanie sur tous les ennemis, 2 de leurs tours
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.2, "Ultra")), "wind", AOE(20), { kind: "ult" });
    reveAcheron(s); // Épiphanie
    if (T(a, 2)) s.g.bsDef = 3; // trace « Marc de café » : aussi après l'ultime
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.blackswan = {
  make: (s, st) => {
    const u = unit("blackswan", "wind", st, { energy: 60, ecost: 120 });
    if (u.renforce) s.bsEpiTous = true; // Épiphanie renforcée : +25 % de tous les DGT subis (pas seulement pendant le tour ennemi)
    s.g.bsEquipe = T(u, 3) ? Math.min(PJ(u, "a6.max", 0.72), PJ(u, "a6.valeur", 0.6) * (st.ehr || 0)) : 0; // trace « Présage de la flamme de bougie »
    if (T(u, 2)) {
      s.g.bsDef = 3; // trace « Marc de café » : DÉF réduite et 1 Arcane à l'entrée en combat
      s.departArcanes = true;
    }
    return u;
  },
  ult: bsUlt,
  turn(s, a) {
    if (s.enc && s.g.epiphanie > 0) s.g.epiphanie -= 1; // mode rencontre : Épiphanie suivie par ennemi (e.epi)
    bsUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 0.9, "BPSkill")), "wind", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", 1, 10], ["R", 1, 10]], { adjacents: true, kind: "skill" }); // robustesse 60 sur la cible, 30 sur les adjacents (AvatarSkillConfig 1130702 ShowStanceList [60, 0, 30])
      s.g.bsDef = PJ(a, "comp.duree", 3);
      reveAcheron(s); // Arcanes et DÉF réduite
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", a.renforce ? nv(a, 1, "Normal") : nv(a, 0.6, "Normal")), "wind", [[!s.arms.L.br ? "L" : "boss", 1, 10]], { kind: "basic" }); // renforcée : 100 % (1130701)
      if (T(a, 2)) s.g.bsDef = 3; // trace « Marc de café » : aussi après l'ATQ normale
      reveAcheron(s); // Arcanes
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    if (!s.enc && s.g.bsDef > 0) s.g.bsDef -= 1;
  },
};

/* --- La Grande Herta (E0) + Himeko --- */
/** Interprétation (talent) : +n cumuls sur l'ennemi `c` (plafond 42) ; chaque cumul appliqué = +1 Réponse (A6, plafond 99). */
function hertaInterp(h, c, n) {
  h.interp[c] = Math.min(42, (h.interp[c] || 0) + n);
  h.reponse = Math.min(99, (h.reponse || 0) + n);
}
/** Combat de boss : Honnêteté indifférente (A2) et confins du savoir (A4) à chaque attaque alliée (texte du jeu). */
function hertaAttaque(s, h, owner, targets) {
  const codes = [...new Set(targets.map((t) => t[0]).filter((c) => c === "boss" || c === "L" || c === "R"))];
  if (!codes.length) return;
  for (const c of codes) hertaInterp(h, c, PJ(h, "a2.cumuls", 1));
  if (T(h, 2)) { // A4 : +1 sur la cible la plus chargée, +2 de plus si l'assaillant est de l'Érudition
    const top = codes.reduce((m, c) => ((h.interp[c] || 0) > (h.interp[m] || 0) ? c : m), codes[0]);
    hertaInterp(h, top, PJ(h, "a4.cumuls", 1) + (owner.voie === "Mage" ? PJ(h, "a4.cumuls2", 2) : 0));
  }
  // texte du jeu : +3 énergie par cible touchée (5 max ; A4 : au moins 3 cibles comptées)
  s.gain(h, PJ(h, "a2.energie", 3) * Math.min(5, Math.max(T(h, 2) ? 3 : 0, codes.length)));
}
function hertaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    // texte du jeu : ATQ +80 % pendant 3 tours dès l'utilisation de l'ultime (avant ses DGT)
    techTempo(s, a, "atkPct", PJ(a, "ult.valeur", nv(a, 0.8, "Ultra")), PJ(a, "ult.duree", 3));
    // E6 : multiplicateur de l'ultime +140 % / 250 % / 400 % selon 3+ / 2 / 1 ennemis (ici 3 cibles).
    // Trace « Paysage de la théorie des cordes » : +1 % de DGT par cumul de Réponse (décompte réel en combat de boss ;
    // en mode rencontre, estimation 40 / 80 %).
    const rep = s.enc ? (s.get("himeko") ? 80 : 40) : a.reponse || 0;
    s.hit(a, a.atk * (PJ(a, "ult.mult", nv(a, 2, "Ultra")) + (E(a, 6) ? PJ(a, "e6.valeur", 1.4) : 0)), "ice", AOE(20), { kind: "ult", dmg_bonus: !T(a, 3) ? 0 : (rep * PJ(a, "a6.valeur", 1)) / 100, res_pen: E(a, 6) ? PJ(a, "e6.valeur2", 0.2) : 0 });
    a.inspi = Math.min(4, (a.inspi || 0) + 1); // texte du jeu : 1 Inspiration après l'ultime (4 max)
    fwd(s, a, 1.0);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.theherta = {
  make: (s, st) => {
    const u = unit("theherta", "ice", st, { energy: 110, ecost: 220, voie: "Mage" });
    if (E(u, 4)) s.hertaE4 = true; // E4 : VIT +12 % des persos de l'Érudition (cf. constructeur)
    if (T(u, 2)) s.hertaA4 = true; // trace « Message aux confins du savoir » (cf. constructeur)
    // texte du jeu : 1 cumul d'Interprétation à l'entrée de chaque ennemi, +25 au début de la vague (cible prioritaire : le boss)
    u.interp = { boss: 0, L: 0, R: 0 };
    u.reponse = 0;
    for (const c of ["boss", "L", "R"]) hertaInterp(u, c, 1);
    hertaInterp(u, "boss", PJ(u, "talent.cumuls", 25));
    u.inspi = E(u, 2) ? 1 : 0; // E2 : 1 Inspiration à l'entrée en combat
    return u;
  },
  ult: hertaUlt,
  turn(s, a) {
    hertaUlt(s, a);
    if (!s.peutPC()) {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [[!s.enc && !s.arms.R.br ? "R" : "boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      return;
    }
    s.depensePC();
    if ((a.inspi || 0) > 0) {
      // Compétence renforcée « Écoutez bien » : consomme 1 Inspiration ; DGT selon les cumuls d'Interprétation de la cible principale.
      a.inspi -= 1;
      let cumuls;
      if (s.enc) cumuls = E(a, 1) ? 37 : 25; // mode rencontre : décompte par ennemi non suivi
      else {
        cumuls = a.interp.boss;
        // E1 : prend aussi en compte 50 % des cumuls de la cible la plus chargée parmi la cible principale et ses adjacentes
        if (E(a, 1)) cumuls += PJ(a, "e1.valeur", 0.5) * Math.max(a.interp.boss, a.interp.L, a.interp.R);
        cumuls = Math.min(42, cumuls); // plafond 42 (texte du jeu)
      }
      const erudits = s.allies.filter((x) => x.voie === "Mage").length >= 2 ? 2 : 1; // 2 Érudits ou plus : +8 % / +4 % de plus par cumul
      // trace A2 : 42 cumuls sur la cible principale → DGT de glace +50 % (avant la réinitialisation)
      const honnete = T(a, 1) && (s.enc ? cumuls >= 42 : (a.interp.boss || 0) >= 42) ? PJ(a, "a2.valeur", 0.5) : 0;
      // 80 % + 8 % (16 % avec 2 Érudits) par cumul sur la cible principale ; robustesse totale 20 sur la cible (4 instances de 5)
      s.hit(a, a.atk * (PJ(a, "comp-renforcee.mult", nv(a, 0.8, "BPSkill")) + PJ(a, "comp-renforcee.valeur", nv(a, 0.08, "Talent")) * erudits * cumuls), "ice", [["boss", 1, 5]], { kind: "skill", dmg_bonus: honnete }); // robustesse 5 par instance (Avatar_TheHerta_00_Skill21_Phase02 : 15 fixe par instance, soit 5 en unités du simulateur ; total cible 4 × 5 = 20 = ShowStanceList 140109 [60,0,30])
      if (!s.enc) hertaInterp(a, "boss", 1); // la compétence applique 1 cumul à la cible principale
      // « répété 2 fois » sur les cibles touchées et leurs adjacentes : 2 × 80 % sur chacune, la cible principale incluse
      s.hit(a, a.atk * PJ(a, "comp-renforcee.mult", nv(a, 0.8, "BPSkill")) * 2, "ice", [["boss", 1, 10], ["L", 1, 10], ["R", 1, 10]], { adjacents: true, kind: "skill", dmg_bonus: honnete, attack: false }); // 2 répétitions × 5 sur chaque cible touchée (même source)
      // 40 % + 4 % (8 % avec 2 Érudits) par cumul à tous les ennemis
      s.hit(a, a.atk * (PJ(a, "comp-renforcee.mult2", nv(a, 0.4, "BPSkill")) + PJ(a, "comp-renforcee.valeur2", nv(a, 0.04, "Talent")) * erudits * cumuls), "ice", AOE(5), { kind: "skill", dmg_bonus: honnete, attack: false });
      s.gain(a, 30);
      // texte du jeu : cumuls de la cible principale ramenés à 1 (E1 : 15) après la compétence renforcée
      if (!s.enc) a.interp.boss = E(a, 1) ? PJ(a, "e1.cumuls", 15) : 1;
      if (E(a, 2)) a.avanceBasique = PJ(a, "e2.avance", 0.35); // E2 : prochaine action avancée de 35 % (appliquée après la remise de l'AV, voir finTour)
    } else {
      const tgt = !s.enc && !s.arms.R.br ? "R" : "boss";
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 0.7, "BPSkill")), "ice", [[tgt, 1, 15], ["L", 0.5, 10], ["boss", 0.5, 10]], { kind: "skill" });
      s.gain(a, PJ(a, "comp.energie", 30));
    }
  },
};
function himekoUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2.3, "Ultra")), "fire", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult" });
    himekoBrulure(s, a, tousEnnemis(s));
    // E6, texte du jeu : 2 instances de 40 % des DGT initiaux sur un ennemi aléatoire (par hit(), bonus de DGT compris)
    if (E(a, 6)) for (let i = 0; i < 2; i++) s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2.3, "Ultra")) * PJ(a, "e6.valeur", 0.4), "fire", ALEA(s), { kind: "ult", attack: false });
    mom(s, a);
    tribbieFua(s, a);
  }
}
/** Himeko, trace « Feu d'étoile » : après une attaque, 50 % de chances de base de Brûlure (30 % ATQ, 2 tours). */
function himekoBrulure(s, a, cibles) {
  if (!T(a, 1)) return;
  for (const c of cibles) if (typeof c === "object" || c === "boss" || !s.arms[c].br) if (appliqueSi(s, a, PJ(a, "a2.chance", 0.5), c)) s.poserDot(cleDot("brul:himeko", c), { src: a, elem: "fire", mult: PJ(a, "a2.mult", 0.3), tours: PJ(a, "a2.duree", 2), cible: c });
}
KITS.himeko = {
  make: (s, st) => {
    const u = unit("himeko", "fire", st, { energy: 60, ecost: 120, voie: "Mage", charge: 1 });
    // Trace « Repère » : CRIT +15 % tant que ses PV sont ≥ 80 %.
    if (T(u, 3)) (u.lcCond ||= []).push({ t: "cr", v: 0.15, si: "pvPorteurHaut80" });
    return u;
  },
  ult: himekoUlt,
  turn(s, a) {
    if ((a.buffs.e1Vit || 0) === 1) changerVit(a, -0.2 * a.vitBase);
    himekoUlt(s, a);
    if (!s.peutPC()) {
      a.lastBasic = true; // avant le coup : lu par les effets de cônes
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      himekoBrulure(s, a, ["boss"]);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      return;
    }
    s.depensePC();
    const m = PJ(a, "comp.mult", nv(a, 2, "BPSkill"));
    // Trace « Magma » : +20 % DGT de compétence contre une cible qui brûle.
    const magma = T(a, 2) && dotSur(s, "boss", ["fire"]) ? PJ(a, "a4.valeur", 0.2) : 0;
    a.lastSkill = true; // avant le coup : E4 (Rupture par la compétence → +1 Charge) lit lastSkill pendant hit()
    s.hit(a, a.atk * m, "fire", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", PJ(a, "comp.mult2", nv(a, 0.8, "BPSkill")) / m, 10], ["R", PJ(a, "comp.mult2", nv(a, 0.8, "BPSkill")) / m, 10]], { kind: "skill", dmg_bonus: magma });
    himekoBrulure(s, a, tousEnnemis(s));
    s.gain(a, PJ(a, "comp.energie", 30));
  },
};

/* --- Bronya (kit officiel 4.7) ---
 * Compétence : un allié (le DPS) agit immédiatement, +66 % DGT pendant son tour.
 * Ultime : ATQ +55 % et DGT CRIT +(16 % de ses DGT CRIT + 20 %) à toute l'équipe, 2 tours.
 * Trace : +10 % DGT à toute l'équipe tant qu'elle est là (cf. hit()).
 */
function bronyaCible(s, a) {
  for (const n of PRIORITE_DPS) if (s.get(n)) return s.get(n);
  return s.allies.find((x) => x !== a && x.role === "dps") || s.allies.find((x) => x !== a);
}
function bronyaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    for (const x of s.allies) x.buffs.bronUlt = PJ(a, "ult.duree", 2); // durée décomptée aux tours de chaque allié
    s.g.bronCd = PJ(a, "ult.mult", nv(a, 0.16, "Ultra")) * a.cd + PJ(a, "ult.valeur2", nv(a, 0.2, "Ultra"));
    s.cibler(a, s.allies); // cible « AllTeamMember » dans le jeu
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.bronya = {
  make: (s, st) => unit("bronya", "wind", st, { energy: 60, ecost: 120 }),
  ult: bronyaUlt,
  turn(s, a) {
    bronyaUlt(s, a);
    if (!s.peutPC() || s.sp < 1.5) { // auto-combat (Mul_Bronya_CheckBPSkill) : elle garde le dernier PC
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "wind", [[!s.arms.L.br ? "L" : "boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", cr_bonus: T(a, 1) ? 1 : 0 }); // trace « Commandement »
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
      a.avanceBasique = PJ(a, "talent.avance", nv(a, 0.3, "Talent")); // niveau du talent (E3)
      return;
    }
    s.depensePC();
    // E1 : 50 % de chances de récupérer le PC (recharge d'1 tour).
    if (E(a, 1) && !(a.buffs.e1Cd > 0) && s.rand() < 0.5) {
      s.gagnePC();
      a.buffs.e1Cd = 2;
    }
    const t = bronyaCible(s, a);
    s.cibler(a, [t]);
    s.g.bron = E(a, 6) ? 2 : PJ(a, "comp.duree", 1); // E6 : bonus de DGT prolongé d'1 tour
    s.g.bron_t = t.name;
    if (E(a, 2)) t.bronE2 = true; // E2 : VIT +30 % pendant 1 tour après avoir agi
    t.av = 0;
    if (s.nw && t.name === "castorice") s.nw.av = 0;
    s.gain(a, PJ(a, "comp.energie", 30));
    a.lastSkill = true;
  },
};

/* --- Luciole / SAM (kit officiel 4.7, simplifié) ---
 * Normal : compétence = −40 % PV max (remplit la bulle), +60 % d'énergie, 200 % ATQ.
 * Ultime (240) : Combustion complète, avance de 100 %, VIT +60, compétence renforcée :
 * soin 25 % PV max, Faiblesse au feu implantée 2 tours, (0,2 × effet de Rupture + 200 %)
 * ATQ + (0,1 × effet de Rupture + 100 %) aux adjacents, efficacité de Rupture +50 %.
 * Fin quand le compte à rebours (VIT 70) joue. Super-rupture : voir hit() (rupture extrême).
 */
function lucioleUlt(s, a, free = false) {
  if (a.cc) return;
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5); // texte du jeu : énergie rendue 5 après l'ultime
    a.cc = true;
    a.ccFin = s.t + 10000 / 70;
    a.retards = 0;
    // texte du jeu (talent) : en Combustion complète, RÉS aux effets +30 % (E4 : +50 % de plus)
    a.ccRes = PJ(a, "talent.valeur", nv(a, 0.3, "Talent")) + (E(a, 4) ? PJ(a, "e4.valeur", 0.5) : 0);
    a.resEff = (a.resEff || 0) + a.ccRes;
    if (T(a, 1)) a.brk += PJ(a, "a2.valeur", 0.25); // trace « Explosion à retardement du module α » : Rupture +25 % en Combustion
    // Trace « Armure auto-réactive du module β » : super-rupture selon l'effet de Rupture.
    a.superRupture = !T(a, 2) ? 0 : a.brk >= 3 ? PJ(a, "a4.valeur2", 1.5) : a.brk >= 1.5 ? PJ(a, "a4.valeur", 1) : 0; // version renforcée (texte 4.7) : ≥150 % → 100 %, ≥300 % → 150 %
    a.spd += PJ(a, "ult.valeur", nv(a, 60, "Ultra"));
    a.av = 0;
    mom(s, a);
    tribbieFua(s, a);
    s.say("Luciole : Combustion complète");
  }
}
/** Luciole E2 : Rupture infligée en Combustion → tour supplémentaire immédiat (recharge 1 tour). */
function lucioleE2(s, a, rob0) {
  // A2 « Explosion à retardement » : Rupture infligée par l'attaque renforcée → compte à rebours retardé de 10 % (3 fois par état)
  if (rob0 > 0 && s.broken && a.cc && T(a, 1) && (a.retards || 0) < PJ(a, "a2.cumuls", 3)) {
    a.retards += 1;
    a.ccFin += (PJ(a, "a2.avance", 0.1) * 10000) / 70;
  }
  if (!E(a, 2) || (a.buffs.e2Cd || 0) > 0) return;
  if (rob0 > 0 && s.broken) {
    a.av = 0;
    a.buffs.e2Cd = 2;
    s.say("Luciole E2 : tour supplémentaire");
  }
}
KITS.luciole = {
  make: (s, st) => {
    const u = unit("luciole", "fire", st, { energy: 120, ecost: 240 });
    // Trace « Noyau de surcharge du module γ » : effet de Rupture +0,8 % par tranche de 10 ATQ au-delà de 1800.
    if (T(u, 3)) u.brk += Math.max(0, Math.floor((u.atk - 1800) / 10)) * 0.008;
    return u;
  },
  ult: lucioleUlt,
  turn(s, a) {
    if (a.cc && s.t >= a.ccFin) {
      a.cc = false;
      a.superRupture = 0;
      a.resEff -= a.ccRes || 0;
      a.ccRes = 0;
      if (T(a, 1)) a.brk -= PJ(a, "a2.valeur", 0.25);
      a.spd -= PJ(a, "ult.valeur", nv(a, 60, "Ultra"));
    }
    lucioleUlt(s, a);
    a.dgtRupture = a.cc ? PJ(a, "dgt-rupture-ult.valeur", nv(a, 0.2, "Ultra")) : 0; // DGT de rupture +20 % (E5 : 22 %) pendant l'attaque renforcée
    if (!s.peutPC() && !(a.cc && E(a, 1))) { // E1 : la compétence renforcée est gratuite, même à 0 PC
      if (a.cc) s.heal(a, a.max * PJ(a, "atq-renforcee.valeur", 0.2));
      const rob0 = s.tough;
      s.hit(a, a.atk * (a.cc ? PJ(a, "atq-renforcee.mult", nv(a, 2, "Normal")) : PJ(a, "atq.mult", nv(a, 1, "Normal"))), "fire", [["boss", 1, a.cc ? 15 : 10]], { kind: "basic", brk_bonus: a.cc ? PJ(a, "efficacite-rupture.valeur", 0.5) + (E(a, 6) ? PJ(a, "e6.valeur", 0.5) : 0) : 0, faible: a.cc });
      if (a.cc) lucioleE2(s, a, rob0);
      s.gagnePC();
      if (!a.cc) s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
      return;
    }
    if (a.cc && E(a, 1)) {
      // E1 : la compétence renforcée ne coûte pas de PC et ignore 15 % de DÉF.
    } else s.depensePC();
    if (a.cc) {
      s.heal(a, a.max * PJ(a, "comp-renforcee.valeur", nv(a, 0.25, "BPSkill")));
      s.g.feuFaible = 2;
      const be = Math.min(3.6, a.brk);
      const bb = PJ(a, "efficacite-rupture.valeur", 0.5) + (E(a, 6) ? PJ(a, "e6.valeur", 0.5) : 0); // E6 : efficacité de Rupture +50 %
      const rob0 = s.tough;
      s.hit(a, a.atk * (nv(a, 0.2, "BPSkill") * be + PJ(a, "comp-renforcee.mult", nv(a, 2, "BPSkill"))), "fire", [["boss", 1, 30]], { kind: "skill", brk_bonus: bb, faible: true, def_ign: E(a, 1) ? PJ(a, "e1.valeur", 0.15) : 0 });
      s.hit(a, a.atk * (0.1 * be + PJ(a, "comp-renforcee.mult2", nv(a, 1, "BPSkill"))), "fire", [["L", 1, 15], ["R", 1, 15]], { kind: "skill", brk_bonus: bb, attack: false, ignore_weak: true, def_ign: E(a, 1) ? PJ(a, "e1.valeur", 0.15) : 0 });
      lucioleE2(s, a, rob0);
    } else {
      s.lose(a, a.max * PJ(a, "comp.valeur", 0.4), true);
      a.energy += PJ(a, "comp.energie", 0.6) * 240;
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2, "BPSkill")), "fire", [["boss", 1, 20]], { kind: "skill" });
      a.avanceBasique = PJ(a, "comp.avance", 0.25); // texte du jeu : prochaine action avancée de 25 % (appliquée après la remise de l'AV)
    }
    if (s.g.feuFaible > 0) s.g.feuFaible -= 1;
    a.lastSkill = true;
  },
};


/* --- Seele (version renforcée par défaut ; st.renforce = false → version d'origine) ---
 * Compétence : VIT +25 % (2 tours ; renforcée 3 tours ; E2 : 2 cumuls), 220 % / 360 % ATQ.
 * Ultime : état renforcé immédiat (+80 % DGT, 1 tour / 3 tours, PÉN quantique +20 / 25 %),
 * 425 % / 720 % ATQ. Talent : élimination → tour supplémentaire (sans effet ici : on ne
 * tue que le boss) ; renforcée : compétence gratuite quand un allié attaque une cible à
 * ≤ 50 % PV (1 fois par tour). Trace : après l'ATQ normale, action avancée de 20 %.
 * E1 CRIT +15 % (≤ 80 % PV), E6 Volée de papillons (30 % des DGT de l'ultime à chaque attaque, 3 tours ; 15 % / 1 tour en version d'origine).
 */
function seeleCompetence(s, a, auto = false) {
  const m = PJ(a, "comp.mult", a.renforce ? nv(a, 3.6, "BPSkill") : nv(a, 2.2, "BPSkill")); // niveau (E3) aussi pour la version renforcée
  s.hit(a, a.atk * m, "quantum", [[!s.enc && !s.arms.R.br ? "R" : "boss", 1, 20]], { kind: "skill" });
  const max = E(a, 2) ? PJ(a, "e2.cumuls", 2) : 1;
  const n = Math.min(max, (a.buffs.seeleVit > 0 ? a.vitN || 0 : 0) + 1);
  changerVit(a, (n - (a.buffs.seeleVit > 0 ? a.vitN || 0 : 0)) * PJ(a, "comp.valeur", 0.25) * a.vitBase);
  a.vitN = n;
  a.buffs.seeleVit = PJ(a, "comp.duree", a.renforce ? 3 : 2);
  if (!auto) s.gain(a, PJ(a, "comp.energie", 30));
}
function seeleUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    a.buffs.renf = PJ(a, "ult.duree", a.renforce ? 3 : 1);
    const d = s.hit(a, a.atk * PJ(a, "ult.mult", a.renforce ? nv(a, 7.2, "Ultra") : nv(a, 4.25, "Ultra")), "quantum", [["boss", 1, 30]], { kind: "ult" });
    if (E(a, 6)) {
      // E6 version renforcée : 30 % pendant 3 tours (AvatarRankConfigLD 1110206 Param [0.3, 3]) ; d'origine 15 % / 1 tour (110206)
      s.g.papillons = PJ(a, "e6.duree", a.renforce ? 3 : 1);
      s.g.papillonsDgt = PJ(a, "e6.valeur", a.renforce ? 0.3 : 0.15) * d;
    }
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.seele = {
  make: (s, st) => unit("seele", "quantum", st, { energy: 60, ecost: 120 }),
  ult: seeleUlt,
  turn(s, a) {
    if ((a.buffs.seeleVit || 0) === 1) {
      changerVit(a, -(a.vitN || 1) * PJ(a, "comp.valeur", 0.25) * a.vitBase);
      a.vitN = 0;
    }
    seeleUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      seeleCompetence(s, a);
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [[!s.enc && !s.arms.R.br ? "R" : "boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
      if (T(a, 3)) a.avanceBasique = PJ(a, "a6.avance", 0.2); // trace « Vagues ondulantes »
    }
  },
};

/* --- Clara ---
 * Talent : Svarog contre-attaque qui frappe Clara (160 % ATQ, +30 % DGT de la trace), et marque
 * l'attaquant ; DGT subis −10 %. Compétence : 120 % sur tous, +120 % aux ennemis marqués (marques
 * effacées, sauf E1). Ultime : DGT subis −25 % et aggro très augmentée 2 tours ; 2 contres
 * renforcés (E6 : 3), déclenchés quand n'importe quel allié est attaqué : multiplicateur +160 %,
 * 50 % aux adjacents. E2 ATQ +30 % 2 tours ; E4 DGT subis −30 % jusqu'à son tour ; E6 50 % de
 * chances de contrer quand un autre allié est attaqué.
 */
function claraContre(s, cl, src, renf) {
  const m = PJ(cl, "talent.mult", nv(cl, 1.6, "Talent")) + (renf ? PJ(cl, "contre-renforce.mult", nv(cl, 1.6, "Ultra")) : 0);
  const cibles = renf ? [[src, 1, 10], ...["boss", "L", "R"].filter((x) => x !== src).map((x) => [x, PJ(cl, "contre-renforce.mult2", 0.5), 10])] : [[src, 1, PJ(cl, "talent.robustesse", 10)]]; // robustesse 10 sur les adjacents (données 110704 : 30 / 0 / 30 par demi-unité)
  s.marques.add(src);
  s.hit(cl, cl.atk * m, "phys", cibles, { kind: "fua", dmg_bonus: T(cl, 3) ? PJ(cl, "a6.valeur", 0.3) : 0 }); // trace « Vengeance »
  s.gain(cl, PJ(cl, "talent.energie", 5));
}
function claraUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    a.buffs.claraUlt = PJ(a, "ult.duree", 2);
    a.aggroMult = 6; // « considérablement augmentées »
    a.contreRenf = PJ(a, "ult.cumuls", 2) + (E(a, 6) ? 1 : 0);
    if (E(a, 2)) a.buffs.claraE2 = 2;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.clara = {
  make: (s, st) => {
    s.marques = new Set();
    return unit("clara", "phys", st, { energy: 55, ecost: 110, contreRenf: 0 });
  },
  ult: claraUlt,
  turn(s, a) {
    if (!((a.buffs.claraUlt || 0) > 0)) a.aggroMult = 1;
    claraUlt(s, a);
    if (s.peutPC() && s.marques.size) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.2, "BPSkill")), "phys", AOE(PJ(a, "comp.robustesse", 10)), { kind: "skill" });
      const marques = [...s.marques];
      if (marques.length) s.hit(a, a.atk * PJ(a, "comp.mult2", nv(a, 1.2, "BPSkill")), "phys", marques.map((x) => [x, 1, 0]), { kind: "skill", attack: false });
      if (!E(a, 1)) s.marques.clear();
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Archer ---
 * Trace : limite de PC +2 (7). Compétence : Connexion de circuits, 360 % ATQ, le tour continue,
 * compétence +100 % par cumul (2 max ; E6 : 3), jusqu'à 5 compétences ou plus de PC.
 * Ultime (220) : 1000 % ATQ, +2 charges (4 max). Talent : après l'attaque d'un coéquipier,
 * 1 charge → ATQ de suivi 200 %, +1 PC. 1 charge au départ. Gardien : DGT CRIT +120 % quand un
 * allié gagne un PC avec ≥ 4 PC. E1 : 3 compétences dans un tour → +2 PC ; E2 : RÉS quantique
 * −20 % + Faiblesse quantique 2 tours ; E4 : DGT d'ultime +150 % ; E6 : +1 PC par tour, DÉF −20 %.
 */
function archerUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 10, "Ultra")), "quantum", [["boss", 1, PJ(a, "ult.robustesse", 30)]], { kind: "ult" });
    a.charges = Math.min(4, a.charges + PJ(a, "ult.charges", 2));
    if (E(a, 2)) s.g.archerE2 = 2;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.archer = {
  make: (s, st) => unit("archer", "quantum", st, { energy: 110, ecost: 220, charges: st.traces && st.traces[2] === false ? 0 : 1, circuit: 0 }), // trace « Héros justicier »
  ult: archerUlt,
  turn(s, a) {
    archerUlt(s, a);
    if (s.sp < PJ(a, "comp.pc", 2) || !s.peutPC()) {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [[!s.enc && !s.arms.R.br ? "R" : "boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
      return;
    }
    const maxCumuls = E(a, 6) ? 3 : PJ(a, "comp.cumuls", 2);
    // Coût de la compétence : 2 PC par utilisation (prydwen, mobalytics, eneba, 2026-12-15 ; 1 supposé avant).
    const cout = PJ(a, "comp.pc", 2);
    let n = 0;
    a.circuit = 0;
    while (n < 5 && s.sp >= cout) {
      for (let i = 0; i < cout; i++) s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 3.6, "BPSkill")), "quantum", [[!s.enc && !s.arms.R.br ? "R" : "boss", 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill", def_ign: E(a, 6) ? PJ(a, "e6.valeur", 0.2) : 0 });
      s.gain(a, PJ(a, "comp.energie", 30));
      n += 1;
      a.circuit = Math.min(maxCumuls, a.circuit + 1);
      if (n === 3 && E(a, 1)) s.gagnePC(2);
      if (s.pool <= 0) break;
    }
    a.circuit = 0;
    a.lastSkill = true;
  },
};


/* --- Hysilens ---
 * Talent : quand un allié attaque, chaque ennemi touché reçoit un état de DoT (priorité aux
 * états différents) : Faille du vent / Brûlure / Stupéfaction 25 % ATQ, Saignement 20 % PV max
 * plafonné à 25 % ATQ (donc 25 % ATQ sur ce boss), 2 tours. Compétence : DGT subis +20 % 3 tours,
 * 140 % sur tous. Ultime / début du combat : zone 3 tours (ATQ ennemie −15 %, DÉF −25 %) ; un
 * ennemi de la zone qui subit un DoT subit en plus 80 % ATQ de DoT physique (8 fois au plus par
 * début de tour ou par attaque alliée ; E6 : 12 fois, +20 %). Zone déployée → +1 PC. Ultime :
 * 200 % sur tous et les DoT de la cible font 150 % de leurs DGT. Violon des perles : chances
 * d'app. > 60 % → +15 % DGT par 10 % (max 90 %). E1 DoT alliés ×1,16 + 1 état de plus ;
 * E2 Violon pour toute l'équipe dans la zone ; E4 RÉS −20 % dans la zone.
 */
const ETATS_HYS = [["vent", "wind"], ["brulure", "fire"], ["choc", "light"], ["saign", "phys"]];
/** Clé de DoT d'une cible : emplacement (« hys:vent:L ») ou ennemi donné directement (« hys:vent#12 »). */
const cleDot = (base, c) => (c && typeof c === "object" ? `${base}#${c.id}` : `${base}:${c}`);
function hysEtats(s, hy, cibles, technique = false) {
  // Un état par ennemi touché, en priorité un état qu'il n'a pas ; E1 : une 2e instance du même
  // état, qui coexiste avec la première (texte du jeu) → jusqu'à 8 instances par ennemi.
  for (const c of cibles) {
    const libres = ETATS_HYS.filter(([k]) => !s.dots[cleDot(`hys:${k}`, c)]);
    const [k, el] = s.choice(libres.length ? libres : ETATS_HYS); // Harscyline_00_DOT_MaskCheck + RandomConfig : tirage égal parmi les états absents (les 4 si aucun ne manque)
    // texte du jeu : Saignement = 20 % des PV max de l'ennemi, plafonné à 25 % de l'ATQ
    const pvMax = c && typeof c === "object" ? c.max : s.H;
    const mult = k === "saign" && pvMax ? Math.min(PJ(hy, "talent.mult", nv(hy, 0.25, "Talent")), (PJ(hy, "talent.valeur", 0.2) * pvMax) / hy.atk) : PJ(hy, "talent.mult", nv(hy, 0.25, "Talent"));
    const d = { src: hy, elem: el, mult, tours: PJ(hy, "talent.duree", 2), cible: c, etat: k };
    s.poserDot(cleDot(`hys:${k}`, c), { ...d });
    if (E(hy, 1) && !technique) s.poserDot(cleDot(`hys:${k}2`, c), { ...d });
  }
}
function hysZone(s, a) {
  s.g.hysZone = PJ(a, "ult.duree", 3);
  if (T(a, 1)) s.gagnePC(PJ(a, "a2.pc", 1)); // trace A2 « Gladiorum de la conquête » seulement : zone déployée → +1 PC (AvatarSkillTreeConfig 1410101 ParamList [3, 1]) ; l'ultime lui-même ne rend pas de PC
}
function hysUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    hysZone(s, a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2, "Ultra")), "phys", AOE(20), { kind: "ult" });
    if (T(a, 2)) s.detoner(PJ(a, "a4.valeur", 1.5)); // trace « Bulles des banquets » : chaque ennemi touché par l'ultime (zone)
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.hysilens = {
  make: (s, st) => {
    const u = unit("hysilens", "phys", st, { energy: 55, ecost: 110 });
    u.violon = !T(u, 3) ? 0 : Math.min(0.9, Math.max(0, Math.floor(((u.ehr || 0) - 0.6) * 10 + 1e-9)) * 0.15);
    u.dmg += u.violon;
    s.zoneDepartHys = T(u, 1);
    return u;
  },
  ult: hysUlt,
  turn(s, a) {
    if (s.g.hysZone > 0) s.g.hysZone -= 1; // la durée baisse au début de son tour
    hysUlt(s, a);
    // Auto-combat (MulpP_Harscyline_BPSkill_BPCheck) : 2 points au moins si la vulnérabilité manque, 5 si elle est déjà posée
    if ((!s.enc || s.sp >= (s.g.hysVuln > 0 ? 5 : 2)) && s.peutPC()) {
      s.depensePC();
      s.g.hysVuln = PJ(a, "comp.duree", 3);
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.4, "BPSkill")), "phys", AOE(PJ(a, "comp.robustesse", 10)), { kind: "skill" });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    if (s.g.benit === "hysilens" && s.has("cyrene")) s.detoner(E(s.get("cyrene"), 2) ? 0.8 : 0.6, "boss"); // Cyrène, Ode aux Océans
    // texte du jeu : la vulnérabilité se décompte aux tours de l'ennemi (voir bossTurn)
  },
};

/* --- Dan Heng • Permansor Terrae ---
 * Compétence : désigne l'Alter ego (le DPS), bouclier à tous 20 % ATQ + 400 (cumul ≤ 300 %),
 * Alter ego ATQ +15 % de son ATQ (trace) ; invoque le Draco spiritus (VIT 165). Draco : bouclier
 * 10 % + 200 à tous, 5 % + 100 au plus petit bouclier. Ultime : 300 % sur tous + bouclier ; Draco
 * renforcé 2 actions (E2 : 4) : 80 % ATQ de Dan Heng sur tous + 80 % ATQ de l'Alter ego de son
 * type sur tous (E2 : ×2), + 40 % ATQ de l'Alter ego sur 1 ennemi. L'Alter ego attaque → +6
 * énergie, Draco avancé de 15 %. Départ avancé de 40 %. E1 : ultime → +1 PC, PÉN de RÉS de
 * l'Alter ego +18 % 3 tours ; E4 : Alter ego DGT subis −20 % ; E6 : DGT subis par les ennemis
 * +20 %, Alter ego ignore 12 % DÉF, ultime → 330 % ATQ de l'Alter ego sur tous.
 */
function dhBouclier(s, dh, x, k, plat, fois = 1) {
  const cap = 3 * (dh.atk * PJ(dh, "comp.mult", nv(dh, 0.2, "BPSkill")) + PJ(dh, "comp.valeur", nv(dh, 400, "BPSkill")));
  x.shield = Math.min(cap, (x.shield || 0) + fois * (dh.atk * k + plat));
}
function dhAlter(s, dh) {
  const ae = sundayTarget(s, dh);
  if (s.g.alterEgo !== ae.name) {
    const ancien = s.get(s.g.alterEgo);
    if (ancien && ancien.alterAtk) {
      ancien.atk -= ancien.alterAtk;
      ancien.alterAtk = 0;
    }
    s.g.alterEgo = ae.name;
  }
  if (E(dh, 6) && !dh.e6Vuln) { // texte du jeu : « lorsque l'Alter ego est présent » → +20 % DGT subis
    dh.e6Vuln = true;
    s.g.vulnGen = (s.g.vulnGen || 0) + 0.2;
  }
  if (!ae.alterAtk && T(dh, 1)) { // trace « Élégance »
    ae.alterAtk = PJ(dh, "a2.valeur", 0.15) * dh.atk;
    ae.atk += ae.alterAtk;
  }
  if (!s.draco) {
    const d = new U({ name: "draco", elem: "phys", hp: 1, spd: 165, energy: null, owner: dh });
    d.av = 10000 / 165;
    s.draco = d;
    s.extra.push(d);
  }
  return ae;
}
function dhUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 3, "Ultra")), "phys", AOE(20), { kind: "ult" });
    for (const x of s.allies) dhBouclier(s, a, x, PJ(a, "ult.mult2", nv(a, 0.2, "Ultra")), PJ(a, "ult.valeur", nv(a, 400, "Ultra")));
    s.cibler(a, s.allies, true, false); // l'ultime vise les ennemis : bouclier sans viser
    a.dracoRenf = PJ(a, "ult.cumuls", E(a, 2) ? 4 : 2);
    if (s.draco && E(a, 2)) s.draco.av = 0;
    const ae = s.get(s.g.alterEgo);
    if (E(a, 1)) {
      s.gagnePC();
      s.g.dhE1 = 3;
    }
    if (E(a, 6) && ae) s.hit(ae, ae.atk * PJ(a, "e6.mult", 3.3), ae.elem, AOE(0), { kind: "other", attack: false });
    mom(s, a);
    tribbieFua(s, a);
  }
}
/** Compétence de Dan Heng • PT (aussi lancée gratuitement par sa technique au début du combat). */
function dhComp(s, a) {
  dhAlter(s, a);
  for (const x of s.allies) dhBouclier(s, a, x, PJ(a, "comp.mult", nv(a, 0.2, "BPSkill")), PJ(a, "comp.valeur", nv(a, 400, "BPSkill")));
  { const ae = s.get(s.g.alterEgo); s.cibler(a, ae ? [ae] : [], true); s.cibler(a, s.allies.filter((x) => x !== ae), true, false); } // cible « FriendSelect » : seul l'Alter ego est visé, les autres reçoivent le bouclier
  s.gain(a, PJ(a, "comp.energie", 30));
  a.lastSkill = true;
}
KITS.danhengpt = {
  make: (s, st) => {
    const u = unit("danhengpt", "phys", st, { energy: 67, ecost: 135, dracoRenf: 0 });
    if (T(u, 2)) u.av *= 0.6; // trace « Exubérance » : action avancée de 40 %
    // E6 : +20 % de DGT subis seulement quand l'Alter ego existe (posé dans dhAlter)
    return u;
  },
  ult: dhUlt,
  turn(s, a) {
    if (s.g.dhE1 > 0) s.g.dhE1 -= 1;
    dhUlt(s, a);
    const bas = Math.min(...s.allies.map((x) => x.shield || 0)) < a.atk * 0.2 + 400;
    // Auto-combat (Mul_DanHengPT_BuffBPSkill) : compétence si un allié n'a plus de bouclier, sinon à partir de 3 points de compétence
    const veut = s.enc ? s.sp >= 3 || !s.g.alterEgo || s.allies.some((x) => x.alive && !((x.shield || 0) > 0)) : !s.g.alterEgo || bas;
    if (veut && s.peutPC(1)) {
      s.depensePC();
      dhComp(s, a);
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};
KITS.draco = {
  make: () => null,
  ult: () => {},
  turn(s, d) {
    const dh = d.owner;
    if (!dh.alive) return;
    const renf = dh.dracoRenf > 0;
    const fois = renf && E(dh, 2) ? 2 : 1;
    for (const x of s.allies) dhBouclier(s, dh, x, PJ(dh, "talent.mult", nv(dh, 0.1, "Talent")), PJ(dh, "talent.valeur", nv(dh, 200, "Talent")), fois);
    const bas = s.allies.reduce((m, x) => ((x.shield || 0) < (m.shield || 0) ? x : m), s.allies[0]);
    if (T(dh, 3)) dhBouclier(s, dh, bas, PJ(dh, "a6.mult", 0.05), PJ(dh, "a6.valeur", 100), fois); // trace « Magnificence »
    // Avatar_DanHengPT_00_BEModifier (OnPhase1) : sans renfort, la capacité insérée vise toute l'équipe (AbilityTarget AllTeamMember) ;
    // renforcée, elle vise les ennemis. Le talent de Phaénon écoute aussi les capacités des invocations (ListenBattleEventSkill) : 1 Flamme divine.
    s.cibler(d, s.allies, true, !renf);
    if (renf) {
      dh.dracoRenf -= 1;
      const ae = s.get(s.g.alterEgo);
      s.hit(dh, dh.atk * PJ(dh, "ult.mult3", nv(dh, 0.8, "Ultra")), "phys", AOE(PJ(dh, "ult.robustesse2", 20)), { kind: "fua" }); // robustesse 20 (AvatarSkillConfig 141404 ShowStanceList [0,60,0] : seule attaque du talent, portée par le Draco renforcé), et non 10
      if (ae) {
        s.hit(ae, ae.atk * PJ(dh, "ult.mult4", nv(dh, 0.8, "Ultra")) * (E(dh, 2) ? 2 : 1), ae.elem, AOE(0), { kind: "other", attack: false });
        // texte du jeu : les 40 % de l'A6 (Magnificence) exigent la trace ; cible = PV les plus élevés (boss ici)
        if (T(dh, 3)) s.hit(ae, ae.atk * PJ(dh, "a6.mult2", 0.4), ae.elem, [["boss", 1, 0]], { kind: "other", attack: false });
      }
    }
  },
};


/* --- Phaénon / Khaslana ---
 * Flammes divines : 1 au départ (E6 : 6), +2 par compétence, +1 quand un coéquipier le cible
 * (avec DGT CRIT +30 % 3 tours) ; 12 → ultime, 3 d'excédent max (E6 : sans limite). Aura
 * héroïque : ATQ +50 % au départ et à chaque fin de transformation (2 cumuls). Feu interne :
 * soin ou bouclier d'un coéquipier → +45 % DGT 4 tours.
 * Ultime : Khaslana (ATQ +80 %, PV max +270 %, soin de 20 % PV max après chaque attaque), tous
 * les coéquipiers en Retrait (ni tours, ni coups reçus), Faiblesse physique à tous les ennemis.
 * 8 tours supplémentaires : la transformation dure un tour à 60 % de la VIT de base (E1 : 66 %),
 * découpé en 8 (le premier immédiat) ; au début du dernier : frappe finale 960 % ATQ répartie.
 * Fléaux : 4 à la transformation. ATQ normale renforcée : +2 Fléaux, 250 % + 75 % adjacents.
 * Calamité : +1 Calcinâme (E4 : +4) et 3 Fléaux, tous les ennemis agissent immédiatement
 * (+1 cumul par action, DGT subis −75 %), puis contre 40 % sur tous + 4 × 30 %, +20 % par cumul.
 * Fondation : par Fléau consommé (4 max), 4 × 45 % ; à 4 Fléaux, +450 % réparti entre tous
 * (E2 : 1 tour supplémentaire, E6 : DGT réels +36 %). Fin : VIT +15 % à tous pendant 1 tour.
 * Incertain : le jeu ne documente pas le découpage exact ; on suit la description de Prydwen.
 */
function phFlammes(s, a, n) {
  a.flammes = Math.min(E(a, 6) ? 999 : 15, (a.flammes || 0) + n);
}
/**
 * Compétence de Phaénon sur les ennemis sous Noblesse (Cérydra) : MCommon_Windfury relance la capacité ENTIÈRE après la première, et la Noblesse
 * (DGT CRIT, PÉN de RÉS) ne tombe qu'après les deux. Avant la 1.170.0, seule la première des 17 frappes de la Fondation était rejouée et les autres
 * perdaient la Noblesse.
 */
function phCompetence(s, a, jouer) {
  const ce = s.g.deco === a.name && s.g.noblesse ? s.get("cerydra") : null;
  jouer();
  if (!ce) return;
  const avant = s.cerCopie;
  s.cerCopie = true;
  if (a.alive && !(s.enc && s.enc.finie)) jouer();
  s.cerCopie = avant;
  ce.charge -= 6;
  s.g.noblesse = ce.charge >= 6;
}
function phFondation(s, a) {
  const n = Math.min(4, a.fleaux); // copie : Fléaux restants (Skill22_Energy), éventuellement aucun
  if (n <= 0) return;
  a.fleaux -= n;
  const p0 = s.pool;
  const alea = () => (s.enc ? s.choice(s.enc.vivants()) || "boss" : s.choice(["boss", "L", "R"])); // cible aléatoire parmi tous les ennemis
  for (let i = 0; i < 4 * n; i++) s.hit(a, a.atk * PJ(a, "comp-fondation.mult", nv(a, 0.45, "BPSkill")), "phys", [[alea(), 1, 3]], { kind: "skill", attack: i === 0 });
  if (n === 4) s.hit(a, (a.atk * PJ(a, "comp-fondation.mult2", nv(a, 4.5, "BPSkill"))) / 3, "phys", AOE(20), { kind: "skill", attack: false, reparti: true }); // part répartie : robustesse 20 par ennemi (AvatarSkillConfig 140811 ShowStanceList [10
  if (E(a, 6)) s.pool -= 0.36 * (p0 - s.pool);
  if (n === 4 && E(a, 2)) a.toursKh -= 1; // E2 : 1 tour supplémentaire
}
function phUlt(s, a, free = false) {
  if (a.khaslana || !(free || a.flammes >= 12)) return;
  // Cérydra, trace « Vidi » (MAvatar_Cerydra_00_PointB2) : +1 charge au premier ultime du décoré, une fois par combat, si la limite n'est pas atteinte.
  // Cyrène, Ode au Porte-Monde : DGT CRIT +12 % par Flamme divine au-delà de 12 (72 % max).
  a.cdOde = a.odePorteMonde ? Math.min(0.72, 0.12 * Math.max(0, a.flammes - 12)) : 0;
  a.cd += a.cdOde;
  if (a.flammes >= 12) a.flammes -= 12;
  a.khaslana = true;
  a.fleaux = Math.min(7, 4 + (a.fleauxAvant || 0)); // Fléaux de la technique conservés (7 max)
  a.fleauxAvant = 0;
  a.toursKh = 0;
  a.atkKh = PJ(a, "khaslana-talent.atq", nv(a, 0.8, "Talent")) * a.batk;
  a.atk += a.atkKh;
  a.pvKh = PJ(a, "khaslana-talent.pv", nv(a, 2.7, "Talent")) * (a.hpBase || 1435.9);
  a.max += a.pvKh;
  a.hp += a.pvKh;
  s.g.tombeau = true;
  if (E(a, 1)) a.buffs.phE1 = 3;
  for (const x of s.allies) if (x !== a) x.parti = true;
  // La transformation dure « un tour » à 60 % de la VIT de base (E1 : 66 %) : le jeu crée 8 événements
  // (BattleEvent 11408, VIT = ratio × BaseSpeed) avec un retard initial BE_Index / 7 (Avatar_Phainon_00_Skill03_BattleEvent,
  // SetActionDelay) : le 1er immédiat, le 8e au bout d'un tour entier → 7 intervalles.
  const c = new U({ name: "comptekh", elem: "phys", hp: 1, spd: 7 * (E(a, 1) ? Math.min(0.84, 0.66 + 0.015 * ((s.enc && s.enc.morts) || 0)) : PJ(a, "ult.vitesse", nv(a, 0.6, "Ultra"))) * a.vitBase, energy: null, owner: a });
  c.av = 0; // le premier tour supplémentaire est immédiat
  s.compteKh = c;
  s.extra.push(c);
  // Barre d'action gelée pendant la transformation (MAvatar_Phainon_00_Ultra_ActionBarManager : LockActionDelayChange),
  // remise à zéro seulement s'il se transforme pendant son propre tour (ResetActionDelay si CurrentTurnOwner) ;
  // transformé pendant le tour d'un allié (Sunday…), il retrouve à la fin le retard qu'il avait.
  a.avGele = a.ultHorsTour ? Math.max(0, a.av) : null;
  a.av = 99999; // pas de tour normal pendant la transformation
  mom(s, a);
  s.say(`Phaénon : Khaslana, Tombeau de fer${a.avGele != null ? ` (hors de son tour, barre gelée à ${Math.round(a.avGele)} AV)` : ""}`);
}
function phFin(s, a, restants = 0) {
  if (!a.khaslana) return;
  const m = PJ(a, "ult.mult", nv(a, 9.6, "Ultra")) * (1 - 0.125 * restants);
  s.hit(a, (a.atk * m) / 3, "phys", AOE(20), { kind: "ult", reparti: true }); // robustesse 20 par ennemi (Avatar_Phainon_00_Skill31 : Stance_All ; AvatarSkillConfig 140803 ShowStanceList [0,60,0])
  a.khaslana = false;
  if (a.cdOde) {
    a.cd -= a.cdOde;
    a.cdOde = 0;
  }
  a.atk -= a.atkKh;
  a.max -= a.pvKh;
  a.hp = Math.min(a.hp, a.max);
  s.g.tombeau = false;
  s.g.calcin = 0;
  const c = s.compteKh;
  if (c) {
    c.alive = false;
    s.extra.splice(s.extra.indexOf(c), 1);
  }
  s.compteKh = null;
  for (const x of s.allies) {
    x.parti = !!(s.enc && s.enc.glut && s.enc.glut.glut.jeu && s.enc.glut.glut.jeu.cible === x);
  }
  if (T(a, 1)) phFlammes(s, a, 3);
  if (T(a, 3) && (a.aura || 0) < 2) {
    a.aura += 1;
    a.atk += 0.5 * a.batk;
  }
  a.av = a.avGele != null ? a.avGele : 10000 / a.spd;
  a.avGele = null;
  // MAvatar_Phainon_00_UltraEnd_Property (MReference_SpeedRatioUp, LifeTime 1) : VIT +15 % de la VIT de base de toute l'équipe,
  // Phaénon compris, jusqu'à la fin du prochain tour de chacun.
  for (const x of s.allies) {
    if (!x.alive || x.buffs.phVit) continue;
    x.phVitV = 0.15 * x.vitBase;
    changerVit(x, x.phVitV);
    x.buffs.phVit = 1;
  }
  s.say(`Khaslana : frappe finale (${8 - restants}/8 tours), fin de la transformation`);
}
function phCalcinContre(s, a) {
  const k = 1 + 0.2 * s.g.calcin;
  s.hit(a, a.atk * PJ(a, "comp-calamite.mult", nv(a, 0.4, "BPSkill")) * k, "phys", AOE(5), { kind: "skill", contre: true }); // robustesse 5 par ennemi (AvatarSkillConfig 140809 ShowStanceList [30,15,0] : Stance_All 15)
  for (let i = 0; i < 4; i++) s.hit(a, a.atk * PJ(a, "comp-calamite.mult2", nv(a, 0.3, "BPSkill")) * k, "phys", [[s.enc ? s.choice(s.enc.vivants()) || "boss" : cibleAlea(s), 1, 5]], { kind: "skill", attack: false });
  s.g.calcin = 0;
}
function khaslanaTour(s, a) {
  a.toursKh += 1;
  if (s.g.calcin > 0) phCalcinContre(s, a);
  if (a.toursKh >= 8) return phFin(s, a, 0);
  if (a.fleaux >= 4) {
    phCompetence(s, a, () => phFondation(s, a)); // Fondation : Jugement de la mort stellaire
  } else if (a.hp >= 0.1 * a.max) {
    // IA d'auto-combat du jeu (Config/ConfigAI/ComplexSkillAIGlobalGroup/Avatar/Avatar_Phainon_00_ComplexSkillAI) :
    // Fondation (Skill22) +1000 dès 4 Fléaux (Skill22_Energy ≥ 3,5) ; Calamité (Skill21) +100 à 3 ennemis ou plus,
    // à égalité avec l'ATQ renforcée (Skill11) sinon, et quasi exclue sous 10 % de PV. À égalité, l'auto-combat
    // lance la Calamité, même sur un boss en Rupture (observé par le joueur, 2026-12-16) : on fait pareil.
    // Calamité : Décret calcinâme — Fléaux = nombre d'ennemis, tous les ennemis agissent tout de suite
    // (+1 Calcinâme par ennemi qui agit), puis contre.
    if (s.g.deco === a.name && s.get("cerydra")) { // Skill21 est une compétence (SkillType Skill) sur soi : 1 charge et 5 d'énergie pour Cérydra, sans Coup de main
      const ce = s.get("cerydra");
      cerCharge(s, ce, 1);
      if (T(ce, 3)) s.gain(ce, PJ(ce, "talent.energie", 5));
    }
    if (s.enc) {
      const ennemis = s.enc.vivants();
      a.fleaux = Math.min(7, a.fleaux + ennemis.length);
      s.g.calcin = 1 + (E(a, 4) ? 4 : 0);
      const CAP = s.enc.cfg.capacites || {};
      for (const e of ennemis) {
        if (!e.alive || !a.khaslana) continue;
        tourEnnemi(s, e, CAP); // +1 Calcinâme par action de l'ennemi (voir la boucle des actions de tourEnnemi)
        if (e.alive) e.av = ((e.retardAction || 1) * 10000) / e.spd;
      }
      if (a.khaslana) phCalcinContre(s, a);
      if (a.khaslana) s.heal(a, a.max * 0.2);
      return;
    }
    a.fleaux += 3;
    s.g.calcin = 1 + (E(a, 4) ? 4 : 0);
    s.bossTurn();
    s.boss.av = 10000 / s.boss.spd;
    s.g.calcin += 1;
    s.armTurn();
    s.armu.av = 10000 / s.armu.spd;
    s.g.calcin += 2; // deux bras
    if (a.khaslana) phCalcinContre(s, a);
  } else {
    a.fleaux += 2;
    const m = PJ(a, "atq-renforcee.mult", nv(a, 2.5, "Normal"));
    const m2 = PJ(a, "atq-renforcee.mult2", nv(a, 0.75, "Normal"));
    s.hit(a, a.atk * m, "phys", [["boss", 1, 30], ["L", m2 / m, 20], ["R", m2 / m, 20]], { kind: "basic" }); // robustesse 30 / 20 (AvatarSkillConfig 140808 ShowStanceList [90,0,60])
  }
  if (a.khaslana) s.heal(a, a.max * 0.2);
}
KITS.phainon = {
  make: (s, st) => {
    const u = unit("phainon", "phys", st, { energy: null, aura: 1 });
    u.flammes = (E(u, 6) ? 6 : 0) + (T(u, 1) ? 1 : 0); // trace « Marche vers l'apocalypse » : 1 Flamme divine au départ
    if (T(u, 3)) u.atk += 0.5 * u.batk; // trace « Aura héroïque » (entrée en combat)
    u.hpBase = Number.isFinite(st.bhp) ? st.bhp : 1435.9;
    return u;
  },
  ult: phUlt,
  turn(s, a) {
    phUlt(s, a);
    if (a.khaslana) return;
    if (s.peutPC()) {
      s.depensePC();
      phCompetence(s, a, () => {
        phFlammes(s, a, PJ(a, "comp.flammes", 2));
        const m = PJ(a, "comp.mult", nv(a, 3, "BPSkill"));
        const m2 = PJ(a, "comp.mult2", nv(a, 1.2, "BPSkill"));
        s.hit(a, a.atk * m, "phys", [["boss", 1, 20], ["L", m2 / m, 10], ["R", m2 / m, 10]], { kind: "skill" });
      });
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      a.lastBasic = true;
    }
    phUlt(s, a);
  },
};
KITS.comptekh = {
  make: () => null,
  ult: () => {},
  turn(s, c) {
    if (c.owner.khaslana) khaslanaTour(s, c.owner);
  },
};


/* --- Fu Xuan ---
 * Compétence : Matrice de prémonition 3 tours — 65 % des DGT subis par les coéquipiers lui sont
 * transférés (avant boucliers) ; Connaissance : PV max +6 % de ses PV max, CRIT +12 % (E1 : DGT
 * CRIT +30 %) ; +20 énergie si la Matrice est déjà active (trace). Ultime : 100 % PV max sur
 * tous, +1 charge de soin (2 max), soigne les autres de 5 % PV max + 133 (trace). Talent :
 * DGT subis −18 % pour toute l'équipe ; à ≤ 50 % PV, récupère 90 % des PV manquants (1 charge).
 * E4 : +5 énergie quand un allié sous Matrice est attaqué. E6 : l'ultime ajoute 200 % des PV
 * perdus par l'équipe (plafond 120 % de ses PV max).
 */
function fxConnaissance(s, f, on) {
  const gainPV = PJ(f, "comp.valeur", nv(f, 0.06, "BPSkill")) * (f.max - (f.connaissance || 0)); // 6 % de ses PV max d'avant l'effet (f.max change pendant la boucle)
  for (const x of s.allies) {
    // texte du jeu : Connaissance s'applique aussi à Fu Xuan (elle bénéficie de sa propre compétence)
    if (on && !x.connaissance) {
      x.connaissance = gainPV;
      x.max += x.connaissance;
      x.cr += PJ(f, "comp.mult", nv(f, 0.12, "BPSkill"));
      if (E(f, 1)) x.cd += PJ(f, "e1.valeur", 0.3);
    } else if (!on && x.connaissance) {
      x.max -= x.connaissance;
      x.hp = Math.min(x.hp, x.max);
      x.connaissance = 0;
      x.cr -= PJ(f, "comp.mult", nv(f, 0.12, "BPSkill"));
      if (E(f, 1)) x.cd -= PJ(f, "e1.valeur", 0.3);
    }
  }
}
function fuxuanUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    const e6 = E(a, 6) ? Math.min(PJ(a, "e6.valeur2", 1.2) * a.max, PJ(a, "e6.valeur", 2) * (s.pvPerdus || 0)) : 0;
    s.hit(a, a.max * PJ(a, "ult.mult", nv(a, 1, "Ultra")) + e6, "quantum", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult" });
    s.pvPerdus = 0; // texte du jeu : le total est réinitialisé après l'ultime
    a.soins = Math.min(2, a.soins + 1);
    if (T(a, 2)) for (const x of s.allies) if (x !== a) s.heal(x, a.max * PJ(a, "a4.valeur", 0.05) + PJ(a, "a4.valeur2", 133)); // trace « Dunjia et la métaphysique »
    s.cibler(a, s.allies.filter((x) => x !== a), true);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.fuxuan = {
  make: (s, st) => unit("fuxuan", "quantum", st, { energy: 67, ecost: 135, soins: 1 }),
  ult: fuxuanUlt,
  turn(s, a) {
    fuxuanUlt(s, a);
    if (s.g.matrice > 0) s.g.matrice -= 1;
    if (s.g.matrice <= 0) fxConnaissance(s, a, false);
    if (s.g.matrice <= 1 && s.peutPC(1)) {
      s.depensePC();
      if (s.g.matrice > 0 && T(a, 1)) s.gain(a, PJ(a, "a2.energie", 20)); // trace « Taiyi et le macrocospique »
      s.g.matrice = PJ(a, "comp.duree", 3);
      s.g.fxCtrlVu = false; // A6 : déclenchements réinitialisés à chaque activation de la Matrice
      fxConnaissance(s, a, true);
      s.cibler(a, s.allies);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "quantum", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Hanya ---
 * Compétence : 240 % ATQ + Fardeau sur la cible : toutes les 2 ATQ normales / compétences /
 * ultimes alliées sur elle → +1 PC (2 fois, puis Fardeau dissipé), +2 énergie à Hanya, ATQ +10 %
 * 1 tour à l'allié (traces). Talent : DGT +30 % 2 tours après avoir frappé une cible sous Fardeau
 * (E6 : +10 %). Ultime : un allié gagne VIT +20 % de la VIT de Hanya et ATQ +60 % 2 tours (E4 : 3).
 * E2 : VIT +20 % 1 tour après la compétence.
 */
function hanyaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    const t = sundayTarget(s, a);
    if (t.hanyaVit) changerVit(t, -t.hanyaVit);
    t.hanyaVit = PJ(a, "ult.mult", nv(a, 0.2, "Ultra")) * a.spd;
    changerVit(t, t.hanyaVit);
    t.buffs.hanyaUlt = PJ(a, "ult.duree", 2) + (E(a, 4) ? 1 : 0);
    s.cibler(a, [t]);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.hanya = {
  make: (s, st) => unit("hanya", "phys", st, { energy: 70, ecost: 140 }),
  ult: hanyaUlt,
  turn(s, a) {
    for (const x of s.allies) if (x.hanyaVit && !((x.buffs.hanyaUlt || 0) > 0)) {
      changerVit(x, -x.hanyaVit);
      x.hanyaVit = 0;
    }
    if (a.e2Vit) {
      changerVit(a, -a.e2Vit);
      a.e2Vit = 0;
    }
    hanyaUlt(s, a);
    if (!(s.g.fardeau > 0) && s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2.4, "BPSkill")), "phys", [["boss", 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill" });
      s.g.fardeau = PJ(a, "comp.cumuls", 2);
      s.g.fardeauCoups = 0;
      s.gain(a, PJ(a, "comp.energie", 30));
      if (E(a, 2)) {
        a.e2Vit = PJ(a, "e2.valeur", 0.2) * a.vitBase;
        changerVit(a, a.e2Vit);
      }
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Bailu ---
 * Compétence : soin 11,7 % de ses PV max + 312 au plus bas, puis 2 soins aléatoires (−15 % à
 * chaque fois). Ultime : 13,5 % + 360 à tous + Revigoration (2 tours) : un allié touché récupère
 * 5,4 % + 144 (3 fois avec la trace), DGT subis −10 %. Soin au-delà des PV max → PV max +10 %
 * 2 tours (approché : non modélisé). Talent « coup fatal » sans objet (personne ne tombe).
 * E1 +8 énergie si PV pleins à la fin de Revigoration ; E2 soins +15 % 2 tours après l'ultime ;
 * E4 soin de compétence → DGT +10 % 2 tours (3 cumuls).
 */
function bailuSoin(s, a, x, k, plat, f = 1) {
  const montant = (a.max * k + plat) * f * (1 + a.healB + ((a.buffs.bailuE2 || 0) > 0 ? PJ(a, "e2.valeur", 0.15) : 0));
  // Trace « Analectes du Qihuang » : soin au-delà des PV max → PV max +10 % 2 tours.
  if (T(a, 1) && montant > x.max - x.hp && !x.bailuMax) {
    x.bailuMax = 0.1 * x.max;
    x.max += x.bailuMax;
    x.buffs.bailuMax = 2;
  } else if (T(a, 1) && montant > x.max - x.hp) x.buffs.bailuMax = 2;
  s.heal(x, montant);
  s.cibler(a, [x], true);
}
function bailuUlt(s, a, free = false) {
  if (free || (a.energy >= a.ecost && !ultSoinRetenu(s, a))) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    for (const x of s.allies) {
      bailuSoin(s, a, x, PJ(a, "ult.valeur", nv(a, 0.135, "Ultra")), PJ(a, "ult.valeur2", nv(a, 360, "Ultra")));
      x.revig = x.revig > 0 ? Math.min(PJ(a, "ult.duree", 2), x.revig + 1) : PJ(a, "ult.duree", 2); // texte du jeu (AvatarSkillConfig 121103) : +1 tour pour qui a déjà Revigoration, 2 tours max
      x.revigN = T(a, 2) ? 3 : 2; // trace « Ichor vidyadharien » : 1 déclenchement de plus
    }
    if (E(a, 2)) a.buffs.bailuE2 = 2;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.bailu = {
  make: (s, st) => unit("bailu", "light", st, { energy: 50, ecost: 100 }),
  ult: bailuUlt,
  turn(s, a) {
    for (const x of s.allies) if (x.revig > 0) {
      x.revig -= 1;
      if (x.revig === 0 && E(a, 1) && x.hp >= x.max) s.gain(x, PJ(a, "e1.energie", 8));
    }
    bailuUlt(s, a);
    const excedent = soinExcedent(s);
    const low = excedent || plusBas(s);
    if ((excedent || (low.hp - low.over) / low.max < 0.6 || low.over > 0) && (excedent || s.peutPC(reserveSoin(low)))) {
      s.depensePC();
      let f = 1;
      const soignes = [low];
      bailuSoin(s, a, low, PJ(a, "comp.valeur", nv(a, 0.117, "BPSkill")), PJ(a, "comp.valeur2", nv(a, 312, "BPSkill")), f);
      for (let i = 0; i < 2; i++) {
        f *= PJ(a, "comp.decroissance", 0.85);
        const x = s.choice(s.allies);
        soignes.push(x);
        bailuSoin(s, a, x, PJ(a, "comp.valeur", nv(a, 0.117, "BPSkill")), PJ(a, "comp.valeur2", nv(a, 312, "BPSkill")), f);
      }
      if (E(a, 4)) {
        // texte du jeu : chaque soin de la compétence → DGT du bénéficiaire +10 % 2 tours, 3 cumuls au plus
        for (const x of soignes) {
          x.bailuE4 = Math.min(PJ(a, "e4.cumuls", 3), (x.buffs.bailuE4 > 0 ? x.bailuE4 || 0 : 0) + 1);
          x.buffs.bailuE4 = 2;
        }
      }
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Gepard ---
 * Ultime : bouclier à tous 45 % DÉF + 600, 3 tours. Trace : ATQ +35 % de sa DÉF. Compétence :
 * 200 % ATQ, 65 % de chances de base de geler 1 tour (E1 : +35 %) ; un ennemi gelé ne joue pas
 * et subit 60 % ATQ de glace au début de son tour. Hypothèse : RÉS aux effets du boss 40 %.
 * Aggro de base 150 (Préservation) ; talent « coup fatal » sans objet ici.
 */
const RES_EFFETS_BOSS = 0.4;
function gepardUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    const bouclier = a.df * PJ(a, "ult.valeur", nv(a, 0.45, "Ultra")) + PJ(a, "ult.valeur2", nv(a, 600, "Ultra"));
    for (const x of s.allies) {
      x.shield = Math.max(x.shield || 0, bouclier);
      x.shGep = bouclier; // texte du jeu : le bouclier dure 3 tours (retiré dans lcFinTour)
      x.shFin = (x.toursJoues || 0) + PJ(a, "ult.duree", 3);
    }
    s.cibler(a, s.allies, true);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.gepard = {
  make: (s, st) => {
    const u = unit("gepard", "ice", st, { energy: 50, ecost: 100 });
    if (T(u, 3)) u.atk += PJ(u, "a6.valeur", 0.35) * u.df; // trace « Esprit combatif »
    return u;
  },
  ult: gepardUlt,
  turn(s, a) {
    gepardUlt(s, a);
    if (s.peutPC(1)) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2, "BPSkill")), "ice", [["boss", 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill" });
      const ch = (PJ(a, "comp.chance", nv(a, 0.65, "BPSkill")) + (E(a, 1) ? PJ(a, "e1.valeur", 0.35) : 0)) * (1 + (a.ehr || 0)) * (1 - resEffetsDe(s, "boss"));
      if (s.rand() < ch) s.g.gel = { src: a, mult: PJ(a, "comp.valeur", nv(a, 0.6, "BPSkill")) };
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};


/* --- Luka ---
 * Soif de combat : 1 au départ, +1 par ATQ normale ou compétence (4 max), +3 énergie par cumul
 * (trace). À 2 cumuls, l'ATQ normale devient « Poing destructeur d'étoiles » (consomme 2) :
 * 3 × 20 % (chacun 50 % de chances d'un coup de plus) puis 80 % ; sur une cible qui saigne,
 * le Saignement inflige aussitôt 85 % de ses DGT. Compétence : 120 % + Saignement 3 tours
 * (24 % des PV max, plafonné à 338 % de l'ATQ de Luka : le plafond s'applique au boss).
 * Ultime : +2 cumuls, DGT subis +20 % 3 tours sur la cible, 330 %. E1 DGT +15 % contre une cible
 * qui saigne ; E2 +1 cumul si la cible est faible au physique ; E4 ATQ +5 % par cumul ; E6 +8 %.
 */
function lukaSoif(s, a, n) {
  const avant = a.soif;
  a.soif = Math.min(4, a.soif + n);
  if (T(a, 2)) s.gain(a, PJ(a, "a4.energie", 3) * (a.soif - avant)); // trace « Freinage cyclique »
}
function lukaSaigne(s) {
  return Boolean(s.dots["saign:luka"]);
}
function lukaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    lukaSoif(s, a, PJ(a, "ult.cumuls", 2));
    s.g.lukaVuln = PJ(a, "ult.duree", 3);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 3.3, "Ultra")), "phys", [["boss", 1, 30]], { kind: "ult" });
    reveAcheron(s); // DGT subis augmentés
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.luka = {
  make: (s, st) => unit("luka", "phys", st, { energy: 65, ecost: 130, soif: 1 }),
  ult: lukaUlt,
  turn(s, a) {
    if (!s.enc && s.g.lukaVuln > 0) s.g.lukaVuln -= 1;
    if (E(a, 1) && lukaSaigne(s)) a.buffs.lukaE1 = 2;
    lukaUlt(s, a);
    if (a.soif >= 2) {
      a.soif -= 2;
      let coups = 3;
      if (T(a, 3)) for (let i = 0; i < 3; i++) if (s.rand() < PJ(a, "a6.chance", 0.5)) coups += 1; // trace « Soif de combat écrasante »
      for (let i = 0; i < coups; i++) s.hit(a, a.atk * PJ(a, "atq-renforcee.mult", nv(a, 0.2, "Normal")), "phys", [["boss", 1, i === 0 ? PJ(a, "atq-renforcee.robustesse", 4) : i < 3 ? PJ(a, "atq-renforcee.robustesse2", 3) : 0]], { kind: "basic", attack: i === 0 }); // robustesse 4 / 3 / 3 puis 10 = 20 (Avatar_Luka_Skill11 : Stance_One × 0,2 / 0,15 / 0,15 / 0,5 ; coups de l'A6 sans robustesse)
      s.hit(a, a.atk * PJ(a, "atq-renforcee.mult2", nv(a, 0.8, "Normal")), "phys", [["boss", 1, PJ(a, "atq-renforcee.robustesse3", 10)]], { kind: "basic", attack: false });
      const d = s.dots["saign:luka"];
      if (d) s.dotFrappe(d, PJ(a, "atq-renforcee.valeur", nv(a, 0.85, "Talent")) + (E(a, 6) ? PJ(a, "e6.valeur", 0.08) * coups : 0)); // E6, texte du jeu : +8 % des DGT initiaux du Saignement par Direct du droit
      s.gagnePC();
      s.gain(a, PJ(a, "atq-renforcee.energie", 20));
      a.lastBasic = true;
    } else if (!lukaSaigne(s) && s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.2, "BPSkill")), "phys", [["boss", 1, 20]], { kind: "skill" });
      s.poserDot("saign:luka", { src: a, elem: "phys", mult: PJ(a, "comp.valeur", nv(a, 3.38, "BPSkill")), tours: PJ(a, "comp.duree", 3), cible: "boss" });
      lukaSoif(s, a, 1 + (E(a, 2) && s.hasWeak("boss", "phys") ? PJ(a, "e2.cumuls", 1) : 0));
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, 10]], { kind: "basic" });
      lukaSoif(s, a, 1);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Hook ---
 * Compétence : 240 % + Brûlure 2 tours (65 % ATQ ; E2 : 3 tours) ; après l'ultime, renforcée :
 * 280 % + 80 % aux adjacents (E1 : +20 %). Ultime : 400 %, puis action avancée de 20 % et +5
 * énergie (trace). Talent : en frappant une cible qui brûle, +100 % ATQ de feu, +5 énergie,
 * soin de 5 % PV max (E4 : Brûlure aux adjacents). E6 : DGT +20 % contre une cible qui brûle.
 */
function hookBrule(s, a, cibles) {
  for (const c of cibles) s.poserDot(cleDot("brul:hook", c), { src: a, elem: "fire", mult: PJ(a, "comp.valeur", nv(a, 0.65, "BPSkill")), tours: E(a, 2) ? 3 : PJ(a, "comp.duree", 2), cible: c, bonus: E(a, 6) ? PJ(a, "e6.valeur", 0.2) : 0 }); // E6 : DGT de Hook +20 % sur les ennemis qui brûlent (aussi le DoT)
}
function hookTalent(s, a, c) {
  if (!s.dots[cleDot("brul:hook", c)]) return;
  s.hit(a, a.atk * PJ(a, "talent.mult", nv(a, 1, "Talent")), "fire", [[c, 1, 0]], { kind: "other", attack: false, dmg_bonus: E(a, 6) ? PJ(a, "e6.valeur", 0.2) : 0 });
  s.gain(a, PJ(a, "talent.energie", 5));
  if (T(a, 1)) s.heal(a, a.max * PJ(a, "a2.valeur", 0.05)); // trace « Innocence »
  if (E(a, 4)) hookBrule(s, a, tousEnnemis(s).filter((x) => x !== c));
}
function hookUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    hookTalent(s, a, "boss");
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 4, "Ultra")), "fire", [["boss", 1, PJ(a, "ult.robustesse", 30)]], { kind: "ult", dmg_bonus: E(a, 6) && s.dots["brul:hook:boss"] ? PJ(a, "e6.valeur", 0.2) : 0 });
    a.renf = true;
    if (T(a, 3)) {
      fwd(s, a, PJ(a, "a6.avance", 0.2)); // trace « Jouer avec le feu »
      s.gain(a, PJ(a, "a6.energie", 5));
    }
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.hook = {
  make: (s, st) => unit("hook", "fire", st, { energy: 60, ecost: 120 }),
  ult: hookUlt,
  turn(s, a) {
    hookUlt(s, a);
    const e6 = E(a, 6) && s.dots["brul:hook:boss"] ? PJ(a, "e6.valeur", 0.2) : 0;
    if (s.peutPC()) {
      s.depensePC();
      hookTalent(s, a, "boss");
      if (a.renf) {
        a.renf = false;
        const m = PJ(a, "comp-renforcee.mult", nv(a, 2.8, "BPSkill"));
        s.hit(a, a.atk * m, "fire", [["boss", 1, PJ(a, "comp-renforcee.robustesse", 20)], ["L", PJ(a, "comp-renforcee.mult2", nv(a, 0.8, "BPSkill")) / m, 10], ["R", PJ(a, "comp-renforcee.mult2", nv(a, 0.8, "BPSkill")) / m, 10]], { kind: "skill", dmg_bonus: e6 + (E(a, 1) ? PJ(a, "e1.valeur", 0.2) : 0) });
        hookBrule(s, a, ["boss"]); // texte du jeu : Brûlure sur la cible ; les adjacents viennent du talent (E4)
      } else {
        s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2.4, "BPSkill")), "fire", [["boss", 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill", dmg_bonus: e6 });
        hookBrule(s, a, ["boss"]);
      }
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      hookTalent(s, a, "boss");
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", dmg_bonus: e6 });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Natasha ---
 * Compétence : soin 10,5 % de ses PV max + 280, puis 7,2 % + 192 au début de chaque tour de
 * l'allié pendant 3 tours (2 + 1 de trace). Ultime : 13,8 % + 368 à tous. Talent : soins +50 %
 * sur un allié à ≤ 30 % PV. Trace : soins +10 %. E1 : à ≤ 30 % PV après une attaque, se soigne de
 * 15 % + 400 (1 fois) ; E2 : ultime → soin continu 6 % + 160 pour les alliés à ≤ 30 % PV, 1 tour ;
 * E4 : +5 énergie quand elle est attaquée ; E6 : ATQ normale +40 % de ses PV max.
 */
function natSoin(s, a, x, k, plat) {
  const bas = (x.hp - x.over) / x.max <= 0.3 ? 1 + PJ(a, "talent.valeur", nv(a, 0.5, "Talent")) : 1; // texte du jeu : +50 % de soin (55 % au niveau 12, E5)
  s.heal(x, (a.max * k + plat) * bas * (1 + a.healB + (T(a, 2) ? PJ(a, "a4.valeur", 0.1) : 0))); // trace « Guérisseuse »
  s.cibler(a, [x], true);
}
function natUlt(s, a, free = false) {
  if (free || (a.energy >= a.ecost && !ultSoinRetenu(s, a))) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    for (const x of s.allies) {
      if (E(a, 2) && (x.hp - x.over) / x.max <= 0.3) x.hot = { src: a, k: PJ(a, "e2.valeur", 0.06), plat: PJ(a, "e2.valeur2", 160), tours: PJ(a, "e2.duree", 1) };
      natSoin(s, a, x, PJ(a, "ult.valeur", nv(a, 0.138, "Ultra")), PJ(a, "ult.valeur2", nv(a, 368, "Ultra")));
    }
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.natasha = {
  make: (s, st) => unit("natasha", "phys", st, { energy: 45, ecost: 90 }),
  ult: natUlt,
  turn(s, a) {
    natUlt(s, a);
    const excedent = soinExcedent(s);
    const low = excedent || plusBas(s);
    if ((excedent || (low.hp - low.over) / low.max < 0.6 || low.over > 0) && (excedent || s.peutPC(reserveSoin(low)))) {
      s.depensePC();
      natSoin(s, a, low, PJ(a, "comp.valeur", nv(a, 0.105, "BPSkill")), PJ(a, "comp.valeur2", nv(a, 280, "BPSkill")));
      if (T(a, 1)) s.dissiper(low); // « Apaisement »
      low.hot = { src: a, k: PJ(a, "comp.mult", nv(a, 0.072, "BPSkill")), plat: PJ(a, "comp.mult2", nv(a, 192, "BPSkill")), tours: T(a, 3) ? PJ(a, "a6.duree", 3) : 2 }; // trace « Convalescence »
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")) + (E(a, 6) ? PJ(a, "e6.valeur", 0.4) * a.max : 0), "phys", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};


/* --- Kits des 4★ de DGT sur la durée et de soutien (Guinaifen, Sampo, Serval, Asta, Tingyun,
 * Lynx). Chances d'application : base × (1 + chances d'app.) × (1 − RÉS aux effets du boss),
 * RÉS du boss supposée à 40 % (cf. RES_EFFETS_BOSS). */
/** Résistance propre de l'ennemi à un type d'état (MonsterConfig.DebuffResist) : 1 = insensible. */
const MARQUES_ETAT = { ice: ["STAT_CTRL", "STAT_CTRL_Frozen"], quantum: ["STAT_CTRL", "STAT_Entangle"], imag: ["STAT_CTRL", "STAT_Confine"], fire: ["STAT_DOT_Burn"], wind: ["STAT_DOT_Poison"], light: ["STAT_DOT_Electric"], phys: [] };
export function passeEtat(e, elem) {
  const r = (e && e.d && e.d.resControle) || {};
  return (MARQUES_ETAT[elem] || []).reduce((p, m) => p * (1 - Math.min(1, r[m] || 0)), 1);
}
/** État posé par une Rupture (GlobalTaskListTemplate StanceBreak_*) : 150 % de chances de base. L'état manqué ne retarde pas : le retard est dans le modificateur. */
function etatRupturePose(s, par, e, elem, cible) {
  return s.rand() < 1.5 * (1 + (par.ehr || 0)) * (1 - resEffetsDe(s, cible)) * passeEtat(e, elem);
}
function appliqueSi(s, src, base, cible = "boss") {
  const pose = s.rand() < Math.min(1, base * (1 + (src.ehr || 0)) * (1 - resEffetsDe(s, cible)));
  // Achéron, MAvatar_Acheron_00_OnListenDeBuffAdd : tout statut « Debuff » posé sur un ennemi pendant une capacité, quel qu'en soit l'auteur.
  if (pose && s.acteur) reveAcheron(s);
  return pose;
}
/** RÉS aux effets réelle de la cible (données du jeu) en mode rencontre ; 40 % pour le boss du modèle simple. */
function resEffetsDe(s, cible = "boss") {
  const e = s.enc && s.enc.slot ? s.enc.slot(cible) || s.enc.slot("boss") : null;
  const swE2 = s.get("silverwolf"); // Louve d'argent E2, texte du jeu : un ennemi qui entre en combat perd 20 % de RÉS aux effets
  const e1 = (swE2 && E(swE2, 2) ? PJ(swE2, "e2.valeur", 0.2) : 0) + (s.g.guinaiE1 > 0 ? PJ(s.get("guinaifen"), "e1.valeur", 0.1) : 0) + (s.g.epiphanie > 0 && E(s.get("blackswan"), 4) ? (s.get("blackswan").renforce ? 0.2 : 0.1) : 0); // E4 de Cygne noir : −20 % en version renforcée (AvatarRankConfigLD 1130704 Param [0.2, 8]), −10 % d'origine; // Guinaifen E1 : −10 % ; Cygne noir E4 (texte du jeu) : −10 % sous Épiphanie
  return e ? Math.max(0, (e.resEff || 0) - e1) : Math.max(0, RES_EFFETS_BOSS - e1);
}

/* Guinaifen — compétence 120 % + 40 % adjacents, Brûlure 218 % ATQ 2 tours sur les cibles
 * touchées (E2 : +40 % si déjà brûlée) ; ultime 120 % sur tous, les Brûlures explosent à 92 % ;
 * talent : chaque tic de Brûlure applique Baiser enflammé (DGT subis +7 %, 3 cumuls, E6 : 4) ;
 * traces : ATQ normale 80 % de Brûlure, départ avancé de 25 %, +20 % DGT contre une cible qui
 * brûle. E4 : +2 énergie par tic. */
function guinaiBrule(s, a, cibles) {
  for (const c of cibles) {
    const deja = Boolean(s.dots[cleDot("brul:guinai", c)]);
    s.poserDot(cleDot("brul:guinai", c), { src: a, elem: "fire", /* 218,208 % (AvatarSkillConfig 121002 Param[3]) */ mult: PJ(a, "dot.mult", nv(a, 2.18208, "BPSkill")) + (E(a, 2) && deja ? PJ(a, "e2.valeur", 0.4) : 0), tours: PJ(a, "dot.duree", 2), cible: c, guinai: true });
  }
}
function guinaiUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.2, "Ultra")), "fire", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult", dmg_bonus: T(a, 3) && s.dots["brul:guinai:boss"] ? PJ(a, "a6.valeur", 0.2) : 0 });
    for (const d of Object.values(s.dots)) if (d.guinai) s.dotFrappe(d, PJ(a, "ult.valeur", nv(a, 0.92, "Ultra")));
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.guinaifen = {
  make: (s, st) => {
    const u = unit("guinaifen", "fire", st, { energy: 60, ecost: 120 });
    if (T(u, 2)) u.av *= PJ(u, "a4.valeur", 0.75); // trace « Cerceau lame »
    return u;
  },
  ult: guinaiUlt,
  turn(s, a) {
    guinaiUlt(s, a);
    const bonus = T(a, 3) && s.dots["brul:guinai:boss"] ? PJ(a, "a6.valeur", 0.2) : 0; // trace « Marche sur le feu »
    if (s.peutPC()) {
      s.depensePC();
      const m = PJ(a, "comp.mult", nv(a, 1.2, "BPSkill"));
      s.hit(a, a.atk * m, "fire", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", PJ(a, "comp.mult2", nv(a, 0.4, "BPSkill")) / m, 10], ["R", PJ(a, "comp.mult2", nv(a, 0.4, "BPSkill")) / m, 10]], { kind: "skill", dmg_bonus: bonus });
      guinaiBrule(s, a, tousEnnemis(s).filter((c) => appliqueSi(s, a, 1, c))); // texte du jeu : chance de base 100 % (soumise à la RÉS aux effets)
      if (E(a, 1) && appliqueSi(s, a, 1, "boss")) s.g.guinaiE1 = PJ(a, "e1.duree", 2); // E1 : RÉS aux effets −10 % 2 tours
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", dmg_bonus: bonus });
      if (T(a, 1) && appliqueSi(s, a, PJ(a, "a2.chance", 0.8))) guinaiBrule(s, a, ["boss"]); // trace « Sans filet »
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* Sampo — compétence 5 × 56 % (E1 : 6) sur des ennemis aléatoires ; ultime 160 % sur tous,
 * DoT subis +30 % 2 tours, +10 énergie (trace) ; talent : chaque coup a 65 % de chances de
 * poser 1 cumul de Faille du vent (5 max, 52 % ATQ par cumul, 3 + 1 tours ; E6 +15 %). E4 :
 * la compétence fait exploser 8 % d'une Faille à 5 cumuls. */
function sampoFaille(s, a, c) {
  if (!appliqueSi(s, a, PJ(a, "talent.chance", nv(a, 0.65, "Talent")), c)) return;
  const k = cleDot("faille:sampo", c);
  const n = Math.min(PJ(a, "talent.cumuls", 5), ((s.dots[k] && s.dots[k].cumuls) || 0) + 1);
  s.poserDot(k, { src: a, elem: "wind", cumuls: n, mult: (b, d) => d.cumuls * (PJ(a, "talent.valeur", nv(a, 0.52, "Talent")) + (E(a, 6) ? PJ(a, "e6.valeur", 0.15) : 0)), tours: PJ(a, "talent.duree", 3) + (T(a, 1) ? 1 : 0), cible: c }); // trace « Piège » : +1 tour
}
function sampoUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.6, "Ultra")), "wind", AOE(20), { kind: "ult" });
    for (const c of tousEnnemis(s)) sampoFaille(s, a, c);
    if (appliqueSi(s, a, 1, "boss")) { // texte du jeu : 100 % de chances de base, soumise à la RÉS aux effets ; +30 % (niveau) de DGT sur la durée subis, 2 tours
      s.g.dotVuln = PJ(a, "ult.duree", 2);
      s.g.dotVulnV = PJ(a, "ult.valeur", nv(a, 0.3, "Ultra"));
    }
    if (T(a, 2)) s.gain(a, PJ(a, "a4.energie", 10)); // trace « Position défensive »
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.sampo = {
  make: (s, st) => unit("sampo", "wind", st, { energy: 60, ecost: 120 }),
  ult: sampoUlt,
  turn(s, a) {
    if (s.g.dotVuln > 0) s.g.dotVuln -= 1;
    sampoUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      const n = PJ(a, "comp.coups", 5) + (E(a, 1) ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const c = i === 0 ? "boss" : cibleAlea(s);
        // robustesse : 1er coup 10 (Stance_One), rebonds 5 chacun (Stance_One × 0,5) (Avatar_Sampo_00_Skill02_Phase02, FireBullet_Ability ; AvatarSkillConfig 110802 ShowStanceList [30,0,0])
        s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 0.56, "BPSkill")), "wind", [[c, 1, i === 0 ? PJ(a, "comp.robustesse", 10) : PJ(a, "comp.robustesse2", 5)]], { kind: "skill", attack: i === 0 });
        sampoFaille(s, a, c);
        // E4, texte du jeu : à chaque coup de la compétence sur un ennemi à 5 cumuls, 8 % des DGT de la Faille
        const d = s.dots[`faille:sampo:${c}`];
        if (E(a, 4) && d && d.cumuls >= 5) s.dotFrappe(d, PJ(a, "e4.valeur", 0.08));
      }
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "wind", [["boss", 1, 10]], { kind: "basic" });
      sampoFaille(s, a, "boss");
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* Serval — compétence 140 % + 60 % adjacents, Stupéfaction 104 % ATQ 2 tours (80 % + 20 % de
 * trace) ; ultime 180 % sur tous, Stupéfaction prolongée de 2 tours (E4 : posée sinon) ; talent :
 * après une attaque, 72 % ATQ à chaque ennemi stupéfié (E2 : +4 énergie) ; +15 énergie au départ.
 * E1 : l'ATQ normale touche un adjacent à 60 % ; E6 : +30 % DGT contre un ennemi stupéfié. */
function servalChoc(s, a, c) {
  s.poserDot(cleDot("choc:serval", c), { src: a, elem: "light", mult: PJ(a, "comp.valeur", nv(a, 1.04, "BPSkill")) * (E(a, 6) ? PJ(a, "e6.valeur2", 1.3) : 1), tours: 2, cible: c }); // E6 : DGT de Serval +30 % sur les ennemis stupéfiés (dont la Stupéfaction elle-même)
}
function servalTalent(s, a) {
  for (const c of tousEnnemis(s)) if (s.dots[cleDot("choc:serval", c)]) {
    s.hit(a, a.atk * PJ(a, "talent.mult", nv(a, 0.72, "Talent")), "light", [[c, 1, 0]], { kind: "other", attack: false, dmg_bonus: E(a, 6) ? PJ(a, "e6.valeur", 0.3) : 0 });
    if (E(a, 2)) s.gain(a, PJ(a, "e2.energie", 4));
  }
}
function servalUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.8, "Ultra")), "light", AOE(20), { kind: "ult", dmg_bonus: E(a, 6) && s.dots["choc:serval:boss"] ? PJ(a, "e6.valeur", 0.3) : 0 });
    for (const c of ["boss", "L", "R"]) {
      const d = s.dots[cleDot("choc:serval", c)];
      if (d) d.tours += PJ(a, "ult.duree", 2);
      else if (E(a, 4) && appliqueSi(s, a, 1, c)) servalChoc(s, a, c);
    }
    servalTalent(s, a);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.serval = {
  make: (s, st) => unit("serval", "light", st, { energy: st.traces && st.traces[2] === false ? 50 : 65, ecost: 100 }), // 50 + 15 (trace « Vibration des cordes »)
  ult: servalUlt,
  turn(s, a) {
    servalUlt(s, a);
    const e6 = E(a, 6) && s.dots["choc:serval:boss"] ? PJ(a, "e6.valeur", 0.3) : 0;
    if (s.peutPC()) {
      s.depensePC();
      const m = PJ(a, "comp.mult", nv(a, 1.4, "BPSkill"));
      s.hit(a, a.atk * m, "light", [["boss", 1, 20], ["L", PJ(a, "comp.mult2", nv(a, 0.6, "BPSkill")) / m, 10], ["R", PJ(a, "comp.mult2", nv(a, 0.6, "BPSkill")) / m, 10]], { kind: "skill", dmg_bonus: e6 });
      for (const c of tousEnnemis(s)) if (appliqueSi(s, a, PJ(a, "comp.chance", nv(a, 0.8, "BPSkill")) + (T(a, 1) && c === "boss" ? PJ(a, "a2.chance", 0.2) : 0), c)) servalChoc(s, a, c); // « Rock 'n' roll » : +20 % de chances pour la cible attaquée seulement
      s.gain(a, 30);
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, 10]], { kind: "basic", dmg_bonus: e6 });
      if (E(a, 1)) {
        const ce = s.choice(["L", "R"]);
        s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")) * PJ(a, "e1.valeur", 0.6), "light", [[ce, 1, 0]], { kind: "other", attack: false, dmg_bonus: E(a, 6) && s.dots[`choc:serval:${ce}`] ? PJ(a, "e6.valeur", 0.3) : 0 }); // E6 : +30 % sur un ennemi stupéfié
      }
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    servalTalent(s, a);
  },
};

/* Asta — compétence 5 × 50 % (E1 : 6) ; ultime : VIT +50 à tous pendant 2 tours ; talent :
 * Chargement (+1 par ennemi différent touché, +1 s'il est faible au feu ; 5 max), ATQ de toute
 * l'équipe +14 % par cumul, −3 cumuls par tour dès son 2e tour (E6 : −2 ; E2 : aucun après
 * l'ultime) ; traces : DGT de feu de l'équipe +18 %, ATQ normale 80 % de Brûlure (50 % ATQ,
 * 3 tours). E4 : RÉG +15 % à 2 cumuls ou plus. */
function astaCharge(s, a, cibles) {
  let n = 0;
  for (const c of new Set(cibles)) n += 1 + (s.hasWeak(c, "fire") ? 1 : 0);
  a.charge = Math.min(PJ(a, "talent.cumuls", 5), a.charge + n);
}
function astaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    if (!(s.g.astaVit > 0)) for (const x of s.allies) changerVit(x, PJ(a, "ult.valeur", nv(a, 50, "Ultra")));
    s.g.astaVit = PJ(a, "ult.duree", 2);
    if (E(a, 2)) a.e2Garde = true;
    s.cibler(a, s.allies);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.asta = {
  make: (s, st) => unit("asta", "fire", st, { energy: 60, ecost: 120, charge: 0, tours: 0 }),
  ult: astaUlt,
  turn(s, a) {
    a.tours += 1;
    if (s.g.astaVit > 0) {
      s.g.astaVit -= 1;
      if (s.g.astaVit === 0) for (const x of s.allies) changerVit(x, -PJ(a, "ult.valeur", nv(a, 50, "Ultra")));
    }
    if (a.tours >= 2 && !a.e2Garde) a.charge = Math.max(0, a.charge - (E(a, 6) ? 2 : PJ(a, "talent.perte", 3)));
    a.e2Garde = false;
    a.err = (a.errBase ??= a.err) + (E(a, 4) && a.charge >= 2 ? PJ(a, "e4.valeur", 0.15) : 0);
    astaUlt(s, a);
    if (s.peutPC(1)) {
      s.depensePC();
      const cibles = [];
      for (let i = 0; i < PJ(a, "comp.coups", 5) + (E(a, 1) ? 1 : 0); i++) {
        const c = i === 0 ? "boss" : cibleAlea(s);
        cibles.push(c);
        s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 0.5, "BPSkill")), "fire", [[c, 1, PJ(a, "comp.robustesse", 5)]], { kind: "skill", attack: i === 0 });
      }
      astaCharge(s, a, cibles);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      astaCharge(s, a, ["boss"]);
      if (T(a, 1) && appliqueSi(s, a, 0.8)) s.poserDot("brul:asta:boss", { src: a, elem: "fire", mult: PJ(a, "a2.mult", 0.5) * PJ(a, "atq.mult", nv(a, 1, "Normal")), tours: PJ(a, "a2.duree", 3), cible: "boss" }); // « Étincelles »
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* Tingyun — compétence : bénédiction du DPS, ATQ +50 % (plafond 25 % de l'ATQ de Tingyun),
 * +40 % de son ATQ en DGT de foudre à chacune de ses attaques (E4 : +20 %), 3 tours ; talent :
 * quand Tingyun attaque, le béni inflige 60 % de son ATQ ; ultime : +50 énergie au béni (E6 : +60)
 * et DGT +50 % 2 tours (E1 : VIT +20 % 1 tour). Traces : VIT +20 % 1 tour après la compétence,
 * ATQ normale +40 %, +5 énergie en début de tour. */
function tingUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    const t = sundayTarget(s, a);
    s.gain(t, PJ(a, "ult.energie", nv(a, 50, "Ultra")) / (1 + (t.err || 0)) + (E(a, 6) ? PJ(a, "e6.energie", 10) / (1 + (t.err || 0)) : 0));
    t.buffs.tingUlt = PJ(a, "ult.duree", 2);
    if (E(a, 1)) {
      if (!((t.buffs.tingE1 || 0) > 0)) changerVit(t, PJ(a, "e1.valeur", 0.2) * t.vitBase);
      t.buffs.tingE1 = 2;
      t.tingE1 = true;
    }
    s.cibler(a, [t]);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.tingyun = {
  make: (s, st) => unit("tingyun", "light", st, { energy: 65, ecost: 130 }),
  ult: tingUlt,
  turn(s, a) {
    for (const x of s.allies) if (x.tingE1 && !((x.buffs.tingE1 || 0) > 0)) {
      x.tingE1 = false;
      changerVit(x, -PJ(a, "e1.valeur", 0.2) * x.vitBase);
    }
    if (a.vitTrace) {
      changerVit(a, -a.vitTrace);
      a.vitTrace = 0;
    }
    if (T(a, 3)) s.gain(a, PJ(a, "a6.energie", 5)); // trace « Passage jubilatoire »
    tingUlt(s, a);
    const t = sundayTarget(s, a);
    if (!(s.g.benedit > 0 && s.g.beni === t.name) && s.peutPC(1)) {
      s.depensePC();
      s.g.beni = t.name;
      s.g.benedit = PJ(a, "comp.duree", 3);
      s.g.beniAtk = Math.min(PJ(a, "comp.valeur", nv(a, 0.5, "BPSkill")) * t.batk, 0.25 * a.atk);
      s.cibler(a, [t]);
      a.vitTrace = T(a, 1) ? PJ(a, "a2.valeur", 0.2) * a.vitBase : 0; // trace « Jovialité nourrie »
      changerVit(a, a.vitTrace);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, 10]], { kind: "basic", dmg_bonus: T(a, 2) ? PJ(a, "a4.valeur", 0.4) : 0 }); // « Subjugation de la peine »
      const b = s.get(s.g.beni);
      if (b && s.g.benedit > 0) s.hit(b, b.atk * PJ(a, "talent.mult", nv(a, 0.6, "Talent")), "light", [["boss", 1, 0]], { kind: "other", attack: false });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    // la durée de la Bénédiction se décompte aux tours du béni (voir tourAllie)
  },
};

/* Lynx — compétence : Instinct de survie (PV max +7,5 % de ses PV max + 200 ; E6 +6 %), soin
 * 12 % + 320, soin continu 3,6 % + 96 (+4,5 % + 120 sous Instinct) pendant 3 tours ; ultime :
 * 13,5 % + 360 à tous + soin continu. Trace : +2 énergie quand la cible d'Instinct est touchée.
 * E1 : soins +20 % sur un allié à ≤ 50 % PV ; E4 : ATQ +3 % de ses PV max à la cible d'Instinct. */
function lynxSoin(s, a, x, k, plat) {
  const f = E(a, 1) && (x.hp - x.over) / x.max <= 0.5 ? PJ(a, "e1.valeur", 1.2) : 1;
  s.heal(x, (a.max * k + plat) * f * (1 + a.healB));
}
function lynxHot(s, a, x) {
  x.hot = {
    src: a, tours: T(a, 3) ? PJ(a, "a6.duree", 3) : 2, // trace « Survie en conditions extrêmes » : +1 tour
    fn: (b, u) => {
      lynxSoin(b, a, u, PJ(a, "talent.valeur", nv(a, 0.036, "Talent")), PJ(a, "talent.valeur2", nv(a, 96, "Talent")));
      if (u.instinct) lynxSoin(b, a, u, PJ(a, "talent.mult", nv(a, 0.045, "Talent")), PJ(a, "talent.mult2", nv(a, 120, "Talent")));
    },
  };
}
function lynxUlt(s, a, free = false) {
  if (free || (a.energy >= a.ecost && !ultSoinRetenu(s, a))) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    for (const x of s.allies) {
      lynxSoin(s, a, x, PJ(a, "ult.valeur", nv(a, 0.135, "Ultra")), PJ(a, "ult.valeur2", nv(a, 360, "Ultra")));
      lynxHot(s, a, x);
    }
    s.cibler(a, s.allies, true);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.lynx = {
  make: (s, st) => unit("lynx", "quantum", st, { energy: 50, ecost: 100 }),
  ult: lynxUlt,
  turn(s, a) {
    for (const x of s.allies) if (x.instinct && !((x.buffs.instinct || 0) > 0)) {
      x.max -= x.instinct;
      x.hp = Math.min(x.hp, x.max);
      x.instinct = 0;
    }
    lynxUlt(s, a);
    const excedent = soinExcedent(s);
    const low = excedent || plusBas(s);
    if ((excedent || (low.hp - low.over) / low.max < 0.6 || low.over > 0) && (excedent || s.peutPC(reserveSoin(low)))) {
      s.depensePC();
      if (!low.instinct) {
        low.instinct = a.max * (PJ(a, "comp.valeur", nv(a, 0.075, "BPSkill")) + (E(a, 6) ? PJ(a, "e6.valeur", 0.06) : 0)) + PJ(a, "comp.valeur2", nv(a, 200, "BPSkill"));
        low.max += low.instinct;
      }
      low.buffs.instinct = 2;
      if (E(a, 4)) { // E4 : ATQ de la cible d'Instinct +3 % des PV max de Lynx pendant 1 tour
        if (!low.lynxE4) {
          low.lynxE4 = PJ(a, "e4.valeur", 0.03) * a.max;
          low.atk += low.lynxE4;
        }
        low.buffs.lynxE4 = 1;
      }
      lynxSoin(s, a, low, PJ(a, "comp.mult", nv(a, 0.12, "BPSkill")), PJ(a, "comp.mult2", nv(a, 320, "BPSkill")));
      lynxHot(s, a, low);
      s.cibler(a, [low], true);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "quantum", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};


/* --- Aglaé + la Costumière (mnémesprit) ---
 * Costumière : VIT = 35 % de la VIT d'Aglaé, PV = 66 % des PV d'Aglaé + 720 ; à son tour, 110 %
 * + 66 % adjacents ; après avoir frappé la cible sous Point de couture : VIT +55 (6 cumuls ;
 * E4 : 7). Avance de 100 % à l'invocation ; en disparaissant : +20 énergie à Aglaé, garde 1
 * cumul de VIT (trace). Aglaé : ses attaques posent Point de couture (Costumière présente) ;
 * après avoir frappé la cible marquée, +30 % ATQ de foudre. Compétence : invoque (ou soigne de
 * 50 %). Ultime (350) : invoque / soigne, Posture de suprématie (VIT +15 % par cumul de la
 * Costumière, ATQ des deux + 720 % de la VIT d'Aglaé + 360 % de celle de la Costumière),
 * agit tout de suite ; ATQ normale = Entaille de mille baisers (200 % + 200 %, 90 % + 90 %
 * adjacents, pas de PC). Compte à rebours VIT 100 : à son tour, la Costumière disparaît.
 * E1 : cible marquée DGT subis +15 % ; E2 : DÉF ignorée 14 % par action (3) ; E6 : PÉN foudre
 * +20 % en Posture, ATQ conjointe +10 / 30 / 60 % au-delà de 160 / 240 / 320 VIT.
 */
function aglaeAtkPosture(s, a) {
  const c = s.costu;
  return a.posture && c && T(a, 1) ? PJ(a, "a2.mult", 7.2) * a.spd + PJ(a, "a2.mult2", 3.6) * c.spd : 0; // trace « Rétribution des aveugles du destin »
}
function aglaeVitPosture(s, a) {
  const c = s.costu;
  const n = c ? c.vitN : 0;
  const v = a.posture ? PJ(a, "ult.valeur", nv(a, 0.15, "Ultra")) * n * a.vitBase : 0; // niveau de l'ultime (E5)
  if (v !== (a.vitPost || 0)) {
    changerVit(a, v - (a.vitPost || 0));
    a.vitPost = v;
  }
}
function invoquerCostu(s, a) {
  if (s.costu && s.costu.alive) {
    s.heal(s.costu, s.costu.max * 0.5);
    return s.costu;
  }
  const c = new U({ name: "costumiere", elem: "light", hp: PJ(a, "talent.valeur", nv(a, 0.66, "Talent")) * a.max + PJ(a, "talent.valeur2", nv(a, 720, "Talent")), spd: PJ(a, "talent.vit", 0.35) * a.spd, mem: true, owner: a,
    atk: a.atk, cr: a.cr, cd: a.cd, dmg: a.dmg, df: a.df, energy: null, aggro: 100, ciblable: true });
  c.vitN = 0;
  c.vitBase0 = c.spd;
  const garde = a.cumulsGardes || 0;
  for (let i = 0; i < garde; i++) costuVit(s, c);
  c.av = 0; // avancée de 100 % à l'invocation
  c.disparition = (b) => costuDisparait(b);
  s.costu = c;
  s.extra.push(c);
  return c;
}
function costuVit(s, c) {
  const max = E(c.owner, 4) ? 7 : PJ(c.owner, "memo-talent.cumuls", 6);
  if (c.vitN >= max) return;
  c.vitN += 1;
  changerVit(c, PJ(c.owner, "memo-talent.valeur", nv(c.owner, 55, "MemospriteTalent")));
}
function costuDisparait(s) {
  const c = s.costu;
  if (!c) return;
  const a = c.owner;
  c.alive = false;
  s.extra.splice(s.extra.indexOf(c), 1);
  s.costu = null;
  a.cumulsGardes = T(a, 2) ? Math.min(1, c.vitN) : 0; // trace « Dernier fil du destin »
  s.gain(a, PJ(a, "memo-talent.energie", 20));
  if (a.posture) {
    a.posture = false;
    aglaeVitPosture(s, a);
    if (s.compteAg) {
      s.compteAg.alive = false;
      s.extra.splice(s.extra.indexOf(s.compteAg), 1);
      s.compteAg = null;
    }
  }
  s.say("la Costumière disparaît");
}
function aglaeUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    const c = invoquerCostu(s, a);
    s.heal(c, c.max);
    a.posture = true;
    aglaeVitPosture(s, a);
    if (!s.compteAg) {
      const k = new U({ name: "compteag", elem: "light", hp: 1, spd: 100, energy: null, owner: a });
      s.compteAg = k;
      s.extra.push(k);
    }
    s.compteAg.av = 100;
    a.av = 0;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.aglaea = {
  make: (s, st) => unit("aglaea", "light", st, { energy: 175, ecost: 350 }), // 50 % au départ (la trace « Soleil impétueux » ne change rien ici)
  ult: aglaeUlt,
  turn(s, a) {
    aglaeUlt(s, a);
    const c = s.costu;
    if (a.posture && c) {
      const vMax = Math.max(a.spd, c.spd); // E6 : VIT d'Aglaé ou de la Costumière
      const bonusVit = E(a, 6) ? (vMax > 320 ? 0.6 : vMax > 240 ? 0.3 : vMax > 160 ? 0.1 : 0) : 0;
      const atkP = aglaeAtkPosture(s, a);
      const m = PJ(a, "atq-renforcee.mult", nv(a, 2, "Normal"));
      const adj = PJ(a, "atq-renforcee.mult2", nv(a, 0.9, "Normal")) / m;
      s.hit(a, (a.atk + atkP) * m, "light", [["boss", 1, PJ(a, "atq-renforcee.robustesse", 20)], ["L", adj, 10], ["R", adj, 10]], { kind: "basic", dmg_bonus: bonusVit });
      s.hit(c, (c.atk + atkP) * m, "light", [["boss", 1, 0], ["L", adj, 0], ["R", adj, 0]], { kind: "basic", attack: false, dmg_bonus: bonusVit });
      s.gain(a, PJ(a, "atq-renforcee.energie", 20));
      a.lastBasic = true;
    } else if (!c && s.peutPC()) {
      s.depensePC();
      invoquerCostu(s, a);
      s.gain(a, PJ(a, "comp.energie", 20)); // texte du jeu (SPBase 20) : la compétence rend 20 d'énergie
      a.lastSkill = true;
    } else if (c && c.hp < 0.5 * c.max && s.peutPC(1)) {
      s.depensePC();
      s.heal(c, c.max * PJ(a, "comp.valeur", nv(a, 0.5, "BPSkill")));
      s.gain(a, PJ(a, "comp.energie", 20));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};
KITS.costumiere = {
  make: () => null,
  ult: () => {},
  turn(s, c) {
    const a = c.owner;
    c.atk = a.atk;
    c.cr = a.cr;
    c.cd = a.cd;
    const atkP = aglaeAtkPosture(s, a);
    const m = PJ(a, "memo-comp.mult", nv(a, 1.1, "MemospriteSkill"));
    const mAdj = PJ(a, "memo-comp.mult2", nv(a, 0.66, "MemospriteSkill"));
    s.hit(c, (c.atk + atkP) * m, "light", [["boss", 1, PJ(a, "memo-comp.robustesse", 10)], ["L", mAdj / m, 5], ["R", mAdj / m, 5]], { kind: "mem" });
    if (s.g.couture) {
      costuVit(s, c);
      if (a.posture || E(a, 4)) aglaeVitPosture(s, a);
    }
  },
};
KITS.compteag = {
  make: () => null,
  ult: () => {},
  turn(s) {
    costuDisparait(s);
  },
};

/* --- Dan Heng • Imbibitor Lunae ---
 * Compétence = renforcer l'ATQ normale (1 à 3 niveaux, 1 PC ou Écaille sacrée par niveau).
 * Normale 2 frappes 100 % ; Transcendance 3 frappes 260 % ; Lance divine 5 frappes 380 % (+60 %
 * aux adjacents dès la 4e) ; Bond fulgurant 7 frappes 500 % (+180 % aux adjacents dès la 4e).
 * Talent : +10 % DGT par frappe portée (6 cumuls ; E1 : 10 cumuls, +1 cumul par frappe),
 * jusqu'à la fin du tour. Rugissement dominateur : DGT CRIT +12 % par frappe dès la 4e (4 max).
 * Ultime (140) : 3 frappes 300 % + 140 % adjacents, +2 Écailles sacrées (3 max ; E2 : +1 et
 * avance de 100 %). Traces : +15 énergie au départ ; DGT CRIT +24 % contre une faiblesse
 * imaginaire. E6 : ultime d'un allié → PÉN imaginaire +20 % du prochain Bond (3 cumuls).
 */
function dhilFrappes(s, a, n, multTot, adjTot, kind, debutAdj, rob) {
  const parCoup = multTot / n;
  const nAdj = adjTot ? n - debutAdj + 1 : 0;
  const parAdj = adjTot ? adjTot / nAdj : 0;
  const maxC = E(a, 1) ? PJ(a, "e1.cumuls", 10) : PJ(a, "talent.cumuls", 6);
  const rugit = kind === "basic" && (n === 5 || n === 7); // Rugissement dominateur : Lance divine et Bond fulgurant seulement (texte du jeu), pas l'ultime
  const reporte = rugit && E(a, 4) ? a.rugirPrev || 0 : 0; // E4 : les cumuls du tour précédent durent jusqu'à la fin du prochain tour
  a.coeur = a.coeur || 0;
  a.rugir = 0;
  for (let i = 1; i <= n; i++) {
    const roar = rugit && i >= debutAdj ? (a.rugir = Math.min(PJ(a, "comp.cumuls", 4), a.rugir + 1)) : a.rugir;
    const cd = PJ(a, "comp.valeur", nv(a, 0.12, "BPSkill")) * Math.min(PJ(a, "comp.cumuls", 4), roar + reporte) + (T(a, 3) && s.hasWeak("boss", "imag") ? PJ(a, "a6.valeur", 0.24) : 0); // trace « Sursaut du dragon »
    const cibles = [["boss", 1, rob / n]];
    // robustesse des adjacents (AvatarSkillConfig 121303 / 121310 / 121312 : ShowStanceList adjacents 60 / 30 / 60 → 20 / 10 / 20 répartis sur leurs frappes)
    const robAdj = kind === "ult" ? 20 : kind === "basic" && n === 5 ? 10 : kind === "basic" && n === 7 ? 20 : 0;
    if (adjTot && i >= debutAdj) cibles.push(["L", parAdj / parCoup, robAdj / nAdj], ["R", parAdj / parCoup, robAdj / nAdj]);
    s.hit(a, a.atk * parCoup, "imag", cibles, { kind, attack: i === 1, dmg_bonus: PJ(a, "talent.valeur", nv(a, 0.1, "Talent")) * a.coeur, cd_bonus: cd, res_pen: kind === "basic" && n === 7 ? PJ(a, "e6.valeur", 0.2) * (a.e6 || 0) : 0 });
    a.coeur = Math.min(maxC, a.coeur + 1 + (E(a, 1) ? 1 : 0));
  }
  if (rugit) a.rugirGagnes = a.rugir;
}
/** Ex, texte du jeu : 5 PC consommés par les alliés → DGT de Dan Heng • IL +240 % 3 tours, puis attaque de 6 frappes (500 % sur tous, compte comme ATQ normale), +1 Écaille. */
function dhilExCompte(s) {
  const dh = s.get("dhil");
  if (!dh || !dh.ex) return;
  dh.exPC = (dh.exPC || 0) + 1;
  if (dh.exPC >= PJ(dh, "ex.cumuls", 5)) {
    dh.exPC -= PJ(dh, "ex.cumuls", 5);
    s.dhilExFile = (s.dhilExFile || 0) + 1;
  }
}
function dhilCapEcailles(a) {
  return 3 + (a.ex ? PJ(a, "ex.valeur3", 1) : 0);
}
function dhilExSuivi(s, u) {
  const a = s.get("dhil");
  const prev = s.acteur;
  s.acteur = a;
  while (s.dhilExFile > 0 && a && a.alive) {
    s.dhilExFile -= 1;
    a.buffs.dhilEx = PJ(a, "ex.duree", 3) + (u === a ? 1 : 0);
    const coeur0 = a.coeur;
    dhilFrappes(s, a, 6, PJ(a, "ex.mult", 5), PJ(a, "ex.mult", 5), "basic", 1, PJ(a, "ex.robustesse", 30));
    a.coeur = coeur0;
    a.ecailles = Math.min(dhilCapEcailles(a), a.ecailles + PJ(a, "ex.valeur2", 1));
  }
  s.dhilExFile = 0;
  s.acteur = prev;
}
function dhilUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    dhilFrappes(s, a, 3, PJ(a, "ult.mult", nv(a, 3, "Ultra")), PJ(a, "ult.mult2", nv(a, 1.4, "Ultra")), "ult", 1, PJ(a, "ult.robustesse", 20)); // robustesse 20 (AvatarSkillConfig 121303), et non 30
    a.ecailles = Math.min(dhilCapEcailles(a), a.ecailles + PJ(a, "ult.cumuls", 2) + (E(a, 2) ? PJ(a, "e2.valeur2", 1) : 0));
    if (E(a, 2)) a.av = 0;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.dhil = {
  make: (s, st) => unit("dhil", "imag", st, { energy: st.traces && st.traces[1] === false ? 70 : 85, ecost: 140, ecailles: 0, e6: 0 }), // trace « Étoile cachée » : +15
  ult: dhilUlt,
  turn(s, a) {
    a.coeur = 0;
    a.rugirPrev = a.rugirGagnes || 0; // E4 : cumuls de Rugissement du tour précédent
    a.rugirGagnes = 0;
    dhilUlt(s, a);
    const dispo = s.sp + a.ecailles;
    const niv = Math.min(3, dispo);
    const payer = (n) => {
      for (let i = 0; i < n; i++) {
        if (a.ecailles > 0) {
          a.ecailles -= 1;
          dhilExCompte(s); // une Écaille compte comme un PC consommé
        } else s.depensePC();
      }
    };
    if (niv === 3) {
      payer(3);
      dhilFrappes(s, a, 7, PJ(a, "atq-renforcee3.mult", nv(a, 5, "Normal")), PJ(a, "atq-renforcee3.mult2", nv(a, 1.8, "Normal")), "basic", 4, PJ(a, "atq-renforcee3.robustesse", 40));
      a.e6 = 0;
      s.gain(a, PJ(a, "atq-renforcee3.energie", 40));
    } else if (niv === 2) {
      payer(2);
      dhilFrappes(s, a, 5, PJ(a, "atq-renforcee2.mult", nv(a, 3.8, "Normal")), PJ(a, "atq-renforcee2.mult2", nv(a, 0.6, "Normal")), "basic", 4, PJ(a, "atq-renforcee2.robustesse", 30));
      s.gain(a, PJ(a, "atq-renforcee2.energie", 35));
    } else if (niv === 1) {
      payer(1);
      dhilFrappes(s, a, 3, PJ(a, "atq-renforcee1.mult", nv(a, 2.6, "Normal")), 0, "basic", 0, PJ(a, "atq-renforcee1.robustesse", 20));
      s.gain(a, PJ(a, "atq-renforcee1.energie", 30));
    } else {
      dhilFrappes(s, a, 2, PJ(a, "atq.mult", nv(a, 1, "Normal")), 0, "basic", 0, PJ(a, "atq.robustesse", 10));
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
    }
    a.lastBasic = true;
    a.coeur = 0;
  },
};

/* --- Yanqing ---
 * Compétence 220 % + Osmose avec l'acier 1 tour (CRIT +20 %, DGT CRIT +30 %, aggro réduite ;
 * perdue dès qu'il subit des DGT). Ultime : CRIT +60 % (+50 % DGT CRIT si Osmose) 1 tour, 350 %.
 * Talent : 60 % de chances d'une ATQ de suivi 50 % ATQ après une attaque, qui peut geler (65 %).
 * Traces : +30 % ATQ de glace contre une faiblesse à la glace ; coup critique → VIT +10 % 2
 * tours. E1 : +60 % contre un ennemi gelé ; E2 : RÉG +10 % sous Osmose ; E4 : PÉN glace +12 %
 * à ≥ 80 % PV.
 */
function yqSuivi(s, a, cible) {
  if (s.rand() >= PJ(a, "talent.chance", 0.6) || s.yqEnCours) return;
  s.yqEnCours = true;
  s.hit(a, a.atk * PJ(a, "talent.mult", nv(a, 0.5, "Talent")), "ice", [[cible, 1, 10]], { kind: "fua" }); // robustesse 10 (jeu)
  s.gain(a, PJ(a, "talent.energie", 10)); // énergie de l'ATQ de suivi (SPBase 10)
  if (cible === "boss" && appliqueSi(s, a, PJ(a, "talent.valeur", 0.65))) s.g.gel = { src: a, mult: nv(a, 0.5, "Talent") };
  s.yqEnCours = false;
}
function yqUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    a.buffs.yqUlt = PJ(a, "ult.duree", 2);
    KITS.yanqing.coupeFranche(s, a, "boss");
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 3.5, "Ultra")), "ice", [["boss", 1, 30]], { kind: "ult" });
    KITS.yanqing.cerise(s, a, "boss");
    yqSuivi(s, a, "boss");
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.yanqing = {
  make: (s, st) => unit("yanqing", "ice", st, { energy: 70, ecost: 140 }),
  /** Trace « La cerise sur le couteau » : DGT additionnels de glace (30 % ATQ) contre une cible faible à la glace. */
  cerise(s, a, c) {
    if (T(a, 1) && s.hasWeak(c, "ice")) s.hit(a, a.atk * PJ(a, "a2.valeur", 0.3), "ice", [[c, 1, 0]], { kind: "other", attack: false });
  },
  /** E1 « Coupe franche » : attaquer un ennemi gelé → DGT additionnels de glace 60 % ATQ (texte du jeu). */
  coupeFranche(s, a, c) {
    if (E(a, 1) && s.g.gel && c === "boss") s.hit(a, a.atk * PJ(a, "e1.valeur", 0.6), "ice", [[c, 1, 0]], { kind: "other", attack: false });
  },
  ult: yqUlt,
  turn(s, a) {
    if ((a.buffs.yqVit || 0) === 1) changerVit(a, -PJ(a, "a6.valeur", 0.1) * a.vitBase);
    yqUlt(s, a);
    const c = !s.enc && !s.arms.R.br ? "R" : "boss";
    if (s.peutPC()) {
      s.depensePC();
      KITS.yanqing.coupeFranche(s, a, c);
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2.2, "BPSkill")), "ice", [[c, 1, 20]], { kind: "skill" });
      KITS.yanqing.cerise(s, a, c);
      a.buffs.osmose = 2;
      a.aggroMult = 0.5;
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      KITS.yanqing.coupeFranche(s, a, c);
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [[c, 1, 10]], { kind: "basic" });
      KITS.yanqing.cerise(s, a, c);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    yqSuivi(s, a, c);
    if (T(a, 3) && s.rand() < Math.min(1, a.cr + PJ(a, "a6.chance", 0.2))) { // trace « Lame rapide »
      if (!((a.buffs.yqVit || 0) > 0)) changerVit(a, PJ(a, "a6.valeur", 0.1) * a.vitBase);
      a.buffs.yqVit = 3;
    }
  },
};

/* --- Welt (version renforcée par défaut) ---
 * Compétence 72 % × 5 (d'origine × 3 ; E6 : +1), chaque frappe 75 % (E4 : +35 %) de chances de
 * ralentir (VIT −10 %, 2 tours). Ultime 150 % sur tous + Emprisonnement (action retardée de 12 % ;
 * d'origine 40 %) ; renforcée : Apesanteur (DÉF −40 %, VIT −5 %) ; DGT subis +12 % 2 tours
 * (trace d'origine). Talent : +100 % ATQ (d'origine 60 %) en frappant un ennemi ralenti.
 * Traces renforcées : alliés contre Apesanteur +10 % DGT par cumul (10 max), DGT additionnels
 * de 80 % / 120 % du multiplicateur de l'ATQ normale / compétence, chances d'app. > 40 % → ATQ
 * +20 % par 10 % (max 80 %), +30 énergie au départ. E2 : +3 énergie par talent.
 */
function weltTalent(s, a, c) {
  // Avatar_Welt_Passive01Modifier (OnAfterHit) : chaque ennemi touché qui porte un ralentissement (STAT_SpeedDown), pas seulement la cible principale.
  const e = s.enc ? s.enc.slot(c) : null;
  if (s.enc ? !e || !avecMalusDe(s, e, () => bossRalenti(s)) : c !== "boss" || !bossRalenti(s)) return;
  s.hit(a, a.atk * PJ(a, "talent.mult", a.renforce ? nv(a, 1, "Talent") : nv(a, 0.6, "Talent")), "imag", [[c, 1, 0]], { kind: "other", attack: false });
  if (E(a, 2)) s.gain(a, PJ(a, "e2.energie", 3));
}
/** E1 renforcé (Rank01, params [0,4]) : compétence ou ultime sur un ennemi en Apesanteur → 1 instance de 40 % du multiplicateur de l'ultime, 1 fois par ennemi et par capacité. */
function weltE1(s, a, cibles) {
  if (!a.renforce || !E(a, 1)) return;
  for (const c of cibles) {
    const e = s.enc ? s.enc.slot(c) : null;
    if (s.enc ? !e || !avecMalusDe(s, e, () => s.g.apesanteur > 0) : !(s.g.apesanteur > 0)) continue;
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.5, "Ultra")) * PJ(a, "e1.valeur3", 0.4), "imag", [[c, 1, 0]], { kind: "other", attack: false });
  }
}
function weltUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.5, "Ultra")), "imag", AOE(20), { kind: "ult" });
    for (const c of tousEnnemis(s)) weltTalent(s, a, c); // avant l'Emprisonnement, posé après les dégâts (Skill03_Phase02)
    weltE1(s, a, tousEnnemis(s));
    emprisonner(s, PJ(a, "ult.avance", a.renforce ? 0.12 : 0.4));
    reveAcheron(s); // Emprisonnement
    if (a.renforce) s.g.apesanteur = PJ(a, "ult.duree", 2);
    else s.g.weltVuln = 2;
    s.gain(a, PJ(a, "ult.energie", a.renforce ? (T(a, 3) ? 5 : 0) : (T(a, 2) ? 10 : 0))); // +5 / +10 d'énergie venus de la trace (AvatarSkillTreeConfig 11004103 / 1004102), pas de base : l'ultime ne donne que ses 5 (déjà comptés)
    if (E(a, 1) && !a.renforce) a.e1Renf = 2; // version d'origine
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.welt = {
  make: (s, st) => {
    const u = unit("welt", "imag", st, { energy: 60, ecost: 120 });
    if (u.renforce) {
      if (T(u, 1)) u.energy += PJ(u, "a2.energie", 30); // trace « Acharnement » : énergie au départ
      if (T(u, 3)) u.atk += Math.min(PJ(u, "a6.max", 0.8), Math.max(0, Math.floor(((u.ehr || 0) - 0.4) * 10 + 1e-9)) * PJ(u, "a6.valeur", 0.2)) * u.batk; // « Châtiment »
    }
    return u;
  },
  ult: weltUlt,
  turn(s, a) {
    weltUlt(s, a);
    // Trace « Jugement » (Welt renforcé, ConfigAbility Avatar_Advanced_Welt_SkillTree02) : au premier coup reçu par
    // chaque ennemi pendant l'ATQ normale / la compétence, 1 instance de DGT additionnels = 80 % / 120 % du
    // multiplicateur D'UN coup, sur cet ennemi (marque MAvatar_Welt_00_SkillTree02_HitMark). Avant : 120 % du total.
    const add = (mult, f, normale, cibles = ["boss"]) => {
      if (a.renforce && T(a, 2)) for (const c of cibles) s.hit(a, a.atk * mult * f, "imag", [[c, 1, 0]], { kind: "other", attack: false });
      if (a.e1Renf > 0) {
        a.e1Renf -= 1;
        s.hit(a, a.atk * mult * (normale ? PJ(a, "e1.valeur", 0.5) : PJ(a, "e1.valeur2", 0.8)), "imag", [["boss", 1, 0]], { kind: "other", attack: false });
      }
    };
    if (s.peutPC()) {
      s.depensePC();
      const n = PJ(a, "comp.coups", a.renforce ? 5 : 3) + (E(a, 6) ? 1 : 0);
      const m = PJ(a, "comp.mult", nv(a, 0.72, "BPSkill"));
      const touches = new Set();
      for (let i = 0; i < n; i++) {
        const c = i === 0 ? "boss" : cibleAlea(s);
        touches.add(c);
        s.hit(a, a.atk * m, "imag", [[c, 1, 10]], { kind: "skill", attack: i === 0 }); // robustesse 10 par frappe (Avatar_Advanced_Welt_00_Skill02 : les 5 frappes lisent Stance_One = 30/3)
        if (c === "boss" && appliqueSi(s, a, PJ(a, "comp.chance", 0.75) + (E(a, 4) ? PJ(a, "e4.chance", 0.35) : 0))) { s.g.lent = 2; s.g.lentV = PJ(a, "comp.valeur", 0.1); } // Welt : VIT −10 %
        weltTalent(s, a, c);
      }
      add(m, PJ(a, "a4.valeur2", 1.2), false, [...touches]);
      weltE1(s, a, [...touches]);
      s.gain(a, 30);
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "imag", [["boss", 1, 10]], { kind: "basic" });
      weltTalent(s, a, "boss");
      add(PJ(a, "atq.mult", nv(a, 1, "Normal")), PJ(a, "a4.valeur", 0.8), true);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- March 7th (Chasse) ---
 * Compétence : Maître = le DPS, VIT +10 %. ATQ normale 100 % +1 charge ; +1 charge à chaque
 * attaque / ultime du Maître ; à 7 charges : agit tout de suite, DGT +80 %, ATQ normale renforcée
 * (consomme 7, pas de PC) : 3 × 80 % puis 60 % de chances d'une frappe de plus (3 max) ; ultime
 * 240 %, prochaine renforcée +2 frappes et +20 % de chances. Chaque frappe : Maître DPS → +20 %
 * ATQ de son type ; Maître soutien → robustesse ×2. Traces : départ avancé de 25 % ; renforcée →
 * Maître DGT CRIT +60 % et effet de Rupture +36 % 2 tours. E1 VIT +10 % ; E2 suivi 60 % quand le
 * Maître attaque (1 fois par tour, +1 charge) ; E4 +5 énergie par tour ; E6 renforcée après
 * l'ultime : DGT CRIT +50 %.
 */
const VOIES_DPS = ["Mage", "Warrior", "Rogue", "Memory", "Elation"];
function marchFrappe(s, a, m, mult, opt = {}, base = 5) {
  const dps = !m || VOIES_DPS.includes(m.voie);
  // Trace « Frappe minutieuse » : réduit la robustesse si le boss est faible au type du Maître.
  const minut = T(a, 2) && m && s.hasWeak("boss", m.elem);
  s.hit(a, a.atk * mult, "imag", [["boss", 1, dps ? base : base * 2]], { kind: "basic", ...(minut ? { ignore_weak: true } : {}), ...opt });
  if (dps && m) s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 0.2, "BPSkill")), m.elem, [["boss", 1, 0]], { kind: "other", attack: false });
}
function marchUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = a.energy - a.ecost + PJ(a, "ult.energie", 5); // le surplus d'énergie est conservé (texte du jeu : l'ultime consomme son coût, +5 rendus)
    // trace « Frappe minutieuse » (A4) : réduit aussi la robustesse des ennemis faibles au type du Maître
    const mt = s.get(s.g.maitre);
    const minut = T(a, 2) && mt && s.hasWeak("boss", mt.elem);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2.4, "Ultra")), "imag", [["boss", 1, 30]], { kind: "ult", ...(minut ? { ignore_weak: true } : {}) });
    a.bonusUlt = true;
    mom(s, a);
    tribbieFua(s, a);
  }
}
function marchCharge(s, a, n) {
  a.charge = Math.min(10, a.charge + n);
  if (a.charge >= 7 && !a.pret) {
    a.pret = true;
    a.av = 0;
  }
}
KITS.march = {
  make: (s, st) => {
    const u = unit("march", "imag", st, { energy: 55, ecost: 110, charge: 0 });
    if (T(u, 1)) u.av *= 1 - PJ(u, "a2.avance", 0.25); // trace « Envolée gracieuse »
    return u;
  },
  ult: marchUlt,
  turn(s, a) {
    if (E(a, 4)) s.gain(a, PJ(a, "e4.energie", 5));
    marchUlt(s, a);
    let m = s.get(s.g.maitre);
    if (a.pret && a.charge >= 7) {
      a.pret = false;
      a.charge -= 7;
      let n = PJ(a, "atq-renforcee.coups", 3) + (a.bonusUlt ? PJ(a, "ult.coups", 2) : 0);
      const p = PJ(a, "atq-renforcee.chance", 0.6) + (a.bonusUlt ? PJ(a, "ult.chance", 0.2) : 0);
      const cd = E(a, 6) && a.bonusUlt ? PJ(a, "e6.valeur", 0.5) : 0;
      a.bonusUlt = false;
      for (let i = 0; i < n; i++) marchFrappe(s, a, m, PJ(a, "atq-renforcee.mult", nv(a, 0.8, "Normal")), { attack: i === 0, dmg_bonus: PJ(a, "talent.valeur", nv(a, 0.8, "Talent")), cd_bonus: cd });
      for (let i = 0; i < 3 && s.rand() < p; i++) marchFrappe(s, a, m, PJ(a, "atq-renforcee.mult", nv(a, 0.8, "Normal")), { attack: false, dmg_bonus: PJ(a, "talent.valeur", nv(a, 0.8, "Talent")), cd_bonus: cd });
      if (m && T(a, 3)) {
        m.buffs.marchCd = 2; // trace « Onde de choc de la lame » : DGT CRIT +60 % et Rupture +36 % au Maître
        if (!m.marchBrkOn) {
          m.marchBrkOn = true;
          m.brk += PJ(a, "a6.valeur2", 0.36);
        }
      }
      s.gain(a, PJ(a, "atq-renforcee.energie", 30));
      a.lastBasic = true;
      return;
    }
    if (!m && s.peutPC(1)) {
      s.depensePC();
      m = sundayTarget(s, a);
      s.g.maitre = m.name;
      changerVit(m, PJ(a, "comp.valeur", nv(a, 0.1, "BPSkill")) * m.vitBase); // niveau de la compétence (E3)
      if (E(a, 1)) changerVit(a, PJ(a, "e1.valeur", 0.1) * a.vitBase);
      s.cibler(a, [m]);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
      return;
    }
    marchFrappe(s, a, m, PJ(a, "atq.mult", nv(a, 1, "Normal")), {}, 10); // ATQ normale : robustesse 10 (jeu), renforcée : 5 par frappe
    marchCharge(s, a, 1);
    s.gagnePC();
    s.gain(a, PJ(a, "atq.energie", 20));
    a.lastBasic = true;
  },
};

/* --- Qingque ---
 * Tuiles : 3 séries, 4 en main ; +1 tuile au début du tour de chaque allié (E2 : +1 énergie) ;
 * compétence : +2 tuiles, DGT +38 % (28 % + 10 % de trace, 4 cumuls), le tour continue (1 PC
 * rendu à la première, une fois) ; 4 tuiles d'une série au début de son tour → Kong caché :
 * ATQ +72 %, ATQ normale « C'est la tuile ! » 240 % + 100 % adjacents (sans PC ; E6 : +1 PC ;
 * VIT +10 % 1 tour). ATQ normale : 100 %, défausse la série la moins tenue. Ultime 200 % sur
 * tous (E1 : +10 %), main de 4 tuiles identiques. E4 : 24 % d'Autonome → suivi à 100 %.
 */
function qqPioche(s, a, n = 1) {
  for (let i = 0; i < n; i++) {
    a.main[Math.floor(s.rand() * 3)] += 1;
    // Main pleine (4) : la tuile piochée est gardée et une tuile de la série la moins tenue est défaussée
    // (PassiveCount_QingqueSelf) ; égalité départagée au hasard.
    if (a.main.reduce((t, x) => t + x, 0) > 4) {
      const tenues = a.main.map((x, k) => [x, k]).filter(([x]) => x > 0);
      const min = Math.min(...tenues.map(([x]) => x));
      const l = tenues.filter(([x]) => x === min);
      a.main[l[Math.floor(s.rand() * l.length)][1]] -= 1;
    }
    if (E(a, 2)) s.gain(a, PJ(a, "e2.energie", 1));
  }
}
const qqKong = (a) => a.main.some((x) => x >= 4);
function qqUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2, "Ultra")), "quantum", AOE(20), { kind: "ult", dmg_bonus: E(a, 1) ? PJ(a, "e1.valeur", 0.1) : 0 });
    a.main = [4, 0, 0];
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.qingque = {
  make: (s, st) => unit("qingque", "quantum", st, { energy: 70, ecost: 140, main: [0, 0, 0], cumuls: 0 }),
  ult: qqUlt,
  turn(s, a) {
    if (a.vitQq) {
      changerVit(a, -a.vitQq);
      a.vitQq = 0;
    }
    qqUlt(s, a);
    a.cumuls = 0;
    let autonome = false;
    if (!qqKong(a)) {
      while (!qqKong(a) && a.cumuls < PJ(a, "comp.cumuls", 4) && s.peutPC()) {
        s.depensePC();
        if (!a.pcRendu && T(a, 1)) { // trace « Bataille de tuiles »
          a.pcRendu = true;
          s.gagnePC();
        }
        qqPioche(s, a, 2);
        a.cumuls += 1;
        s.gain(a, PJ(a, "comp.energie", 0)); // énergie 0 (AvatarSkillConfig 120102 : pas de SPBase)
        if (E(a, 4) && s.rand() < PJ(a, "e4.chance", 0.24)) autonome = true;
      }
    }
    const dmg = PJ(a, "comp.valeur", nv(a, 0.28, "BPSkill")) * a.cumuls + (T(a, 2) ? PJ(a, "a4.valeur", 0.1) : 0) * a.cumuls; // trace « En attente d'une combinaison »
    let d;
    if (qqKong(a)) {
      a.main = [0, 0, 0];
      const atk = a.atk + PJ(a, "atq-renforcee.valeur", nv(a, 0.72, "Talent")) * a.batk;
      const m = PJ(a, "atq-renforcee.mult", nv(a, 2.4, "Normal"));
      const cibles = [["boss", 1, 20], ["L", PJ(a, "atq-renforcee.mult2", nv(a, 1, "Normal")) / m, 10], ["R", PJ(a, "atq-renforcee.mult2", nv(a, 1, "Normal")) / m, 10]];
      d = s.hit(a, atk * m, "quantum", cibles, { kind: "basic", dmg_bonus: dmg });
      // E4 « Autonome », texte du jeu : vrai ATQ de suivi de 100 % des DGT de l'ATQ normale renforcée sur la même cible (CRIT et robustesse propres)
      if (autonome) s.hit(a, atk * m, "quantum", cibles, { kind: "fua", attack: false, dmg_bonus: dmg });
      if (E(a, 6)) s.gagnePC();
      a.vitQq = T(a, 3) ? PJ(a, "a6.valeur", 0.1) * a.vitBase : 0; // trace « Main gagnante »
      changerVit(a, a.vitQq);
    } else {
      const k = a.main.indexOf(Math.min(...a.main.filter((x) => x > 0).concat([9])));
      if (k >= 0 && a.main[k] > 0) a.main[k] -= 1;
      d = s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [["boss", 1, 10]], { kind: "basic", dmg_bonus: dmg });
      if (autonome) s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [["boss", 1, 10]], { kind: "fua", attack: false, dmg_bonus: dmg });
      s.gagnePC();
    }
    s.gain(a, PJ(a, "atq.energie", 20));
    a.lastBasic = true;
  },
};

/* --- Sushang ---
 * Compétence 210 % + 33 % de chances de Posture de l'épée (100 % ATQ ; garantie sur un ennemi
 * en Rupture). Ultime 320 %, agit de nouveau, ATQ +30 % et 2 chances de Posture en plus (à 50 %)
 * pendant 2 tours. Talent : Rupture d'un ennemi → VIT +20 % 2 tours (E6 : 2 cumuls, 1 au départ).
 * Traces : Posture +2,5 % par déclenchement (10 max) ; après ATQ normale ou compétence, ennemi en
 * Rupture → action avancée de 15 %. E1 : +1 PC (compétence sur un ennemi en Rupture) ; E4 : effet
 * de Rupture +40 %.
 */
function suPosture(s, a, f = 1) {
  s.hit(a, a.atk * PJ(a, "comp.valeur", nv(a, 1, "BPSkill")) * f, "phys", [["boss", 1, 0]], { kind: "other", attack: false, dmg_bonus: T(a, 2) ? PJ(a, "a4.valeur", 0.025) * a.posN : 0 }); // trace « Riposte » : +2,5 % par cumul, 10 max (AvatarSkillTreeConfig 1206102 ParamList [0.025, 10])
  a.posN = Math.min(PJ(a, "a4.cumuls", 10), a.posN + 1);
}
function suUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 3.2, "Ultra")), "phys", [["boss", 1, 30]], { kind: "ult" });
    a.buffs.suUlt = PJ(a, "ult.duree", 2); // 2 tours (AvatarSkillConfig 120603 Param [3.2, 2, 0.5, 0.3] ; LifeTime = #Skill03_P2)
    a.av = 0;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.sushang = {
  make: (s, st) => {
    const u = unit("sushang", "phys", st, { energy: 60, ecost: 120, posN: 0, vitN: 0 });
    if (E(u, 4)) u.brk += PJ(u, "e4.valeur", 0.4);
    if (E(u, 6)) {
      u.vitN = 1;
      u.vitUnite = PJ(u, "talent.valeur", nv(u, 0.2, "Talent")) * u.vitBase;
      changerVit(u, u.vitUnite);
      u.buffs.suVit = PJ(u, "talent.duree", 2); // le cumul de départ expire aussi après 2 tours
    }
    return u;
  },
  ult: suUlt,
  turn(s, a) {
    if (a.vitN && !((a.buffs.suVit || 0) > 0)) { // fin de la VIT du talent (2 tours)
      changerVit(a, -a.vitN * a.vitUnite);
      a.vitN = 0;
    }
    suUlt(s, a);
    const atkU = (a.buffs.suUlt || 0) > 0 ? PJ(a, "ult.valeur", nv(a, 0.3, "Ultra")) * a.batk : 0; // niveau de l'ultime (E3)
    a.atk += atkU;
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2.1, "BPSkill")), "phys", [["boss", 1, 20]], { kind: "skill" });
      if (s.broken || s.rand() < PJ(a, "comp.chance", 0.33)) suPosture(s, a);
      if (atkU) for (let i = 0; i < 2; i++) if (s.broken || s.rand() < PJ(a, "comp.chance", 0.33)) suPosture(s, a, 0.5);
      if (E(a, 1) && s.broken) s.gagnePC();
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    a.atk -= atkU;
    if (s.broken && T(a, 3)) fwd(s, a, PJ(a, "a6.avance", 0.15)); // trace « Victorieuse »
  },
};

/* --- Arlan ---
 * Compétence : −15 % de ses PV max (jusqu'à 1 PV), 240 % ; ultime 320 % + 160 % adjacents ;
 * talent : DGT + (PV manquants) jusqu'à +72 %. E1 : compétence +10 % sous 50 % PV ; E6 : ultime
 * +20 % sous 50 % PV. Sa perte de PV remplit la bulle comme celle de Castorice.
 */
function arlanBonus(a) {
  return PJ(a, "talent.valeur", nv(a, 0.72, "Talent")) * Math.min(1, Math.max(0, 1 - a.hp / a.max));
}
function arlanUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = a.energy - a.ecost + PJ(a, "ult.energie", 5); // surplus d'énergie conservé
    const m = PJ(a, "ult.mult", nv(a, 3.2, "Ultra"));
    // E6 (texte du jeu) : à ≤ 50 % PV, les adjacents reçoivent le multiplicateur de la cible principale ; robustesse 20 sur la cible (AvatarSkillConfig 100803)
    const adj = E(a, 6) && a.hp <= 0.5 * a.max ? 1 : PJ(a, "ult.mult2", nv(a, 1.6, "Ultra")) / m;
    s.hit(a, a.atk * m, "light", [["boss", 1, PJ(a, "ult.robustesse", 20)], ["L", adj, 20], ["R", adj, 20]], { kind: "ult", dmg_bonus: arlanBonus(a) + (E(a, 6) && a.hp <= 0.5 * a.max ? PJ(a, "e6.valeur", 0.2) : 0) });
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.arlan = {
  make: (s, st) => unit("arlan", "light", st, { energy: 55, ecost: 110 }),
  ult: arlanUlt,
  turn(s, a) {
    arlanUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.lose(a, a.max * PJ(a, "comp.valeur", nv(a, 0.15, "BPSkill")), true);
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2.4, "BPSkill")), "light", [["boss", 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill", dmg_bonus: arlanBonus(a) + (E(a, 1) && a.hp <= 0.5 * a.max ? PJ(a, "e1.valeur", 0.1) : 0) });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", dmg_bonus: arlanBonus(a) });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Dan Heng ---
 * Compétence 260 % ; coup critique → VIT de la cible −12 % 2 tours (E6 : −20 %). Ultime 400 %
 * (+120 % si la cible est ralentie). Talent : ciblé par la capacité d'un allié → PÉN vent +36 %
 * à sa prochaine attaque (recharge 2 tours ; E2 : 1). Traces : ATQ normale +40 % contre un ennemi
 * ralenti ; 50 % de chances de VIT +20 % 2 tours après une attaque. E1 : CRIT +12 % si la cible
 * est à ≥ 50 % PV.
 */
function dhUltSimple(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * (PJ(a, "ult.mult", nv(a, 4, "Ultra")) + (s.g.lent > 0 ? PJ(a, "ult.mult2", nv(a, 1.2, "Ultra")) : 0)), "wind", [["boss", 1, PJ(a, "ult.robustesse", 30)]], { kind: "ult", res_pen: dhPen(a), cr_bonus: E(a, 1) && s.fracPV() >= 0.5 ? 0.12 : 0 });
    mom(s, a);
    tribbieFua(s, a);
  }
}
function dhPen(a) {
  if (!a.penPrete) return 0;
  a.penPrete = false;
  return PJ(a, "talent.valeur", nv(a, 0.36, "Talent"));
}
KITS.danheng = {
  make: (s, st) => unit("danheng", "wind", st, { energy: 50, ecost: 100 }),
  ult: dhUltSimple,
  turn(s, a) {
    if ((a.buffs.dhVit || 0) === 1) { changerVit(a, -0.2 * a.vitBase); delete a.buffs.dhVit; } // fin du bonus : clé supprimée (sinon un nouveau jet ne rendait pas la VIT puis la retirait deux fois)
    if (a.cdTalent > 0) a.cdTalent -= 1;
    dhUltSimple(s, a);
    const cr = E(a, 1) && s.fracPV() >= 0.5 ? 0.12 : 0;
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2.6, "BPSkill")), "wind", [["boss", 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill", res_pen: dhPen(a), cr_bonus: cr });
      if (s.rand() < Math.min(1, a.cr + cr)) { s.g.lent = PJ(a, "comp.duree", 2); s.g.lentV = PJ(a, "comp.valeur", 0.12) + (E(a, 6) ? 0.08 : 0); } // texte du jeu : VIT −12 % (E6 +8 %)
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "wind", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", res_pen: dhPen(a), cr_bonus: cr, dmg_bonus: s.g.lent > 0 && T(a, 3) ? PJ(a, "a6.valeur", 0.4) : 0 }); // « Bourrasque »
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    if (T(a, 2) && s.rand() < 0.5) { // trace « Plus rapide que la lumière »
      if (!((a.buffs.dhVit || 0) > 0)) changerVit(a, 0.2 * a.vitBase);
      a.buffs.dhVit = 3;
    }
  },
};

/* --- Xueyi ---
 * Compétence 140 % + 70 % adjacents ; ultime 250 %, ignore les faiblesses, +60 % au plus selon la
 * robustesse retirée (+10 % si la cible a ≥ 50 % de robustesse). Talent : Karma = robustesse
 * retirée par ses attaques (1 par tranche de 10), +1 quand un allié retire de la robustesse ; à
 * 8 (E6 : 6) : ATQ de suivi 3 × 90 % (E1 : +40 %), l'excédent est gardé (6 max). Trace : DGT
 * + 100 % de son effet de Rupture (max 240 %). E4 : Rupture +40 % 2 tours après l'ultime.
 */
function xueyiKarma(s, a, n) {
  a.karma += n;
  const max = E(a, 6) ? PJ(a, "e6.cumuls", 6) : PJ(a, "talent.cumuls", 8);
  if (a.karma >= max && !s.xyEnCours) {
    a.excedent = T(a, 3) ? Math.min(PJ(a, "a6.cumuls", 6), a.karma - max) : 0; // trace « Intelligence robotique »
    a.karma = 0;
    s.xyEnCours = true;
    for (let i = 0; i < PJ(a, "talent.coups", 3); i++) s.hit(a, a.atk * PJ(a, "talent.mult", nv(a, 0.9, "Talent")), "quantum", [[cibleAlea(s), 1, 5]], { kind: "fua", attack: i === 0, dmg_bonus: E(a, 1) ? PJ(a, "e1.valeur", 0.4) : 0, ignore_weak: E(a, 2) });
    s.xyEnCours = false;
    s.gain(a, PJ(a, "talent.energie", 6)); // énergie de l'ATQ de suivi : 6 au total pour les 3 coups (Prydwen)
    a.karma = a.excedent;
  }
}
function xueyiUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    const r = Math.max(0, Math.min(1, 1 - s.tough / 800));
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2.5, "Ultra")), "quantum", [["boss", 1, 40]], { kind: "ult", ignore_weak: true, dmg_bonus: PJ(a, "ult.valeur", nv(a, 0.6, "Ultra")) * r + (T(a, 2) && s.tough >= 400 ? PJ(a, "a4.valeur", 0.1) : 0) }); // « Rouages du destin »
    xueyiKarma(s, a, 4);
    if (E(a, 4)) {
      // E4, texte du jeu : effet de Rupture +40 % pendant 2 tours à l'ultime (et A2 « Présage clairvoyant » qui en dépend).
      if (!((a.buffs.xyE4 || 0) > 0)) {
        const dA2 = T(a, 1) ? Math.min(2.4, a.brk + PJ(a, "e4.valeur", 0.4)) - Math.min(2.4, a.brk) : 0;
        a.brk += PJ(a, "e4.valeur", 0.4);
        a.dmg += dA2;
        a.xyE4Dmg = dA2;
      }
      a.buffs.xyE4 = PJ(a, "e4.duree", 2); // 2 tours (AvatarRankConfig 121404 Param [0.4, 2])
    }
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.xueyi = {
  make: (s, st) => {
    const u = unit("xueyi", "quantum", st, { energy: 60, ecost: 120, karma: 0, excedent: 0 });
    if (T(u, 1)) u.dmg += Math.min(2.4, u.brk); // trace « Présage clairvoyant »
    return u;
  },
  ult: xueyiUlt,
  turn(s, a) {
    xueyiUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      const m = PJ(a, "comp.mult", nv(a, 1.4, "BPSkill"));
      s.hit(a, a.atk * m, "quantum", [["boss", 1, 20], ["L", PJ(a, "comp.mult2", nv(a, 0.7, "BPSkill")) / m, 10], ["R", PJ(a, "comp.mult2", nv(a, 0.7, "BPSkill")) / m, 10]], { kind: "skill" });
      xueyiKarma(s, a, 4);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [["R", 1, 10]], { kind: "basic" });
      xueyiKarma(s, a, 1);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};


/* --- Herta --- compétence 100 % sur tous (+45 % contre un ennemi à ≥ 50 % PV, trace comprise) ;
 * ultime 200 % sur tous ; talent : quand une attaque alliée fait passer l'ennemi à ≤ 50 % PV,
 * ATQ de suivi 40 % sur tous (1 fois par phase ici). E1 ATQ normale +40 % sous 50 % ; E2 CRIT +3 %
 * par suivi (5) ; E4 suivi +10 % ; E6 ATQ +25 % 1 tour après l'ultime. */
function hertaUlt13(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2, "Ultra")), "ice", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult", dmg_bonus: s.g.gel && T(a, 3) ? PJ(a, "a6.valeur", 0.2) : 0 }); // trace « Glaçage »
    if (E(a, 6)) a.buffs.hertaE6 = 2;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.herta = {
  make: (s, st) => unit("herta", "ice", st, { energy: 55, ecost: 110 }),
  ult: hertaUlt13,
  turn(s, a) {
    hertaUlt13(s, a);
    const hb = s.fracPV() >= 0.5 ? PJ(a, "comp.valeur", nv(a, 0.2, "BPSkill")) + (T(a, 1) ? PJ(a, "a2.valeur", 0.25) : 0) : 0; // trace « Efficacité »
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1, "BPSkill")), "ice", AOE(PJ(a, "comp.robustesse", 10)), { kind: "skill", dmg_bonus: hb });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      if (E(a, 1) && s.fracPV() <= 0.5) s.hit(a, a.atk * PJ(a, "e1.valeur", 0.4), "ice", [["boss", 1, 0]], { kind: "other", attack: false });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};
function hertaTalent(s) {
  const h = s.get("herta");
  if (!h || s.hertaPhase === s.phase || s.fracPV() > 0.5 || s.hertaEnCours) return;
  s.hertaPhase = s.phase;
  s.hertaEnCours = true;
  s.hit(h, h.atk * PJ(h, "talent.mult", nv(h, 0.4, "Talent")), "ice", AOE(PJ(h, "talent.robustesse", 5)), { kind: "fua", dmg_bonus: E(h, 4) ? PJ(h, "e4.valeur", 0.1) : 0 });
  s.gain(h, PJ(h, "talent.energie", 5)); // énergie de l'ATQ de suivi : 5 (AvatarSkillConfig 101304 SPBase 5)
  if (E(h, 2)) h.cr += h.e2N < 5 ? PJ(h, "e2.valeur", 0.03) : 0, (h.e2N = (h.e2N || 0) + 1);
  s.hertaEnCours = false;
}

/* --- Saber --- énergie 360 (excédent 120, E6 200 ; 60 % au départ). Résonance cardinale : 1 au
 * départ, +3 par ultime allié (et DGT +60 % 2 tours), +3 par compétence qui ne la consomme pas ;
 * une compétence qui remplit l'énergie en la consommant : +14 % par point, +8 énergie par point.
 * Déluge de magie (départ, après la renforcée) : +1 PC et action immédiate à cette occasion.
 * Ultime 280 % sur tous + 10 × 110 %, puis ATQ normale renforcée 150 % sur tous (+2 Résonance).
 * Traces : CRIT +20 % ; DGT CRIT +50 % 2 tours après la compétence, +4 % par point obtenu (8).
 * E1 ultime +60 %, +1 point après ATQ normale / compétence ; E2 DÉF ignorée 1 % par point (15) ;
 * E4 PÉN vent +8 % (+4 % par ultime, 3) ; E6 ultime PÉN vent +20 %. */
function saberRes(s, a, n) {
  a.res += n;
  a.resGagnes = Math.min(15, (a.resGagnes || 0) + n);
}
function saberUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = Math.min(E(a, 6) ? PJ(a, "e6.plafond", 200) : T(a, 2) ? PJ(a, "a4.plafond", 120) : 0, Math.max(0, a.energy - a.ecost)) + PJ(a, "ult.energie", 5); // trace « Bénédiction du lac »
    const opt = { kind: "ult", dmg_bonus: E(a, 1) ? PJ(a, "e1.valeur", 0.6) : 0, res_pen: (E(a, 6) ? PJ(a, "e6.valeur", 0.2) : 0), extra_mult: a.ultX2 ? 2 : 1 }; // ultX2 : ATQ conjointe de Gilgamesh (200 % des DGT initiaux)
    a.ultX2 = false;
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2.8, "Ultra")), "wind", AOE(PJ(a, "ult.robustesse", 40)), opt); // robustesse 40 par cible (AvatarSkillConfig 101403 ShowStanceList [60,120,0] ; Skill03 : 1re frappe = Stance_All)
    for (let i = 0; i < PJ(a, "ult.cumuls", 10); i++) s.hit(a, a.atk * PJ(a, "ult.mult2", nv(a, 1.1, "Ultra")), "wind", [[cibleAlea(s), 1, PJ(a, "ult.robustesse2", 2)]], { ...opt, attack: false }); // 10 frappes aléatoires : robustesse 2 = Stance_One (20) × _S03_Stance_Ratio (1 / #Skill03_P3_Count = 1/10), Avatar_Saber_00_Ability Skill03
    a.renf = true;
    a.e4N = Math.min(3, (a.e4N || 0) + 1);
    // E6, texte du jeu : au 1er ultime du combat, +300 énergie fixes ; ensuite 1 fois tous les 3 ultimes
    if (E(a, 6)) {
      if ((a.ultsE6 || 0) % 3 === 0) a.energy += PJ(a, "e6.energie", 300);
      a.ultsE6 = (a.ultsE6 || 0) + 1;
    }
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.saber = {
  make: (s, st) => {
    const u = unit("saber", "wind", st, { energy: st.traces && st.traces[2] === false ? 180 : 216, ecost: 360, res: 1, deluge: true }); // trace « Bénédiction du lac » : 60 %
    if (T(u, 1)) u.cr += 0.2; // trace « Chevalier du dragon »
    return u;
  },
  ult: saberUlt,
  turn(s, a) {
    saberUlt(s, a);
    const cdTrace = !T(a, 3) ? 0 : PJ(a, "a6.valeur2", 0.04) * Math.min(8, a.resGagnes || 0) + ((a.buffs.saberCd || 0) > 0 ? PJ(a, "a6.valeur", 0.5) : 0); // trace « Couronne de l'étoile »
    const opt = { cd_bonus: cdTrace, def_ign: E(a, 2) ? PJ(a, "e2.valeur", 0.01) * (a.resGagnes || 0) : 0, res_pen: E(a, 4) ? PJ(a, "e4.valeur", 0.08) + PJ(a, "e4.valeur2", 0.04) * (a.e4N || 0) : 0 };
    if (a.renf) {
      a.renf = false;
      saberRes(s, a, PJ(a, "atq-renforcee.cumuls", 2));
      s.hit(a, a.atk * PJ(a, "atq-renforcee.mult", nv(a, 1.5, "Normal")), "wind", AOE(PJ(a, "atq-renforcee.robustesse", 20)), { kind: "basic", ...opt });
      a.deluge = true;
      s.gain(a, PJ(a, "atq-renforcee.energie", 30)); // énergie 30 (AvatarSkillConfig 101408 SPBase 30)
      s.gagnePC(); // rend 1 PC (101408 BPAdd 1)
      a.lastBasic = true;
      return;
    }
    if (s.peutPC()) {
      s.depensePC();
      const remplit = a.res > 0 && a.energy + a.res * nv(a, 8, "Talent") >= a.ecost;
      const m = PJ(a, "comp.mult", nv(a, 1.5, "BPSkill")) + (remplit ? (PJ(a, "comp.valeur", nv(a, 0.14, "BPSkill")) + (E(a, 2) ? PJ(a, "e2.valeur2", 0.07) : 0)) * a.res : 0); // E2, texte du jeu : +7 % de plus par point de Résonance consommé
      s.hit(a, a.atk * m, "wind", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", 0.5, 10], ["R", 0.5, 10]], { kind: "skill", ...opt });
      if (remplit) {
        s.gain(a, a.res * nv(a, 8, "Talent") / (1 + (a.err || 0)));
        a.res = 0;
        if (a.deluge) {
          a.deluge = false;
          s.gagnePC();
          a.av = 0;
        }
      } else saberRes(s, a, PJ(a, "comp.cumuls", 3));
      if (E(a, 1)) saberRes(s, a, 1);
      a.buffs.saberCd = 2;
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "wind", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", ...opt });
      if (E(a, 1)) saberRes(s, a, 1);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Topaz et Compti --- Compti (invocation, VIT 80, non ciblable) : ATQ de suivi 150 % ATQ de
 * Topaz sur la cible de Reconnaissance de dette (DGT d'ATQ de suivi subis +50 %). Compétence :
 * Reconnaissance de dette + Compti frappe (suivi). ATQ normale = ATQ de suivi (trace). Ultime :
 * Inflation exponentielle (Compti +150 %, DGT CRIT +25 %, avance de 50 % quand la cible subit une
 * ATQ normale / compétence / ultime allié, 2 attaques ; E6 : 3, PÉN feu +10 %), +10 énergie à
 * Topaz par attaque de Compti renforcé (trace). Talent : Compti avance de 50 % quand la cible
 * subit un suivi allié. E1 Débiteur (DGT CRIT des suivis +25 %, 2 cumuls) ; E2 +5 énergie par
 * action de Compti ; E4 Topaz avance de 20 % au tour de Compti. */
function comptiFrappe(s, t) {
  const inf = t.inflation > 0;
  if (t.techEnergie) { s.gain(t, t.techEnergie); t.techEnergie = 0; } // technique : +60 énergie (1re attaque de Compti)
  s.comptiEnCours = true;
  s.hit(t, t.atk * (PJ(t, "talent.mult", nv(t, 1.5, "Talent")) + (inf ? PJ(t, "ult.mult", nv(t, 1.5, "Ultra")) : 0)), "fire", [["boss", 1, PJ(t, "talent.robustesse", 20)]], { kind: "fua", dmg_bonus: T(t, 2) && s.hasWeak("boss", "fire") ? PJ(t, "a4.valeur", 0.15) : 0, cd_bonus: inf ? PJ(t, "ult.valeur", nv(t, 0.25, "Ultra")) : 0, res_pen: inf && E(t, 6) ? PJ(t, "e6.valeur", 0.1) : 0 }); // le Débiteur (E1) est appliqué dans hit() pour toutes les ATQ de suivi
  s.comptiEnCours = false;
  if (inf) {
    t.inflation -= 1;
    if (T(t, 3)) s.gain(t, PJ(t, "a6.energie", 10)); // trace « Loi du marché »
  }
}
function topazUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    a.inflation = PJ(a, "ult.cumuls", 2) + (E(a, 6) ? PJ(a, "e6.valeur2", 1) : 0);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.topaz = {
  make: (s, st) => {
    const u = unit("topaz", "fire", st, { energy: 65, ecost: 130, inflation: 0 });
    const c = new U({ name: "compti", elem: "fire", hp: 1, spd: 80, energy: null, owner: u });
    s.compti = c;
    s.extra.push(c);
    s.g.dette = true;
    return u;
  },
  ult: topazUlt,
  turn(s, a) {
    topazUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.g.dette = true;
      comptiFrappe(s, a);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      // Trace « Décroissance » : l'ATQ normale compte comme une ATQ de suivi ; « Turbulences financières » : +15 % contre une Faiblesse au feu.
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: T(a, 1) ? "fua" : "basic", commeBasique: true, dmg_bonus: T(a, 2) && s.hasWeak("boss", "fire") ? PJ(a, "a4.valeur", 0.15) : 0 });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};
KITS.compti = {
  make: () => null,
  ult: () => {},
  turn(s, c) {
    const t = c.owner;
    if (E(t, 4)) fwd(s, t, PJ(t, "e4.avance", 0.2));
    s.comptiTour = true;
    comptiFrappe(s, t);
    s.comptiTour = false;
    if (E(t, 2)) s.gain(t, PJ(t, "e2.energie", 5));
  },
};

/* --- Ellen et Requinbou (collab Zenless Zone Zero, jeu 4.8) --- (Avatar_Ellen_00_Ability, AvatarSkillConfigLD 1514xx)
 * Énergie 240. Morsure à pleines dents (6 max) : +1 AVANT chaque ATQ normale / compétence / ultime d'un personnage allié (la Plongée d'Ellen n'en donne pas).
 * Traces de morsure : un seul ennemi à la fois, DGT d'ATQ normale subis +20 % ; posées d'office sur l'ennemi aux PV les plus hauts s'il n'y en a plus.
 * Compétence : 400 % / 240 % aux adjacents, +1 Morsure. Ultime : 400 % sur tous, +240 % sur la cible marquée. Plongée en mer de glace (ATQ normale,
 * dès 3 Morsures, les consomme toutes) : 400 % / 240 %, + 1 rebond de 200 % par Morsure au-delà de 3 ; ne rend pas de PC.
 * Requinbou (VIT 200) : ATQ de suivi 600 % de l'ATQ d'Ellen sur la cible marquée. Connexion n° 0 avec Astra Yao : voir connexionEllen / connexionAstra. */
const nomAstra = "astrayao";
/** Alliés dont les fichiers posent un effet de type « Buff » sur leurs coéquipiers (AvatarStatusConfig, StatusType Buff), avec l'état où il est actif. */
const DONNEURS_BONUS = {
  astrayao: (s, x) => x.arc > 0 || x.syncope > 0 || (s.g.astraZone > 0 && E(x, 6)),
  robin: (s) => s.g.robin > 0 || s.g.conc > 0, ruanmei: () => true, // VIT +10 % : permanent (Passive_SpeedUp)
  sunday: (s, x, e) => s.g.sun_t === e.name && (s.g.sun > 0 || s.g.beat > 0 || s.g.sunCr > 0),
  bronya: (s, x, e) => (s.g.bron > 0 && s.g.bron_t === e.name) || (e.buffs.bronUlt || 0) > 0,
  tingyun: (s, x, e) => (s.g.benedit > 0 && s.g.beni === e.name) || (e.buffs.tingUlt || 0) > 0,
  sparkle: (s, x, e) => s.g.sparkT === e.name || e.sparkProp > 0 || s.g.enigme > 0 || T(x, 3),
  tribbie: (s) => s.g.numi > 0, cerydra: (s, x, e) => s.g.deco === e.name,
  huohuo: (s, x, e) => (e.buffs.huoAtk || 0) > 0 || s.g.divine > 0 || x.divine > 0,
  hanya: (s, x, e) => (e.buffs.hanyaUlt || 0) > 0 || (e.buffs.hanyaDgt || 0) > 0, yukong: (s) => s.g.cordes > 0, asta: (s, x) => x.charge > 0,
  aventurine: (s, x, e) => (e.shield || 0) > 0, gepard: (s, x, e) => (e.shield || 0) > 0, march: (s, x, e) => (e.shield || 0) > 0,
  march7p: (s, x, e) => (e.buffs.m7pBouclier || 0) > 0, danhengpt: (s, x, e) => (e.shield || 0) > 0 || s.g.alterEgo === e.name, mcpreserv: () => true,
  luocha: (s, x, e) => E(x, 1) && (x.buffs.field || 0) > 0, gallagher: () => false, fuxuan: (s) => s.g.matrice > 0, bailu: (s, x, e) => e.revig > 0,
  lynx: (s, x, e) => !!(e.hot && e.hot.tours > 0), natasha: (s, x, e) => !!(e.hot && e.hot.tours > 0), hyacine: (s, x) => x.petrichor > 0 || !!s.ica,
  fugue: (s, x, e) => s.g.priere === e.name, dahlia: (s) => s.g.dahZone > 0, rmc: (s, x, e) => s.g.mem > 0 && s.g.memCible === e.name,
  cyrene: () => true, gilgamesh: (s, x) => T(x, 3), himekonova: (s, x) => x.semaphore > 0, robinest: (s, x) => !!x.liesse, mcharmo: (s) => s.g.soutienScene > 0,
  welt: (s) => false, pearl: () => true, castorice: (s) => s.g.nwEquipe > 0,
};
function ellenDonneurs(s, a) {
  let n = 0;
  for (const x of s.allies) if (x !== a && x.alive && !x.mem && DONNEURS_BONUS[x.name] && DONNEURS_BONUS[x.name](s, x, a)) n += 1;
  return Math.min(PJ(a, "a2.max", 2), n);
}
/** Cible sous Traces de morsure ; s'il n'y en a plus, l'ennemi qui a le plus de PV la reçoit. */
function ellenMarque(s) {
  if (!s.enc) { s.g.morsure = "boss"; return "boss"; }
  let e = s.g.morsure;
  if (!e || !e.alive || !s.enc.vivants().includes(e)) {
    e = null;
    for (const x of s.enc.vivants()) if (!x.inselectable && (!e || x.hp > e.hp)) e = x;
    s.g.morsure = e;
  }
  return e;
}
/** Avance d'Ellen. Pendant son propre tour, elle compte à la fin de celui-ci (sa jauge n'est relancée qu'à ce moment). */
function ellenAvance(s, a, p) {
  if (a.enTour) a.avFin = (a.avFin || 0) + p; else fwd(s, a, p);
}
/** Morsures ; au-delà de 6, trace « Mode plongée » : action avancée de 10 % par point, 2 fois par tour. */
function ellenMorsure(s, a, n) {
  if (!a || !a.alive || !(n > 0)) return;
  const max = PJ(a, "talent.max", 6);
  for (let i = 0; i < n; i++) {
    if (a.morsures < max) a.morsures += 1;
    else if (T(a, 2) && a.avA4 < PJ(a, "a4.max", 2)) { a.avA4 += 1; ellenAvance(s, a, PJ(a, "a4.avance", 0.1)); }
  }
}
/** Capacité (ATQ normale, compétence, ultime) d'un autre personnage allié : +1 Morsure. */
function ellenAllie(s, u) {
  const el = s.get("ellen");
  if (el && u !== el && !u.mem && !u.owner && s.allies.includes(u)) ellenMorsure(s, el, PJ(el, "talent.cumuls", 1));
}
const capCollab = (s, a) => `${a.name}#${(s.nCap = (s.nCap || 0) + 1)}`;
/** Attaque de Requinbou : E2 et trace « Bonnes manières de table » (+1 Morsure après l'attaque). */
function requinbouFrappe(s, a) {
  if (!a.alive || (s.enc && s.enc.finie)) return;
  const e = ellenMarque(s);
  if (!e) return;
  s.say(`Requinbou attaque (${a.morsures} Morsures)`);
  if (E(a, 2)) { ellenMorsure(s, a, 1); a.e2Cd = true; }
  s.hit(a, a.atk * PJ(a, "talent.mult", nv(a, 6, "Talent")), "ice", [[s.enc ? s.enc.cleDe(e) : e, 1, PJ(a, "talent.robustesse", 10)]], { kind: "fua", cap: capCollab(s, a) });
  s.gain(a, PJ(a, "talent.energie", 5));
  if (T(a, 3)) ellenMorsure(s, a, PJ(a, "a6.cumuls", 1));
}
/** Plongée en mer de glace. combo : version de Connexion n° 0 (3 rebonds, ne consomme rien, ne déplace pas la marque). */
function ellenPlongee(s, a, combo = false) {
  if (!a.alive || (s.enc && s.enc.finie)) return;
  const e = combo ? ellenMarque(s) : ellenCiblePlongee(s, a);
  if (!e) return;
  if (!combo) s.g.morsure = e;
  if (s.enc) s.enc.cible = e;
  s.say(`Ellen : Plongée en mer de glace (${combo ? "Connexion n° 0" : `${a.morsures} Morsures`})`);
  const n = combo ? 6 : a.morsures, rebonds = combo ? 3 : Math.max(0, n - 3);
  if (!combo) a.morsures = 0;
  const cap = capCollab(s, a);
  const o = { kind: "basic", cap, cd_bonus: a.e2Cd ? PJ(a, "e2.valeur", 0.4) : 0, def_ign: E(a, 4) ? PJ(a, "e4.valeur", 0.24) : 0,
    res_pen: (E(a, 1) ? PJ(a, "e1.valeur", 0.2) : 0) + (E(a, 6) ? PJ(a, "e6.valeur", 0.2) : 0) };
  a.e2Cd = false;
  const zone = s.enc ? [s.enc.slot("boss"), s.enc.slot("L"), s.enc.slot("R")].filter(Boolean) : ["boss", "L", "R"];
  s.hit(a, a.atk * PJ(a, "plongee.mult", nv(a, 4, "Normal")), "ice", [["boss", 1, PJ(a, "plongee.robustesse", 20)], ["L", 0.6, 10], ["R", 0.6, 10]], o);
  const m = PJ(a, "plongee.mult2", nv(a, 2, combo ? "Talent" : "Normal"));
  for (let i = 0; i < rebonds; i++) {
    const v = s.enc ? zone.filter((x) => x.alive) : zone;
    s.hit(a, a.atk * m, "ice", [[v.length ? s.choice(v) : cibleAlea(s), 1, 5]], { ...o, attack: false });
  }
  s.gain(a, PJ(a, "plongee.energie", 20));
  if (!combo && E(a, 1) && n >= 6) ellenAvance(s, a, PJ(a, "e1.avance", 0.25));
  if (E(a, 2)) requinbouFrappe(s, a);
}
/** Cible de la Plongée en auto-combat : AddpP_Common_SelfNeighbour × 2 (Avatar_Ellen_00_ComplexSkillAI, Skill11). */
function ellenCiblePlongee(s, a) {
  return s.enc ? s.enc.noteCible(a, { voisins: 2 }).mieux || ellenMarque(s) : "boss";
}
/** Mâchoire tranchante de Connexion n° 0 : +1 Morsure de plus, sans PC. */
function ellenMachoire(s, a, combo = false) {
  if (!a.alive || (s.enc && s.enc.finie)) return;
  s.say(`Ellen : Mâchoire tranchante${combo ? " (Connexion n° 0)" : ""}`);
  ellenMorsure(s, a, 1 + (combo ? 1 : 0));
  const e = combo ? ellenMarque(s) : null;
  if (e && s.enc) s.enc.cible = e;
  s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", cap: capCollab(s, a) });
  s.gain(a, PJ(a, "atq.energie", 20));
}
/** E6, Heure du festin : 1 cumul consommé → +6 Morsures et 1 tour supplémentaire. */
function ellenFestin(s, a) {
  if (!(a.festin > 0) || !a.alive || (s.enc && s.enc.finie)) return;
  a.festin -= 1;
  ellenMorsure(s, a, PJ(a, "e6.cumuls", 6));
  tourSupFile(s, a);
}
/** Connexion n° 0 : les malus de contrôle du partenaire sont dissipés, puis les capacités s'enchaînent. */
function dissiperControle(s, u) {
  if (u.malus && u.malus.length) u.malus = u.malus.filter((m) => !(m.controle || BLOQUANTS.has(m.type)));
}
function partenaireConnexion(s, nom) {
  const x = s.get(nom);
  return x && x.alive && !x.parti ? x : null;
}
function connexionEllen(s, a) {
  const y = partenaireConnexion(s, nomAstra);
  if (!y || !a.alive || (s.enc && s.enc.finie)) return;
  dissiperControle(s, y);
  if (s.enc && allieBloque(y)) return;
  ellenPlongee(s, a, true);
  astraMenuet(s, y);
  tourSupFile(s, y);
  ellenFestin(s, a);
}
function connexionAstra(s, y) {
  const a = partenaireConnexion(s, "ellen");
  if (!a || !y.alive || (s.enc && s.enc.finie)) return;
  dissiperControle(s, a);
  if (s.enc && allieBloque(a)) return;
  astraCadence(s, y, true);
  ellenMachoire(s, a, true);
  ellenPlongee(s, a, true);
  ellenFestin(s, a);
}
/** Tour supplémentaire ; si un autre est déjà en cours, il est joué juste après. */
function tourSupFile(s, u) {
  if (s.tourSupEnCours) { (s.supAttente ||= []).push(u); return; }
  tourSup(s, u);
}
function ellenUlt(s, a, free = false) {
  if (!free && a.energy < a.ecost) return;
  if (!free) a.energy = PJ(a, "ult.energie", 5);
  s.say("Ellen : ultime");
  ellenMorsure(s, a, 1);
  const e = ellenMarque(s);
  const cap = capCollab(s, a);
  s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 4, "Ultra")), "ice", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult", cap });
  if (e && (!s.enc || e.alive)) s.hit(a, a.atk * PJ(a, "ult.mult2", nv(a, 2.4, "Ultra")), "ice", [[e, 1, 0]], { kind: "ult", cap, attack: false });
  if (E(a, 6)) a.festin = Math.min(2, (a.festin || 0) + 1);
  mom(s, a);
  tribbieFua(s, a);
  connexionEllen(s, a);
}
KITS.ellen = {
  make: (s, st) => {
    const u = unit("ellen", "ice", st, { energy: 120, ecost: 240, morsures: 0, avA4: 0, festin: 0 });
    if (T(u, 2)) u.morsures = PJ(u, "a4.cumuls", 3);
    const c = new U({ name: "requinbou", elem: "ice", hp: 1, spd: PJ(u, "talent.vit", 200), energy: null, owner: u });
    s.requinbou = c;
    s.extra.push(c);
    return u;
  },
  ult: ellenUlt,
  turn(s, a) {
    ellenUlt(s, a);
    if (s.enc && s.enc.finie) return;
    // Auto-combat (ChargeGate) : Plongée à 6 Morsures ; sinon compétence s'il y a un PC ; sinon Plongée dès 3 Morsures ; sinon ATQ normale.
    const pret = a.morsures >= 3;
    if (a.morsures >= 6 || (pret && !s.peutPC())) {
      ellenPlongee(s, a);
      a.lastBasic = true;
    } else if (s.peutPC()) {
      s.depensePC();
      s.say("Ellen : Blizzard du jour (compétence)");
      ellenMorsure(s, a, 1); // talent
      if (s.enc) { const e = s.enc.noteCible(a, { fort: 3 }).mieux; if (e) s.enc.cible = e; }
      s.g.morsure = s.enc ? s.enc.slot("boss") : "boss";
      ellenMorsure(s, a, PJ(a, "comp.cumuls", 1));
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 4, "BPSkill")), "ice", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", 0.6, 10], ["R", 0.6, 10]], { kind: "skill", cap: capCollab(s, a) });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      if (s.enc) { const e = ellenMarque(s); if (e) s.enc.cible = e; } // IA : la cible marquée d'abord (Ellen_HuntMarkTarget, 10 000)
      ellenMachoire(s, a);
      s.gagnePC();
      a.lastBasic = true;
    }
  },
};
KITS.requinbou = {
  make: () => null,
  ult: () => {},
  turn(s, c) { requinbouFrappe(s, c.owner); },
};

/* --- Astra Yao (collab Zenless Zone Zero, jeu 4.8) --- (Avatar_Astra_00_Ability, AvatarSkillConfigLD 1515xx)
 * Énergie 240. Compétence : ATQ de tous + 24 % de son ATQ (hors part convertie) + 300, 3 tours comptés au DÉBUT de ses tours ; tant qu'elle dure, l'ATQ normale
 * devient Cadence en cascade (160 % sur tous, énergie 30, +1 PC). Ultime : zone 4 tours (posée avant les DGT) : DGT subis +32 %, et 40 % de son ATQ en DGT
 * additionnels sur chaque cible touchée par l'ATQ normale d'un personnage. Syncope : +1 par attaque alliée, 10 max, DGT d'ATQ normale de tous +5 % par cumul. */
function astraSyncope(s, y, n) {
  y.syncope = Math.min(PJ(y, "talent.max", 10), (y.syncope || 0) + n);
  y.syncopeT = PJ(y, "talent.duree", 3);
}
/** Gain de Syncope avant les DGT d'une attaque alliée : une fois par attaque (pas par coup). */
function astraAvantAttaque(s, a, kind, o) {
  const y = s.get(nomAstra);
  if (!y || !y.alive) return;
  const cle = o.cap || `${a.name}|${kind}|${s.nActions || 0}|${s.nSup || 0}|${Math.round(s.t || 0)}`;
  if (y.derAtq === cle) return;
  y.derAtq = cle;
  astraSyncope(s, y, 1 + (T(y, 3) && (kind === "basic" || o.commeBasique) ? PJ(y, "a6.cumuls", 1) : 0));
}
/** Après une ATQ normale d'un personnage dans la zone : DGT additionnels sur chaque cible touchée ; E1 : DGT réels = 24 % de l'attaque. */
function astraApresNormale(s, a, kind, o, targets, total) {
  const y = s.get(nomAstra);
  if (!y || !y.alive || !(s.g.astraZone > 0) || a.mem || !s.allies.includes(a) || s.astraEnCours) return 0;
  s.astraEnCours = true;
  let plus = 0;
  const cle = o.cap || `${a.name}|${s.nActions || 0}|${s.nSup || 0}`;
  if (y.cleNormale !== cle) { y.cleNormale = cle; y.vues = new Set(); }
  const cibles = [...new Set(targets.map(([t]) => (s.enc ? s.enc.slot(t) || t : t)))].filter((t) => !s.enc || (typeof t === "object" && t.max));
  if (E(y, 1) && total > 0) {
    const vis = s.enc ? cibles.filter((e) => e.alive).sort((p, q) => q.hp - p.hp)[0] : "boss";
    const d = PJ(y, "e1.valeur", 0.24) * total;
    if (vis) { if (s.enc) s.enc.degats(vis, d); else s.pool -= d; (s.dgtPar ||= {})[a.name] = (s.dgtPar[a.name] || 0) + d; plus += d; }
  }
  for (const e of cibles) {
    if (y.vues.has(e) || (s.enc && !e.alive)) continue;
    y.vues.add(e);
    s.hit(y, y.atk * PJ(y, "ult.mult2", nv(y, 0.4, "Ultra")), "quantum", [[e, 1, 0]], { kind: "other", attack: false });
  }
  s.astraEnCours = false;
  return plus;
}
/** ATQ d'Astra à l'instant, sans la part convertie (OnAbilityPropertyChange : AttackAddedRatio, AttackDelta et AttackConvert relancent le calcul). */
function atkAstra(s, y) {
  let p = 0;
  const b = y.buffs, g = s.g, q = (n) => (s.has(n) ? s.get(n) : null);
  if ((b.lcAtkNormale || 0) > 0) p += y.lcAtkNormale;
  if ((b.lcEpicentre || 0) > 0) p += y.lcEpicentre || 0;
  const as = q("asta"), br = q("bronya"), lu = q("luocha"), yk = q("yukong"), ha = q("hanya"), sk = q("sparkle");
  if (as && as.charge > 0) p += PJ(as, "talent.valeur", nv(as, 0.14, "Talent")) * as.charge;
  if (br && (b.bronUlt || 0) > 0) p += PJ(br, "ult.valeur", nv(br, 0.55, "Ultra"));
  if (lu && E(lu, 1) && (lu.buffs.field || 0) > 0) p += 0.2;
  if (yk && g.cordes > 0) p += PJ(yk, "comp.valeur", nv(yk, 0.8, "BPSkill"));
  if (ha && (b.hanyaUlt || 0) > 0) p += PJ(ha, "ult.valeur", nv(ha, 0.6, "Ultra"));
  if (sk && T(sk, 3)) p += PJ(sk, "a6.valeur", sk.renforce ? 0.45 : 0.15);
  if ((b.huoAtk || 0) > 0) p += y.huoAtk || 0.4;
  return y.atk + p * y.batk;
}
/** Bonus d'Astra sur un coup allié : { atk plate, dmg, cd, pen, vuln }. */
function astraBonus(s, a, owner, kind, o) {
  const y = s.get(nomAstra), r = { atk: 0, dmg: 0, cr: 0, cd: 0, pen: 0, vuln: 0 };
  if (!y) return r;
  if (y.alive) {
    if (y.arc > 0) r.atk = atkAstra(s, y) * (PJ(y, "comp.valeur", nv(y, 0.24, "BPSkill")) + (E(y, 2) ? PJ(y, "e2.valeur", 0.12) : 0)) + PJ(y, "comp.valeur2", nv(y, 300, "BPSkill"));
    if (y.syncope > 0) {
      if (kind === "basic" || o.commeBasique) r.dmg += PJ(y, "talent.valeur", nv(y, 0.05, "Talent")) * y.syncope;
      if (T(y, 3)) r.dmg += PJ(y, "a6.valeur", 0.4);
      if (E(y, 2)) r.cd += Math.min(0.4, PJ(y, "e2.valeur2", 0.04) * y.syncope);
    }
    if (a === y && T(y, 1)) {
      r.cr += PJ(y, "a2.valeur", 0.5);
      r.cd += Math.min(PJ(y, "a2.max", 2), PJ(y, "a2.valeur2", 0.2) * Math.max(0, Math.floor((atkAstra(s, y) - 2000) / 200 + 1e-9)));
    }
    if (s.g.astraZone > 0) {
      r.vuln += PJ(y, "ult.valeur", nv(y, 0.32, "Ultra"));
      if (E(y, 6)) r.pen += PJ(y, "e6.valeur", 0.2);
    }
  }
  return r;
}
function astraComp(s, y) {
  y.arc = PJ(y, "comp.duree", 3);
  s.say("Astra Yao : compétence (ATQ de l'équipe)");
}
/** Cadence en cascade ; combo : version de Connexion n° 0, sans PC. */
function astraCadence(s, y, combo = false) {
  if (!y.alive || (s.enc && s.enc.finie)) return;
  s.say(`Astra Yao : Cadence en cascade${combo ? " (Connexion n° 0)" : ""}, Syncope ${y.syncope}`);
  if (combo) ellenAllie(s, y);
  s.hit(y, y.atk * PJ(y, "cadence.mult", nv(y, 1.6, "Normal")) * (E(y, 4) ? 1 + PJ(y, "e4.valeur", 0.6) : 1), "quantum", AOE(PJ(y, "cadence.robustesse", 20)), { kind: "basic", cap: capCollab(s, y) });
  s.gain(y, PJ(y, "cadence.energie", 30));
  if (T(y, 2)) s.gain(y, E(y, 1) ? PJ(y, "e1.energie", 20) : PJ(y, "a4.energie", 10));
  if (!combo) s.gagnePC();
}
/** Doux menuet (Connexion n° 0) : 180 % / 90 % aux adjacents, énergie 10, sans PC, sur la cible de la Plongée. */
function astraMenuet(s, y) {
  if (!y.alive || (s.enc && s.enc.finie)) return;
  s.say("Astra Yao : Doux menuet (Connexion n° 0)");
  ellenAllie(s, y);
  const e = ellenMarque(s);
  if (e && s.enc) s.enc.cible = e;
  s.hit(y, y.atk * PJ(y, "menuet.mult", nv(y, 1.8, "Normal")), "quantum", [["boss", 1, 20], ["L", 0.5, 10], ["R", 0.5, 10]], { kind: "basic", cap: capCollab(s, y) });
  s.gain(y, PJ(y, "menuet.energie", 10));
}
function astraUlt(s, y, free = false) {
  if (!free && y.energy < y.ecost) return;
  if (!free) y.energy = PJ(y, "ult.energie", 5);
  s.say("Astra Yao : ultime, zone déployée");
  s.g.astraZone = PJ(y, "ult.duree", 4);
  s.hit(y, y.atk * PJ(y, "ult.mult", nv(y, 3.2, "Ultra")) * (E(y, 4) ? 1 + PJ(y, "e4.valeur2", 1) : 1), "quantum", AOE(PJ(y, "ult.robustesse", 20)), { kind: "ult", cap: capCollab(s, y) });
  if (E(y, 6)) { if ((y.nUlt || 0) % PJ(y, "e6.cumuls", 4) === 0) y.energy += PJ(y, "e6.energie", 240); y.nUlt = (y.nUlt || 0) + 1; }
  mom(s, y);
  tribbieFua(s, y);
  if (s.allies.some((x) => x.name === "ellen")) connexionAstra(s, y);
  else s.gain(y, PJ(y, "connexion.energie", 40));
}
KITS[nomAstra] = {
  make: (s, st) => {
    const u = unit(nomAstra, "quantum", st, { energy: 120, ecost: 240, arc: 0, syncope: 0, syncopeT: 0 });
    if (E(u, 6)) { u.syncope = PJ(u, "e6.valeur2", 10); u.syncopeT = 3; }
    return u;
  },
  ult: astraUlt,
  turn(s, y) {
    astraUlt(s, y);
    if (s.enc && s.enc.finie) return;
    if (y.arc > 0) {
      astraCadence(s, y);
      y.lastBasic = true;
    } else if (s.peutPC()) {
      s.depensePC();
      astraComp(s, y);
      s.gain(y, PJ(y, "comp.energie", 30));
      y.lastSkill = true;
    } else {
      s.hit(y, y.atk * PJ(y, "atq.mult", nv(y, 1, "Normal")), "quantum", [["boss", 1, PJ(y, "atq.robustesse", 10)]], { kind: "basic", cap: capCollab(s, y) });
      s.gagnePC();
      s.gain(y, PJ(y, "atq.energie", 20));
      y.lastBasic = true;
    }
  },
};
/** Début du tour (Ellen, Astra) : E1 d'Ellen ; durées d'Astra comptées ici, pas à la fin du tour. */
function collabDebutTour(s, u) {
  if (u.name === "ellen") {
    u.enTour = true;
    if (E(u, 1)) ellenMorsure(s, u, PJ(u, "e1.cumuls", 4));
  }
  if (u.name === nomAstra) {
    if (u.arc > 0) u.arc -= 1;
    if (s.g.astraZone > 0) s.g.astraZone -= 1;
    if (u.syncopeT > 0 && --u.syncopeT <= 0) u.syncope = 0;
  }
}
/** Fin du tour d'Ellen : Heure du festin (E6), puis avances gagnées pendant le tour et compteur de « Mode plongée » remis à zéro. */
function ellenFinTour(s, a) {
  ellenFestin(s, a);
  a.enTour = false;
  a.avA4 = 0;
  if (a.avFin) { const p = a.avFin; a.avFin = 0; fwd(s, a, p); }
}

/* --- Jing Yuan --- Seigneur de la foudre (VIT 60 + 10 par frappe au-delà de 3 ; 3 frappes de
 * base, +2 par compétence, +3 par ultime, 10 max) : chaque frappe = ATQ de suivi 66 % sur un
 * ennemi aléatoire, 25 % aux adjacents (E1 : 50 %). Traces : ≥ 6 frappes → DGT CRIT +25 % ;
 * +15 énergie au départ ; CRIT +10 % 2 tours après la compétence. E2 DGT de Jing Yuan +20 %
 * 2 tours après le Seigneur ; E4 +2 énergie par frappe ; E6 DGT subis +12 % par frappe (3). */
function seigneurFrappes(s, j, n, tours = 0) {
  const sg = s.seigneur;
  const cap = j.ex ? PJ(j, "ex.plafond", 30) : PJ(j, "talent.plafond", 10); // Ex, texte du jeu : la limite de frappes par action augmente de 20
  const delta = Math.max(0, Math.min(cap, sg.frappes + n)) - sg.frappes;
  sg.frappes += delta;
  changerVit(sg, PJ(j, "talent.vit", 10) * delta);
  if (j.ex && tours > 0 && delta > 0) (sg.boosts ||= []).push({ n: delta, t: tours }); // Ex : les frappes de la compétence / l'ultime durent 4 tours (elles ne retombent pas après l'action)
  if (j.ex && delta > 0 && sg.frappes >= cap) sg.av = 0; // Ex : limite atteinte → le Seigneur agit immédiatement
}
/** Ex : au début du tour de Jing Yuan, les frappes en plus arrivées au bout de leurs 4 tours disparaissent. */
function seigneurExpire(s, j) {
  const sg = s.seigneur;
  if (!j.ex || !sg || !sg.boosts) return;
  for (const b of sg.boosts) b.t -= 1;
  for (const b of sg.boosts.filter((x) => x.t <= 0)) {
    const perdu = Math.min(b.n, Math.max(0, sg.frappes - 3));
    sg.frappes -= perdu;
    changerVit(sg, -PJ(j, "talent.vit", 10) * perdu);
  }
  sg.boosts = sg.boosts.filter((x) => x.t > 0);
}
function jyUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2, "Ultra")), "light", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult", dmg_bonus: (a.buffs.jyE2 || 0) > 0 ? PJ(a, "e2.valeur", 0.2) : 0 });
    seigneurFrappes(s, a, a.ex ? PJ(a, "ex.valeur3", 12) : PJ(a, "ult.cumuls", 3), PJ(a, "ex.duree", 4));
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.jingyuan = {
  make: (s, st) => {
    const u = unit("jingyuan", "light", st, { energy: st.traces && st.traces[2] === false ? 65 : 80, ecost: 130 }); // trace « Savante providence » : +15
    const g = new U({ name: "seigneur", elem: "light", hp: 1, spd: 60, energy: null, owner: u });
    g.frappes = 3;
    s.seigneur = g;
    s.extra.push(g);
    return u;
  },
  ult: jyUlt,
  turn(s, a) {
    seigneurExpire(s, a);
    jyUlt(s, a);
    const e2 = (a.buffs.jyE2 || 0) > 0 ? PJ(a, "e2.valeur", 0.2) : 0;
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1, "BPSkill")), "light", AOE(PJ(a, "comp.robustesse", 10)), { kind: "skill", dmg_bonus: e2 });
      seigneurFrappes(s, a, a.ex ? PJ(a, "ex.valeur2", 6) : PJ(a, "comp.cumuls", 2), PJ(a, "ex.duree", 4));
      a.buffs.jyCr = 3;
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", dmg_bonus: e2 });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};
KITS.seigneur = {
  make: () => null,
  ult: () => {},
  turn(s, g) {
    const j = g.owner;
    const n = g.frappes;
    const adj = PJ(j, "talent.valeur", 0.25) + (E(j, 1) ? PJ(j, "e1.valeur", 0.25) : 0);
    const cr = (j.buffs.jyCr || 0) > 0 && T(j, 3) ? PJ(j, "a6.valeur", 0.1) : 0; // trace « Maréchal de guerre »
    const exDgt = 0; // Ex (+240 % DGT de Jing Yuan) : appliqué dans hit() à toutes ses attaques, frappes du Seigneur comprises
    for (let i = 0; i < n; i++) {
      const c = cibleAlea(s);
      const autres = adjacents(s, c).map((x) => [x, adj, 0]);
      s.g.jyE6 = E(j, 6) ? Math.min(3, i) : 0;
      s.hit(j, j.atk * PJ(j, "talent.mult", nv(j, 0.66, "Talent")), "light", [[c, 1, PJ(j, "talent.robustesse", 5)], ...autres], { kind: "fua", attack: i === 0, cd_bonus: n >= 6 && T(j, 1) ? PJ(j, "a2.valeur", 0.25) : 0, cr_bonus: cr, dmg_bonus: exDgt }); // « Choc de la bataille »
      if (E(j, 4)) s.gain(j, PJ(j, "e4.energie", 2));
    }
    s.g.jyE6 = 0;
    // Retour aux valeurs de base ; en Ex, les frappes de la compétence / de l'ultime encore actives sont conservées
    const garde = j.ex ? (g.boosts || []).reduce((t, b) => t + b.n, 0) : 0;
    const cible = Math.min(g.frappes, 3 + garde);
    changerVit(g, -PJ(j, "talent.vit", 10) * (g.frappes - cible));
    g.frappes = cible;
    if (E(j, 2)) j.buffs.jyE2 = PJ(j, "e2.duree", 2) + 1;
  },
};


/* --- Blade (version renforcée par défaut) --- tout sur les PV max. Compétence : −30 % PV, Vue de
 * l'enfer 3 tours (DGT +40 %, aggro augmentée ; E2 CRIT +15 %), le tour continue. Forêt de lames :
 * −10 % PV, 130 % PV + 52 % aux adjacents (pas de PC). Ultime : PV à 50 %, 150 % PV + 120 % des PV
 * perdus (90 % PV max au plus ; E1 +150 %) et 60 % + 60 % aux adjacents ; compteur remis à 50 %
 * (trace). Talent : +1 charge par coup reçu ou PV dépensés (5 ; E6 4) → ATQ de suivi 130 % PV sur
 * tous (+20 %, +15 énergie, E6 +50 % PV), soin de 25 %. Version d'origine : ATQ + PV (cf. texte). */
function bladeCharge(s, a) {
  a.charges = (a.charges || 0) + 1;
  if (a.charges >= (E(a, 6) ? PJ(a, "e6.cumuls", 4) : PJ(a, "talent.cumuls", 5)) && !s.bladeEnCours) {
    a.charges = 0;
    s.bladeEnCours = true;
    const m = a.renforce ? PJ(a, "talent.mult", nv(a, 1.3, "Talent")) * a.max : nv(a, 0.44, "Talent") * a.atk + nv(a, 1.1, "Talent") * a.max;
    s.hit(a, m + (E(a, 6) ? PJ(a, "e6.valeur", 0.5) * a.max : 0), "wind", AOE(PJ(a, "talent.robustesse", 10)), { kind: "fua", dmg_bonus: T(a, 3) ? PJ(a, "a6.valeur", 0.2) : 0 }); // trace « Cyclone de destruction »
    s.gain(a, PJ(a, "talent.energie", 10) + (T(a, 3) ? PJ(a, "a6.energie", 15) : 0)); // données du jeu : +10 énergie par ATQ de suivi ; trace : +15 « supplémentaires » (corrigé : +10 manquait, et la trace ne valait que si renforcée)
    s.heal(a, PJ(a, "talent.valeur", 0.25) * a.max);
    s.bladeEnCours = false;
  }
}
function bladeUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    const perdu = Math.min(PJ(a, "ult.plafond", 0.9) * a.max, a.perdu || 0);
    if (a.hp > 0.5 * a.max) s.lose(a, a.hp - 0.5 * a.max, true);
    else s.heal(a, 0.5 * a.max - a.hp);
    const r = a.renforce;
    const nvU = nv(a, 1.5, "Ultra") / 1.5; // niveau de l'ultime (E3) : tous les coefficients montent dans le même rapport
    const main = r ? PJ(a, "ult.mult", 1.5 * nvU) * a.max + PJ(a, "ult.mult2", 1.2 * nvU) * perdu : 0.4 * a.atk + a.max + perdu;
    const adj = r ? PJ(a, "ult.mult3", 0.6 * nvU) * a.max + PJ(a, "ult.mult4", 0.6 * nvU) * perdu : 0.16 * a.atk + 0.4 * a.max + 0.4 * perdu;
    s.hit(a, main + (E(a, 1) ? PJ(a, "e1.valeur", 1.5) * perdu : 0), "wind", [["boss", 1, PJ(a, "ult.robustesse", 20)], ["L", adj / main, 20], ["R", adj / main, 20]], { kind: "ult" }); // robustesse 20 (AvatarSkillConfig 120503), et non 30
    a.perdu = r && T(a, 1) ? PJ(a, "a2.valeur", 0.5) * perdu : 0; // trace « Ad vitam æternam »
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.blade = {
  make: (s, st) => unit("blade", "wind", st, { energy: 65, ecost: 130, charges: 0, perdu: 0 }),
  ult: bladeUlt,
  turn(s, a) {
    if (!((a.buffs.enfer || 0) > 0)) a.aggroMult = 1;
    bladeUlt(s, a);
    if (!((a.buffs.enfer || 0) > 0) && s.peutPC()) {
      s.depensePC();
      s.lose(a, a.max * PJ(a, "comp.valeur", 0.3), true);
      a.buffs.enfer = PJ(a, "comp.duree", 3) + 1;
      if (a.renforce) a.aggroMult = 3;
    }
    if ((a.buffs.enfer || 0) > 0) {
      s.lose(a, a.max * PJ(a, "atq-renforcee.valeur", 0.1), true);
      const r = a.renforce;
      const main = r ? PJ(a, "atq-renforcee.mult", nv(a, 1.3, "Normal")) * a.max : 0.4 * a.atk + a.max;
      const adj = r ? PJ(a, "atq-renforcee.mult2", nv(a, 0.52, "Normal")) * a.max : 0.16 * a.atk + 0.4 * a.max;
      s.hit(a, main, "wind", [["boss", 1, PJ(a, "atq-renforcee.robustesse", 20)], ["L", adj / main, 10], ["R", adj / main, 10]], { kind: "basic" });
      s.gain(a, PJ(a, "atq-renforcee.energie", 30));
    } else {
      s.hit(a, a.renforce ? PJ(a, "atq.mult", 0.5) * a.max : a.atk, "wind", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
    }
    a.lastBasic = true;
  },
};

/* --- Yukong --- compétence : 2 cumuls de Rugissement des cordes (ATQ +80 % à tous ; −1 à la fin
 * de chaque tour allié, sauf celui où elle les obtient). Ultime avec Rugissement : CRIT +28 %, DGT
 * CRIT +65 % à tous (tant que le Rugissement dure), 380 %. Talent : ATQ normale +80 % ATQ et
 * robustesse ×2 (1 tour de recharge). Traces : DGT imaginaires des alliés +12 % ; +2 énergie par
 * action alliée sous Rugissement. E1 VIT +10 % 2 tours au départ ; E4 +30 % DGT sous Rugissement ;
 * E6 ultime → +1 cumul. */
function yukongUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    if (a.e2Allies) a.e2Allies.clear(); // E2 : la limite « une fois par allié » est remise à zéro à chaque ultime
    if (E(a, 6)) s.g.cordes = Math.min(2, (s.g.cordes || 0) + PJ(a, "e6.cumuls", 1));
    if (s.g.cordes > 0) s.g.yukongCrit = true;
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 3.8, "Ultra")), "imag", [["boss", 1, 30]], { kind: "ult" });
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.yukong = {
  make: (s, st) => {
    const u = unit("yukong", "imag", st, { energy: 65, ecost: 130 });
    if (E(u, 1)) s.yukongE1 = true;
    return u;
  },
  ult: yukongUlt,
  turn(s, a) {
    if (a.cdTalent > 0) a.cdTalent -= 1; // recharge du talent comptée en tours de Yukong (AvatarSkillConfig 120704 [0,8 ; 1 ; 1] : « après 1 tour », Passive_BonusCD durée 1)
    yukongUlt(s, a);
    if (!(s.g.cordes > 0) && s.peutPC(1)) {
      s.depensePC();
      s.g.cordes = PJ(a, "comp.cumuls", 2);
      s.g.cordesGarde = true;
      // compétence de Yukong : cible « Caster » dans le jeu
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      const t = !(a.cdTalent > 0);
      s.hit(a, a.atk * (PJ(a, "atq.mult", nv(a, 1, "Normal")) + (t ? PJ(a, "talent.valeur", nv(a, 0.8, "Talent")) : 0)), "imag", [[!s.arms.L.br ? "L" : "boss", 1, t ? 20 : 10]], { kind: "basic" });
      if (t) a.cdTalent = PJ(a, "talent.recharge", 1) + 1; // déclenche à nouveau au 2e tour suivant (convention : durée + 1 pour un effet posé pendant son propre tour)
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Jingliu (version renforcée par défaut : tout sur les PV max) --- compétence 150 % PV +1
 * Syzygie (+15 énergie) ; ultime 180 % PV + 90 % adjacents, +1 Syzygie (+20 % en Migration).
 * À 2 Syzygies : Migration spectrale (+1 Syzygie, avance de 100 %, CRIT +50 %) ; compétence
 * renforcée 150 % PV + 75 % adjacents, sans PC, −1 Syzygie (+8 énergie) ; chaque attaque en
 * Migration retire 5 % des PV max des coéquipiers ; Clair de lune : DGT CRIT +44 % par allié qui
 * perd des PV (5) ; 20 pertes de PV alliées → +1 Syzygie. Syzygie max 4 ; à la limite : DÉF
 * ignorée 25 % à la prochaine attaque. E1 DGT CRIT +24 % 1 tour ; E2 compétence renforcée +80 %
 * après l'ultime ; E6 +1 Syzygie et limite +1, DGT CRIT +50 % en Migration. */
function jlSyz(s, a, n) {
  const max = (a.renforce ? PJ(a, "talent.plafond", 4) : 3) + (E(a, 6) && a.migration ? PJ(a, "e6.valeur2", 1) : 0);
  a.syz = Math.min(max, a.syz + n);
  if (a.syz >= max && T(a, 3)) a.ignProchaine = true; // trace « Spectre du froid »
  if (!a.migration && a.syz >= 2) {
    a.migration = true;
    if (a.renforce) a.syz = Math.min(max + (E(a, 6) ? 1 : 0), a.syz + 1);
    if (E(a, 6)) a.syz += 1;
    a.av = 0;
  }
}
function jlConsomme(s, a) {
  if (!a.migration) return;
  for (const x of s.allies) if (x !== a) s.lose(x, x.max * PJ(a, "talent.valeur3", a.renforce ? 0.05 : 0.04), true);
}
function jlOpts(a, kind) {
  const o = { kind, cr_bonus: a.migration ? PJ(a, "talent.valeur", 0.5) : 0, cd_bonus: (a.migration ? PJ(a, "talent.valeur2", 0.44) * Math.min(5, a.lune || 0) + (E(a, 6) ? PJ(a, "e6.valeur", 0.5) : 0) : 0) + ((a.buffs.jlE1 || 0) > 0 ? PJ(a, "e1.valeur", 0.24) : 0) };
  if (a.ignProchaine) {
    o.def_ign = PJ(a, "a6.valeur", 0.25);
    a.ignProchaine = false;
  }
  return o;
}
function jlUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    jlConsomme(s, a);
    const st = a.renforce ? a.max : a.atk;
    const m = PJ(a, "ult.mult", a.renforce ? nv(a, 1.8, "Ultra") : nv(a, 3, "Ultra"));
    s.hit(a, st * m, "ice", [["boss", 1, PJ(a, "ult.robustesse", 20)], ["L", 0.5, 20], ["R", 0.5, 20]], { ...jlOpts(a, "ult"), dmg_bonus: a.migration && T(a, 1) ? PJ(a, "a2.valeur", 0.2) : 0 }); // « Royaume des morts » ; robustesse 20 (AvatarSkillConfig 121203), et non 30
    jlSyz(s, a, 1);
    if (E(a, 1)) a.buffs.jlE1 = 2;
    if (E(a, 2)) a.e2 = true; // E2 : DGT de la prochaine compétence renforcée +80 %
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.jingliu = {
  make: (s, st) => unit("jingliu", "ice", st, { energy: 70, ecost: 140, syz: 0, lune: 0, pertes: 0 }),
  ult: jlUlt,
  turn(s, a) {
    jlUlt(s, a);
    const st = a.renforce ? a.max : a.atk;
    if (a.migration) {
      jlConsomme(s, a);
      const m = PJ(a, "comp-renforcee.mult", a.renforce ? nv(a, 1.5, "BPSkill") : nv(a, 2.5, "BPSkill"));
      s.hit(a, st * m, "ice", [["boss", 1, PJ(a, "comp-renforcee.robustesse", 20)], ["L", 0.5, 10], ["R", 0.5, 10]], { ...jlOpts(a, "skill"), dmg_bonus: a.e2 ? PJ(a, "e2.valeur", 0.8) : 0 });
      a.e2 = false;
      a.syz -= 1;
      if (E(a, 1)) a.buffs.jlE1 = 2;
      s.gain(a, PJ(a, "comp-renforcee.energie", 30) + (a.renforce && T(a, 2) ? PJ(a, "a4.valeur2", 8) : 0)); // trace « Championne de l'épée »
      if (a.syz <= 0) {
        a.migration = false;
        a.lune = 0;
      }
    } else if (s.peutPC()) {
      s.depensePC();
      s.hit(a, st * PJ(a, "comp.mult", a.renforce ? nv(a, 1.5, "BPSkill") : nv(a, 2, "BPSkill")), "ice", [["boss", 1, PJ(a, "comp.robustesse", 20)]], jlOpts(a, "skill"));
      s.gain(a, PJ(a, "comp.energie", 20) + (a.renforce && T(a, 2) ? PJ(a, "a4.valeur", 15) : 0)); // données du jeu (AvatarSkillConfig 121202) : Éclair transcendant +20 énergie (et non 30) ; trace : +15
      if (!a.renforce) fwd(s, a, 0.1);
      jlSyz(s, a, 1);
    } else {
      s.hit(a, a.renforce ? PJ(a, "atq.mult", 0.5) * a.max : a.atk, "ice", [["boss", 1, PJ(a, "atq.robustesse", 10)]], jlOpts(a, "basic"));
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
    }
    a.lastSkill = true;
  },
};

/* --- Huohuo (version renforcée par défaut) --- compétence : soin 24 % PV max + 640 à la cible,
 * 19,2 % + 512 aux adjacents ; ultime : +20 % de l'énergie max de chaque coéquipier, ATQ +40 %
 * 2 tours (+24 % si énergie max ≥ 160). Intervention divine 3 tours (compétence ou ultime ; 2 au
 * départ, +30 énergie) : au début du tour d'un allié ou quand il lance son ultime, soigne cet allié
 * et le plus bas de 4,5 % + 120, puis tous ceux à ≤ 50 % (6 fois), +1 énergie par soin. E1 durée
 * +1, VIT +12 % à tous ; E6 allié soigné : DGT +50 % 2 tours. */
function huoSoin(s, a, x, k, plat) {
  const manque = Math.max(0, 1 - (x.hp - x.over) / x.max);
  const e4 = E(a, 4) ? PJ(a, "e4.valeur", 0.8) * manque : 0; // E4, texte du jeu : soins de la compétence et du talent jusqu'à +80 % selon les PV manquants de la cible (progression linéaire supposée)
  s.heal(x, (a.max * k + plat) * (1 + a.healB + e4));
  if (E(a, 6)) x.buffs.huoE6 = PJ(a, "e6.duree", 2) + 1;
  s.cibler(a, [x], true);
}
function huoDivine(s, a, x) {
  if (!(a.divine > 0) || !(a.divN > 0)) return;
  a.divN -= 1;
  const k = PJ(a, "talent.mult", nv(a, 0.045, "Talent"));
  const f = PJ(a, "talent.valeur", nv(a, 120, "Talent"));
  huoSoin(s, a, x, k, f);
  s.dissiper(x); // texte du jeu : l'Intervention divine dissipe 1 malus de la cible soignée
  const low = plusBas(s);
  if (low !== x) { huoSoin(s, a, low, k, f); s.dissiper(low); }
  for (const y of s.allies) if ((y.hp - y.over) / y.max <= 0.5) { huoSoin(s, a, y, k, f); s.dissiper(y); }
  if (T(a, 3)) s.gain(a, PJ(a, "a6.energie", 1)); // trace « Stressée »
}
/** E1, texte du jeu : VIT +12 % de tous les alliés tant que Huohuo a l'Intervention divine. */
function huoVit(s, a, on) {
  if (!E(a, 1) || !!a.vitDiv === on) return;
  a.vitDiv = on;
  for (const x of s.allies) changerVit(x, (on ? 1 : -1) * PJ(a, "e1.valeur", 0.12) * x.vitBase);
}
function huoDonne(s, a) {
  a.divine = PJ(a, "talent.duree", a.renforce ? 3 : 2) + (E(a, 1) ? PJ(a, "e1.duree", 1) : 0);
  a.divN = PJ(a, "talent.cumuls", 6);
  huoVit(s, a, true);
}
function huoUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    for (const x of s.allies) if (x !== a && x.energy !== null && x.ecost) {
      x.energy += PJ(a, "ult.mult", nv(a, 0.2, "Ultra")) * x.ecost;
      x.buffs.huoAtk = PJ(a, "ult.duree", 2) + 1;
      x.huoAtk = PJ(a, "ult.valeur", nv(a, 0.4, "Ultra")) + (a.renforce && T(a, 2) && x.ecost >= 160 ? PJ(a, "a4.valeur", 0.24) : 0); // trace « Maudite »
    }
    if (a.renforce) huoDonne(s, a);
    s.cibler(a, s.allies.filter((x) => x !== a));
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.huohuo = {
  make: (s, st) => {
    const u = unit("huohuo", "wind", st, { energy: 70, ecost: 140, divine: 0, divN: 0 });
    if (u.renforce && T(u, 1)) u.energy += PJ(u, "a2.energie", 30); // trace « Paralysée »
    u.divine = !T(u, 1) ? 0 : u.renforce ? PJ(u, "a2.duree", 2) : 1;
    u.divN = PJ(u, "talent.cumuls", 6);
    if (E(u, 1) && u.divine > 0) s.huoVitDepart = true; // E1 : VIT +12 % dès l'Intervention divine du départ
    return u;
  },
  ult: huoUlt,
  turn(s, a) {
    if (a.divine > 0) a.divine -= 1;
    if (!(a.divine > 0)) huoVit(s, a, false);
    huoUlt(s, a);
    const excedent = soinExcedent(s);
    const low = excedent || plusBas(s);
    if ((excedent || (low.hp - low.over) / low.max < 0.6 || low.over > 0 || !(a.divine > 0)) && (excedent || s.peutPC(reserveSoin(low)))) {
      s.depensePC();
      const r = a.renforce;
      huoSoin(s, a, low, PJ(a, "comp.mult", r ? nv(a, 0.24, "BPSkill") : nv(a, 0.21, "BPSkill")), PJ(a, "comp.valeur", r ? nv(a, 640, "BPSkill") : nv(a, 560, "BPSkill")));
      s.dissiper(low); // texte du jeu : la compétence dissipe 1 malus de la cible
      for (const x of s.allies) if (x !== low && x !== a) huoSoin(s, a, x, PJ(a, "comp.mult2", r ? 0.192 : 0.168) * 0.5, PJ(a, "comp.valeur2", r ? 512 : 448) * 0.5);
      huoDonne(s, a);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "wind", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Yunli --- attaquée : +15 énergie et contre 120 % + 60 % adjacents (ATQ +30 % 1 tour,
 * trace ; E2 DÉF ignorée 20 %). Ultime (240 d'énergie, en consomme 120) : Parade (provoque tous
 * les ennemis, DGT subis −20 %) ; le contre suivant devient Sens de l'éradication (220 % + 110 %,
 * puis 6 × 72 % ; E1 +3 frappes, +20 %), DGT CRIT +100 % ; sans contre, Sens de l'entaille à la
 * fin (220 % + 110 %, sans les 6 frappes ; trace : le suivant devient Sens de l'éradication).
 * DGT de ces contres = DGT d'ultime. Compétence : soin 30 % ATQ + 200, 120 % + 60 %. */
function yunliContre(s, a, src, renf, entaille = false) {
  const e2 = E(a, 2) ? PJ(a, "e2.valeur", 0.2) : 0;
  const atk = a.atk + ((a.buffs.yunliAtk || 0) > 0 ? PJ(a, "a6.valeur", 0.3) * a.batk : 0);
  if (renf) {
    const o = { kind: "ult", cd_bonus: PJ(a, "ult.valeur", 1), def_ign: e2, dmg_bonus: (E(a, 1) ? PJ(a, "e1.valeur", 0.2) : 0) + (a.techDmg || 0), cr_bonus: E(a, 6) ? PJ(a, "e6.valeur", 0.15) : 0, res_pen: E(a, 6) ? PJ(a, "e6.valeur2", 0.2) : 0 }; // E6 : CRIT +15 % et PÉN physique +20 % pour Sens de l'entaille / de l'éradication
    s.hit(a, atk * PJ(a, "ult.mult", nv(a, 2.2, "Ultra")), "phys", [[src, 1, 20], ...["boss", "L", "R"].filter((x) => x !== src).map((x) => [x, 0.5, 10])], o);
    // Sens de l'entaille (sans contre) : pas des 6 frappes de Sens de l'éradication.
    if (!entaille) for (let i = 0; i < PJ(a, "ult.cumuls", 6) + (E(a, 1) ? PJ(a, "e1.cumuls", 3) : 0); i++) s.hit(a, atk * PJ(a, "ult.mult2", nv(a, 0.72, "Ultra")), "phys", [[cibleAlea(s), 1, PJ(a, "ult.robustesse2", 5)]], { ...o, attack: false }); // robustesse 5 par frappe (Avatar_Yunli_00_Skill03_SuperCounter : Stance_One 60 × 0,25 / 3)
  } else {
    s.hit(a, atk * PJ(a, "talent.mult", nv(a, 1.2, "Talent")), "phys", [[src, 1, PJ(a, "talent.robustesse", 10)], ...["boss", "L", "R"].filter((x) => x !== src).map((x) => [x, 0.5, 10])], { kind: "fua", def_ign: e2 }); // robustesse des adjacents 10 (AvatarSkillConfig 122104), et non 5
    s.gain(a, PJ(a, "talent.energie2", 10)); // données du jeu : +10 énergie par contre (SPBase 122104)
  }
  if (T(a, 3)) a.buffs.yunliAtk = 2; // trace « Arme absolue »
}
function yunliUlt(s, a, free = false) {
  if (free || a.energy >= PJ(a, "ult.cout", 120)) {
    if (!free) a.energy -= PJ(a, "ult.cout", 120) - PJ(a, "ult.energie", 5); // texte du jeu : consomme 120 énergie ; +5 énergie comme les autres ultimes (AvatarSkillConfig 122103)
    a.parade = true;
    a.aggroMult = 1000;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.yunli = {
  make: (s, st) => unit("yunli", "phys", st, { energy: 120, ecost: 240 }),
  ult: yunliUlt,
  turn(s, a) {
    if (a.parade) {
      // Pas de contre pendant la Parade : Sens de l'entaille à la fin.
      a.parade = false;
      a.aggroMult = 1;
      // Trace « Roue enflammée » : après un Sens de l'entaille, le suivant devient Sens de l'éradication.
      const erad = T(a, 1) && a.entailleAvant;
      a.entailleAvant = !erad;
      yunliContre(s, a, "boss", true, !erad);
    }
    yunliUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.heal(a, a.atk * PJ(a, "comp.valeur", nv(a, 0.3, "BPSkill")) + PJ(a, "comp.valeur2", nv(a, 200, "BPSkill")));
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.2, "BPSkill")), "phys", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", PJ(a, "comp.mult2", 0.6) / PJ(a, "comp.mult", nv(a, 1.2, "BPSkill")), 10], ["R", PJ(a, "comp.mult2", 0.6) / PJ(a, "comp.mult", nv(a, 1.2, "BPSkill")), 10]], { kind: "skill" });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Lingsha + Fuyuan --- compétence 80 % sur tous, soin 14 % ATQ + 420 à tous, Fuyuan avance de
 * 20 % (invoqué la 1re fois : VIT 90, 3 actions, +3 par compétence, 5 max). Fuyuan : ATQ de suivi
 * 75 % sur tous + 75 % sur un ennemi, soin 12 % + 360 à tous (E4 : 40 % ATQ au plus bas ; E6 :
 * 4 × 50 % en plus, toutes RÉS −20 % tant qu'il est là). Ultime : Embrumé (DGT de rupture subis
 * +25 %, 2 tours), 150 % sur tous, soin 12 % + 360, Fuyuan avance de 100 % (E2 : Rupture +40 % à
 * tous 3 tours). Traces : ATQ +25 % de l'effet de Rupture (max 50 %), soins +10 % (max 20 %) ;
 * ATQ normale +10 énergie ; un allié perd des PV et quelqu'un est à ≤ 60 % → suivi gratuit (2 tours). */
function lingSoins(s, l, k, plat) {
  for (const x of s.equipe()) s.heal(x, (l.atk * k + plat) * (1 + l.healB + (T(l, 1) ? Math.min(0.2, 0.1 * l.brk) : 0))); // « Fumée écarlate »
  s.cibler(l, s.allies, true, false); // compétence et ultime de Lingsha : cible « AllEnemy » dans le jeu, le soin ne vise pas
}
function fuyuanAttaque(s, l) {
  s.hit(l, l.atk * PJ(l, "talent.mult", nv(l, 0.75, "Talent")), "fire", AOE(PJ(l, "talent.robustesse", 10)), { kind: "fua" });
  s.hit(l, l.atk * PJ(l, "talent.mult2", nv(l, 0.75, "Talent")), "fire", [[cibleAlea(s), 1, 5]], { kind: "fua", attack: false });
  if (E(l, 6)) for (let i = 0; i < PJ(l, "e6.cumuls", 4); i++) s.hit(l, l.atk * PJ(l, "e6.mult", 0.5), "fire", [[cibleAlea(s), 1, 5]], { kind: "fua", attack: false }); // texte du jeu : chaque instance réduit la robustesse de 5 (3 auparavant)
  lingSoins(s, l, PJ(l, "talent.valeur", nv(l, 0.12, "Talent")), PJ(l, "talent.valeur2", nv(l, 360, "Talent")));
  for (const x of s.allies) s.dissiper(x); // texte du jeu : Fuyuan dissipe 1 malus de tous les alliés
  if (E(l, 4)) s.heal(plusBas(s), PJ(l, "e4.valeur", 0.4) * l.atk);
}
function lingFuyuan(s, l, n) {
  if (!s.fuyuan) {
    const f = new U({ name: "fuyuan", elem: "fire", hp: 1, spd: 90, energy: null, owner: l });
    f.actions = 0;
    s.fuyuan = f;
    s.extra.push(f);
  }
  s.fuyuan.actions = Math.min(PJ(l, "talent.cumuls", 5), s.fuyuan.actions + n);
}
function lingUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.g.embrume = PJ(a, "ult.duree", 2);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.5, "Ultra")), "fire", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult" });
    reveAcheron(s); // Embrume
    lingSoins(s, a, PJ(a, "ult.valeur", nv(a, 0.12, "Ultra")), PJ(a, "ult.valeur2", nv(a, 360, "Ultra")));
    if (s.fuyuan) s.fuyuan.av = 0;
    if (E(a, 2)) for (const x of s.allies) x.buffs.lingE2 = PJ(a, "e2.duree", 3) + 1;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.lingsha = {
  make: (s, st) => {
    const u = unit("lingsha", "fire", st, { energy: 55, ecost: 110 });
    if (T(u, 1)) u.atk += Math.min(0.5, 0.25 * u.brk) * u.batk; // trace « Fumée écarlate »
    return u;
  },
  ult: lingUlt,
  turn(s, a) {
    if (!s.enc && s.g.embrume > 0) s.g.embrume -= 1;
    if (a.cdUrg > 0) a.cdUrg -= 1;
    lingUlt(s, a);
    // Auto-combat (Lingsha_*_Skill02) : Fuyuan à 1 action ou moins, 4 points de compétence, ou un allié sous 50 % de PV
    if ((s.enc ? !s.fuyuan || s.fuyuan.actions <= 1 || s.sp >= 4 || s.allies.some((x) => x.alive && x.hp < 0.5 * x.max) : !s.fuyuan || s.fuyuan.actions <= 2) && s.peutPC(1)) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 0.8, "BPSkill")), "fire", AOE(PJ(a, "comp.robustesse", 10)), { kind: "skill" });
      lingSoins(s, a, PJ(a, "comp.valeur", nv(a, 0.14, "BPSkill")), PJ(a, "comp.valeur2", nv(a, 420, "BPSkill")));
      lingFuyuan(s, a, PJ(a, "comp.cumuls", 3));
      fwd(s, s.fuyuan, PJ(a, "comp.avance", 0.2));
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20) + (T(a, 2) ? PJ(a, "a4.energie", 10) : 0)); // trace « Brume d'orchidée » : +10
      a.lastBasic = true;
    }
  },
};
KITS.fuyuan = {
  make: () => null,
  ult: () => {},
  turn(s, f) {
    fuyuanAttaque(s, f.owner);
    f.actions -= 1;
    if (f.actions <= 0) {
      f.alive = false;
      s.extra.splice(s.extra.indexOf(f), 1);
      s.fuyuan = null;
    }
  },
};


/* Nombre de malus portés par le boss (Dr Ratio, Pioneer…) : DoT + états posés par les kits. */
function nbMalus(s) {
  if (s.enc && !s.malE && s.enc.slot("boss")) return avecMalusDe(s, s.enc.slot("boss"), () => nbMalus(s));
  const g = s.g;
  let n = s.nbDotsSur("boss");
  for (const k of ["pela", "jq", "bsDef", "lukaVuln", "lent", "apesanteur", "fugueDef", "michaDef", "weltVuln", "prison", "hysVuln", "baiserTours", "luoE6", "avE2", "epiphanie", "embrume", "ratioMalus", "bulleVide"]) if (g[k] > 0) n += 1;
  if (g.couture === "boss") n += 1;
  for (const m of techListe(s)) if (m.n > 0) n += 1;
  if (g.dette) n += 1;
  if (g.gel) n += 1;
  return n;
}

/* --- Pérégrine (Fugue) --- compétence : Prière foxienne sur le DPS (effet de Rupture +30 %,
 * réduit la robustesse sans faiblesse à 50 % ; E1 efficacité +50 % ; E4 DGT de rupture +20 %)
 * et Brûlure ardente 3 tours (ATQ normale 100 % + 50 % adjacents) ; quand le béni attaque, DÉF de
 * la cible −18 % 2 tours. 1 PC rendu à la première compétence. Ultime 200 % sur tous, sans tenir
 * compte des faiblesses. Talent : Marque de feu des nuages (40 % de robustesse en plus : seconde
 * Rupture) ; toute attaque alliée sur un ennemi en Rupture : 100 % de DGT de rupture extrême.
 * Traces : effet de Rupture +30 % ; Rupture → action ennemie retardée de 15 %, effet de Rupture
 * des alliés +6 % (+12 % si elle a ≥ 220 %, 2 cumuls). E2 +3 énergie par Rupture, ultime → alliés
 * avancés de 24 % ; E6 efficacité +50 %, Prière foxienne sur tous en Brûlure ardente. */
function fugueUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2, "Ultra")), "fire", AOE(20), { kind: "ult", ignore_weak: true, brk_bonus: E(a, 6) ? PJ(a, "e6.valeur", 0.5) : 0 });
    if (E(a, 2)) for (const x of s.allies) fwd(s, x, PJ(a, "e2.avance", 0.24));
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.fugue = {
  make: (s, st) => {
    const u = unit("fugue", "fire", st, { energy: 65, ecost: 130, ardente: 0 });
    if (T(u, 2)) u.brk += PJ(u, "a4.valeur", 0.3); // trace « Mystères de l'esprit du renard »
    s.g.marqueMax = PJ(u, "talent.valeur2", 0.4) * 800;
    return u;
  },
  ult: fugueUlt,
  turn(s, a) {
    if (a.ardente > 0) a.ardente -= 1;
    fugueUlt(s, a);
    if (!(a.ardente > 0) && s.peutPC(1)) {
      s.depensePC();
      if (!a.pcRendu && T(a, 2)) { // trace « Mystères de l'esprit du renard »
        a.pcRendu = true;
        s.gagnePC();
      }
      const t = sundayTarget(s, a);
      s.g.priere = t.name;
      a.ardente = PJ(a, "comp.duree", 3);
      s.cibler(a, [t]);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      const m = a.ardente > 0 ? PJ(a, "atq-renforcee.mult", nv(a, 1, "Normal")) : PJ(a, "atq.mult", nv(a, 1, "Normal"));
      s.hit(a, a.atk * m, "fire", a.ardente > 0 ? [["boss", 1, 10], ["L", PJ(a, "atq-renforcee.valeur", 0.5), 5], ["R", PJ(a, "atq-renforcee.valeur", 0.5), 5]] : [["boss", 1, 10]], { kind: "basic", brk_bonus: E(a, 6) ? PJ(a, "e6.valeur", 0.5) : 0 });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Argenti (version renforcée par défaut) --- compétence 120 % sur tous ; ultime 90 : 160 %
 * sur tous ; 180 : 280 % sur tous + 6 × 95 %. Talent : chaque ennemi touché par ATQ normale /
 * compétence / ultime → +3 énergie et 1 cumul d'Ascension (CRIT +2,5 %, 10 ; E4 12, +2 au départ ;
 * E1 DGT CRIT +4 % par cumul). Traces : +1 cumul en début de tour ; +2 énergie par ennemi à
 * l'entrée en combat ; +15 % DGT contre un ennemi à ≤ 50 % PV. E2 ATQ +40 % (ultime, ≥ 3
 * ennemis) ; E6 ultime DÉF ignorée 30 %. */
function argAsc(s, a, n) {
  a.asc = Math.min(PJ(a, "talent.cumuls", 10) + (E(a, 4) ? PJ(a, "e4.cumuls2", 2) : 0), a.asc + n);
}
function argOpts(s, a, kind) {
  // texte du jeu : le CRIT par cumul suit le niveau du talent (2,5 % au niv. 10, 2,8 % au niv. 12 avec E3)
  return { kind, cr_bonus: PJ(a, "talent.valeur", nv(a, 0.025, "Talent")) * a.asc, cd_bonus: E(a, 1) ? PJ(a, "e1.valeur", 0.04) * a.asc : 0, dmg_bonus: s.fracPV() <= 0.5 && T(a, 3) ? PJ(a, "a6.valeur", 0.15) : 0, def_ign: kind === "ult" && E(a, 6) ? PJ(a, "e6.valeur", 0.3) : 0 };
}
function argAtk(a) {
  return a.atk + (a.e2on ? PJ(a, "e2.valeur", 0.4) * a.batk : 0); // E2 : ATQ +40 % (1 tour)
}
function argUlt(s, a, free = false) {
  const plein = a.renforce && (free || a.energy >= 180);
  if (!(free || a.energy >= 90)) return;
  if (!free) a.energy -= plein ? 180 : 90;
  // texte du jeu (E2) : ATQ +40 % pendant 1 tour si l'ultime part avec 3 ennemis ou plus ; le bonus reste jusqu'à la fin du tour de jeu d'Argenti (a.e2on, retiré en fin de turn)
  if (E(a, 2) && (s.enc ? s.enc.vivants().length : 3) >= 3) a.e2on = true;
  const atk = argAtk(a);
  if (plein) {
    s.hit(a, atk * PJ(a, "ult-renforcee.mult", nv(a, 2.8, "Ultra")), "phys", AOE(PJ(a, "ult-renforcee.robustesse", 20)), argOpts(s, a, "ult"));
    for (let i = 0; i < PJ(a, "ult-renforcee.nb", 6); i++) s.hit(a, atk * PJ(a, "ult-renforcee.mult2", nv(a, 0.95, "Ultra")), "phys", [[cibleAlea(s), 1, PJ(a, "ult-renforcee.robustesse2", 5)]], { ...argOpts(s, a, "ult"), attack: false });
  } else s.hit(a, atk * PJ(a, "ult.mult", nv(a, 1.6, "Ultra")), "phys", AOE(PJ(a, "ult.robustesse", 20)), argOpts(s, a, "ult"));
  argAsc(s, a, 3);
  s.gain(a, PJ(a, "ult.energie", 5) + 3 * PJ(a, "talent.energie", 3)); // texte du jeu : l'ultime rend 5 d'énergie (SPBase 130203) + 3 par ennemi touché (talent)
  a.energy = Math.max(a.energy, 5);
  mom(s, a);
  tribbieFua(s, a);
}
KITS.argenti = {
  make: (s, st) => {
    const u = unit("argenti", "phys", st, { energy: 90 + (st.traces && st.traces[2] === false ? 0 : 3 * PJ(st, "a4.energie", 2)), ecost: 180, asc: 0 }); // trace « Générosité » : +2 par ennemi (3 ennemis)
    if (E(u, 4)) u.asc = PJ(u, "e4.cumuls", 2);
    return u;
  },
  ult: (s, a, free) => argUlt(s, a, free),
  turn(s, a) {
    if (T(a, 1)) argAsc(s, a, PJ(a, "a2.cumuls", 1)); // trace « Piété »
    if (a.energy >= 180 || (!a.renforce && a.energy >= 90)) argUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, argAtk(a) * PJ(a, "comp.mult", nv(a, 1.2, "BPSkill")), "phys", AOE(PJ(a, "comp.robustesse", 10)), argOpts(s, a, "skill"));
      argAsc(s, a, 3);
      s.gain(a, PJ(a, "comp.energie", 30) + 3 * PJ(a, "talent.energie", 3));
      a.lastSkill = true;
    } else {
      s.hit(a, argAtk(a) * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, PJ(a, "atq.robustesse", 10)]], argOpts(s, a, "basic"));
      argAsc(s, a, 1);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20) + PJ(a, "talent.energie", 3));
      a.lastBasic = true;
    }
    a.e2on = false; // fin du tour : l'ATQ +40 % de l'E2 expire
  },
};

/* --- Dr Ratio --- compétence 150 % ; 40 % + 20 % par malus de chances d'ATQ de suivi 270 % ;
 * Synthèse : CRIT +2,5 % et DGT CRIT +5 % par malus (6 ; E1 10, 4 au départ) ; ≥ 3 malus : DGT
 * +10 % par malus (max 50 %) ; RÉS aux effets −10 % (1 malus de plus). Ultime 240 % + Folie du
 * sage : les attaques alliées sur la cible déclenchent son suivi (2 fois ; E6 3). E2 +20 % ATQ par
 * malus en DGT additionnels (4) ; E4 +15 énergie par suivi ; E6 suivi +50 %. */
function ratioOpts(s, a, kind) {
  const n = nbMalus(s);
  const syn = Math.min(E(a, 1) ? 10 : PJ(a, "a2.cumuls", 6), a.synth || 0); // texte du jeu : cumuls gagnés à la compétence (1 par malus de la cible), conservés
  // Traces « Synthèse » (CRIT / DGT CRIT par malus) et « Déduction » (≥ 3 malus : +10 % DGT par malus).
  return { kind, cr_bonus: T(a, 1) ? PJ(a, "a2.valeur", 0.025) * syn : 0, cd_bonus: T(a, 1) ? PJ(a, "a2.valeur2", 0.05) * syn : 0, dmg_bonus: T(a, 3) && n >= 3 ? Math.min(PJ(a, "a6.valeur2", 0.5), PJ(a, "a6.valeur", 0.1) * n) : 0 };
}
function ratioSuivi(s, a) {
  s.ratioEnCours = true;
  s.hit(a, a.atk * PJ(a, "talent.mult", nv(a, 2.7, "Talent")), "imag", [["boss", 1, PJ(a, "talent.robustesse", 10)]], { ...ratioOpts(s, a, "fua"), dmg_bonus: ratioOpts(s, a, "fua").dmg_bonus + (E(a, 6) ? PJ(a, "e6.valeur", 0.5) : 0) });
  if (E(a, 2)) s.hit(a, a.atk * PJ(a, "e2.valeur", 0.2) * Math.min(PJ(a, "e2.cumuls", 4), nbMalus(s)), "imag", [["boss", 1, 0]], { ...ratioOpts(s, a, "other"), attack: false }); // E2 : le coup additionnel profite des bonus de Ratio
  s.gain(a, PJ(a, "talent.energie", 5)); // texte du jeu : l'ATQ de suivi rend 5 énergie (Prydwen)
  if (E(a, 4)) s.gain(a, PJ(a, "e4.energie", 15));
  s.ratioEnCours = false;
}
function ratioUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2.4, "Ultra")), "imag", [["boss", 1, PJ(a, "ult.robustesse", 30)]], ratioOpts(s, a, "ult"));
    s.g.folie = (E(a, 6) ? 3 : 2) - 2 + PJ(a, "ult.cumuls", 2);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.ratio = {
  make: (s, st) => unit("ratio", "imag", st, { energy: 70, ecost: 140, synth: st.eidolon >= 1 ? 4 : 0 }), // E1 : 4 cumuls de Synthèse au départ
  ult: ratioUlt,
  turn(s, a) {
    if (!s.enc && s.g.ratioMalus > 0) s.g.ratioMalus -= 1;
    ratioUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      a.synth = Math.min(E(a, 1) ? 10 : 6, (a.synth || 0) + nbMalus(s)); // Synthèse : cumuls permanents gagnés à la compétence
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.5, "BPSkill")), "imag", [["boss", 1, PJ(a, "comp.robustesse", 20)]], ratioOpts(s, a, "skill"));
      if (T(a, 2)) s.g.ratioMalus = 2; // trace « Inférence » : RÉS aux effets réduite (compte comme un malus)
      if (s.rand() < PJ(a, "talent.chance", 0.4) + PJ(a, "talent.chance2", 0.2) * nbMalus(s)) ratioSuivi(s, a);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "imag", [["boss", 1, PJ(a, "atq.robustesse", 10)]], ratioOpts(s, a, "basic"));
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Sparkle (version renforcée par défaut) --- limite de PC +2 (E4 +1). Chaque PC dépensé :
 * Fantasmagorie (DGT subis par les ennemis +4 % par cumul, 3, 2 tours ; Énigme : +6 % de plus par
 * cumul). Compétence : DGT CRIT du DPS + 24 % de ceux de Sparkle + 45 % (E6 +30 % de ses DGT CRIT)
 * jusqu'au début de son prochain tour, avance de 50 %. Ultime : +6 PC (excédent gardé, 10 max,
 * reversé à la fin des tours), Énigme 3 tours (E1 +1, ATQ +40 %). Traces : ATQ de tous +45 % ;
 * PÉN de RÉS +10 % pour un allié sous le bonus de DGT CRIT ; ATQ normale +10 énergie ; un allié
 * dépense ≥ 3 PC en un tour → compétence suivante gratuite. E2 DÉF ignorée 8 % par cumul. */
function sparkleUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    const avant = s.sp;
    // texte du jeu (E4) : l'ultime régénère 1 PC de plus (valable aussi pour la version renforcée)
    const nPC = PJ(a, "ult.pc", a.renforce ? 6 : 4) + (E(a, 4) ? PJ(a, "e4.pc", 1) : 0);
    s.gagnePC(nPC);
    if (a.renforce) s.g.pcReserve = Math.min(PJ(a, "ult.reserve", 10), (s.g.pcReserve || 0) + Math.max(0, avant + nPC - s.spMax));
    s.g.enigme = PJ(a, "ult.duree", a.renforce ? 3 : 2) + (E(a, 1) ? PJ(a, "e1.duree", 1) : 0);
    // texte du jeu (E6) : à l'ultime, l'allié qui profite du bonus de DGT CRIT de la compétence le propage aux alliés sous Énigme
    if (E(a, 6) && s.g.sparkT) {
      const src = s.allies.find((x) => x.name === s.g.sparkT);
      const reste = src && src.sparkVu ? 1 : 2;
      for (const x of s.allies) if (!x.mem && !x.owner) x.sparkProp = Math.max(x.sparkProp || 0, reste);
    }
    s.cibler(a, s.allies);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.sparkle = {
  make: (s, st) => {
    const u = unit("sparkle", "quantum", st, { energy: 55, ecost: 110 });
    s.spMaxBonus = (s.spMaxBonus || 0) + PJ(u, "talent.pc", 2) + (E(u, 4) ? PJ(u, "e4.pc2", 1) : 0);
    return u;
  },
  ult: sparkleUlt,
  turn(s, a) {
    if (s.g.enigme > 0) s.g.enigme -= 1;
    if (s.g.fantaT > 0 && --s.g.fantaT <= 0) s.g.fanta = 0;
    sparkleUlt(s, a);
    const t = sundayTarget(s, a);
    if (s.peutPC() || a.gratuit) {
      if (a.gratuit) a.gratuit = false;
      else s.depensePC();
      s.g.sparkCd = PJ(a, "comp.valeur", nv(a, 0.24, "BPSkill")) * a.cd + PJ(a, "comp.valeur2", nv(a, 0.45, "BPSkill")) + (E(a, 6) ? PJ(a, "e6.valeur", 0.3) * a.cd : 0);
      s.g.sparkT = t.name;
      for (const x of s.allies) if (x.sparkProp > 0 && x.name !== t.name) x.sparkProp = 0; // nouvelle compétence : l'ancienne propagation est remplacée
      // texte du jeu (E6) : à la compétence, le bonus de DGT CRIT s'applique aussi à tous les coéquipiers sous Énigme
      if (E(a, 6) && s.g.enigme > 0) for (const x of s.allies) if (!x.mem && !x.owner && x.name !== t.name) x.sparkProp = 2;
      // texte du jeu : avance de 50 % de l'action de l'allié (pas d'avance sur elle-même) — avance de jauge pleine (fwd), pas moitié du temps restant
      if (t !== a) {
        fwd(s, t, PJ(a, "comp.avance", 0.5));
        if (t.name === "castorice" && s.nw) fwd(s, s.nw, PJ(a, "comp.avance", 0.5));
      }
      s.cibler(a, [t]);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20) + (T(a, 1) ? PJ(a, "a2.energie", 10) : 0)); // trace « Chroniques » : +10
      a.lastBasic = true;
    }
  },
};

/* --- Micha --- compétence 200 % + 80 % adjacents, +1 frappe au prochain ultime ; talent : chaque
 * PC dépensé par un allié → +1 frappe et +2 énergie. Ultime : 3 frappes de base (10 max ; E1
 * +3 pour 3 ennemis) de 60 % (E4 +6 %), chaque frappe 20 % de chances de geler (1re +80 %), chances
 * d'app. +60 % pendant l'ultime ; un ennemi gelé subit 30 % ATQ de glace au début de son tour.
 * Trace : DGT CRIT +30 % contre un ennemi gelé. E2 DÉF −16 % (24 %) ; E6 DGT +30 %, +1 PC à la
 * prochaine compétence. */
function michaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    const n = Math.min(10, a.frappes + (E(a, 1) ? Math.min(5, s.enc ? s.enc.vivants().length : 3) : 0)); // E1, texte du jeu : +1 frappe par ennemi présent, 5 au plus
    const ehr0 = a.ehr || 0;
    a.ehr = ehr0 + (T(a, 2) ? PJ(a, "a4.valeur", 0.6) : 0); // trace « Verrouillage »
    for (let i = 0; i < n; i++) {
      if (appliqueSi(s, a, PJ(a, "ult.chance", 0.2) + (i === 0 && T(a, 1) ? PJ(a, "a2.chance", 0.8) : 0))) s.g.gel = { src: a, mult: PJ(a, "ult.valeur", 0.3) }; // trace « Libération »
      if (E(a, 2) && appliqueSi(s, a, PJ(a, "e2.chance", 0.24))) s.g.michaDef = 3; // DÉF −16 % (et non −18 % de Pérégrine)
      s.hit(a, a.atk * (PJ(a, "ult.mult", nv(a, 0.6, "Ultra")) + (E(a, 4) ? PJ(a, "e4.valeur", 0.06) : 0)), "ice", [[i === 0 ? "boss" : cibleAlea(s), 1, i === 0 ? PJ(a, "ult.robustesse", 10) : PJ(a, "ult.robustesse2", 5)]], { kind: "ult", attack: i === 0, cd_bonus: s.g.gel && T(a, 3) ? PJ(a, "a6.valeur", 0.3) : 0, dmg_bonus: E(a, 6) ? PJ(a, "e6.valeur", 0.3) : 0 }); // « Transmission » ; robustesse 10 puis 5 par rebond (gabarit Skill03_SingleAttack, Arg01_StanceRatio 1 / 0,5)
    }
    a.ehr = ehr0;
    a.frappes = 3;
    if (E(a, 6)) a.e6 = true;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.micha = {
  make: (s, st) => unit("micha", "ice", st, { energy: 50, ecost: 100, frappes: 3 }),
  ult: michaUlt,
  turn(s, a) {
    michaUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      a.frappes = Math.min(10, a.frappes + 1);
      if (a.e6) {
        a.e6 = false;
        s.gagnePC();
      }
      const m = PJ(a, "comp.mult", nv(a, 2, "BPSkill"));
      s.hit(a, a.atk * m, "ice", [["boss", 1, 20], ["L", PJ(a, "comp.mult2", nv(a, 0.8, "BPSkill")) / m, 10], ["R", PJ(a, "comp.mult2", nv(a, 0.8, "BPSkill")) / m, 10]], { kind: "skill" });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [["boss", 1, 10]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Jade --- compétence : Agent de recouvrement de dettes (le DPS ; VIT +30, 3 tours) : à chaque
 * attaque, +25 % ATQ de Jade de DGT quantiques par ennemi touché, −2 % de ses PV. Talent : 1 charge
 * par ennemi touché (par elle ou l'Agent) ; à 8 : ATQ de suivi 120 % sur tous (E1 +32 %), +5 Bien
 * hypothéqué (DGT CRIT +2,4 %, ATQ +0,5 % ; 50 max). Ultime 240 % sur tous, suivi renforcé +80 %
 * (2 fois). Traces : +3 Bien hypothéqué au départ (3 ennemis) et au tour de l'Agent ; départ
 * avancé de 50 %. E2 CRIT +18 % à 15 cumuls ; E4 DÉF ignorée 12 % 3 tours après l'ultime ; E6 PÉN
 * quantique +20 % avec un Agent, et Jade est aussi Agent. */
function jadeCharge(s, a, n) {
  a.charge += n;
  if (a.charge >= PJ(a, "talent.cumuls", 8) && !s.jadeEnCours) {
    a.charge -= PJ(a, "talent.cumuls", 8);
    s.jadeEnCours = true;
    s.hit(a, a.atk * (PJ(a, "talent.mult", nv(a, 1.2, "Talent")) + (a.renfSuivi > 0 ? PJ(a, "ult.mult2", nv(a, 0.8, "Ultra")) : 0)), "quantum", AOE(PJ(a, "talent.robustesse", 10)), { kind: "fua", ...jadeOpts(s, a), dmg_bonus: E(a, 1) ? PJ(a, "e1.valeur", 0.32) : 0 });
    if (a.renfSuivi > 0) a.renfSuivi -= 1;
    s.gain(a, PJ(a, "talent.energie", 10)); // énergie de l'ATQ de suivi : SPBase 131404 = 10 × HitSplitRatio des 5 coups (0,15 × 4 + 0,4 = 1)
    jadeBien(a, PJ(a, "talent.valeur", 5));
    s.jadeEnCours = false;
  }
}
function jadeBien(a, n) {
  const avant = a.bien;
  a.bien = Math.min(50, a.bien + n);
  if (T(a, 3)) a.atk += PJ(a, "a6.valeur", 0.005) * (a.bien - avant) * a.batk; // trace « Gage d'exception »
}
function jadeOpts(s, a) {
  return { cd_bonus: PJ(a, "talent.valeur2", nv(a, 0.024, "Talent")) * a.bien, cr_bonus: E(a, 2) && a.bien >= 15 ? PJ(a, "e2.valeur", 0.18) : 0, def_ign: (a.buffs.jadeE4 || 0) > 0 ? PJ(a, "e4.valeur", 0.12) : 0, res_pen: E(a, 6) ? PJ(a, "e6.valeur", 0.2) : 0 }; // E6 : un Agent présent suffit (Jade l'est aussi)
}
function jadeUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 2.4, "Ultra")), "quantum", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult", ...jadeOpts(s, a) });
    jadeCharge(s, a, 3);
    a.renfSuivi = PJ(a, "ult.cumuls", 2);
    if (E(a, 4)) a.buffs.jadeE4 = 4;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.jade = {
  make: (s, st) => {
    const u = unit("jade", "quantum", st, { energy: 70, ecost: 140, charge: 0, bien: 0 });
    if (T(u, 2)) u.av *= PJ(u, "a4.valeur", 0.5); // trace « Dépôt de garantie »
    if (T(u, 1)) jadeBien(u, 3); // trace « Accord de rachat » : 1 par ennemi entrant (3)
    return u;
  },
  ult: jadeUlt,
  turn(s, a) {
    if (s.g.agentT > 0 && --s.g.agentT <= 0) {
      const ag = s.get(s.g.agent);
      if (ag && ag.agentVit) changerVit(ag, -ag.agentVit), (ag.agentVit = 0);
      s.g.agent = null;
    }
    jadeUlt(s, a);
    if (!s.g.agent && s.peutPC(1)) {
      s.depensePC();
      const t = sundayTarget(s, a);
      s.g.agent = t.name;
      s.g.agentT = PJ(a, "comp.duree", 3);
      t.agentVit = PJ(a, "comp.valeur", nv(a, 30, "BPSkill"));
      changerVit(t, t.agentVit);
      s.cibler(a, [t]);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 0.9, "Normal")), "quantum", [["boss", 1, PJ(a, "atq.robustesse", 10)], ["L", 1 / 3, 5], ["R", 1 / 3, 5]], { kind: "basic", ...jadeOpts(s, a) });
      jadeCharge(s, a, 3);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};


/* Faiblesses implantées (Louve d'argent, Anaxa, Le Dahlia…) : g.implant[cible][élément] = tours. */
function implanter(s, cible, elem, tours) {
  const g = s.g;
  if (s.enc) { // rencontre : la Faiblesse reste sur l'ennemi touché et dure ses propres tours
    const e = s.enc.slot(cible);
    if (!e) return false;
    const nouv = !s.hasWeak(e, elem);
    e.implants ||= {};
    e.implants[elem] = Math.max(e.implants[elem] || 0, tours);
    if (nouv && s.has("dahlia")) dahliaImplant(s, cible);
    return nouv;
  }
  g.implant ||= { boss: {}, L: {}, R: {} };
  const neuf = !(g.implant[cible][elem] > 0) && !s.hasWeak(cible, elem);
  g.implant[cible][elem] = Math.max(g.implant[cible][elem] || 0, tours);
  if (neuf && s.has("dahlia")) dahliaImplant(s, cible);
  return neuf;
}
function nbFaiblesses(s, cible) {
  return ["phys", "fire", "ice", "light", "wind", "quantum", "imag"].filter((e) => s.hasWeak(cible, e)).length;
}

/* --- Louve d'argent (version renforcée par défaut) --- compétence : Faiblesse du type du 1er allié
 * (120 % de chances de base) + RÉS à ce type −20 % 3 (+1) tours, toutes RÉS −13 % 2 tours, 196 % ;
 * ≥ 3 malus : −3 % de plus. Ultime : DÉF −45 % à tous 3 tours, 380 % sur tous. Talent : chaque
 * attaque pose un Bug (ATQ −10 %, DÉF −12 % ou VIT −6 %, 4 tours). Traces : +20 énergie au départ,
 * +5 par tour ; ATQ +10 % par 10 % de chances d'app. (max 50 %). E1 +7 énergie par malus (ultime,
 * 5) ; E4 +20 % ATQ par malus (5) ; E6 DGT +20 % par malus (100 %). */
function swBug(s, a) {
  if (!appliqueSi(s, a, PJ(a, "talent.chance", a.renforce ? 1 : 0.72))) return;
  const k = ["bugAtk", "bugDef", "bugVit"][Math.floor(s.rand() * 3)];
  s.g[k] = PJ(a, "talent.duree", 3) + (T(a, 1) ? 1 : 0); // trace « Générer » : +1 tour
}
/** Malus sur la cible, y compris ceux de Louve d'argent elle-même (texte du jeu E1/E4/E6 : « chaque malus actuellement subi »). */
function swMalus(s) {
  if (s.enc && !s.malE && s.enc.slot("boss")) return avecMalusDe(s, s.enc.slot("boss"), () => swMalus(s));
  const g = s.g;
  return nbMalus(s) + (g.swDef > 0 ? 1 : 0) + (g.bugAtk > 0 ? 1 : 0) + (g.bugDef > 0 ? 1 : 0) + (g.bugVit > 0 ? 1 : 0) + (g.swTous > 0 ? 1 : 0) + (g.swRes && g.swRes.tours > 0 ? 1 : 0);
}
function swOpts(s, a, kind) {
  return { kind, dmg_bonus: E(a, 6) ? Math.min(PJ(a, "e6.plafond", 1), PJ(a, "e6.valeur", 0.2) * swMalus(s)) : 0 };
}
function swUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.g.swDef = PJ(a, "ult.duree", 3);
    if (E(a, 1)) s.gain(a, PJ(a, "e1.valeur", 7) * Math.min(PJ(a, "e1.cumuls", 5), swMalus(s))); // texte du jeu : 7 énergie par malus de la cible (5 max), la DÉF −45 % de l'ultime compte
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 3.8, "Ultra")), "quantum", a.renforce ? AOE(PJ(a, "ult.robustesse", 20)) : [["boss", 1, PJ(a, "ult.robustesse", 30)]], swOpts(s, a, "ult")); // renforcée : 20 par cible (AvatarSkillConfig 1100603 ShowStanceList [0,60,0]) ; base : 30 (100603 [90,0,0])
    if (E(a, 4)) s.hit(a, a.atk * PJ(a, "e4.mult", 0.2) * Math.min(PJ(a, "e4.cumuls", 5), swMalus(s)), "quantum", [["boss", 1, 0]], { kind: "other", attack: false }); // texte du jeu : 20 % ATQ par malus (5 max), Bugs et DÉF −45 % compris
    reveAcheron(s); // DÉF réduite
    swBug(s, a);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.silverwolf = {
  make: (s, st) => {
    const u = unit("silverwolf", "quantum", st, { energy: 75, ecost: 110 });
    if (u.renforce && T(u, 3)) u.atk += Math.min(0.5, Math.floor((u.ehr || 0) * 10 + 1e-9) * 0.1) * u.batk; // « Annotation complémentaire »
    if (u.renforce && !T(u, 2)) u.energy -= 20; // trace « Infecter » : +20 énergie au départ
    return u;
  },
  ult: swUlt,
  turn(s, a) {
    if (a.renforce && T(a, 2)) s.gain(a, PJ(a, "a4.energie", 5)); // trace « Infecter »
    swUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      const t = s.allies[0] === a ? s.allies[1] : s.allies[0];
      if (appliqueSi(s, a, PJ(a, "comp.chance", a.renforce ? 1.2 : 0.85))) {
        if (!s.hasWeak("boss", t.elem)) s.g.swRes = { elem: t.elem, tours: 4 };
        implanter(s, "boss", t.elem, 4);
      }
      s.g.swTous = 2;
      s.g.swTousV = PJ(a, "comp.valeur", a.renforce ? 0.13 : nv(a, 0.1, "BPSkill")) + (!a.renforce && T(a, 3) && nbMalus(s) >= 3 ? PJ(a, "a6.valeur", 0.03) : 0); // +3 % : trace A6 de la version de base seulement (AvatarSkillTreeConfig 1006 PointB3 [3, 0.03]) ; la renforcée a une autre A6
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.96, "BPSkill")), "quantum", [["boss", 1, PJ(a, "comp.robustesse", 20)]], swOpts(s, a, "skill"));
      swBug(s, a);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [["boss", 1, PJ(a, "atq.robustesse", 10)]], swOpts(s, a, "basic"));
      swBug(s, a);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Le Fossoyeur (Boothill) --- compétence : Confrontation 2 tours avec le boss (provoqué ; DGT
 * de Boothill subis +30 %, E4 +12 % ; il subit +15 % de sa part), ATQ normale renforcée 220 %
 * (robustesse +50 % par Avantage en poche, 3 max ; pas de PC). Cible en Rupture lors de la
 * renforcée : DGT de rupture physiques à 70 / 120 / 170 % selon les cumuls (robustesse plafonnée
 * à 16 fois celle de l'ATQ normale). Rupture de la cible → +1 Avantage, +10 énergie (E2 +1 PC,
 * Rupture +30 % 2 tours), fin de la Confrontation. Ultime : Faiblesse physique 2 tours, 400 %,
 * action de la cible retardée de 40 %. Traces : CRIT +10 % et DGT CRIT +50 % de l'effet de Rupture
 * (max 30 % / 150 %). E1 +1 cumul au départ, DÉF ignorée 16 % ; E6 +40 % de DGT de rupture. */
function bhOpts(s, a, kind) {
  // E1 (DÉF ignorée 16 %) est portée par a.defIgn (créée dans make) : elle vaut aussi pour les DGT de rupture du talent
  return { kind, dmg_bonus: s.g.confront > 0 ? PJ(a, "comp.valeur", E(a, 5) ? 0.33 : 0.3) + /* E5 : niveau 12 de la compétence, 33 % (AvatarSkillConfig 131502 ParamList #1) */ (E(a, 4) ? PJ(a, "e4.valeur", 0.12) : 0) : 0 };
}
/** Avantage en poche gagné (rupture de la cible en Confrontation) : +1 cumul, A6 énergie, E2 PC + effet de Rupture, fin de la Confrontation. */
function bhPoche(s, a) {
  a.poche = Math.min(PJ(a, "talent.cumuls", 3), a.poche + 1);
  if (T(a, 3)) s.gain(a, PJ(a, "a6.energie", 10)); // trace « À bout portant »
  if (E(a, 2) && a.bhE2t !== (a.toursJoues || 0)) { // texte du jeu (E2) : 1 PC et effet de Rupture +30 % 2 tours, 1 fois par tour
    a.bhE2t = a.toursJoues || 0;
    s.gagnePC(PJ(a, "e2.pc", 1));
    if (!a.e2brk) { a.e2brk = PJ(a, "e2.valeur", 0.3); a.brk += a.e2brk; }
    a.buffs.bhE2 = PJ(a, "e2.duree", 2);
  }
  s.g.confront = 0;
  a.aggroMult = 1;
}
function bhUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    implanter(s, "boss", "phys", PJ(a, "ult.duree", 2));
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 4, "Ultra")), "phys", [["boss", 1, PJ(a, "ult.robustesse", 30)]], bhOpts(s, a, "ult"));
    retarder(s, PJ(a, "ult.avance", 0.4), s.enc ? [s.enc.slot("boss")].filter(Boolean) : null);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.boothill = {
  make: (s, st) => {
    const u = unit("boothill", "phys", st, { energy: 57, ecost: 115, poche: 0 });
    if (E(u, 1)) { u.poche = PJ(u, "e1.cumuls", 1); u.defIgn = (u.defIgn || 0) + PJ(u, "e1.valeur", 0.16); } // E1 : 1 cumul au départ, DÉF ignorée 16 %
    if (T(u, 1)) {
      u.cr += Math.min(PJ(u, "a2.max", 0.3), PJ(u, "a2.valeur", 0.1) * u.brk); // trace « Recharge fantôme »
      u.cd += Math.min(PJ(u, "a2.max2", 1.5), PJ(u, "a2.valeur2", 0.5) * u.brk);
    }
    return u;
  },
  ult: bhUlt,
  turn(s, a) {
    if (a.e2brk && !(a.buffs.bhE2 > 0)) { a.brk -= a.e2brk; a.e2brk = 0; } // fin de l'effet de Rupture +30 % de l'E2
    if (s.g.confront > 0) s.g.confront -= 1;
    if (!(s.g.confront > 0)) a.aggroMult = 1;
    bhUlt(s, a);
    if (!(s.g.confront > 0) && s.peutPC()) {
      s.depensePC();
      s.g.confront = PJ(a, "comp.duree", 2);
      a.aggroMult = 1000;
      if (a.techFaiblesse) { a.techFaiblesse = false; implanter(s, "boss", "phys", PJ(a, "technique.duree", 2)); } // technique
      a.confrontBroken = s.broken;
    }
    if (s.g.confront > 0) {
      const etaitCasse = s.broken;
      s.hit(a, a.atk * PJ(a, "atq-renforcee.mult", nv(a, 2.2, "Normal")), "phys", [["boss", 1, PJ(a, "atq-renforcee.robustesse", 20) * (1 + PJ(a, "atq-renforcee.valeur", 0.5) * a.poche)]], bhOpts(s, a, "basic"));
      if (etaitCasse && a.poche > 0) {
        // Talent : DGT de rupture physiques à 70 / 120 / 170 % (robustesse plafonnée à 16 × 10).
        const m0 = [0, PJ(a, "talent.mult", E(a, 5) ? 0.77 : 0.7), PJ(a, "talent.mult2", E(a, 5) ? 1.32 : 1.2), PJ(a, "talent.mult3", E(a, 5) ? 1.87 : 1.7)][a.poche] // E5 : niveau 12 du talent, 77 / 132 / 187 % (AvatarSkillConfig 131504 ParamList #1-3);
        const rmax = Math.min(800, PJ(a, "talent.robmax", 16) * PJ(a, "atq.robustesse", 10));
        // E6 (texte du jeu) : DGT de rupture en plus = 40 % du multiplicateur initial sur la cible, 70 % sur les cibles adjacentes
        s.degatsRupture(a, "phys", rmax, "boss", m0 * (1 + (E(a, 6) ? PJ(a, "e6.valeur", 0.4) : 0)));
        if (E(a, 6)) for (const adj of ["L", "R"]) s.degatsRupture(a, "phys", rmax, adj, m0 * PJ(a, "e6.valeur2", 0.7), true);
      }
      if (!etaitCasse && s.broken && s.g.confront > 0) bhPoche(s, a); // repli si la Rupture n'est pas passée par surRupture
      s.gain(a, PJ(a, "atq-renforcee.energie", 30));
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, PJ(a, "atq.robustesse", 10)]], bhOpts(s, a, "basic"));
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
    }
    a.lastBasic = true;
  },
};

/* --- Rappa --- ultime : forme du sceau, tour supplémentaire, 3 encres, efficacité de Rupture +50 %,
 * effet de Rupture +30 % ; ATQ normale renforcée (1 encre) : 2 frappes 100 % + 50 % adjacents, puis
 * 100 % sur tous, robustesse à 50 % sans faiblesse (E2 +50 % sur les 2 premières) ; sur un ennemi en
 * Rupture : 60 % de DGT de rupture extrême. Talent : +1 charge par Rupture (10 ; E6 15, +5 au
 * départ et après chaque 3e frappe) ; la 3e frappe inflige 60 % (+50 % par charge) de ses DGT de
 * rupture imaginaires à tous et retire 2 (+1 par charge) de robustesse sans faiblesse. Trace : un
 * ennemi en Rupture subit +2 % de DGT de rupture (+1 % par 100 ATQ au-delà de 2400, max +8 %). */
function rappaUlt(s, a, free = false) {
  if (a.sceau) return;
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    a.sceau = true;
    a.encre = PJ(a, "ult.cumuls", 3);
    a.brk += PJ(a, "ult.valeur2", 0.3);
    a.av = 0;
    if (E(a, 1)) { a.e1ign = PJ(a, "e1.valeur", 0.15); a.defIgn = (a.defIgn || 0) + a.e1ign; } // E1 : DGT qui ignorent 15 % de la DÉF (aussi les DGT de rupture) dans la forme du sceau
    if (E(a, 4)) for (const x of s.allies) changerVit(x, PJ(a, "e4.valeur", 0.12) * x.vitBase);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.rappa = {
  make: (s, st) => {
    const u = unit("rappa", "imag", st, { energy: 70, ecost: 140, charge: 0 });
    if (E(u, 6)) u.charge = PJ(u, "e6.charge", 5);
    return u;
  },
  ult: rappaUlt,
  turn(s, a) {
    rappaUlt(s, a);
    if (a.sceau) {
      // texte du jeu : efficacité de Rupture +50 % de la forme du sceau comptée une seule fois (calcul de hit) ; E1 portée par a.defIgn
      const o = { kind: "basic", faible: true };
      const e2 = E(a, 2) ? 1 + PJ(a, "e2.valeur", 0.5) : 1;
      // robustesse : 10 par frappe sur l'ennemi désigné (5 sans Faiblesse imaginaire, texte du jeu : 50 %), 5 par frappe sur les adjacents
      const base = s.hasWeak("boss", "imag") ? PJ(a, "atq-renforcee.robustesse", 10) : PJ(a, "atq-renforcee.robustesse", 10) * PJ(a, "atq-renforcee.valeur2", 0.5);
      const m = PJ(a, "atq-renforcee.mult", nv(a, 1, "Normal"));
      for (let i = 0; i < 2; i++) s.hit(a, a.atk * m, "imag", [["boss", 1, base * e2], ["L", PJ(a, "atq-renforcee.mult2", 0.5), PJ(a, "atq-renforcee.robustesse2", 5)], ["R", PJ(a, "atq-renforcee.mult2", 0.5), PJ(a, "atq-renforcee.robustesse2", 5)]], { ...o, attack: i === 0 }); // adjacents : 5 + 5 + 5 = 15 (prydwen 2026-12 ; 2,5 avant)
      s.hit(a, a.atk * PJ(a, "atq-renforcee.mult3", nv(a, 1, "Normal")), "imag", AOE(5), { ...o, attack: false });
      // 3e frappe : DGT de rupture imaginaires à 60 % + 50 % par charge, sur tous.
      const f = PJ(a, "talent.mult", 0.6) + PJ(a, "talent.valeur", 0.5) * a.charge;
      s.degatsRupture(a, "imag", 800, "boss", f);
      for (const c of ["L", "R"]) s.degatsRupture(a, "imag", 60, c, f);
      if (s.frag && !s.broken) s.tough -= (PJ(a, "talent.robustesse", 2) + PJ(a, "talent.robustesse2", 1) * a.charge) * 10;
      a.charge = E(a, 6) ? PJ(a, "e6.charge", 5) : 0;
      s.check();
      if (--a.encre <= 0) {
        a.sceau = false;
        a.brk -= PJ(a, "ult.valeur2", 0.3);
        if (a.e1ign) { a.defIgn -= a.e1ign; a.e1ign = 0; }
        if (E(a, 1)) s.gain(a, PJ(a, "e1.energie", 20));
        if (E(a, 4)) for (const x of s.allies) changerVit(x, -PJ(a, "e4.valeur", 0.12) * x.vitBase);
      }
      s.gain(a, PJ(a, "atq-renforcee.energie", 30)); // énergie 30 (AvatarSkillConfig 101408 SPBase 30)
      s.gagnePC(); // rend 1 PC (101408 BPAdd 1)
      a.lastBasic = true;
      return;
    }
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.2, "BPSkill")), "imag", AOE(PJ(a, "comp.robustesse", 10)), { kind: "skill" });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "imag", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Le Dahlia --- compétence : zone 3 tours (efficacité de Rupture +50 % pour tous ; robustesse
 * retirée hors Rupture convertie elle aussi en DGT de rupture extrême), 160 % + adjacents. Ultime :
 * Flétrissement 4 tours (DÉF −18 %, Faiblesses des Partenaires de danse), 300 % réparti. Talent :
 * +35 énergie ; Partenaire = l'allié au plus fort effet de Rupture ; il attaque un ennemi en
 * Rupture → 60 % de DGT de rupture extrême ; ennemi attaqué par le Partenaire → suivi 5 × 30 %
 * (E4 +5), 200 % de rupture extrême sur un ennemi en Rupture, 1 fois par tour ; 1 PC toutes les 2.
 * Traces : départ : effet de Rupture des autres + 24 % du sien + 50 % ; Faiblesse implantée →
 * VIT +30 % 2 tours. E2 toutes RÉS −20 % ; E6 Partenaires +150 % d'effet de Rupture. */
/** Partenaire de danse : le coéquipier désigné, et Le Dahlia elle-même (hors son ATQ de suivi, qui a sa propre conversion à 200 %). */
function dahPart(s, nom, kind) {
  return !!nom && (nom === s.g.partenaire || (nom === "dahlia" && kind !== "fua" && s.has("dahlia")));
}
function dahliaImplant(s, cible = "boss") {
  const d = s.get("dahlia");
  if (!d || !T(d, 3)) return; // trace « Changement de cavalier »
  if (!((d.buffs.dahVit || 0) > 0)) { d.dahVitV = PJ(d, "a6.valeur", 0.3) * d.vitBase; changerVit(d, d.dahVitV); } // retirée à l'expiration (voir fin de tour)
  d.buffs.dahVit = PJ(d, "a6.duree", 2) + 1;
  const att = s.acteur && (s.acteur.mem ? s.acteur.owner : s.acteur);
  if (att && att.elem === "fire" && !s.dahEnCours) {
    // Attaquant de feu : −20 de robustesse fixes sur la cible, +10 % d'énergie max (50 % au plus).
    s.dahEnCours = true;
    s.hit(d, 0, "fire", [[cible, 0, 20]], { kind: "other", attack: false, ignore_weak: true });
    s.dahEnCours = false;
    const e = Math.min(0.1 * d.ecost, 0.5 * d.ecost - (d.dahT3E || 0));
    if (e > 0) {
      d.dahT3E = (d.dahT3E || 0) + e;
      d.energy += e;
    }
  }
}
function dahliaSuivi(s, d) {
  if (d.suiviFait) return;
  d.suiviFait = true;
  const n = PJ(d, "talent.nb", 5) + (E(d, 4) ? PJ(d, "e4.nb", 5) : 0);
  for (let i = 0; i < n; i++) {
    const c = cibleAlea(s);
    const casse = c === "boss" && s.broken;
    s.hit(d, d.atk * PJ(d, "talent.mult", nv(d, 0.3, "Talent")), "fire", [[c, 1, PJ(d, "talent.robustesse", 3)]], { kind: "fua", attack: i === 0 });
    s.gain(d, 2); // AvatarSkillConfig 132104 SPBase 2, SPHitRatio 1 par rebond (Avatar_Constance_00_Insert_Phase02)
    if (casse) s.pool -= NIV80 * 0.3 * (1 + d.brk) * PJ(d, "talent.valeur2", 2) * 0.5;
  }
  d.suivis = (d.suivis || 0) + 1;
  if (d.suivis % 2 === 0 && T(d, 2)) s.gagnePC(PJ(d, "a4.pc", 1)); // trace « Pleurs, âme éteinte »
  if (E(d, 4)) s.g.dahVuln = PJ(d, "e4.duree", 2);
  // texte du jeu (E6) : l'ATQ de suivi avance de 20 % la prochaine action de tous les Partenaires de danse (Le Dahlia et son coéquipier)
  if (E(d, 6)) {
    fwd(s, d, PJ(d, "e6.avance", 0.2));
    const p = s.get(s.g.partenaire);
    if (p && p !== d) fwd(s, p, PJ(d, "e6.avance", 0.2));
  }
}
function dahliaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.g.fletri = PJ(a, "ult.duree", 4);
    // texte du jeu : applique les Faiblesses de TOUS les Partenaires de danse (Le Dahlia, feu, et son coéquipier)
    const p = s.get(s.g.partenaire);
    if (p) implanter(s, "boss", p.elem, PJ(a, "ult.duree", 4));
    if (!p || p.elem !== "fire") implanter(s, "boss", "fire", PJ(a, "ult.duree", 4));
    s.hit(a, (a.atk * PJ(a, "ult.mult", nv(a, 3, "Ultra"))) / 3, "fire", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult", reparti: true });
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.dahlia = {
  make: (s, st) => {
    const u = unit("dahlia", "fire", st, { energy: 65, ecost: 130 });
    u.energy += PJ(u, "talent.energie", 35) * (1 + (u.err || 0)); // talent : 35 énergie en entrant en combat (non fixe)
    s.dahliaDepart = true;
    return u;
  },
  ult: dahliaUlt,
  turn(s, a) {
    a.suiviFait = false;
    if (s.g.dahZone > 0) s.g.dahZone -= 1;
    dahliaUlt(s, a);
    if (!(s.g.dahZone > 0) && s.peutPC(1)) {
      s.depensePC();
      s.g.dahZone = PJ(a, "comp.duree", 3);
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.6, "BPSkill")), "fire", [["boss", 1, PJ(a, "comp.robustesse", 10)], ["L", 1, PJ(a, "comp.robustesse2", 10)], ["R", 1, PJ(a, "comp.robustesse2", 10)]], { adjacents: true, kind: "skill" }); // robustesse 10 sur la cible et 10 sur les adjacents (AvatarSkillConfig 132102 ShowStanceList [30,0,30])
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Mydei --- tout sur les PV max. Charge : +1 par 1 % de PV perdus (200 max). Compétence :
 * −50 % des PV actuels, 90 % + 50 % adjacents. Ultime : soin 20 %, +20 charge, 160 % + 100 %,
 * provoque. À 100 de charge : Vendetta (soin 25 %, avance de 100 %, PV max +50 %, DÉF à 0) ; en
 * Vendetta, Roi régicide automatique (−35 % PV actuels, 110 % + 66 %) ; à 150 : tour supplémentaire
 * et Dieu déicide (280 % + 168 %, −150 ; E1 +30 % et sur tous ; E6 100, Vendetta au départ).
 * Trace : PV > 4000 → par tranche de 100 : CRIT +1,2 %, charge +2,5 % sur les DGT ennemis, soins
 * reçus +0,75 % (40 tranches). E2 DÉF ignorée 15 % en Vendetta ; E4 DGT CRIT +30 % en Vendetta. */
function mydeiCharge(s, a, x) {
  if (a.sansCharge) return;
  a.charge = Math.min(PJ(a, "talent.max", 200), a.charge + x);
  if (!a.vendetta && a.charge >= PJ(a, "talent.seuil", 100)) {
    a.charge -= PJ(a, "talent.seuil", 100);
    a.vendetta = true;
    a.pvV = PJ(a, "talent.pvmax", 0.5) * a.max;
    a.max += a.pvV;
    s.heal(a, PJ(a, "talent.valeur", 0.25) * a.max);
    a.dfAvant = a.df;
    a.df = 0;
    a.av = 0;
  }
  const seuilDieu = E(a, 6) ? PJ(a, "e6.charge", 100) : PJ(a, "comp-dieu.charge", 150); // E6 : 100 au lieu de 150
  if (a.vendetta && a.charge >= seuilDieu && !s.mydeiEnCours) {
    s.mydeiEnCours = true;
    a.charge -= seuilDieu;
    a.sansCharge = true;
    const m = PJ(a, "comp-dieu.mult", nv(a, 2.8, "BPSkill")) * (E(a, 1) ? 1 + PJ(a, "e1.valeur", 0.3) : 1);
    const mBase = PJ(a, "comp-dieu.mult", nv(a, 2.8, "BPSkill"));
    const m2 = PJ(a, "comp-dieu.mult2", 0.6 * mBase) / mBase; // 60 % du multiplicateur principal sur les adjacents (168 % / 280 %)
    s.hit(a, a.max * m, "imag", E(a, 1) ? AOE(PJ(a, "comp-dieu.robustesse", 30)) : [["boss", 1, PJ(a, "comp-dieu.robustesse", 30)], ["L", m2, 20], ["R", m2, 20]], mydeiOpts(a, "skill"));
    s.gain(a, PJ(a, "comp-dieu.energie", 10)); // texte du jeu : Dieu déicide rend 10 d'énergie (SPBase 140411)
    a.sansCharge = false;
    s.mydeiEnCours = false;
  }
}
function mydeiOpts(a, kind) {
  return { kind, def_ign: a.vendetta && E(a, 2) ? PJ(a, "e2.def", 0.15) : 0, cd_bonus: a.vendetta && E(a, 4) ? PJ(a, "e4.valeur", 0.3) : 0 };
}
function mydeiUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.heal(a, PJ(a, "ult.soin", 0.2) * a.max);
    const mu = PJ(a, "ult.mult", nv(a, 1.6, "Ultra"));
    const r2 = PJ(a, "ult.mult2", 0.625 * mu) / mu; // 100 % sur les adjacents (= 0,625 × 160 %)
    s.hit(a, a.max * mu, "imag", [["boss", 1, PJ(a, "ult.robustesse", 20)], ["L", r2, 20], ["R", r2, 20]], mydeiOpts(a, "ult")); // robustesse 20 + 20 (prydwen 2026-12 ; 30 sur la cible avant)
    a.aggroMult = 1000;
    a.buffs.provoc = PJ(a, "ult.duree", 2) + 1;
    mydeiCharge(s, a, PJ(a, "ult.charge", 20));
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.mydei = {
  make: (s, st) => {
    const u = unit("mydei", "imag", st, { energy: 80, ecost: 160, charge: 0 });
    const tranches = !T(u, 3) ? 0 : Math.min(PJ(u, "a6.max", 40), Math.max(0, Math.floor((u.max - PJ(u, "a6.seuil", 4000)) / 100))); // trace « Tunique funeste »
    u.cr += PJ(u, "a6.valeur", 0.012) * tranches;
    u.healB += PJ(u, "a6.valeur3", 0.0075) * tranches;
    if (E(u, 6)) mydeiCharge(s, u, PJ(u, "e6.charge", 100));
    return u;
  },
  ult: mydeiUlt,
  turn(s, a) {
    if (!((a.buffs.provoc || 0) > 0)) a.aggroMult = 1;
    mydeiUlt(s, a);
    if (a.vendetta) {
      s.lose(a, a.hp * PJ(a, "comp-vendetta.pv", 0.35), true);
      const m = PJ(a, "comp-vendetta.mult", nv(a, 1.1, "BPSkill"));
      const m2 = PJ(a, "comp-vendetta.mult2", 0.6 * m) / m; // 66 % = 60 % × 110 %
      s.hit(a, a.max * m, "imag", [["boss", 1, PJ(a, "comp-vendetta.robustesse", 20)], ["L", m2, 10], ["R", m2, 10]], mydeiOpts(a, "skill"));
      s.gain(a, PJ(a, "comp-vendetta.energie", 30));
    } else if (s.peutPC()) {
      s.depensePC();
      s.lose(a, a.hp * PJ(a, "comp.pv", 0.5), true);
      const m = PJ(a, "comp.mult", nv(a, 0.9, "BPSkill"));
      const m2 = PJ(a, "comp.mult2", nv(a, 0.5, "BPSkill")) / m;
      s.hit(a, a.max * m, "imag", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", m2, 10], ["R", m2, 10]], mydeiOpts(a, "skill"));
      s.gain(a, PJ(a, "comp.energie", 30));
    } else {
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "imag", [["boss", 1, PJ(a, "atq.robustesse", 10)]], mydeiOpts(a, "basic"));
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
    }
    a.lastSkill = true;
  },
};

/* --- Anaxa --- chaque frappe implante une Faiblesse aléatoire (nouvelle d'abord) 3 tours ; à ≥ 5
 * types : Révélation intrinsèque (+30 % DGT d'Anaxa ; ATQ normale / compétence dessus → 1 compétence
 * gratuite de plus, une fois). Compétence : 70 % puis 4 × 70 % (ennemis pas encore touchés
 * d'abord), +20 % par ennemi présent. Ultime : Sublimation (toutes les Faiblesses jusqu'au tour de
 * l'ennemi ; le boss résiste au contrôle), 160 % sur tous. Traces : ATQ normale +10 énergie, +30
 * énergie sans Révélation en début de tour ; 1 perso de l'Érudition : DGT CRIT +140 %, 2 ou plus :
 * DGT de tous +50 % ; DÉF ignorée 4 % par type de Faiblesse (7). E1 +1 PC (1re compétence), DÉF
 * −16 % ; E2 RÉS −20 % ; E4 ATQ +30 % (2) ; E6 DGT ×1,3 et les deux effets de l'Érudition. */
const ELEMS7 = ["phys", "fire", "ice", "light", "wind", "quantum", "imag"];
function anaxaFrappe(s, a, c, mult, kind, attack) {
  const manquants = ELEMS7.filter((e) => !s.hasWeak(c, e));
  implanter(s, c, manquants.length ? manquants[Math.floor(s.rand() * manquants.length)] : s.choice(ELEMS7), PJ(a, "talent.duree", 3));
  const n = nbFaiblesses(s, c);
  s.hit(a, a.atk * mult, "wind", [[c, 1, kind === "basic" ? PJ(a, "atq.robustesse", 10) : PJ(a, "comp.robustesse", 10)]], { ...anaxaOpts(s, a, kind, n), attack }); // compétence : 10 par frappe (ConfigAbility Anaxa Skill02 : Stance_One sans facteur ; AvatarSkillConfig 140502) ; 5 avant
  return n >= PJ(a, "talent.seuil", 5);
}
/** Options de DGT d'Anaxa : Révélation intrinsèque (≥ 5 Faiblesses), compétence × nombre d'ennemis, Érudition (A4), DÉF ignorée (A6), E6. */
function anaxaOpts(s, a, kind, n) {
  const erudits = s.allies.filter((x) => x.voie === "Mage").length;
  return {
    kind,
    dmg_bonus: (n >= PJ(a, "talent.seuil", 5) ? PJ(a, "talent.valeur", 0.3) : 0) + (kind === "skill" ? 3 * PJ(a, "comp.valeur", 0.2) : 0), // compétence : +20 % par ennemi (3 ennemis supposés)
    cd_bonus: erudits === 1 || E(a, 6) ? PJ(a, "a4.valeur", 1.4) : 0,
    def_ign: T(a, 3) ? PJ(a, "a6.valeur", 0.04) * Math.min(PJ(a, "a6.max", 7), n) : 0, // trace « Métamorphose intrinsèque »
    extra_mult: E(a, 6) ? PJ(a, "e6.valeur", 1.3) : 1,
  };
}
function anaxaCompetence(s, a) {
  const ordre = ["boss", "L", "R", "boss", "boss", "L", "R", "boss"];
  const n = PJ(a, "comp.nb", 5) + (a.odeInstances || 0); // Cyrène, Ode à la Raison : +3 instances (1 tour)
  a.odeInstances = 0;
  let rev = false;
  for (let i = 0; i < n; i++) rev = anaxaFrappe(s, a, ordre[i], PJ(a, "comp.mult", nv(a, 0.7, "BPSkill")), "skill", i === 0) || rev;
  if (s.g.odeRaison && !s.g.odeVeriteFaite) {
    s.g.odeVeriteFaite = true;
    s.g.odeVerite = 1; // Véritable connaissance jusqu'au prochain tour d'Anaxa
  }
  if (E(a, 1)) s.g.anaxaDef = PJ(a, "e1.duree", 2);
  if (E(a, 4)) {
    // texte du jeu : ATQ +30 % 2 tours, cumulable 2 fois ; sans effet encore actif, le cumul repart à 1 (avant : il restait à 2 après expiration)
    a.e4N = (a.buffs.anaxaE4 || 0) > 0 ? Math.min(PJ(a, "e4.cumuls", 2), (a.e4N || 0) + 1) : 1;
    a.buffs.anaxaE4 = PJ(a, "e4.duree", 2) + 1;
  }
  return rev;
}
function anaxaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.g.sublime = 1;
    // Sublimation : les 7 types de Faiblesse sont présents → Révélation intrinsèque (+30 % DGT), DÉF ignorée de A6 (7 types) et DGT CRIT de A4 s'appliquent aussi à l'ultime
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.6, "Ultra")), "wind", AOE(PJ(a, "ult.robustesse", 20)), anaxaOpts(s, a, "ult", 7));
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.anaxa = {
  make: (s, st) => {
    const u = unit("anaxa", "wind", st, { energy: 70, ecost: 140, voie: "Mage" });
    if (T(u, 2)) s.anaxaErudition = true; // trace « Vide nécessaire »
    if (E(u, 2)) s.anaxaDepart = true; // E2 : Implant de Faiblesse à l'entrée des ennemis
    return u;
  },
  ult: anaxaUlt,
  turn(s, a) {
    if (s.g.odeVerite > 0) s.g.odeVerite = 0;
    if (T(a, 1) && nbFaiblesses(s, "boss") < PJ(a, "talent.seuil", 5)) s.gain(a, PJ(a, "a2.energie", 30)); // trace « Vagabond signifiant »
    anaxaUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      if (E(a, 1) && !a.pcRendu) {
        a.pcRendu = true;
        s.gagnePC(PJ(a, "e1.pc", 1));
      }
      const rev = anaxaCompetence(s, a);
      if (rev) anaxaCompetence(s, a); // compétence gratuite sur une cible en Révélation intrinsèque
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      const rev = anaxaFrappe(s, a, "boss", PJ(a, "atq.mult", nv(a, 1, "Normal")), "basic", true);
      if (rev) anaxaCompetence(s, a);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20) + (T(a, 1) ? PJ(a, "a2.energie2", 10) : 0)); // trace « Vagabond signifiant » : ATQ normale +10
      a.lastBasic = true;
    }
  },
};


/* --- Cipher --- talent : le boss est le Patron ; un allié l'attaque → ATQ de suivi 150 % (1 fois
 * par tour, DGT CRIT +100 %) ; Cipher enregistre 12 % des DGT non réels infligés au Patron (8 %
 * ailleurs ; ×1,5 / ×2 à ≥ 140 / 170 VIT, E1 ×1,5). Ennemis : DGT subis +40 % (trace). Compétence :
 * Affaiblissement (DGT ennemis −10 %), ATQ +30 % 2 tours, 200 % + 100 % adjacents. Ultime : 120 % +
 * DGT réels 25 % de l'enregistré, puis 40 % sur tous + 75 % réparti ; compteur remis à zéro.
 * Traces : CRIT +25 / 50 % à ≥ 140 / 170 VIT. E1 suivi → ATQ +80 % 2 tours ; E2 DGT subis +30 % ;
 * E4 +50 % ATQ en additionnels quand un allié frappe le Patron ; E6 suivi +350 %, +16 % enregistré. */
function cipherVit(a) {
  return a.spd >= 170 ? 2 : a.spd >= 140 ? 1 : 0;
}
function cipherUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    const rec = a.record || 0;
    a.record = E(a, 6) ? PJ(a, "e6.valeur3", 0.2) * rec : 0; // E6 (texte du jeu) : après la remise à zéro, restitue 20 % de la valeur enregistrée
    s.cipherCompte = false;
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.2, "Ultra")), "quantum", [["boss", 1, PJ(a, "ult.robustesse", 30) - PJ(a, "ult.robustesse2", 20)]], { kind: "ult" }); // robustesse 30 au total sur la cible : 10 ici = Stance_One − Stance_Adj (AvatarSkillConfig 140603 ShowStanceList [90,0,60] ; expression AQABAQMR)
    s.hit(a, a.atk * PJ(a, "ult.mult2", nv(a, 0.4, "Ultra")), "quantum", AOE(PJ(a, "ult.robustesse2", 20)), { kind: "ult", attack: false }); // 2e coup sur la cible et les adjacents : Stance_Adj = 20 (total 30 sur la cible)
    // texte du jeu : DGT réels = 25 % de la valeur enregistrée sur la cible, puis 75 % répartis entre toutes les cibles → 100 % au total
    // (avant : seulement 25 % + 75 % / 3 des DGT enregistrés)
    s.pool -= (PJ(a, "ult.valeur", 0.25) + PJ(a, "ult.valeur2", 0.75)) * rec;
    s.cipherCompte = true;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.cipher = {
  make: (s, st) => {
    const u = unit("cipher", "quantum", st, { energy: 65, ecost: 130, record: 0 });
    if (T(u, 1)) u.cr += [0, PJ(u, "a2.cr", 0.25), PJ(u, "a2.cr2", 0.5)][cipherVit(u)]; // trace « Foulées empyréennes »
    s.cipherCompte = true;
    return u;
  },
  ult: cipherUlt,
  turn(s, a) {
    a.suiviFait = false;
    cipherUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.g.affaibli = PJ(a, "comp.duree", 2);
      a.buffs.cipherAtk = PJ(a, "comp.duree", 2) + 1;
      const m = PJ(a, "comp.mult", nv(a, 2, "BPSkill"));
      const m2 = PJ(a, "comp.mult2", nv(a, 1, "BPSkill")) / m;
      s.hit(a, a.atk * m, "quantum", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", m2, 10], ["R", m2, 10]], { kind: "skill" });
      if (a.name === "cipher") reveAcheron(s); // Affaibli
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    if (s.g.affaibli > 0) s.g.affaibli -= 1;
  },
};

/* --- Hyacine + Ica --- tout sur les PV max. Ica : PV = 50 % de ceux de Hyacine, VIT 0 (hors de
 * l'ordre d'action). Compétence : invoque Ica, soin 8 % + 160 à tous (Ica 10 % + 200). Ultime :
 * invoque, soin 10 % + 200, Pétrichor 3 tours (PV max de tous +30 % + 600 ; E1 +50 %) ; en Pétrichor,
 * après chaque capacité de Hyacine, Ica joue : DGT de vent sur tous = 20 % des soins cumulés de
 * Hyacine et Ica, compteur divisé par 2 (E6 : −12 % seulement). Talent : chaque soin → DGT d'Ica
 * +80 % 2 tours (3 cumuls). Ica : un allié qui perd des PV est soigné de 2 % + 20 au début de son
 * tour (Ica perd 4 % de ses PV), et tous en Pétrichor. Traces : CRIT +100 % ; soins +25 % sous 50 %
 * PV ; VIT > 200 : PV +20 %, soins +1 % par point (200). +15 énergie par invocation (+30 la 1re) ;
 * Ica disparaît → Hyacine avance de 30 %. E2 allié blessé VIT +30 % 2 tours ; E6 PÉN +20 % à tous. */
function hyaSoin(s, a, x, k, plat) {
  const bas = (x.hp - x.over) / x.max <= 0.5 ? PJ(a, "a2.valeur", 0.25) : 0;
  const vit = a.spd > PJ(a, "a6.seuil", 200) ? Math.min(PJ(a, "a6.max", 200) * PJ(a, "a6.valeur2", 0.01), (a.spd - PJ(a, "a6.seuil", 200)) * PJ(a, "a6.valeur2", 0.01)) : 0;
  const v = (a.max * k + plat) * (1 + a.healB + bas + vit);
  s.heal(x, v);
  s.g.soinsHya = (s.g.soinsHya || 0) + v;
  a.icaDgt = Math.min(PJ(a, "talent.cumuls", 3), (a.buffs.icaDgt > 0 ? a.icaDgt || 0 : 0) + 1);
  a.buffs.icaDgt = PJ(a, "talent.duree", 2) + 1;
  s.cibler(a, [x], true);
}
function hyaIca(s, a) {
  if (!s.ica) {
    s.ica = { hp: PJ(a, "talent.valeur2", 0.5) * a.max, max: PJ(a, "talent.valeur2", 0.5) * a.max };
    s.gain(a, PJ(a, "ica.energie", 15) + (s.icaVu ? 0 : PJ(a, "ica.energie2", 30)));
    s.icaVu = true;
  }
}
function icaAgit(s, a) {
  if (!s.ica) return;
  const pc = s.g.soinsHya || 0;
  s.hit(a, PJ(a, "ica.mult", 0.2) * pc * (1 + PJ(a, "talent.valeur", 0.8) * (a.buffs.icaDgt > 0 ? a.icaDgt || 0 : 0)), "wind", AOE(PJ(a, "ica.robustesse", 10)), { kind: "mem", attack: true, cr_bonus: 0 });
  s.g.soinsHya = pc * (E(a, 6) ? 1 - PJ(a, "e6.valeur", 0.12) : 1 - PJ(a, "ica.valeur", 0.5));
}
function hyaPetrichor(s, a, on) {
  for (const x of s.allies) {
    if (on && !x.petri) {
      x.petri = (PJ(a, "ult.valeur", 0.3) + (E(a, 1) ? PJ(a, "e1.valeur", 0.5) : 0)) * x.max + PJ(a, "ult.valeur2", 600);
      x.max += x.petri;
      x.hp += x.petri;
    } else if (!on && x.petri) {
      x.max -= x.petri;
      x.hp = Math.min(x.hp, x.max);
      x.petri = 0;
    }
  }
}
function hyaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    hyaIca(s, a);
    for (const x of s.allies) hyaSoin(s, a, x, PJ(a, "ult.soin", nv(a, 0.1, "Ultra")), PJ(a, "ult.soin2", nv(a, 200, "Ultra")));
    if (T(a, 2)) for (const x of s.allies) s.dissiper(x); // « Caresse tempétueuse »
    a.petrichor = PJ(a, "ult.duree", 3);
    hyaPetrichor(s, a, true);
    icaAgit(s, a);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.hyacine = {
  make: (s, st) => {
    const u = unit("hyacine", "wind", st, { energy: 70, ecost: 140 });
    if (T(u, 1)) u.cr += PJ(u, "a2.cr", 1); // trace « Sourire nébuleux »
    if (T(u, 3) && u.spd > PJ(u, "a6.seuil", 200)) {
      u.max *= 1 + PJ(u, "a6.valeur", 0.2); // trace « Arrêt tempétueux »
      u.hp = u.max;
      // texte du jeu (E4) : DGT CRIT de Hyacine et d'Ica +2 % par point de VIT en excédent (200 points au plus, comme la trace)
      if (E(u, 4)) u.cd += PJ(u, "e4.valeur", 0.02) * Math.min(PJ(u, "a6.max", 200), u.spd - PJ(u, "a6.seuil", 200));
    }
    return u;
  },
  ult: hyaUlt,
  turn(s, a) {
    if (a.petrichor > 0 && --a.petrichor === 0) hyaPetrichor(s, a, false);
    hyaUlt(s, a);
    const low = plusBas(s);
    if ((!s.ica || (low.hp - low.over) / low.max < 0.6) && s.peutPC(reserveSoin(low))) {
      s.depensePC();
      hyaIca(s, a);
      for (const x of s.allies) hyaSoin(s, a, x, PJ(a, "comp.soin", nv(a, 0.08, "BPSkill")), PJ(a, "comp.soin2", nv(a, 160, "BPSkill")));
      if (T(a, 2)) for (const x of s.allies) s.dissiper(x); // « Caresse tempétueuse »
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "wind", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    if (a.petrichor > 0) icaAgit(s, a);
  },
};

/* --- Cérydra --- compétence : Décoration militaire au DPS (ATQ +24 % de celle de Cérydra), +1
 * charge (8 max) ; à 6 : Noblesse (DGT CRIT de compétence +72 %, PÉN de RÉS +10 %) ; sa compétence
 * sous Noblesse = Coup de main, puis −6 charges. Talent : le décoré utilise ATQ normale ou compétence
 * → +1 charge, +5 énergie à Cérydra ; après chacune de ses attaques, +60 % ATQ de Cérydra en
 * additionnels (20 fois par ultime ; E6 +300 %). Ultime : +2 charges, 240 % sur tous (E4 +240 %).
 * Traces : CRIT +100 % ; DGT CRIT +18 % par 100 ATQ au-delà de 2000 (360 % max) ; compétence →
 * VIT +20 pour elle et le décoré 3 tours. E1 décoré DÉF ignorée 16 % (+20 % en Noblesse) ; E2 décoré
 * +40 % DGT, Cérydra +160 % ; E6 décoré PÉN +20 %. */
function cerCharge(s, a, n) {
  a.charge = Math.min(8, a.charge + n);
  if (a.charge >= 6) s.g.noblesse = true;
}
function cerUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    cerCharge(s, a, PJ(a, "ult.charges", 2));
    a.addN = PJ(a, "talent.cumuls", 20);
    if (!s.g.deco) {
      s.g.deco = s.allies[0] === a ? s.allies[1].name : s.allies[0].name;
      s.g.decoAtk = PJ(a, "talent.valeur", nv(a, 0.24, "Talent")) * a.atk; // texte du jeu : le bonus d'ATQ du décoré vient aussi de l'ultime
    }
    s.hit(a, a.atk * (PJ(a, "ult.mult", nv(a, 2.4, "Ultra")) + (E(a, 4) ? 2.4 : 0)), "wind", AOE(20), { kind: "ult", dmg_bonus: E(a, 2) && s.g.deco ? 1.6 : 0 });
    mom(s, a);
    tribbieFua(s, a);
  }
}
/** Compétence de Cérydra sur `t` (aussi lancée gratuitement par sa technique au début du combat). */
function cerComp(s, a, t) {
  if (s.g.deco !== t.name) a.charge = 0;
  s.g.deco = t.name;
  s.g.decoAtk = PJ(a, "talent.valeur", nv(a, 0.24, "Talent")) * a.atk;
  cerCharge(s, a, 1);
  if (T(a, 3)) { // trace « Vici » : VIT +20 pour Cérydra et le porteur de la Décoration
    if (!((a.buffs.cerVit || 0) > 0)) {
      changerVit(a, 20);
      changerVit(t, 20);
      a.cerVitCible = t;
    }
    a.buffs.cerVit = PJ(a, "a6.duree", 3); // 3 tours de Cérydra, tour de la compétence compris (AvatarSkillTreeConfig 1412103 ParamList [5, 20, 3]) ; retrait quand il vaut 1 au début de son tour
  }
  s.cibler(a, [t]);
  if (E(a, 1)) s.gain(t, 2); // E1, texte du jeu : +2 énergie au décoré
  s.gain(a, PJ(a, "comp.energie", 30));
  a.lastSkill = true;
}
KITS.cerydra = {
  make: (s, st) => {
    const u = unit("cerydra", "wind", st, { energy: 65, ecost: 130, charge: 0, addN: 20 });
    if (T(u, 2)) u.cr += 1; // trace « Vidi »
    if (T(u, 1)) u.cd += Math.min(3.6, Math.max(0, Math.floor((u.atk - 2000) / 100)) * 0.18); // trace « Veni »
    return u;
  },
  ult: cerUlt,
  turn(s, a) {
    cerUlt(s, a);
    const t = sundayTarget(s, a);
    if (s.peutPC(1)) {
      s.depensePC();
      cerComp(s, a, t);
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "wind", [["boss", 1, 10]], { kind: "basic", dmg_bonus: E(a, 2) && s.g.deco ? 1.6 : 0 });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    if ((a.buffs.cerVit || 0) === 1 && a.cerVitCible) {
      changerVit(a, -20);
      changerVit(a.cerVitCible, -20);
      a.cerVitCible = null;
    }
  },
};

/* --- Nocterna + Nox --- tout sur les PV max. Nox : PV = 50 % de ceux de Nocterna, VIT 160, aggro
 * élevée, joue tout de suite à l'invocation ; tant qu'il est là, Nocterna et Nox +50 % DGT. Tour de
 * Nox : 50 % de ses PV + 10 % par 4 Vestiges, +1 Vestige ; à ≥ 16 Vestiges : Évanouissement des
 * rêves (12 % de ses PV par Vestige sur la cible, 6 % sur les autres), puis Nox disparaît (+1 PC,
 * VIT de Nocterna +10 % + 1 % par Vestige, 40 max). Talent : Nocterna ou Nox perd des PV → DGT CRIT
 * +60 % 2 tours, +2 Vestiges. Compétence : −10 % PV, invoque / soigne Nox de 50 %, DGT CRIT des
 * mnémesprits + 24 % de ceux de Nocterna 2 tours, +2 Vestiges (+12 en Énigme). Ultime : invoque,
 * Nox 200 % de ses PV sur tous, Énigme sibylline (DGT subis +30 %, leurs DGT +60 %, 2 charges).
 * Traces : CRIT +35 % ; chaque capacité −5 % PV actuels → DGT CRIT +15 % ; +70 énergie et 1 Vestige
 * au départ ; +5 énergie et +1 Vestige par capacité ; DGT CRIT des mnémesprits +5 / 15 / 50 / 65 %
 * selon 1 / 2 / 3 / 4 persos du Souvenir. E2 DGT CRIT +40 %, +2 Vestiges par gain. */
function noxInvoque(s, a) {
  if (s.nox && s.nox.alive) {
    s.heal(s.nox, PJ(a, "comp.soin", 0.5) * s.nox.max);
    return;
  }
  const n = new U({ name: "nox", elem: "ice", hp: PJ(a, "talent.pv", 0.5) * a.max, spd: PJ(a, "talent.vit", 160), mem: true, owner: a, cr: a.cr, cd: a.cd, dmg: a.dmg, df: a.df, energy: null, aggro: 300, ciblable: true });
  n.av = 0;
  n.disparition = (b) => noxDisparait(b, 0);
  s.nox = n;
  s.extra.push(n);
}
function noxDisparait(s, vest) {
  const n = s.nox;
  if (!n) return;
  n.alive = false;
  s.extra.splice(s.extra.indexOf(n), 1);
  s.nox = null;
  const a = n.owner;
  const vv = (PJ(a, "adieu.valeur", 0.1) + PJ(a, "adieu.valeur2", 0.01) * Math.min(PJ(a, "adieu.max", 40), vest)) * a.vitBase;
  changerVit(a, vv);
  a.noxVit = vv;
}
function nocVest(s, a, n) {
  a.vest += n + (E(a, 2) ? 2 : 0);
  if (a.vest >= 16 && s.nox && !a.vestPret) {
    a.vestPret = true;
    s.nox.av = 0;
  }
}
function nocCout(s, a) {
  s.lose(a, a.hp * PJ(a, "a2.pv", 0.05), true);
  a.buffs.nocCd = PJ(a, "a2.duree", 2) + 1;
  s.gain(a, PJ(a, "a4.energie", 5));
  nocVest(s, a, PJ(a, "a4.vestiges", 1));
}
function nocUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    noxInvoque(s, a);
    s.hit(s.nox, s.nox.max * PJ(a, "ult.mult", nv(a, 2, "Ultra")), "ice", AOE(PJ(a, "ult.robustesse", 30)), { kind: "ult" }); // texte du jeu : robustesse 30
    s.g.enigmeSib = PJ(a, "ult.charges", 2) + (E(a, 2) ? PJ(a, "e2.charges", 2) : 0);
    nocCout(s, a);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.nocterna = {
  make: (s, st) => {
    const u = unit("nocterna", "ice", st, { energy: 120 + (st.traces && st.traces[2] === false ? 0 : 70), ecost: 240, vest: 1 });
    if (T(u, 1)) u.cr += PJ(st, "a2.cr", 0.35); // trace « Lune sereine dans l'obscurité »
    if (E(u, 2)) u.cd += PJ(st, "e2.cd", 0.4);
    s.nocDepart = true;
    return u;
  },
  ult: nocUlt,
  turn(s, a) {
    if (a.noxVit) {
      changerVit(a, -a.noxVit);
      a.noxVit = 0;
    }
    if (s.g.enigmeSib !== undefined && s.g.enigmeSib <= 0) s.g.enigmeSib = undefined;
    nocUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.lose(a, a.hp * PJ(a, "comp.pv", 0.1), true);
      noxInvoque(s, a);
      s.g.nocMemoCd = PJ(a, "comp.duree", 2);
      nocVest(s, a, PJ(a, "comp.vestiges", 2) + (s.g.enigmeSib > 0 ? PJ(a, "comp.vestiges2", 12) : 0));
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "ice", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    nocCout(s, a);
    if (s.g.nocMemoCd > 0) s.g.nocMemoCd -= 1;
  },
};
KITS.nox = {
  make: () => null,
  ult: () => {},
  turn(s, n) {
    const a = n.owner;
    if (a.vest >= 16) {
      const v = a.vest;
      s.hit(n, n.max * PJ(a, "evanouissement.valeur", 0.12) * v, "ice", [["boss", 1, 30], ["L", PJ(a, "evanouissement.valeur2", 0.06) / PJ(a, "evanouissement.valeur", 0.12), PJ(a, "evanouissement.robustesse2", 20)], ["R", PJ(a, "evanouissement.valeur2", 0.06) / PJ(a, "evanouissement.valeur", 0.12), PJ(a, "evanouissement.robustesse2", 20)]], { kind: "mem" }); // robustesse 30 / 20 (ShowStanceList [90, 60, 0])
      a.vest = E(a, 6) ? Math.floor(PJ(a, "e6.vestiges", 0.3) * v) : 0; // E6, texte du jeu : Nocterna obtient 30 % des Vestiges consommés
      a.vestPret = false;
      if (s.g.enigmeSib > 0) s.g.enigmeSib -= 1;
      s.gagnePC();
      noxDisparait(s, v);
      return;
    }
    s.hit(n, n.max * (PJ(a, "pluie.mult", nv(a, 0.5, "MemospriteSkill")) + PJ(a, "pluie.valeur", 0.1) * Math.floor(a.vest / PJ(a, "pluie.palier", 4))), "ice", [["boss", 1, PJ(a, "pluie.robustesse", 10)]], { kind: "mem" });
    s.gain(a, PJ(a, "a4.energie", 5));
    nocVest(s, a, PJ(a, "pluie.vestiges", 1) + PJ(a, "a4.vestiges", 1));
  },
};

/* --- Cyrène + le Démiurge --- Bénédictions (Odes) propres aux 13 Héritiers chryséens : Tribbie,
 * Aglaé, Cipher, Hysilens, Mydei, Anaxa, Pionnier (Souvenir), Castorice, Phainon, Hyacine, Cérydra,
 * Nocterna et Dan Heng • Permansor Terrae ; tout autre DPS reçoit l'effet générique (+40 % DGT, 3 tours).
 * Talent : DGT de tous +20 % ;
 * Réminiscence : +1 quand un allié sous Avenir agit (Avenir rendu après chaque action de Cyrène),
 * ATQ normale +1, compétence +3 ; départ +2 / 3 / 6 selon 1 / 2 / 3 persos du Souvenir. Compétence :
 * zone 2 tours — chaque instance de DGT alliée inflige 24 % de DGT réels en plus. Ultime (une fois,
 * à 24) : invoque le Démiurge (PV = ceux de Cyrène), il joue tout de suite (60 % de ses PV sur tous,
 * bénédiction du DPS), les ultimes de tous les coéquipiers partent, Vagues de l'histoire (ATQ
 * normale renforcée 30 % + 30 % sur tous, +3, CRIT +50 %, zone permanente) ; ensuite à 12, l'ultime
 * redonne un tour au Démiurge. Trace : VIT ≥ 180 → DGT de tous +20 %, PÉN glace +2 % par point. */
const CHRYSEENS = ["tribbie", "aglaea", "cipher", "hysilens", "mydei", "anaxa", "rmc", "castorice", "phainon", "hyacine", "cerydra", "nocterna", "danhengpt"];
/** Plafond de Nouvelle pousse : 100 %, ou 300 % si Castorice a la bénédiction du Démiurge. */
function nwPlafond(s) {
  return s.g.benit === "castorice" ? 3 * NW_MAX : NW_MAX;
}

/** Menuet de fleurs et de flèches (+ Ode à l'Ego : 1 coup de plus par coéquipier ayant donné de la Réminiscence). */
function cyreneMenuet(s, a) {
  const pv = a.max; // PV du Démiurge = PV de Cyrène (en pourcentage)
  s.hit(a, pv * PJ(a, "menuet.mult", nv(a, 0.6, "MemospriteSkill")), "ice", AOE(PJ(a, "menuet.robustesse", 10)), { kind: "mem", attack: false });
  const n = (a.remiSources || new Set()).size + (E(a, 1) ? PJ(a, "e1.rebonds", 12) : 0); // E1, texte du jeu : +12 rebonds
  a.menuets = (a.menuets || 0) + 1;
  // E4, texte du jeu : +6 % au multiplicateur des rebonds après chaque Menuet, 24 cumuls (lu comme +6 points, à confirmer)
  const mr = PJ(a, "ego.mult", 0.6) + (E(a, 4) ? PJ(a, "e4.valeur", 0.06) * Math.min(PJ(a, "e4.cumuls", 24), a.menuets - 1) : 0);
  for (let i = 0; i < n; i++) s.hit(a, pv * mr, "ice", [[cibleAlea(s), 1, PJ(a, "ego.robustesse", 3)]], { kind: "mem", attack: false });
  if (E(a, 1)) a.remi = Math.min(PJ(a, "talent.max", 27), a.remi + PJ(a, "e1.remi", 6)); // E1 : +6 Réminiscences
  if (E(a, 6)) {
    if (a.menuets === 1) s.g.cyE6def = true; // E6 : 1re activation, DÉF des ennemis −20 %
    else for (const x of s.allies) fwd(s, x, PJ(a, "e6.avance", 0.24)); // E6 : 2 fois ou plus, action de tous les alliés avancée de 24 %
  }
}

/** Histoire (Ode à l'Ego) : à 3, le Démiurge rejoue tout de suite Menuet. */
function cyreneHistoire(s, a) {
  a.histoire = (a.histoire || 0) + 1;
  if (a.histoire >= 3) {
    a.histoire -= 3;
    cyreneMenuet(s, a);
  }
}

function cyreneDemiurge(s, a) {
  const p = sundayTarget(s, a);
  cyreneMenuet(s, a);
  const premiere = s.g.benit !== p.name;
  s.g.benit = p.name;
  (s.g.cyBenis ||= new Set()).add(p.name); // E2 : allié différent ayant reçu un bonus du Démiurge
  // Bénédictions propres à chaque Héritier chryséen (compétence du mnémesprit « Un poème dédié à la vie »).
  if (p.name === "anaxa") {
    if (!s.g.odeRaison) { // une seule fois
      s.g.odeRaison = true;
      s.gagnePC();
      p.odeInstances = 3; // +3 instances à sa prochaine compétence
      p.av = 0;
    }
  } else if (p.name === "mydei") {
    if (!s.g.odeConflit) {
      s.g.odeConflit = true;
      if (p.vendetta) s.hit(p, p.max * 2.8, "imag", [["boss", 1, 30], ["L", 0.6, 20], ["R", 0.6, 20]], { kind: "skill", cd_bonus: 2 });
      else p.av = 0;
    }
  } else if (p.name === "aglaea") {
    if (!s.g.odeRomance) {
      s.g.odeRomance = true;
      s.gain(p, 70);
    }
  } else if (p.name === "hysilens") {
    if (!s.g.odeOceans) {
      s.g.odeOceans = true;
      s.gain(p, 60);
    }
  } else if (p.name === "hyacine") {
    s.gain(p, 24);
    p.odeCiel = (p.odeCiel || 0) + 2;
  } else if (p.name === "rmc" && premiere) {
    // Ode à la Création : ATQ + 16 % des PV du Démiurge, CRIT + 72 % de celui du Démiurge (Mem aussi).
    const m = s.extra.find((x) => x.name === "mem" && x.owner === p);
    for (const x of [p, m]) if (x && !x.odeCreation) {
      x.odeCreation = true;
      x.atk += 0.16 * a.max;
      x.cr += 0.72 * a.cr;
    }
  } else if (p.name === "phainon" && premiere) {
    p.flammes = (p.flammes || 0) + 6; // Ode au Porte-Monde
    p.odePorteMonde = true;
  } else if (!CHRYSEENS.includes(p.name)) p.buffs.demiurge = PJ(a, "poeme.duree", 2) + 1;
  cyreneHistoire(s, a);
}
function cyreneUlt(s, a, free = false) {
  const seuil = a.vagues ? PJ(a, "ult.seuil2", 12) : PJ(a, "talent.seuil", 24);
  if (!(a.remi >= seuil) || (a.ultFaite && !a.vagues)) return;
  a.remi -= seuil;
  if (!a.vagues) {
    a.vagues = true;
    a.ultFaite = true;
    a.cr += PJ(a, "ult.cr", 0.5);
    a.max *= 1 + PJ(a, "demiurge.pv", 0.24); // talent du Démiurge : PV max de Cyrène et du Démiurge +24 %
    a.hp *= 1 + PJ(a, "demiurge.pv", 0.24);
    cyreneHistoire(s, a); // Ode à l'Ego : +1 Histoire à l'invocation
    s.g.cyreneZone = 999;
    remplirJauges(s, a); // Avatar_Cyrene_00_Skill03_Phase02 : ModifySPNew / ModifySpecialSP, SetMaxSPRatio 1, coéquipiers seulement
    if (E(a, 6)) for (const x of s.allies) fwd(s, x, PJ(a, "e6.avance2", 1)); // E6 : action de tous les alliés avancée de 100 %
  }
  cyreneDemiurge(s, a);
  mom(s, a);
}
KITS.cyrene = {
  make: (s, st) => {
    const u = unit("cyrene", "ice", st, { energy: null, remi: 0 }); // les chiffres du kit passent par PJ (voir la fiche 1415)
    s.cyreneDepart = true;
    return u;
  },
  ult: (s, a) => cyreneUlt(s, a),
  turn(s, a) {
    if (s.g.cyreneZone > 0 && s.g.cyreneZone < 999) s.g.cyreneZone -= 1;
    cyreneUlt(s, a);
    if (a.vagues) {
      s.hit(a, a.max * PJ(a, "atqr.mult", nv(a, 0.3, "Normal")), "ice", [["boss", 1, PJ(a, "atqr.robustesse", 5)]], { kind: "basic" }); // 1er coup : robustesse fixe 15 → 5 (Avatar_Cyrene_00_Skill11 StanceValue 15), puis 5 sur tous : 10 sur la cible au total (AvatarSkillConfig 141508 [30,15,0])
      s.hit(a, a.max * PJ(a, "atqr.mult2", nv(a, 0.3, "Normal")), "ice", AOE(PJ(a, "atqr.robustesse2", 5)), { kind: "basic", attack: false });
      a.remi = Math.min(PJ(a, "talent.max", 27), a.remi + PJ(a, "atqr.remi", 3));
    } else if (!(s.g.cyreneZone > 0) && s.peutPC(1)) {
      s.depensePC();
      s.g.cyreneZone = PJ(a, "comp.duree", 2);
      a.remi = Math.min(PJ(a, "talent.max", 27), a.remi + PJ(a, "comp.remi", 3));
      a.lastSkill = true;
    } else {
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "ice", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      a.remi = Math.min(PJ(a, "talent.max", 27), a.remi + PJ(a, "atq.remi", 1));
      s.gagnePC();
    }
    for (const x of s.allies) if (x !== a) x.avenir = true;
    for (const x of s.extra) if (x.mem && x.owner && x.owner !== a) x.avenir = x.avenirMemo = true;
    cyreneUlt(s, a);
  },
};

/* --- Ashveil --- compétence : Appât sur le boss (DÉF de tous −40 % tant qu'il y a un Appât), 200 %
 * (+100 % et +1 PC s'il l'était déjà), +1 Gourmandise. Ultime : Appât, 400 %, ATQ de suivi renforcée
 * (gratuite ; 4 Gourmandises → 200 %), +3 charges, +2 Gourmandises (E4 ATQ +40 % 3 tours). Talent :
 * 2 charges au départ (3 max) ; un allié frappe l'Appât → +8 énergie, 1 charge → ATQ de suivi 200 %,
 * +2 Gourmandises (12 ; E2 18). Traces : suivi +80 % +10 % par Gourmandise ; DGT CRIT des alliés
 * +40 % (suivis +80 % de plus). E1 DGT subis +24 % (36 % sous 50 % PV) ; E6 toutes RÉS −20 %,
 * +4 % DGT par Gourmandise obtenue (30). */
function ashGour(a, n) {
  const max = E(a, 2) ? PJ(a, "e2.cumuls", 18) : PJ(a, "talent.cumuls", 12);
  a.gour = Math.min(max, a.gour + n);
  a.gourTot = Math.min(30, (a.gourTot || 0) + n);
}
function ashSuivi(s, a, renf = false) {
  s.ashEnCours = true;
  const o = { kind: "fua", dmg_bonus: T(a, 2) ? PJ(a, "a4.valeur", 0.8) + PJ(a, "a4.valeur2", 0.1) * a.gour : 0 }; // trace « Membre fantôme » (le +4 % de l'E6 est dans hit())
  // texte du jeu (AvatarSkillConfig 150404) : robustesse 15 (affichage 5)
  s.hit(a, a.atk * PJ(a, "talent.mult", nv(a, 2, "Talent")), "light", [["boss", 1, PJ(a, "talent.robustesse", 5)]], o);
  if (renf && a.gour >= PJ(a, "ult.cumuls", 4)) {
    a.gour -= PJ(a, "ult.cumuls", 4);
    if (E(a, 2)) a.gour += PJ(a, "e2.valeur", 0.35) * PJ(a, "ult.cumuls", 4); // E2, texte du jeu : restitue 35 % des cumuls supprimés
    s.hit(a, a.atk * PJ(a, "ult.mult3", 2), "light", [["boss", 1, PJ(a, "talent.robustesse", 5)]], { ...o, attack: false });
  } else if (!renf) ashGour(a, PJ(a, "talent.cumuls2", 2));
  s.ashEnCours = false;
}
function ashUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.g.appat = true;
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 4, "Ultra")), "light", [["boss", 1, PJ(a, "ult.robustesse", 30)]], { kind: "ult" });
    if (T(a, 1)) ashGour(a, PJ(a, "a2.valeur2", 2)); // trace « Voie de la damnation »
    ashSuivi(s, a, true);
    a.charges = Math.min(3, a.charges + PJ(a, "ult.charges", 3));
    if (E(a, 4)) a.buffs.ashE4 = PJ(a, "e4.duree", 4);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.ashveil = {
  make: (s, st) => unit("ashveil", "light", st, { energy: 75, ecost: 150, charges: 2, gour: 0 }),
  ult: ashUlt,
  turn(s, a) {
    ashUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      const deja = s.g.appat;
      s.g.appat = true;
      s.hit(a, a.atk * (PJ(a, "comp.mult", nv(a, 2, "BPSkill")) + (deja ? PJ(a, "comp.mult2", nv(a, 1, "BPSkill")) : 0)), "light", [["boss", 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill" });
      if (deja) s.gagnePC();
      if (T(a, 1)) ashGour(a, PJ(a, "a2.valeur", 1)); // trace « Voie de la damnation »
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};


/* --- March 7th (Préservation) --- compétence : bouclier 57 % DÉF + 760 (3 tours, +1 avec la trace ; ce qu'il en reste
 * disparaît à l'expiration) à l'allié le
 * plus exposé (aggro très augmentée s'il a ≥ 30 % PV). Talent : un allié sous bouclier est attaqué
 * → contre 100 % ATQ (2 fois par tour ; E4 3, +30 % DÉF). Ultime 150 % sur tous, 50 % + 15 % de
 * chances de geler (E1 +6 énergie par gel). E2 bouclier 24 % + 320 au plus bas au départ ; E6 les
 * protégés récupèrent 4 % + 106 au début de leur tour. */
function m7pUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = PJ(a, "ult.energie", 5);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.5, "Ultra")), "ice", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult" });
    if (appliqueSi(s, a, PJ(a, "ult.chance", nv(a, 0.5, "Ultra")) + (T(a, 3) ? PJ(a, "a6.valeur", 0.15) : 0))) { // trace « Sortilège de glace »
      s.g.gel = { src: a, mult: PJ(a, "ult.valeur", nv(a, 0.6, "Ultra")) };
      if (E(a, 1)) s.gain(a, PJ(a, "e1.energie", 6));
    }
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.march7p = {
  make: (s, st) => {
    const u = unit("march7p", "ice", st, { energy: 60, ecost: 120, contres: 0 });
    if (E(u, 2)) s.m7pDepart = true;
    return u;
  },
  ult: m7pUlt,
  turn(s, a) {
    a.contres = 0;
    m7pUlt(s, a);
    const t = sundayTarget(s, a);
    if (!((t.buffs.m7pBouclier || 0) > 0) && s.peutPC(1)) {
      s.depensePC();
      t.m7pSh = a.df * PJ(a, "comp.mult", nv(a, 0.57, "BPSkill")) + PJ(a, "comp.valeur", nv(a, 760, "BPSkill"));
      t.shield = Math.max(t.shield || 0, t.m7pSh);
      t.buffs.m7pBouclier = 1 + PJ(a, "comp.duree", 3) + (T(a, 2) ? PJ(a, "a4.duree", 1) : 0); // 3 tours, +1 avec la trace « Renforcement »
      if ((t.hp - t.over) / t.max >= 0.3) t.aggroMult = 5;
      if (T(a, 1)) s.dissiper(t); // « Purification »
      s.cibler(a, [t], true);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "ice", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Pionnier (Destruction) --- compétence 125 % sur la cible et les adjacents ; ultime : Home run
 * final 270 % + 162 % adjacents (plus fort que Coup d'adieu 450 % avec les bras à PV partagés), +25 %
 * sur la cible principale (trace). Talent : ATQ +20 % par Rupture infligée (2 ; DÉF +10 % par cumul).
 * +15 énergie au départ. E4 CRIT +25 % contre un ennemi en Rupture. */
function mcdUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    const m = PJ(a, "ult.mult", nv(a, 2.7, "Ultra"));
    const soif = T(a, 3) ? PJ(a, "a6.valeur", 1.25) : 1; // trace « Soif d'en découdre » : +25 % sur la cible principale
    // texte du jeu (AvatarSkillConfig 800209) : Home run final, robustesse 60 sur la cible et sur les adjacents (affichage 20 / 20)
    const rb = PJ(a, "ult.robustesse", 20);
    s.hit(a, a.atk * m * soif, "phys", [["boss", 1, rb], ["L", PJ(a, "ult.mult2", nv(a, 1.62, "Ultra")) / (m * soif), rb], ["R", PJ(a, "ult.mult2", nv(a, 1.62, "Ultra")) / (m * soif), rb]], { kind: "ult", cr_bonus: E(a, 4) && s.broken ? PJ(a, "e4.valeur", 0.25) : 0 });
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.mcdestru = {
  make: (s, st) => {
    const u = unit("mcdestru", "phys", st, { energy: 60, ecost: 120, ruptN: 0 });
    if (!(st.traces && st.traces[1] === false)) u.energy += PJ(u, "a2.valeur", 15);
    return u;
  },
  ult: mcdUlt,
  turn(s, a) {
    mcdUlt(s, a);
    const cr = E(a, 4) && s.broken ? PJ(a, "e4.valeur", 0.25) : 0;
    if (s.peutPC()) {
      s.depensePC();
      const soif = T(a, 3) ? PJ(a, "a6.valeur", 1.25) : 1;
      // texte du jeu : « 125 % de l'ATQ à un ennemi désigné et aux ennemis adjacents » : même multiplicateur sur les adjacents (avant : 100 %)
      const rb = PJ(a, "comp.robustesse", 20);
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.25, "BPSkill")) * soif, "phys", [["boss", 1, rb], ["L", 1 / soif, rb / 2], ["R", 1 / soif, rb / 2]], { kind: "skill", cr_bonus: cr });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", cr_bonus: cr });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Pionnier (Préservation) --- Volonté du magma : +1 par coup reçu, ATQ normale, compétence
 * (8 max ; E4 4 au départ) ; à ≥ 4 : ATQ normale renforcée 135 % + 54 % adjacents (consomme 4, soin
 * 5 %). Chaque ATQ normale / compétence / ultime : bouclier 6 % DÉF + 80 à tous (E2 +2 % + 27).
 * Compétence : réduction de DGT +50 %, provoque 1 tour ; DGT subis par tous −15 % 1 tour. Ultime :
 * 100 % ATQ + 150 % DÉF sur tous, ATQ normale suivante renforcée gratuite. Trace : sous bouclier
 * en début de tour, ATQ +15 % et +5 énergie. E1 ATQ normale +25 % DÉF ; E6 DÉF +10 % (3). */
function mcpBouclier(s, a) {
  const v = a.df * (PJ(a, "talent.mult", nv(a, 0.06, "Talent")) + (E(a, 2) ? PJ(a, "e2.valeur", 0.02) : 0)) + PJ(a, "talent.valeur", nv(a, 80, "Talent")) + (E(a, 2) ? PJ(a, "e2.valeur2", 27) : 0);
  for (const x of s.allies) x.shield = Math.min(3 * v, (x.shield || 0) + v);
  s.cibler(a, s.allies, true, false); // cible « Caster » dans le jeu : bouclier sans viser
}
/** E6, texte du jeu : après l'ATQ normale renforcée ou l'ultime, DÉF +10 % (3 cumuls max). */
function mcpE6(a) {
  if (E(a, 6) && (a.e6N || 0) < PJ(a, "e6.cumuls", 3)) {
    a.e6N = (a.e6N || 0) + 1;
    a.df += PJ(a, "e6.valeur", 0.1) * (a.bdef || a.df / 2);
  }
}
function mcpUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1, "Ultra")) + a.df * PJ(a, "ult.mult2", nv(a, 1.5, "Ultra")), "fire", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult" });
    a.gratuit = true;
    mcpE6(a);
    mcpBouclier(s, a);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.mcpreserv = {
  make: (s, st) => unit("mcpreserv", "fire", st, { energy: 60, ecost: 120, magma: 0 }),
  ult: mcpUlt,
  turn(s, a) {
    if (E(a, 4) && !a.e4Fait) {
      a.e4Fait = true;
      a.magma = PJ(a, "e4.cumuls", 4);
    }
    if (a.shield > 0 && T(a, 3)) s.gain(a, PJ(a, "a6.valeur2", 5)); // trace « Il vaut toujours mieux agir »
    // A6, texte du jeu : bouclier au début du tour → ATQ +15 % jusqu'à la fin de l'action (ajouté le 2026-12-15 ; avant : énergie seulement)
    const bonusAtk = a.shield > 0 && T(a, 3) ? PJ(a, "a6.valeur", 0.15) * a.batk : 0;
    a.atk += bonusAtk;
    if (!((a.buffs.mcpProv || 0) > 0)) a.aggroMult = 1;
    mcpUlt(s, a);
    if (a.magma >= PJ(a, "talent.cumuls2", 4) || a.gratuit) {
      if (!a.gratuit) a.magma -= PJ(a, "talent.cumuls2", 4);
      a.gratuit = false;
      const m = PJ(a, "atq-renforcee.mult", nv(a, 1.35, "Normal"));
      // texte du jeu (AvatarSkillConfig 800408) : robustesse 60 / 30 (affichage 20 / 10)
      const rb = PJ(a, "atq-renforcee.robustesse", 20);
      s.hit(a, a.atk * m + (E(a, 1) ? PJ(a, "e1.valeur2", 0.5) * a.df : 0), "fire", [["boss", 1, rb], ["L", PJ(a, "atq-renforcee.mult2", nv(a, 0.54, "Normal")) / m, rb / 2], ["R", PJ(a, "atq-renforcee.mult2", nv(a, 0.54, "Normal")) / m, rb / 2]], { kind: "basic" });
      if (T(a, 2)) s.heal(a, PJ(a, "a4.valeur", 0.05) * a.max); // trace « Bravoure inébranlable »
      mcpE6(a);
      s.gain(a, PJ(a, "atq-renforcee.energie", 30));
    } else if (s.peutPC(1) && a.hp < 0.7 * a.max) {
      s.depensePC();
      a.magma = Math.min(PJ(a, "talent.cumuls", 8), a.magma + PJ(a, "comp.cumuls", 1));
      a.aggroMult = 1000;
      a.buffs.mcpProv = 2;
      s.g.mcpReduc = 2;
      s.gain(a, PJ(a, "comp.energie", 30));
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")) + (E(a, 1) ? PJ(a, "e1.valeur", 0.25) * a.df : 0), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      a.magma = Math.min(PJ(a, "talent.cumuls", 8), a.magma + 1);
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
    }
    mcpBouclier(s, a);
    a.atk -= bonusAtk;
    a.lastBasic = true;
  },
};

/* --- Pionnier (Harmonie) --- compétence 50 % puis 4 × 50 % (E6 +2), robustesse ×2 sur la
 * première. Ultime : Soutien sur scène 3 tours pour tous : effet de Rupture +30 % ; frapper un
 * ennemi en Rupture convertit la robustesse retirée en DGT de rupture extrême (+40 % avec 3
 * ennemis, trace). Talent : +10 énergie par Rupture. Trace : Rupture → action ennemie retardée de
 * 30 %. E1 +1 PC à la 1re compétence ; E2 RÉG +25 % 3 tours au départ ; E4 effet de Rupture des
 * alliés + 15 % du sien. */
/** Multiplicateur de DGT de rupture extrême du Soutien sur scène (texte du jeu : trace « Danse avec moi » +20 / 30 / 40 / 50 / 60 % avec 5+ / 4 / 3 / 2 / 1 ennemis). */
function mchSuper(s) {
  const mch = s.get("mcharmo");
  const n = s.enc ? s.enc.vivants().filter((e) => !e.intouchable).length : 3;
  const bonus = [0.6, 0.6, 0.5, 0.4, 0.3, 0.2][Math.min(5, Math.max(0, n))];
  return PJ(mch, "ult.valeur2", 1) + (T(mch, 1) ? PJ(mch, "a2.valeur", bonus) : 0);
}
function mchUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.g.soutienScene = PJ(a, "ult.duree", 3);
    s.cibler(a, s.allies);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.mcharmo = {
  make: (s, st) => {
    const u = unit("mcharmo", "imag", st, { energy: 70, ecost: 140 });
    if (E(u, 2)) { u.err += PJ(u, "e2.valeur", 0.25); u.e2T = PJ(u, "e2.duree", 3); } // E2, texte du jeu : RÉG +25 % pendant 3 tours en début de combat
    return u;
  },
  ult: mchUlt,
  turn(s, a) {
    if (a.e2T > 0 && --a.e2T === 0) a.err -= PJ(a, "e2.valeur", 0.25);
    if (s.g.soutienScene > 0) s.g.soutienScene -= 1;
    mchUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      if (E(a, 1) && !a.pcRendu) {
        a.pcRendu = true;
        s.gagnePC();
      }
      const n = PJ(a, "comp.instances", 4) + 1 + (E(a, 6) ? PJ(a, "e6.valeur", 2) : 0);
      // Trace « Ovation » : robustesse de la 1re instance ×2.
      for (let i = 0; i < n; i++) s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 0.5, "BPSkill")), "imag", [[i === 0 ? "boss" : cibleAlea(s), 1, i === 0 ? PJ(a, "comp.robustesse", 10) * (T(a, 2) ? 1 + PJ(a, "a4.valeur", 1) : 1) : PJ(a, "comp.robustesse2", 5)]], { kind: "skill", attack: i === 0 });
      s.gain(a, PJ(a, "comp.energie", 6 * n)); // SPBase 6 par instance (AvatarSkillConfig 800502) : 30 pour 5 instances, 42 avec les 2 de l'E6
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "imag", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Blade Mortenax --- tout sur les PV max. Ultime : Lien incandescent sur tous (DÉF −30 %, DGT
 * subis +50 %, 2 tours), −20 % PV, zone → Courroux éternel (CRIT +20 %, DGT CRIT +60 %, ATQ normale
 * 100 % PV + provocation, compétence débloquée, ultime Tenax Per Ignem 350 % PV sur tous) jusqu'au
 * tour d'un compte à rebours à VIT 70. Compétence (zone, sans PC) : −10 % PV, 72 % PV sur tous +
 * 4 × 24 %. Talent : en zone, chaque attaque alliée pose Lien incandescent et donne 1 charge ; à 9 :
 * +25 énergie et une compétence en plus (ATQ de suivi). Traces : 80 d'énergie en excédent, remise
 * à 75 % au départ et en fin de zone ; en zone : aggro haute, DGT subis −50 %, soins reçus +50 %,
 * attaqué → Lien et +1 charge ; DGT des alliés +50 % ; avec un autre perso de la Nihilité, DGT
 * d'ultime des alliés +75 %, sinon les siens +75 %. E1 toutes RÉS −20 % ; E2 ultimes = suivis,
 * suivis +75 % ; E4 +50 % DGT des alliés ; E6 charge quand il perd des PV. */
function bmComp(s, a, suivi = false) {
  if (a.hp <= 1) return;
  s.lose(a, a.max * PJ(a, "comp.pv", 0.1), true);
  const o = { kind: suivi ? "fua" : "skill" };
  // texte du jeu (AvatarSkillConfig 150702) : robustesse 30 sur tous (affichage 10) et 15 par instance (affichage 5)
  s.hit(a, a.max * PJ(a, "comp.mult", nv(a, 0.72, "BPSkill")), "fire", AOE(PJ(a, "comp.robustesse", 10)), o);
  for (let i = 0; i < PJ(a, "comp.instances", 4); i++) s.hit(a, a.max * PJ(a, "comp.mult2", nv(a, 0.24, "BPSkill")), "fire", [[cibleAlea(s), 1, PJ(a, "comp.robustesse2", 5)]], { ...o, attack: false });
}
function bmCharge(s, a, n = 1) {
  a.charge += n;
  const seuil = E(a, 2) ? PJ(a, "e2.cumuls", 7) : PJ(a, "talent.cumuls", 9); // E2, texte du jeu : la limite de charge passe à 7
  if (a.charge >= seuil && a.hp > 1 && !s.bmEnCours) {
    a.charge -= seuil;
    s.gain(a, PJ(a, "talent.energie", 25));
    s.bmEnCours = true;
    bmComp(s, a, true);
    // E1, texte du jeu : après la compétence supplémentaire, retarde de 15 % l'action du compte à rebours
    if (E(a, 1) && s.compteBm) s.compteBm.av += (PJ(a, "e1.retard", 0.15) * 10000) / s.compteBm.spd;
    s.bmEnCours = false;
  }
}
function bmFin(s, a) {
  a.courroux = false;
  a.aggroMult = 1;
  a.cr -= PJ(a, "ult.cr", 0.2);
  a.cd -= PJ(a, "ult.cd", 0.6);
  if (T(a, 1)) a.energy = Math.max(a.energy, PJ(a, "a2.valeur", 0.75) * a.ecost);
  if (s.compteBm) {
    s.compteBm.alive = false;
    s.extra.splice(s.extra.indexOf(s.compteBm), 1);
    s.compteBm = null;
  }
}
function bmUlt(s, a, free = false) {
  if (!(free || a.energy >= a.ecost)) return;
  if (!free) a.energy = (T(a, 1) ? Math.min(80, a.energy - a.ecost) : 0) + 5;
  if (a.courroux) {
    s.hit(a, a.max * PJ(a, "ult2.mult", nv(a, 3.5, "Ultra")), "fire", AOE(PJ(a, "ult2.robustesse", 20)), { kind: E(a, 2) ? "fua" : "ult" }); // robustesse 60 (affichage 20, AvatarSkillConfig 150714)
  } else {
    s.g.lienInc = PJ(a, "ult.duree", 2);
    s.lose(a, a.max * PJ(a, "ult.pv", 0.2), true);
    a.courroux = true;
    a.aggroMult = T(a, 2) ? 4 : 1; // trace « Âme par mille fois reforgée »
    a.cr += PJ(a, "ult.cr", 0.2);
    a.cd += PJ(a, "ult.cd", 0.6);
    const c = new U({ name: "comptebm", elem: "fire", hp: 1, spd: PJ(a, "ult.vit", 70), energy: null, owner: a });
    s.compteBm = c;
    s.extra.push(c);
  }
  mom(s, a);
  tribbieFua(s, a);
}
KITS.bladem = {
  // Trace « Corps par mille fois poli » : 75 % d'énergie au départ (sinon 50 %), 80 d'excédent.
  make: (s, st) => unit("bladem", "fire", st, { energy: st.traces && st.traces[1] === false ? 80 : 120, ecost: 160, charge: 0 }),
  ult: bmUlt,
  turn(s, a) {
    if (s.g.lienInc > 0) s.g.lienInc -= 1;
    bmUlt(s, a);
    if (a.courroux && a.hp > 1) {
      bmComp(s, a);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.max * (a.courroux ? PJ(a, "atq-renforcee.mult", 1) : PJ(a, "atq.mult", nv(a, 0.5, "Normal"))), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};
KITS.comptebm = {
  make: () => null,
  ult: () => {},
  turn(s, c) {
    bmFin(s, c.owner);
  },
};


/* --- Rin Tohsaka --- limite de PC +2 ; à l'entrée : ATQ +150 %, PÉN quantique +15 % (Archer aussi),
 * VIT +20 % 3 tours. Talent : 20 de Puissance minérale au départ ; chaque PC dépensé ou récupéré par
 * un allié : +1 Puissance, et cet allié DGT CRIT +70 % 2 tours. À ≥ 15 de Puissance ou ≥ 7 PC :
 * compétence renforcée 90 % sur tous, puis 3 de Puissance par frappe de 90 % (33 max) ; au-delà de
 * 2 PC, dépense les PC jusqu'à 2 (+2 de Puissance chacun). Compétence : 180 %. Ultime 600 % + 200 %
 * sur les autres, +1 PC, DGT subis +20 % 3 tours, +12 de Puissance (E6 +24 et un tour en plus).
 * Archer (« Style Tohsaka libre ») : après sa compétence, à ≤ 3 PC, ATQ conjointe 300 % + 300 %
 * sur tous et +4 PC (1 fois par tour de Rin). E2 compétence +30 %, compétences des alliés ×1,3. */
function rinUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 6, "Ultra")), "quantum", [["boss", 1, PJ(a, "ult.robustesse", 30)], ["L", PJ(a, "ult.mult2", nv(a, 2, "Ultra")) / PJ(a, "ult.mult", nv(a, 6, "Ultra")), PJ(a, "ult.robustesse2", 20)], ["R", PJ(a, "ult.mult2", nv(a, 2, "Ultra")) / PJ(a, "ult.mult", nv(a, 6, "Ultra")), PJ(a, "ult.robustesse2", 20)]], { kind: "ult" });
    s.gagnePC();
    s.g.rinVuln = PJ(a, "ult.duree", 3);
    if (T(a, 3)) a.pm += PJ(a, "a6.valeur", 12); // trace « Prospérité et abondance »
    if (E(a, 6)) a.pm += PJ(a, "e6.valeur", 24); // E6 : +24 en plus, indépendant de la trace (AvatarRankConfigLD 150806, bloc distinct de Skill03)
    if (E(a, 6)) a.av = 0;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.rin = {
  make: (s, st) => {
    const u = unit("rin", "quantum", st, { energy: 80, ecost: 160, pm: 20, gemmes: 0 });
    u.pm = PJ(u, "talent.depart", 20);
    if (E(u, 6)) u.resPen = (u.resPen || 0) + PJ(u, "e6.valeur2", 0.2); // E6, texte du jeu : PÉN de RÉS à tous les types +20 %
    if (T(u, 1)) { // trace « Prestance élégante »
      u.atk += PJ(u, "a2.valeur2", 1.5) * u.batk;
      s.spMaxBonus = (s.spMaxBonus || 0) + 2;
      s.rinDepart = true;
    }
    if (T(u, 2)) { // trace « Grâce féminine »
      changerVit(u, PJ(u, "a4.valeur", 0.2) * u.vitBase);
      u.vitRin = 3;
    }
    return u;
  },
  ult: rinUlt,
  turn(s, a) {
    a.jointeFaite = false;
    if (s.g.rinVuln > 0) s.g.rinVuln -= 1;
    if (a.vitRin > 0 && --a.vitRin === 0) changerVit(a, -PJ(a, "a4.valeur", 0.2) * a.vitBase);
    rinUlt(s, a);
    const gemmes = E(a, 1) && a.gemmes > 0; // E1, texte du jeu : avec des Gemmes obscures, la compétence est renforcée sans condition de Puissance
    if ((gemmes || a.pm >= PJ(a, "talent.seuil", 15) || s.sp >= PJ(a, "talent.seuil2", 7)) && s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp-renforcee.mult", nv(a, 0.9, "BPSkill")), "quantum", AOE(PJ(a, "comp-renforcee.robustesse", 20)), { kind: "skill", dmg_bonus: E(a, 2) ? PJ(a, "e2.valeur", 0.3) : 0 });
      let reserve = a.pm; // Puissance minérale (ou Gemmes obscures sous E1)
      if (gemmes) {
        reserve = a.gemmes; // les Gemmes remplacent la Puissance : pas de conversion de PC, pas de Puissance consommée
        a.gemmes = 0;
      } else {
        while (s.sp > 2) {
          s.depensePC();
          a.pm += PJ(a, "comp-renforcee.conversion", 2);
        }
        reserve = a.pm;
      }
      let n = 0;
      const coup = PJ(a, "comp-renforcee.cout", 3);
      while (reserve >= coup && n < PJ(a, "comp-renforcee.instances", 33)) {
        reserve -= coup;
        if (!gemmes) a.pm -= coup;
        n += 1;
        s.hit(a, a.atk * PJ(a, "comp-renforcee.mult2", nv(a, 0.9, "BPSkill")), "quantum", [[cibleAlea(s), 1, PJ(a, "comp-renforcee.robustesse2", 2)]], { kind: "skill", attack: false, dmg_bonus: E(a, 2) ? PJ(a, "e2.valeur", 0.3) : 0 });
      }
      if (E(a, 1) && !gemmes && n * coup >= PJ(a, "e1.seuil", 30)) a.gemmes = n * coup; // E1 : Gemmes obscures = Puissance consommée (≥ 30)
      if (T(a, 2)) {
        if (!(a.vitRin > 0)) changerVit(a, PJ(a, "a4.valeur", 0.2) * a.vitBase);
        a.vitRin = 3;
      }
      s.gain(a, PJ(a, "comp-renforcee.energie", 30));
      a.lastSkill = true;
    } else if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.8, "BPSkill")), "quantum", [["boss", 1, PJ(a, "comp.robustesse", 20)]], { kind: "skill", dmg_bonus: E(a, 2) ? PJ(a, "e2.valeur", 0.3) : 0 });
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Gilgamesh --- énergie 360. Talent : chaque action d'un autre allié → +1 Intérêt (VIT +10 %
 * par point) ; il commence par des ATQ normales automatiques ; à 10 Intérêts (la 1re fois) :
 * Curiosité jusqu'à la fin du combat, compétence seule, qui remet l'Intérêt à 0. Compétence :
 * Reconnaissance du roi (DÉF ignorée 30 % 3 tours ; E1 pour l'équipe et ATQ +60 %), 280 % + 140 %.
 * Ultime 400 % sur tous + 10 × 100 % (E6 +80 %), +2 Intérêts. Ultime d'un coéquipier : DGT
 * d'ultime +40 % 3 tours, +2 Intérêts, +30 % de l'énergie dépensée. Traces : DGT CRIT +25 % par
 * Intérêt gagné (6) ; ATQ et DGT CRIT de tous +20 % (+1 % par point d'énergie max au-delà de 140,
 * max 100 %). Avec Saber : 8 attaques de l'un ou l'autre → ATQ conjointe 400 % (foudre) + 600 % de
 * Saber (vent) sur tous, +3 Intérêts, Saber +120 énergie. E6 PÉN de RÉS +20 % à tous. */
function gilInteret(s, a, n) {
  const av = a.interet;
  a.interet = Math.min(10, a.interet + n);
  changerVit(a, 0.1 * (a.interet - av) * a.vitBase);
  a.cdGagne = Math.min(6, (a.cdGagne || 0) + n);
  if (a.interet >= 10) a.curiosite = true;
}
function gilUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    // E6, texte du jeu : chaque point de Règle d'or consommé → DGT CRIT +100 % sur les DGT d'ultime
    const regle = E(a, 6) ? a.regle || 0 : 0;
    a.regle = 0;
    const o = { kind: "ult", dmg_bonus: (a.buffs.gilUlt || 0) > 0 ? PJ(a, "talent.valeur", 0.4) : 0, cd_bonus: (T(a, 2) ? PJ(a, "a4.valeur", 0.25) * (a.cdGagne || 0) : 0) + regle * PJ(a, "e6.valeur2", 1) };
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 4, "Ultra")), "light", AOE(PJ(a, "ult.robustesse", 30)), o);
    for (let i = 0; i < PJ(a, "ult.instances", 10); i++) s.hit(a, a.atk * (PJ(a, "ult.mult2", nv(a, 1, "Ultra")) + (E(a, 6) ? PJ(a, "e6.valeur", 0.8) : 0)), "light", [[cibleAlea(s), 1, PJ(a, "ult.robustesse2", 3)]], { ...o, attack: false });
    gilInteret(s, a, (T(a, 1) ? PJ(a, "a2.valeur", 2) : 0) + (E(a, 2) ? PJ(a, "e2.valeur", 5) : 0)); // trace « Incipit épique »
    mom(s, a);
    tribbieFua(s, a);
  }
}
function gilJointe(s) {
  const gi = s.get("gilgamesh");
  const sb = s.get("saber");
  s.gilEnCours = true;
  s.hit(gi, gi.atk * PJ(gi, "talent2.mult", 4), "light", AOE(PJ(gi, "talent2.robustesse", 20)), { kind: "fua", cd_bonus: T(gi, 2) ? PJ(gi, "a4.valeur", 0.25) * (gi.cdGagne || 0) : 0 });
  if (sb) {
    s.hit(sb, sb.atk * PJ(gi, "talent2.mult2", 6), "wind", AOE(PJ(gi, "talent2.robustesse", 20)), { kind: "fua", attack: false });
    s.gain(sb, PJ(gi, "talent2.energie", 120));
    sb.ultX2 = true; // texte du jeu : la prochaine utilisation de l'ultime de Saber inflige 200 % des DGT initiaux
  }
  gilInteret(s, gi, PJ(gi, "talent2.interet", 3));
  s.gilEnCours = false;
}
KITS.gilgamesh = {
  make: (s, st) => {
    const u = unit("gilgamesh", "light", st, { energy: 180, ecost: 360, interet: 0, attaquesGS: 0 });
    if (E(u, 2)) s.gilDepart = true;
    if (E(u, 4)) u.err += 0.2;
    return u;
  },
  ult: gilUlt,
  turn(s, a) {
    gilUlt(s, a);
    const o = { cd_bonus: T(a, 2) ? PJ(a, "a4.valeur", 0.25) * (a.cdGagne || 0) : 0, def_ign: (a.buffs.roi || 0) > 0 ? PJ(a, "comp.valeur", 0.3) : 0 };
    if (a.curiosite) { // Gate of Babylon ne coûte aucun PC (AvatarSkillConfigLD 150902 BPNeed −1)
      a.buffs.roi = PJ(a, "comp.duree", 3) + 1;
      // E2, texte du jeu : multiplicateur de Gate of Babylon +100 % sur la cible principale, +50 % sur les adjacents
      const m = PJ(a, "comp.mult", nv(a, 2.8, "BPSkill")) + (E(a, 2) ? PJ(a, "e2.valeur2", 1) : 0);
      const m2 = PJ(a, "comp.mult2", nv(a, 1.4, "BPSkill")) + (E(a, 2) ? PJ(a, "e2.valeur3", 0.5) : 0);
      s.hit(a, a.atk * m, "light", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", m2 / m, PJ(a, "comp.robustesse", 20) / 2], ["R", m2 / m, PJ(a, "comp.robustesse", 20) / 2]], { kind: "skill", ...o, def_ign: PJ(a, "comp.valeur", 0.3) });
      changerVit(a, -0.1 * a.interet * a.vitBase);
      a.interet = 0;
      s.gain(a, PJ(a, "comp.energie", 30) + (E(a, 1) ? PJ(a, "e1.energie", 40) : 0)); // E1, texte du jeu : +40 énergie avec la compétence
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic", ...o });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Himeko • Nova --- Talent : PÉN de RÉS +20 %, DGT CRIT +80 %, robustesse sans faiblesse ;
 * chaque allié reçoit 1 utilisation de la compétence de soutien (« Explorer à tes côtés » :
 * 80 % sur tous + 3 × 12 % ; par Himeko 100 % + 4 × 18 %), qui remplace l'action du tour, compte
 * comme la compétence de Himeko et rend 4 points d'énergie à l'allié qui l'utilise. Compétence
 * (sans DGT) : toutes les utilisations rendues, Sémaphore 3 tours (DGT de tous +20 %, +1
 * utilisation au début de chaque tour). Technique : compétence lancée au début du combat.
 * Protocoles (selon le Compagnon pionnier qui utilise le soutien — Pionnier, Dan Heng, Sunday →
 * Verdict ; March 7th, Welt → Anéantissement ; d'après Icy Veins) : Verdict = DGT de Himeko +50 %,
 * ultime +50 % de plus, soutien gratuit après 2 ultimes de coéquipiers ; Anéantissement = DGT CRIT
 * de tous +50 %, compétences +50 % de plus, 1 charge par ennemi touché, soutien gratuit à 9.
 * Soutiens gratuits : 2 max, compteur remis à zéro par l'ultime de Himeko.
 * Choix simulé : un Compagnon utilise le soutien quand Himeko n'est pas déjà dans son protocole (un
 * Compagnon de survie seulement s'il est le seul à donner ce protocole et que l'équipe va bien) ;
 * Himeko lance sa compétence quand le Sémaphore expire, sinon le soutien.
 * Ultime : Astroïde — 6 Rayons (32 % sur tous), Impulsion d'annihilation (762 % + 252 % sur les
 * autres, dont 3 coups aléatoires de 30 %), coup de grâce 3 × 80 %.
 * Traces : soutien de Himeko gratuit, +5 énergie au début du tour si les utilisations sont au
 * plafond ; le Compagnon qui utilise le soutien obtient un tour supplémentaire pour son ultime ;
 * +3 Énergie primordiale à l'ultime → coups aléatoires de l'Impulsion +30 %.
 * E1 +1 utilisation, 1 ultime / 6 charges, +1 coup ; E2 plafond 2, ultime et soutien ×1,3, +1
 * utilisation sous Sémaphore, tour supplémentaire pour tous ; E4 PÉN de RÉS du talent à tous
 * (+10 % pour Himeko) ; E6 PÉN feu +20 %, DGT du soutien +75 %. */
const HN_VERDICT = new Set(["mcdestru", "mcpreserv", "mcharmo", "rmc", "mcelation", "danheng", "dhil", "danhengpt", "sunday"]);
const HN_ANEANT = new Set(["march", "march7p", "welt"]);
const HN_SURVIE = new Set(["march", "mcpreserv", "danhengpt"]);
function hnCap(h) {
  return (E(h, 2) ? 2 : 1) + (E(h, 1) ? 1 : 0);
}
function hnDepart(s) {
  const h = s.get("himekonova");
  h.protocole = null;
  h.libres = 0;
  h.ultsEq = 0;
  h.charge = 0;
  h.semaphore = 3; // technique : compétence lancée au début du combat
  for (const x of s.allies) x.hnUses = hnCap(h);
}
function hnOpts(s, h, kind) {
  const pen = PJ(h, "talent.valeur", nv(h, 0.2, "Talent")) + (s.g.hnE4 ? PJ(h, "e4.valeur", 0.1) : 0) + (E(h, 6) ? PJ(h, "e6.valeur2", 0.2) : 0);
  return { kind, ignore_weak: true, cd_bonus: PJ(h, "talent.valeur2", nv(h, 0.8, "Talent")), res_pen: pen, extra_mult: E(h, 2) ? 1 + PJ(h, "e2.valeur", 0.3) : 1 };
}
/** Compétence de soutien (« Explorer à tes côtés »), lancée par `user` (ou gratuite, par Himeko). */
function hnSoutien(s, h, user, libre = false) {
  const parHn = user === h;
  const o = { ...hnOpts(s, h, "skill"), dmg_bonus: E(h, 6) ? PJ(h, "e6.valeur", 0.75) : 0, hnLibre: libre };
  const n = (parHn ? PJ(h, "soutien.instances2", 4) : PJ(h, "soutien.instances", 3)) + (parHn && E(h, 1) ? 1 : 0);
  // texte du jeu (AvatarSkillConfig 151022) : robustesse 30 sur tous (affichage 10) et 15 par instance (affichage 5)
  s.hit(h, h.atk * (parHn ? PJ(h, "soutien.mult2", 1) : PJ(h, "soutien.mult", 0.8)), "fire", AOE(PJ(h, "soutien.robustesse", 10)), o);
  for (let i = 0; i < n; i++) s.hit(h, h.atk * (parHn ? PJ(h, "soutien.mult4", 0.18) : PJ(h, "soutien.mult3", 0.12)), "fire", [[cibleAlea(s), 1, PJ(h, "soutien.robustesse2", 5)]], { ...o, attack: false });
  if (user !== h && E(h, 4)) s.g.hnE4 = true; // E4 : la PÉN de RÉS du talent passe à toute l'équipe
}
/** Soutien gratuit d'un protocole (2 par cycle d'ultime). */
function hnLibre(s, h) {
  if (h.libres >= 2 || s.hnEnCours) return;
  h.libres += 1;
  s.hnEnCours = true;
  hnSoutien(s, h, h, true);
  s.hnEnCours = false;
}
/** Un coéquipier utilise-t-il le soutien à la place de son action ? (Compagnon → protocole.) */
function hnAllie(s, u) {
  const h = s.get("himekonova");
  if (!h || u === h || u.mem || u.owner || !(u.hnUses > 0)) return false;
  const p = HN_VERDICT.has(u.name) ? "verdict" : HN_ANEANT.has(u.name) ? "aneant" : null;
  if (!p || h.protocole === p) return false;
  if (HN_SURVIE.has(u.name)) {
    // Un soigneur / protecteur ne sacrifie son tour que si aucun autre Compagnon ne donne ce protocole
    // et que l'équipe n'a besoin de rien (PV ≥ 70 %, Alter ego déjà choisi pour Dan Heng • PT).
    if (s.allies.some((x) => x !== u && !HN_SURVIE.has(x.name) && (p === "verdict" ? HN_VERDICT : HN_ANEANT).has(x.name))) return false;
    if (s.allies.some((x) => x.hp < 0.7 * x.max) || (u.name === "danhengpt" && !s.g.alterEgo)) return false;
  }
  u.hnUses -= 1;
  h.protocole = p;
  h.ultsEq = 0;
  h.charge = 0;
  s.gain(u, PJ(h, "talent.energie", 4));
  hnSoutien(s, h, u);
  if (T(h, 2) || E(h, 2)) KITS[u.name].ult(s, u); // trace « Rugissement du pouls » : tour supplémentaire pour l'ultime
  return true;
}
function hnUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    a.libres = 0;
    const o = hnOpts(s, a, "ult");
    // texte du jeu (AvatarSkillConfig 151008) : Rayon de particules hyperluminales 32 %, robustesse 6 sur tous (affichage 2)
    for (let i = 0; i < PJ(a, "ult.rayons", 6); i++) s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 0.32, "Ultra")), "fire", AOE(PJ(a, "ult.robustesse", 2)), { ...o, attack: i === 0 });
    // Impulsion : Énergie primordiale au plafond (3 ; E6 : 6) → autant de coups aléatoires de 30 % (+30 % avec la trace).
    const energiePrim = E(a, 6) ? PJ(a, "e6.cumuls", 6) : PJ(a, "ult.cumuls", 3);
    s.hit(a, a.atk * PJ(a, "ult.mult2", nv(a, 7.62 - 0.9, "Ultra")), "fire", [["boss", 1, PJ(a, "ult.robustesse2", 30)], ["L", PJ(a, "ult.mult3", nv(a, 2.52, "Ultra")) / PJ(a, "ult.mult2", nv(a, 7.62 - 0.9, "Ultra")), PJ(a, "ult.robustesse2", 30) / 2], ["R", PJ(a, "ult.mult3", nv(a, 2.52, "Ultra")) / PJ(a, "ult.mult2", nv(a, 7.62 - 0.9, "Ultra")), PJ(a, "ult.robustesse2", 30) / 2]], { ...o, attack: false });
    for (let i = 0; i < energiePrim; i++) s.hit(a, a.atk * (T(a, 3) ? PJ(a, "a6.valeur", 0.6) : PJ(a, "ult.mult4", nv(a, 0.3, "Ultra"))), "fire", [[cibleAlea(s), 1, 2]], { ...o, attack: false });
    // E6, texte du jeu : Impulsion avec ≥ 6 Énergie primordiale → 1 instance de 160 % sur tous les ennemis
    if (E(a, 6) && energiePrim >= 6) s.hit(a, a.atk * PJ(a, "e6.mult", 1.6), "fire", AOE(2), { ...o, attack: false });
    // coup de grâce : 3 instances de 80 % (le ×1,3 de l'E2 est déjà dans extra_mult)
    for (let i = 0; i < PJ(a, "ult.instances", 3); i++) s.hit(a, a.atk * PJ(a, "ult.mult5", nv(a, 0.8, "Ultra")), "fire", [[cibleAlea(s), 1, 3]], { ...o, attack: false });
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.himekonova = {
  make: (s, st) => unit("himekonova", "fire", st, { energy: 75, ecost: 150, semaphore: 0 }),
  ult: hnUlt,
  turn(s, a) {
    if (a.semaphore > 0) a.semaphore -= 1;
    hnUlt(s, a);
    if (!(a.semaphore > 0) && s.peutPC()) {
      // Compétence : pas de DGT, toutes les utilisations rendues, Sémaphore 3 tours.
      s.depensePC();
      a.semaphore = PJ(a, "comp.duree", 3);
      for (const x of s.allies) x.hnUses = hnCap(a);
      s.cibler(a, s.allies);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else if (T(a, 1) || a.hnUses > 0) {
      if (!T(a, 1)) a.hnUses -= 1; // trace « Où l'humanité doit-elle se diriger » : gratuit
      hnSoutien(s, a, a);
      s.gain(a, PJ(a, "soutien.energie", 18)); // texte du jeu (AvatarSkillConfig 151022) : SPBase 18 pour la compétence de soutien (30 avant)
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { ...hnOpts(s, a, "basic") });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};

/* --- Robin • Estivaria + les Gazouilleurs --- Entrain (50 max ; E2 70) : +1 quand un allié (elle
 * comprise, mnémesprits compris) attaque, ou la première fois qu'un allié soigne ou protège durant le
 * tour de n'importe quelle unité. Compétence : invoque Bassie (ou soigne les Gazouilleurs de 100 % de
 * leurs PV et +6 d'entrain). Avec Bassie, 6 d'entrain → Battrie, 12 → Paddie (+20 énergie par
 * invocation) ; les trois → Liesse : zone (DÉF ignorée 15 % + 0,5 % par entrain), DGT de Robin et des
 * Gazouilleurs +60 % + 2 % par entrain, Robin ne joue plus. Tant que des Gazouilleurs sont là, DGT
 * subis par les ennemis +8 / 12 / 16 % selon leur nombre. Gazouilleurs (une seule entrée de l'ordre
 * d'action, VIT 180 % de celle de Robin, PV 70 % des siens) : 150 % de leurs PV sur tous à chaque tour
 * de Liesse ; compte à rebours VIT 140 : −50 % d'entrain (12 min) ; à 0, fin de la Liesse (les
 * Gazouilleurs partent, Robin avance de 50 %). Ultime (lancé aussi pendant la Liesse, au tour des
 * Gazouilleurs) : un allié avance de 100 %, +20 % de son énergie max, Invité d'honneur 2 tours de
 * l'invité (+2 d'entrain par attaque de lui ou de son mnémesprit). Technique : avance de 20 %, +6
 * d'entrain, DGT de tous +30 % 2 tours.
 * Traces : l'allié qui donne de l'entrain gagne ATQ +(16 % + 0,4 % par entrain) des PV max de Robin
 * s'il a plus d'ATQ qu'elle, sinon DGT CRIT +(40 % + 1,5 % par entrain), 2 tours ; soin / bouclier
 * d'un coéquipier sur Robin ou les Gazouilleurs → 12 cumuls de Rythme, chaque premier gain d'entrain
 * d'un tour en consomme 1 pour 3 énergie fixes ; CRIT +50 % (Robin et Gazouilleurs).
 * E1 les Gazouilleurs enregistrent les DGT alliés et en rendent (11 % + 0,1 % par entrain) en DGT
 * réels à chaque compétence du mnémesprit (puis −50 %) ; E2 PÉN de RÉS +18 % à tous, +20 d'entrain max, +2 au premier gain d'un tour ; E4 +12 d'entrain
 * et VIT des Gazouilleurs +(20 % + 0,5 % par entrain) à l'entrée en Liesse ; E6 compétence du
 * mnémesprit ×2, 140 énergie à la première Liesse et à chaque tour du compte à rebours.
 * Non simulé : le second cumul d'ultime de l'E6 pendant la Liesse. */
function reEntrain(s, a, n, src = null) {
  const g = s.g;
  const plafond = (E(a, 2) ? PJ(a, "e2.cumuls", 20) : 0) + PJ(a, "talent.cumuls", 50);
  if (E(a, 2) && src && !g.reE2Tour) {
    g.reE2Tour = true;
    n += PJ(a, "e2.valeur2", 2);
  }
  if (!g.reEntrainTour) {
    g.reEntrainTour = true;
    if (T(a, 2) && a.rythme > 0) { // trace « Impro blues »
      a.rythme -= 1;
      if (a.energy !== null) a.energy += PJ(a, "a4.valeur2", 3);
    }
  }
  a.entrain = Math.min(plafond, a.entrain + n);
  if (src && T(a, 1) && !src.mem) { // trace « Accord d'emprunt »
    if (src.atk > a.atk) {
      src.reAtkV = (PJ(a, "a2.valeur", 0.16) + PJ(a, "a2.valeur2", 0.004) * a.entrain) * a.max;
      src.buffs.reAtk = PJ(a, "a2.duree", 2) + 1;
    } else {
      src.reCdV = PJ(a, "a2.valeur3", 0.4) + PJ(a, "a2.valeur4", 0.015) * a.entrain;
      src.buffs.reCd = PJ(a, "a2.duree", 2) + 1;
    }
  }
  if (s.gaz && !a.liesse) {
    const n0 = s.gaz.n;
    if (a.entrain >= PJ(a, "talent.seuil", 6)) s.gaz.n = Math.max(s.gaz.n, 2);
    if (a.entrain >= PJ(a, "talent.seuil2", 12)) s.gaz.n = 3;
    if (s.gaz.n > n0) s.gain(a, PJ(a, "memo-talent2.energie", 20) * (s.gaz.n - n0)); // +20 énergie par Gazouilleur invoqué
    if (s.gaz.n === 3) {
      a.liesse = true;
      a.av = 99999;
      if (E(a, 4)) {
        a.entrain = Math.min(plafond, a.entrain + PJ(a, "e4.cumuls", 12));
        changerVit(s.gaz, (PJ(a, "e4.valeur", 0.2) + PJ(a, "e4.valeur2", 0.005) * a.entrain) * 1.8 * (a.vitBase || a.spd));
      }
      if (E(a, 6) && !a.e6Liesse && a.energy !== null) {
        a.e6Liesse = true;
        a.energy += PJ(a, "e6.energie", 140);
      }
      const k = new U({ name: "comptere", elem: "wind", hp: 1, spd: PJ(a, "memo-talent.vit", 140), energy: null, owner: a });
      s.compteRe = k;
      s.extra.push(k);
    }
  }
}
/** Soin (ou bouclier) accordé à `cible` : entrain (1 fois par tour d'unité) et Rythme. */
function reSoin(s, cible, src) {
  const re = s.get("robinest");
  if (!re) return;
  if ((cible === re || cible === s.gaz) && T(re, 2) && src && src !== re) re.rythme = 12;
  if (!s.g.reSoinTour) {
    s.g.reSoinTour = true;
    reEntrain(s, re, 1, src && s.allies.includes(src) ? src : null);
  }
}
function reInvoque(s, a) {
  if (s.gaz) {
    s.heal(s.gaz, s.gaz.max * PJ(a, "comp.valeur", 1));
    reEntrain(s, a, PJ(a, "comp.cumuls", 6));
    return;
  }
  const g = new U({ name: "gazouilleurs", elem: "wind", hp: PJ(a, "talent.valeur3", nv(a, 0.7, "Talent")) * a.max, spd: PJ(a, "talent.valeur4", nv(a, 1.8, "Talent")) * a.spd, mem: true, owner: a, cr: a.cr, cd: a.cd, dmg: a.dmg, df: a.df, energy: null, aggro: 100, ciblable: true });
  g.n = 1;
  g.disparition = (b) => reFin(b, a);
  s.gaz = g;
  s.extra.push(g);
  s.gain(a, PJ(a, "memo-talent2.energie", 20));
}
function reFin(s, a) {
  if (s.gaz) {
    s.gaz.alive = false;
    s.extra.splice(s.extra.indexOf(s.gaz), 1);
    s.gaz = null;
  }
  if (s.compteRe) {
    s.compteRe.alive = false;
    s.extra.splice(s.extra.indexOf(s.compteRe), 1);
    s.compteRe = null;
  }
  a.liesse = false;
  a.entrain = 0;
  a.av = 10000 / a.spd;
  fwd(s, a, PJ(a, "memo-talent3.avance", 0.5));
}
function reUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    const t = sundayTarget(s, a);
    t.av = 0;
    if (t.energy !== null && t.ecost) t.energy += PJ(a, "ult.energie", 0.2) * t.ecost;
    s.g.invite = t.name;
    s.g.inviteT = PJ(a, "ult.duree", 2);
    s.cibler(a, [t]);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.robinest = {
  make: (s, st) => {
    const u = unit("robinest", "wind", st, { energy: 70, ecost: 140, entrain: 0 });
    if (T(u, 3)) u.cr += 0.5; // trace « Harmonie reconstruite »
    return u;
  },
  ult: reUlt,
  turn(s, a) {
    reUlt(s, a);
    if ((!s.gaz || s.gaz.hp < 0.5 * s.gaz.max) && s.peutPC()) {
      s.depensePC();
      reInvoque(s, a);
      s.gain(a, PJ(a, "comp.energie", 0)); // énergie 0 (AvatarSkillConfigLD 151202 : pas de SPBase) ; les +20 par Gazouilleur invoqué viennent de reInvoque
      a.lastSkill = true;
    } else {
      s.hit(a, a.max * PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "wind", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
};
KITS.gazouilleurs = {
  make: () => null,
  ult: () => {},
  turn(s, g) {
    reUlt(s, g.owner); // l'ultime reste utilisable pendant la Liesse
    if (!g.owner.liesse) return;
    s.hit(g, g.max * (PJ(g.owner, "memo-comp.mult", nv(g.owner, 1.5, "MemospriteSkill")) * (E(g.owner, 6) ? 1 + PJ(g.owner, "e6.valeur", 1) : 1)), "wind", AOE(PJ(g.owner, "memo-comp.robustesse", 10)), { kind: "mem" });
    const re = g.owner;
    if (E(re, 1) && re.e1Rec > 0) {
      s.pool -= (PJ(re, "e1.valeur", 0.11) + PJ(re, "e1.valeur2", 0.001) * re.entrain) * re.e1Rec; // E1 : DGT réels sur l'ennemi le plus résistant (le Patron)
      re.e1Rec *= 1 - PJ(re, "e1.valeur3", 0.5);
    }
  },
};
KITS.comptere = {
  make: () => null,
  ult: () => {},
  turn(s, c) {
    const a = c.owner;
    if (E(a, 6) && a.energy !== null) a.energy += PJ(a, "e6.energie", 140); // E6
    a.entrain -= Math.max(PJ(a, "memo-talent.cumuls", 12), Math.floor(PJ(a, "memo-talent.valeur3", 0.5) * a.entrain));
    if (a.entrain <= 0) reFin(s, a);
  },
};

/* ===================== Voie de l'Allégresse (Elation) =====================
 * Moteur commun, d'après les textes du jeu et la formule publiée des comidégâts :
 *   comidégâts = 7535,107 (niv. 80) × multiplicateur × CRIT × (1 + Allégresse)
 *                × Panache × (1 + « s'égaient ») × DÉF × RÉS × Vulnérabilité ;
 *   ils ne profitent PAS des bonus de DGT ; Panache = 1 + 5P / (P + 240), P = points de Panache
 *   comptabilisés (ou de Banger absolu pour les comidégâts « sous Banger absolu »).
 * Aha (unité de la frise, non ciblable) : VIT = 80 + VIT des persos de l'Allégresse triées
 * (÷ 5, ÷ 10, ÷ 20, ÷ 40). Son tour = Moment d'Aha : chaque perso de l'Allégresse lance sa
 * comicompétence dans l'ordre des ID de participant (Perle 104, Yao Guang 116, Pionnier 120,
 * Sparxie 144, Evanescia 146, Aventurine • Croisette 156, Louve d'argent Niv. 999 999 ; Aiôn ★
 * Aha toujours en dernier), puis chacun gagne autant de Banger absolu que de Panache comptabilisé
 * (un cumul de 2 tours du porteur), et le Panache revient au nombre de persos de l'Allégresse.
 * Début du combat : Panache = nombre de persos de l'Allégresse, 20 Banger absolu chacun.
 * Dette d'Allégresse : voir DETTE_TAUX (rencontres) et Battle.dette() (ancien modèle). */
const NIV80_ELATION = 7535.107;
/**
 * Dette d'Allégresse (Avatar_Nihilux_10_SkillAeon, AvatarSkillConfig 151131 [0,25, 1, 0,1]) : 25 % des PV qu'un allié fait perdre
 * bloquent autant de PV max (DirtyHPRatio, haut de la barre : « any current HP within the claimed portion is lost »). La cible ne meurt donc
 * pas plus tôt dans la phase en cours, mais la phase suivante commence avec la Dette gardée (10 % des PV max au plus) déjà perdue.
 * Les DGT d'un événement de combat (EntityTypeMask BattleEvent, Inverse) ne comptent pas.
 */
const DETTE_TAUX = 0.25;
const DETTE_PHASE = 0.1;
/** Traces majeures que les kits savent désactiver (les autres restent toujours actives). */
export const TRACES_BRANCHEES = {
  rmc: [1, 2, 3, 4], aion: [1, 2, 3, 4],
  feixiao: [1, 2, 3], gallagher: [1, 2, 3], aventurine: [1, 2, 3], robin: [1, 2, 3], acheron: [1, 2, 3],
  ruanmei: [1, 2, 3], sunday: [1, 2, 3], luocha: [1, 2, 3], tribbie: [1, 2, 3], jiaoqiu: [1, 2], pela: [1, 2],
  blackswan: [1, 2, 3], kafka: [1, 2, 3], himeko: [1, 2, 3], theherta: [1, 2, 3], phainon: [1, 2, 3], moze: [1, 2, 3],
  luciole: [1, 2, 3], seele: [1, 2, 3], archer: [1, 2, 3], danhengpt: [1, 2, 3], castorice: [1, 2, 3],
  gepard: [1, 3], bailu: [1, 2, 3], luka: [2, 3], hanya: [1, 2, 3], natasha: [1, 2, 3], hook: [1, 2, 3], fuxuan: [1, 2, 3],
  clara: [1, 2, 3], bronya: [1, 2, 3], hysilens: [1, 2, 3], yanqing: [1, 2, 3], dhil: [1, 2, 3], welt: [1, 2, 3],
  guinaifen: [1, 2, 3], asta: [1, 2, 3], lynx: [1, 2, 3], tingyun: [1, 2, 3], sampo: [1, 2, 3], march: [1, 2, 3],
  qingque: [1, 2, 3], sushang: [1, 2, 3], serval: [1, 2, 3], danheng: [1, 2, 3], xueyi: [1, 2, 3], aglaea: [1, 2],
  sparxie: [1, 2, 3], yaoguang: [1, 2, 3], perle: [1, 2, 3], sw999: [1, 2, 3], evanescia: [1, 2, 3], avw: [1, 2, 3], mcelation: [1, 2, 3],
  herta: [1, 2, 3], saber: [1, 2, 3], topaz: [1, 2, 3], jingyuan: [1, 2, 3], blade: [1, 2, 3], yukong: [1, 2, 3],
  jingliu: [1, 2, 3], huohuo: [1, 2, 3], yunli: [1, 2, 3], lingsha: [1, 2, 3], fugue: [1, 2, 3], argenti: [1, 2, 3],
  ratio: [1, 2, 3], sparkle: [1, 2, 3], micha: [1, 2, 3], jade: [1, 2, 3], silverwolf: [1, 2, 3], boothill: [1, 2, 3],
  dahlia: [1, 2, 3], mydei: [2, 3], anaxa: [1, 2, 3], cipher: [1, 2, 3], hyacine: [1, 2, 3], nocterna: [1, 2, 3], mcdestru: [1, 2, 3],
  ellen: [1, 2, 3], astrayao: [1, 2, 3],
  rappa: [1, 2, 3], cerydra: [1, 2, 3], cyrene: [1, 2, 3], himekonova: [1, 2, 3], ashveil: [1, 2, 3], rin: [1, 2, 3], gilgamesh: [1, 2, 3], robinest: [1, 2, 3], march7p: [1, 2, 3],
  mcpreserv: [1, 2, 3], mcharmo: [1, 2, 3], bladem: [1, 2, 3], arlan: [1, 2],
};
/**
 * Traces dont la condition ne peut pas se produire sur ce boss (voir RAISON_SANS_EFFET) : les
 * décocher ne change rien, et c'est voulu.
 */
export const TRACES_SANS_EFFET = {
  jiaoqiu: [3], pela: [3], gepard: [2], luka: [1], mydei: [1], aglaea: [3], arlan: [3],
};
/**
 * Pourquoi une trace ne change rien sur ce combat (Nœud 2, Guide du flétrissement et du déclin) :
 * le boss n'inflige aucun contrôle, ses seuls malus (Mort hâtée, Râle d'agonie) ne se dissipent pas,
 * aucun ennemi ne meurt avant la fin, personne ne tombe à terre (état Surchargeable), ses états ne
 * sont pas des bonus dissipables. Les traces prêtes sont codées et se déclencheront dès que la
 * situation se présente (autre boss, autre mode).
 */
const R_CTRL = "codée, mais ce boss n'inflige aucun malus de contrôle";
const R_DISS = "codée, mais les malus de ce boss (Mort hâtée, Râle d'agonie) ne se dissipent pas";
const R_VAINCU = "codée, mais aucun ennemi n'est vaincu avant la fin du combat (les bras se brisent sans mourir)";
export const RAISON_SANS_EFFET = {
  sunday: { 3: R_DISS }, luocha: { 1: R_DISS, 3: R_CTRL }, natasha: { 1: R_DISS }, march7p: { 1: R_DISS }, hyacine: { 2: R_DISS },
  clara: { 1: R_DISS, 2: R_CTRL }, yukong: { 1: "codée, mais ce boss n'inflige aucun malus à bloquer" },
  hook: { 2: R_CTRL }, dhil: { 2: R_CTRL }, lynx: { 2: R_CTRL }, herta: { 2: R_CTRL }, mydei: { 1: "personne ne tombe à terre sur ce boss (état Surchargeable)", 2: R_CTRL },
  fuxuan: { 3: R_CTRL }, yanqing: { 2: "codée, mais ce boss n'inflige aucun malus à résister" }, arlan: { 1: R_VAINCU, 2: "codée, mais le DoT du boss (Mort hâtée) n'a pas de chance d'application connue", 3: "Arlan entre en combat avec plus de 50 % de PV" },
  kafka: { 2: R_VAINCU }, seele: { 1: R_VAINCU }, serval: { 3: R_VAINCU }, hanya: { 2: R_VAINCU },
  jiaoqiu: { 3: "les Charbons sont communs à tous les ennemis, un nouvel arrivant les a déjà" }, pela: { 3: "les états du boss ne sont pas des bonus dissipables" },
  luka: { 1: "les états du boss ne sont pas des bonus dissipables" }, gepard: { 2: "personne ne tombe à terre sur ce boss (état Surchargeable)" },
  aglaea: { 3: "tout le monde commence avec 50 % d'énergie dans ce mode" },
};
/* ------------------------------------------------------------------------------------------
 * Cônes à condition suivie en combat (relus le 2026-11-30, cf. tools/corrections_cones.py).
 * Les PV « de la cible » sont ceux du boss (phase en cours) : les bras n'ont pas de PV propres
 * dans le modèle.
 * ---------------------------------------------------------------------------------------- */

/** DÉF effective contre les coups ennemis (Ambre : DÉF + x % sous un seuil de PV). */
function dfEff(a) {
  if (a.name === "asta" && T(a, 3) && a.charge) return a.df + 0.06 * a.charge * (a.bdef || a.df); // trace « Constellation »
  if (a.lcAmber && (a.hp - (a.over || 0)) / a.max < (a.lcAmberSeuil ?? 0.5)) return a.df + a.lcAmber * (a.bdef || a.df);
  return a.df;
}

/** Le boss porte-t-il un ralentissement (VIT réduite) ? Mêmes états que la VIT du boss (bossTurn). */
function bossRalenti(s) {
  if (s.enc && !s.malE && s.enc.slot("boss")) return avecMalusDe(s, s.enc.slot("boss"), () => bossRalenti(s));
  const g = s.g;
  return g.lent > 0 || g.prison > 0 || g.apesanteur > 0 || g.bugVit > 0;
}

/** Le boss a-t-il sa DÉF réduite ? (malus de DÉF posés par les kits, cf. le calcul de DÉF de hit()) */
function defReduite(s) {
  if (s.enc && !s.malE && s.enc.slot("boss")) return avecMalusDe(s, s.enc.slot("boss"), () => defReduite(s));
  const g = s.g;
  return techSomme(s, "def") > 0 || g.pela > 0 || g.bsDef > 0 || g.apesanteur > 0 || g.swDef > 0 || g.bugDef > 0 || g.fletri > 0 || g.anaxaDef > 0 || g.hysZone > 0 || g.lienInc > 0 || g.fugueDef > 0;
}

/** Un DoT d'un de ces types sur la cible ? (Arcanes du Cygne noir : comptent pour les quatre.) */
function dotSur(s, cible, elems) {
  const e = s.enc ? s.enc.slot(cible) : null;
  return Object.entries(s.dots).some(([k, d]) => (s.enc ? e && d.ennemi === e : (d.cible || "boss") === cible) && (k === "arcanes" || d.arc || elems.includes(d.elem)));
}

/** Multiplicateur d'une condition : 0 (fausse), 1 (vraie), ou un nombre (par bouclier, par Faiblesse). */
function lcPred(s, si, owner, tgt) {
  const pvC = s.fracPV();
  const pvP = (owner.hp - (owner.over || 0)) / owner.max;
  switch (si) {
    case "pvCibleSup50": return pvC > 0.5 ? 1 : 0;
    case "pvCibleBas50": return pvC <= 0.5 ? 1 : 0;
    case "pvCibleSupPorteur": return pvC >= pvP ? 1 : 0;
    case "pvPorteurBas80": return pvP < 0.8 ? 1 : 0;
    case "pvPorteurHaut80": return pvP >= 0.8 ? 1 : 0;
    case "ralenti": return bossRalenti(s) ? 1 : 0;
    case "ralentiOuDefReduite": return bossRalenti(s) || defReduite(s) ? 1 : 0;
    case "chocFaille": return dotSur(s, tgt, ["light", "lightning", "wind"]) ? 1 : 0;
    case "brulureSaignement": return dotSur(s, tgt, ["fire", "phys"]) ? 1 : 0;
    case "deuxEnnemisMax": return 1 + (s.arms.L.br ? 0 : 1) + (s.arms.R.br ? 0 : 1) <= 2 ? 1 : 0;
    case "parBouclier": return s.allies.filter((x) => x.alive && (x.shield || 0) > 0).length;
    case "parFaiblesse": return Math.min(7, ELEMS7.filter((e) => s.hasWeak(tgt, e)).length);
    case "malus": return nbMalus(s) > 0 ? 1 : 0;
    case "deuxMalus": return nbMalus(s) >= 2 ? 1 : 0;
    case "troisMalus": return nbMalus(s) >= 3 ? 1 : 0;
    case "malusPose": case "malusPose2": case "malusPose3": {
      const n = nbMalus(s);
      if (s.acteur && (s.acteur === owner || s.acteur.owner === owner) && n > (s.malusDebutAction || 0)) poseurMalus(s, owner);
      return (owner.buffs.plongeur || 0) > 0 && n >= (si === "malusPose3" ? 3 : si === "malusPose2" ? 2 : 0) ? 1 : 0;
    }
    case "emprisonne": { const e = s.enc && s.enc.slot(tgt); return (e ? e.prison || (e.malus && e.malus.prison > 0) : s.g.prison > 0) ? 1 : 0; }
    case "defReduite": return defReduite(s) ? 1 : 0;
    case "faibleQuantique": return s.hasWeak(tgt, "quantum") ? 1 : 0;
    case "apresCompetence": return owner.lastSkill ? 1 : 0;
    case "invocation": return s.extra.some((x) => x.alive && x.owner === owner) ? 1 : 0;
    case "memoPresent": return s.extra.some((x) => x.alive && x.mem && x.owner === owner) ? 1 : 0;
    default: return 0;
  }
}

const KIND_DMG = { dmgUlt: "ult", dmgSkill: "skill", dmgBasic: "basic", dmgFua: "fua", dmgDot: "dot" };
/** Ajoute un effet conditionnel (type t, valeur v × k) au résultat de lcCondHit. */
function lcAjoute(r, t, v, kind, o) {
  if (t === "dmg") r.dmg += v;
  else if (t === "cr") r.cr += v;
  else if (t === "cd") r.cd += v;
  else if (t === "atkPct") r.atk += v;
  else if (t === "defIgn") r.ign += v;
  else if (KIND_DMG[t] && KIND_DMG[t] === (o.dot ? "dot" : kind)) r.dmg += v;
}

/** Bonus de cônes et de sets au moment d'un coup : { dmg, cr, cd, atk, base, ign }. */
function lcCondHit(s, owner, a, kind, targets, o, elem, attack) {
  const r = { dmg: 0, cr: 0, cd: 0, atk: 0, base: 0, ign: 0 };
  const tgt = targets.length ? targets[0][0] : "boss";
  for (const c of owner.lcCond || []) {
    const k = lcPred(s, c.si, owner, tgt);
    if (k) lcAjoute(r, c.t, c.v * k, kind, o);
  }
  for (const c of s.g.lcEquipe || []) {
    const k = lcPred(s, c.si, c.src, tgt);
    if (k) lcAjoute(r, c.t, c.v * k, kind, o);
  }
  if (s.enc && s.enc.glut && s.enc.glut.phase === 3 && s.enc.glut.glut.tete === "panache") r.cr += glutP(s.enc, s.enc.glut, "PassiveSkill03")[9]; // Comédie
  // --- Sets ---
  if (owner.lcDiff && !owner.lcDiff.fini) {
    r.cr += owner.lcDiff.v; // Différenciateur céleste : jusqu'à la fin de la 1re attaque
    if (attack) owner.lcDiff.servi = true;
  }
  if (owner.lcArcadie) {
    const n = s.allies.filter((x) => x.alive && !x.parti).length + s.extra.filter((x) => x.alive && x.mem).length;
    if (n > 4) r.dmg += 0.09 * Math.min(4, n - 4);
    else if (n < 4) r.dmg += 0.12 * Math.min(3, 4 - n);
  }
  if (owner.lcTengoku && (owner.buffs.lcTengoku || 0) > 0) r.cd += owner.lcTengoku;
  if (s.g.lcBruineActif) {
    const b = Math.max(0, ...s.allies.filter((x) => x.lcBruine && (x.buffs.lcBruine || 0) > 0).map((x) => x.lcBruine));
    r.cd += b; // Bruine : DGT CRIT de tous les alliés (non cumulable)
  }
  if (owner.lcCdUlt && (owner.buffs.lcCdUlt || 0) > 0) r.cd += owner.lcCdUlt;
  if (owner.lcAide && ((owner.buffs.lcAide || 0) > 0 || (kind === "ult" && owner.lcAideN >= 2))) r.atk += owner.lcAide;
  if (owner.lcBoxe) r.atk += owner.lcBoxe * owner.lcBoxeN;
  if (owner.lcForge && owner.lcForgeArme && attack && elem === "fire") {
    r.dmg += owner.lcForge;
    owner.lcForgeServi = true;
  }
  if (owner.lcJapper && (kind === "skill" || kind === "ult")) r.dmg += owner.lcJapper * owner.lcJapperN;
  if (owner.lcDuran && kind === "fua") {
    r.dmg += owner.lcDuran * owner.lcDuranN;
    if (owner.lcDuranN >= 5) r.cd += owner.lcDuranCd || 0;
  }
  if (owner.lcAtkNormale && (owner.buffs.lcAtkNormale || 0) > 0) r.atk += owner.lcAtkNormale;
  if (owner.lcEncas) { // MEquip_23066 : En-cas (ATQ), Boisson glacée (DÉF ignorée, ATQ normale et ultime), doublée quand les deux sont actifs
    const enc = (owner.buffs.lcEncas || 0) > 0;
    if (enc) r.atk += owner.lcEncas.atk;
    if ((owner.buffs.lcBoisson || 0) > 0 && (kind === "basic" || kind === "ult")) r.ign += owner.lcEncas.ign * (enc ? 2 : 1);
  }
  for (const x of s.allies) if (x.lcMelodie && (x.buffs.lcMelodie || 0) > 0) { r.cd += x.lcMelodie.cd; break; }
  if (owner.lcEpicentre && (owner.buffs.lcEpicentre || 0) > 0) r.atk += owner.lcEpicentre;
  if (owner.lcVaillance && kind === "ult" && (owner.buffs.lcVaillance || 0) > 0) r.dmg += owner.lcVaillance;
  if (owner.lcErudit && kind === "skill" && owner.lcEruditArme) {
    r.dmg += owner.lcErudit;
    owner.lcEruditServi = true;
  }
  if (owner.lcLongevite && (owner.buffs.lcLongevite || 0) > 0) r.cr += owner.lcLongevite * owner.lcLongeviteN;
  if (owner.lcDuc) {
    if (kind === "fua" && attack && owner.lcDucT !== s.t) {
      owner.lcDucT = s.t; // nouvelle ATQ de suivi : les cumuls de la précédente sont retirés
      owner.lcDucN = 0;
    }
    if ((owner.buffs.lcDuc || 0) > 0) r.atk += owner.lcDuc * owner.lcDucN;
  }
  if (owner.lcRiv && owner.lcRiv.actif) r.dmg += owner.lcRiv.dmg; // La rivière coule au printemps
  if (owner.lcInacc && owner.lcInacc.actif && attack) {
    r.dmg += owner.lcInacc.v; // Traversée impossible : jusqu'à l'attaque suivante
    owner.lcInacc.servi = true;
  }
  if ((owner.buffs.lcDormir || 0) > 0) r.cr += owner.lcDormir; // Dormir comme les morts
  if ((owner.buffs.lcFlammes || 0) > 0) r.dmg += owner.lcFlammes; // Flammes lointaines
  if (o.dot && (owner.buffs.lcSolitaire || 0) > 0) r.dmg += owner.lcSolitaire; // Guérison solitaire
  // Le jour de l'effondrement du cosmos : ≥ 2 cibles attaquées faibles à l'élément → DGT CRIT 2 tours.
  if (owner.lcCosmos && attack && targets.filter(([t]) => s.hasWeak(t, elem)).length >= 2) owner.buffs.lcCosmos = 2;
  if (owner.lcCosmos && (owner.buffs.lcCosmos || 0) > 0) r.cd += owner.lcCosmos;
  // C'est moi ! : l'ultime ajoute x % de la DÉF aux DGT, une fois par cible et par ultime.
  if (owner.lcMoi && kind === "ult" && owner === a) {
    owner.lcMoiCibles ||= new Set();
    if (targets.some(([t]) => !owner.lcMoiCibles.has(t))) {
      r.base += owner.lcMoi * owner.df;
      for (const [t] of targets) owner.lcMoiCibles.add(t);
    }
  }
  // Étoiles scintillantes : Couronne radieuse → DÉF ignorée pour toute l'équipe, compétence du porteur +x %.
  if (s.g.lcEtoilesIgn) {
    const porteur = s.allies.find((x) => x.lcEtoiles && (x.buffs.lcEtoiles || 0) > 0);
    if (porteur) {
      r.ign += porteur.lcEtoilesIgn || 0;
      if (porteur === owner && kind === "skill") r.dmg += owner.lcEtoiles;
    }
  }
  return r;
}

/** Compagnons pionniers (Ancrage de l'étoile déchue). */
const COMPAGNONS = new Set(["march", "march7p", "danheng", "dhil", "himeko", "welt", "mcdestru", "mcpreserv", "mcharmo", "rmc", "mcelation", "himekonova"]);

/** Bruine (Valkyrie) : VIT + x % tant qu'elle dure. */
function lcBruineVit(s, u) {
  if (!u.lcBruineVit) return;
  const actif = (u.buffs.lcBruine || 0) > 0;
  if (actif && !u.lcBruineOn) {
    u.lcBruineOn = true;
    changerVit(u, u.lcBruineVit * u.vitBase);
  } else if (!actif && u.lcBruineOn) {
    u.lcBruineOn = false;
    changerVit(u, -u.lcBruineVit * u.vitBase);
  }
}

/** Amphoreus, la terre éternelle : mnémesprit du porteur présent → VIT + x % à tous les alliés. */
function lcAmphoreus(s) {
  const am = s.g.lcAmphoreus;
  if (!am) return;
  const present = s.extra.some((x) => x.alive && x.mem && x.owner === am.src);
  if (present === am.actif) return;
  am.actif = present;
  for (const x of s.allies) changerVit(x, (present ? 1 : -1) * am.v * x.vitBase);
}

/** Une cible ennemie au hasard parmi celles encore debout (boss, bras non cassés). */
function cibleAuHasard(s) {
  const c = ["boss", ...["L", "R"].filter((k) => !s.arms[k].br)];
  return c[Math.floor(s.rand() * c.length)];
}

/** Après un coup d'attaque : énergie des cônes, DGT additionnels du Temps. */
function lcApresCoup(s, a, owner, targets, elem, kind) {
  const u = owner;
  const t = s.t;
  // Cyrène, Ode au Porte-Monde : après une attaque de Khaslana, 5 DGT additionnels de feu (10 % ATQ).
  if (u.name === "phainon" && u.khaslana && u.odePorteMonde && s.g.benit === "phainon" && u.odeT !== t && !s.odeEnCours) {
    u.odeT = t;
    s.odeEnCours = true;
    for (let i = 0; i < 5; i++) s.hit(u, u.atk * 0.1, "fire", [[cibleAuHasard(s), 1, 0]], { kind: "other", attack: false });
    s.odeEnCours = false;
  }
  // Championne de boxe de rue : ATQ +x % par attaque ou coup reçu (5 cumuls), une fois par action.
  if (u.lcBoxe && u.lcBoxeT !== t) {
    u.lcBoxeT = t;
    u.lcBoxeN = Math.min(5, u.lcBoxeN + 1);
  }
  if (kind === "fua") {
    // Duran : chaque ATQ de suivi d'un allié → 1 cumul de Mérite (5 max) pour les porteurs.
    for (const x of s.allies) if (x.lcDuran && x.lcDuranT !== t) {
      x.lcDuranT = t;
      x.lcDuranN = Math.min(5, x.lcDuranN + 1);
    }
    if (u.lcEpicentre) u.buffs.lcEpicentre = 2; // Épicentre du cosmos : ATQ 2 tours
    if (u.lcVaillance) u.buffs.lcVaillance = 1; // Vaillance : DGT d'ultime 1 tour
    if (u.lcDuc) {
      u.lcDucN = Math.min(8, u.lcDucN + 1); // Grand duc : +1 cumul par coup de l'ATQ de suivi
      u.buffs.lcDuc = 3;
    }
  }
  // Forge de la lanterne Kalpagni : toucher une cible faible au feu → effet de Rupture + x % 1 tour.
  if (u.lcKalpagni && targets.some(([c]) => s.hasWeak(c, "fire"))) {
    if (!u.lcKalpOn) {
      u.lcKalpOn = true;
      u.brk += u.lcKalpagni;
    }
    u.buffs.lcKalp = 1;
  }
  // Engrenages : +x énergie en attaquant ou en étant touché, 1 fois par tour.
  if (u.lcCogs && u.lcCogsT !== t) {
    u.lcCogsT = t;
    s.gain(u, u.lcCogs);
  }
  // Montage du rêve : +x énergie en attaquant un ennemi en Rupture, 2 fois par tour.
  const enRupture = targets.some(([c]) => (s.enc ? !!(s.enc.slot(c) && s.enc.slot(c).broken) : c === "boss" ? s.broken : s.arms[c] && s.arms[c].br));
  if (u.lcMontage && enRupture) {
    if (u.lcMontageT !== s.acteur) {
      u.lcMontageT = s.acteur;
      u.lcMontageN = 0;
    }
    if (u.lcMontageN < 2 && u.lcMontageA !== t) {
      u.lcMontageN += 1;
      u.lcMontageA = t;
      s.gain(u, u.lcMontage);
    }
  }
  // Avant que la mission tutoriel commence : +x énergie en attaquant un ennemi à DÉF réduite (par attaque).
  if (u.lcTuto && defReduite(s) && u.lcTutoT !== t) {
    u.lcTutoT = t;
    s.gain(u, u.lcTuto);
  }
  // Le temps n'attend personne : un allié attaque → DGT additionnels = x % des soins enregistrés, 1 fois par tour.
  const tw = s.allies.find((x) => x.lcTemps && x.lcTempsRec > 0);
  if (tw && tw.lcTempsT !== s.acteur && !s.lcTempsEnCours) {
    tw.lcTempsT = s.acteur;
    const montant = tw.lcTemps * tw.lcTempsRec;
    tw.lcTempsRec = 0;
    s.lcTempsEnCours = true;
    const cibles = targets.map(([c]) => c);
    s.hit(tw, montant, tw.elem, [[cibles[Math.floor(s.rand() * cibles.length)] || "boss", 1, 0]], { kind: "other", attack: false, pur: true });
    s.lcTempsEnCours = false;
  }
}

/** Un allié vient d'être attaqué par `src` (boss, L, R). */
function lcAttaque(s, x, src) {
  if (x.lcBoxe && x.lcBoxeT !== s.t) {
    x.lcBoxeT = s.t;
    x.lcBoxeN = Math.min(5, x.lcBoxeN + 1);
  }
  if (x.lcCogs && x.lcCogsT !== s.t) {
    x.lcCogsT = s.t;
    s.gain(x, x.lcCogs);
  }
  // Tendance du marché universel : Brûlure sur l'attaquant (x % de la DÉF du porteur, 2 tours).
  if (x.lcTrend && appliqueSi(s, x, 1)) {
    const v = x.lcTrend;
    s.poserDot(`brul:marche:${src}`, { src: x, elem: "fire", mult: () => (v * x.df) / Math.max(1, x.atk), tours: 2, cible: src });
  }
  // Texture des souvenirs : attaqué sans bouclier → bouclier de x % des PV max (2 tours), 1 fois tous les 3 tours.
  if (x.lcTexture && !((x.shield || 0) > 0) && !(x.lcTextureCd > 0)) {
    x.shield = Math.max(x.shield || 0, x.lcTexture * x.max);
    x.lcTextureCd = 3;
  }
  // Traversée impossible : attaqué → DGT +x % jusqu'à sa prochaine attaque.
  if (x.lcInacc) x.lcInacc.actif = true;
}

/** Un allié perd `real` PV (attaque ou consommation). */
function lcPerte(s, a, real, consume) {
  // La rivière coule au printemps : bonus perdu en subissant des DGT, rétabli à la fin de son prochain tour.
  if (!consume && a.lcRiv && a.lcRiv.actif) {
    a.lcRiv.actif = false;
    changerVit(a, -a.lcRiv.vit * a.vitBase);
  }
  if (consume && a.lcInacc) a.lcInacc.actif = true;
  // Disciple de la longévité : PV perdus (attaque ou consommation) → CRIT + x % (2 cumuls, 2 tours).
  if (a.lcLongevite) {
    if (!((a.buffs.lcLongevite || 0) > 0)) a.lcLongeviteN = 0;
    a.lcLongeviteN = Math.min(2, a.lcLongeviteN + 1);
    a.buffs.lcLongevite = 2;
  }
  // Flammes lointaines : > 25 % des PV max perdus d'un coup → soin 15 %, DGT +x % 2 tours (recharge 3 tours).
  if (a.lcFlammes && real > 0.25 * a.max && !(a.lcFlammesCd > 0)) {
    a.lcFlammesCd = 3;
    a.buffs.lcFlammes = 2;
    s.heal(a, 0.15 * a.max);
  }
}

/** Fin du tour d'un allié : effets de cônes liés à l'action qu'il vient de faire. */
function lcFinTour(s, u) {
  u.toursJoues = (u.toursJoues || 0) + 1;
  if (u.shFin && u.toursJoues >= u.shFin) { // fin des boucliers à durée de Gepard (ultime 3 tours, technique 2 tours)
    u.shield = Math.max(0, (u.shield || 0) - (u.shGep || 0));
    u.shFin = 0;
    u.shGep = 0;
  }
  if (u.marchBrkOn && !((u.buffs.marchCd || 0) > 0)) {
    u.marchBrkOn = false;
    u.brk -= 0.36;
  }
  if (u.lynxE4 && !((u.buffs.lynxE4 || 0) > 0)) { // fin de l'ATQ de l'E4 de Lynx
    u.atk -= u.lynxE4;
    u.lynxE4 = 0;
  }
  if (u.bailuMax && !((u.buffs.bailuMax || 0) > 0)) {
    u.max -= u.bailuMax; // fin des PV max de Bailu
    u.hp = Math.min(u.hp, u.max);
    u.bailuMax = 0;
  }
  if (u.lcTemp) {
    for (const b of u.lcTemp) if (b.fin === u.toursJoues) {
      if (b.t === "spd") changerVit(u, -b.v);
      else s.effetGenerique(u, b.t, -b.v);
    }
    u.lcTemp = u.lcTemp.filter((b) => b.fin > u.toursJoues);
  }
  for (const k of ["lcFlammesCd", "lcTextureCd", "lcDormirCd"]) if (u[k] > 0) u[k] -= 1;
  if (u.lcRiv && !u.lcRiv.actif) {
    if (u.lcRiv.attente) {
      u.lcRiv.actif = true;
      u.lcRiv.attente = false;
      changerVit(u, u.lcRiv.vit * u.vitBase);
    } else u.lcRiv.attente = true;
  }
  if (u.lcInacc && u.lcInacc.servi) {
    u.lcInacc.actif = false;
    u.lcInacc.servi = false;
  }
  if (u.lastSkill && u.lcPasskey) s.gain(u, u.lcPasskey); // Passe-partout
  if (u.lcDiff && u.lcDiff.servi) u.lcDiff.fini = true;
  // Capitaine : un soutien vient de cibler un allié porteur avec sa compétence (cibles nommées des kits).
  if (u.lastSkill) {
    const g = s.g;
    const cibles = [g.sun_t, g.bron_t, g.memCible, g.sparkT, g.priere, g.alterEgo, g.benit, g.partenaire, g.agent];
    for (const x of s.allies) if (x !== u && x.lcAide && cibles.includes(x.name) && x.lcAideT !== s.t) {
      x.lcAideT = s.t;
      x.lcAideN = Math.min(2, x.lcAideN + 1);
    }
  }
  if (u.lcForgeServi) u.lcForgeArme = u.lcForgeServi = false;
  if (u.lcEruditServi) u.lcEruditArme = u.lcEruditServi = false;
  if (u.lcJapper && u.lastSkill) u.lcJapperN = Math.min(3, u.lcJapperN + 1);
  if (u.lcKalpOn && !((u.buffs.lcKalp || 0) > 0)) {
    u.lcKalpOn = false;
    u.brk -= u.lcKalpagni;
  }
  lcBruineVit(s, u);
  // Ombre cachée : après la compétence, la prochaine ATQ normale inflige x % ATQ de DGT additionnels.
  if (u.lcOmbre) {
    if (u.lastBasic && u.lcOmbrePret) {
      u.lcOmbrePret = false;
      s.hit(u, u.atk * u.lcOmbre, u.elem, [["boss", 1, 0]], { kind: "other", attack: false });
    }
    if (u.lastSkill) u.lcOmbrePret = true;
  }
  // Délire (Fiction pure) : +1 Panache après toute compétence, même sans attaque (…_2210_plus2_sub2, OnAfterSkillUse) ; les attaques l'ont déjà donné.
  if (s.enc && s.enc.cfg.fever && s.enc.cfg.fever.buff === "delire") {
    if (u.lastSkill && !u.mem && !u.feverComp) gainPanache(s, 1);
    u.feverComp = false;
  }
  // Nous nous reverrons : après l'ATQ normale ou la compétence, x % ATQ sur un ennemi attaqué au hasard.
  if (u.lcRevoir && (u.lastBasic || u.lastSkill)) s.hit(u, u.atk * u.lcRevoir, u.elem, [[cibleAuHasard(s), 1, 0]], { kind: "other", attack: false });
  // Le froid raccourci par la chaleur : ATQ normale ou compétence → soin de x % des PV max à tous.
  if (u.lcChaleur && (u.lastBasic || u.lastSkill)) for (const x of s.allies) if (x.alive) s.heal(x, x.max * u.lcChaleur * (1 + (u.healB || 0)));
  // Qu'est-ce qui est réel ? : l'ATQ normale rend x % des PV max + 800.
  if (u.lcReel && u.lastBasic) s.heal(u, (u.max * u.lcReel + 800) * (1 + (u.healB || 0)));
  // Dormir comme les morts : ATQ normale ou compétence sans coup critique → CRIT + x % 1 tour (recharge 3 tours).
  if (u.lcDormir && (u.lastBasic || u.lastSkill) && !u.lcCritAction && !(u.lcDormirCd > 0)) {
    u.buffs.lcDormir = 1;
    u.lcDormirCd = 3;
  }
}

/** Trace majeure n° n (1 = A2, 2 = A4, 3 = A6, 4 = trace spéciale) active ? Oui par défaut. */
function T(u, n) {
  if (u && u.mem && u.owner) u = u.owner;
  return !u || !u.traces || u.traces[n] !== false;
}
const TYPES_GENERIQUES = new Set(["defIgnUlt", "defIgnSkill", "defIgnBasic", "defIgnFua", "defIgnDot", "defIgnElation", "defIgnRupture", "atkPct", "hpPct", "defPct", "spdPct", "brkPct", "errPct", "ehr", "elation", "defIgn", "resPen", "vuln", "dmgUlt", "dmgSkill", "dmgBasic", "dmgFua", "dmgDot", "dmgElation", "dmgRupture"]);
const PID_ELATION = { perle: 104, yaoguang: 116, mcelation: 120, sparxie: 144, evanescia: 146, avw: 156, sw999: 999, aion: 1000 };
const plMult = (p) => 1 + (5 * Math.max(0, p)) / (Math.max(0, p) + 240);
const ALEA = (s, tg = 0) => [[cibleAlea(s), 1, tg]];
const PARTAGE = (tg = 0) => [["boss", 1 / 3, tg], ["L", 1 / 3, tg], ["R", 1 / 3, tg]];
const nbElation = (s) => (s.elation ? s.elation.length : 0);

/**
 * Effets exclusifs « au compte » (actifs dès que le perso est obtenu, même hors de l'équipe) :
 *  - Castorice : Cocon lunaire (voir Battle.coupFatal) ;
 *  - Aiôn ★ Aha : il mène le Moment d'Aha, dont la VIT de base passe de 80 à la sienne (94) ;
 *  - Louve d'argent Niv. 999 : Pare-feu (voir poserMalusEnnemi).
 * Fixés par definirGlobaux (le compte du joueur) ; sinon, seulement si le perso est dans l'équipe.
 */
let GLOBAUX = { castorice: false, aion: false, sw999: false };
function definirGlobaux(g) {
  GLOBAUX = { castorice: !!(g && g.castorice), aion: (g && g.aion) || false, sw999: !!(g && g.sw999) };
}
/** VIT de base d'Aiôn ★ Aha sans cône (AvatarPromotionConfig 1511). Son effet global lit sa BaseSpeed, cône compris : 23065 donne +12 à +20 (EquipmentSkillConfig), donc 106 en S1. */
const VIT_BASE_AION = 94;

/**
 * Traces innées des persos de l'Allégresse (compétence SkillAha, AvatarSkillConfig …29) : actives seulement pendant les
 * Facettes de l'Allégresse d'Aiôn ★ Aha (MAvatar_Nihilux_10_Skill03_Buff_AhaArrival : ApplyCharacterEffects à la pose,
 * RemoveCharacterEffects à la fin). E2 d'Aiôn (Avatar_Nihilux_10_LineupPrepare, ByRankActivatedFromLineup Rank 2) :
 * AvatarExtraSkillLevel +1 sur la SkillAha de tous, donc niveau 2 au lieu de 1.
 */
const INNEES = {
  sparxie: [[0.15, 10, 1, 8, 0.5], [0.2, 10, 1, 12, 1.2]], // DÉF ignorée de tous, Taquinerie par palier, Béatitude par palier, max, comicompétence
  yaoguang: [[0.2, 12, 0, 10], [0.4, 30, 0, 10]], // Belle aubaine, énergie, -, Béatitude
  perle: [[75, 0.1, 0.1], [75, 0.2, 0.2]], // Banger max, Banger gardé, Panache gardé
  evanescia: [[0.75, 0.1, 60, 480], [1.5, 0.24, 240, 480]], // multiplicateur par palier, DÉF ignorée, excédent d'énergie max, palier
  sw999: [[360, 0.2, 0.4], [999, 0.4, 0.4]], // Score max, Score par point de Taquinerie gagné, DGT CRIT
  avw: [[0, 0.15, 1, 1], [0, 0.25, 2, 2]], // -, VIT, Ferveur, Béatitude
  mcelation: [[0.2, 2, 0.2], [0.3, 3, 0.2]], // DGT CRIT, comicompétence, part des DGT réels
  aion: [[0.1, 0.3, 0.12], [0.1, 0.6, 0.2]], // Béatitude rendue, DÉF ignorée, CRIT
};
function innees(s) {
  return s.facettes > 0;
}
/** Paramètres de la Trace innée d'un perso pendant l'Ascension, sinon null. */
function innee(s, nom) {
  if (!(s.facettes > 0)) return null;
  const ai = s.get("aion");
  return INNEES[nom][ai && E(ai, 2) ? 1 : 0];
}

function initAllegresse(s) {
  const el = s.allies.filter((x) => PID_ELATION[x.name]).sort((a, b) => PID_ELATION[a.name] - PID_ELATION[b.name]);
  s.elation = el;
  s.facettes = 0;
  if (!el.length) {
    // Fiction pure « Fever » : Aha est sur la frise même sans perso de l'Allégresse (VIT 80, +40 en Ferveur
    // combative) ; son Moment d'Aha lance la comicompétence spéciale du niveau (Trêve des combats).
    if (s.enc && s.enc.cfg.fever) {
      const aha = new U({ name: "aha", elem: "quantum", hp: 1, spd: 80, energy: null });
      s.aha = aha;
      s.panache = 0;
      s.extra.push(aha);
      ahaVit(s);
      aha.av = 10000 / aha.spd;
    }
    return;
  }
  // Ombre : Heure magique — Allégresse de tous les alliés +10 / 20 / 30 / 60 % selon 1 / 2 / 3 / 4 persos de l'Allégresse.
  if (s.buff === "heure") for (const x of s.allies) x.elation = (x.elation || 0) + [0, 0.1, 0.2, 0.3, 0.6][Math.min(4, el.length)];
  if (s.enc && s.enc.roi === "esclaffade") for (const x of s.allies) x.elation = (x.elation || 0) + 0.5; // Esclaffade (Roi 12) : Allégresse de tous +50 %
  for (const u of el) u.cb = [];
  s.panache = el.length;
  const aha = new U({ name: "aha", elem: "quantum", hp: 1, spd: 100, energy: null });
  s.aha = aha;
  s.extra.push(aha);
  ahaVit(s);
  aha.av = 10000 / aha.spd;
  for (const u of el) gainCB(s, u, 20, "depart");
  for (const u of el) if (KITS[u.name].debut) KITS[u.name].debut(s, u);
}

function ahaVit(s) {
  if (!s.aha) return;
  const v = s.elation.filter((x) => x.alive).map((x) => x.spd).sort((a, b) => b - a);
  const aion = s.globaux && s.globaux.aion;
  const base = Math.max(80, aion > 1 ? aion : aion || s.has("aion") ? VIT_BASE_AION : 80); // effet exclusif d'Aiôn ★ Aha
  const spd = base + (v[0] || 0) / 5 + (v[1] || 0) / 10 + (v[2] || 0) / 20 + (v[3] || 0) / 40 + (s.ahaVitBonus || 0);
  changerVit(s.aha, spd - s.aha.spd);
}

function cbTotal(u) {
  return u && u.cb ? u.cb.reduce((t, c) => t + c.amt, 0) : 0;
}

/** Gain de Banger absolu : un cumul par gain, qui dure `t` tours du porteur. */
function gainCB(s, u, amt, src = null) {
  if (!u || !u.cb || !(amt > 0)) return;
  if (u.name === "perle") {
    // Talent : Banger absolu permanent, 50 max (75 en Ascension de l'Allégresse).
    amt = Math.min(amt, (innees(s) ? 75 : 50) - cbTotal(u));
    if (amt <= 0) return;
    u.cb.push({ amt, t: Infinity });
  } else {
    const t = 2 + ((u.name === "yaoguang" && T(u, 3)) || u.name === "avw" ? 1 : 0) + (u.name === "evanescia" && E(u, 6) ? 1 : 0); // Yao Guang, trace « Fortune réunie »
    u.cb.push({ amt, t, neuf: s.acteur === u });
  }
  // Louve d'argent Niv. 999, Trace innée : chaque point de Taquinerie gagné pendant l'Ascension donne du Score caché (ElationEchoPoint, OnChange > 0).
  if (u.name === "sw999" && innees(s)) swScore(s, u, innee(s, "sw999")[1] * amt);
  // Evanescia : Banger absolu obtenu → autant d'énergie (100 max par gain).
  if (u.name === "evanescia" && !u.miroir) {
    u.miroir = true;
    evaEnergie(s, u, Math.min(100, amt), false);
    u.miroir = false;
  }
  // Evanescia, trace : 50 % du Banger absolu gagné par un coéquipier d'ID inférieur (E2 : +50 %).
  const ev = s.get("evanescia");
  if (ev && T(ev, 1) && u !== ev && src !== "eva" && PID_ELATION[u.name] < PID_ELATION.evanescia) gainCB(s, ev, amt * PJ(ev, "a2.valeur", 0.5) * (E(ev, 2) ? 1 + PJ(ev, "e2.valeur", 0.5) : 1), "eva"); // A2 « Exultation partagée » (trace 1)
}

function consommerCB(u, n) {
  for (const c of u.cb) {
    if (n <= 0) break;
    const x = Math.min(c.amt, n);
    c.amt -= x;
    n -= x;
  }
  u.cb = u.cb.filter((c) => c.amt > 1e-9);
}

/** Fin de tour du porteur : les cumuls de Banger absolu perdent 1 tour. */
function tickCB(s, u) {
  if (!u.cb || !u.cb.length) return;
  const garde = [];
  for (const c of u.cb) {
    if (c.t === Infinity) garde.push(c);
    else if (c.neuf) { c.neuf = false; garde.push(c); }
    else if (--c.t > 0) garde.push(c);
    else {
      const ev = s.get("evanescia");
      if (ev && ev !== u && T(ev, 3)) gainCB(s, ev, c.amt * PJ(ev, "a6.valeur", 0.5) * (E(ev, 2) ? 1 + PJ(ev, "e2.valeur2", 1) : 1), "eva"); // trace « Meilleures floraisons »
    }
  }
  u.cb = garde;
}

/** Pommy allié (Le conducteur martyr) : 1 charge par Panache ; 80 charges → −1 Antibactérien ; plus aucun → sortie du Lavage, 10 % PV max. */
function pommyCharge(s, n) {
  for (const e of s.enc.champ) {
    if (e.pam) { if (e.alive) e.pam.charges = Math.min(POMMY_MAX, e.pam.charges + n); continue; } // Ombre : Pommy est une vraie unité (pamApres)
    const lv = e.alive && e.lavage > 0 && e.bossData && e.bossData.lavage;
    if (!lv) continue;
    e.pommy = (e.pommy || 0) + n;
    while (e.lavage > 0 && e.pommy >= lv.charges) {
      e.pommy -= lv.charges;
      e.lavage -= 1;
      if (e.lavage === 0) { s.enc.blesser(e, e.max * lv.sortie); s.say(`${e.nom} quitte le Lavage vapeur`); }
    }
  }
}

/** Panache gagné par l'équipe. */
function gainPanache(s, n) {
  if (s.enc && s.enc.cfg.fever && n > 0) feverJauge(s, FEVER_PANACHE); // MazeBuff 3031222 : +2 valeur de combat par changement de Panache
  if (!(n > 0)) return;
  if (!s.elation || !s.elation.length) { if (s.aha || (s.enc && s.enc.glut)) { s.panache = (s.panache || 0) + n; if (s.enc && s.enc.glut) glutTete(s, s.enc.glut); } if (s.enc) pommyCharge(s, n); return; } // Fever sans Allégresse : Panache de l'escouade
  s.panache += n;
  if (s.enc) pommyCharge(s, n);
  if (s.enc && s.enc.glut) glutTete(s, s.enc.glut);
  const sw = s.get("sw999");
  if (sw) swScore(s, sw, n);
  const ai = s.get("aion");
  if (ai && !s.g.aion40 && s.panache >= 40) {
    // Aiôn ★ Aha : la 1re fois que le Panache atteint 40 → +1 Souhaissence, DGT CRIT +40 % 3 tours.
    s.g.aion40 = true;
    ai.souh = Math.min(10, ai.souh + 1);
    for (const x of s.allies) x.buffs.aionCd = 3;
  }
}

/** Allégresse d'une unité (stat + traces + effets d'équipe). */
function allegresse(s, u, sansZone = false) {
  if (!u) return 0;
  if (u.mem && u.owner) u = u.owner;
  let v = (u.elation || 0) + (u.buffs && u.buffs.photo > 0 ? u.photoAll || 0 : 0);
  switch (u.name) {
    case "sparxie": if (u.atk > 2000 && T(u, 1)) v += Math.min(0.8, 0.05 * Math.floor((u.atk - 2000) / 100)); if ((u.buffs.spE4 || 0) > 0) v += 0.36; break;
    case "yaoguang": if (u.spd >= 120 && T(u, 1)) v += PJ(u, "a2.valeur", 0.3) + PJ(u, "a2.valeur2", 0.01) * Math.min(200, Math.floor(u.spd - 120)); break;
    case "perle": if (u.df >= 2400 && T(u, 1)) v += 0.32 + 0.03 * Math.min(36, Math.floor((u.df - 2400) / 100)); break;
    case "evanescia": v += 0.2 * u.cd; break;
    case "sw999": if (u.spd >= 160 && T(u, 1)) v += 0.5 + 0.02 * Math.min(100, Math.floor(u.spd - 160)); break;
    case "aion": if (T(u, 3)) { if (u.spd >= 150) v += 1.5; else if (u.spd >= 125) v += 1.2; } break;
    case "avw": if (u.spd >= 140 && T(u, 1)) v += 0.3 + 0.01 * Math.min(200, Math.floor(u.spd - 140)); if (s.g.avwEquipe) v += 0.8; break;
    case "mcelation": if (u.atk > 1000 && T(u, 1)) v += Math.min(0.6, 0.1 * Math.floor((u.atk - 1000) / 200)); break;
    default: break;
  }
  if (s.g.avwEquipe) v += 0.2;
  const pe = s.get("perle");
  if (pe && E(pe, 1)) v += [0, 0, 0.1, 0.2, 0.6][Math.min(4, nbElation(s))];
  if (s.g.emanateur === u.name) v += 0.2;
  if ((u.buffs.mcE2 || 0) > 0) v += 0.12;
  const yg = s.get("yaoguang");
  if (!sansZone && yg && yg.zone > 0) v += 0.2 * allegresse(s, yg, true) + (E(yg, 2) ? 0.16 : 0);
  return v;
}

/** « Les comidégâts s'égaient de X % ». */
function egaie(s, u, o = {}) {
  if (u.mem && u.owner) u = u.owner;
  let v = 0;
  if (E(s.get("yaoguang"), 6)) v += PJ(s.get("yaoguang"), "e6.valeur", 0.25);
  if (s.egaieTmp) v += s.egaieTmp; // Ombre : Empire de la richesse
  if (E(s.get("perle"), 2)) v += 0.15;
  if (E(s.get("aion"), 1)) v += 0.15;
  if (u.name === "evanescia" && E(u, 6)) v += 0.15 + 0.02 * Math.min(10, Math.floor(cbTotal(u) / 100));
  if (u.name === "avw" && E(u, 6)) v += 0.25;
  if (u.name === "sw999" && E(u, 6) && o.renforce) v += 0.5;
  return v;
}

/** Bonus de CRIT, PÉN, DÉF ignorée et vulnérabilité liés à l'Allégresse, pour un coup. */
function modsAllegresse(s, a, owner, kind, o) {
  const r = { cr: 0, cd: 0, pen: 0, ign: 0, vuln: 0 };
  const g = s.g;
  const sp = s.get("sparxie");
  if (sp) {
    if (T(sp, 3)) r.cd += Math.min(0.8, 0.08 * s.panache); // trace « Nuancier de l'imposture »
    if (E(sp, 1)) r.pen += Math.min(0.15, 0.015 * s.panache);
    if (innees(s)) r.ign += innee(s, "sparxie")[0];
  }
  if ((owner.buffs.ygPen || 0) > 0) r.pen += PJ(s.get("yaoguang"), "ult.valeur", nv(s.get("yaoguang"), 0.2, "Ultra"));
  if (!s.enc && g.murmure > 0) r.vuln += 0.16;
  if ((owner.buffs.aionCd || 0) > 0) r.cd += nv(s.get("aion"), 0.4, "Talent");
  if ((owner.buffs.avwCd || 0) > 0) r.cd += 0.48;
  if ((owner.buffs.avwDef || 0) > 0) r.ign += 0.18;
  if ((owner.buffs.mcCd || 0) > 0) r.cd += owner.mcCdV || 0.5;
  if (!s.enc && g.mcVuln > 0) r.vuln += 0.1;
  if (!s.enc && g.foxVuln > 0) r.vuln += PJ(s.get("evanescia"), "a4.valeur", 0.12);
  const sw = s.get("sw999");
  if (sw && sw.mvp && E(sw, 1)) r.vuln += 0.2;
  if (sw && E(sw, 6)) r.pen += RES[o.elem] || 0.2; // Faiblesse absolue : RÉS de base ramenée à 0
  const pe = s.get("perle");
  if (pe && E(pe, 6) && pe.deep > 0) r.pen += 0.2;
  if (owner.name === "sparxie" && (owner.buffs.frCd || 0) > 0) r.cd += 0.1 * (owner.frCd || 0);
  if (owner.name === "sw999") {
    // Score caché : +0,4 % CRIT par point ; au-delà de 100 % de CRIT, +0,8 % DGT CRIT par point.
    const manque = Math.max(0, 1 - (o.crAvant || 0));
    const sc = owner.score || 0;
    const k1 = nv(owner, 0.004, "Talent"), k2 = nv(owner, 0.008, "Talent"); // niveau du talent (E5)
    const crA = Math.min(k1 * sc, manque);
    r.cr += crA;
    r.cd += k2 * (sc - crA / k1);
    if (innees(s)) r.cd += innee(s, "sw999")[2];
  }
  if (owner.name === "evanescia" && innees(s)) r.ign += innee(s, "evanescia")[1];
  const inA = owner.name === "aion" && innee(s, "aion");
  if (inA) { r.cr += inA[2]; r.ign += inA[1]; }
  if (owner.name === "mcelation" && (owner.buffs.mcE6 || 0) > 0) r.cd += 1;
  return r;
}

function hitEla(s, a, mult, elem, targets, P, o = {}) {
  if (s.rapportComi && s.rapportComi !== 1) mult *= s.rapportComi;
  if (s.feverTourSup) mult *= 0.5; // Ferveur combative : tour supplémentaire d'Aha, comidégâts à 50 % (MazeBuff 3031224, ParamList[1])
  return s.hit(a, NIV80_ELATION * mult, elem, targets, { kind: "elation", attack: false, ...o, elation: P });
}

/** Après l'attaque d'un allié : Belle aubaine (Yao Guang), bonus de la comicompétence de Perle,
 * Ferveur d'Aventurine • Croisette. */
function apresAttaqueAllegresse(s, a, owner, kind, targets) {
  if (s.enc && s.enc.mecanoide && s.enc.roi === "joie" && !a.mem && owner.voie === "Elation") s.enc.mecanoide.energie(2); // Joie suprême (MazeBuff 3033095 : 2 %)
  if (s.elaHook || owner.mem && !owner.owner) return;
  s.elaHook = true;
  const cible = () => [[s.choice(targets.map((t) => t[0])), 1, 0]];
  const yg = s.get("yaoguang");
  if (yg && cbTotal(yg) > 0) {
    const n = 1 + (s.pcAction && s.acteur === owner ? 1 : 0);
    const al = Math.max(allegresse(s, owner), allegresse(s, yg));
    const m = nv(yg, 0.2, "Talent") * (1 + (innees(s) ? innee(s, "yaoguang")[0] : 0));
    for (let i = 0; i < n; i++) hitEla(s, owner, m, owner.elem, cible(), cbTotal(yg), { allegresse: al });
  }
  if (owner.perleBonus > 0) {
    hitEla(s, owner, owner.perleBonus, owner.elem, [[targets[0][0], 1, 0]], cbTotal(owner));
    owner.perleBonus = 0;
  }
  const av = s.get("avw");
  if (av && owner !== av && !owner.mem) {
    gainPanache(s, 1);
    let f = 1;
    if (av.sift > 0 && ["basic", "skill", "fua", "ult"].includes(kind)) {
      av.sift -= 1;
      f += 2;
      if (T(av, 3)) for (const x of s.allies) x.buffs.avwCd = 3;
    }
    if (nbElation(s) === 1) {
      gainCB(s, av, 2);
      gainPanache(s, 1);
      s.ahaVitBonus = 25;
      ahaVit(s);
    }
    avwFerveur(s, av, f);
  }
  s.elaHook = false;
}

/** Une comicompétence (dans un Moment d'Aha, ou déclenchée par un kit). */
function comiComp(s, u, P) {
  if (!u || !u.alive || !KITS[u.name].elation) return;
  const prev = s.acteur;
  s.acteur = null;
  const r0 = s.rapportComi;
  s.rapportComi = rapportNiveau(u, "ElationDamage"); // niveau de comicompétence choisi
  const richesse = s.buff === "richesse" && u === s.allies[0]; // Empire de la richesse : position 1
  if (richesse) s.egaieTmp = 0.2;
  KITS[u.name].elation(s, u, P);
  if (richesse) { s.egaieTmp = 0; gainPanache(s, 10); }
  s.rapportComi = r0;
  s.acteur = prev;
  const mc = s.get("mcelation");
  if (mc && T(mc, 3)) mc.bonusComp = 1; // trace « Aha, attaque ! » : +2 Banger à la prochaine compétence, non cumulable (marqueur PointB3_P1Mark en « Replace »)
  const ai = s.get("aion");
  if (ai && u === ai) ai.souh = Math.min(10, ai.souh + 1);
}

/** Moment d'Aha. `fixe` = Panache comptabilisé fixe (tour supplémentaire d'Aha), sans consommation. */
/**
 * Moment d'Aha sans perso de l'Allégresse (bénédiction de la Mémoire du chaos « Aha obtient 1 tour
 * supplémentaire ») : « If there are no units capable of using Elation Skills when Aha takes action,
 * Aha will use "Let There Be Laughter" » (wiki fandom, Aha Instant). Vidéo du joueur : 5 coups de
 * 29 368 sur des ennemis aléatoires, sans déclencher les réactions d'attaque (total = 5 × 29 368).
 * Multiplicateur par coup non publié : 635 %, MESURÉ sur la vidéo (29 368 par coup sur la vague 1, RÉS
 * quantique 20 %, hors Rupture, niv. 95 ; le simulateur donne 2 777 à 60 %). À remplacer par la valeur
 * du jeu si elle est publiée.
 */
function rireSansAllegresse(s, P) {
  rockeurMomentAha(s);
  const u = s.ahaRire || (s.ahaRire = new U({ name: "aha", elem: "quantum", hp: 1, spd: 80, energy: null }));
  const v = s.enc.vivants().filter((e) => !e.intouchable);
  if (!v.length) return;
  for (let i = 0; i < 5; i++) {
    const vv = s.enc.vivants().filter((e) => !e.intouchable);
    if (!vv.length) break;
    hitEla(s, u, 6.35, "quantum", [[vv[Math.floor(s.rand() * vv.length)], 1, 0]], P);
  }
}
/**
 * Fiction pure « Fever », Trêve des combats (MazeBuff 3031223, ParamList [15, 3,5, 1]) : au Moment d'Aha, l'événement de
 * combat 30505 (« Surprise au déballage ») lance sa compétence : BattleEventAbility_ChallengePeakBattle_Elation_01_Skill01_Phase02
 * (Config/ConfigAbility/BattleEventAbility_ChallengePeakBattle.json) boucle Skill01_P1_HitCount = 15 fois ; à CHAQUE tour de
 * boucle, un Retarget aléatoire (MaxNumber 1, ennemis sélectionnables à PV > 0) choisit une cible, puis
 * DamageByAttackProperty FormulaType ByElationDamage, ElationDamagePercentage = Skill01_P2_DamagePercentage = 3,5 (350 %),
 * type Imaginaire. ParamList [15, 3,5, 1] = [nombre d'instances, % de comidégâts par instance, Panache par ennemi éliminé].
 */
const TREVE_MULT = 3.5;
const TREVE_COUPS = 15;
function feverTreve(s, P) {
  s.enc.arrivees();
  const u = s.ahaRire || (s.ahaRire = new U({ name: "aha", elem: "imag", hp: 1, spd: 80, energy: null }));
  s.ratApres = new Set(); // la Malédiction du savoir ne se lève qu'après toute la comicompétence (vidéo du 2026-12-23 : les 8 coups d'Aha sur les Lectueuses restent réduits de moitié)
  for (let i = 0; i < TREVE_COUPS; i++) {
    const vv = s.enc.vivants();
    if (!vv.length) break;
    const cible = vv[Math.floor(s.rand() * vv.length)]; // nouvelle cible aléatoire à chaque instance
    hitEla(s, u, TREVE_MULT, "imag", [[cible, 1, 0]], P);
  }
  for (const e of s.ratApres) e.rat = null;
  s.ratApres = null;
}
function ahaInstant(s, fixe = null) {
  if ((s.elation && s.elation.length) || s.aha) rockeurMomentAha(s);
  if (s.enc && s.enc.roi === "esclaffade") gainPanache(s, 10); // Esclaffade : +10 Panaches au début du Moment d'Aha
  const fev = !!(s.enc && s.enc.cfg.fever);
  const panAvant = s.panache || 0;
  if (fev && s.aha) feverTreve(s, fixe ?? s.panache ?? 0);
  if (!s.elation || !s.elation.length) {
    if (fixe == null && !(s.enc && s.enc.glut && s.enc.glut.alive && s.enc.glut.phase === 3)) {
      s.panache = 0; // Panache converti
      if (fev && panAvant !== 0) feverJauge(s, FEVER_PANACHE); // OnElationPointChange part aussi à la baisse (voir gainPanache)
    }
    return;
  }
  const P = fixe ?? s.panache;
  s.enAha = true;
  s.ahaDegats = 0;
  for (const u of s.elation) if (u.name !== "aion") comiComp(s, u, P);
  comiComp(s, s.get("aion"), P);
  // Mémoire du chaos « Traversée de l'au-delà » : le perso en position 1 obtient la comicompétence
  // Tourbillon euphorique (100 % de comidégâts de son type sur tous les ennemis).
  const p1 = s.allies[0];
  if (s.enc && s.enc.tourbillon && p1 && p1.alive && !p1.mem && !s.elation.includes(p1)) hitEla(s, p1, s.enc.tourbillon, p1.elem, AOE(10), P);
  s.enAha = false;
  for (const u of s.elation) if (u.alive) gainCB(s, u, P, "aha");
  s.ahaVitBonus = fev && s.enc.surge > 0 ? s.enc.feverVit : 0; // la VIT d'Aha de la Ferveur dure autant que la Ferveur (ToBE_02 retiré à la fin de l'aura)
  if (fixe == null && !(s.enc && s.enc.glut && s.enc.glut.alive && s.enc.glut.phase === 3)) { // MLevel_ElationTime_NoConsume
    // Le Panache est converti ; il revient au nombre de persos de l'Allégresse
    // (Ascension : la Béatitude récupère 10 % de la Béatitude consommée).
    s.panache = nbElation(s) + (s.facettes > 0 ? 0.1 * P : 0);
    if (fev && s.panache !== panAvant) feverJauge(s, FEVER_PANACHE); // le Panache consommé est un changement (OnElationPointChange part aussi à la baisse)
    s.g.aion40 = false;
    const sp = s.get("sparxie");
    if (sp) {
      if (E(sp, 1)) gainPanache(s, PJ(sp, "e1.cumuls", 5));
      if (E(sp, 2)) {
        sp.frisson += 2;
        tourSup(s, sp);
      }
    }
  }
  ahaVit(s);
}

/**
 * Tour supplémentaire immédiat (TurnInsertAction, comme Seele). Texte du jeu : « Gain 1 extra turn that won't expend your
 * remaining turns when taking action » : ni début ni fin de tour, donc ni la jauge d'action, ni les bonus, ni le Banger
 * absolu ne perdent de tour.
 */
function tourSup(s, u, avant = null, apres = null) {
  if (!u || !u.alive || s.tourSupEnCours) return;
  s.tourSupEnCours = true;
  s.nSup = (s.nSup || 0) + 1;
  const prev = s.acteur;
  const pcPrev = s.pcAction;
  if (avant) avant();
  u.lastSkill = false;
  u.lastBasic = false;
  u.lcEnergieAttFait = false;
  u.lcCritAction = false;
  u.lcMoiCibles = null;
  s.pcTour = 0;
  s.acteur = u;
  s.pcAction = false;
  if (s.enc) s.enc.cibleAuto(u);
  KITS[u.name].turn(s, u);
  if (u.lastSkill || u.lastBasic) ellenAllie(s, u);
  s.acteur = prev;
  s.pcAction = pcPrev;
  if (apres) apres();
  s.tourSupEnCours = false;
  if (s.supAttente && s.supAttente.length) tourSup(s, s.supAttente.shift());
}

KITS.aha = {
  make: () => null,
  ult: () => {},
  turn(s) {
    ahaInstant(s);
  },
};

/* --- Sparxie --- énergie 160. Compétence : stream — Pêche aux vues (1 PC ou 1 Frisson chacune,
 * 20 max) : Hilaropulence (+2 Panache, +2 PC) ou Embrumarrade (+1 Panache) au hasard, et +20 % /
 * +10 % au Détonateur de victoire (ATQ normale renforcée 100 % + 50 % aux adjacents). Ultime : +2
 * Panache (+2 / 4 / 8 et +1 / 1 / 4 Frisson pour 1 / 2 / 3+ persos de l'Allégresse), (0,6 × Allégresse
 * + 50 %) de l'ATQ sur tous. Banger absolu : renforcée +40 % / 20 % de comidégâts et +20 % par Pêche,
 * ultime +48 % sur tous. Comicompétence : 25 % sur tous + 20 × 12,5 %, +2 Frisson. Traces : Allégresse
 * +5 % par 100 ATQ au-delà de 2000 (80 % max) ; DGT CRIT de tous +8 % par Panache (80 % max).
 * E1 PÉN +1,5 % par Panache (15 %), +5 Panache à la fin du Moment d'Aha ; E2 tour supplémentaire et
 * +2 Frisson à la fin du Moment d'Aha, DGT CRIT +10 % par Frisson consommé (4) ; E4 +5 Panache et
 * Allégresse +36 % à l'ultime ; E6 PÉN +20 %, +1 rebond par Panache comptabilisé (40). Ascension :
 * comicompétence ×2,2, DÉF ignorée 20 % pour tous. */
function sparxieUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    const n = Math.min(3, nbElation(s));
    gainPanache(s, PJ(a, "ult.cumuls", nv(a, 2, "Ultra")) + (T(a, 2) ? [0, 2, 4, 8][n] : 0) + (E(a, 4) ? PJ(a, "e4.cumuls", 5) : 0)); // trace « Kaléidoscope de personnages ! »
    if (T(a, 2)) a.frisson += [0, 1, 1, 4][n];
    if (E(a, 4)) a.buffs.spE4 = PJ(a, "e4.duree", 3);
    s.hit(a, a.atk * (PJ(a, "ult.mult2", 0.6) * allegresse(s, a) + PJ(a, "ult.mult", nv(a, 0.5, "Ultra"))), "fire", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult" });
    const cb = cbTotal(a);
    if (cb > 0) hitEla(s, a, PJ(a, "talent.mult3", nv(a, 0.48, "Talent")), "fire", AOE(0), cb);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.sparxie = {
  make: (s, st) => {
    const u = unit("sparxie", "fire", st, { energy: 80, ecost: 160, frisson: 0, frCd: 0 });
    if (E(u, 6)) u.resPen = (u.resPen || 0) + 0.2;
    return u;
  },
  ult: sparxieUlt,
  turn(s, a) {
    sparxieUlt(s, a);
    const dispo = () => a.frisson + Math.max(0, s.sp - 1);
    if (dispo() >= 1) {
      let k = 0;
      do {
        if (a.frisson > 0) {
          a.frisson -= 1;
          s.depensePC(true); // consommer du Frisson = consommer des PC
          if (E(a, 2)) { a.frCd = Math.min(4, a.frCd + 1); a.buffs.frCd = PJ(a, "e2.duree", 2); }
        } else s.depensePC();
        k += 1;
        if (s.rand() < PJ(a, "comp.chance", 0.5)) {
          gainPanache(s, 2);
          s.gagnePC(2);
        } else gainPanache(s, 1);
      } while (k < PJ(a, "comp.cumuls", 20) && dispo() >= 1);
      const m1 = PJ(a, "atq-renforcee.mult", nv(a, 1, "Normal")) + k * PJ(a, "comp.mult", nv(a, 0.2, "BPSkill"));
      const m2 = PJ(a, "atq-renforcee.mult2", nv(a, 0.5, "Normal")) + k * PJ(a, "comp.mult2", nv(a, 0.1, "BPSkill"));
      // texte du jeu (AvatarSkillConfig 150108) : robustesse 30 sur la cible, 15 sur les adjacents (affichage 10 / 5, comme les autres ATQ renforcées)
      const rb = PJ(a, "atq-renforcee.robustesse", 10);
      s.hit(a, a.atk * m1, "fire", [["boss", 1, rb], ["L", m2 / m1, rb / 2], ["R", m2 / m1, rb / 2]], { kind: "basic" });
      const cb = cbTotal(a);
      if (cb > 0) {
        hitEla(s, a, PJ(a, "talent.mult", nv(a, 0.4, "Talent")), "fire", [["boss", 1, 0], ["L", 0.5, 0], ["R", 0.5, 0]], cb);
        for (let i = 0; i < k; i++) hitEla(s, a, PJ(a, "talent.mult2", nv(a, 0.2, "Talent")), "fire", ALEA(s, 5), cb); // robustesse 5 par rebond (Avatar_Sparxie_00_Skill11_Phase02 : StanceValue 15)
      }
      s.gain(a, PJ(a, "atq-renforcee.energie", 40));
      a.lastBasic = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "fire", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
  elation(s, a, P) {
    const f = 1 + (innees(s) ? innee(s, "sparxie")[4] : 0);
    hitEla(s, a, PJ(a, "comicomp.mult", 0.5) * f, "fire", AOE(PJ(a, "comicomp.robustesse", 6)), P, { attack: true }); // texte du jeu : multiplicateur du niveau max 10 (la fiche du jeu donne le niveau 1, moitié moindre) ; robustesse 6 et énergie +5 (AvatarSkillConfig 150120)
    s.gain(a, PJ(a, "comicomp.energie", 5));
    const n = PJ(a, "comicomp.instances", 20) + (E(a, 6) ? Math.min(PJ(a, "e6.cumuls", 40), Math.floor(P)) : 0);
    for (let i = 0; i < n; i++) hitEla(s, a, PJ(a, "comicomp.mult2", 0.25) * f, "fire", ALEA(s, 5 / 3), P); // robustesse 1,67 par rebond (AvatarSkillConfig 150120 : ShowStanceList [5, 20, 0])
    a.frisson += PJ(a, "comicomp.frisson", 2);
  },
};

/* --- Yao Guang --- énergie 180. ATQ normale 90 % + 30 % (30 d'énergie) ; compétence : zone 3 tours
 * (Allégresse de tous + 20 % de la sienne ; E2 VIT +12 %, Allégresse +16 %) ; ATQ normale et
 * compétence : +3 Panache. Ultime : +5 Panache, Aha joue tout de suite un tour supplémentaire à 20
 * Panache fixes (E1 40), PÉN de RÉS de tous +20 % 3 tours. Banger absolu : Belle aubaine — après
 * chaque attaque alliée, 20 % de comidégâts sur une cible touchée (×2 si des PC ont été consommés),
 * avec l'Allégresse la plus haute des deux. Comicompétence : Murmure (DGT subis +16 % 3 tours), 50 %
 * sur tous + 5 × 10 % ; +1 PC. Traces : Allégresse +30 % à 120 VIT, +1 % par point au-delà (200) ;
 * DGT CRIT +60 % ; Banger absolu +1 tour. E1 comidégâts DÉF ignorée 20 % ; E4 comicompétences ×1,5
 * au tour supplémentaire d'Aha de l'ultime ; E6 « s'égaient » +25 %, comicompétence ×2. Ascension :
 * Belle aubaine ×1,4, ultime +30 énergie et +10 Béatitude. */
function ygZone(s, a, on) {
  if (on && !(a.zone > 0) && E(a, 2)) for (const x of s.allies) changerVit(x, PJ(a, "e2.valeur", 0.12) * x.vitBase);
  if (!on && E(a, 2)) for (const x of s.allies) changerVit(x, -PJ(a, "e2.valeur", 0.12) * x.vitBase);
  a.zone = on ? PJ(a, "comp.duree", 3) : 0;
  ahaVit(s);
}
function ygUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    gainPanache(s, PJ(a, "ult.cumuls", nv(a, 5, "Ultra")));
    for (const x of s.allies) x.buffs.ygPen = PJ(a, "ult.duree", 3);
    s.g.ygE4Tour = E(a, 4);
    ahaInstant(s, PJ(a, "ult.valeur2", E(a, 1) ? 40 : 20));
    s.g.ygE4Tour = false;
    if (innees(s)) {
      a.energy += innee(s, "yaoguang")[1];
      gainPanache(s, innee(s, "yaoguang")[3]);
    }
    s.cibler(a, s.allies);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.yaoguang = {
  make: (s, st) => {
    const u = unit("yaoguang", "phys", st, { energy: 90, ecost: 180, zone: 0 });
    if (T(u, 2)) u.cd += PJ(u, "a4.valeur", 0.6); // trace « Exaltation paisible »
    return u;
  },
  ult: ygUlt,
  turn(s, a) {
    if (a.zone > 0 && --a.zone <= 0) ygZone(s, a, false);
    ygUlt(s, a);
    if (!(a.zone > 0) && s.peutPC(1)) {
      s.depensePC();
      ygZone(s, a, true);
      // compétence de Yao Guang : cible « Caster » dans le jeu
      gainPanache(s, PJ(a, "comp.cumuls", nv(a, 3, "BPSkill")));
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 0.9, "Normal")), "phys", [["boss", 1, 10], ["L", PJ(a, "atq.mult2", nv(a, 0.3, "Normal")) / PJ(a, "atq.mult", nv(a, 0.9, "Normal")), 5], ["R", PJ(a, "atq.mult2", nv(a, 0.3, "Normal")) / PJ(a, "atq.mult", nv(a, 0.9, "Normal")), 5]], { kind: "basic" });
      gainPanache(s, PJ(a, "atq.cumuls", nv(a, 3, "BPSkill")));
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 30));
      a.lastBasic = true;
    }
  },
  elation(s, a, P) {
    s.g.murmure = 3;
    const f = E(a, 6) ? 2 : 1;
    hitEla(s, a, PJ(a, "comicomp.mult", 1.0) * f, "phys", AOE(20), P, { attack: true }); // robustesse 20 (AvatarSkillConfig) ; +5 énergie (SPBase 5)
    s.gain(a, PJ(a, "comicomp.energie", 5)); // texte du jeu : multiplicateur du niveau max 10 (la fiche du jeu donne le niveau 1, moitié moindre)
    for (let i = 0; i < 5; i++) hitEla(s, a, PJ(a, "comicomp.mult2", 0.2) * f, "phys", [[cibleAlea(s), 1, PJ(a, "comicomp.robustesse2", 5)]], P); // robustesse 5 par instance (Avatar_YaoGuang_00_Skill04 : Stance_One ; AvatarSkillConfig 150220 ShowStanceList [15,60,0])
    if (T(a, 2)) s.gagnePC(); // trace « Exaltation paisible »
  },
};

/* --- Perle --- énergie 180, DÉF. ATQ normale 90 % DÉF ; compétence : +15 Banger, soin de tous
 * 12 % DÉF + 240 (et autant en plus au plus blessé). Ultime : +20 Banger, Apprentissage profond
 * (3 charges : ATQ normale renforcée 100 % DÉF sur tous + soins 8 % + 160, +15 % de comidégâts sous
 * Banger ; si le Canon esthétique suit l'Allégresse, +60 % de comidégâts avec ses stats) ; le Canon
 * avance de 10 / 15 / 30 % ; 4+ persos de l'Allégresse : il joue un tour supplémentaire avec +30
 * Banger et +60 Panache temporaires (E2 ×2). Talent : Banger permanent (50 max), 1 Banger = 200 de
 * Répulsion qui bloque 60 % des DGT subis par un allié ; allié ≤ 50 % PV : DGT subis −30 %.
 * Comicompétence : la prochaine attaque de chaque allié inflige 5 / 7,5 / 10 / 20 % de comidégâts
 * (E4 ×2). Traces : Allégresse +32 % à 2400 DÉF, +3 % par 100 au-delà (3600) ; soins +20 % de
 * l'Allégresse ; +5 Banger au début du tour de chaque allié (50 par tour de Perle) ; 90 énergie fixes
 * quand le Canon (Allégresse) lance son ultime. E1 Allégresse de tous +10 / 20 / 60 % ; E2 s'égaient
 * +15 % ; E6 PÉN +20 % en Apprentissage profond, +240 % de comidégâts. */
function perleSoin(s, a, k, plat) {
  const amt = (a.df * k + plat) * (1 + a.healB + 0.2 * allegresse(s, a));
  for (const x of s.equipe()) s.heal(x, amt);
  const bas = s.allies.filter((x) => x.alive).sort((x, y) => (x.hp - x.over) / x.max - (y.hp - y.over) / y.max)[0];
  if (bas) s.heal(bas, amt);
  s.cibler(a, s.allies, true);
}
function perleUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    gainCB(s, a, PJ(a, "ult.cumuls", nv(a, 20, "Ultra")));
    a.deep = PJ(a, "ult.charges", 3);
    a.firewall = T(a, 3);
    const autres = s.allies.filter((x) => x !== a && x.alive);
    const canon = autres.filter((x) => PID_ELATION[x.name]).sort((x, y) => y.atk - x.atk)[0] || sundayTarget(s, a);
    a.canon = canon ? canon.name : null;
    const n = Math.min(3, nbElation(s));
    const av = [0, PJ(a, "ult.avance1", nv(a, 0.1, "Ultra")), PJ(a, "ult.avance2", nv(a, 0.15, "Ultra")), PJ(a, "ult.avance3", nv(a, 0.3, "Ultra"))][n];
    if (canon) fwd(s, canon, av);
    if (E(a, 2)) for (const x of autres) if (x !== canon && PID_ELATION[x.name]) fwd(s, x, av);
    s.cibler(a, canon ? [canon] : []);
    mom(s, a);
    tribbieFua(s, a);
    if (canon && nbElation(s) >= 4) {
      const k = E(a, 2) ? 2 : 1;
      let temp = 0;
      tourSup(s, canon, () => {
        gainCB(s, canon, PJ(a, "ult.cumuls2", 30) * k);
        temp = PJ(a, "ult.panache", 60) * k;
        gainPanache(s, temp);
      }, () => {
        s.panache = Math.max(0, s.panache - temp * (1 - (innees(s) ? innee(s, "perle")[2] : 0)));
      });
    }
  }
}
KITS.perle = {
  make: (s, st) => unit("perle", "ice", st, { energy: 90, ecost: 180, deep: 0, firewall: !(st.traces && st.traces[3] === false), cbTour: 0 }), // « Pare-feu esthétique »
  ult: perleUlt,
  turn(s, a) {
    a.cbTour = 0;
    perleUlt(s, a);
    const blesse = s.allies.some((x) => (x.hp - x.over) / x.max < 0.6);
    if (a.deep > 0) {
      // texte du jeu (AvatarSkillConfig 150308) : robustesse 90 sur tous (affichage 30)
      s.hit(a, a.df * PJ(a, "atq-renforcee.mult", nv(a, 1, "Normal")), "ice", AOE(PJ(a, "atq-renforcee.robustesse", 30)), { kind: "basic" });
      const canon = a.canon ? s.get(a.canon) : null;
      const canonElation = canon && PID_ELATION[canon.name];
      const cb = cbTotal(a);
      // texte du jeu : les 15 % de comidégâts sont propres au Trait du ciel nocturne imagénéré (Canon de l'Allégresse)
      if (cb > 0 && canonElation) hitEla(s, a, PJ(a, "atq-renforcee.mult2", 0.15), "ice", AOE(0), cb);
      if (canonElation) {
        hitEla(s, canon, PJ(a, "ult.mult", nv(a, 0.6, "Ultra")), "ice", AOE(0), cbTotal(canon));
        if (E(a, 6)) hitEla(s, canon, PJ(a, "e6.mult", 2.4), "ice", AOE(0), cbTotal(canon));
      }
      perleSoin(s, a, PJ(a, "atq-renforcee.soin", 0.08), PJ(a, "atq-renforcee.soin2", 160));
      a.deep -= 1;
      s.gagnePC();
      s.gain(a, PJ(a, "atq-renforcee.energie", 30));
      a.lastBasic = true;
    } else if ((blesse || cbTotal(a) < 30) && s.peutPC(1)) {
      s.depensePC();
      gainCB(s, a, PJ(a, "comp.cumuls", nv(a, 15, "BPSkill")));
      perleSoin(s, a, PJ(a, "comp.soin", nv(a, 0.12, "BPSkill")), PJ(a, "comp.soin2", nv(a, 240, "BPSkill")));
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.df * PJ(a, "atq.mult", nv(a, 0.9, "Normal")), "ice", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
  elation(s, a) {
    s.gain(a, PJ(a, "comicomp.energie", 5)); // SPBase 5 (AvatarSkillConfig 150320)
    // niveau max 10 (table du jeu : 10 / 15 / 20 / 40 %) mis à l'échelle du niveau choisi (E3 / E5)
    const v = [0, PJ(a, "comicomp.mult1", 0.1), PJ(a, "comicomp.mult2", 0.15), PJ(a, "comicomp.mult3", 0.2), PJ(a, "comicomp.mult4", 0.4)][Math.min(4, nbElation(s))] * (s.rapportComi || 1) * (E(a, 4) ? 2 : 1);
    for (const x of s.allies) x.perleBonus = v;
  },
};

/* --- Evanescia --- énergie 480. ATQ normale 100 % ; compétence 300 % + 150 %, +10 Panache. Ultime :
 * 160 % sur tous + 6 rebonds de 120 % (3 ennemis : +1). Talent : Allégresse +20 % de ses DGT CRIT ;
 * énergie régénérée ↔ Banger absolu gagné (100 max par fois) ; tous les 240 points d'énergie
 * régénérés, Maître renard attaque (100 % sur tous, +10 énergie, Vulnérabilité +12 % 3 tours). Sous
 * Banger : compétence +16 %, ultime +24 % sur tous et +28 % sur une cible (Banger comptabilisé ≥
 * énergie max), Maître renard +25 % (comidégâts). Comicompétence : 55 % sur tous, +5 Banger. Traces :
 * CRIT +30 % ; 50 % du Banger gagné par un coéquipier d'ID inférieur, 50 % du Banger d'un coéquipier
 * qui prend fin. E1 PÉN +20 %, comicompétence après Maître renard, +10 Banger ; E2 DGT CRIT +36 %,
 * conversions +50 % / +100 % ; E4 DÉF ignorée 15 % ; E6 Banger +1 tour, s'égaient +15 % (+2 % par 100
 * Banger), 1er ultime : +120 énergie. Ascension : DÉF ignorée 24 %. */
function evaEnergie(s, u, e, versCB) {
  u.energy = Math.min(u.ecost, u.energy + e);
  if (versCB) {
    u.miroir = true;
    gainCB(s, u, Math.min(100, e));
    u.miroir = false;
  }
  const seuil = PJ(u, "talent.seuil", 240);
  u.acc += Math.min(seuil, e);
  while (u.acc >= seuil && !u.renardEnCours) {
    u.acc -= seuil;
    u.renardEnCours = true;
    s.hit(u, u.atk * PJ(u, "talent.mult", nv(u, 1, "Talent")), "phys", AOE(PJ(u, "talent.robustesse", 10)), { kind: "fua" });
    if (T(u, 2)) s.g.foxVuln = PJ(u, "a4.duree", 3); // trace « Jugement final »
    const cb = cbTotal(u);
    if (cb > 0) hitEla(s, u, PJ(u, "talent.mult4", nv(u, 0.25, "Talent")), "phys", AOE(0), cb);
    if (E(u, 1)) comiComp(s, u, s.panache);
    u.renardEnCours = false;
    evaEnergie(s, u, PJ(u, "talent.energie", 10), true);
  }
}
function evaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = 0;
    const o = { kind: "ult" };
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 1.6, "Ultra")), "phys", AOE(PJ(a, "ult.robustesse", 20)), o);
    // texte du jeu (A2 « Exultation partagée ») : 5 instances, +1 / +2 / +4 rebonds avec 3+ / 2 / 1 ennemis
    const nEn = s.enc ? s.enc.vivants().filter((e) => !e.intouchable).length : 3;
    const rebonds = PJ(a, "ult.instances", 5) + (T(a, 1) ? (nEn >= 3 ? 1 : nEn === 2 ? 2 : 4) : 0);
    for (let i = 0; i < rebonds; i++) s.hit(a, a.atk * PJ(a, "ult.mult2", nv(a, 1.2, "Ultra")), "phys", ALEA(s).map(([c]) => [c, 1, 5]), { ...o, attack: false });
    const cb = cbTotal(a);
    if (cb > 0) {
      const P = Math.max(cb, a.ecost);
      hitEla(s, a, PJ(a, "talent.mult2", nv(a, 0.24, "Talent")), "phys", AOE(0), P);
      hitEla(s, a, PJ(a, "talent.mult3", nv(a, 0.28, "Talent")), "phys", ALEA(s), P);
    }
    // E6, texte du jeu : +120 énergie après le 1er ultime, puis 1 fois tous les 4 ultimes utilisés
    a.nbUlt = (a.nbUlt || 0) + 1;
    if (E(a, 6) && (a.nbUlt - 1) % 4 === 0) evaEnergie(s, a, PJ(a, "e6.energie", 120), true);
    s.gain(a, 5);
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.evanescia = {
  make: (s, st) => {
    const u = unit("evanescia", "phys", st, { energy: 240, ecost: 480, acc: 0 });
    if (T(u, 1)) u.cr += 0.3; // trace « Exultation partagée »
    if (E(u, 2)) u.cd += 0.36;
    if (E(u, 1)) u.resPen = (u.resPen || 0) + 0.2;
    if (E(u, 4)) u.defIgn = (u.defIgn || 0) + 0.15;
    return u;
  },
  ult: evaUlt,
  turn(s, a) {
    evaUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 3, "BPSkill")), "phys", [["boss", 1, PJ(a, "comp.robustesse", 20)], ["L", PJ(a, "comp.mult2", 1.5) / PJ(a, "comp.mult", nv(a, 3, "BPSkill")), PJ(a, "comp.robustesse", 20) / 2], ["R", PJ(a, "comp.mult2", 1.5) / PJ(a, "comp.mult", nv(a, 3, "BPSkill")), PJ(a, "comp.robustesse", 20) / 2]], { kind: "skill" });
      const cb = cbTotal(a);
      if (cb > 0) hitEla(s, a, PJ(a, "talent.mult", nv(a, 0.16, "Talent")), "phys", [["boss", 1, 0]], cb);
      gainPanache(s, PJ(a, "comp.cumuls", nv(a, 10, "BPSkill")));
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "phys", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
  elation(s, a, P) {
    // robustesse 20 et énergie +5 (AvatarSkillConfig 150520)
    hitEla(s, a, PJ(a, "comicomp.mult", 1.1), "phys", AOE(PJ(a, "comicomp.robustesse", 20)), P, { attack: true }); // texte du jeu : multiplicateur du niveau max 10 (la fiche du jeu donne le niveau 1, moitié moindre)
    gainCB(s, a, PJ(a, "comicomp.cumuls", 5) + (E(a, 1) ? PJ(a, "e1.cumuls", 10) : 0));
    s.gain(a, PJ(a, "comicomp.energie", 5));
  },
};

/* --- Louve d'argent Niv. 999 --- Score caché (60 pour l'ultime, 300 max) au lieu de l'énergie :
 * +1 par Panache gagné par l'équipe, +15 par comicompétence (+20 si ≥ 20 Panache comptabilisés,
 * +20 de plus si ≥ 40), +20 en entrant en MVP. Score : CRIT +0,4 % par point, puis DGT CRIT +0,8 %.
 * Compétence : +5 Panache, 160 % sur tous. Ultime : MVP incontestée (avance de 100 %, zone) — 3 ATQ
 * normales renforcées (240 % en 100 rebonds + 3 Butins légendaires + 100 % réparti ; +15 % par 60 de
 * Score, 2 max ; pas de PC ; sous Banger : en comidégâts) ; en sortant, Score remis à 0 (E1 : 20 %
 * gardés). Sous Banger en MVP : chaque PC consommé par un allié → Butin légendaire (chance 100 %,
 * puis ×0,2 après chaque succès) : 90 % de comidégâts répartis + Giga épée (DGT réels 20 %),
 * Bomb'œuf (+2 PC) ou Biz'haricot (+3 Panache). Sous Banger : ATQ normale / compétence +40 % de
 * comidégâts par cible. Comicompétence en MVP : 6 × 45 %, chance du Butin remise à 100 %. Traces :
 * Allégresse +50 % à 160 VIT, +2 % par point au-delà (100). E1 DGT subis +20 % dans la zone ; E2 un
 * tour supplémentaire et une ATQ renforcée de plus par 120 de Score gagnés en MVP ; E6 s'égaient
 * +50 % (renforcée), Faiblesse à tous les types et RÉS de base à 0. Ascension : DGT CRIT +40 %. */
function swScore(s, a, n) {
  a.score = Math.min(Math.max(300, innees(s) ? innee(s, "sw999")[0] : 0), a.score + n);
  if (a.mvp && E(a, 2)) {
    a.gainMvp = (a.gainMvp || 0) + n;
    while (a.gainMvp >= 120 * ((a.e2N || 0) + 1)) {
      a.e2N = (a.e2N || 0) + 1;
      a.renf += 1;
      a.tourE2 = (a.tourE2 || 0) + 1;
    }
  }
}
function swButin(s, a, P = null) {
  const cb = P ?? cbTotal(a); // technique : Butin à 99 Banger (texte du jeu)
  const d = hitEla(s, a, PJ(a, "ult.mult", nv(a, 0.9, "Ultra")), "imag", PARTAGE(10), cb, { reparti: true }) || 0; // robustesse 10 à chaque ennemi (AvatarSkillConfig 150610 / 150612 / 150618 : ShowStanceList [0, 30, 0])
  const r = s.rand();
  if (r < 1 / 3) s.pool -= 0.2 * d;
  else if (r < 2 / 3) s.gagnePC(2);
  else gainPanache(s, 3);
}
function swMvp(s, a) {
  if (a.lcPanUlt && !(a.lcPanUltN > 0)) { // cône : +Panache à l'ultime sur soi (OnBeforeSkillUse), puis 3 ATQ normales avant de pouvoir recommencer
    a.lcPanUltN = 3;
    gainPanache(s, a.lcPanUlt);
  }
  a.mvp = true;
  a.renf = PJ(a, "ult.cumuls", 3);
  a.chance = 1;
  a.gainMvp = a.score;
  a.e2N = 0;
  a.tourE2 = 0;
  if (T(a, 3)) swScore(s, a, PJ(a, "a6.valeur", 20)); // trace « Complétionniste »
  if (E(a, 2)) {
    for (const k of Object.keys(a.buffs)) a.buffs[k] += 1;
    for (const c of a.cb || []) if (c.t !== Infinity) c.t += 1; // E2 : le Banger absolu est aussi prolongé de 1 tour
  }
  mom(s, a);
  tribbieFua(s, a);
}
KITS.sw999 = {
  make: (s, st) => {
    const u = unit("sw999", "imag", st, { energy: null, score: 0, mvp: false, renf: 0, chance: 1 });
    if (E(u, 6)) {
      s.g.toutesFaiblesses = true; // E6 : toutes les cibles, présentes et à venir
      s.g.implant ||= { boss: {}, L: {}, R: {} };
      for (const c of ["boss", "L", "R"]) for (const e of ["phys", "fire", "ice", "light", "wind", "quantum", "imag"]) s.g.implant[c][e] = 9999;
    }
    return u;
  },
  ult(s, a, free = false) {
    if (!a.mvp && (free || a.score >= 60)) swMvp(s, a);
  },
  turn(s, a) {
    if (!a.mvp && a.score >= 60) swMvp(s, a); // ultime, puis avance de 100 % : elle rejoue aussitôt
    const cb = cbTotal(a);
    if (a.mvp) {
      const f = 1 + 0.15 * Math.min(2, Math.floor(a.score / 60));
      const o = cb > 0 ? { kind: "basic", elation: cb, renforce: true, extra_mult: f } : { kind: "basic", extra_mult: f };
      const base = (m) => (cb > 0 ? NIV80_ELATION * m : a.atk * m);
      const m = PJ(a, "atq-renforcee.mult", nv(a, 2.4, "Normal"));
      // Robustesse (affichage 50, AvatarSkillConfig 150608) : 10 partagés entre les 100 rebonds (Skill11_Shoot_Stance), 10 à chaque ennemi par Butin, 10 au coup final.
      const nEnn = s.enc ? Math.max(1, s.enc.champ.filter((x) => x.alive && !x.intouchable).length) : 3;
      s.hit(a, base(m / 3), "imag", AOE(10 / nEnn), { ...o, reparti: true }); // répartis entre les ennemis présents (mode rencontre)
      for (let i = 0; i < 3; i++) swButin(s, a);
      s.hit(a, base(PJ(a, "atq-renforcee.mult2", nv(a, 1, "Normal")) / 3), "imag", AOE(10), { ...o, attack: false, reparti: true });
      a.renf -= 1;
      if (a.renf <= 0) {
        a.mvp = false;
        a.tourE2 = 0;
        a.score = E(a, 1) ? PJ(a, "e1.valeur", 0.2) * a.score : 0;
      }
      a.lastBasic = true;
      if (a.lcPanUltN > 0) a.lcPanUltN -= 1;
    } else if (s.peutPC()) {
      s.depensePC();
      gainPanache(s, PJ(a, "comp.cumuls", nv(a, 5, "BPSkill")));
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 1.6, "BPSkill")), "imag", AOE(10), { kind: "skill" });
      if (cb > 0) hitEla(s, a, PJ(a, "talent.mult", nv(a, 0.4, "Talent")), "imag", AOE(0), cb);
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "imag", [["boss", 1, 10]], { kind: "basic" });
      if (cb > 0) hitEla(s, a, PJ(a, "talent.mult", nv(a, 0.4, "Talent")), "imag", [["boss", 1, 0]], cb);
      s.gagnePC();
      a.lastBasic = true;
      if (a.lcPanUltN > 0) a.lcPanUltN -= 1;
    }
  },
  elation(s, a, P) {
    const P5 = a.mvp && E(a, 4) ? 5 * P : P; // E4 : Panache comptabilisé ×5 pour Honkai Impact (comicompétence en MVP)
    if (a.mvp) {
      for (let i = 0; i < 6; i++) hitEla(s, a, PJ(a, "comicomp.mult", 0.9), "imag", ALEA(s, 10), P5, { attack: i === 0 }); // texte du jeu : multiplicateur du niveau max 10 (la fiche du jeu donne le niveau 1, moitié moindre)
      a.chance = 1;
    } else {
      swScore(s, a, PJ(a, "comicomp.valeur", 15));
    }
    if (P5 >= 20 && T(a, 2)) swScore(s, a, PJ(a, "a4.valeur", 20)); // trace « Vraie fin débloquée »
    if (P5 >= 40 && T(a, 2)) swScore(s, a, PJ(a, "a4.valeur", 20));
  },
};

/* --- Aventurine • Croisette --- énergie 130. Compétence 240 % sur tous, +4 Panache, +4 Ferveur ;
 * ultime 400 % sur tous, +6 Panache, +8 Ferveur, VIT +30 % 4 tours. Talent : Banger +1 tour ; après
 * l'attaque d'un coéquipier, +1 Ferveur et +1 Panache ; à 10 Ferveur (E1 : 10 / 20 / 30 ; E2 : 40 / 50,
 * limite 50), À la santé d'un bel été (comicompétence à 20 Panache fixes), puis la prochaine du Moment
 * d'Aha devient Au pari d'un bel été (consomme la Ferveur : +10,5 % par point). Sous Banger :
 * compétence +40 %, ultime +72 % de comidégâts sur tous. Comicompétence : 30 % sur tous + 10 × 9 %.
 * Traces : Allégresse +30 % à 140 VIT (+1 % par point, 200) ; avec d'autres persos de l'Allégresse,
 * Allégresse de tous +20 % (lui +80 %) ; seul : coéquipier attaque → +2 Banger, +1 Panache, Aha
 * VIT +25 ; DGT CRIT +48 % ; ATQ normale / compétence / suivi / ultime d'un coéquipier → DGT CRIT de
 * tous +48 % 3 tours et +2 Ferveur (6 fois, remis à zéro par sa compétence). E1 PÉN +24 % ; E4 DÉF
 * ignorée 18 % pour tous 3 tours après sa compétence ; E6 s'égaient +25 %. */
function avwFerveur(s, a, n) {
  const cap = E(a, 2) ? PJ(a, "e2.cumuls", 50) : PJ(a, "talent.cumuls", 30);
  a.ferveur = Math.min(cap, a.ferveur + n);
  let garde = 0;
  const pas = PJ(a, "talent.seuil", 10);
  while (a.ferveur >= a.prochain && garde++ < 6) {
    // le seuil suivant est fixé avant le lancer : avec l'E2 la comicompétence redonne de la Ferveur (pas de récursion)
    if (E(a, 1) && a.prochain + pas <= cap && (E(a, 2) || a.prochain < 3 * pas)) a.prochain += pas;
    else a.prochain = Infinity;
    a.sante = true;
    comiComp(s, a, PJ(a, "talent.panache", 20));
    a.sante = false;
    a.pari = true;
  }
}
function avwUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    s.hit(a, a.atk * PJ(a, "ult.mult", nv(a, 4, "Ultra")), "quantum", AOE(PJ(a, "ult.robustesse", 20)), { kind: "ult" });
    const cb = cbTotal(a);
    if (cb > 0) hitEla(s, a, PJ(a, "talent.mult2", nv(a, 0.72, "Talent")), "quantum", AOE(0), cb);
    gainPanache(s, PJ(a, "ult.cumuls", nv(a, 6, "Ultra")));
    if (!((a.buffs.avwVit || 0) > 0)) changerVit(a, PJ(a, "ult.valeur", 0.3) * a.vitBase);
    a.buffs.avwVit = PJ(a, "ult.duree", 4);
    a.vitUlt = true;
    ahaVit(s);
    avwFerveur(s, a, PJ(a, "ult.ferveur", nv(a, 8, "Ultra")));
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.avw = {
  make: (s, st) => {
    const u = unit("avw", "quantum", st, { energy: 65, ecost: 130, ferveur: 0, sift: 6, prochain: 10, pari: false, nbComi: 0 });
    u.prochain = PJ(u, "talent.seuil", 10);
    if (T(u, 3)) u.cd += PJ(u, "a6.valeur", 0.48); // trace « Orpailleur des souvenirs »
    if (E(u, 1)) u.resPen = (u.resPen || 0) + PJ(u, "e1.valeur", 0.24);
    return u;
  },
  debut(s, a) {
    if (nbElation(s) > 1 && T(a, 2)) s.g.avwEquipe = true; // trace « Délectation des marées »
  },
  ult: avwUlt,
  turn(s, a) {
    if (a.vitUlt && !((a.buffs.avwVit || 0) > 0)) {
      a.vitUlt = false;
      changerVit(a, -PJ(a, "ult.valeur", 0.3) * a.vitBase);
    }
    avwUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 2.4, "BPSkill")), "quantum", AOE(PJ(a, "comp.robustesse", 10)), { kind: "skill" });
      const cb = cbTotal(a);
      if (cb > 0) hitEla(s, a, PJ(a, "talent.mult", nv(a, 0.4, "Talent")), "quantum", AOE(0), cb);
      gainPanache(s, PJ(a, "comp.cumuls", nv(a, 4, "BPSkill")));
      a.sift = PJ(a, "a6.cumuls", 6);
      if (E(a, 4)) for (const x of s.allies) x.buffs.avwDef = PJ(a, "e4.duree", 3);
      avwFerveur(s, a, PJ(a, "comp.ferveur", 4));
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "quantum", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
  },
  elation(s, a, P) {
    const o = { attack: true, kind: nbElation(s) === 1 ? "fua" : "elation" };
    // E6, texte du jeu : après 2 comicompétences, toutes deviennent « Au pari d'un bel été » ; hors Moment d'Aha la Ferveur n'est plus consommée
    a.nbComi = (a.nbComi || 0) + 1;
    const pariE6 = E(a, 6) && a.nbComi > 2;
    const pari = !a.sante && ((s.enAha && a.pari) || pariE6);
    // robustesse : 30 / 60 sur tous (affichage 10 / 20 pour Au pari d'un bel été, AvatarSkillConfig 151320 / 151321) ; énergie +5
    hitEla(s, a, PJ(a, "comicomp.mult", 0.6), "quantum", AOE(pari ? PJ(a, "comicomp.robustesse2", 20) : PJ(a, "comicomp.robustesse", 10)), P, o); // texte du jeu : multiplicateur du niveau max 10 (la fiche du jeu donne le niveau 1, moitié moindre)
    s.gain(a, PJ(a, "comicomp.energie", 5));
    const rob = pari ? 5 : 10 / 3; // robustesse par rebond (Avatar_AventurineW_00_ElationSkill, AvatarSkillConfig 151320 / 151321 : ShowStanceList [10, …] / [15, …])
    for (let i = 0; i < PJ(a, "comicomp.instances", 10); i++) hitEla(s, a, PJ(a, "comicomp.mult2", 0.18), "quantum", ALEA(s, rob), P, { kind: o.kind });
    if (pari) {
      const n = Math.floor(a.ferveur);
      for (let i = 0; i < n; i++) hitEla(s, a, PJ(a, "comicomp.mult3", 0.21), "quantum", ALEA(s, rob), P, { kind: o.kind });
      if (s.enAha) {
        a.ferveur = 0;
        a.prochain = PJ(a, "talent.seuil", 10);
        a.pari = false;
      }
    }
    if (E(a, 2)) avwFerveur(s, a, PJ(a, "e2.valeur", 4)); // E2, texte du jeu : +4 Ferveur après toute comicompétence
  },
};

/* --- Pionnier·ère (Allégresse) --- énergie 160. ATQ normale 100 % ; compétence 60 % sur tous, +20
 * Banger (+2 par comicompétence alliée depuis la dernière) ; sous Banger : +30 % de comidégâts sur
 * tous (Banger le plus élevé des alliés). Ultime : +5 Panache, DGT CRIT +50 % 3 tours à un allié ;
 * s'il a une comicompétence : +10 Banger et il la lance à 20 Panache fixes, sinon il avance de 50 %.
 * Talent : après une attaque, +10 énergie fixes et +3 Panache. Comicompétence : 8 × 10 % + 30 %
 * réparti. Traces : Allégresse +10 % par 200 ATQ au-delà de 1000 (60 %) ; CRIT +15 % ; ultime → +1
 * PC. E1 +2 Banger à la cible de l'ultime par compétence (3) ; E2 Allégresse +12 % 2 tours à la
 * cible ; E4 DGT subis +10 % 2 tours ; E6 DGT CRIT +100 % 3 tours. Ascension : le bonus de DGT CRIT
 * passe à 80 % et va à tous. */
function mcElaUlt(s, a, free = false) {
  if (free || a.energy >= a.ecost) {
    if (!free) a.energy = energieUlt(a);
    gainPanache(s, PJ(a, "ult.cumuls", nv(a, 5, "Ultra")));
    const autres = s.allies.filter((x) => x !== a && x.alive);
    const t = autres.filter((x) => PID_ELATION[x.name]).sort((x, y) => y.atk - x.atk)[0] || sundayTarget(s, a);
    const cdV = PJ(a, "ult.valeur", nv(a, 0.5, "Ultra")) + (innees(s) ? innee(s, "mcelation")[0] : 0);
    for (const x of innees(s) ? s.allies : [t]) if (x) { x.buffs.mcCd = PJ(a, "ult.duree", 3); x.mcCdV = cdV; }
    if (t) {
      if (E(a, 2)) t.buffs.mcE2 = PJ(a, "e2.duree", 2);
      s.cibler(a, [t]);
      if (PID_ELATION[t.name]) {
        gainCB(s, t, PJ(a, "ult.cumuls2", nv(a, 10, "Ultra")) + PJ(a, "e1.valeur", 2) * (a.e1 || 0));
        a.e1 = 0;
        comiComp(s, t, PJ(a, "ult.panache", 20));
      } else fwd(s, t, PJ(a, "ult.avance", 0.5));
    }
    if (T(a, 2)) s.gagnePC(); // trace « Carpe diem »
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.mcelation = {
  make: (s, st) => {
    const u = unit("mcelation", "light", st, { energy: 80, ecost: 160, bonusComp: 0, e1: 0 });
    if (T(u, 2)) u.cr += 0.15; // trace « Carpe diem »
    return u;
  },
  ult: mcElaUlt,
  turn(s, a) {
    mcElaUlt(s, a);
    if (s.peutPC()) {
      s.depensePC();
      // texte du jeu (AvatarSkillConfig 801002) : robustesse 60 sur tous (affichage 20) ; avant : 10
      s.hit(a, a.atk * PJ(a, "comp.mult", nv(a, 0.6, "BPSkill")), "light", AOE(PJ(a, "comp.robustesse", 20)), { kind: "skill" });
      const max = Math.max(0, ...s.allies.map((x) => cbTotal(x)));
      if (cbTotal(a) > 0) hitEla(s, a, PJ(a, "talent.mult", nv(a, 0.3, "Talent")), "light", AOE(0), max);
      gainCB(s, a, PJ(a, "comp.cumuls", nv(a, 20, "BPSkill")) + PJ(a, "a6.valeur", 2) * (a.bonusComp || 0));
      a.bonusComp = 0;
      if (E(a, 1)) a.e1 = Math.min(PJ(a, "e1.cumuls", 3), (a.e1 || 0) + 1);
      s.gain(a, PJ(a, "comp.energie", 30));
      a.lastSkill = true;
    } else {
      s.hit(a, a.atk * PJ(a, "atq.mult", nv(a, 1, "Normal")), "light", [["boss", 1, PJ(a, "atq.robustesse", 10)]], { kind: "basic" });
      s.gagnePC();
      s.gain(a, PJ(a, "atq.energie", 20));
      a.lastBasic = true;
    }
    a.energy += PJ(a, "talent.energie", 10); // talent : 10 énergie fixes après une attaque
    gainPanache(s, PJ(a, "talent.cumuls", nv(a, 3, "Talent")));
  },
  elation(s, a, P) {
    for (let i = 0; i < PJ(a, "comicomp.instances", 8); i++) hitEla(s, a, PJ(a, "comicomp.mult", 0.2), "light", ALEA(s), P, { attack: i === 0 }); // texte du jeu : multiplicateur du niveau max 10 (la fiche du jeu donne le niveau 1, moitié moindre)
    hitEla(s, a, PJ(a, "comicomp.mult2", 0.6), "light", PARTAGE(PJ(a, "comicomp.robustesse", 20)), P, { reparti: true }); // robustesse 60 (affichage 20, AvatarSkillConfig 801020) ; énergie +5
    s.gain(a, PJ(a, "comicomp.energie", 5));
    if (E(a, 4)) s.g.mcVuln = PJ(a, "e4.duree", 2);
    if (E(a, 6)) a.buffs.mcE6 = PJ(a, "e6.duree", 3);
  },
};

/* --- Aiôn ★ Aha --- Souhaissence (8 pour l'ultime, 10 max) au lieu de l'énergie : +1 après ATQ
 * normale, compétence, comicompétence, au début du tour de l'Émanateur, la 1re fois que le Panache
 * atteint 40 (et DGT CRIT de tous +40 % 3 tours). ATQ normale : 50 % de comidégâts. Compétence :
 * Émanateur de l'Allégresse à un allié (Allégresse +20 %), puis ATQ de suivi 50 % de comidégâts
 * sur tous (+20 % du type de l'Émanateur, +1 PC). Ultime : Aha avance de 20 %, Facettes de
 * l'Allégresse 3 tours (Ascension de l'Allégresse de l'équipe ; CRIT +20 %, DÉF ignorée 60 %),
 * 200 % sur tous + 5 × 60 %. Comicompétence (toujours en dernier) : 30 % sur tous puis DGT réels =
 * 20 % des DGT des alliés pendant ce Moment d'Aha. Traces : Allégresse +120 % / 150 % à 125 / 150
 * VIT ; avance de 30 % au début. E1 +5 Souhaissence au début, s'égaient +15 % pour tous ; E4 DGT
 * réels ×1,25 ; E6 Aha avance de 100 % et +100 Panache après le 1er ultime. Panache comptabilisé par
 * ses capacités : le Panache actuel de l'équipe (E4 : + le Banger absolu de ses coéquipiers). */
function aionP(s, a, P = null) {
  return (P ?? s.panache) + (E(a, 4) ? s.allies.filter((x) => x !== a).reduce((t, x) => t + cbTotal(x), 0) : 0);
}
function aionUlt(s, a, free = false) {
  if (free || a.souh >= 8) {
    if (!free) a.souh -= 8;
    if (s.aha) fwd(s, s.aha, PJ(a, "ult.avance", 0.2));
    a.facettes = PJ(a, "ult.duree", 3);
    s.facettes = a.facettes;
    const P = aionP(s, a);
    hitEla(s, a, PJ(a, "ult.mult", nv(a, 2, "Ultra")), "quantum", AOE(20), P, { attack: true, kind: "ult" });
    for (let i = 0; i < 5; i++) hitEla(s, a, PJ(a, "ult.mult2", nv(a, 0.6, "Ultra")), "quantum", [[cibleAlea(s), 1, PJ(a, "ult.robustesse2", 5)]], P, { kind: "ult" }); // robustesse 5 par instance (Avatar_Nihilux_10_Skill03_Phase02 : Stance_One ; AvatarSkillConfig 151103 ShowStanceList [15,60,0]), et non 0
    if (E(a, 6) && !a.e6Fait && s.aha) {
      a.e6Fait = true;
      fwd(s, s.aha, PJ(a, "e6.avance", 1));
      gainPanache(s, PJ(a, "e6.valeur", 100));
    }
    a.soinSouh = false;
    mom(s, a);
    tribbieFua(s, a);
  }
}
KITS.aion = {
  make: (s, st) => {
    const u = unit("aion", "quantum", st, { energy: null, souh: 0, facettes: 0 });
    if (E(u, 1)) u.souh = 5;
    if (T(u, 3)) u.av *= 1 - PJ(u, "a6.avance", 0.3); // trace « Boîte à tout » : avance de 30 % à l'entrée en combat
    return u;
  },
  ult: aionUlt,
  turn(s, a) {
    if (a.facettes > 0) {
      a.facettes -= 1;
      s.facettes = a.facettes;
    }
    aionUlt(s, a);
    const P = aionP(s, a);
    // texte du jeu : chaque compétence (re)désigne l'Émanateur et relance l'ATQ de suivi de 50 % ; possible dès que les PC le permettent
    if (s.peutPC()) {
      s.depensePC();
      const autres = s.allies.filter((x) => x !== a && x.alive);
      const t = autres.filter((x) => PID_ELATION[x.name]).sort((x, y) => y.atk - x.atk)[0] || sundayTarget(s, a);
      if (t) {
        s.g.emanateur = t.name;
        s.cibler(a, [t]);
        if (a.lcPanComp) gainPanache(s, a.lcPanComp); // cône : avant la compétence, 1 fois par tour
      }
      hitEla(s, a, PJ(a, "comp.mult", nv(a, 0.5, "BPSkill")), "quantum", AOE(10), P, { attack: true, kind: "fua" });
      if (t && T(a, 1)) hitEla(s, a, PJ(a, "a2.mult", nv(a, 0.2, "BPSkill")), t.elem, AOE(0), P, { kind: "fua" });
      if (T(a, 1)) s.gagnePC();
      a.souh = Math.min(10, a.souh + 1);
      a.lastSkill = true;
    } else {
      hitEla(s, a, PJ(a, "atq.mult", nv(a, 0.5, "Normal")), "quantum", [["boss", 1, 10]], P, { attack: true, kind: "basic" });
      s.gagnePC();
      a.souh = Math.min(10, a.souh + 1);
      a.lastBasic = true;
    }
  },
  elation(s, a, P0) {
    const P = aionP(s, a, P0);
    hitEla(s, a, PJ(a, "comicomp.mult", 0.6), "quantum", AOE(10), P, { attack: true }); // texte du jeu : multiplicateur du niveau max 10 (la fiche du jeu donne le niveau 1, moitié moindre)
    const reels = PJ(a, "comicomp.valeur", 0.2) * (E(a, 4) ? PJ(a, "e4.valeur", 1.25) : 1) * (s.ahaDegats || 0);
    if (s.enc) { // texte du jeu : répartis également entre tous les ennemis
      const cibles = s.enc.vivants().filter((e) => !e.intouchable);
      for (const e of cibles) s.enc.blesser(e, reels / cibles.length);
    } else s.pool -= reels;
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
const TYPE_DE = { basic: "Normal", skill: "BPSkill", ult: "Ultra", fua: "Talent" };

/** Applique un effet chiffré d'eidolon (kits génériques) à une unité. */
function appliquerEffetStat(x, ef) {
  const v = ef.v;
  if (ef.stat === "spd_pct") changerVit(x, v * (x.vitBase || 100));
  else if (ef.stat === "cr") x.cr += v;
  else if (ef.stat === "cd") x.cd += v;
  else if (ef.stat === "dmg") x.dmg += v;
  else if (ef.stat === "atk_pct") x.atk += v * x.batk;
  else if (ef.stat === "def_ign") x.defIgn = (x.defIgn || 0) + v;
  else if (ef.stat === "res_pen") x.resPen = (x.resPen || 0) + v;
  else if (ef.stat === "energie_depart" && x.energy !== null) x.energy += v;
  else if (ef.stat === "energie_tour") x.energieTour = (x.energieTour || 0) + v;
}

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
    const ty = TYPE_DE[kind];
    const m = nv(a, sk.mult, ty); // niveau de compétence relevé par l'E3 / l'E5
    if (sk.cible === "aoe") s.hit(a, base * m, elem, AOE(rob[1]), { kind });
    else if (sk.cible === "blast") {
      const r = nv(a, sk.adj || sk.mult * 0.5, ty) / m;
      s.hit(a, base * m, elem, [[main, 1, rob[0]], [autres[0], r, rob[1]], [autres[1], r, rob[1]]], { kind });
    } else if (sk.cible === "rebond") {
      for (let i = 0; i < (sk.n || 3); i++) s.hit(a, base * m, elem, [[cibleAlea(s), 1, 5]], { kind, attack: i === 0 });
    } else s.hit(a, base * m, elem, [[main, 1, rob[0]]], { kind });
    return true;
  };
  const soigner = (s, a, so) => {
    const v = statDe(a, so.stat) * nv(a, so.k) + nv(a, so.plat);
    if (so.tous) for (const x of s.equipe()) s.heal(x, v * (1 + a.healB));
    else s.heal(plusBas(s), v * (1 + a.healB));
  };
  const proteger = (s, a, b) => {
    const v = statDe(a, b.stat) * nv(a, b.k) + nv(a, b.plat);
    for (const x of s.allies) x.shield = Math.max(x.shield || 0, v);
  };
  const ult = (s, a, free = false) => {
    const pret = a.ecost ? a.energy >= a.ecost : (a.ultTours || 0) >= 4;
    if (!(free || pret)) return;
    if (!free) {
      a.energy = energieUlt(a);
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
      const u = unit(nomKit, elem, { idJeu: A.id, ...st }, { energy: A.energie ? A.energie / 2 : null, ecost: A.energie || 0, role: A.role, voie: A.voie });
      u.scaleAtk = (A.competence && A.competence.stat ? A.competence.stat : A.basique && A.basique.stat) !== "hp";
      u.tours = 0;
      // Eidolons 1, 2, 4, 6 lues dans les textes (approximation : conditions supposées remplies).
      for (const ef of effetsGeneriques(A.id, u.eid)) {
        if (ef.equipe || ef.stat === "vuln") (s.effetsEquipe ||= []).push(ef);
        else appliquerEffetStat(u, ef);
      }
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
export function simulate(team, buff, P, n = 60, seed0 = 0, limite = 2000) {
  const av = [];
  const sc = [];
  const p1 = [];
  for (let i = 0; i < n; i++) {
    const b = new Battle(team, buff, P, seed0 + i);
    const r = b.run(limite); // limite < 2000 : coupure de la recherche (le combat ne peut plus battre la référence)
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

/* ============================================================================================
 * TECHNIQUES (capacités lancées hors combat avec les points de technique).
 *
 * Règles du jeu reprises ici (textes officiels + règles connues de la communauté) :
 *   - chaque technique coûte 1 point (Phaénon et Himeko • Nova : 2 ; Louve d'argent Niv. 999 : 0) ;
 *     5 points au maximum, +3 si Phaénon ou Himeko • Nova est dans l'équipe ;
 *   - NON CUMULABLES entre elles :
 *       « engage » : une seule attaque lance le combat (celui qui frappe l'ennemi) ;
 *       « dimension » : « Il ne peut exister qu'1 effet de dimension créé par les alliés à la fois » ;
 *       « etat » : un ennemi ne porte qu'un état d'exploration (Hébété, Terrifié, Banni, Aveuglé…) ;
 *   - les techniques de « soutien » (buffs au début du combat suivant) se cumulent toutes.
 * Un membre avec `st.technique === false` n'utilise pas la sienne ; `P.techniques === false`
 * désactive tout, `P.ptsTechnique` fixe le budget, `P.engageur` force le perso qui engage.
 * ============================================================================================ */
const TOUT = (tg = 20) => AOE(tg);
const UN = (s, tg = 20) => [[cibleAlea(s), 1, tg]];
function techDgt(s, u, mult, elem, cibles, o = {}) {
  const st = o.surPV ? u.max : o.surDef ? u.df : u.atk;
  return s.hit(u, st * mult, elem, cibles, { kind: "technique", ...o });
}
/** Buff de stat temporaire (expire après `n` tours de l'unité). */
function techTempo(s, x, t, v, n) {
  s.effetGenerique(x, t, v);
  (x.lcTemp ||= []).push({ t, v, fin: (x.toursJoues || 0) + n });
}
/** Malus ennemi générique : t = def | vuln | vit | atk | dgt ; `n` tours du boss. */
function techMalus(s, t, v, n, elem = null) {
  if (s.enc) { for (const e of s.enc.vivants()) (e.tech ||= []).push({ t, v, n, elem }); return; }
  (s.g.tech ||= []).push({ t, v, n, elem });
}
const techListe = (s) => (s.enc ? (s.malE || s.enc.slot("boss") || {}).tech : s.g.tech) || [];
function techSomme(s, t, elem = null) {
  let v = 0;
  for (const m of techListe(s)) if (m.t === t && m.n > 0 && (!m.elem || m.elem === elem)) v += m.v;
  return v;
}

export const TECHNIQUES = {
  // ——— attaques qui engagent le combat (une seule) ———
  castorice: { g: "engage", prio: 100, deja: true },
  phainon: { g: "engage", prio: 96, cout: 2, f(s, u) {
    for (const x of s.allies) s.gain(x, 25);
    u.fleauxAvant = 2; s.gagnePC(); techDgt(s, u, 2, "phys", TOUT()); } }, // texte : « obtient 2 Fléaux » (pas des Flammes)
  himekonova: { g: "engage", prio: 94, cout: 2, deja: true },
  acheron: { g: "engage", prio: 90, f(s, u) {
    techDgt(s, u, PJ(u, "technique.mult", 2), "light", TOUT(), { ignore_weak: true });
    u.techChemin = true;
    u.chemin = Math.min(3, (u.chemin || 0) + 1); } }, // texte du jeu : +1 Chemin de la réalisation au début de chaque vague (rendu en Rêve flétri après l'ultime)
  feixiao: { g: "engage", prio: 88, f(s, u) {
    techDgt(s, u, PJ(u, "technique.mult", 2) + 1 * 2, "wind", TOUT(), { cr_bonus: 1 }); // 3 ennemis attirés : +100 % par ennemi en plus
    u.stacks = (u.stacks || 0) + 1; } },
  aglaea: { g: "engage", prio: 84, f(s, u) {
    invoquerCostu(s, u); // texte du jeu : la technique invoque la Costumière (ATQ conjointe)
    s.gain(u, PJ(u, "technique.energie", 30)); techDgt(s, u, PJ(u, "technique.mult", 1), "light", TOUT()); s.g.couture = cibleAlea(s); } },
  archer: { g: "engage", prio: 80, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 2), "quantum", TOUT()); u.charges = (u.charges || 0) + 1; } },
  luciole: { g: "engage", prio: 80, f(s, u) {
    for (const c of tousEnnemis(s)) implanter(s, c, "fire", PJ(u, "technique.duree", 2));
    techDgt(s, u, PJ(u, "technique.mult", 2), "fire", TOUT()); } },
  ellen: { g: "engage", prio: 78, f(s, u) { // 151407 [20, 3, 10, 0,5]
    techDgt(s, u, PJ(u, "technique.mult", 0.5), "ice", TOUT()); ellenMorsure(s, u, PJ(u, "technique.cumuls", 3)); s.gain(u, PJ(u, "technique.energie", 10)); } },
  evanescia: { g: "engage", prio: 76, f(s, u) { techDgt(s, u, 1, "phys", TOUT()); gainCB(s, u, 20); } },
  avw: { g: "engage", prio: 76, f(s, u) {
    techDgt(s, u, 1, "quantum", TOUT()); u.ferveur = (u.ferveur || 0) + 2; gainCB(s, u, 20); } },
  rappa: { g: "engage", prio: 74, f(s, u) {
    techDgt(s, u, 0, "imag", TOUT(PJ(u, "technique.robustesse", 30)), { ignore_weak: true, attack: true });
    s.degatsRupture(u, "imag", 60, "boss", PJ(u, "technique.mult", 2));
    for (const c of ["L", "R"]) s.degatsRupture(u, "imag", 60, c, PJ(u, "technique.mult2", 1.8));
    s.gain(u, PJ(u, "technique.energie", 10)); } },
  dhil: { g: "engage", prio: 70, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 1.2), "imag", TOUT()); u.ecailles = Math.min(dhilCapEcailles(u), (u.ecailles || 0) + PJ(u, "technique.cumuls", 1)); } },
  silverwolf: { g: "engage", prio: 66, f(s, u) { techDgt(s, u, 0.8, "quantum", TOUT(), { ignore_weak: true }); } },
  bladem: { g: "engage", prio: 62, f(s, u) { s.g.provoc = { cible: u.name, n: 1 }; u.buffs.techReduc = 2; } },
  blade: { g: "engage", prio: 58, f(s, u) {
    const p = Math.min(u.hp - 1, 0.2 * u.max); s.lose(u, p, true); techDgt(s, u, 0.4, "wind", TOUT(), { surPV: true }); } },
  kafka: { g: "engage", prio: 56, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.5), "light", TOUT()); stupefier(s, u, tousEnnemis(s)); reveAcheron(s, true); } },
  sushang: { g: "engage", prio: 50, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.8), "phys", TOUT()); } },
  xueyi: { g: "engage", prio: 50, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.8), "quantum", TOUT()); } },
  arlan: { g: "engage", prio: 48, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.8), "light", TOUT()); } },
  gallagher: { g: "engage", prio: 48, f(s, u) { s.g.besot = Math.max(s.g.besot || 0, PJ(u, "technique.duree", 2)); techDgt(s, u, PJ(u, "technique.mult", 0.5), "fire", TOUT()); } },
  pela: { g: "engage", prio: 47, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.8), "ice", UN(s)); techMalus(s, "def", PJ(u, "technique.valeur", 0.2), PJ(u, "technique.duree", 2)); } },
  guinaifen: { g: "engage", prio: 46, f(s, u) {
    for (let i = 0; i < 4; i++) { const c = UN(s, 5); techDgt(s, u, PJ(u, "technique.mult", 0.5), "fire", c); s.g.baiser = Math.min(E(u, 6) ? 4 : 3, (s.g.baiser || 0) + (c[0][0] === "boss" ? 1 : 0)); }
    s.g.baiserTours = Math.max(s.g.baiserTours || 0, 3); } },
  serval: { g: "engage", prio: 45, f(s, u) {
    techDgt(s, u, PJ(u, "technique.mult", 0.5), "light", UN(s));
    for (const c of tousEnnemis(s)) s.poserDot(cleDot("choc:serval", c), { src: u, elem: "light", mult: PJ(u, "technique.valeur", 0.5), tours: PJ(u, "technique.duree", 3), cible: c }); } }, // même clé que la compétence (qui l'écrase ensuite)
  hook: { g: "engage", prio: 45, f(s, u) {
    techDgt(s, u, 0.5, "fire", UN(s));
    for (const c of tousEnnemis(s)) s.poserDot(cleDot("brul:hook", c), { src: u, elem: "fire", mult: PJ(u, "technique.mult", 0.5), tours: PJ(u, "technique.duree", 3), cible: c, bonus: E(u, 6) ? PJ(u, "e6.valeur", 0.2) : 0 }); } }, // même clé que la compétence : elle la remplace
  luka: { g: "engage", prio: 44, f(s, u) {
    techDgt(s, u, PJ(u, "technique.mult", 0.5), "phys", [["boss", 1, 20]]);
    s.poserDot("saign:luka", { src: u, elem: "phys", mult: PJ(u, "comp.valeur", nv(u, 3.38, "BPSkill")), tours: PJ(u, "comp.duree", 3), cible: "boss" });
    u.soif = Math.min(4, (u.soif || 0) + 1); } },
  natasha: { g: "engage", prio: 42, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.8), "phys", UN(s)); techMalus(s, "dgt", PJ(u, "technique.valeur", 0.3), PJ(u, "technique.duree", 1)); } },
  asta: { g: "engage", prio: 40, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.5), "fire", TOUT()); } },
  hanya: { g: "engage", prio: 40, f(s, u) { if (s.rand() < 1 / 3) { s.g.fardeau = PJ(u, "comp.cumuls", 2); s.g.fardeauCoups = 0; } } },
  march7p: { g: "engage", prio: 38, f(s, u) { if (s.rand() < PJ(u, "technique.chance", 1 / 3) && !s.g.gel) s.g.gel = { src: u, mult: PJ(u, "technique.mult", 0.5) }; } },
  moze: { g: "engage", prio: 36, f(s, u) { techTempo(s, u, "dmg", PJ(u, "technique.valeur", 0.3), PJ(u, "technique.duree", 2)); } },
  seele: { g: "engage", prio: 36, f(s, u) {
    u.buffs.renf = u.renforce ? 3 : 1;
    // texte du jeu (1110207) : en entrant en combat, 1 instance au multiplicateur de la compétence sur un ennemi aléatoire, coup critique à coup sûr
    if (u.renforce) techDgt(s, u, PJ(u, "technique.mult", nv(u, 3.6, "BPSkill")), "quantum", UN(s, 0), { cr_bonus: 1 });
  } },
  yukong: { g: "engage", prio: 30, f(s, u) { s.g.cordes = PJ(u, "technique.cumuls", 2); } }, // pas de cordesGarde : seule la compétence pose Skill02_FlowerFlag (le cumul n'est pas épargné au 1er tour)
  clara: { g: "engage", prio: 20, f(s, u) { u.aggroLc = (u.aggroLc || 0) + PJ(u, "technique.valeur", 5); u.buffs.claraTech = PJ(u, "technique.duree", 2); u.claraTechAggro = PJ(u, "technique.valeur", 5); } },

  // ——— dimensions (une seule) ———
  gilgamesh: { g: "dimension", prio: 70, f(s, u) { techDgt(s, u, 2, "light", TOUT()); gilInteret(s, u, 3); } },
  aion: { g: "dimension", prio: 68, f(s, u) { if (typeof ahaInstant === "function") ahaInstant(s, PJ(u, "technique.valeur", 20)); } },
  jiaoqiu: { g: "dimension", prio: 64, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 1), "fire", TOUT()); jqCumul(s, u, 1); charbons(s, u); } },
  rmc: { g: "dimension", prio: 60, f(s, u) {
    retarder(s, 0.5, null, true); // texte du jeu : tous les ennemis
    techDgt(s, u, 1, "ice", TOUT(0)); } }, // texte du jeu : pas de robustesse retirée
  hysilens: { g: "dimension", prio: 58, f(s, u) { hysEtats(s, u, tousEnnemis(s), true); hysEtats(s, u, tousEnnemis(s), true); reveAcheron(s, true); } }, // l'état supplémentaire d'E1 ne vaut que pour le talent
  cyrene: { g: "dimension", prio: 56, f(s) { s.g.cyreneZone = Math.max(s.g.cyreneZone || 0, 2); } },
  dahlia: { g: "dimension", prio: 54, f(s) { s.g.dahZone = Math.max(s.g.dahZone || 0, 3); } },
  jingliu: { g: "dimension", prio: 52, f(s, u) { s.gain(u, PJ(u, "technique.energie", 15)); jlSyz(s, u, 1); if (!s.g.gel) s.g.gel = { src: u, mult: PJ(u, "technique.mult", 0.8) }; } },
  welt: { g: "dimension", prio: 48, f(s, u) { emprisonner(s, PJ(u, "technique.avance", 0.2)); } },
  micha: { g: "dimension", prio: 46, f(s, u) { u.frappes = Math.min(12, u.frappes + PJ(u, "technique.cumuls", 2)); } },
  ratio: { g: "dimension", prio: 44, f(s, u) { techMalus(s, "vit", PJ(u, "technique.valeur", 0.15), PJ(u, "technique.duree", 2)); } },
  himeko: { g: "dimension", prio: 42, f(s, u) { techMalus(s, "vuln", PJ(u, "technique.valeur", 0.1), PJ(u, "technique.duree", 2), "fire"); } },
  robin: { g: "dimension", prio: 30, f(s, u) { s.gain(u, 5); } },

  // ——— états d'exploration sur les ennemis (un seul), déclenchés en engageant le combat ———
  sparxie: { g: "etat", prio: 70, f(s, u) { techDgt(s, u, 0.5, "fire", TOUT()); s.gagnePC(2); } },
  argenti: { g: "etat", prio: 66, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.8), "phys", TOUT()); s.gain(u, PJ(u, "technique.energie", 15)); } },
  mydei: { g: "etat", prio: 64, f(s, u) {
    techDgt(s, u, PJ(u, "technique.mult", 0.8), "imag", TOUT(), { surPV: true }); s.g.provoc = { cible: u.name, n: 1 }; u.charge = (u.charge || 0) + PJ(u, "technique.charge", 50); } },
  ashveil: { g: "etat", prio: 62, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 1), "light", TOUT()); u.charges = Math.min(3, (u.charges || 0) + PJ(u, "technique.charges", 1)); } },
  anaxa: { g: "etat", prio: 60, f(s, u, ch) {
    const el = (ch && ch.engageur && ch.engageur.elem) || u.elem;
    for (const c of tousEnnemis(s)) implanter(s, c, el, PJ(u, "technique.duree", 3)); } },
  jade: { g: "etat", prio: 58, f(s, u) { techDgt(s, u, PJ(u, "technique.mult", 0.5), "quantum", TOUT()); u.bien = Math.min(50, (u.bien || 0) + PJ(u, "technique.valeur", 15)); } },
  fugue: { g: "etat", prio: 52, f(s, u) { fwd(s, u, PJ(u, "technique.avance", 0.4)); s.g.fugueDef = Math.max(s.g.fugueDef || 0, PJ(u, "technique.duree", 2)); } },
  danhengpt: { g: "soutien", prio: 40, f(s, u) { dhComp(s, u); } },
  huohuo: { g: "etat", prio: 38, f(s, u) { techMalus(s, "atk", PJ(u, "technique.valeur", 0.25), PJ(u, "technique.duree", 2)); } },
  sampo: { g: "etat", prio: 36, f(s, u) { retarder(s, PJ(u, "technique.avance", 0.25), null, true); } },

  // ——— soutiens : cumulables ———
  robinest: { g: "soutien", prio: 90, deja: true },
  sparkle: { g: "soutien", prio: 88, f(s, u) { s.gagnePC(PJ(u, "technique.pc", 3)); if (u.renforce) s.gain(u, PJ(u, "technique.energie", 20)); } }, // texte du jeu (version renforcée) : +3 PC et +20 d'énergie pour Sparkle
  ruanmei: { g: "soutien", prio: 86, f(s, u) { s.g.rm = 3; s.gain(u, 30); } },
  tribbie: { g: "soutien", prio: 86, f(s) { s.g.numi = 3; } },
  yaoguang: { g: "soutien", prio: 84, f(s, u) { ygZone(s, u, true); gainPanache(s, PJ(u, "comp.cumuls", nv(u, 3, "BPSkill"))); s.gain(u, PJ(u, "comp.energie", 30)); } },
  astrayao: { g: "soutien", prio: 83, f(s, u) { astraComp(s, u); s.gain(u, PJ(u, "comp.energie", 30)); ellenAllie(s, u); } }, // compétence lancée au début du combat, sans PC
  sunday: { g: "soutien", prio: 82, f(s, u) { u.techSun = true; } },
  cerydra: { g: "soutien", prio: 80, f(s, u) { cerComp(s, u, sundayTarget(s, u)); } },
  theherta: { g: "soutien", prio: 78, f(s, u) { techTempo(s, u, "atkPct", PJ(u, "technique.valeur", 0.6), PJ(u, "technique.duree", 2)); } },
  luocha: { g: "soutien", prio: 76, f(s, u) { u.buffs.field = 2; } },
  fuxuan: { g: "soutien", prio: 76, f(s, u) { s.g.matrice = PJ(u, "technique.duree", 2); fxConnaissance(s, u, true); } },
  hyacine: { g: "soutien", prio: 74, f(s, u) {
    for (const x of s.allies) { s.heal(x, PJ(u, "technique.soin", 0.3) * u.max + PJ(u, "technique.soin2", 600)); techTempo(s, x, "hpPct", PJ(u, "technique.valeur", 0.2), PJ(u, "technique.duree", 2)); } } },
  lingsha: { g: "soutien", prio: 72, f(s, u) { lingFuyuan(s, u, PJ(u, "technique.cumuls", 3)); s.g.embrume = Math.max(s.g.embrume || 0, PJ(u, "technique.duree", 2)); } },
  cipher: { g: "soutien", prio: 72, f(s, u) {
    const r0 = u.record || 0; techDgt(s, u, PJ(u, "technique.mult", 1), "quantum", TOUT()); u.record = r0 + (1 + PJ(u, "technique.valeur", 2)) * ((u.record || 0) - r0); } },
  bronya: { g: "soutien", prio: 70, f(s, u) { for (const x of s.allies) techTempo(s, x, "atkPct", PJ(u, "technique.valeur", 0.15), PJ(u, "technique.duree", 2)); } },
  rin: { g: "soutien", prio: 70, f(s, u) { u.pm = (u.pm || 0) + PJ(u, "technique.valeur", 10); } },
  perle: { g: "soutien", prio: 68, f(s, u) { gainCB(s, u, 20); u.deep = Math.max(u.deep || 0, 2); } },
  sw999: { g: "soutien", prio: 68, cout: 0, f(s, u) { swButin(s, u, PJ(u, "technique.valeur", 99)); } }, // texte du jeu : Butin à 99 de Banger absolu
  mcelation: { g: "soutien", prio: 66, f(s) { for (const x of s.allies) techTempo(s, x, "elation", 0.2, 3); } },
  aventurine: { g: "soutien", prio: 64, f(s, u) { for (const x of s.allies) techTempo(s, x, "defPct", PJ(u, "technique.valeur", 0.36), PJ(u, "technique.duree", 3)); } },
  boothill: { g: "soutien", prio: 62, f(s, u) { u.techFaiblesse = true; } },
  jingyuan: { g: "soutien", prio: 62, f(s, u) { if (s.seigneur) seigneurFrappes(s, u, PJ(u, "technique.cumuls", 3)); } }, // +3 frappes (et +30 VIT) pour la première action du Seigneur
  topaz: { g: "soutien", prio: 60, f(s, u) { u.techEnergie = PJ(u, "technique.energie", 60); } },
  tingyun: { g: "soutien", prio: 60, f(s, u) { s.gain(u, PJ(u, "technique.energie", 50)); } },
  march: { g: "soutien", prio: 58, f(s, u, ch) { s.gain(u, PJ(u, "technique.energie", 30)); u.charge = Math.min(3, (u.charge || 0) + ch.autres); } },
  saber: { g: "soutien", prio: 56, f(s, u) { techTempo(s, u, "atkPct", 0.35, 2); saberRes(s, u, 2); } },
  qingque: { g: "soutien", prio: 54, f(s, u) { qqPioche(s, u, PJ(u, "technique.cumuls", 2)); } },
  herta: { g: "soutien", prio: 52, f(s, u) { techTempo(s, u, "atkPct", PJ(u, "technique.valeur", 0.4), PJ(u, "technique.duree", 3)); } },
  danheng: { g: "soutien", prio: 52, f(s, u) { techTempo(s, u, "atkPct", PJ(u, "technique.valeur", 0.4), PJ(u, "technique.duree", 3)); } },
  yanqing: { g: "soutien", prio: 50, f(s, u) { u.buffs.yqTech = PJ(u, "technique.duree", 2); } },
  yunli: { g: "soutien", prio: 50, f(s, u) { u.techDmg = PJ(u, "technique.valeur", 0.8); yunliContre(s, u, cibleAlea(s), true); u.techDmg = 0; } }, // texte du jeu : Sens de l'éradication, DGT +80 %
  mcharmo: { g: "soutien", prio: 48, f(s) { for (const x of s.allies) techTempo(s, x, "brkPct", 0.3, 2); } },
  gepard: { g: "soutien", prio: 46, f(s, u) { for (const x of s.allies) { x.shield = Math.max(x.shield || 0, PJ(u, "technique.valeur", 0.24) * u.df + PJ(u, "technique.valeur2", 150)); x.shGep = PJ(u, "technique.valeur", 0.24) * u.df + PJ(u, "technique.valeur2", 150); x.shFin = (x.toursJoues || 0) + PJ(u, "technique.duree", 2); } } }, // bouclier de la technique : 2 tours
  mcpreserv: { g: "soutien", prio: 44, f(s, u) { u.shield = Math.max(u.shield || 0, 0.3 * u.df + 384); } },
  bailu: { g: "soutien", prio: 40, f(s, u) { for (const x of s.allies) { x.revig = Math.min(PJ(u, "technique.duree", 2), (x.revig || 0) + PJ(u, "technique.duree", 2)); x.revigN = T(u, 2) ? 3 : 2; } } },
  lynx: { g: "soutien", prio: 40, f(s, u) { for (const x of s.allies) lynxHot(s, u, x); } },
  blackswan: { g: "soutien", prio: 40, f(s, u) {
    let p = PJ(u, "technique.chance", 1.5), n = 0;
    while (n < 50 && appliqueSi(s, u, p)) { n += 1; p *= 0.5; }
    if (n) ajoutArcanes(s, n); } },
  nocterna: { g: "soutien", prio: 40, f(s, u) { s.g.nocMemoCd = Math.max(s.g.nocMemoCd || 0, PJ(u, "technique.duree", 2)); } }, // technique : buff de DGT CRIT de la compétence aux mnémesprits (2 tours) ; le Vestige de départ est dans make()
  mcdestru: { g: "soutien", prio: 10, f(s) { for (const x of s.equipe()) s.heal(x, 0.15 * x.max); } },
};

/** Coût en points de technique. */
function coutTech(nom) {
  const t = TECHNIQUES[nom];
  return t && Number.isFinite(t.cout) ? t.cout : 1;
}

/**
 * Choisit les techniques utilisées avant le combat : toutes les cumulables, plus au plus UNE par
 * groupe exclusif (engage / dimension / état), dans la limite des points de technique.
 * Rend { noms: Set, engageur, budget, depense, ecartees: [{nom, raison}] }.
 */
export function choisirTechniques(team, P = {}) {
  const ch = { noms: new Set(), engageur: null, budget: 0, depense: 0, ecartees: [] };
  if (P.techniques === false) return ch;
  const kits = team.map((m) => m.kit);
  ch.budget = Number.isFinite(P.ptsTechnique) ? P.ptsTechnique : 5 + (kits.includes("phainon") || kits.includes("himekonova") ? 3 : 0);
  const cands = team.filter((m) => TECHNIQUES[m.kit] && !(m.st && m.st.technique === false)).map((m) => m.kit);
  for (const m of team) if (m.st && m.st.technique === false) ch.ecartees.push({ nom: m.kit, raison: "désactivée" });
  const ordre = cands.slice().sort((a, b) => {
    if (P.engageur === a) return -1;
    if (P.engageur === b) return 1;
    return (TECHNIQUES[b].prio || 0) - (TECHNIQUES[a].prio || 0);
  });
  const pris = {};
  for (const n of ordre) {
    const t = TECHNIQUES[n];
    if (t.g !== "soutien" && pris[t.g]) { ch.ecartees.push({ nom: n, raison: `non cumulable (${t.g} : ${pris[t.g]})` }); continue; }
    if (ch.depense + coutTech(n) > ch.budget) { ch.ecartees.push({ nom: n, raison: "points de technique insuffisants" }); continue; }
    ch.depense += coutTech(n);
    ch.noms.add(n);
    if (t.g !== "soutien") pris[t.g] = n;
    if (t.g === "engage") ch.engageur = n;
  }
  return ch;
}

/**
 * Techniques qui frappent à l'entrée en combat. Priorités OnEnterBattle des fichiers : −60 pour ces coups (StageAbility_Maze_Kafka, Acheron, Jiaoqiu,
 * PlayerBoy_30_Maze_Damage…), −80 pour les bonus et territoires (Luocha, Tribbie, Welt, Dimanche…), −81 pour les 40 % de PV de Castorice. La plus haute
 * passe d'abord : dans la vidéo du 2026-12-23, le coup du Pionnier (6 172) précède le territoire de Luocha et la Révélation de Tribbie.
 */
const TECH_COUP = new Set("ellen phainon acheron feixiao aglaea archer luciole evanescia avw rappa dhil silverwolf blade kafka sushang xueyi arlan gallagher pela guinaifen serval hook luka natasha asta seele gilgamesh jiaoqiu rmc sparxie argenti mydei ashveil jade cipher".split(" "));
/** Applique les techniques choisies (celles marquées `deja` sont gérées dans le constructeur). */
function appliquerTechniques(s) {
  const ch = s.techChoix;
  if (!ch || !ch.noms.size) return;
  const ctx = { engageur: ch.engageur ? s.get(ch.engageur) : null, autres: Math.max(0, ch.noms.size - (ch.noms.has("march") ? 1 : 0)) };
  const ordre = [...ch.noms].sort((a, b) => {
    const r = (g) => ({ soutien: 0, dimension: 1, etat: 2, engage: 3 })[g];
    return TECH_COUP.has(b) - TECH_COUP.has(a) || r(TECHNIQUES[a].g) - r(TECHNIQUES[b].g);
  });
  for (const n of ordre) {
    const t = TECHNIQUES[n];
    const u = s.get(n);
    if (!u || t.deja || !t.f) continue;
    s.say && s.say(`technique : ${n}`);
    t.f(s, u, ctx);
  }
}

/* ============================================================================================
 * RENCONTRES GÉNÉRIQUES (Mémoire du chaos, Fiction pure, Ombre apocalyptique, Arbitrage d'anomalie,
 * Salle de l'oubli) : vrais ennemis du jeu (PV, ATQ, DÉF par niveau, VIT, RÉS, robustesse,
 * Faiblesses, capacités et séquence d'IA), vagues, renforts, cycles.
 *
 * Les kits visent trois « emplacements » : « boss » (la cible principale), « L » et « R » (ses
 * voisins sur le terrain). En mode rencontre, ces emplacements désignent les ennemis présents :
 * cible principale = l'élite / le boss s'il y en a un (sinon l'ennemi le plus résistant), voisins =
 * les ennemis à côté d'elle. Dégâts, robustesse et Ruptures sont comptés ennemi par ennemi avec
 * les formules du jeu (DÉF selon le niveau, RÉS par élément, 0,9 hors Rupture, effets de Rupture).
 * Limite assumée : les malus d'ennemis posés « sur le boss » par les kits s'appliquent à tous.
 * ============================================================================================ */
const DELAI_RENFORT = 0.3; // Fiction pure : BattleEvent 31001, ParamList[0]
const RANGS_ELITE = new Set(["Elite", "LittleBoss", "BigBoss"]);
/** Turbulence mémorielle : DGT réels par frappe en % des PV max [sbire, élite, boss] (MazeBuff ParamList). */
const TURBULENCE_PCT = { 3030145: [0.12, 0.02, 0.012], 3030146: [0.12, 0.02, 0.012], 3030150: [0.12, 0.02, 0.012], 3030151: [0.15, 0.025, 0.015], defaut: [0.12, 0.02, 0.012] };

/* --- Folie lunaire (Hoolay et Loups-soldats) — textes du jeu + wiki (fandom « Borisin Warhead: Hoolay »,
 * « Status Effect ») : Soif de sang partagée (+1 par attaque de leur camp), Folie lunaire à 6 cumuls
 * (Hoolay VIT +40 %, loups +30 %), compte à rebours à VIT fixe 105 qui la dissipe, Invocation de la meute
 * retardée (AV remise à sa valeur de base). En Folie, Colère : 3 au départ, +1 par attaque de son camp
 * (+1 de plus si c'est Hoolay), −1 par attaque d'un perso ; à 8 → Reflet sanglant de la chasse lupine ;
 * ramenée à 0 par les persos → robustesse −60 et Colère à 4. Hoolay quitte la Folie quand il est en Rupture.
 * Pendant la Folie de Hoolay, les loups en Folie agissent 2 fois par tour (Majesté du seigneur lupin) ;
 * le Dévore-lune en Folie se soigne de 40 % de ses PV max après avoir attaqué. */
function folieVit(e, m) {
  const avant = e.spd;
  e.folieMult = m;
  e.spd = (e.vitBase || e.spd) * m;
  if (e.av > 0 && avant > 0) e.av = (e.av * avant) / e.spd;
}
/** VIT de Hoolay : Folie lunaire (+40 %) et +5 % par loup présent (fuite 2.5 HomDGCat relayée par Dexerto
 * et Game Rant ; le jeu dit seulement « légèrement » — à confirmer en jeu). */
function hoolayVit(s) {
  const f = s.enc.folie;
  if (!f || !f.chef.alive) return;
  const loups = s.enc.champ.filter((x) => x.alive && x !== f.chef && x.capableFolie).length;
  folieVit(f.chef, 1 + (f.chef.folieOn ? f.cfg.vitChef : 0) + (f.cfg.vitParLoup || 0) * loups);
}
function folieDebut(s) {
  const f = s.enc.folie, c = f.cfg;
  for (const x of s.enc.champ) if (x.alive && x.capableFolie && !x.folieOn) { x.folieOn = true; folieVit(x, 1 + (x === f.chef ? c.vitChef : c.vitLoups)); }
  hoolayVit(s);
  f.soif = 0;
  if (f.chef.folieOn) f.colere = c.colereDepart;
  f.compte = { jeton: true, nom: "Compte à rebours de la Folie lunaire", spd: c.vitCompte, av: 10000 / c.vitCompte, actif: () => !!f.compte, agir: () => folieFin(s) };
  s.enc.jetons = s.enc.jetons || [];
  s.enc.jetons.push(f.compte);
  if (f.chef.jetonMeute) f.chef.jetonMeute.av = 10000 / f.chef.jetonMeute.spd; // meute retardée
  s.say("Folie lunaire");
  f.actionImmediate = f.chef.folieOn && f.chef.alive;
}
function folieFin(s) {
  const f = s.enc.folie;
  for (const x of s.enc.champ) if (x.folieOn) { x.folieOn = false; folieVit(x, 1); }
  hoolayVit(s);
  s.enc.jetons = (s.enc.jetons || []).filter((j) => j !== f.compte);
  f.compte = null;
  s.say("Fin de la Folie lunaire");
}
function folieApresAttaque(s, e, CAP) {
  const f = s.enc.folie, c = f.cfg;
  if (!f.chef.alive && !s.enc.champ.some((x) => x.alive && x.capableFolie)) { f.soif = 0; return; }
  if (e.folieOn && e.nom.startsWith(c.soinNom || "\u0000") && e.alive) e.hp = Math.min(e.max, e.hp + e.max * c.soin);
  if (!f.compte) {
    f.soif += 1;
    if (f.soif >= c.seuilSoif) folieDebut(s);
    // Entrée en Folie lunaire : Hoolay agit immédiatement (bannière « Action supplémentaire » sur la vidéo
    // du joueur ; wiki, version (Complete) : « When Hoolay enters the Moon Rage state, he will immediately take action »).
    if (f.actionImmediate && s.allies.some((a) => a.alive)) {
      f.actionImmediate = false;
      iaEnnemi(s, f.chef, CAP);
      folieApresAttaque(s, f.chef, CAP);
    }
    return;
  }
  if (!f.chef.folieOn || !f.chef.alive) return;
  f.colere += e === f.chef ? 2 : 1;
  if (f.colere >= c.seuilColere) {
    f.colere = 0;
    const cap = CAP[c.coupColere];
    if (cap && s.allies.some((a) => a.alive)) attaqueEnnemie(s, f.chef, cap);
  }
}
function folieAttaqueAllie(s, a, kind) {
  const f = s.enc.folie;
  if (!f.compte || !f.chef.folieOn || !f.chef.alive) return;
  const cle = `${s.t}|${a.name}|${kind}`;
  if (f.vue === cle) return;
  f.vue = cle;
  if (f.colere <= 0) return;
  f.colere -= 1;
  if (f.colere === 0) {
    const e = f.chef;
    f.colere = f.cfg.colereRemise;
    if (!e.broken) {
      e.tough = Math.max(0, e.tough - f.cfg.robColere);
      if (e.tough <= 0) s.enc.casser(e, a, (a.owner || a).elem); // élément de l'attaquant (sinon DGT de rupture NaN)
    }
  }
}

/** Turbulence mémorielle : une action du bon type ajoute des frappes (1 fois par action). */
function turbAction(s, a, kind) {
  const tu = s.enc.turb;
  if (!tu.kinds.includes(kind)) return;
  const cle = `${s.t}|${a.name}|${kind}`;
  if (tu.vues.has(cle)) return;
  tu.vues.add(cle);
  tu.n = Math.min(tu.max, tu.n + tu.par);
}

/** Début de cycle (Mémoire du chaos) : frappes de la Turbulence, Tempête purificatrice. */
function benedictionCycle(s) {
  const enc = s.enc;
  if (enc.turb && enc.turb.n > 0) {
    let tot = 0;
    for (let i = 0; i < enc.turb.n; i++) {
      const v = enc.vivants().filter((e) => e.alive && !e.intouchable);
      if (!v.length) break;
      const e = v[Math.floor(s.rand() * v.length)];
      const [pm, pe, pb] = enc.turb.pct;
      const d = e.max * (estBoss(e) ? pb : e.elite ? pe : pm);
      enc.blesser(e, d);
      tot += d;
    }
    s.say(`Turbulence mémorielle : ${enc.turb.n} frappe(s), ${Math.round(tot)} DGT réels`);
  }
  if (enc.tempete) {
    const l = s.allies.filter((x) => x.alive && !x.mem && (x.voie === "Rogue" || x.voie === "Mage"));
    if (l.length) {
      const x = l[Math.floor(s.rand() * l.length)];
      x.buffs.tempete = 1;
      fwd(s, x, 1);
    }
  }
}
const CHAMP_MAX = 5;
/** Étiquette d'IA « BPHealingSkill » (ConfigCharacter/Avatar, AITagList). */
const SOIGNEURS_AUTO = new Set(["march7p", "natasha", "lynx", "luocha", "bailu", "huohuo", "yunli", "lingsha", "gallagher", "hyacine", "mcpreserv"]);
/** Compétences qui ne coûtent aucun point de compétence (AvatarSkillConfig, BPNeed absent ou -1) : 140702 / 140709, 140402 / 140409, 141302, 100802. */
const COMP_GRATUITE = new Set(["castorice", "mydei", "nocterna", "arlan"]);
/**
 * Auto-combat : attaque normale ou compétence ? Le jeu compare la note des deux (ComplexSkillAIPreCheck de chaque Avatar_*_ComplexSkillAI).
 * Ici, les personnages sans étiquette BPSkillPriority (celle-ci donne 99 999 à la compétence) dont les notes ne dépendent que de groupes communs.
 * n / c : poids de la normale / de la compétence ; base (BaseWeight = 100), pv, faible, voisins (cf. cibleAuto), pc (AddNP_Common_BPSkill :
 * 50 / 100 / 200 / 500 à 1 / 2 / 3 / 4 PC) ; min : seuil propre (Bronya, Jiaoqiu, Pela, Pionnier Allégresse).
 */
const CHOIX_AUTO = {
  blackswan: { n: { base: 1 }, c: { base: 0.5, pc: 0.55 } }, // + 20 au plus (DebuffDefenceDownCount) : ne change pas le choix (97,5 < 100 à 1 PC)
  himeko: { n: { base: 0.3, pv: 0.4, faible: 0.3 }, c: { faible: 0.2, voisins: 0.6, pc: 0.2 } },
  serval: { n: { base: 0.3, pv: 0.4, faible: 0.3 }, c: { faible: 0.2, voisins: 0.6, pc: 0.2 } },
  mcdestru: { n: { base: 0.4, pv: 0.3, faible: 0.3 }, c: { pv: 0.1, faible: 0.1, voisins: 0.6, pc: 0.2 } },
  guinaifen: { n: { base: 0.2, pv: 0.5, faible: 0.3 }, c: { base: 0.3, voisins: 0.5, pc: 0.3 } },
  xueyi: { n: { base: 0.3, pv: 0.4, faible: 0.3 }, c: { base: 0.2, pv: 0.1, voisins: 0.5, pc: 0.2 } },
  cipher: { n: { base: 0.5, pv: 0.35 }, c: { pc: 0.2 } },
  topaz: { n: { base: 0.6, pv: 0.4 }, c: { pc: 0.8, faible: 0.2 } },
  herta: { n: { pv: 1 }, c: { base: 0.7, pc: 0.2 } },
  sampo: { n: { base: 0.25, pv: 0.45, faible: 0.3 }, c: { base: 0.5, pv: 0.1, faible: 0.1, pc: 0.3 } },
  bronya: { min: 2 },
  jiaoqiu: { min: 3 },
  mcelation: { min: 2 },
};
const RANG_FORCE = { Minion: 1, MinionLv2: 2, Elite: 3, LittleBoss: 4, BigBoss: 5 }; // rangs de MonsterTemplateConfig, dans l'ordre (GetStrengthLevel)
let encId = 0;

class Ennemi {
  constructor(d, cles) {
    this.id = ++encId;
    this.d = d;
    this.cle = cles;
    this.name = `ennemi${this.id}`;
    this.nom = d.nom;
    this.niv = d.niveau || 80;
    this.max = d.pv;
    this.hp = d.pv;
    this.atq = d.atq;
    this.df = d.def;
    this.spd = d.vit;
    this.vitBase = d.vit;
    this.av = (10000 / this.spd) * (d.delaiInitial || 1);
    this.toughMax = d.robustesse || 0;
    this.tough = this.toughMax;
    this.broken = false;
    this.faibles = new Set(d.faiblesses || []);
    this.res = d.res || {};
    this.resEff = d.resEffets || 0;
    this.elite = RANGS_ELITE.has(d.rang);
    this.alive = true;
    this.iSeq = 0;
    this.buffs = {};
    this.gel = 0;
    this.intrication = 0;
    this.saignementCap = 0;
    this.phase = 1;
    this.phases = 1; // fixé par la Rencontre d'après le PhaseList des capacités
  }
}

class Rencontre {
  /**
   * cfg = { mode, vagues: [[données d'ennemis]], cycles, scoreMode, fiction?, particularites? }
   */
  constructor(s, cfg) {
    this.s = s;
    this.cfg = cfg;
    this.mode = cfg.mode || "chaos";
    this.vagues = cfg.vagues;
    this.iVague = -1;
    this.champ = [];
    this.file = [];
    this.morts = 0;
    this.mortsVague = 0;
    this.points = 0;
    this.pointsVague = [];
    this.finie = false;
    this.cible = null;
    this.vide = { name: "vide", av: 1e9, spd: 1, alive: false, hp: 0, max: 1, buffs: {} };
    // Bénédictions d'étage reconnues dans le texte du jeu (Mémoire du chaos « Loi du plus fort »…).
    const bt = cfg.buffTexte || "";
    const mU = /utilise son ultime, elle obtient (\d+) point\(s\) de Panache/i.exec(bt);
    this.panacheUlt = mU ? Number(mU[1]) : 0;
    const mA = /début de chaque cycle, Aha obtient immédiatement 1 tour supplémentaire, avec un nombre fixe de (\d+)/i.exec(bt);
    this.ahaCycle = mA ? Number(mA[1]) : 0;
    this.lireBenediction(bt, cfg.buffId);
    // Ombre apocalyptique, « Braises destructrices » (MazeBuff 3110017 / 3110018) : à la Rupture du boss à Protection inébranlable,
    // jauges d'ultime remplies (3022) ou Aha obtient un tour supplémentaire de 10 Panache (3021) ; DGT subis majorés.
    this.braises = cfg.mode === "ombre" && /Braises destructrices|Protection inébranlable/.test(bt) ? {
      skill: Number((/DGT de compétence subis par toutes les cibles ennemies de (\d+)\s?%/.exec(bt) || [0, 0])[1]) / 100,
      basic: Number((/DGT d'ATQ normale subis par toutes les cibles ennemies augmentent de (\d+)\s?%/.exec(bt) || [0, 0])[1]) / 100,
      ult: Number((/DGT d'ultime infligés à tous les ennemis de (\d+)\s?%/.exec(bt) || [0, 0])[1]) / 100,
      comi: Number((/comidégâts(?: subis)?(?: par toutes les cibles ennemies)? de (\d+)\s?%/.exec(bt) || [0, 0])[1]) / 100,
      ...effetsBraises(bt),
      ahaTour: /tour supplémentaire/.test(bt) ? Number((/(\d+) points? de Panache/.exec(bt) || [0, 10])[1]) : 0,
    } : null;
    this.cycleVu = 0;
    // Cycles : 1er cycle de 150 VA (Arbitrage d'anomalie : 300 VA, gardés d'une vague à l'autre),
    // puis 100 VA. Mémoire du chaos : un changement de vague remet le cycle en cours à 150 VA
    // (sans changer son numéro) ; pas en Fiction pure (guides icy-veins / HSR Quartz).
    this.nCycle = 1;
    this.finCycle = this.mode === "arbitrage" ? 300 : 150;
    // Bénédiction du Roi (Arbitrage, Échec et mat) choisie avant le combat.
    const roi = cfg.buffRoi || "";
    this.roi = /^Joie suprême/.test(roi) ? "joie" : /^Baiser de fin/.test(roi) ? "baiser" : /^Le Marteau/.test(roi) ? "marteau"
      : /^Nuit d'extase/.test(roi) ? "extase" : /^Serment du navigateur/.test(roi) ? "serment" : /^Place au nettoyage/.test(roi) ? "nettoyage" : /^Esclaffade/.test(roi) ? "esclaffade" : "";
    this.pa = lireParticularites(cfg.particularites || []);
    this.nouvelleVague();
  }

  nouvelleVague() {
    this.iVague += 1;
    if (this.iVague > 0) declencherRegles(this.s, "debutVague", null, apiRegles(this.s));
    if (this.iVague > 0 && this.iVague < this.vagues.length && this.s.g.lcEnergieVague) for (const x of this.s.allies) if (x.alive && !x.mem && x.energy != null) x.energy += this.s.g.lcEnergieVague; // MEquip_23019_Sub2
    this.mortsVague = 0;
    if (this.mode === "chaos" && this.iVague > 0 && this.iVague < this.vagues.length) {
      this.avancerCycles(this.s.t);
      this.finCycle = this.s.t + 150; // nouvelle vague : le cycle en cours repart à 150 VA
      // Salle de l'oubli : « l'AV écoulée est remise à sa valeur initiale au début d'une nouvelle vague »
      // (wiki fandom, Forgotten Hall) → chaque allié repart d'un tour complet. Exceptions documentées :
      // le Moment d'Aha (wiki « Aha Instant ») et le compte à rebours de Khaslana ne sont pas remis à zéro.
      for (const x of [...this.s.allies, ...(this.s.extra || [])]) if (x.alive && !x.parti && x !== this.s.aha && !x.khaslana) x.av = 10000 / x.spd;
    }
    if (this.iVague >= this.vagues.length) {
      this.finie = true;
      return;
    }
    const liste = this.vagues[this.iVague].map((d) => this.creer(d));
    // Vague 1 de Fiction pure : l'Agrégat fictif ne se frappe pas, il perd 5 % par ennemi vaincu. Marqué avant le choix de la cible,
    // sinon il restait la cible principale de toute la vague (coups perdus).
    if (this.mode === "fiction" && this.iVague === 0) for (const e of liste) if (e.elite) e.intouchable = e.horsPlace = true;
    const ach = this.iVague > 0 && this.s.get("acheron");
    if (ach && ach.techChemin) ach.chemin = Math.min(3, (ach.chemin || 0) + 1); // technique : aussi au début des vagues suivantes
    this.file = liste;
    this.champ = [];
    this.remplir(true);
    this.cible = null;
    this.choisirCible();
    // Vague de Fiction pure : l'élite « liée » (Agrégat fictif, élite de vague 2 / 3) donne les points.
    this.lie = this.mode === "fiction" ? this.champ.find((e) => e.elite) || null : null;
    if (this.s.techVagues && this.iVague > 0) this.arrivees();
    if (this.s.techVagues && this.iVague > 0) for (const f of this.s.techVagues) f(); // techniques « au début de chaque vague »
    if (this.cfg.fever && this.feverPret) feverDebut(this.s); // OnWaveMonster : la Ferveur en attente démarre
  }

  /**
   * Nouvel ennemi ; nombre de phases = la plus haute phase de ses capacités (PhaseList du jeu).
   * Passifs reconnus dans les textes de ses capacités (cf. passifsEnnemi).
   */
  creer(d, invocation = false) {
    const e = new Ennemi(d.d || d, d.cle);
    if (invocation) e.invocation = true;
    // Fiction pure : FantasticStory_Wave_Ability_0001 (StageInfiniteWaveConfig.ParamList = [ATQ, PV]) : MFantasticStory_Wave_Ability_0001_Enemy
    // applique AttackAddedRatio = ParamList[0] et HPAddedRatio = ParamList[1] à chaque ennemi sélectionnable de la vague (donc pas à l'Agrégat fictif).
    const vi = this.mode === "fiction" && this.cfg.vaguesInfo && this.cfg.vaguesInfo[Math.max(0, this.iVague)];
    this._kb = (this._kb || 0) + 1;
    const kb = globalThis.KBUF ?? 'tous'; // Retarget ByRandom sans MaxNumber = toutes les cibles, dans un ordre aléatoire (voir buffAleaVague)
    const kbOk = kb !== 'alea' && (kb === 'tous' || ((this._kb * 0.6180339887) % 1) < Number(kb));
    if (vi && vi.pv !== undefined && kbOk && !(this.iVague === 0 && RANGS_ELITE.has(e.d.rang))) {
      e.max *= 1 + vi.pv * (globalThis.KPV ?? 1);
      e.hp = e.max;
      e.atq *= 1 + vi.atq;
    }
    const CAP = this.cfg.capacites || {};
    e.phases = Math.max(1, ...(e.d.competences || []).map((id) => Math.max(1, ...((CAP[id] && CAP[id].phases) || [1]))));
    // Zandar : ses deux « phases » sont des formes (évolutive / argumentative) sur une seule barre de PV,
    // changées par le nombre d'unités générées et d'éliminations (zandarSuite), pas par les PV.
    const axiome = (e.d.competences || []).map((id) => CAP[id]).find((c) => c && c.nom === "Axiome Mythos");
    if (axiome) {
      const logos = (e.d.competences || []).map((id) => CAP[id]).find((c) => c && c.nom === "Logos ALG");
      const p = (n) => { const x = (e.d.competences || []).map((id) => CAP[id]).find((c) => c && c.cle === n); return (x && x.params) || []; };
      const tf = p("PassiveSkill03"), lg = (logos && logos.params) || [];
      e.zandar = { seuil: (axiome.params && axiome.params[0]) || 4, delai: (axiome.params && axiome.params[1]) ?? 0.7, seuilElim: lg[2] || 10, pvPerdus: lg[0] ?? 0.4,
        delais: tf.slice(1, 5).length === 4 ? tf.slice(1, 5) : [0, 0.5, 1, 1.5], parRecharge: tf[0] ?? 0.4, vuln: p("Skill16")[1] ?? 0.5, chatiment: p("Skill12")[0] ?? 0.2,
        gen: 0, elim: 0, formes: 0, recharge: 0, morts: 0, memVus: new Set() };
      e.phases = 1;
      e.phase = 1;
    }
    let bd = this.cfg.boss && this.cfg.boss[e.nom];
    const va = bd && bd.variantes && bd.variantes[e.d.id]; // paramètres propres à une variante (OverrideSkillParams)
    if (va) { bd = { ...bd }; for (const [k, v] of Object.entries(va)) bd[k] = { ...bd[k], ...v }; }
    if (bd) e.bossData = bd; // avant les passifs (ex. Invocation de la meute à VIT fixe)
    passifsEnnemi(this, e, (e.d.competences || []).map((id) => CAP[id]).filter(Boolean));
    if (this.pa) { e.armure = this.pa.armure || 0; e.ecailles = this.pa.ecailles ? this.pa.ecailles.n : 0; }
    if (bd && bd.folie) this.folie = { chef: e, cfg: bd.folie, soif: 0, colere: 0, compte: null };
    if (this.folie && this.folie.cfg.capables.some((n) => e.nom.startsWith(n))) e.capableFolie = true;
    if (bd && bd.reducCumuls) e.reducCumuls = bd.reducCumuls.n;
    if (bd && bd.chevalier && estBoss(e) && !invocation) {
      // Chevalier d'argent de la galanterie vertueuse (Ombre apocalyptique) : état propre (voir chevIA / chevCapacite).
      e.chev = { cfg: bd.chevalier, a: 1, S: 1, protege: false, etat: null, couronnes: 0, t0: 0 };
      this.chevBoss = e;
    }
    if (bd && bd.pvPartages && !this.partage) this.partage = e; // PV partagés avec les autres ennemis
    const co = this.cfg.corruption;
    e.maxOrig = e.max;
    e.toughOrig = e.toughMax;
    if (co && co.regle && !e.invocation) {
      const vise = !co.noms || co.noms.includes(e.nom);
      if (vise) {
        this.nbVises = (this.nbVises || 0) + 1;
        // StageInvasionConfig : drapeaux 1/0 par occurrence d'un même monstre (ex. [1,0] = une sur deux, la 1re corrompue) ;
        // « instances » = liste commune à tous les noms, ou { nom : liste }.
        const inst = co.instances && (Array.isArray(co.instances) ? co.instances : co.instances[e.nom]);
        if (inst && inst.length) {
          this.nbParNom = this.nbParNom || {};
          const k = this.nbParNom[e.nom] = (this.nbParNom[e.nom] || 0) + 1;
          if (inst[(k - 1) % inst.length]) e.vorace = co;
        } else if (!co.unSurDeux || this.nbVises % 2 === 0) e.vorace = co;
      }
    }
    return e;
  }

  /** Invocation d'un ennemi par son nom (niveau le plus proche de celui de l'invocateur). */
  invoquer(nom, par) {
    // D'abord les invocations propres à l'invocateur (SummonIDList du jeu : même niveau, même difficulté,
    // même groupe d'élite) ; sinon, le même nom au niveau le plus proche (stats d'une autre rencontre).
    const propres = (par && par.d && par.d.invocations) || [];
    const k = propres.find((c) => this.cfg.ennemis[c] && this.cfg.ennemis[c].nom.toLowerCase() === nom.toLowerCase());
    if (k) return this.invoquerCle(k, par);
    const idx = this.indexNoms || (this.indexNoms = indexerNoms(this.cfg.ennemis || {}));
    const l = idx.get(nom.toLowerCase());
    if (!l || !l.length) return null;
    const [, cle] = l.reduce((m, x) => (Math.abs(x[0] - par.niv) < Math.abs(m[0] - par.niv) ? x : m));
    const e = this.creer({ d: this.cfg.ennemis[cle], cle }, true);
    e.invocateur = par;
    e.av = 10000 / e.spd;
    if (this.champ.filter((x) => x.alive).length < CHAMP_MAX) this.champ.push(e);
    else return null; // terrain plein : l'invocation échoue
    this.s.say(`${par.nom} invoque ${e.nom}`);
    return e;
  }

  /** Invocation par clé de données (SummonIDList du jeu : même niveau et même groupe que l'invocateur). */
  invoquerCle(cle, par) {
    const d = this.cfg.ennemis && this.cfg.ennemis[cle];
    if (!d) return null;
    if (this.champ.filter((x) => x.alive).length >= CHAMP_MAX) return null; // terrain plein
    const e = this.creer({ d, cle }, true);
    e.invocateur = par;
    e.av = 10000 / e.spd;
    this.champ.push(e);
    this.s.say(`${par.nom} invoque ${e.nom}`);
    return e;
  }

  remplir(debut = false) {
    // L'Agrégat fictif (8003060, non sélectionnable) ne prend pas une des 5 places : StageConfig pose 5 vrais ennemis au départ, dans l'ordre de la
    // liste de la vague privée de l'Agrégat (134 niveaux sur 149 le montrent).
    while (this.champ.filter((x) => !x.horsPlace).length < CHAMP_MAX && this.file.length) {
      const e = this.file.shift();
      e.av = e.chev ? (e.chev.cfg.premiereAction * 10000) / e.spd : (10000 / e.spd) * (e.d.delaiInitial || 1); // Chevalier : SetActionDelay SkillP02[0]
      // Renforts de la Fiction pure : SummonMonster DelayRatio = BattleEvent 31001, ParamList[0] = 0,3 (BattleEventAbility_SummonMonsterInfinite_Insert) :
      // ils entrent à 30 % de leur jauge ; les ennemis du début de vague gardent leur délai initial.
      if (this.mode === "fiction" && !debut && !globalThis.SANS_DELAI_RENFORT) e.av = (10000 / e.spd) * DELAI_RENFORT;
      this.champ.push(e);
      // Renforts : TurnInsertAbility (InfiniteWave_SummonMonster, priorité MonsterSummon) sur OnListenCharacterDie → ils entrent APRÈS la capacité
      // en cours, dont la suite ne les touche pas. Une nouvelle vague arrive de même une fois l'action finie.
      if ((!debut || this.iVague > 0) && !globalThis.SANS_FRAIS) { e.frais = true; this.aFrais = true; }
      if (e.bossData && e.bossData.membres && e.d.invocations) this.membres(e);
      if (e.d.ia === POLLUX_IA) polluxEntree(this, e);
      if (e.d.ia === GUIDE_IA) guideEntree(this, e);
      if (e.d.ia === KAFKA_IA && !globalThis.SANS_MAITRESSE) maitresseEntree(this, e);
      if (e.d.ia === INDULGENCE_IA && !globalThis.SANS_INDULGENCE) glutEntree(this, e);
      if (e.zandar) zandarEntree(this, e);
      if (this.cfg && this.cfg.inebranlable && estBoss(e) && !e.chev) bossOmbre(this, e);
      if (e.d.ia === NIK_IA && !globalThis.SANS_NIKADOR) nikEntree(this, e);
      if (e.d.ia === XUAN_IA && !globalThis.SANS_XUANLU) xuanEntree(this, e);
      if (e.d.ia === IDOLE_IA && this.cfg && this.cfg.inebranlable && !globalThis.SANS_IDOLE) idoleEntree(this, e);
      if (globalThis.KBUF === 'alea') this.buffAleaVague();
    }
  }

  /**
   * Ancienne lecture (1.111.0), gardée pour les tests (globalThis.KBUF = "alea") : un seul ennemi tiré au hasard recevait le bonus.
   * FAUX : FantasticStory_Wave_Ability_0001 fait Retarget AllDarkTeam ByRandom SANS MaxNumber, donc toutes les cibles (ordre aléatoire) ;
   * le jeu écrit MaxNumber = 1 pour n'en tirer qu'une (Trêve des combats, Monster_W2_Argenti_00_Ability_IF) et utilise la même forme sans
   * MaxNumber pour la compétence de Ruan Mei, qui touche toute l'équipe (RuanMei_Skill02_DamageUp). Les renforts sont couverts aussi :
   * BattleEventAbility_SummonMonsterInfinite_Insert est une capacité insérée, et OnListenInsertAbilityFinish repose le bonus sur tous.
   */
  buffAleaVague() {
    const vi = this.mode === 'fiction' && this.cfg.vaguesInfo && this.cfg.vaguesInfo[Math.max(0, this.iVague)];
    if (!vi || vi.pv === undefined) return;
    const cand = this.champ.filter((x) => x.alive && !x.invocation && !x.elite);
    if (!cand.length) return;
    const x = cand[Math.floor(this.s.rand() * cand.length)];
    if (x._buffVague) return;
    x._buffVague = true;
    const f = 1 + vi.pv;
    x.max *= f; x.hp *= f; x.atq *= 1 + vi.atq;
  }

  /**
   * Boss « noyau » (Personnel bananacadémique) : il entre avec ses représentants (SummonIDList du jeu),
   * qui partagent ses PV : les coups sur les membres vont dans la barre commune. Les 5 sont ciblables
   * (confirmé en jeu par le joueur).
   */
  membres(e) {
    const CAP = this.cfg.capacites || {};
    const mb = e.bossData.membres;
    // Ordre de gauche à droite (wiki) : un représentant peut apparaître deux fois (2 Bananassistants).
    let cles = e.d.invocations.slice();
    if (mb.ordre) {
      const parNom = (n) => e.d.invocations.find((c) => this.cfg.ennemis[c] && this.cfg.ennemis[c].nom.includes(n));
      cles = mb.ordre.map(parNom).filter(Boolean);
    }
    if (mb.horsChamp) e.intouchable = true; // le Personnel n'est pas sur le terrain : seuls ses représentants sont ciblables
    for (const cle of cles) {
      const d = this.cfg.ennemis[cle];
      if (!d) continue;
      const m = this.creer({ d, cle }, true);
      m.membre = true;
      m.partageAvec = e;
      m.canal = "cours";
      m.interruption = (d.competences || []).some((id) => CAP[id] && /Canal de cours à l'état Canal de récréation après avoir été attaqué/i.test(CAP[id].texte || ""));
      m.av = (10000 / m.spd) * (d.delaiInitial || 1);
      const av = mb.avance && Object.entries(mb.avance).find(([n]) => m.nom.includes(n));
      if (av) m.av *= 1 - av[1]; // Ôdiapason : action avancée de 60 % au début du combat
      this.champ.push(m);
    }
    if (e.bossData.gala) {
      // Gala de fin d'année : unité de l'ordre d'action (phase 2), même VIT de base que le Personnel.
      e.gala = { spd: e.bossData.gala.vit || e.vitBase, av: Infinity, galaDe: e };
    }
    this.s.say(`${e.nom} : ${cles.length} représentants entrent`);
  }

  vivants() {
    const sous = this.idole ? idoleTerrain(this) : null; // Battle Boost : chacun n'atteint que les ennemis de son terrain
    return this.champ.filter((e) => e.alive && !e.intouchable && !e.frais && (sous === null || !!e.terrain === sous));
  }

  /** La capacité en cours est finie : les ennemis arrivés pendant qu'elle se jouait deviennent des cibles (voir remplir). */
  arrivees() {
    if (this.idole && !this.verrou) idoleSuite(this.s);
    if (!this.aFrais || this.verrou) return; // verrou : compétences « IsSkillInsertable: false » (Souffles d'Aile du néant), rien ne s'insère entre elles
    this.aFrais = false;
    for (const e of this.champ) e.frais = false;
    if (this.s) entrees(this.s);
    if (!this.cible) this.choisirCible();
  }

  choisirCible() {
    if (this.chevBoss && this.chevBoss.alive) { this.cible = chevCible(this, this.chevBoss); return this.cible; }
    const sous = this.idole ? idoleTerrain(this) : null;
    if (this.cible && this.cible.alive && !this.cible.intouchable && (sous === null || !!this.cible.terrain === sous)) return this.cible;
    const v = this.vivants().filter((x) => !x.inselectable);
    v.sort((a, b) => (b.elite - a.elite) || (b.hp - a.hp));
    this.cible = v[0] || null;
    return this.cible;
  }

  /**
   * Cible choisie par l'auto-combat au début du tour d'un allié (Config/ConfigAI/ComplexSkillAIGlobalGroup : poids par personnage dans
   * data/modes/ia.json « _cibles », notes de Global_FactorGroups.json) :
   *  - BasePp_Common_SingleAttack : 100 à 20 % des PV ou moins, puis de 100 à 1 à PV pleins, × 1,25 / 1,1 / 0,9 / 0,7 / 0,5 selon le rang ;
   *  - BasePp_Common_WeakBreak : 50 en Rupture + 50 si faible à l'élément ; AddpP_Common_SelfNeighbour : 100 avec 2 voisins, sinon 10 ;
   *  - BasePp_Common_StrongEnemiyPriority : 100 par rang.
   * Chevalier d'argent : même calcul (sans faiblesse tant que la Protection tient : ClearWeakness) ; seule la provocation du Bouclier passe avant (chevCible).
   */
  cibleAuto(u) {
    const table = this.cfg.ia && this.cfg.ia._cibles;
    if (!table || u.mem || globalThis.SANS_CIBLE_AUTO) return;
    const t = table[u.name];
    if (!t) return;
    const p = (t.comp && this.s.peutPC && this.s.peutPC() ? t.comp : null) || t.normale || t.comp;
    if (!p) return;
    const { mieux } = this.noteCible(u, p);
    if (mieux && this.chevBoss) this.cibleChev = mieux;
    if (mieux) this.cible = mieux;
  }

  /** Meilleure cible et sa note pour des poids donnés (voir cibleAuto). */
  noteCible(u, p) {
    const v = this.vivants();
    let mieux = null, max = -Infinity;
    v.forEach((e, i) => {
      if (e.inselectable) return;
      if (this.glut && this.glut.glut.jeu) { const pr = (x) => (x === this.glut ? -1 : x.priorite || 0); if (v.some((x) => !x.inselectable && pr(x) > pr(e))) return; }
      const rang = RANG_FORCE[e.d.rang] || 2;
      const f = e.max > 0 ? e.hp / e.max : 1;
      const pv = (f <= 0.2 ? 100 : 100 - (99 * (f - 0.2)) / 0.8) * [1, 1.25, 1.1, 0.9, 0.7, 0.5][rang];
      const note = (p.pv || 0) * pv + (p.faible || 0) * ((e.broken ? 50 : 0) + (u.elem && this.s.hasWeak(e, u.elem) && !robProtegee(e) ? 50 : 0))
        + (p.voisins || 0) * (v[i - 1] && v[i + 1] ? 100 : 10) + (p.fort || 0) * 100 * rang;
      if (note > max) { max = note; mieux = e; }
    });
    return { mieux, max };
  }

  /** L'auto-combat préfère-t-il l'attaque normale à la compétence ? (CHOIX_AUTO) */
  prefereNormale(u) {
    const p = CHOIX_AUTO[u.name], pc = this.s.sp;
    if (p.min) return pc < p.min;
    const bp = pc >= 4 ? 500 : [0, 50, 100, 200][Math.max(0, Math.floor(pc))];
    const n = 100 * (p.n.base || 0) + Math.max(0, this.noteCible(u, p.n).max);
    const c = 100 * (p.c.base || 0) + (p.c.pc || 0) * bp + Math.max(0, this.noteCible(u, p.c).max);
    return n > c;
  }

  /** Ennemi d'un emplacement (« boss », « L », « R ») ou ennemi donné directement. */
  slot(k) {
    if (k instanceof Ennemi) return k.alive ? k : null;
    const c = this.choisirCible();
    if (!c) return null;
    if (k === "boss" || c.aTerre) return c; // Asat Pramad à terre : ses trois visages, à PV partagés, sont les trois cibles
    const v = this.vivants();
    const i = v.indexOf(c);
    if (k === "L") return v[i - 1] || null;
    if (k === "R") return v[i + 1] || null;
    return null;
  }

  /** Unités dont les PV comptent : les représentants à PV partagés ne comptent pas (la barre est celle du noyau). */
  comptes() {
    return this.champ.filter((e) => e.alive && !e.partageAvec && !(e.invocateur && (e.invocateur.chev || e.invocateur.nik || e.invocateur.xuan || e.invocateur.idole)) && (!e.intouchable || (e.bossData && e.bossData.membres)));
  }

  pvTotal() {
    const pv = (e) => e.hp + e.max * Math.max(0, e.phases - e.phase);
    return this.comptes().reduce((t, e) => t + pv(e), 0) + this.file.reduce((t, e) => t + pv(e), 0);
  }

  pvMaxTotal() {
    return Math.max(1, this.comptes().reduce((t, e) => t + e.max * e.phases, 0) + this.file.reduce((t, e) => t + e.max * e.phases, 0));
  }

  /** DGT déjà calculés appliqués à un ennemi (ou à la cible principale). */
  degats(k, d) {
    if (!(d > 0)) return;
    const e = this.slot(k) || this.slot("boss");
    if (!e) return;
    this.blesser(e, d);
  }

  blesser(e, d, sansPoints = false, interne = false, ela = false, allie = !interne) {
    if (!e.alive || !(d > 0)) return;
    if (e.intouchable && !interne) return;
    // Changement de phase : le surplus de l'action en cours est perdu (la nouvelle barre arrive après l'action).
    if (e.transition && e.transition === this.cleAction()) return;
    if (this.partage && e !== this.partage && e.nom === this.partage.nom && this.partage.alive) { this.blesser(this.partage, d, sansPoints, interne, ela, allie); return; }
    // PV partagés à 0 : le reste de l'attaque qui a fini la phase est perdu, la phase suivante commence pleine.
    if (e.partageAvec && e.partageAvec.glut && e.partageAvec.glut.phaseCle === `${this.cleAction()}|${this.s.nActions || 0}`) return;
    if (e.partageAvec && e.partageAvec.alive) { this.blesser(e.partageAvec, d, sansPoints, true, ela, allie); return; }
    if (e.bouclierSt > 0) {
      const abs = Math.min(d, e.bouclierSt);
      e.bouclierSt -= abs;
      d -= abs;
      if (!(d > 0)) return;
    }
    const bar = e.bossData && e.bossData.barriere;
    if (bar) {
      if (e.barriereArmee && e.barriereArmee !== this.cleAction()) this.poserBarriere(e);
      if (!e.barriere && !e.barriereFaite && e.hp - d <= e.max * bar.seuil) {
        // Monster_W5_Fallen_00_LockHP : à PV ≤ seuil (PassiveSkill01[1] / PassiveSkill02[0] = 0,7), Skill05 / Skill07 sont insérées
        // (TurnInsertAbility : à la fin de l'action en cours). D'ici là les PV baissent encore, jusqu'au plancher de
        // Monster_W5_Fallen_00_HardLockHP (PassiveSkill01[6] / PassiveSkill02[6] = 0,3).
        const retire = Math.max(0, e.hp - Math.max(e.max * (bar.plancher ?? bar.seuil), e.hp - d));
        e.hp -= retire;
        if (allie && this.s.has("aion")) e.dette = (e.dette || 0) + (DETTE_TAUX * retire) / e.max;
        if (!e.barriereArmee) e.barriereArmee = this.cleAction();
        return;
      }
      if (e.barriere > 0) {
        // Monster_W5_FallenPart_00_SpecialShield (OnBeforeBeingHitAll) : tout ce qui n'est pas un comidégât subit
        // Defender_AllDamageReduce = 0,75 (PassiveSkill01[3] / PassiveSkill02[2]) ; les comidégâts ne sont pas réduits.
        const vs = interne || ela ? d : d * (1 - (bar.reducHorsAllegresse || 0));
        e.barriere -= vs;
        if (e.barriere <= 0) this.dissiperBarriere(e, bar);
        return;
      }
    }
    const avant = e.hp;
    e.dernierCoup = d; // DGT du dernier coup, surplus compris (_FinalDamage)
    if (e.tasse) glutTasseTouchee(this, e);
    if (e.etatVorace) {
      // Engouffrement (GlobalModifier_Common_Gluttony, MCommon_Gluttony_LV1-4 et _Unique, OnHPChange) : un coup de D sur H PV retire en plus
      // min(D × r, H × r / (1 + r)) aux PV, et supprime d'autant les PV max. r = ParamList[2] (1), ou ParamList[3] pour les comidégâts : 1 aux niveaux 1-2,
      // 3 aux niveaux 3-4 (ce 3 était pris à tort pour un nombre maximal de retours). Au coup fatal, retour avec les PV max restants tant que
      // la part supprimée n'atteint pas ParamList[0].
      const reg = e.vorace.regle;
      const r = ela || (this.coupNormal && this.roi === "nettoyage") ? reg.comi ?? 1 : 1;
      const conv = reg.unique && e.max <= reg.seuil * e.maxVorace0 ? 0 : Math.min(d * r, (avant * r) / (1 + r)); // _Unique : LockActive retiré au seuil
      const perte = Math.min(avant, d + conv);
      e.hp = Math.max(0, avant - perte);
      e.max = Math.max(1, e.max - conv - (allie && this.s.has("aion") ? DETTE_TAUX * perte : 0));
      e.hp = Math.min(e.hp, e.max);
      if (e.hp <= 0 && (reg.repetees || reg.unique) && e.max > reg.seuil * e.maxVorace0) {
        e.hp = e.max;
        if (e.glut && e.glut.instant) e.glut.instant.av = 0;
        this.s.say(`${e.nom} : la Voracité le relève (PV max ${Math.round(e.max)})`);
      }
      if (this.mode === "fiction" && e === this.lie && !sansPoints) this.pointsLie(perte / (1 + r));
      if (e.hp <= 0) { this.mort(e); this.exploser(); }
      return;
    }
    if (e.px && e.px.guide && e.px.brise && e.px.brise !== this.cleAction()) guideBrise(this.s, e);
    if (e.px && e.px.barre > 0 && !e.px.horsCoup) { polluxBarre(this, e, d); if (!e.alive || e.transition === this.cleAction()) return; }
    e.hp = Math.max(0, e.hp - d);
    if (e.hp < e.max * 1e-9) e.hp = 0; // reste d'arrondi : 20 × 5 % laissaient 2e-11 PV à l'Agrégat fictif, et la vague 1 attendait un 21e mort
    if (allie && this.s.has("aion")) e.dette = (e.dette || 0) + (DETTE_TAUX * (avant - e.hp)) / e.max; // Dette d'Allégresse (voir DETTE_TAUX)
    if (this.mode === "fiction" && e === this.lie && !sansPoints) this.pointsLie(avant - e.hp);
    if (e.glut) glutPerte(e, avant - e.hp);
    if (e.invocateur && e.invocateur.mde && e.invocateur.alive) this.blesser(e.invocateur, avant - e.hp, false, true, false, allie);
    if (!e.alive) return; // emportée par la mort ou le changement de phase du boss
    if (e.hp <= 0) { this.mort(e); this.exploser(); }
  }

  /** Explosion au coup fatal (EXPLOSIONS) : la liste des unités touchées est figée avant l'arrivée des renforts. */
  preparerExplosion(e) {
    const x = explosionDe(e, this.cfg.capacites);
    if (!x) return;
    const i = this.champ.indexOf(e);
    const cibles = (x.adj ? [this.champ[i - 1], this.champ[i + 1]] : this.champ).filter((c) => c && c !== e && c.alive && !c.partageAvec);
    if (cibles.length) (this.aExploser ||= []).push({ e, x, cibles });
  }

  /** Joue les explosions en attente (TurnInsertAbility sur OnDeathrattle) : elles peuvent en déclencher d'autres. */
  exploser() {
    if (this.explose || !this.aExploser) return;
    this.explose = true; // tué par un ennemi : pas d'énergie pour l'équipe
    while (this.aExploser.length) {
      const { e, x, cibles } = this.aExploser.shift();
      let pose = false; // malus posé par cette explosion
      for (const c of cibles) {
        if (!c.alive || !this.champ.includes(c)) continue;
        if (explosionFrappe(this, e, c, x)) pose = true;
      }
      if (e.invocateur && e.invocateur.essaim) essaimFin(this.s, e.invocateur);
      // Achéron (MAvatar_Acheron_00_PassiveUltra, OnListenInsertAbilityStart sans filtre d'équipe) : une capacité insérée, même
      // ennemie, qui pose un malus sur un ennemi donne 1 Rêve flétri ; l'explosion se joue après l'ultime en cours.
      const ac = pose && this.s.get("acheron");
      if (ac && ac.alive) { if (ac.buffs.ult) ac.reveApres = (ac.reveApres || 0) + 1; else gagneReve(ac, 1); }
    }
    this.explose = false;
  }

  /** Skill05 / Skill07 de Yabuli : pose Monster_W5_FallenPart_00_SpecialShield, bouclier de 0,65 × PV max
   *  (PassiveSkill01[2] / PassiveSkill02[1]), et lève le plancher de PV. */
  poserBarriere(e) {
    e.barriereArmee = null;
    const bar = e.bossData && e.bossData.barriere;
    if (!bar || !e.alive || e.barriereFaite) return;
    e.barriere = e.max * bar.pool;
    e.barriereMax = e.barriere;
    e.barriereFaite = true;
    e.barriereCharge = 0; // ChargeValue (Germes éliminés depuis la dernière action de Déséquilibre homéostasique)
    e.barriereSomme = 0; // ChargeRatioSum (part du bouclier retirée par Déséquilibre homéostasique)
    const ph = e.phase >= 2 ? bar.phase2 || bar : bar;
    const vit = ph.vitDeseq || bar.vitDeseq;
    if (vit) {
      const dq = { jeton: true, nom: "Déséquilibre homéostasique", spd: vit, av: 10000 / vit, actif: () => e.alive && e.barriere > 0, agir: () => this.desequilibre(e, bar) };
      e.deseq = dq;
      this.jetons = this.jetons || [];
      this.jetons.push(dq);
    }
    if (ph.vitPlus && !e.barriereVit) { e.barriereVit = ph.vitPlus * (e.vitBase || e.spd); changerVit(e, e.barriereVit); } // Monster_W5_Fallen_00_SpeedUp
    this.s.say(`${e.nom} : Barrière hémato-encéphalique`);
  }

  /** Déséquilibre homéostasique (BattleEventAbility_Monster_W5_Fallen_00_BrokenEffect) : retire au bouclier
   *  0,65 × PV max × (a + b × ChargeValue) (a, b = PassiveSkill01[8], [7] en phase 1 ; PassiveSkill02[8], [7] en phase 2). */
  desequilibre(e, bar) {
    if (!(e.barriere > 0)) return;
    const ph = e.phase >= 2 ? bar.phase2 || bar : bar;
    const frac = ph.deseqBase + ph.deseqParCharge * (e.barriereCharge || 0); // part du bouclier de départ (SingleBlockRatio)
    const perte = e.barriereMax * frac;
    e.barriereCharge = 0;
    if (perte >= e.barriere) {
      e.barriereSomme += e.barriere / e.barriereMax;
      e.barriere = 0;
      this.dissiperBarriere(e, bar);
    } else {
      e.barriere -= perte;
      e.barriereSomme += frac;
      this.s.say(`${e.nom} : Déséquilibre homéostasique (bouclier −${Math.round(frac * 100)} %)`);
    }
  }

  /** Bouclier dissipé : Rupture, puis « quantité massive de DGT » : 0,35 × (1 − ChargeRatioSum) × PV max (plancher 1 PV). */
  dissiperBarriere(e, bar) {
    e.barriere = 0;
    if (e.deseq) { this.jetons = (this.jetons || []).filter((j) => j !== e.deseq); e.deseq = null; }
    if (bar.rupture && !e.broken) this.casser(e, null, null);
    const ph = e.phase >= 2 ? bar.phase2 || bar : bar;
    const perte = e.max * ph.pertePv * Math.max(0, 1 - (e.barriereSomme || 0));
    e.hp = Math.max(1, e.hp - perte);
    if (ph.retard) e.av += (ph.retard * 10000) / e.spd; // ModifyActionDelay (PassiveSkill02[4])
    if (e.barriereVit) { changerVit(e, -e.barriereVit); e.barriereVit = 0; }
    this.s.say(`${e.nom} : barrière dissipée (−${Math.round(perte)} PV)`);
  }

  /** Fiction pure : points selon les PV retirés à l'ennemi lié (vague 1 : 8 000, vagues 2 / 3 : 16 000). */
  pointsLie(retire) {
    const cap = this.iVague === 0 ? 8000 : 16000;
    const p = (retire / this.lie.max) * cap;
    this.pointsVague[this.iVague] = Math.min(cap, (this.pointsVague[this.iVague] || 0) + p);
  }

  /** Clé de l'action en cours (instant + acteur) : sert à ne pas reporter le surplus sur la phase suivante. */
  /**
   * Bénédictions de la Mémoire du chaos (textes du jeu + ParamList de MazeBuff) :
   * DGT d'un type d'attaque +x % ; DGT CRIT de l'ultime +x % ; Turbulence mémorielle (frappes ajoutées
   * par action d'un type, cumul max, DGT réels au début de chaque cycle sur un ennemi aléatoire,
   * en % des PV max : sbire / élite / boss) ; « Tempête purificatrice » (Chasse / Érudition).
   */
  lireBenediction(bt, id) {
    const p1 = (bt.split("\n")[0] || "").split(/Après/)[0];
    const v = /de (\d+)\s?%/.exec(p1);
    this.bonusType = {};
    if (v && /^Augmente les DGT d'/.test(p1)) {
      const x = Number(v[1]) / 100;
      if (/ATQ normale/.test(p1)) this.bonusType.basic = x;
      if (/d'ultime/.test(p1)) this.bonusType.ult = x;
      if (/ATQ de suivi/.test(p1)) this.bonusType.fua = x;
    }
    this.cdUlt = v && /^Augmente les DGT critiques/.test(p1) && /ultime/.test(p1) ? Number(v[1]) / 100 : 0;
    this.turb = null;
    if (/Turbulence mémorielle/.test(bt)) {
      // « Après qu'un personnage a utilisé… » ou (1038) « Lorsqu'une cible ennemie subit une Rupture… » : +1 frappe, +1 de plus dès le rang élite.
      const apres = (/(?:Après|Lorsqu)[^.]*/.exec(bt) || [""])[0];
      const rupture = /subit une Rupture/.test(apres);
      const kinds = [];
      if (/ATQ normale/.test(apres)) kinds.push("basic");
      if (/ultime/.test(apres)) kinds.push("ult");
      if (/ATQ de suivi/.test(apres)) kinds.push("fua");
      this.turb = {
        kinds, par: Number((/ajoute (\d+) frappe/.exec(apres) || [0, 1])[1]),
        max: Number((/(?:jusqu'à un maximum de|jusqu'à|maximum de) (\d+)/.exec(bt) || [0, 15])[1]),
        pct: TURBULENCE_PCT[id] || TURBULENCE_PCT.defaut, n: 0, vues: new Set(),
        rupture: rupture ? 1 : 0, ruptureElite: rupture ? Number((/élite ou de rang supérieur, ajoute (\d+) frappe/.exec(bt) || [0, 0])[1]) : 0,
      };
    }
    this.tourbillon = /comicompétence Tourbillon euphorique/.test(bt) ? Number((/équivalents à (\d+)\s?%/.exec(bt) || [0, 100])[1]) / 100 : 0;
    this.tempete = /permet à une cible alliée de la Voie de la Chasse ou de l'Érudition/.test(bt) ? Number((/de (\d+)\s?%/.exec(bt) || [0, 80])[1]) / 100 : 0;
  }

  cleAction() {
    const a = this.s.acteur;
    return `${this.s.t}|${a ? a.name : ""}`;
  }

  /**
   * Hache corrodée, « Fracture amère » (MMonster_W2_Valkyrie01_02_SkillP01) : quand un autre ennemi meurt, UNE Hache au hasard (ni en Rupture
   * ni contrôlée) prend son tour aussitôt (SetActionDelay 0) et y utilise Flammes de la vengeance (AIFlag = 2). Aucune autre tant qu'elle n'a pas
   * agi ; Rupture ou contrôle annulent (AbortRevenge). Les morts de la vague précédente ne comptent pas pour la nouvelle vague.
   */
  armerVengeance(mort) {
    if (this.champ.some((x) => x.alive && x.vengeArme)) return;
    const l = this.champ.filter((x) => x.alive && !x.frais && x !== mort && x.vengeance && !x.broken && !(x.gel > 0) && !(x.prison > 0));
    if (!l.length) return;
    const x = l.length > 1 ? this.s.choice(l) : l[0];
    const base = this.cfg.ia && x.d.ia && this.cfg.ia[x.d.ia];
    if (!base) return;
    if (!x.iaEtat) x.iaEtat = creerEtatIA(preparerIA(base));
    x.iaEtat.vars.AIFlag = 2;
    x.vengeArme = true;
    x.av = 0;
  }

  mort(e) {
    const vague0 = this.iVague;
    if (e.glut && e.phase === 2 && !e.etatVorace && !e.vorace) { // Désir primitif dévorant (PassiveSkill01 : [part à supprimer, PV au retour, r, r des comidégâts, PV au retour du boss])
      const p = glutP(this, e, "PassiveSkill01");
      e.vorace = { niveau: "du boss", regle: { unique: true, seuil: 1 - p[0], comi: p[3], pv: p[4], pvBoss: p[4] } };
      e.glut.instant.av = 0;
    }
    if (e.vorace && !e.etatVorace && (e.phase >= e.phases || e.vorace.regle.unique)) {
      // Premier coup fatal d'un ennemi corrompu : il revient avec des PV max ajustés.
      e.etatVorace = true;
      e.maxVorace0 = e.maxOrig * (e.bossData && e.bossData.pvVorace ? e.bossData.pvVorace.v : estBoss(e) ? e.vorace.regle.pvBoss : e.vorace.regle.pv);
      e.max = e.maxVorace0;
      e.hp = e.max;
      this.s.say(`${e.nom} : Corrosion de la Voracité niv. ${e.vorace.niveau} (PV ${Math.round(e.max)})`);
      return;
    }
    if (e.phase < e.phases) {
      // Boss à plusieurs phases : nouvelle barre de PV pleine, robustesse rétablie, sortie de Rupture.
      e.phase += 1;
      e.transition = this.cleAction();
      if (e.gala && e.phase === 2) e.gala.av = 10000 / e.gala.spd;
      // PhaseList[].PhaseMaxHPRatio / PhaseStanceRatio du monstre (tools/extraire_surcharges.py) : multiples des valeurs de la phase 1.
      const rp = e.d.phasesRatio;
      if (rp && !globalThis.SANS_RATIO) { e.max = e.maxOrig * (rp.pv[e.phase - 1] ?? 1); e.toughMax = e.toughOrig * (rp.rob[e.phase - 1] ?? 1); }
      const dette = Math.min(DETTE_PHASE, e.dette || 0);
      e.dette = dette;
      e.hp = e.max * (1 - dette);
      e.barriere = null;
      e.barriereArmee = null;
      e.barriereFaite = false;
      e.broken = false;
      e.tough = e.toughMax;
      e.iSeq = 0;
      // Changement de phase : les malus de la cible sont dissipés (vidéo du joueur, Hoolay 1036 : 12 icônes
      // de malus avant, seules les Arcanes restent après). Arcanes : excédent au-delà de 50 dissipé puis
      // cumuls divisés par 2 (61 → 25 sur la vidéo), comme après un tic.
      for (const [k, d] of Object.entries(this.s.dots)) {
        if (d.ennemi !== e) continue;
        if (d.arc) d.n = Math.max(1, Math.floor(Math.min(50, d.n || 0) / 2));
        else delete this.s.dots[k];
      }
      e.kafkaE1 = 0;
      e.epi = 0;
      if (e.chev) chevPhase(this.s, e);
      if (e.px) polluxPhase(this, e);
      if (e.pam) pamPhase(this, e);
      if (e.mde) maitressePhase(this, e);
      if (e.glut) glutPhase(this, e);
      if (e.nik) nikPhase(this, e);
      if (this.exOmbre && this.exOmbre.boss === e) this.exOmbre.t0 = this.s.t; // OnHPChange à 0 PV : _StartActionDelay
      if (e.d.tueInvocPhase && !e.chev) {
        // ForceKill des invocations sur OnLimboWaitHeal (tools/extraire_morts_phase.py) : ni DGT, ni PC, ni énergie. Murata retire d'abord le Royaume.
        for (const x of this.champ) {
          if (!x.alive || x.invocateur !== e || x.partageAvec) continue;
          x.royaume = 0; x.alive = false; x.hp = 0;
          if (x.devore) finDevoration(this.s, x, null);
          for (const [k, d] of Object.entries(this.s.dots)) if (d.ennemi === x) delete this.s.dots[k];
        }
        this.champ = this.champ.filter((x) => x.alive);
        this.cible = null;
      }
      if (e.xuan) xuanPhase(this, e);
      if (e.idole) idolePhase(this, e);
      if (this.pa && this.pa.ecailles) e.ecailles = this.pa.ecailles.n; // Écailles réinitialisées au changement de phase
      this.s.say(`${e.nom} : phase ${e.phase}`);
      if (this.mode === "arbitrage" && e.phase === 3 && String(e.d.ia || "").startsWith("Monster_W5_AsatPramad_00")) mecanoideCree(this, e);
      return;
    }
    if (this.rejuvenation(e)) return;
    e.alive = false;
    e.hp = 0;
    if (e.invocateur && e.invocateur.chev) chevStatueMorte(this, e);
    if (e.aurora && e.invocateur && e.invocateur.pam && !this.explose) e.invocateur.pam.charges = Math.min(POMMY_MAX, e.invocateur.pam.charges + e.invocateur.bossData.lavage.charges); // Escadron éliminé : frappe renforcée
    this.preparerExplosion(e);
    philosopheMort(this, e);
    panacheMort(this, e);
    effetsMort(this, e);
    if (!e.zandar) zandarElimination(this.s, true);
    // Règle du jeu : le perso qui élimine un ennemi régénère 10 points d'énergie (Avatar_Common_Ability : Local_SPAdd, MDF_AddValue = 10).
    // Fiction pure : BattleEvent 31001, Local_SPAdd_Modify remplace cette valeur par 5 (même modificateur, Stacking « Replace »).
    const tueur = this.s.dernierAttaquant && (this.s.dernierAttaquant.mem ? this.s.dernierAttaquant.owner : this.s.dernierAttaquant);
    if (!this.explose && tueur && this.s.allies.includes(tueur) && tueur.alive) this.s.gain(tueur, this.mode === "fiction" ? 5 : 10);
    if (this.cfg.fever) {
      gainPanache(this.s, 1); // Trêve des combats : 1 Panache par ennemi éliminé (3031223[2], OnListenCharacterDie)
      if (!(this.lie === e)) feverMort(this.s); // 2210 : +5 de valeur de combat (sauf cible liée / ennemis sans score)
    }
    if (this.folie && e.capableFolie && e !== this.folie.chef) { e.alive = false; hoolayVit(this.s); } // un loup de moins
    this.morts += 1;
    this.mortsVague += 1;
    if (this.s.buff === "chaosEnch") this.enchev = Math.min(5, (this.enchev || 0) + 1); // Ombre : Chaos enchevêtré
    if (this.s.buff === "esprit" && !this.explose && tueur && this.s.allies.includes(tueur) && tueur.alive) fwd(this.s, tueur, 0.1); // Ombre : Bataille de l'esprit
    const s = this.s;
    for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === e) delete s.dots[k];
    s.say(`${e.nom} vaincu`);
    const inv = e.invocateur;
    if (inv && inv.alive && inv.mde) maitresseInvocMorte(this, inv, e);
    if (e.tasse && inv && inv.alive) glutTasseMorte(this, e);
    if (inv && inv.nik && inv.alive) nikConquisMort(this, inv, e, tueur);
    if (inv && inv.xuan && inv.alive) xuanMort(this, inv, e, tueur);
    if (inv && inv.alive) {
      if (inv.robParInvocation && !inv.broken && inv.tough > 0) {
        inv.tough = Math.max(0, inv.tough - inv.robParInvocation);
        if (inv.tough <= 0) this.casser(inv, null, null); // Rupture sans élément (pas de DGT de rupture)
      }
      if (inv.reducCumuls > 0 && inv.bossData && inv.bossData.reducCumuls && inv.bossData.reducCumuls.perte === e.nom) {
        inv.reducCumuls -= 1; // Voleur de flammes : 1 cumul de réduction de DGT perdu par Réceptacle éliminé
      }
      const pe = inv.bossData && inv.bossData.peinture;
      if (pe && e.royaume > 0) {
        // Royaume supra-humain qui s'éteint : DGT de feu à Murata (1 % de ses PV max) et +1 PC pour l'équipe.
        s.sp = Math.min(s.spMax || 5, s.sp + pe.pc);
        this.blesser(inv, inv.max * pe.pvMurata, false, true);
        s.say(`Royaume supra-humain éteint : ${inv.nom} −${Math.round(pe.pvMurata * 100)} % PV max, +${pe.pc} PC`);
      }
    }
    if (inv && inv.alive && inv.bossData && inv.bossData.barriere && inv.bossData.barriere.germe && !e.devoreParBoss) {
      // Monster_W5_Witch_00_SpecialPassive (OnBeforeDying, MDF_BossOrder = 0) : le Germe éliminé fait perdre 2 % des PV max à Yabuli
      // (LoseHPByRatio, ConsumeShield : le bouclier d'abord) et ajoute 1 à ChargeValue tant que Déséquilibre homéostasique est sur la frise.
      const bg = inv.bossData.barriere;
      const perte = inv.max * bg.germe;
      if (inv.barriere > 0) {
        inv.barriere -= perte;
        if (inv.barriere <= 0) this.dissiperBarriere(inv, bg);
        else inv.barriereCharge = (inv.barriereCharge || 0) + 1;
      } else this.blesser(inv, perte, true, true);
    }
    if (e.devore) finDevoration(s, e, tueur && s.allies.includes(tueur) ? tueur : null);
    const bu = e.bossData && e.bossData.bulles;
    if (bu && !explosionDe(e, this.cfg.capacites)) {
      // Enfant du vide, « Tel est le destin des bulles » : au coup fatal, DGT aux unités voisines de son camp.
      const i = this.champ.indexOf(e);
      for (const x of [this.champ[i - 1], this.champ[i + 1]]) if (x && x.alive && !x.partageAvec) this.blesser(x, e.max * bu.v, true, true);
    }
    if (this.partage === e) {
      // PV partagés : tous les représentants tombent ensemble.
      for (const x of this.champ) if (x !== e && x.alive && x.nom === e.nom) { x.alive = false; x.hp = 0; this.morts += 1; this.mortsVague += 1; }
      this.partage = null;
    }
    for (const x of this.champ) if (x.partageAvec === e && x.alive) { x.alive = false; x.hp = 0; this.morts += 1; this.mortsVague += 1; }
    // Un boss vaincu emporte ses invocations (Rejetons de Murata, Enfants du vide…).
    if (estBoss(e) || (e.bossData && (e.bossData.peinture || e.bossData.frenesie))) {
      for (const x of this.champ) if (x.invocateur === e && x.alive) { x.alive = false; x.hp = 0; if (x.devore) finDevoration(s, x, null); }
    }
    this.diviser(e);
    if (s.ennemiVaincu) s.ennemiVaincu(s.dernierAttaquant || s.acteur || null);
    if (this.mode === "fiction" && this.lie && e !== this.lie && this.lie.alive) {
      // Vague 1 : l'Agrégat fictif perd 5 % par ennemi vaincu ; vagues 2 / 3 : 3 % des PV max en DGT réels.
      this.blesser(this.lie, this.lie.max * (this.iVague === 0 ? 0.05 : 0.03), false, true);
    }
    if (this.mode === "fiction" && this.lie === e) {
      // L'ennemi lié tombe : la vague se termine (2210 : ForceKill de toute l'équipe sombre + InfiniteWaveAddCurWaveMaxCount −99).
      // Chaque unité retirée meurt réellement : Trêve des combats lui donne 1 Panache (OnListenCharacterDie), sans valeur de combat (MDF_NoScore).
      const partis = this.champ.filter((x) => x.alive);
      for (const x of partis) x.alive = false;
      this.file = [];
      if (this.cfg.fever) for (let i = 0; i < partis.length; i++) gainPanache(this.s, 1);
    } else if (this.mode === "arbitrage" && this.cfg.elitesSeules && e.elite && !this.champ.concat(this.file).some((x) => x.alive && x.elite)) {
      for (const x of this.champ) x.alive = false; // « Sous bonne garde » : les autres tombent avec les élites
      this.file = [];
    }
    this.champ = this.champ.filter((x) => x.alive);
    if (this.iVague === vague0) this.armerVengeance(e);
    if (this.mode === "fiction" && this.file.length === 0 && this.lie && this.lie.alive) {
      // Renforts continus : la liste de la vague recommence.
      this.file = this.vagues[this.iVague].filter((d) => !RANGS_ELITE.has((d.d || d).rang)).map((d) => this.creer(d));
    }
    this.remplir();
    if (this.cible === e) this.cible = null;
    if (!this.champ.some((x) => x.alive) && !this.file.length) this.nouvelleVague();
    else this.choisirCible();
  }

  /**
   * Soldat frappé par le mara, « Réjuvénation » (Monster_W2_Abomi01_00_Revive, OnLimboWaitHeal, ReviveTimes = 1) : au premier coup fatal,
   * capacité insérée après l'action en cours : malus dissipés, PV rendus à 50 % des PV max (params[0]), robustesse rétablie (ResetStance).
   */
  rejuvenation(e) {
    if (e.revenu) return false;
    const CAP = this.cfg.capacites || {};
    const c = (e.d.competences || []).map((id) => CAP[id]).find((x) => x && x.nom === "Réjuvénation");
    if (!c) return false;
    e.revenu = true;
    e.transition = this.cleAction(); // le reste de l'action qui l'a abattu ne le touche plus
    e.hp = e.max * c.params[0];
    e.broken = false;
    e.tough = e.toughMax;
    for (const [k, d] of Object.entries(this.s.dots)) if (d.ennemi === e) delete this.s.dots[k];
    this.s.say(`${e.nom} : Réjuvénation (${Math.round(c.params[0] * 100)} % des PV)`);
    return true;
  }

  /**
   * Ascendante de la joie, « Fission sinistre » (Modifier_Monster_XP_Elite02_03_Deathrattle) : au coup fatal, 2 petits de part et d'autre tant que
   * le camp compte moins de 5 unités (SummonMonsterNum), à 85 % puis 66 % de leurs PV max (InitHP_LV1 / LV2) et 85,7 % puis 57,1 % de leur
   * robustesse, premiers tours à 40 % et 120 % de la jauge (DelayRatio), AIFlag = 7 ; 5 Panache. Omega ne se divise pas.
   */
  diviser(e) {
    const rang = e.rangDivision || 0;
    const cle = e.d.division && e.d.division[0];
    const petits = rang === 0 ? cle : rang === 1 ? e.petitsSuivants : null;
    const CAP = this.cfg.capacites || {};
    const c = petits && (e.d.competences || []).map((id) => CAP[id]).find((x) => x && x.nom === "Fission sinistre");
    const d = c && this.cfg.ennemis && this.cfg.ennemis[petits];
    if (!d) return;
    const [pv1, av1, av2, pv2, av3, av4, panache, rob1, rob2] = c.params;
    const [pv, rob, delais] = rang === 0 ? [pv1, rob1, [av1, av2]] : [pv2, rob2, [av3, av4]];
    for (const [i, delai] of delais.entries()) {
      if (this.champ.filter((x) => x.alive && !x.horsPlace).length >= CHAMP_MAX) break;
      const x = this.creer({ d, cle: petits }, true);
      x.rangDivision = rang + 1;
      if (rang === 0) x.petitsSuivants = e.d.division[1];
      x.iaDepart = { AIFlag: 7 };
      x.hp = x.max * pv;
      x.tough = x.toughMax * rob;
      x.av = (10000 / x.spd) * delai;
      x.frais = true; // capacité insérée : elle attend la fin de l'action en cours
      this.aFrais = true;
      this.champ.splice(this.champ.indexOf(e) + (i ? 0 : 1), 0, x);
      this.s.say(`${e.nom} se divise : ${x.nom}`);
    }
    gainPanache(this.s, panache);
  }

  /** Rupture de faiblesse d'un ennemi : retard de 25 %, DGT de rupture et effet de l'élément. */
  casser(e, par, elem) {
    if (this.folie && e === this.folie.chef && e.folieOn) { e.folieOn = false; hoolayVit(this.s); } // Hoolay quitte la Folie lunaire en Rupture
    const s = this.s;
    const g = e.partageAvec && e.partageAvec.gala;
    if (g && g.av < Infinity) g.av += (e.partageAvec.bossData.gala.retard * 10000) / g.spd; // Gala légèrement retardé
    e.broken = true;
    e.tough = 0;
    if (e.pam) { e.pam.charge = false; e.iSeq = 0; } // AIController_IF, OnBeingBreak : charge et protection retirées, AIFlag = 1
    if (e.aurora) { e.omRetire = false; e.iaDepart = { AIFlag: 1 }; if (e.iaEtat) e.iaEtat.vars.AIFlag = 1; } // BreakListener
    etatsIARupture(e);
    if (e.glut) { if (e.glut.jeu) glutFinJeu(this, e); if (e.glut.charge === 2) { e.glut.charge = 1; if (e.iaEtat) e.iaEtat.vars.AIFlag = 4; } }
    if (e.d.ia === ESSAIM_IA && e.iaEtat) { e.iaEtat.vars.AIFlag = essaimPetits(this, e).length ? 3 : 1; if (e.essaim) e.essaim.pret = false; e.omRetire = false; }
    if (e.renfBras > 0) polluxFinRenfort(e);
    if (e.px && e.px.guide) guideRupture(s, e);
    else if (e.partageAvec && e.partageAvec.px && e.partageAvec.px.guide) guideBrasRupture(s, e);
    if (e.px && !e.px.guide) { e.px.seule = e.px.pret; if (polluxVar(e, "AIFlag") === 7) polluxVar(e, "AIFlag", 0); }
    if (e.devore) finDevoration(s, e, par); // Régurgitation sacrée : Dévoration dissipée par la Rupture
    if (e.tourbillon > 0) { e.tourbillon = 0; e.chargeVortex = false; } // Tourbillon : tous les cumuls perdus en Rupture
    if (e.armure > 0) e.armure -= 1; // Armure tenace : 1 cumul perdu à chaque robustesse à 0
    e.perfection = 0;
    const be = 1 + (par ? par.brk || 0 : 0);
    e.av += (0.25 * 10000) / e.spd;
    if (par) {
      const k = this.cleDe(e);
      s.degatsRupture(par, elem, e.toughMax, k, 1);
      const L = NIV80;
      const toughM = 0.5 + e.toughMax / 40;
      const etatPose = etatRupturePose(s, par, e, elem, k);
      if (etatPose && s.acteur) reveAcheron(s); // l'effet de Rupture est un statut « Debuff » (même écoute)
      switch (etatPose ? elem : null) {
        case "phys": {
          const cap = 2 * L * toughM;
          const v = Math.min(cap, e.max * (e.elite ? 0.07 : 0.16));
          s.poserDot(`rupt:phys:${e.id}`, { src: par, elem: "phys", mult: () => v * be / Math.max(1, par.atk), tours: 2, cible: k, ennemi: e, rupture: true });
          break;
        }
        case "fire": s.poserDot(`rupt:fire:${e.id}`, { src: par, elem: "fire", mult: () => L * be / Math.max(1, par.atk), tours: 2, cible: k, ennemi: e, rupture: true }); break;
        case "light": s.poserDot(`rupt:light:${e.id}`, { src: par, elem: "light", mult: () => 2 * L * be / Math.max(1, par.atk), tours: 2, cible: k, ennemi: e, rupture: true }); break;
        case "wind": s.poserDot(`rupt:wind:${e.id}`, { src: par, elem: "wind", mult: () => (e.elite ? 3 : 1) * L * be / Math.max(1, par.atk), tours: 2, cible: k, ennemi: e, rupture: true }); break;
        case "ice": e.gel = 1; e.gelDgt = { src: par, v: L * be }; break;
        case "quantum": e.av += (0.2 * be * 10000) / e.spd; e.intrication = { src: par, n: 1, v: 0.6 * L * be * toughM }; break;
        case "imag": e.av += (0.3 * be * 10000) / e.spd; if (!e.prison) { e.prison = 1; changerVit(e, -0.1 * e.vitBase); } break;
        default: break;
      }
    }
    s.say(`Rupture : ${e.nom} (${elem})`);
    if (e.chev) chevRupture(s, e);
    nikRupture(s, e, par);
    if (e.ruptureSpeciale) {
      // Action retardée davantage et DGT à soi-même (Juge de l'Oubli).
      e.av += (e.ruptureSpeciale.retard * 10000) / e.spd;
      if (e.ruptureSpeciale.pvMax > 0) this.blesser(e, e.max * e.ruptureSpeciale.pvMax, false, true);
    }
    if (e.invocateur && e.invocateur.mde) { e.av += (e.invocateur.mde.retard * 10000) / e.spd; e.omRetire = true; }
    if (this.exOmbre && this.exOmbre.boss === e && this.exOmbre.retard) e.av = Math.max(e.av, (this.exOmbre.retard * 10000) / e.spd);
    if (e.xuan) xuanRupture(this, e);
    if (e.idole) { e.idole.verrou = false; for (const x of e.idole.ports) { x.broken = true; x.tough = 0; x.av += 150; } } // MinionsSuperArmorBreak : ModifyActionDelay +15
    if (e.feuille) e.feuille = null; // MMonster_W2_Xuanlu_02_Break : contre retiré, AIFlag = 1
    if (s.surRupture) s.surRupture(par, e);
    if (this.turb && this.turb.rupture) this.turb.n = Math.min(this.turb.max, this.turb.n + this.turb.rupture + (/Elite|Boss/.test(e.d.rang || "") ? this.turb.ruptureElite : 0));
    if (this.cfg.inebranlable && estBoss(e)) {
      // Braises destructrices : Rupture d'un ennemi avec Protection inébranlable → jauges d'ultime remplies (voir remplirJauges).
      const br = this.braises;
      if (br) braisesRupture(s, br);
      else remplirJauges(s);
      if (br && br.ahaTour && s.aha) { const ac = s.acteur; s.acteur = s.aha; ahaInstant(s, br.ahaTour); s.acteur = ac; }
    }
  }

  cleDe(e) {
    for (const k of ["boss", "L", "R"]) if (this.slot(k) === e) return k;
    return e;
  }

  /** Cycle en cours (1er cycle = 150 AV, puis 100 AV). */
  cycle(t = this.s.t) {
    let n = this.nCycle;
    let f = this.finCycle;
    while (t > f) { n += 1; f += 100; }
    return n;
  }

  /** Fait avancer le compteur de cycles jusqu'à l'instant t. */
  avancerCycles(t) {
    while (t > this.finCycle) { this.nCycle += 1; this.finCycle += 100; }
  }

  /** Instant où la limite de cycles du mode est atteinte (fin du dernier cycle autorisé). */
  limite(max) {
    return this.finCycle + 100 * (max - this.nCycle);
  }
}

/**
 * Malus posés sur les ennemis en rencontre : chacun est porté par l'ennemi visé, avec sa durée décomptée à la fin des tours de CET ennemi
 * (LifeStepMoment par défaut), et les renforts arrivent sans. Le reste du moteur continue d'écrire et de lire s.g[clé] : l'écriture pose le
 * malus sur la portée de la capacité (PORTEE_MALUS, textes du jeu), la lecture donne celui de l'ennemi en cours de calcul (s.malE) ou, sans
 * ennemi désigné, le plus long présent sur le terrain.
 */
const MALUS_ENNEMI = ["swDef", "bugAtk", "bugDef", "bugVit", "swTous", "swRes", "fletri", "dahVuln", "anaxaDef", "rappaBrk", "murmure", "foxVuln", "mcVuln", "lent", "prison", "apesanteur", "weltVuln", "fugueDef", "pela", "jq", "jqN", "besot", "fouetAtk", "nerfs", "hysVuln", "michaDef", "guinaiE1", "bsDef", "lukaVuln", "luoE6", "avE2", "embrume", "ratioMalus", "baiserTours", "baiser", "pelaE4", "bulleVide"];
/** Absent d'ici : tous les ennemis présents. « cible » : la cible principale ; « touches » : les ennemis touchés par la dernière attaque. */
const PORTEE_MALUS = { bugAtk: "cible", bugDef: "cible", bugVit: "cible", swTous: "cible", swRes: "cible", lent: "cible", nerfs: "cible", fouetAtk: "cible", lukaVuln: "cible", ratioMalus: "cible", guinaiE1: "cible", baiser: "cible", baiserTours: "cible", pelaE4: "cible", avE2: "touches", bsDef: "touches", fugueDef: "touches", michaDef: "touches", anaxaDef: "touches", rappaBrk: "touches" };
const MALUS_CUMULS = { jqN: "jq", baiser: "baiserTours" }; // nombre de cumuls : perdu avec la durée qui le porte
const MALUS_VIT = { lent: (s) => s.g.lentV ?? 0.1, bugVit: (s) => PJ(s.get("silverwolf"), "talent.valeur3", 0.06) };
const malusVaut = (v) => (v && typeof v === "object" ? v.tours : v) || 0;
function malusPorteurs(s, k) {
  const v = s.enc.vivants();
  if (s.malE) return [s.malE];
  if (PORTEE_MALUS[k] === "cible") { const e = s.enc.slot("boss"); return e ? [e] : []; }
  if (PORTEE_MALUS[k] === "touches" && s.touches) return v.filter((e) => s.touches.has(e));
  return v;
}
function malusPoser(s, e, k, v) {
  const m = (e.malus ||= {});
  if (s.tourDe === e) (e.malusNeufs ||= new Set()).add(k); // posé pendant son propre tour : pas décompté à la fin de celui-ci
  if (malusVaut(v) > 0) m[k] = v && typeof v === "object" ? { ...v } : v; else delete m[k];
  if (!MALUS_VIT[k]) return;
  const f = malusVaut(v) > 0 ? MALUS_VIT[k](s) : 0;
  const av = (e.malusVit ||= {});
  if (f !== (av[k] || 0)) { changerVit(e, ((av[k] || 0) - f) * e.vitBase); av[k] = f; }
}
function installerMalus(s) {
  for (const k of MALUS_ENNEMI) {
    const v0 = s.g[k];
    Object.defineProperty(s.g, k, {
      configurable: true, enumerable: true,
      get: () => {
        if (s.malE) return (s.malE.malus && s.malE.malus[k]) || 0;
        let best = 0;
        for (const e of s.enc.champ) if (e.alive && e.malus && malusVaut(e.malus[k]) > malusVaut(best)) best = e.malus[k];
        return best;
      },
      set: (v) => { for (const e of malusPorteurs(s, k)) malusPoser(s, e, k, v); },
    });
    if (malusVaut(v0) > 0) s.g[k] = v0;
  }
}
/** Lecture ou écriture des malus d'un seul ennemi. */
function avecMalusDe(s, e, f) {
  const av = s.malE;
  s.malE = e;
  try { return f(); } finally { s.malE = av; }
}
/** Malus décomptés au DÉBUT du tour de l'ennemi, après ses DoT (LifeStepMoment ModifierPhase1End : Jiaoqiu Debuff_Flavor, Pela SkillRank04 et MazeSkill). */
const MALUS_DEBUT = new Set(["jq", "pelaE4"]);
/** Un tour de moins aux malus de l'ennemi : au début de son tour pour MALUS_DEBUT et la technique de Pela, à la fin pour les autres. */
function malusTour(s, e, debut = false) {
  const neufs = debut ? null : e.malusNeufs;
  if (!debut) e.malusNeufs = null;
  if (debut && e.aurora && e.aurora.faible > 0) { if (e.aurora.faible === 1) auroraFinFaible(e); else e.aurora.faible -= 1; } // Découragement : ModifierPhase1End
  if (e.tech) for (const m of e.tech) if (debut === (m.t === "def")) m.n -= 1;
  if (!e.malus) return;
  for (const k of Object.keys(e.malus)) {
    if (MALUS_CUMULS[k] || debut !== MALUS_DEBUT.has(k) || (neufs && neufs.has(k))) continue;
    const v = e.malus[k];
    malusPoser(s, e, k, typeof v === "object" ? { ...v, tours: v.tours - 1 } : v - 1);
  }
  for (const [c, d] of Object.entries(MALUS_CUMULS)) if (!(e.malus[d] > 0)) delete e.malus[c];
}
/** Part des dégâts d'un coup qui dépend des malus de l'ennemi touché (mêmes valeurs que hit0 pour le boss seul). */
function malusCoup(s, e, x) {
  if (!e.malus && !e.tech) return x;
  return avecMalusDe(s, e, () => {
    const g = s.g;
    let ign = 0, vuln = 0, pen = 0, dmg = 0, cd = 0;
    if (g.nerfs > 0) cd += PJ(s.get("aventurine"), "ult.valeur", nv(s.get("aventurine"), 0.15, "Ultra"));
    if (g.jq > 0 && E(s.get("jiaoqiu"), 1)) dmg += PJ(s.get("jiaoqiu"), "e1.valeur", 0.4);
    if (g.hysVuln > 0) vuln += PJ(s.get("hysilens"), "comp.valeur", nv(s.get("hysilens"), 0.2, "BPSkill"));
    if (g.lukaVuln > 0) vuln += PJ(s.get("luka"), "ult.valeur", nv(s.get("luka"), 0.2, "Ultra"));
    if (g.weltVuln > 0) vuln += 0.12;
    if (g.dahVuln > 0) vuln += PJ(s.get("dahlia"), "e4.valeur", 0.12);
    if (g.baiser > 0 && g.baiserTours > 0) vuln += PJ(s.get("guinaifen"), "talent.valeur", nv(s.get("guinaifen"), 0.07, "Talent")) * g.baiser;
    if (g.murmure > 0) vuln += 0.16;
    if (g.mcVuln > 0) vuln += 0.1;
    if (g.foxVuln > 0) vuln += PJ(s.get("evanescia"), "a4.valeur", 0.12);
    vuln += s.vulnJiaoqiu();
    if (g.fugueDef > 0) ign += PJ(s.get("fugue"), "comp.valeur2", nv(s.get("fugue"), 0.18, "BPSkill"));
    if (g.michaDef > 0) ign += PJ(s.get("micha"), "e2.valeur", 0.16);
    if (g.pela > 0) ign += PJ(s.get("pela"), "ult.valeur", nv(s.get("pela"), 0.4, "Ultra"));
    if (g.bsDef > 0) ign += PJ(s.get("blackswan"), "comp.valeur", nv(s.get("blackswan"), 0.208, "BPSkill"));
    if (g.apesanteur > 0) ign += 0.4;
    if (g.swDef > 0) ign += PJ(s.get("silverwolf"), "ult.valeur", nv(s.get("silverwolf"), 0.45, "Ultra"));
    if (g.bugDef > 0) ign += PJ(s.get("silverwolf"), "talent.valeur2", s.get("silverwolf")?.renforce === false ? 0.08 : 0.12);
    if (g.fletri > 0) ign += PJ(s.get("dahlia"), "ult.valeur", nv(s.get("dahlia"), 0.18, "Ultra"));
    if (g.anaxaDef > 0) ign += PJ(s.get("anaxa"), "e1.valeur", 0.16);
    if (e.tech) { ign += techSomme(s, "def"); vuln += techSomme(s, "vuln", x.elem); }
    if (g.luoE6 > 0) pen += 0.2;
    if (g.avE2 > 0) pen += PJ(s.get("aventurine"), "e2.valeur", 0.12);
    if (g.swTous > 0) pen += g.swTousV || 0.13;
    if (g.swRes && g.swRes.elem === x.elem) pen += 0.2;
    if (g.jq > 0 && E(s.get("jiaoqiu"), 6)) pen += 0.03 * (g.jqN || 0);
    if (g.pelaE4 > 0 && x.elem === "ice") pen += PJ(s.get("pela"), "e4.valeur", 0.12);
    return { ...x, ign: x.ign + ign, vuln: x.vuln + vuln, pen: x.pen + pen, dmg: x.ela ? x.dmg : x.dmg + dmg, crit: x.crit > 1 ? x.crit + cd : x.crit };
  });
}

/** Branche la rencontre sur une instance de Battle (emplacements, PV, robustesse…). */
function installerRencontre(s, cfg) {
  const enc = new Rencontre(s, cfg);
  s.enc = enc;
  s.buff = cfg.buff || cfg.buffOmbre || null;
  installerMalus(s);
  const def = (k, get, set) => Object.defineProperty(s, k, { get, set: set || (() => {}), configurable: true, enumerable: true });
  def("pool", () => enc.pvTotal(), (v) => { const d = enc.pvTotal() - v; if (d > 0) enc.degats("boss", d); });
  def("H", () => enc.pvMaxTotal());
  def("broken", () => !!(enc.slot("boss") && enc.slot("boss").broken), (v) => { const c = enc.slot("boss"); if (c) c.broken = !!v; });
  def("tough", () => (enc.slot("boss") ? enc.slot("boss").tough : 0), (v) => { const c = enc.slot("boss"); if (c && !c.broken) c.tough = v; });
  def("boss", () => enc.slot("boss") || enc.vide);
  def("armu", () => enc.slot("L") || enc.slot("R") || enc.vide);
  def("frag", () => false);
  def("bubble", () => 0);
  const bras = (k) => ({ get br() { return !enc.slot(k); }, set br(v) {}, get t() { const e = enc.slot(k); return e ? e.tough : 0; }, set t(v) { const e = enc.slot(k); if (e && !e.broken) e.tough = v; } });
  s.arms = { L: bras("L"), R: bras("R") };
  s.fracPV = () => { let c = enc.slot("boss"); if (c && c.partageAvec) c = c.partageAvec; return c ? c.hp / c.max : 0; };
  s.check = () => {};
  s.dette = () => 0;
  // DoT par ennemi : les kits écrivent « choc:boss », « hys:vent:L »… ; la clé est ramenée à
  // l'ennemi qui occupe l'emplacement (« choc#12 »), pour la pose comme pour la lecture, sinon
  // un kit ne retrouve jamais le DoT qu'il a posé (états de Hysilens, cumuls de Faille du vent).
  const traduire = (k) => {
    if (typeof k !== "string") return k;
    const c = k.charCodeAt(k.length - 1); // ‹s› de boss, ‹L›, ‹R› : sinon pas de regex (chemin chaud)
    if (c !== 115 && c !== 76 && c !== 82) return k;
    const m = /^(.*):(boss|L|R)$/.exec(k);
    if (!m) return k;
    const e = enc.slot(m[2]);
    return `${m[1]}#${e ? e.id : "-"}`;
  };
  const brut = s.dots;
  s.dotsBrut = brut; // lecture directe (sans Proxy) pour les boucles chaudes
  s.dots = new Proxy(brut, {
    get: (t, k) => t[traduire(k)],
    set: (t, k, v) => { t[traduire(k)] = v; return true; },
    deleteProperty: (t, k) => { delete t[traduire(k)]; return true; },
    has: (t, k) => traduire(k) in t,
  });
  const poser = s.poserDot.bind(s);
  s.poserDot = (cle, d) => {
    if (!d.ennemi) d.ennemi = enc.slot(d.cible || "boss");
    if (!d.ennemi) return;
    if (cle.includes("#")) { poser(cle, d); return; }
    const m = /^(.*):(boss|L|R)$/.exec(cle);
    poser(`${m ? m[1] : cle}#${d.ennemi.id}`, d);
  };
  return enc;
}

/** DGT d'une frappe sur un ennemi de la rencontre (formules du jeu). */
/** Mesure (tools/mesure/sources.mjs) : dégâts bruts cumulés par source, « perso | type | élément », dans globalThis.SOURCES. */
function noterSource(x, d, s, e, partBoss = 0) {
  if (globalThis.SUIVI) globalThis.SUIVI.push([s.t, x.owner ? x.owner.name : "?", x.kind, x.elem, e.nom, d, e.broken ? 1 : 0, partBoss]);
  const k = `${x.owner ? x.owner.name : "?"} | ${x.kind || "?"} | ${x.elem || "?"}`;
  const o = (globalThis.SOURCES[k] ||= { n: 0, d: 0 });
  o.n += 1;
  o.d += d;
}

function encCoup(s, x) {
  const e = s.enc.slot(x.tgt);
  s.enc.kindCoup = x.kind || null; // type d'attaque du coup fatal (Distributeur de chance)
  const pv0 = e ? e.hp : 0;
  if (e && x.crit > 1 && e.invocateur && e.invocateur.essaim) {
    const o = x.owner && x.owner.mem ? x.owner.owner : x.owner;
    if (o !== e.invocateur.essaim.cible) x = { ...x, crit: 1 }; // Évolution rapide : pas de CRIT sans Némésis
  }
  const r = encCoup0(s, x);
  if (e && x.attack) armureGuerreTouchee(s, e, x);
  if (e && x.attack && e.d.ia === ESSAIM_IA) essaimCorrosion(s, e, x, pv0);
  if (e && x.ela && ratDe(s.enc, e)) { if (s.ratApres) s.ratApres.add(e); else e.rat = null; } // OnAfterBeingHitAll : comidégât subi, Malédiction du savoir levée
  return r;
}

/**
 * « Protection de la cité » (Armure de guerre des soldats de la fureur divine) : MMonster_Heaven_StoneShieldController.
 * Paramètres : [cumuls, retard d'action, DGT subis en moins, DGT après destruction, énergie rendue (part du max), DGT de destruction].
 * Les deux DGT sont en part des PV max, imaginaires, FinalFormulaType ByBaseDamage (ni DÉF, ni RÉS, ni réductions).
 */
export function armureGuerreDe(enc, e) {
  if (e.guerre !== undefined) return e.guerre;
  e.guerre = null;
  const CAP = enc.cfg.capacites || {};
  for (const id of e.d.competences || []) {
    const c = CAP[id];
    if (c && c.nom === "Protection de la cité" && c.params.length === 6) {
      const [max, retard, reduc, apres, energie, dgt] = c.params;
      e.guerre = { n: max, max, retard, reduc, apres, energie, dgt };
      break;
    }
  }
  return e.guerre;
}
function armureGuerreTouchee(s, e, x) {
  const g = armureGuerreDe(s.enc, e);
  if (!g || !e.alive) return;
  if (g.gloire) { nikTouchee(s, e, x, g); return; }
  const cle = `${s.nActions || 0}|${s.t}|${x.owner ? x.owner.name : ""}|${x.kind || ""}`;
  if (g.cle === cle) return; // OnAfterBeingAttacked : une fois par attaque
  g.cle = cle;
  if (g.n > 1) { g.n -= 1; return; }
  if (g.n === 1) {
    g.n = 0;
    const o = x.owner && x.owner.mem ? x.owner.owner : x.owner;
    if (o && o.ecost && s.allies.includes(o)) s.gain(o, g.energie * o.ecost); // ModifySPNew AddMaxSPRatio
    e.av += (g.retard * 10000) / e.spd;
    s.say(`${e.nom} : Armure de guerre détruite`);
    s.enc.blesser(e, e.max * g.dgt, false, true);
  } else s.enc.blesser(e, e.max * g.apres, false, true);
}

/* --- L'Invincible dévasté (Nikador), Ombre 3023 et suivantes ---
 * Lu dans Monster_W4_Nikadory_00_Ability_IF.json, Monster_W4_Nikadory_00_AI_IF.json et Monster_W4_Hearse_00_AI_IF.json :
 *   - Armure de guerre (StoneShieldController) : tant qu'il reste des cumuls, DGT subis réduits ; chaque attaque en retire autant que l'assaillant a
 *     de Gloire. À 0 : PC, retard d'action, DGT imaginaires (part des PV max, ByBaseDamage), robustesse perdue de force. Ensuite, petite part
 *     des PV max à chaque attaque. La Rupture détruit aussi l'armure. Recharge à la fin de son tour (surraffinée : seulement à 0) ;
 *   - Gloire (Brave) : 1 au départ, +1 par PC consommé par l'allié, DGT CRIT ; un mnémesprit a celle de son invocateur. Ramenée à 1 après
 *     Royaumes balayés, à la sortie de Rupture en phase 1 et au changement de phase. Limite de PC : 999 (BPMax) ;
 *   - Le Donateur (corbillard, non sélectionnable, PV partagés) agit après lui et invoque 4 Conquis : un tour sur deux en phase 1, à chaque
 *     tour en phase 2. Conquis éliminé : le boss perd une part de ses PV max et de la robustesse, même protégée ;
 *   - phase 2 : une compétence renforcée par Conquis à l'Armure surraffinée intacte (Act1Flag à Act4Flag), charge, puis Châtiment céleste du Conflit ;
 *   - difficulté 4 (SkillEX04) : par Conquis présent, DGT subis −10 % et DGT infligés +5 % pour tout le camp ennemi.
 * Approche : le premier coup d'une attaque retire les cumuls (le jeu : après l'attaque).
 */
const PANACHE_ARMURE = (s) => (s.buff === "souplesse" ? 3 : 0); // Ombre : La souplesse vainc la fermeté
const NIK_IA = "Monster_W4_Nikadory_00_AI_IF.json";
const nikConquis = (enc, e) => enc.champ.filter((x) => x.alive && x.invocateur === e);
const nikGarde = (max, p) => ({ gloire: true, n: max, max, retard: p[1], dgt: p[2], pc: p[3], reduc: p[4], apres: p[5], rob: (p[6] || 0) / 3 });
function nikGloire(s, n = 1) {
  const a = s.enc && s.enc.nik && s.acteur;
  const u = a && (a.mem ? a.owner : a);
  if (u && s.sp >= 1) u.gloire = (u.gloire || 0) + n;
}
function nikRazGloire(s) { for (const a of s.allies) if (!a.mem) a.gloire = 1; }
function nikEntree(enc, e) {
  const P = (k) => polluxP(enc, e, k);
  const h = (() => { const d = enc.cfg.ennemis[(e.d.invocations || [])[0]]; return d ? { d, c: d.competences.map((id) => enc.cfg.capacites[id]) } : null; })();
  const hp = (k) => (h && (h.c.find((c) => c && c.cle === k) || {}).params) || [];
  const conquis = h && enc.cfg.ennemis[(h.d.invocations || [])[0]] ? h.d.invocations[0] : null;
  const pvP2 = conquis ? (enc.cfg.ennemis[conquis].competences.map((id) => enc.cfg.capacites[id]).find((c) => c && c.cle === "SkillP02") || {}).params : null;
  const hard = difficulteOmbre(e);
  e.nik = { p1: P("SkillP01"), p2: P("SkillP02"), surMax: hard >= 3 ? P("SkillEX03")[0] || P("SkillP02")[0] : P("SkillP02")[0], cd: P("SkillP03")[0] || 0.02, parEnnemi: hard >= 4 ? P("SkillEX04") : null,
    h1: hp("Skill01"), h3: hp("Skill03"), nomH3: ((h && h.c.find((c) => c && c.cle === "Skill03")) || {}).nom, conquis, pvP2: (pvP2 && pvP2[5]) || 0, a: 1, i: 0, ha: 1, tours: 0, actes: 0, charge: false, ultra: false, premiere: true };
  e.guerre = nikGarde(e.nik.p1[0], e.nik.p1);
  enc.nik = e;
  enc.s.spMax = 999;
  nikRazGloire(enc.s);
  const c = capCle(e, enc.cfg.capacites, "Skill05"); // SkillP01_Insert01 : cri de bataille, DGT de Skill05[0] à toute l'équipe
  if (c) attaqueEnnemie(enc.s, e, { ...c, nom: "entrée en scène", texte: "", params: [c.params[0]] });
}
/** AllDamageTypeAddedRatio du boss : charge de Royaumes balayés (Skill05[3]) et Conquis présents (SkillEX04[1]). */
function nikDgt(enc, e) {
  const n = e.nik;
  return 1 + (n.charge ? n.bonusCharge || 0 : 0) + (n.parEnnemi ? n.parEnnemi[1] * nikConquis(enc, e).length : 0);
}
/** Robustesse retirée de force (DamageStance ForceStanceDamage, IgnoreMuteBreak). */
function nikRob(enc, e, v) {
  if (!e.alive || e.broken || !(v > 0)) return;
  e.tough = Math.max(0, e.tough - v);
  if (e.tough <= 0) enc.casser(e, null, null);
}
function nikBrise(s, e, g, u, rupture) {
  g.n = 0;
  s.gagnePC(g.pc || 0);
  if (g.bonus && u) u.gloire = (u.gloire || 0) + g.bonus;
  if (e.nik && g.charge) e.nik.charge = false;
  if (Number.isFinite(e.av)) e.av += ((g.retard || 0) * 10000) / e.spd;
  s.say(`${e.nom} : Armure de guerre détruite`);
  if (PANACHE_ARMURE(s)) gainPanache(s, PANACHE_ARMURE(s));
  s.enc.blesser(e, e.max * g.dgt, false, true);
  if (!rupture) nikRob(s.enc, e, g.rob);
}
function nikTouchee(s, e, x, g) {
  const cle = `${s.nActions || 0}|${s.t}|${x.owner ? x.owner.name : ""}|${x.kind || ""}`;
  if (g.cle === cle) return;
  g.cle = cle;
  const u = x.owner && x.owner.mem ? x.owner.owner : x.owner;
  if (g.n <= 0) { if (!(g.ruptureCle === cle)) s.enc.blesser(e, e.max * g.apres, false, true); return; }
  const b = (u && u.gloire) || 0;
  if (g.n <= b) nikBrise(s, e, g, u, false); else g.n -= b;
}
function nikRupture(s, e, par) {
  const g = e.guerre;
  if (!g || !g.gloire) return;
  const u = par && par.mem ? par.owner : par;
  if (g.n > 0) nikBrise(s, e, g, u && s.allies.includes(u) ? u : null, true);
  const n = e.nik;
  if (n) { n.a = 1; n.i = 0; n.ha = 1; n.actes = 0; n.charge = false; n.ultra = false; } // RemoveOneMore, OnBeingBreak
}
function nikSortie(s, e) {
  if (e.phase < 2) nikRazGloire(s); // BraveController, OnEndBreak
  e.guerre = e.phase >= 2 ? nikSur(e) : nikGarde(e.nik.p1[0], e.nik.p1);
}
const nikSur = (e) => { const n = e.nik, p = n.p2; return { ...nikGarde(n.surMax, n.p1), pc: p[1], bonus: p[2], retard: p[3], rob: p[4] / 3 }; };
function nikRetirer(enc, e) {
  for (const x of nikConquis(enc, e)) {
    x.alive = false; x.hp = 0;
    for (const [k, d] of Object.entries(enc.s.dots)) if (d.ennemi === x) delete enc.s.dots[k];
  }
  enc.champ = enc.champ.filter((x) => x.alive);
  enc.cible = null;
}
function nikPhase(enc, e) {
  const n = e.nik;
  nikRetirer(enc, e);
  nikRazGloire(enc.s);
  Object.assign(n, { a: 1, i: 0, ha: 1, actes: 0, charge: false, ultra: false, premiere: true });
  e.guerre = nikSur(e);
  e.av = 0; // PassiveSkill_Insert : SetActionDelay 0
}
function nikConquisMort(enc, e, x, u) {
  const n = e.nik, g = x.guerre;
  if (g && g.n > 0) {
    enc.s.gagnePC(g.pc || 0);
    if (g.bonus && u && !u.mem) u.gloire = (u.gloire || 0) + g.bonus;
    if (PANACHE_ARMURE(enc.s)) gainPanache(enc.s, PANACHE_ARMURE(enc.s));
    g.n = 0;
  }
  enc.blesser(e, e.max * n.h1[e.phase >= 2 ? 13 : 12], true, true); // LoseHPByRatio
  nikRob(enc, e, n.h1[14] / 3);
}
/** Le Donateur, Skill01 : 2 Conquis de chaque côté du boss, les anciens sont retirés sans récompense. */
function nikInvoquer(s, e) {
  const enc = s.enc, n = e.nik, p = n.h1;
  nikRetirer(enc, e);
  if (!n.conquis) return;
  for (let i = 0; i < 4 && nbVivants(enc) < CHAMP_MAX; i++) {
    const x = enc.creer({ d: enc.cfg.ennemis[n.conquis], cle: n.conquis }, true);
    x.invocateur = e;
    x.av = Infinity; // MuteSpeed, SetEntityActionState false : il n'agit jamais
    if (e.phase >= 2) { x.max *= 1 + n.pvP2; x.hp = x.max; }
    x.guerre = nikGarde(p[0], p);
    if (e.phase >= 2) Object.assign(x.guerre, { n: p[7], max: p[7], pc: p[8], bonus: p[9], retard: p[10], rob: p[11] / 3 });
    if (i % 2) enc.champ.push(x); else enc.champ.unshift(x);
  }
  n.actes = 4;
  enc.cible = null;
  s.say(`${e.nom} : Soumets-toi ou meurs (4 Conquis)`);
}
/** Fin du tour du boss : recharge de l'armure (OnPhase2), compteur d'IA, puis tour lié du Donateur. */
function nikFinTour(s, e) {
  const n = e.nik, enc = s.enc;
  n.i = 0;
  if (e.broken) return;
  if (e.phase < 2) {
    if (!n.charge) e.guerre = { ...nikGarde(n.p1[0], n.p1), cle: e.guerre.cle };
    n.tours = 1 - n.tours; // MDF_TurnCount : 0 au départ
    if (n.tours === 0) nikInvoquer(s, e);
    return;
  }
  if (e.guerre.n <= 0) e.guerre = { ...nikSur(e), cle: e.guerre.cle };
  n.a = n.a >= 3 ? 1 : n.a + 1;
  if (n.a === 3 && !n.ultra) n.a = 2;
  if (!s.allies.some((a) => a.alive)) return;
  if (!n.premiere) {
    if (n.ha === 3) {
      const intactes = nikConquis(enc, e).filter((x) => x.guerre && x.guerre.n > 0).length;
      attaqueEnnemie(s, e, { nom: n.nomH3 || "Châtiment céleste du Conflit", cible: "tous", elem: "imag", params: [n.h3[0] + n.h3[1] * intactes], texte: "", energie: 20, cle: "Skill03" });
      n.ultra = false;
    } else nikRetirer(enc, e); // Puissance des déchus (Skill04)
  }
  n.premiere = false;
  nikInvoquer(s, e);
  n.ha = n.a;
}
function nikIA(s, e, CAP) {
  const n = e.nik;
  const jouer = (cle) => {
    const c = capCle(e, CAP, cle);
    if (!c) return;
    const p = c.params;
    const o = { ...c };
    if (cle === "Skill04" || cle === "Skill14") o.tournant = true;
    if (cle === "Skill11" || cle === "Skill14") o.retardCible = p[2];
    if (cle === "Skill12" || cle === "Skill13") o.retardCible = p[1];
    attaqueEnnemie(s, e, o);
    if (cle === "Skill05" && e.alive) {
      if (e.phase < 2) { n.charge = true; n.bonusCharge = p[3]; e.guerre = { ...nikGarde(p[1], n.p1), reduc: p[2], charge: true }; } else n.ultra = true;
    }
    if (cle === "Skill06") { n.charge = false; nikRazGloire(s); }
  };
  const i = n.i++;
  if (e.phase < 2) {
    jouer(["Skill02", "Skill03", "Skill04", "Skill05", "Skill06", "Skill01"][n.a - 1]);
    n.a = (n.a % 6) + 1;
    e.oneMoreAjout = i === 0;
    return;
  }
  if (n.a === 3) return; // Skill00 : le Donateur frappe seul
  const actes = Math.min(n.actes, nikConquis(s.enc, e).filter((x) => x.guerre && x.guerre.n > 0).length);
  const f = (k) => actes >= 5 - k; // ActkFlag : retiré dès qu'il reste moins de 5 − k armures surraffinées
  const suite = n.a === 1 ? [f(1) ? "Skill11" : "Skill01", f(2) ? "Skill12" : "Skill02", f(3) ? "Skill13" : "Skill03", f(4) ? "Skill14" : "Skill04"]
    : [f(1) ? "Skill11" : "Skill01", f(2) ? "Skill12" : "Skill02", f(3) ? "Skill14" : "Skill04", "Skill05"];
  jouer(suite[i]);
  e.oneMoreAjout = i < 3;
}

/* --- L'Immortel crépusculaire (Xuanlu), Ombre 3023, nœud 2 ---
 * Lu dans Monster_W2_Xuanlu_00_Ability_IF.json, _AI_IF.json et _Config_IF.json ; Monster_W2_Xuanlu_01/02/03_Ability.json (variantes _RL) :
 *   - 4 invocations en permanence : Abominations et Branches de l'Arbre d'ambroisie ; chaque mort lui inflige des DGT réels (part des PV max) et
 *     retire sa robustesse (même protégée), puis une nouvelle invocation entre à la fin de l'action ;
 *   - Branche tuée : DGT +10 % cumulables pour l'assaillant (SkillP04). Auras des Branches : Vent hivernal (DGT des alliés sous Indignation −70 %
 *     sur les autres ennemis), Feuille d'automne (action +6 % après chaque attaque subie), Fleurs glorieuses (soin de 5 % des PV max) ;
 *   - invocations : DGT subis −50 % tant que lui n'est pas en Rupture, +100 % pendant sa Rupture ; elles agissent alors juste après lui ;
 *   - phase 2 : plus aucune faiblesse, DGT subis −45 % par Bras droit (Enfant immortel, Demoiselle immortelle) ; un Bras droit mort transfère ses
 *     faiblesses. Le Rameau des Fruits charge Coup de corne flamboyant : à 3, il agit immédiatement ;
 *   - difficulté 4 (SkillEX04) : tant qu'une Branche 1 à 3 vit, DGT subis −20 % et DGT infligés +20 % pour les ennemis hors Rupture.
 * Approche : les index de départ des cycles d'invocation (0 dans la configuration) sont pris au premier rang.
 */
const XUAN_IA = "Monster_W2_Xuanlu_00_AI_IF.json";
const xuanDe = (e) => (e.xuan ? e : e.invocateur && e.invocateur.xuan ? e.invocateur : null);
const xuanServ = (enc, b) => enc.champ.filter((x) => x.alive && x.invocateur === b);
/** Branche : 1 Vent hivernal, 2 Feuille d'automne, 3 Fleurs glorieuses, 4 Fruits d'abondance ; 0 pour les autres. */
const xuanBranche = (x) => { const n = Math.floor(x.d.id / 1000) - 202206; return n >= 1 && n <= 4 ? n : 0; };
const xuanAura = (enc, b, n) => xuanServ(enc, b).some((x) => xuanBranche(x) === n);
const xuanEx4 = (enc, b, e) => !!b.xuan.ex4 && !e.broken && [1, 2, 3].some((n) => xuanAura(enc, b, n));
const xuanBras = (x) => x.d.rang === "Elite";
function xuanCreer(enc, e, i, ratio, ou) {
  const cle = (e.d.invocations || [])[i - 1], d = cle && enc.cfg.ennemis[cle];
  if (!d || xuanServ(enc, e).length >= CHAMP_MAX - 1) return null;
  const x = enc.creer({ d, cle }, true);
  x.invocateur = e;
  x.av = (ratio * 10000) / x.spd;
  if (e.broken) x.av = e.av + 0.1; // InfiniteSummon : ActionDelay du boss + 0,01
  const ib = enc.champ.indexOf(e);
  if (ou === "premier") enc.champ.unshift(x);
  else if (ou === "avant") enc.champ.splice(ib, 0, x);
  else if (ou === "apres") enc.champ.splice(ib + 1, 0, x);
  else enc.champ.push(x);
  return x;
}
function xuanEntree(enc, e) {
  const P = (k) => polluxP(enc, e, k), hard = difficulteOmbre(e);
  e.xuan = { p1: P("SkillP01"), p2: P("SkillP02"), p3: P("SkillP03"), p4: P("SkillP04"), ex1: P("SkillEX01"), ex4: hard >= 4 ? P("SkillEX04") : null,
    delai: hard >= 3 ? 0 : P("SkillEX03")[0] || 0.5, garde: P("Skill07")[0] || 0, max: P("Skill08")[2] || 3, flag: 1, charge: 0, ultra: false, m: 0, b: 0 };
  const p = e.xuan.p1;
  xuanCreer(enc, e, 6, p[0], "avant");
  xuanCreer(enc, e, 6, p[1], "apres");
  xuanCreer(enc, e, 5, p[2], "dernier");
  xuanCreer(enc, e, 1, p[3], "premier");
}
/** InfiniteSummon : à la fin de l'action, jusqu'à 4 invocations. Phase 1 : 3 Abominations puis 1 Branche ; phase 2 : Branches seulement. */
function xuanReinvoquer(enc, e) {
  const n = e.xuan;
  while (xuanServ(enc, e).length < CHAMP_MAX - 1) {
    let i;
    if (e.phase >= 2) i = [2, 3, 1, 4][n.b++ % 4];
    else if (n.m % 4 < 3) i = [6, 5, 6][n.m++ % 4];
    else { n.m += 1; i = [2, 3, 1][n.b++ % 3]; }
    const x = xuanCreer(enc, e, i, n.delai, "dernier");
    if (!x) return;
    x.frais = true; enc.aFrais = true;
    enc.s.say(`${e.nom} invoque ${x.nom}`);
  }
}
function xuanMort(enc, e, x, tueur) {
  const n = e.xuan, p = n.p1, br = xuanBranche(x), bras = xuanBras(x);
  if (br && tueur) { tueur.dmg = (tueur.dmg || 0) + n.p4[0]; enc.s.say(`${tueur.name} : Pouvoir de subsistance (DGT +${Math.round(n.p4[0] * 100)} %)`); }
  if (bras) for (const y of [e, ...xuanServ(enc, e).filter(xuanBras)]) for (const f of x.faiblesses0 || x.d.faiblesses) y.faibles.add(f);
  const phase = e.phase;
  nikRob(enc, e, p[bras ? 10 : 8] / 3);
  enc.blesser(e, e.max * p[bras ? 11 : 9], true, true); // DGT réels ByBaseDamage
  if (e.alive && e.phase === phase) xuanReinvoquer(enc, e);
}
function xuanPhase(enc, e) {
  const n = e.xuan, p = n.p1;
  for (const x of xuanServ(enc, e)) { // ForceKill : ni DGT, ni énergie
    x.alive = false; x.hp = 0;
    for (const [k, d] of Object.entries(enc.s.dots)) if (d.ennemi === x) delete enc.s.dots[k];
  }
  enc.champ = enc.champ.filter((x) => x.alive);
  enc.cible = null;
  for (const a of enc.s.allies) if (a.malus) a.malus = a.malus.filter((m) => m.type !== "indignation");
  Object.assign(n, { flag: 1, charge: 0, ultra: false, b: 0 });
  delete e.buffs.xuanGarde;
  e.av = 0; // PhaseChange01to02 : SetActionDelay 0
  e.faibles = new Set();
  for (const x of [xuanCreer(enc, e, 7, p[4], "avant"), xuanCreer(enc, e, 8, p[5], "apres"), xuanCreer(enc, e, 4, p[6], "premier"), xuanCreer(enc, e, 4, p[7], "dernier")]) if (x) { x.frais = true; enc.aFrais = true; }
}
/** Fin de la Rupture du boss : les invocations en sortent aussi (ExitBreakState), contrôles retirés. */
function xuanSortie(enc, e) {
  for (const x of xuanServ(enc, e)) { if (x.broken) { x.broken = false; x.tough = x.toughMax; } x.gel = 0; x.prison = 0; }
}
function xuanRupture(enc, e) {
  const n = e.xuan;
  if (n.flag % 2 === 0) n.flag -= 1;
  n.charge = 0; n.ultra = false;
  delete e.buffs.xuanGarde;
  for (const x of xuanServ(enc, e)) x.av = e.av + 0.1;
}
/** Réductions propres au boss et à ses invocations (AllDamageReduce). */
function xuanFacteur(enc, b, e) {
  const n = b.xuan;
  let f = 1;
  if (e === b) f *= 1 - Math.min(2, xuanServ(enc, b).filter(xuanBras).length) * (n.p2[0] || 0);
  else if (!b.broken) f *= 1 - (n.ex1[0] || 0);
  if (xuanEx4(enc, b, e)) f *= 1 - n.ex4[0];
  return f;
}
/** Attaque subie (une fois par attaque) : aura et contre de la Feuille d'automne. */
function xuanTouche(s, e, x) {
  const b = xuanDe(e), enc = s.enc;
  if (!b) return;
  if (xuanBranche(e) !== 2 && xuanAura(enc, b, 2)) e.av = Math.max(0, e.av - (b.xuan.p3[1] * 10000) / e.spd);
  const u = x.owner && !x.owner.parti ? x.owner : null;
  if (e.feuille && e.feuille.contre && !e.contreSur && u) { e.contreSur = u; (enc.contres ||= []).push(e); }
}
function xuanContre(s, e, CAP) {
  const u = e.contreSur;
  e.contreSur = null;
  const c = capCle(e, CAP, "Skill03");
  if (!e.alive || e.broken || e.gel > 0 || !c || !u.alive) return;
  e.verrou = u;
  attaqueEnnemie(s, e, c);
}
function xuanIA(s, e, CAP) {
  const n = e.xuan, enc = s.enc;
  const cle = n.ultra ? "Skill08" : ["Skill05", "Skill06", "Skill05", "Skill07", "Skill06", "Skill09"][n.flag - 1];
  const c = capCle(e, CAP, cle);
  if (n.ultra) { n.ultra = false; n.charge = 0; e.oneMoreAjout = false; } else { n.flag = (n.flag % 6) + 1; e.oneMoreAjout = !e.actionSupp; }
  if (!c) return;
  noterRetard(e, c);
  if (cle === "Skill07") { e.buffs.xuanGarde = c.params[1]; s.say(`${e.nom} : ${c.nom}`); return; }
  if (cle === "Skill09") {
    for (const x of xuanServ(enc, e)) x.hp = Math.min(x.max, x.hp + c.params[0] * e.max);
    s.say(`${e.nom} : ${c.nom}`);
    return;
  }
  if (cle === "Skill08") {
    const nb = xuanServ(enc, e).filter((x) => x.d.rang === "MinionLv2").length;
    attaqueEnnemie(s, e, { ...c, mult: c.params[0] * (1 + c.params[1] * nb) });
    return;
  }
  attaqueEnnemie(s, e, c);
}
/** Actions des Branches ; renvoie faux pour les autres invocations (IA du jeu). */
function xuanBrancheIA(s, e, CAP) {
  const b = e.invocateur, br = xuanBranche(e), enc = s.enc;
  if (!br) return false;
  const c = (k) => capCle(e, CAP, k);
  if (br === 1) {
    const k = c("Skill01");
    if (!k) return true;
    noterRetard(e, k);
    const cibles = attaqueEnnemie(s, e, k) || [];
    for (const a of cibles) if (a && a.alive && !a.mem && !aType(a, "indignation")) poserMalusEnnemi(s, e, a, { type: "indignation", elem: "wind", controle: true, chance: 1, tours: 1, v: 0 });
  } else if (br === 2) {
    if (!e.feuille) { e.feuille = { contre: true }; noterRetard(e, c("Skill02")); s.say(`${e.nom} : état de contre`); return true; }
    const k = c("Skill01");
    if (k && !(b.buffs.fxAtq > 0)) { b.fxAtqV = k.params[0]; b.buffs.fxAtq = k.params[1]; noterRetard(e, k); s.say(`${e.nom} : ATQ de ${b.nom} +${Math.round(k.params[0] * 100)} %`); } else { noterRetard(e, c("Skill03")); attaqueEnnemie(s, e, c("Skill03")); }
  } else if (br === 3) {
    const k = c("Skill01");
    noterRetard(e, k);
    for (const x of enc.champ) if (x.alive) x.hp = Math.min(x.max, x.hp + k.params[0] * e.max); // HealByHealerMaxHP, AllTeamMember
    s.say(`${e.nom} : soin`);
  } else {
    const n = b.xuan;
    s.say(`${e.nom} : fruit d'abondance`);
    if (b.alive && b.phase >= 2 && !b.broken) {
      n.charge = Math.min(n.max, n.charge + 1);
      if (n.charge >= n.max && !n.ultra) { n.ultra = true; b.av = 0; }
    }
  }
  return true;
}
/** Indignation (MCommon_CTRL_Crazy) : pendant ce tour, attaque de base sur un ennemi au hasard, sans compétence ni ultime. */
function indigneTour(s, u, jouer) {
  const sp = s.sp, v = s.enc.vivants();
  if (v.length) s.enc.cible = v[Math.floor(s.rand() * v.length)];
  s.sp = 0;
  u.indigne = true;
  s.say(`${u.name} : Indignation, attaque un ennemi au hasard`);
  jouer();
  u.indigne = false;
  s.sp = Math.min(s.spMax || 5, sp + s.sp);
  u.malus = (u.malus || []).filter((m) => m.type !== "indignation");
  s.enc.cible = null;
  s.enc.choisirCible();
}
/* ------------------------------------------------------------------------------------------
 * Super idole : Sous les projecteurs (501401401 à 04), Monster_W5_Vtuber_00_Ability_IF et _00_Ability (Ombre apocalyptique 3017, 3020, 3023) :
 *   - deux Ports de sortie à PV partagés (DefineHPSharedGroup) ; DGT subis −50 % hors Rupture du boss, +100 % pendant (MinionsSuperArmor) ;
 *   - Robustesse verrouillée (LockStance) au départ, à chaque retour de la Protection inébranlable et pendant le Battle Boost ;
 *   - premier passage à 75 % des PV avant le premier Boost de la phase : action immédiate ;
 *   - Battle Boost (Skill03) : un allié passe sur le terrain secondaire et agit aussitôt, contre 3 Lectueuses (phase 1) ou Modo et 2 Rockeurs
 *     (phase 2) ; les autres n'atteignent que le boss et ses Ports (DGT subis −60 %) ; compte à rebours de VIT 40 (BattleEvent 20039) ;
 *   - Popularité : une attaque sur un Port change son compteur et le fait agir aussitôt ; son action donne l'effet (Port 1 : PÉN de RÉS à l'allié
 *     du terrain ; Port 2 : bonus de DGT des ennemis du terrain réduit). Au bout du compteur, ces ennemis perdent 15 % de leurs PV max et
 *     l'équipe gagne 5 Panaches ; remise à zéro au début du tour du boss ;
 *   - ennemis du terrain vaincus (Skill06, Win) : DGT subis +100 % 2 tours, action retardée, +6 PC, Moment d'Aha à 20 Panaches non consommés,
 *     verrou retiré, robustesse −600, −10 % des PV max. Sinon (compte à rebours, coup fatal ou Retrait de l'allié) : attaque sur l'allié
 *     (phase 1) ou sur tous (Skill07, phase 2), et DGT subis réduits selon les PV restants jusqu'au prochain Boost.
 * Allié envoyé sur le terrain en auto-combat : voir tirePorteur.
 * ------------------------------------------------------------------------------------------ */
const IDOLE_IA = "Monster_W5_Vtuber_00_AI.json";
const idoleDe = (e) => (e.idole ? e : e.partageAvec && e.partageAvec.idole ? e.partageAvec : e.invocateur && e.invocateur.idole ? e.invocateur : null);
const auteurDe = (u) => (u && u.owner ? u.owner : u);
function idoleEntree(enc, e) {
  const P = (k) => polluxP(enc, e, k), hard = difficulteOmbre(e);
  e.idole = { p: P("PassiveSkill01"), s3: P("Skill03"), s4: P("Skill04"), s6: P("Skill06"), s7: P("Skill07"), ex1: P("SkillEX01"), seuil: P("PassiveSkill02")[0],
    cumuls: hard >= 3 ? P("SkillEX03") : [P("PassiveSkill01")[0], P("PassiveSkill01")[3]], ex4: hard >= 4 ? P("SkillEX04")[0] : 0,
    flag: 1, attente: true, verrou: true, reduc: 0, vuln: 0, boost: null, ports: [] };
  const ib = enc.champ.indexOf(e);
  (e.d.invocations || []).slice(0, 2).forEach((cle, i) => {
    const d = enc.cfg.ennemis[cle];
    if (!d) return;
    const x = enc.creer({ d, cle }, true);
    x.partageAvec = e;
    x.port = i + 1;
    x.av = ((d.delaiInitial || 1) * 10000) / x.spd;
    enc.champ.splice(i ? enc.champ.indexOf(e) + 1 : ib, 0, x);
    e.idole.ports.push(x);
  });
  enc.idole = e;
}
/** Terrain de l'action en cours : vrai (secondaire), faux (principal), null (pas de Battle Boost). */
function idoleTerrain(enc) {
  const b = enc.idole && enc.idole.alive && enc.idole.idole.boost;
  if (!b) return null;
  const s = enc.s;
  return !!(s.enAha || auteurDe(s.acteur) === b.allie);
}
const idoleBonusRestants = (n) => (n.boost ? (n.boost.fait1 ? 0 : 1) + (n.boost.fait2 ? 0 : 1) : 0);
/** Réductions de DGT subis (AllDamageReduce), une par modificateur. */
function idoleFacteur(enc, b, e) {
  const n = b.idole;
  let f = 1 - n.ex4 * idoleBonusRestants(n);
  if (e.terrain) return f;
  if (n.boost) f *= 1 - (n.s3[0] || 0);
  else if (n.reduc) f *= 1 - n.reduc;
  if (e.port && !b.broken) f *= 1 - (n.ex1[0] || 0);
  return f;
}
const idoleVuln = (b, e) => (e.terrain ? 0 : (b.idole.vuln > 0 ? b.idole.s6[0] || 0 : 0) + (e.port && b.broken ? b.idole.ex1[1] || 0 : 0));
/** PÉN de RÉS de l'allié du terrain secondaire (Popularité alliée). */
function idolePen(enc, x) {
  const b = enc.idole && enc.idole.idole && enc.idole.idole.boost;
  return b && x.owner && auteurDe(x.owner) === b.allie ? (enc.idole.idole.p[1] * b.a1) / b.max : 0;
}
/** Ennemis du terrain secondaire : Popularité ennemie, puis Pic de viewers (chances de coup critique, DGT CRIT de base des monstres : 20 %). */
function idoleDgtEnnemi(s, e) {
  const b = e.terrain && e.invocateur && e.invocateur.idole && e.invocateur.idole.boost;
  if (!b) return 1;
  const n = e.invocateur.idole;
  return (1 + (n.p[2] * b.a2) / b.max) * (e.viewers > 0 && s.rand() < n.s4[1] ? 1.2 : 1);
}
/** Attaque subie par un Port (une fois par attaque). */
function idoleTouche(s, e) {
  const b = e.port && e.partageAvec, n = b && b.idole, t = n && n.boost;
  if (!t) return;
  if (e.port === 1 ? t.c1 >= t.max : t.c2 <= 0) return;
  e.av = 0; // OnAfterBeingAttacked : SetActionDelay 0 ; le bonus change quand le Port agit (idolePort)
  if (e.port === 1) { t.c1 = Math.min(t.max, t.c1 + 1); if (t.c1 >= t.max && !t.fait1) { t.fait1 = true; t.aFrapper = (t.aFrapper || 0) + 1; } }
  else { t.c2 = Math.max(0, t.c2 - 1); if (t.c2 <= 0 && !t.fait2) { t.fait2 = true; t.aFrapper = (t.aFrapper || 0) + 1; } }
}
/** Action d'un Port (Skill01) : le compteur en cours devient le bonus de l'allié (Port 1) ou des ennemis (Port 2) du terrain. */
function idolePort(e) {
  const t = e.partageAvec.idole && e.partageAvec.idole.boost;
  if (t) { if (e.port === 1) t.a1 = t.c1; else t.a2 = t.c2; }
}
function idoleRaz(n) {
  if (n.boost) Object.assign(n.boost, { c1: 0, c2: n.boost.max, a1: 0, a2: n.boost.max, fait1: false, fait2: false });
}
function idoleBoost(s, e) {
  const n = e.idole, enc = s.enc;
  const l = s.allies.filter((a) => a.alive && !a.parti && !a.mem);
  if (!l.length) return;
  const allie = tirePorteur(s, l);
  const max = n.cumuls[e.phase >= 2 ? 1 : 0] || 3;
  const t = (n.boost = { allie, max, c1: 0, c2: max, a1: 0, a2: max, fait1: false, fait2: false, echec: false, ennemis: [] });
  n.attente = false; n.verrou = true; n.reduc = 0;
  for (const x of n.ports) { x.broken = false; x.tough = x.toughMax; x.gel = 0; x.av = 10000 / x.spd; }
  const invoque = (i, ratio) => {
    const cle = (e.d.invocations || [])[i], d = cle && enc.cfg.ennemis[cle];
    if (!d) return;
    const x = enc.creer({ d, cle }, true);
    x.invocateur = e;
    x.terrain = true;
    x.av = (ratio * 10000) / x.spd;
    t.ennemis.push(x);
  };
  if (e.phase >= 2) { invoque(3, n.s3[4]); invoque(4, n.s3[5]); invoque(3, n.s3[4]); }
  else { invoque(2, n.s3[3]); invoque(2, n.s3[4]); invoque(2, n.s3[4]); }
  enc.champ.push(...t.ennemis);
  t.pv0 = t.ennemis.reduce((q, x) => q + x.max, 0) || 1;
  t.compte = { jeton: true, nom: "Battle Boost", spd: 40, av: 10000 / 40, actif: () => n.boost === t, agir: () => idoleFin(s, e, false) };
  (enc.jetons ||= []).push(t.compte);
  allie.av = 0;
  enc.cible = null;
  s.say(`${e.nom} : Battle Boost, ${allie.name} sur le terrain secondaire`);
}
function idoleRetire(enc, e) {
  const n = e.idole, t = n.boost;
  if (!t) return 0;
  const part = Math.max(0, t.ennemis.reduce((q, x) => q + (x.alive ? x.hp : 0), 0) / t.pv0);
  n.boost = null;
  n.verrou = false;
  for (const x of n.ports) x.av = 10000 / x.spd;
  enc.jetons = (enc.jetons || []).filter((j) => j !== t.compte);
  for (const x of t.ennemis) {
    if (x.alive) { x.alive = false; x.hp = 0; }
    for (const [k, d] of Object.entries(enc.s.dots)) if (d.ennemi === x) delete enc.s.dots[k];
  }
  enc.champ = enc.champ.filter((x) => x.alive);
  enc.cible = null;
  return part;
}
function idoleFin(s, e, victoire) {
  const n = e.idole, enc = s.enc, allie = n.boost.allie;
  const part = idoleRetire(enc, e);
  n.flag = -1;
  if (e.broken) { e.broken = false; e.tough = e.toughMax; n.verrou = true; for (const x of n.ports) { x.broken = false; x.tough = x.toughMax; } } // ExitBreakState au début de Skill06 et Skill07
  e.gel = 0;
  if (victoire) {
    n.vuln = n.s6[1] || 2;
    const r = n.s6[8] || 0.5;
    for (const x of [e, ...n.ports]) x.av += (r * 10000) / x.spd;
    s.sp = Math.min(s.spMax || 5, s.sp + (n.s6[2] || 0));
    s.say(`${e.nom} : terrain secondaire gagné`);
    if (s.aha) { const ac = s.acteur; s.acteur = s.aha; ahaInstant(s, n.s6[4]); s.acteur = ac; }
    if (!e.alive || e.transition === enc.cleAction()) return;
    n.verrou = false;
    nikRob(enc, e, n.p[7] / 3);
    enc.blesser(e, e.max * n.p[8], true, true); // LoseHPByRatio
    return;
  }
  n.reduc = (n.s3[0] || 0) * part;
  s.say(`${e.nom} : terrain secondaire perdu`);
  const base = { nom: "Armée des commentaires", cle: "Skill07", elem: "quantum", params: [], texte: "", energie: 10 };
  const enchevetre = (a, chance, retard) => { if (a.alive && !a.mem) poserMalusEnnemi(s, e, a, { type: "entrave", controle: true, chance, tours: 1, retard }); };
  if (e.phase < 2) {
    const l = s.cibles().filter((a) => !a.mem);
    const a = l.includes(allie) ? allie : l[Math.floor(s.rand() * l.length)];
    if (!a) return;
    e.verrou = a;
    attaqueEnnemie(s, e, { ...base, mult: n.s6[5] || 6, cible: "unique" });
    e.verrou = null;
    enchevetre(a, 1, n.s6[6]);
    return;
  }
  attaqueEnnemie(s, e, { ...base, mult: (n.s7[0] || 0) * part, cible: "tous" });
  for (let i = 0; i < 3; i++) for (const a of s.cibles().filter((x) => !x.mem)) {
    const k = Math.floor(s.rand() * 4), v = n.s7[2] || 0.1;
    if (!s.malusAllie(a, { nom: "armee", chance: (n.s7[1] || 0) * part, controle: false, dot: false, dissipable: true })) continue;
    const m = a.malus[a.malus.length - 1];
    Object.assign(m, { type: "armee", tours: n.s7[3] || 2, src: e });
    if (k === 0) { m.atk = v * (a.batk || a.atk); a.atk -= m.atk; }
    else if (k === 1) { m.df = v * (a.bdef || a.df); a.df -= m.df; }
    else if (k === 2) { m.vit = v * a.vitBase; changerVit(a, -m.vit); }
    else { m.dmg = v; a.dmg = (a.dmg || 0) - v; }
  }
  for (const a of s.cibles()) enchevetre(a, n.s7[4] * part, n.s7[6]);
}
/** Fin d'action : Ports au bout de leur compteur, victoire, défaite, seuil de 75 %. */
function idoleSuite(s) {
  const enc = s.enc, e = enc.idole, n = e && e.alive && e.idole;
  if (!n || enc.idoleEnCours) return;
  enc.idoleEnCours = true;
  if (n.attente && e.hp <= n.seuil * e.max && e.transition !== enc.cleAction()) { n.attente = false; e.av = 0; }
  const t = n.boost;
  while (n.boost === t && t && t.aFrapper > 0) {
    t.aFrapper -= 1;
    gainPanache(s, n.p[5] || 0);
    if (!e.broken) for (const x of t.ennemis) if (x.alive) enc.blesser(x, x.max * n.p[6], true, true);
  }
  if (n.boost && !n.boost.ennemis.some((x) => x.alive)) idoleFin(s, e, true);
  else if (n.boost && (n.boost.echec || !n.boost.allie.alive || n.boost.allie.parti)) idoleFin(s, e, false);
  enc.idoleEnCours = false;
}
function idolePhase(enc, e) {
  const n = e.idole, part = idoleRetire(enc, e);
  if (part > 0) n.reduc = (n.s3[0] || 0) * part; // ChargeEnd_AllDamageReduce : non dissipable (MonsterStatusConfig, sans CanDispel), il reste au changement de phase
  for (const x of n.ports) { x.broken = false; x.tough = x.toughMax; x.hp = x.max; }
  Object.assign(n, { flag: 1, attente: true, verrou: true, vuln: 0 });
  e.av = 0;
}
function idoleIA(s, e, CAP) {
  const n = e.idole, d = n.flag, p2 = e.phase >= 2;
  let cle;
  if (d === 3) cle = "Skill04";
  else if (d === -1) { n.flag = 0; cle = p2 ? "Skill02" : "Skill01"; }
  else if (d === 0) { n.flag = 1; cle = p2 ? "Skill01" : "Skill02"; }
  else if (d === 1) { n.flag = 2; cle = p2 ? "Skill02" : "Skill01"; }
  else if (e.oneMore) cle = p2 ? "Skill01" : "Skill02";
  else { n.flag = 3; cle = "Skill03"; }
  const c = capCle(e, CAP, cle);
  if (!c) return;
  noterRetard(e, c);
  if (cle === "Skill03") { idoleBoost(s, e); return; }
  if (cle === "Skill04") {
    for (const x of (n.boost && n.boost.ennemis) || []) if (x.alive) { x.viewers = (n.s4[2] || 1) + 1; x.av = Math.max(0, x.av - (n.s4[0] * 10000) / x.spd); }
    s.say(`${e.nom} : ${c.nom}`);
    return;
  }
  attaqueEnnemie(s, e, c);
}
/** Siphon du prana (Monster_XP_Elite02_02_IF_DirtyHPListener) : les PV perdus sous les attaques ennemies ne peuvent plus être soignés ; durée rétablie. */
function siphonApres(s, e, c, cibles, avant) {
  if (e.d.ia === "Monster_XP_Elite02_02_AI_IF.json" && c.cle === "Skill05") {
    for (const a of cibles) if (a && a.alive && !a.mem && s.malusAllie(a, { nom: "siphon", chance: c.params[2], controle: false, dot: false, dissipable: true })) {
      const l = a.malus[a.malus.length - 1];
      Object.assign(l, { type: "siphon", tours: c.params[1], src: e, part: Math.min(0.99, ((a.malus.find((m) => m !== l && m.type === "siphon") || {}).part || 0) + c.params[0]) });
      a.malus = a.malus.filter((m) => m === l || m.type !== "siphon");
      a.hp = Math.min(a.hp, a.max * (1 - l.part));
    }
    return;
  }
  for (const a of new Set(cibles)) {
    const l = a && a.alive && (a.malus || []).find((m) => m.type === "siphon");
    const perdu = l ? (avant.get(a) || 0) - a.hp / a.max : 0;
    if (perdu > 0 && l.src.alive) { l.part = Math.min(0.99, l.part + perdu); l.tours = 2; }
  }
}
const siphonPlafond = (a) => { const l = a.malus && a.malus.find((m) => m.type === "siphon"); return l ? a.max * (1 - l.part) : a.max; };

function encCoup0(s, x) {
  const enc = s.enc;
  const e = enc.slot(x.tgt);
  if (!e) return 0;
  x = malusCoup(s, e, x);
  if (e.intrication && x.attack) e.intrication.n = Math.min(5, e.intrication.n + 1); // Intrication : +1 cumul par attaque subie (5 max)
  if (x.attack && s.pcAction && e.iaMods && e.iaMods.has("Monster_W3_Sam_00_Enhance")) samFusion(s, e);
  const lvA = 80;
  const defm = (lvA + 20) / ((e.niv + 20) * Math.max(0, 1 - x.ign - (e.defBas ? e.defBas.v : 0) + (e.buffs.xuanGarde > 0 ? e.xuan.garde : 0)) + lvA + 20); // DÉF baissée par l'explosion d'un Poisson-dragon
  const res = Math.max(-1, Math.min(0.9, (e.res[x.elem] || 0) - x.pen - (enc.idole ? idolePen(enc, x) : 0)));
  const resm = 1 - res;
  const brm = e.broken ? 1 : 0.9;
  const mitig = 1; // Armure tenace : voir paDegatsSubis
  const bonusMode = (enc.cfg.bonusElem && enc.cfg.bonusElem[x.elem]) || 0; // bénédiction de l'étage (Turbulence mémorielle…)
  const bonusRoi = (s.buff === "opportun" && !x.ela && (x.kind === "fua" || x.kind === "ult") ? (e.broken ? 1 : 0.5) : 0) // Ombre : Moment opportun (StageAbility_085, attaques « Insert » et « Ultra »)
    + (enc.roi === "baiser" && !x.ela && (x.kind === "skill" || x.kind === "ult") ? 0.4 : 0) // Baiser de fin
    + (enc.roi === "extase" && x.ela && x.owner && x.owner === s.allies[0] ? 0.5 : 0) // Nuit d'extase (saison 10) : comidégâts du perso en position 1 +50 %
    + (enc.bonusType && !x.ela ? enc.bonusType[x.kind] || 0 : 0) // bénédiction de l'étage : DGT d'un type d'attaque
    + (enc.tempete && x.owner && x.owner.buffs && x.owner.buffs.tempete > 0 ? enc.tempete : 0); // Tempête purificatrice
  if (enc.cdUlt && x.kind === "ult" && x.crit > 1) x = { ...x, crit: x.crit + enc.cdUlt }; // DGT CRIT de l'ultime
  // Épiphanie du Cygne noir (version renforcée) : DGT subis +25 % par l'ennemi qui la porte, tous les DGT.
  const bsR = s.bsEpiTous && e.epi > 0 ? 0.25 : 0;
  const ames = enc.chevBoss && enc.chevBoss.chev.ames ? enc.chevBoss.chev.ames * enc.chevBoss.chev.cfg.ames.dgt : 0; // Renforcement de l'âme
  // Ferveur combative (Fiction pure « Fever ») : DGT subis +50 % (catégorie « vulnérabilité », additive avec les autres) ;
  // Délire / Fan de devinettes : DGT infligés +50 % (catégorie « bonus de DGT », additive, sans effet sur les comidégâts) ;
  // Euphorie : comidégâts subis +30 % (vulnérabilité).
  let dFev = 0, vFev = 0;
  if (enc.surge > 0) {
    const bf = enc.cfg.fever && enc.cfg.fever.buff;
    vFev = 0.5 + (bf === "euphorie" && x.ela ? 0.3 : 0);
    if (!x.ela && ((bf === "fan" && x.mem) || bf === "delire")) dFev = 0.5;
  }
  const mo = s.g.morsure === e && !x.ela && (x.kind === "basic" || x.o.commeBasique) && s.has("ellen") ? PJ(s.get("ellen"), "comp.valeur", nv(s.get("ellen"), 0.2, "BPSkill")) : 0; // Traces de morsure
  const va = vulnRencontre(enc, e) + mo; // « DGT subis » propres à l'ennemi (Rupture du boss, Frénésie) : même catégorie que les autres vulnérabilités
  const vTot = x.vuln + bsR + vFev;
  let d = x.base * x.m * (x.dmg + (x.ela ? 0 : bonusMode) + bonusRoi + dFev + (x.ela ? 0 : ames)) * x.crit * defm * resm * (x.vuln + bsR + vFev + va) * brm * x.over * x.tru * x.extra_mult * (x.o.extra2 || 1) * mitig;
  d *= facteurEnnemi(enc, e);
  if (e.aurora || e.pam) d *= auroraElem(enc, e, x.elem);
  if (e.aurora && x.attack) auroraFrappe(enc, e, x);
  if (e.voile && !x.ela && x.kind !== "dot") d *= 1 - e.voile;
  if (x.owner && x.owner.sommeil) d *= polluxSommeil(x);
  // Chevalier d'argent : DamageSplit (20 % sur la statue, 80 % au Chevalier). Désactivé (boss.json, partage.actif = false) : aucun fichier
  // du jeu ne pose WMMonster_W2_Argenti_00_IF_DamageSplit_Boss (seule occurrence : sa définition). Gardé pour un éventuel retour.
  // DoT compris : OnBeforeBeingHitAll se déclenche aussi pour les DGT sur la durée (d'autres capacités du jeu y filtrent
  // explicitement AttackTypes [DOT], ex. Level_RogueBuff_Ability_Sandworm_S1) et le partage du Chevalier n'a pas de filtre.
  const cb = e.invocateur && e.invocateur.chev && e.invocateur.alive && (!e.broken || globalThis.SPLIT_ALWAYS) ? e.invocateur : null;
  let partBoss = cb && cb.chev.cfg.partage.actif ? d * cb.chev.cfg.partage.boss : 0;
  // Les 80 % arrivent sur le Chevalier : il leur applique ses propres atténuations (Protection inébranlable −50 % hors Rupture /
  // +100 % en Rupture, état de défense, Égide, Frénésie), à la place de celles de la statue déjà comptées dans d.
  if (cb && !globalThis.SANS_RED_PART) partBoss *= (facteurEnnemi(enc, cb) * (vTot + vulnRencontre(enc, cb))) / Math.max(1e-9, facteurEnnemi(enc, e) * (vTot + va));
  // Le partage se fait avant DÉF, RÉS et réductions (OnBeforeBeingHitAll ; ByIsSplitDamage : la part transférée repasse par le calcul
  // du receveur ; même mécanisme que Fu Xuan, hsr.keqingmains.com/fu-xuan) : RÉS et état de Rupture du Chevalier, pas ceux de la statue.
  if (cb) partBoss *= ((1 - Math.max(-1, Math.min(0.9, (cb.res[x.elem] || 0) - x.pen))) / Math.max(1e-9, resm)) * ((cb.broken ? 1 : 0.9) / brm);
  if (partBoss) d *= cb.chev.cfg.partage.cible;
  if (enc.pa) d = paDegatsSubis(s, e, x, d);
  if (x.owner && x.owner.indigne) { const b = xuanDe(e); if (b && xuanBranche(e) !== 1 && xuanAura(enc, b, 1)) d *= 1 - b.xuan.p3[0]; } // aura du Vent hivernal
  if (e.barrierePleine && x.attack && x.owner && x.owner.lcTenebres && s.rand() < Math.min(1, x.owner.cr || 0) * x.owner.lcTenebres) {
    e.barrierePleine = false; // Retour aux ténèbres : un coup critique a une chance fixe de dissiper 1 bonus
    s.say(`${x.owner.name} dissipe la Barrière de ${e.nom}`);
  }
  if (e.barrierePleine && x.attack) {
    // Barrière (Gepard, « Champ d'aura de la garnison ») : annule tous les DGT sauf ceux sur la durée,
    // jusqu'à ce que l'unité soit attaquée — les DGT de cette attaque sont annulés aussi.
    const cle = `${s.t}|${x.owner ? x.owner.name : ""}|${x.kind || ""}`;
    if (e.barrierePleine === true) e.barrierePleine = cle;
    if (e.barrierePleine === cle) return 0;
    e.barrierePleine = false;
  }
  if (x.attack) reactionsAttaque(s, e, x);
  const four = e.bossData && e.bossData.four;
  if (four && e.alive && (x.kind === "dot" || x.attack)) {
    // Brasérosaure : +1 Chauffage du four par attaque subie (une fois par action) ou par DoT subi ;
    // au seuil, hors charge, il agit immédiatement (Allumage du four).
    const cle = `${s.t}|${x.owner ? x.owner.name : ""}|${x.kind || ""}`;
    if (x.kind === "dot" || e.dernierChauffage !== cle) {
      if (x.attack) e.dernierChauffage = cle;
      e.chauffage = (e.chauffage || 0) + 1;
      if (e.chauffage >= four.seuil && !e.fourCharge && !e.fourImmediat) { e.fourImmediat = true; (enc.contres ||= []).push(e); }
    }
  }
  // Robustesse et Rupture.
  if (x.attack && e.partageAvec && e.partageAvec.px && e.partageAvec.px.guide) guideRiposte(s, e, x);
  if (x.attack && e.interruption && e.canal === "cours" && !e.tutorat) { e.canal = "recreation"; s.say(`${e.nom} : Canal de récréation`); }
  if (x.tg > 0 && !(enc.pa && enc.pa.inebranlable) && !(e.barriere > 0) && !robProtegee(e)) {
    const faible = x.ignore_weak || s.hasWeak(e, x.elem) || x.o.faible;
    if (e.broken) {
      const sb = (x.owner.superRupture > 0 ? x.owner.superRupture : 0) + (s.has("fugue") ? PJ(s.get("fugue"), "talent.valeur", nv(s.get("fugue"), 1, "Talent")) : 0) + (s.g.soutienScene > 0 ? mchSuper(s) : 0)
        + (x.owner.name === "rappa" && x.owner.sceau && T(x.owner, 2) ? 0.6 : 0) + (s.has("dahlia") && dahPart(s, x.owner.name, x.kind) ? 0.6 : 0);
      if (sb) d += NIV80 * ((x.tg * x.brkEff) / 10) * (1 + x.owner.brk) * sb * defm * resm * (vTot + va) * facteurEnnemi(enc, e);
    } else if (faible) {
      e.tough -= x.tg * x.brkEff;
      if (e.tough <= 0) {
        if (globalThis.SOURCES) noterSource(x, d + partBoss, s, e, partBoss);
        enc.coupNormal = x.kind === "basic";
        enc.blesser(e, d, false, false, !!x.ela);
        enc.coupNormal = false;
        if (partBoss > 0 && cb.alive) enc.blesser(cb, partBoss, false, true, !!x.ela, true);
        if (e.alive) enc.casser(e, x.owner, x.elem);
        return d + partBoss;
      }
    }
  }
  if (globalThis.SOURCES) noterSource(x, d + partBoss, s, e, partBoss);
  enc.coupNormal = x.kind === "basic";
  enc.blesser(e, d, false, false, !!x.ela);
  enc.coupNormal = false;
  if (partBoss > 0 && cb.alive) enc.blesser(cb, partBoss, false, true, !!x.ela, true);
  return d + partBoss;
}


/* ------------------------------------------------------------------------------------------
 * Chevalier d'argent de la galanterie vertueuse (Ombre apocalyptique, saison 3022, nœud supplémentaire).
 * Valeurs : data/modes/boss.json (« chevalier »), lues dans Monster_W2_Argenti_00_Ability_IF / _IFEX,
 * Monster_W2_Argenti_00_AI_IF et StrongChallengeEX_Environment_Ability.
 * ------------------------------------------------------------------------------------------ */
const nbVivants = (enc) => enc.champ.filter((x) => x.alive).length; // AllDarkTeam vivants (Chevalier + statues)
const statuesDe = (enc, boss) => enc.champ.filter((x) => x.alive && x.invocateur === boss);

/** Cible de l'équipe : la statue qui provoque, sinon la cible du calcul commun (cibleAuto), sinon (hors tour d'allié) statue sous Protection ou Chevalier. */
function chevCible(enc, boss) {
  const ch = boss.chev;
  const v = enc.vivants().filter((x) => !x.inselectable);
  const statues = v.filter((x) => x.invocateur === boss);
  const bossOk = v.includes(boss);
  // Châtiment du bouclier (Skill15) : chaque statue du Bouclier provoque un allié (MCommon_CTRL_Taunt_ArgentiTotem_02_IF,
  // TargetSelectRestrict = la statue) ; « attaquez le boss après avoir éliminé l'unité qui vous provoque ».
  // Skill15_IF : statue 1 → allié en position 1, etc. ; un allié dont la statue est tombée est libre.
  const prov = globalThis.SANS_PROVOC ? [] : statues.filter((x) => x.provoque);
  if (prov.length) {
    const a = enc.s.acteur;
    const nom = a ? (a.mem && a.owner ? a.owner.name : a.name) : null;
    const sienne = prov.find((x) => x.provoque === nom);
    if (sienne) return sienne;
  }
  if (enc.cibleChev && enc.cibleChev.alive && v.includes(enc.cibleChev)) return enc.cibleChev; // ciblage commun du jeu (cibleAuto) au tour de l'allié
  if (bossOk && !(ch.protege && statues.length)) return boss;
  if (!statues.length) return bossOk ? boss : null;
  const elems = new Set(enc.s.allies.filter((a) => a.alive && !a.parti && !a.mem).map((a) => a.elem).filter(Boolean));
  const note = (x) => (x.broken ? 100 : 0) + [...x.faibles].filter((el) => elems.has(el)).length * 10 - x.hp / 1e8;
  statues.sort((a, b) => note(b) - note(a));
  return statues[0];
}

/** Multiplicateur propre au Chevalier et à ses statues : Égide stellaire, état de défense, Frénésie douce. */
function chevFacteur(enc, e) {
  const boss = e.chev ? e : e.invocateur;
  const ch = boss.chev;
  const c = ch.cfg;
  let f = 1 - c.egide.reduc * Math.min(c.egide.max, statuesDe(enc, boss).length);
  if (e === boss && ch.etat === "defense" && !e.broken) f *= 1 - c.etats.defense;
  return f;
}

/** Frénésie douce du Chevalier : AllDamageTypeTakenRatio +10 % par couche, à toute l'équipe ennemie. */
function chevFrenesie(enc, e) {
  const ch = (e.chev ? e : e.invocateur).chev;
  const c = ch.cfg;
  const t = enc.s.t - ch.t0;
  return t >= c.frenesie.debut ? c.frenesie.parCouche * Math.min(c.frenesie.max, 1 + Math.floor((t - c.frenesie.debut) / c.frenesie.intervalle)) : 0;
}

/** Boss_Enhance : à la Rupture, les autres ennemis sont éliminés (Argenti_KillAllMonsters). */
function chevTuerStatues(enc, boss) {
  const s = enc.s;
  for (const x of enc.champ) {
    if (x.alive && x.invocateur === boss) {
      x.alive = false; x.hp = 0;
      for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) delete s.dots[k];
    }
  }
  enc.champ = enc.champ.filter((x) => x.alive);
  boss.chev.protege = false;
  enc.cible = null;
}

/** Rupture du Chevalier : action portée à au moins 150 % de la jauge, statues éliminées, IA : AIFlag = 1 et posture inversée. */
function chevRupture(s, e) {
  const ch = e.chev;
  e.av = Math.max(e.av, (ch.cfg.armure.retardRupture * 10000) / e.spd);
  ch.etat = null;
  ch.a = 1;
  ch.S = ch.S >= 2 ? 1 : 2;
  e.inselectable = false;
  chevTuerStatues(s.enc, e);
}

/** Changement de phase (OnLimboWaitHeal) : KillAllMonsters, AIFlag = 1, SAIFlag = 3, Frénésie relancée. */
function chevPhase(s, e) {
  const ch = e.chev;
  chevTuerStatues(s.enc, e);
  ch.a = 1; ch.S = 3; ch.etat = null; ch.couronnes = 0; ch.t0 = s.t;
  e.inselectable = false;
}

/** Une statue tombe : moins de 5 ennemis vivants → la Protection est retirée. */
function chevStatueMorte(enc, st) {
  const ch = st.invocateur.chev;
  if (st.ame && st.nom !== ch.cfg.statues.honneur) ch.ames = (ch.ames || 0) + 1; // Renforcement de l'âme : toute l'équipe +5 % de DGT par statue (« L'Honneur » porte Power_Mute)
  if (nbVivants(enc) < ch.cfg.protection.vivants) ch.protege = false;
  if (nbVivants(enc) === 1) st.invocateur.inselectable = false; // Skill09_IF_BOSS_Modifier, OnListenCharacterDie : seul en jeu → de nouveau sélectionnable
  enc.cible = null;
  if (st.nom === ch.cfg.statues.lance) chevLanceMort(enc, st, ch.cfg.lanceMort);
  if (st.nom === ch.cfg.statues.bouclier) {
    // Monster_W2_ArgentiTotem_02_IF_SkillP01_Phase01 : bouclier de 10 % des PV max (302104202) à toute l'équipe, 2 tours.
    for (const a of enc.s.allies) if (a.alive && !a.parti) {
      a.shield = Math.max(0, (a.shield || 0) - ((a.buffs.statueB || 0) > 0 ? a.statueBv || 0 : 0));
      a.statueBv = 0.1 * a.max;
      a.shield += a.statueBv;
      a.buffs.statueB = 2;
    }
  }
}

/** Lectueuse, « Malédiction du savoir » [DGT infligés, DGT subis en moins, seuil de Panache] : MMonster_W5_JK_00_Power, posé dès l'arrivée. */
function ratDe(enc, e) {
  if (e.rat !== undefined) return e.rat;
  const CAP = enc.cfg.capacites || {};
  const c = (e.d.competences || []).map((id) => CAP[id]).find((k) => k && k.nom === "Malédiction du savoir");
  return (e.rat = c ? { atq: c.params[0], reduc: c.params[1], seuil: c.params[2] } : null);
}

/** Panache donné à la mort : Pommy en alliage et Lotus malfaisant (fixe), Pandarooporter (note selon les DGT du coup fatal / PV max). */
function panacheMort(enc, e) {
  const CAP = enc.cfg.capacites || {};
  for (const id of e.d.competences || []) {
    const c = CAP[id];
    if (!c) continue;
    if (c.nom === "Dysfonctionnement du circuit" || c.nom === "Raillerie fatale") gainPanache(enc.s, c.params[0]);
    else if (c.nom === "Gros plan grotesque") {
      // Monster_W5_Limao_00_Skill02_Phase02 : [seuil S, seuil A, Panache S, A, B, Allégresse S, A, B, tours]
      const [s1, s2, pS, pA, pB, aS, aA, aB, tours] = c.params;
      const part = (e.dernierCoup || 0) / e.max;
      const n = part >= s1 ? 0 : part >= s2 ? 1 : 2;
      gainPanache(enc.s, [pS, pA, pB][n]);
      const d = enc.s.dernierAttaquant;
      const a = d && d.mem ? d.owner : d;
      if (a && enc.s.allies.includes(a)) { a.photoAll = Math.max(a.buffs.photo > 0 ? a.photoAll || 0 : 0, [aS, aA, aB][n]); a.buffs.photo = tours; } // cumul « Multiple » ramené au meilleur : approche
    }
  }
}

/**
 * Autres effets au coup fatal, lus dans Config/ConfigAbility/Monster :
 *  - Limier doré (W2_Beast01_00) : SetActionDelay 0 sur @CasterAdjoinEntity ; Chien-bulle (W2_Beast01_03) : VIT +params[1] des voisins, params[0] tours ;
 *  - Masque de l'absence de pensée (XP_Minion03_00) : énergie à toute l'équipe ;
 *  - Distributeur de chance (W1_Mecha01_02) : ATQ normale ou DoT → PC ; compétence, suivi ou mnémesprit → énergie ; ultime → les deux ;
 *  - « L'Honneur » (W2_ArgentiTotem_01) : DGT du tueur +params[0] par cumul pendant params[3] tours (Âme libérée non suivie : 1 cumul).
 * Non simulés : Saignement du Chien-bulle, Éperon du tonnerre de l'Alchimiste.
 */
function effetsMort(enc, e) {
  const s = enc.s;
  const CAP = enc.cfg.capacites || {};
  const caps = (e.d.competences || []).map((id) => CAP[id]).filter(Boolean);
  const cap = (nom) => caps.find((c) => c.nom === nom);
  const i = enc.champ.indexOf(e);
  const voisins = () => [enc.champ[i - 1], enc.champ[i + 1]].filter((x) => x && x.alive && x !== e && !x.intouchable);
  const energie = (v) => { for (const a of s.allies) if (a.alive && !a.mem && a.energy !== null && a.energy !== undefined) s.gain(a, v); };
  if (cap("Hallali")) for (const x of voisins()) if (!x.broken) x.av = 0;
  const h = cap("Hyperglycémie");
  if (h) for (const x of voisins()) {
    if (!((x.buffs.sucre || 0) > 0)) { x.sucreV = h.params[1] * x.vitBase; changerVit(x, x.sucreV); }
    x.buffs.sucre = h.params[0];
  }
  const m = cap("Explosion d'énergie");
  if (m) energie(m.params[0]);
  const k = enc.explose ? null : enc.kindCoup;
  const pioche = cap("Mauvaise pioche"), gain = cap("Joli gain"), jackpot = cap("Jackpot !");
  if (pioche && gain && jackpot && k) {
    if (k === "ult") { s.gagnePC(jackpot.params[0]); energie(jackpot.params[1]); }
    else if (k === "basic" || k === "dot") s.gagnePC(pioche.params[0]);
    else energie(gain.params[0]);
  }
  const p = cap("Pierre de fondation effondrée");
  const a = s.dernierAttaquant;
  // Variante « _IF » (3021022, statues du Chevalier) : SkillP01 n'y pose aucun bonus au tueur (IF_SkillP01_Phase01 : MMonster_W2_Argenti_00_IF_Power_Trigger seul).
  if (p && e.d.id !== 3021022 && !(e.invocateur && e.invocateur.chev) && !enc.explose && a && a.alive && s.allies.includes(a)) {
    a.honneurV = p.params[0] * ((a.buffs.honneurMort || 0) > 0 ? Math.round((a.honneurV || 0) / p.params[0]) + p.params[1] : p.params[1]);
    a.buffs.honneurMort = p.params[3];
  }
}

/** Philosophe de la fureur divine, « Flamme de vie éternelle » [VIT, DGT, tours] : BookKillerListener (OnBeforeDying) renforce l'allié qui l'élimine. */
function philosopheMort(enc, e) {
  if (enc.explose) return;
  const CAP = enc.cfg.capacites || {};
  const c = (e.d.competences || []).map((id) => CAP[id]).find((k) => k && k.nom === "Flamme de vie éternelle");
  const d = enc.s.dernierAttaquant;
  const a = d && enc.s.allies.includes(d) ? d : null;
  if (!c || !a || !a.alive) return;
  const [vit, dgt, tours] = c.params;
  if (!((a.buffs.livre || 0) > 0)) { a.livreV = vit * (a.vitBase || a.spd); changerVit(a, a.livreV); }
  a.livreDgt = dgt;
  a.buffs.livre = tours;
}

/**
 * Explosions au coup fatal : DamageByAttackProperty sur @AllTeammate (ou @CasterAdjoinEntity), FormulaType ByMaxHP (PV max du mort),
 * StanceValue, posées par OnDeathrattle → TurnInsertAbility. Index dans les paramètres de la compétence :
 * part (PV max), rob (robustesse), def / vuln : [valeur, tours, chance de base].
 * Fichiers : Monster_W2_Mecha02_00 (Poisson-dragon), W2_Mecha02_02 (Servante des marées), SW_Minion01_00 à 03 (Aiguillons, Enfant du vide), W1_Mecha01_00 (Automate araignée).
 */
const EXPLOSIONS = {
  "Flamme de bougie": { elem: "fire", rob: 4, def: [2, 3, 1] },
  "Insupportable solitude de la Rivière des âmes": { elem: "ice", rob: 1 },
  "Élégie de l'entomon": { elem: "wind", rob: 5, vuln: [2, 3, 1], max: 4 },
  "Éloge de la décomposition": { elem: "quantum", rob: 5, vuln: [2, 3, 1], max: 4 },
  "Tel est le destin des bulles": { elem: "quantum", rob: 1, adj: true },
  Hyperglycémie: { elem: "phys", part: 5, robFixe: 30, adj: true }, // Chien-bulle (Monster_W2_Beast01_03_Skill02) : StanceValue 30 ; VIT dans effetsMort
  "Chaînes de destruction": { elem: "fire", rob: 1, adj: true },
};
export function explosionDe(e, CAP) {
  if (!CAP || e.sansExplosion) return null;
  if (e.explosion !== undefined) return e.explosion;
  e.explosion = null;
  for (const id of e.d.competences || []) {
    const c = CAP[id];
    const m = c && EXPLOSIONS[c.nom];
    if (m && c.params && c.params[0] > 0) { e.explosion = { ...m, id, nom: c.nom, part: c.params[m.part || 0], p: c.params, robV: m.robFixe || c.params[m.rob] || 0 }; break; }
  }
  return e.explosion;
}
/** DGT d'un ennemi à son propre camp : PV max de l'attaquant × part, DÉF, RÉS, robustesse intacte, réductions de la cible. */
function dgtCamp(enc, src, e, part, elem) {
  const lv = 200 + 10 * (src.d.niveau || 80);
  const def = lv / (lv + (e.d.def || 0) * (1 - (e.defBas ? e.defBas.v : 0)));
  const res = 1 - Math.max(-1, Math.min(0.9, e.res[elem] || 0));
  return src.max * part * def * res * (e.broken ? 1 : 0.9) * facteurEnnemi(enc, e) * (1 + vulnRencontre(enc, e));
}
function explosionFrappe(enc, src, e, x) {
  const d = dgtCamp(enc, src, e, x.part, x.elem);
  const casse = !e.broken && !(e.barriere > 0) && !robProtegee(e) && !(enc.pa && enc.pa.inebranlable) && e.faibles.has(x.elem) && x.robV > 0 && (e.tough -= x.robV / 3) <= 0;
  enc.blesser(e, d, false, true);
  if (!e.alive) return;
  if (casse && enc.s.dernierAttaquant) enc.casser(e, enc.s.dernierAttaquant, x.elem); // attribution au dernier attaquant : approche
  const m = x.def || x.vuln;
  if (m && enc.s.rand() < (x.p[m[2]] || 0) * (1 - (e.resEff || 0))) {
    if (x.def) e.defBas = { v: x.p[m[0]], t: x.p[m[1]] };
    else e.vulnMort = { v: x.p[m[0]], t: x.p[m[1]], n: Math.min(x.p[x.max] || 1, ((e.vulnMort && e.vulnMort.n) || 0) + 1) };
    return true;
  }
  return false;
}

/** Amour du destin fatal (ArgentiTotem_00_IF_SkillP01) : la Lance vaincue frappe @AllTeammate, donc le Chevalier et les autres statues. */
function chevLanceMort(enc, st, c) {
  if (!c) return;
  const [part, rob] = st.ame ? c.ame : c.base;
  const cibles = enc.champ.filter((x) => x.alive && x !== st);
  for (const e of cibles) {
    if (!e.alive || !enc.champ.includes(e)) continue; // éliminée entre-temps par une autre Lance
    const def = (200 + 10 * st.d.niveau) / (200 + 10 * st.d.niveau + (e.d.def || 0));
    const res = 1 - Math.max(-1, Math.min(0.9, e.res.phys || 0));
    const d = st.max * part * def * res * (e.broken ? 1 : 0.9) * facteurEnnemi(enc, e) * (1 + vulnRencontre(enc, e));
    const protege = robProtegee(e);
    const casse = !e.broken && !protege && e.faibles.has("phys") && (e.tough -= rob / 3) <= 0; // StanceValue 30 / 60 ; robustesse du moteur = valeur du jeu / 3
    enc.blesser(e, d, false, true);
    if (casse && e.alive && enc.s.dernierAttaquant) enc.casser(e, enc.s.dernierAttaquant, "phys");
  }
}

const capCle = (e, CAP, cle) => {
  const l = (e.d.competences || []).map((id) => CAP[id]).filter((c) => c && c.cle === cle);
  return l.find((c) => !c.phases || !c.phases.length || c.phases.includes(e.phase)) || l[0];
};

/** Invoque des statues (Argenti_SummonAllMonsters) : places libres du terrain, délais initiaux de la compétence. */
function chevInvoquer(s, e, genre, skill) {
  const enc = s.enc;
  const cf = e.chev.cfg;
  const nom = cf.statues[genre];
  const cle = (e.d.invocations || []).find((c) => enc.cfg.ennemis[c] && enc.cfg.ennemis[c].nom === nom);
  if (!cle) return;
  const r = cf.statues.delais[skill];
  const ordre = s.rand() < 0.5 ? [2, 3, 0, 1] : [3, 2, 1, 0]; // DelayRatio01, 02, 04, 03 (deux tirages à 50 %)
  let n = 0;
  for (const i of ordre) {
    if (nbVivants(enc) >= CHAMP_MAX) break;
    const st = enc.creer({ d: enc.cfg.ennemis[cle], cle }, true);
    st.invocateur = e;
    st.av = (10000 / st.spd) * r[i];
    const ib = enc.champ.indexOf(e);
    const g = enc.champ.slice(0, ib).filter((x) => x.alive).length;
    const d = enc.champ.slice(ib + 1).filter((x) => x.alive).length;
    if (g <= d) enc.champ.splice(ib, 0, st); else enc.champ.push(st);
    n += 1;
  }
  if (skill !== "Skill12") {
    // Skill11 / Skill13 : Sword01-04 (Argenti_AddWeaknessToAllSummons) sur les statues, de gauche à droite.
    let k = 0;
    for (const st of enc.champ) {
      if (!st.alive || st.invocateur !== e) continue;
      const pair = cf.statues.faiblesses[k % cf.statues.faiblesses.length];
      k += 1;
      st.faibles = new Set(pair);
      st.res = { ...(st.d.res || {}) };
      for (const el of pair) st.res[el] = (st.res[el] || 0) + cf.statues.resFaiblesse;
    }
  }
  s.say(`${e.nom} : ${n} statue(s) invoquée(s) (${nom})`);
}

/** Sortie de Rupture d'une statue (DispelStatus Break) : robustesse rétablie, partage des DGT de nouveau actif. */
function chevSortieRupture(st) {
  if (!st.broken) return;
  st.broken = false;
  st.tough = st.toughMax;
}

/** Âme libérée (MMonster_W2_Argenti_00_IF_Power) : posée sur une statue, elle dissipe aussi sa Rupture (OnStack). */
function chevAme(st) {
  st.ame = true;
  chevSortieRupture(st);
}

/** PowerAdd : autant de statues que MDF_IF_BOSS_AllPowerFlag (1 en phase 1, +3 en phase 2), celles dont l'action est la plus lointaine d'abord. */
function chevAmes(s, e) {
  const c = e.chev.cfg.ames;
  const l = statuesDe(s.enc, e).filter((x) => !x.ame).sort((a, b) => b.av - a.av);
  for (const st of l.slice(0, e.phase >= 2 ? c.phase2 : c.phase1)) chevAme(st);
}

/** Diadème de protection (statue du Bouclier) : bouclier de 15 % de ses PV max, 25 % avec Âme libérée ; Stacking Replace. */
function chevBouclier(st, cf) {
  st.bouclierSt = st.max * (st.ame ? cf.diademe.ame : cf.diademe.base);
}

/** Capacité du Chevalier. */
function chevCapacite(s, e, c, CAP) {
  noterRetard(e, c);
  const ch = e.chev;
  const enc = s.enc;
  const cf = ch.cfg;
  const tous = (nom, mult, energie) => attaqueEnnemie(s, e, { nom, cible: "tous", elem: "phys", params: [mult], texte: "", energie: energie ?? 5, cle: c.cle });
  switch (c.cle) {
    case "Skill11":
      if (statuesDe(enc, e).filter((x) => x.nom === cf.statues.lance).length >= 4) return chevCapacite(s, e, capCle(e, CAP, "Skill14") || c, CAP);
      chevInvoquer(s, e, "lance", "Skill11");
      ch.etat = "defense";
      ch.protege = nbVivants(enc) === cf.protection.vivants; // MMonster_W2_Argenti_00_IF_Protect
      chevAmes(s, e);
      return;
    case "Skill12":
      chevInvoquer(s, e, "bouclier", "Skill12");
      ch.premiereEpee = true;
      chevAmes(s, e);
      ch.etat = "attaque";
      return;
    case "Skill13":
      chevInvoquer(s, e, "honneur", "Skill13");
      ch.premiereEpee = true;
      for (const st of statuesDe(enc, e)) chevAme(st); // PowerAddMax : toutes les statues
      ch.etat = "ultra";
      return;
    case "Skill14":
      // Skill14_IF_Phase02 : AssistSkill01 de chaque statue de la Lance → DispelStatus [STAT_CTRL, DisableAction, Break] : elle sort de Rupture (partage rétabli par OnListenEndBreak).
      for (const st of statuesDe(enc, e)) if (st.nom === cf.statues.lance) chevSortieRupture(st);
      if (ch.premiereEpee) ch.premiereEpee = false; else chevAmes(s, e); // Sword_FirstFlag
      tous(c.nom, (cf.balayage.coups * c.params[0]) / cf.balayage.diviseur, (cf.balayage.coups * c.energie) / cf.balayage.diviseur); // SPHitRatio = 0,0625 par frappe : 40 × 4 / 16 = 10 d'énergie
      return;
    case "Skill15": {
      // Châtiment du bouclier : la statue n° i provoque l'allié en position i, prend la faiblesse de son élément et se protège (Diadème de protection).
      const al = s.allies.filter((a) => a.alive && !a.parti && !a.mem && a.elem);
      let i = 0;
      for (const st of statuesDe(enc, e)) {
        if (st.nom !== cf.statues.bouclier || !al.length) continue;
        const a = al[i] || al[Math.floor(s.rand() * al.length)];
        i += 1;
        st.faibles = new Set([a.elem]);
        st.res = { ...(st.d.res || {}) };
        st.res[a.elem] = (st.res[a.elem] || 0) + cf.statues.resFaiblesse;
        st.provoque = a.name;
        chevBouclier(st, cf);
      }
      enc.cible = null;
      s.say(`${e.nom} : ${c.nom}`);
      return;
    }
    case "Skill16":
      ch.etat = null;
      chevTuerStatues(enc, e); // Monster_W2_Argenti_00_Skill16_IF_Phase02 : ForceKill @AllTeammate (sans récompense de mise à mort)
      ch.protege = false;
      s.say(`${e.nom} : ${c.nom}`);
      return;
    case "Skill09":
      e.inselectable = true;
      s.say(`${e.nom} : ${c.nom} (non sélectionnable)`);
      return;
    case "Skill10": {
      const m = cf.destin.base + cf.destin.parCouronne * ch.couronnes;
      ch.couronnes = 0;
      e.inselectable = false;
      tous(c.nom, m, c.energie);
      return;
    }
    default:
      attaqueEnnemie(s, e, c);
  }
}

/** IA du Chevalier : Monster_W2_Argenti_00_AI_IF (AIFlag / SAIFlag), OneMore = une action supplémentaire par tour. */
function chevIA(s, e, CAP) {
  const ch = e.chev;
  const enc = s.enc;
  const om = () => { e.oneMoreAjout = true; };
  const n5 = () => nbVivants(enc) >= 5;
  const seul = () => nbVivants(enc) === 1;
  const p2 = e.phase >= 2;
  let cle;
  const g = ch.S >= 3 ? (p2 ? 3 : 1) : ch.S;
  if (g === 1) {
    switch (ch.a) {
      case 9: om(); ch.a = 2; cle = "Skill11"; break;
      case 2: ch.a = 11; cle = "Skill14"; break;
      case 11: ch.a = 12; cle = n5() ? "Skill14" : "Skill11"; break;
      case 12: ch.a = 21; cle = "Skill01"; break;
      case 21: ch.a = 22; cle = n5() ? "Skill14" : "Skill11"; break;
      case 22: ch.a = 31; cle = "Skill01"; break;
      case 31: om(); ch.a = 1; ch.S = p2 ? 3 : 2; cle = seul() ? "Skill01" : "Skill16"; break;
      default: ch.a = 2; cle = "Skill11";
    }
  } else if (g === 2) {
    switch (ch.a) {
      case 2: ch.a = 11; cle = "Skill15"; break;
      case 11: ch.a = 12; cle = "Skill02"; break;
      case 12: ch.a = 21; cle = "Skill05"; break;
      case 21: ch.a = 22; cle = "Skill02"; break;
      case 22: ch.a = 31; cle = "Skill05"; break;
      case 31: om(); ch.a = 9; ch.S = 1; cle = seul() ? "Skill01" : "Skill16"; break;
      default: om(); ch.a = 2; cle = "Skill12";
    }
  } else {
    switch (ch.a) {
      case 2: if (!e.oneMore) { ch.a = 3; cle = "Skill09"; } else { ch.a = 2; cle = "Skill01"; } break;
      case 3: om(); ch.a = 31; cle = "Skill10"; break;
      case 31: om(); ch.a = 1; ch.S = ch.S === 3 ? 2 : 1; cle = seul() ? "Skill01" : "Skill16"; break;
      default: om(); ch.a = 2; cle = "Skill13";
    }
  }
  const c = capCle(e, CAP, cle);
  if (c) chevCapacite(s, e, c, CAP);
}

const estBoss = (e) => (e.d.rang === "LittleBoss" || e.d.rang === "BigBoss") && !e.terrain; // Modo (terrain secondaire) : aucune Protection inébranlable
/**
 * Multiplicateur propre à l'ennemi : calage global (cfg.facteur, voir data/modes/calage.json) et,
 * en Ombre apocalyptique, Protection inébranlable du boss (−50 % hors Rupture, +100 % en Rupture).
 */
/**
 * Règles communes aux boss de l'Ombre (StrongChallengeEX_Environment_Ability.json, paramètres SkillEX01 / EX04 / EX05 du boss) :
 *   - SuperArmorController : à la Rupture, prochaine action à 150 % de jauge au moins (SkillEX01[2]) ;
 *   - SoftFrenzyController : après EX05[0] (400 AV) puis tous les EX05[1] (200 AV), DGT subis +EX05[3] pour toute l'équipe ennemie, EX05[2] cumuls ;
 *     le compteur repart à chaque phase ;
 *   - WeaknessCount (Cocolia, Guide, Destructeur d'étoiles, difficulté 4) : DGT subis −EX04[0], plus EX04[1] par faiblesse.
 * Approche : pour Feixiao, le délai SkillEX06 change selon la Rupture ; le premier est gardé.
 */
const OMBRE_FAIBLESSES = new Set([100401404, 401403604, 801501204]);
/** Première phrase des Braises : effets à la Rupture (MStrongChallengeEX_BEMark_SP, _BP, _ActionDelay, _HP, _DispelCTRL). */
export function effetsBraises(texte) {
  const l = texte.split("\n").find((x) => /Protection inébranlable/.test(x)) || "";
  return {
    ults: /activ\w* leurs? ultimes?|ultimes sont activés/.test(l),
    pc: /points de compétence/.test(l),
    avance: /avanc|agissent immédiatement/.test(l),
    pv: /(?:restaure|récupèrent) (?:leurs|des) PV|récupèrent des PV/.test(l),
    controle: /contrôle/.test(l),
  };
}
/** StrongChallengeEX_Test_StageAbility_001_EX_BeingBreak : PV à 100 %, jauges pleines, +5 PC, actions avancées de 100 %, contrôles dissipés. */
function braisesRupture(s, br) {
  if (br.pv) for (const a of s.allies) if (a.alive) s.heal(a, a.max);
  if (br.ults) remplirJauges(s);
  if (br.pc) s.sp = Math.max(s.sp, Math.min(s.spMax || 5, s.sp + 5));
  if (br.avance) for (const a of s.allies) if (a.alive && !a.parti && a !== s.acteur) fwd(s, a, 1); // approche : l'allié qui agit n'est pas avancé
  if (br.controle) for (const a of s.allies) for (const m of (a.malus || []).slice()) if (m.controle) {
    a.malus.splice(a.malus.indexOf(m), 1);
    if (m.vit) changerVit(a, m.vit);
  }
}
/**
 * « Active leur ultime » (MStrongChallengeEX_BEMark_SP, StrongChallengeEX_Environment_Ability.json) : ModifySPNew / ModifySpecialSP de
 * MaxSP − CurrentSP. La jauge est remplie, l'ultime n'est pas gratuit : il part ensuite normalement et consomme son coût. IgnoreBlock pour
 * les jauges spéciales. Maximums : AvatarConfig SPNeed. Louve d'argent Niv. 999 déjà transformée : non remplie (approche).
 */
export function remplirJauges(s, sauf = null) {
  for (const a of s.allies) {
    if (a === sauf || !a.alive || a.parti || a.mem) continue;
    if (a.energy !== null && a.energy !== undefined) a.energy = Math.max(a.energy, a.ecost || 0);
    else if (a.name === "castorice") s.g.newbud = Math.max(s.g.newbud, NW_MAX);
    else if (a.name === "acheron") a.stacks = Math.max(a.stacks || 0, 9);
    else if (a.name === "feixiao") a.stacks = Math.max(a.stacks || 0, 12);
    else if (a.name === "phainon") a.flammes = Math.max(a.flammes || 0, 12);
    else if (a.name === "cyrene") a.remi = Math.max(a.remi || 0, 24);
    else if (a.name === "aion") a.souh = Math.max(a.souh || 0, 8);
    if (a.name === "sw999" && !a.mvp) a.score = Math.max(a.score || 0, 60);
  }
  s.say("jauges d'ultime remplies");
}
function bossOmbre(enc, e) {
  if (e.bossData && e.bossData.lavage && e.bossData.lavage.pommy && !globalThis.SANS_POMMY) pamEntree(enc, e);
  const ex6 = polluxP(enc, e, "SkillEX06");
  enc.exOmbre = {
    boss: e, t0: enc.s.t,
    retard: ex6[0] || polluxP(enc, e, "SkillEX01")[2] || 0,
    frenesie: polluxP(enc, e, "SkillEX05"),
    faiblesses: OMBRE_FAIBLESSES.has(e.d.id) ? polluxP(enc, e, "SkillEX04") : null,
  };
}
function frenesieOmbre(enc) {
  const x = enc.exOmbre;
  const [debut, pas, max, par] = x.frenesie;
  const t = enc.s.t - x.t0;
  return par && t >= debut * 10 ? par * Math.min(max, 1 + Math.floor((t - debut * 10) / (pas * 10))) : 0;
}
/** Part des DGT retirée par WeaknessCount (négative : DGT en plus) ; posé sur le boss et ses invocations. */
function faiblessesOmbre(enc, e) {
  const x = enc.exOmbre;
  if (!x || !x.faiblesses || !x.faiblesses.length || !(e === x.boss || e.invocateur === x.boss)) return 0;
  return x.faiblesses[0] - x.faiblesses[1] * e.faibles.size;
}
function vulnRencontre(enc, e) {
  let v = 0;
  if (e.zandar) v += e.zandar.vuln * e.zandar.formes; // Formule de transfiguration : un cumul par changement de forme
  if (enc.cfg.inebranlable && estBoss(e) && e.broken) v += 1; // MCommon_SuperArmorBreak_IF : AllDamageTypeTakenRatio +100 % (StrongChallengeEX_Environment_Ability)
  if (e.ruptureSpeciale && e.broken) v += e.ruptureSpeciale.vuln;
  if (e.chev || (e.invocateur && e.invocateur.chev)) v += chevFrenesie(enc, e);
  else if (enc.exOmbre) v += frenesieOmbre(enc) + Math.max(0, -faiblessesOmbre(enc, e));
  if (e.aTerre) v += MECANOIDE.vuln;
  if (e.mdeVuln) v += e.mdeVuln; // Maîtresse de la domination : l'autre invocation est morte
  if (e.aurora && e.aurora.faible > 0) v += e.aurora.vuln; // Découragement
  { const px = e.px || (e.partageAvec && e.partageAvec.px); if (px && px.guide) v += guideVuln(enc, e, px); }
  if (e.essaimVuln) v += e.essaimVuln; // Cauchemar de l'Essaim : fin de la Réplication
  if (e.vulnRock) v += e.vulnRock.v; // Rockeur : charge annulée
  if (e.invocateur && e.invocateur.xuan && e.invocateur.broken) v += e.invocateur.xuan.ex1[1] || 0; // MinionsSuperArmorBreak
  if (e.vulnMort) v += e.vulnMort.v * e.vulnMort.n; // Aiguillon éliminé
  { const b = enc.idole && idoleDe(e); if (b) v += idoleVuln(b, e); }
  return v;
}

/**
 * Pollux, Cadavre d'Aile du néant (Config/ConfigAbility/Monster/Monster_W4_Pollux_00_Ability et _PolluxPart_00_Ability) :
 *   - DGT subis −PassiveSkill02[4] (0,9) par Pollux et ses deux Longs bras, jusqu'au premier Parfum de mort de chaque phase ;
 *   - PV partagés avec les bras (DefineHPSharedGroup) ;
 *   - Bulle de désespoir (_EnergyValue) : + part des PV max perdue par un allié (mnémesprits compris) × PassiveSkill01[2] (0,45), hors
 *     Parfum de mort ; pleine : une seule action au tour suivant (OneMorePerTurn retiré), action avancée de PassiveSkill01[3], AIFlag 100 ;
 *   - Mort dans la souffrance (Skill05) : alliés à 1 PV, Sommeil profond, Parfum de mort, action suivante retardée de Skill05[2], bras de Skill05[3] ;
 *   - Parfum de mort : jauge = PassiveSkill02[0] × PV max, qui baisse des DGT subis (les PV baissent aussi) et soigne l'équipe
 *     (PassiveSkill02[1] × part retirée) ; vide : Pollux perd PassiveSkill02[3] de ses PV max, soin complet (PassiveSkill02[2]), action
 *     retardée de PassiveSkill01[4] ; VIT +Skill05[0] par tour joué.
 * Approches : fin de jauge jouée aussitôt (le jeu l'insère à la fin de l'action) ; blocage des avances et retards en phase 2 non suivi.
 */
const POLLUX_IA = "Monster_W4_Pollux_00_AI.json";
/**
 * Maîtresse de la domination (Ombre apocalyptique, Monster_W2_Kafka_00_IFEX_Ability.json) :
 *   - Monster_W2_Kafka_00_IF03_Summon : MDF_Wait +1 au début du combat et à chaque début de tour du boss resté seul ; à 2, deux élites arrivent
 *     (phase 1 : 800302201 et 800301201 ; phase 2 : 300301401 et 301301201, aussitôt après le changement de phase) ; délais : SkillIF01 ;
 *   - SummonHitDamageSplit : chaque PV perdu par une invocation est aussi retiré au boss (LoseHP, sans réduction) ;
 *   - mort d'une invocation : robustesse du boss −SkillEX02[0], ses faiblesses passent à l'autre, qui subit +SkillEX02[3] de DGT et gagne
 *     SkillEX02[4] de VIT (SummonFenzy) ; Rupture d'une invocation : action retardée de SkillEX02[2], OneMorePerTurn retiré ;
 *   - MMonster_W2_Kafka_IF_EnemyCount (HardLevel ≥ 3) : tous les ennemis réduisent les DGT subis de SkillEX03[0] par invocation vivante.
 * Faiblesses des invocations : les deux éléments sans RÉS (données du monstre), non remplies dans les fiches.
 * Non simulé : attaques d'assistance (Skill05 / Skill07, Pursuit), qui ne touchent que les alliés.
 */
const KAFKA_IA = "Monster_W2_Kafka_00_IF03_AI.json";
const KAFKA_INVOC = { 800302201: ["phys", "imag"], 800301201: ["fire", "wind"], 300301401: ["phys", "imag"], 301301201: ["fire", "wind"] };
function maitresseEntree(enc, e) {
  const p = polluxP(enc, e, "SkillEX02"), d = polluxP(enc, e, "SkillIF01");
  e.mde = { attente: 1, rob: (p[0] || 240) / 3, retard: p[2] ?? 1, vuln: p[3] ?? 0.5, vit: p[4] ?? 0.5, delais: [d[4] ?? 0.75, d[5] ?? 1.25],
    reduc: e.d.id % 10 >= 3 ? polluxP(enc, e, "SkillEX03")[0] || 0 : 0 };
}
const maitresseInvocs = (enc, e) => enc.champ.filter((x) => x.alive && x.invocateur === e);
function maitresseInvoque(enc, e) {
  const l = (e.d.invocations || []).slice(e.phase >= 2 ? 2 : 0, e.phase >= 2 ? 4 : 2);
  l.forEach((cle, i) => {
    const x = enc.invoquerCle(cle, e);
    if (!x) return;
    x.faibles = new Set(KAFKA_INVOC[x.d.id] || []);
    x.av = ((e.phase >= 2 ? [0, 0.75][i] : e.mde.delais[i]) * 10000) / x.spd;
  });
  e.mde.attente = 0;
  if (e.iaEtat) e.iaEtat.vars.AIFlag = 1;
}
/** OnPhase1 du boss. */
function maitresseTour(enc, e) {
  if (maitresseInvocs(enc, e).length) return;
  if (e.mde.attente >= 2) maitresseInvoque(enc, e);
  else e.mde.attente += 1;
}
function maitressePhase(enc, e) {
  for (const x of maitresseInvocs(enc, e)) {
    x.alive = false; x.hp = 0; // ForceKill sans effet de mort
    for (const [k, d] of Object.entries(enc.s.dots)) if (d.ennemi === x) delete enc.s.dots[k];
  }
  enc.champ = enc.champ.filter((x) => x.alive);
  enc.cible = null;
  maitresseInvoque(enc, e);
  e.av = 0;
}
function maitresseInvocMorte(enc, e, x) {
  for (const y of maitresseInvocs(enc, e)) {
    for (const f of x.faibles) y.faibles.add(f);
    y.mdeVuln = e.mde.vuln;
    changerVit(y, e.mde.vit * y.vitBase);
  }
  if (e.broken || !(e.tough > 0)) return;
  e.tough = Math.max(0, e.tough - e.mde.rob);
  if (e.tough <= 0) enc.casser(e, null, null);
}
/* --- Crâne divin de l'indulgence, Roi de l'Arbitrage 12 (jeu 4.8) ---
 * Lu dans Monster_W5_Gluttony_00_Ability / _01_Ability, GlobalModifier_Common_Gluttony, Monster_W5_Gluttony_00_AI et BattleEventSkillConfig 6005101 :
 *   - deux mains à PV partagés avec le boss (DefineHPSharedGroup), sorties de Rupture et de contrôle à chaque tour du boss ;
 *   - phase 1, Jeu de mains ! : un allié est caché dans une Grande main du destin sur 2 (sur 4 les fois suivantes) ; il n'agit plus (jauge figée) et n'est
 *     plus ciblable, les mains d'origine non plus, et le boss n'a plus qu'une action par tour. L'auto-combat vise d'abord ces mains (STAT_AITargetHigherPriority) ;
 *     au premier coup reçu, la mauvaise passe en dernier. Bonne main détruite : allié libéré, +P2 Panaches, PÉN de RÉS +P3 pendant P4 tours ;
 *     mauvaise main : DGT de P5 × ATQ à tous. Moment d'Aha : l'auto-combat désigne la bonne main (BattleEvent20053_AutoLock). Sinon Mort et vol à
 *     la tire (P1 × ATQ) au tour suivant. La Rupture du boss met fin au jeu ;
 *   - phase 2 : Roulette (P1 × 2^n × ATQ par tir, explosion à 33 % × n : P2 × 2^n des PV max du boss, +P6 Panaches) ; À ton tour ! : tirer = P1 × 2^n des PV max
 *     du boss, explosion à 33 % × n − min(0,5 % × Panache, 40 %) = P2 × 2^n des PV max perdus et énergie vidée ; l'auto-combat (_AI_ShouldGiveUp) s'arrête
 *     quand un joueur ne survivrait pas. Instant d'indulgence (VIT 100) : libère le boss, comidégâts à tous ;
 *   - Désir primitif dévorant : au coup fatal de la phase 2, PV rendus (× P5) puis Engouffrement (voir blesser) jusqu'à P1 supprimé ;
 *   - phase 3 : PV × 2,35, VIT × 200/160, une action par tour. Démence contre Panache (plus consommé) : Démence en tête, DGT du boss +10 % et chaque attaque
 *     retire des PV max ; Panache en tête, toute l'équipe avance de 50 %, taux CRIT +100 %. Tous les 35 % de PV perdus, Larmes nées pour mourir (ou Farce
 *     délirante, chargée) tout de suite. Assistance (BattleEvent 60051) : 8 % d'énergie par capacité alliée ; à 100, 4 % des PV max, 15 de robustesse, +66 Panaches ;
 *     DGT finaux de l'équipe +0,2 % par Panache.
 */
const INDULGENCE_IA = "Monster_W5_Gluttony_00_AI.json";
const INDULGENCE_BE = { vit: 100, assistDgt: 0.04, assistRob: 5 }; // BattleEventConfig 20043 ; BattleEventSkillConfig 6005101 [0,04 ; 15]
const glutP = (enc, e, cle) => polluxP(enc, e, cle);
function glutCap(s, e, cle) {
  const CAP = s.enc.cfg.capacites || {};
  return (e.d.competences || []).map((id) => CAP[id]).find((x) => x && x.cle === cle);
}
function glutEntree(enc, e) {
  if (!glutP(enc, e, "Skill03").length) return;
  e.glut = { jeu: null, premiere1: true, premiere2: true, mains: [], perdu: 0, demence: 0, tete: null, charge: 0, energie: 0, insere: false, folie: new Map() };
  enc.glut = e;
  for (const cle of e.d.invocations || []) {
    const d = enc.cfg.ennemis && enc.cfg.ennemis[cle];
    if (!d) continue;
    const m = enc.creer({ d, cle }, true);
    m.partageAvec = e; m.invocateur = e; m.horsPlace = true; m.av = Infinity; m.glutBras = true;
    e.glut.mains.push(m);
  }
  const [g, dr] = e.glut.mains, i = enc.champ.indexOf(e);
  if (g) enc.champ.splice(i, 0, g);
  if (dr) enc.champ.push(dr);
}
/** OnAllowAction / OnEndBreak du boss : ses mains sortent de Rupture. */
function glutTour(enc, e) {
  for (const m of e.glut.mains) if (m.alive && m.broken) { m.broken = false; m.tough = m.toughMax; m.av = Infinity; }
  for (const m of e.glut.mains) m.av = Infinity;
}
const glutRetire = (enc, l) => {
  for (const x of l) {
    x.alive = false; x.hp = 0;
    for (const [k, d] of Object.entries(enc.s.dots)) if (d.ennemi === x) delete enc.s.dots[k];
  }
  enc.champ = enc.champ.filter((x) => x.alive);
  if (l.includes(enc.cible)) enc.cible = null;
};
function glutJeu(s, e) {
  const enc = s.enc, g = e.glut;
  const live = s.cibles().filter((a) => !a.mem && s.allies.includes(a));
  if (!live.length) return;
  const cible = s.cibleBoss(live);
  const cles = (g.premiere1 ? [0, 1] : [0, 0, 1, 1]).map((i) => Object.keys(enc.cfg.ennemis).find((k) => k.startsWith(`50320${2 + i}301@`) && k.split("@")[1] === e.cle.split("@")[1]));
  const bonne = Math.floor(s.rand() * cles.length);
  const tasses = [];
  cles.forEach((cle, i) => {
    const d = cle && enc.cfg.ennemis[cle];
    if (!d) return;
    const x = enc.creer({ d, cle }, true);
    x.invocateur = e; x.horsPlace = true; x.av = Infinity; x.priorite = 1; x.tasse = i === bonne ? "bonne" : "mauvaise";
    x.faibles = new Set([...x.faibles, ...e.faibles]); // InheritSummonerWeakness
    tasses.push(x);
  });
  if (!tasses.length) return;
  const demi = Math.ceil(tasses.length / 2);
  enc.champ.unshift(...tasses.slice(0, demi));
  enc.champ.push(...tasses.slice(demi));
  g.premiere1 = false;
  g.jeu = { cible, tasses };
  cible.parti = true;
  for (const m of g.mains) { m.intouchable = true; m.inselectable = true; }
  e.omRetire = true;
  enc.cible = tasses[0];
  s.say(`${e.nom} : Jeu de mains ! (${cible.name} caché dans une main sur ${tasses.length})`);
  if (!s.cibles().some((a) => !a.mem && s.allies.includes(a))) { glutVol(s, e); }
}
function glutFinJeu(enc, e) {
  const g = e.glut, j = g.jeu;
  if (!j) return;
  g.jeu = null;
  j.cible.parti = false;
  for (const m of g.mains) { m.intouchable = false; m.inselectable = false; }
  glutRetire(enc, j.tasses.filter((x) => x.alive));
  e.omRetire = false;
  if (e.iaEtat) e.iaEtat.vars.AIFlag = 4;
  enc.cible = null;
}
/** Mort et vol à la tire : P1 × ATQ à l'allié caché, puis fin du jeu. */
function glutVol(s, e) {
  const j = e.glut.jeu;
  if (!j) return;
  const c = glutCap(s, e, "Skill04"), a = j.cible;
  a.parti = false;
  if (a.alive) glutFrappe(s, e, c, glutP(s.enc, e, "Skill03")[0], a);
  glutFinJeu(s.enc, e);
}
/** Une attaque avec le multiplicateur donné ; « a » = cible unique imposée. */
function glutFrappe(s, e, c, mult, a = null) {
  const g = e.glut, k = g.tete === "demence" ? 1 + glutP(s.enc, e, "PassiveSkill03")[0] : 1;
  if (a) e.verrou = a;
  attaqueEnnemie(s, e, { ...c, elem: "quantum", params: [mult * k], mult: undefined, adj: undefined, coups: undefined, texte: a ? "Inflige des DGT quantiques à une cible." : "Inflige des DGT quantiques à toutes les cibles.", cible: a ? "unique" : "tous" });
  if (g.tete === "demence") for (const x of s.equipe()) if (x.alive && !x.parti) glutFolie(s, e, x, glutP(s.enc, e, "PassiveSkill03")[5]);
}
/** Crazy : part des PV max retirée (DirtyHPRatio). */
function glutFolie(s, e, x, d) {
  const f = e.glut.folie, v = f.get(x) || { n: 0, max0: x.max };
  const n = Math.max(0, Math.min(0.95, v.n + d));
  x.max -= (n - v.n) * v.max0;
  x.hp = Math.min(x.hp, x.max);
  if (n > 0) f.set(x, { n, max0: v.max0 }); else f.delete(x);
}
/** Coup reçu par une Grande main du destin (serrée), une fois par attaque. */
function glutTasseTouchee(enc, x) {
  const e = x.invocateur, j = e.glut && e.glut.jeu;
  if (!j) return;
  const cle = `${enc.cleAction()}|${enc.s.nActions || 0}`;
  if (x.toucheeCle === cle) return;
  x.toucheeCle = cle;
  for (const y of j.tasses) y.priorite = y.tasse === "bonne" ? 1 : -1;
  if (x.tasse === "bonne" && j.cible.alive) enc.s.lose(j.cible, Math.min(glutP(enc, e, "Skill03")[5] * j.cible.max, Math.max(0, j.cible.hp + (j.cible.shield || 0) - 1)));
  if (!enc.cible || enc.cible.priorite === -1) enc.cible = j.tasses.find((y) => y.alive && y.tasse === "bonne") || enc.cible;
}
function glutTasseMorte(enc, x) {
  const e = x.invocateur, s = enc.s, p = glutP(enc, e, "Skill03");
  if (!e.glut || !e.glut.jeu) return;
  if (x.tasse === "bonne") {
    glutFinJeu(enc, e);
    gainPanache(s, p[1]);
    for (const a of s.equipe()) { a.buffs.glutPen = p[3]; a.glutPenV = p[2]; }
    s.say(`${e.nom} : bonne main détruite (+${p[1]} Panaches, PÉN de RÉS +${Math.round(p[2] * 100)} %)`);
  } else {
    s.say(`${e.nom} : mauvaise main détruite`);
    glutFrappe(s, e, glutCap(s, e, "Skill03"), p[4]);
  }
}
/** Après l'action d'Aha : l'auto-combat désigne la bonne main. */
function glutAha(s) {
  const e = s.enc && s.enc.glut, j = e && e.alive && e.glut.jeu;
  const x = j && j.tasses.find((y) => y.alive && y.tasse === "bonne");
  if (x) { x.alive = false; x.hp = 0; glutTasseMorte(s.enc, x); }
}
function glutRoulette(s, e) {
  const p = glutP(s.enc, e, "Skill06"), c = glutCap(s, e, "Skill06");
  const live = s.cibles();
  if (!live.length) return;
  const a = s.cibleBoss(live);
  for (let n = 1, tirs = 0; n < 10 && a.alive; n++) {
    if (tirs >= p[2] - p[3] || s.rand() < p[4] * n) {
      s.enc.blesser(e, Math.max(0, Math.min(p[1] * p[6] ** n * e.max, e.hp - 1)), false, true);
      gainPanache(s, p[5]);
      s.say(`${e.nom} : Roulette du destin, explosion au tir ${n}`);
      return;
    }
    tirs += 1;
    glutFrappe(s, e, c, p[0] * p[6] ** n, a);
  }
}
function glutTonTour(s, e) {
  const p = glutP(s.enc, e, "Skill07"), g = e.glut;
  const live = s.cibles();
  if (!live.length) return;
  const l = g.premiere2 ? [s.cibleBoss(live)] : live;
  g.premiere2 = false;
  for (let n = 1, tirs = 0; n < 12 && e.alive && e.phase === 2; n++) {
    const boum = Math.max(0, Math.min(1, p[4] * n - Math.min(p[7] * (s.panache || 0), p[8]))), perte = p[1] * p[6] ** n;
    if (boum > 0 && l.some((a) => a.hp <= perte * a.max)) { s.say(`${e.nom} : À ton tour ! (l'équipe passe au tir ${n})`); return; }
    if (tirs >= p[2] - p[3] || s.rand() < boum) {
      for (const a of l) { s.lose(a, perte * a.max); if (a.energy !== null && a.energy !== undefined && !a.mem) a.energy = 0; }
      gainPanache(s, p[5]);
      s.say(`${e.nom} : À ton tour !, explosion au tir ${n}`);
      return;
    }
    tirs += 1;
    const avait = e.etatVorace;
    s.enc.blesser(e, p[0] * p[6] ** n * e.max, false, true);
    if (!avait && e.etatVorace) return; // Invasion02_Pending : le jeu s'arrête
  }
}
/** Une capacité choisie par l'IA du jeu. */
function glutJoue(s, e, cle) {
  const enc = s.enc, g = e.glut;
  const c = glutCap(s, e, cle.replace(/^(Skill09|Skill10)2$/, "$1"));
  if (!c) return false;
  noterRetard(e, c);
  switch (cle) {
    case "Skill03": glutJeu(s, e); break;
    case "Skill04": glutVol(s, e); break;
    case "Skill06": glutRoulette(s, e); break;
    case "Skill07": glutTonTour(s, e); break;
    case "Skill09": case "Skill092": glutDemence(s, e, c.params[2]); glutFrappe(s, e, c, c.params[cle === "Skill092" ? 1 : 0]); break;
    case "Skill10": case "Skill102": glutLarmes(s, e); break;
    case "Skill11": glutFarce(s, e); break;
    default: glutFrappe(s, e, c, c.params[0]);
  }
  if (!["Skill03", "Skill06", "Skill07"].includes(cle)) s.say(`${e.nom} : ${c.nom}`);
  return true;
}
function glutLarmes(s, e) {
  glutDemence(s, e, glutP(s.enc, e, "Skill10")[1]);
  e.glut.charge = Math.min(2, e.glut.charge + 1); // Charge01 puis Charge02
}
function glutFarce(s, e) {
  const p = glutP(s.enc, e, "Skill11");
  glutDemence(s, e, p[2]);
  glutFrappe(s, e, glutCap(s, e, "Skill11"), p[0]);
  for (const a of s.cibles()) if (!a.mem && a.energy !== null && a.energy !== undefined) a.energy = Math.max(0, a.energy - p[1] * (a.ecost || 100));
  e.glut.charge = 1;
}
function glutDemence(s, e, n) {
  const g = e.glut;
  g.demence += n * (g.tete === "panache" ? 1 + glutP(s.enc, e, "Skill10")[3] : 1);
  glutTete(s, e);
}
/** Growth : qui mène, de la Démence ou du Panache (égalité : rien ne change). */
function glutTete(s, e) {
  const g = e.glut, P = s.panache || 0, q = glutP(s.enc, e, "PassiveSkill03");
  if (e.phase < 3 || !e.alive) return;
  if (!g.tete) { g.tete = P >= g.demence ? "panache" : "demence"; return; } // InitSilentLead : ni avance ni retard
  if (P > g.demence && g.tete !== "panache") {
    g.tete = "panache";
    for (const x of s.equipe()) if (!x.parti) fwd(s, x, q[7]);
    s.say(`Panache ${Math.round(P)} > Démence ${Math.round(g.demence)} : Comédie (l'équipe avance, taux CRIT +100 %)`);
  } else if (g.demence > P && g.tete !== "demence") {
    g.tete = "demence";
    e.av = Math.max(0, e.av - (q[6] * 10000) / e.spd);
    s.say(`Démence ${Math.round(g.demence)} > Panache ${Math.round(P)} : ${e.nom} avance`);
  }
}
/** Une capacité alliée vient d'être utilisée : énergie de l'assistance, Folie réduite par l'attaque de l'unité si le Panache mène. */
function glutCompetence(s, a, ela = false) {
  const e = s.enc && s.enc.glut;
  if (!e || !e.alive || e.phase < 3) return;
  const g = e.glut, q = glutP(s.enc, e, "PassiveSkill03");
  if (g.tete === "panache") for (const x of [...g.folie.keys()]) glutFolie(s, e, x, -q[8]);
  g.energie += ela ? q[3] : q[4];
  if (g.energie < 1 - 1e-9 || g.assiste) return;
  g.assiste = true;
  g.energie = 0;
  s.enc.blesser(e, INDULGENCE_BE.assistDgt * e.max * (1 + q[1] * (s.panache || 0)), false, true);
  if (e.alive && !e.broken) {
    e.tough = Math.max(0, e.tough - INDULGENCE_BE.assistRob);
    if (e.tough <= 0) s.enc.casser(e, null, null);
  }
  gainPanache(s, q[2]);
  g.assiste = false;
}
/** Growth, OnHPChange : tous les 35 % de PV max perdus. */
function glutPerte(e, d) {
  if (e.phase < 3 || e.glut.insere) return;
  e.glut.perdu += d / e.max;
  if (e.glut.perdu >= e.glut.seuil - 1e-9) { e.glut.perdu = 0; e.glut.insere = true; }
}
/** À la fin de l'action en cours : capacité insérée. */
function glutInsere(s, e) {
  const g = e.glut;
  if (!g.insere) return;
  g.insere = false;
  glutLibere(e);
  const v = e.iaEtat && e.iaEtat.vars;
  if (g.charge >= 2) { if (v) v.AIFlag = 4; glutFarce(s, e); } else { if (v) v.AIFlag = g.charge ? 5 : 3; glutLarmes(s, e); }
  s.say(`${e.nom} : capacité insérée (35 % des PV perdus)`);
}
function glutLibere(e) {
  if (e.broken) { e.broken = false; e.tough = e.toughMax; }
  e.gel = 0;
}
function glutPhase(enc, e) {
  const s = enc.s, g = e.glut;
  g.phaseCle = `${enc.cleAction()}|${s.nActions || 0}`;
  glutFinJeu(enc, e);
  for (const m of g.mains) { m.broken = false; m.tough = m.toughMax; }
  if (e.iaEtat) e.iaEtat.vars.AIFlag = 1;
  e.av = 0;
  if (e.phase === 2) {
    const j = { jeton: true, spd: INDULGENCE_BE.vit, av: 10000 / INDULGENCE_BE.vit, actif: () => e.alive && e.phase === 2 };
    j.agir = () => {
      for (const x of enc.vivants()) glutLibere(x);
      s.say("Instant d'indulgence : Amuse-bouche divin");
      glutFrappe(s, e, glutCap(s, e, "Skill08"), glutP(enc, e, "Skill08")[0]);
    };
    g.instant = j;
    (enc.jetons ||= []).push(j);
  } else if (e.phase === 3) {
    enc.jetons = (enc.jetons || []).filter((j) => j !== g.instant);
    glutRetire(enc, g.mains);
    g.mains = [];
    e.etatVorace = false;
    e.vorace = null;
    const p4 = glutP(enc, e, "PassiveSkill04");
    changerVit(e, ((p4[5] || 200) / (p4[8] || 160) - 1) * e.vitBase);
    g.seuil = p4[0] || 0.35;
    e.omRetire = true; // WaveTransition retire OneMorePerTurn
    g.demence = glutP(enc, e, "Skill10")[0];
    glutTete(s, e);
  }
}
const GUIDE_IA = "Monster_W4_Pollux_00_IF_AI.json";
const robProtegee = (e) => !!((e.chev && e.chev.protege) || (e.px && e.px.protege) || ((e.aurora || e.pam) && auroraRob(e)) || (e.nik && e.phase >= 2 && e.guerre && e.guerre.n > 0) || e.buffs.xuanGarde > 0 || (e.idole && e.idole.verrou));
const polluxP = (enc, e, cle) => {
  const CAP = enc.cfg.capacites || {};
  const c = (e.d.competences || []).map((id) => CAP[id]).find((x) => x && x.cle === cle);
  return (c && c.params) || [];
};
function polluxVar(e, k, v) {
  const o = e.iaEtat ? e.iaEtat.vars : (e.iaDepart ||= {});
  if (v !== undefined) o[k] = v;
  return o[k] || 0;
}
function polluxEntree(enc, e) {
  e.px = { p1: polluxP(enc, e, "PassiveSkill01"), p2: polluxP(enc, e, "PassiveSkill02"), s5: polluxP(enc, e, "Skill05"), bulle: 0, barre: 0, vit: 0 };
  e.px.reduc = e.px.p2[4] || 0;
  (e.d.invocations || []).forEach((cle, i) => {
    const d = enc.cfg.ennemis && enc.cfg.ennemis[cle];
    if (!d) return;
    const m = enc.creer({ d, cle }, true);
    m.partageAvec = e;
    m.invocateur = e;
    m.av = ((i ? 1.3 : 1) * 10000) / m.spd; // SummonMonster : DelayRatio 1,3 pour le bras droit
    enc.champ.splice(enc.champ.indexOf(e) + (i ? 1 : 0), 0, m); // un bras de chaque côté
  });
}
const polluxBras = (enc, e) => enc.champ.filter((x) => x.partageAvec === e && x.alive);
function polluxPerte(s, a, real) {
  if (a.sommeil && (a.hp + real) / a.max >= a.sommeil.seuil) a.sommeil = null; // repassé au-dessus du seuil avant ce coup
  for (const e of s.enc.champ || []) {
    const p = e.px;
    if (!p || !e.alive || p.parfum || p.etourdi || p.bulle >= 1) continue;
    p.bulle = Math.min(1, p.bulle + (real / a.max) * p.p1[2]);
    if (p.bulle > 1 - 1e-9) { p.bulle = 1; p.pret = p.seule = true; }
    polluxVar(e, "_EnergyValue", p.bulle);
  }
}
/** Fin d'un tour, Bulle pleine (OnListenTurnEnd, _ReadyToCharge). */
function polluxCharge(s, e) {
  const p = e.px;
  if (p.guide) { guideParfum(s, e); return; }
  p.pret = false;
  p.drapeau = polluxVar(e, "AIFlag");
  polluxVar(e, "AIFlag", 100);
  e.av = Math.max(0, e.av - (p.p1[3] * 10000) / e.spd);
  s.say(`${e.nom} : Bulle de désespoir pleine, action avancée`);
}
/** Sommeil profond : DGT −(1 − PV / seuil) × 90 % tant que l'allié est sous le seuil (pas ses mnémesprits). */
function polluxDort(a) {
  if (a.sommeil && (!a.sommeil.src.alive || a.hp / a.max >= a.sommeil.seuil)) a.sommeil = null;
  return a.sommeil || null;
}
function polluxSommeil(x) {
  const z = polluxDort(x.owner);
  return z && x.kind !== "mem" ? 1 - (1 - x.owner.hp / x.owner.max / z.seuil) * z.v : 1;
}
function polluxApres(s, e, c, cibles) {
  const p = (e.px || e.partageAvec.px);
  // Soif de sang (ThirstBlood) : DGT sur la durée permanents, indissipables, posés sans jet de chance.
  for (const a of new Set(cibles)) {
    if (!a || !a.alive || a.mem) continue;
    a.malus ||= [];
    if (!a.malus.some((m) => m.type === "soif")) a.malus.push({ nom: "soif", type: "soif", dot: true, dissipable: false, tours: Infinity, src: e.px ? e : e.partageAvec, v: p.p1[1], plus: p.p1[0] });
  }
  if (!e.px) return;
  if (c.cle === "Skill06") p.seule = false;
  if (c.cle !== "Skill05") return;
  for (const a of s.allies) if (a.alive && !a.mem) a.sommeil = { src: e, seuil: p.s5[4], v: p.s5[5] };
  p.parfum = true;
  p.reduc = 0;
  p.barreMax = p.barre = p.p2[0] * e.max;
  if (e.phase >= 2) { p.protege = true; polluxVar(e, "AIFlag", 7); } else { p.seule = false; polluxVar(e, "AIFlag", Math.max(0, p.drapeau || 0)); }
  e.retardAction = (e.retardAction || 1) + p.s5[2];
  for (const m of polluxBras(s.enc, e)) m.av += p.s5[3] * 10; // ModifyActionDelay AddValue (× 10 = AV affichée)
  s.say(`${e.nom} : Parfum de mort`);
}
function polluxFinParfum(e) {
  const p = e.px;
  p.parfum = p.protege = p.seule = p.pret = false;
  p.barre = p.bulle = 0;
  if (p.vit) { changerVit(e, -p.vit); p.vit = 0; }
  const f = polluxVar(e, "AIFlag");
  if (f === 100 || f === 7) polluxVar(e, "AIFlag", 0);
  polluxVar(e, "_EnergyValue", 0);
}
function polluxBarre(enc, e, d) {
  const p = e.px;
  const s = enc.s;
  const ote = Math.min(p.barre, d) / p.barreMax;
  p.barre -= d;
  for (const a of s.cibles()) s.heal(a, ote * p.p2[1] * a.max);
  if (p.barre > 0) return;
  if (p.guide) { p.brise = enc.cleAction() || true; return; } // Rupture forcée à la fin de l'attaque (Strengthen_BreakMark)
  polluxFinParfum(e);
  p.etourdi = true;
  s.say(`${e.nom} : Parfum de mort brisé`);
  for (const a of s.cibles()) s.heal(a, p.p2[2] * a.max);
  e.av += (p.p1[4] * 10000) / e.spd;
  enc.blesser(e, p.p2[3] * e.max, false, true);
}
/** Monster_W4_Pollux_00_PassiveSkill_Insert : phase 2. */
function polluxPhase(enc, e) {
  if (e.px.guide) { guidePhase(enc, e); return; }
  polluxFinParfum(e);
  e.px.etourdi = false;
  e.px.reduc = e.px.p2[4] || 0;
  polluxVar(e, "AIFlag", 0);
  e.av = 0; // SetActionDelay 0
}
/**
 * Guide de la putréfaction (Ombre) : Monster_W4_Pollux_00_Ability_IF.json, PolluxPart_00_IF, IA _IF. Mêmes paramètres que Pollux, aux mêmes places
 * (SkillP02 = p1, SkillP03 = p2) ; ce qui diffère :
 *   - hors Parfum : DGT subis −p2[4], robustesse protégée (Monster_Common_WeakControl), aucune faiblesse propre ; un bras brisé lui prend SkillP01[0]
 *     de robustesse et SkillP01[1] de ses PV max, et donne ses faiblesses aux autres ennemis tant qu'il est en Rupture ;
 *   - Bulle pleine : Skill05 insérée (DGT de Skill05[1] des PV max), action suivante à Skill05[2] jauges, Parfum de mort ;
 *   - Parfum : bouclier de p2[0] × PV max, entamé par tous les DGT (bras compris), l'équipe est soignée de p2[1] × part retirée ; vide ou Rupture :
 *     −p2[3] de ses PV max et Rupture forcée (robustesse à 0), les deux bras avec lui ;
 *   - Surcharge (SkillP01) : PV négatifs, DGT −90 %, efficacité de Rupture −50 %, coup fatal après 2 tours d'affilée ou par Morts sans fin.
 * PV négatifs sans plancher ; mnémesprits compris (AllLightTeam), sauf pour Mort dans la souffrance (RemoveServant).
 */
function guideEntree(enc, e) {
  polluxEntree(enc, e);
  const p = e.px;
  p.guide = true; p.boss = e;
  p.p1 = polluxP(enc, e, "SkillP02"); p.p2 = polluxP(enc, e, "SkillP03");
  p.p3 = polluxP(enc, e, "SkillP01"); p.p4 = polluxP(enc, e, "SkillP04");
  p.reduc = p.p2[4]; p.protege = true;
  enc.guide = e;
  for (const m of polluxBras(enc, e)) m.propres = [...m.faibles];
  guideFaibles(enc, e);
}
function guideFaibles(enc, e) {
  const l = polluxBras(enc, e);
  const de = (moi) => l.filter((m) => m !== moi && m.broken).flatMap((m) => m.propres);
  e.faibles = new Set(de(null));
  for (const m of l) m.faibles = new Set([...m.propres, ...de(m)]);
}
function guideVuln(enc, e, px) {
  let v = e !== px.boss && enc.cfg.inebranlable && px.boss.broken ? 1 : 0; // MinionsSuperArmorBreak (SkillEX01[1])
  return v;
}
function guideSoif(e, cibles) {
  const p = e.px;
  for (const a of new Set(cibles)) {
    if (!a || !a.alive) continue; // Skill01/02/03/06 : AllEnemy, mnémesprits compris (Skill05 ne les vise pas)
    a.malus ||= [];
    if (!a.malus.some((m) => m.type === "soif")) a.malus.push({ nom: "soif", type: "soif", dot: true, dissipable: false, tours: Infinity, src: e, v: p.p1[1], plus: p.p1[0] });
  }
}
/** Lecture des capacités : ATQ, puis DGT d'atrophie en plus pendant le Parfum. */
function guideCapacite(c, px, boss) {
  const q = c.params;
  const base = { ...c, guideLu: true, texte: "" };
  if (!boss) return c.cle === "Skill02" ? { ...base, cible: "diffusion", mult: q[0], adj: q[1], plusPv: q[2], plusAdj: q[3] } : base;
  if (c.cle === "Skill01") return { ...base, plusPv: px.parfum ? q[1] : 0 };
  if (c.cle === "Skill02") return { ...base, texte: "répartis", plusPv: px.parfum ? q[1] : 0 };
  if (c.cle === "Skill03") return { ...base, texte: "atrophie", coups: 3, distinctes: true };
  if (c.cle === "Skill05") return { ...base, texte: "atrophie", mult: q[1] };
  return { ...base, texte: "atrophie" };
}
function guideParfum(s, e) {
  const p = e.px;
  const CAP = s.enc.cfg.capacites || {};
  const c = (e.d.competences || []).map((id) => CAP[id]).find((x) => x && x.cle === "Skill05");
  p.pret = p.seule = false;
  attaqueEnnemie(s, e, guideCapacite(c, p, true));
  p.parfum = true; p.reduc = 0; p.protege = false;
  p.barreMax = p.barre = p.p2[0] * e.max;
  polluxVar(e, "AIFlag", (e.phase || 1) >= 2 ? 3 : 1);
  e.av = (p.s5[2] * 10000) / e.spd;
  const dv = p.s5[0] * e.vitBase; p.vit += dv; changerVit(e, dv);
  for (const m of polluxBras(s.enc, e)) { m.broken = false; m.tough = m.toughMax; } // PolluxPart_00_IF_Shield : ExitBreakState, ResetStance
  guideFaibles(s.enc, e);
  s.say(`${e.nom} : Parfum de mort`);
}
/** Bouclier du Parfum vidé : Rupture forcée, sans élément. */
function guideBrise(s, e) {
  e.px.brise = null;
  if (e.alive && !e.broken) s.enc.casser(e, null, null);
}
function guideRupture(s, e) {
  const p = e.px;
  const parfum = p.parfum;
  polluxFinParfum(e);
  p.brise = null; p.reduc = 0; p.casse = true;
  polluxVar(e, "AIFlag", 1);
  for (const m of polluxBras(s.enc, e)) { m.broken = true; m.tough = 0; m.av += 150; } // MinionsSuperArmorBreak : AddValue 15
  guideFaibles(s.enc, e);
  if (parfum) { s.say(`${e.nom} : Parfum de mort brisé`); s.enc.blesser(e, p.p2[3] * e.max, false, true); }
}
function guideSortie(enc, e) {
  const p = e.px;
  p.casse = false; p.reduc = p.p2[4]; p.protege = true;
  e.broken = false;
  for (const m of polluxBras(enc, e)) { m.broken = false; m.tough = m.toughMax; }
  guideFaibles(enc, e);
}
/** SkillP01_Insert01 / Insert02 du bras : robustesse et PV du Guide ; pendant le Parfum, soin de l'équipe. */
function guideBrasRupture(s, m) {
  const e = m.partageAvec;
  const p = e.px;
  guideFaibles(s.enc, e);
  if (e.broken) return;
  const q = polluxP(s.enc, m, "SkillP01");
  if (p.parfum) for (const a of s.equipe()) if (a.alive && !a.parti) s.heal(a, (a.over > 0 ? q[3] : q[2]) * a.max);
  e.tough -= q[0] / 3;
  p.horsCoup = true; // LoseHPByRatio : pas un coup, le bouclier du Parfum n'est pas entamé
  s.enc.blesser(e, Math.min(q[1] * e.max, e.hp - 1), false, true);
  p.horsCoup = false;
  if (e.tough <= 0 && !e.broken && e.alive) s.enc.casser(e, null, null);
}
/** Représailles corrosives : 600 DGT fixes à l'attaquant, une fois par attaque et par bras, hors Parfum et hors Rupture. */
function guideRiposte(s, m, x) {
  const p = m.partageAvec.px;
  const k = s.enc.cleAction();
  if (p.parfum || p.casse || m.riposte === k || !x.owner || !x.owner.alive) return;
  m.riposte = k;
  s.lose(x.owner, p.p4[0] || 0);
}
/** Amertume de la mort tardive : les bras en Rupture sont rétablis et agissent aussitôt. */
function guideReveil(s, e, c) {
  for (const m of polluxBras(s.enc, e)) if (m.broken) { m.broken = false; m.tough = m.toughMax; m.av = 0; }
  guideFaibles(s.enc, e);
  s.say(`${e.nom} : ${c.nom}`);
}
function guidePhase(enc, e) {
  const p = e.px;
  polluxFinParfum(e);
  p.brise = null;
  e.tough = e.toughMax;
  guideSortie(enc, e);
  polluxVar(e, "AIFlag", 1);
  e.av = 0;
}
/** Surcharge : au début du tour, un allié en Râle d'agonie depuis SkillP01[0] tours tombe. */
/** Coup fatal du Râle d'agonie : un allié tombe (ou Cocon lunaire), un mnémesprit disparaît. */
function guideFatal(s, u) {
  u.rale = 0; u.over = 0; u.hp = 0;
  if (!u.mem) s.coupFatal(u);
  else if (u.disparition) u.disparition(s);
  else memDisparait(s);
}
function guideRale(s, u) {
  if (!(u.over > 0)) { u.rale = 0; return; }
  u.rale = (u.rale || 0) + 1;
  if (u.rale <= s.enc.guide.px.p3[0]) return;
  guideFatal(s, u);
}
/** Amertume de la mort tardive (Skill04) : un bras (FriendSelect) renforcé 3 de ses tours, sorti de Rupture, robustesse rétablie, action avancée. */
function polluxRenforce(s, e, c) {
  const l = polluxBras(s.enc, e);
  const libres = l.filter((m) => !(m.renfBras > 0));
  const m = (libres.length ? libres : l)[Math.floor(s.rand() * (libres.length || l.length))];
  if (!m) return;
  m.renfBras = c.params[1];
  m.broken = false;
  m.gel = 0;
  m.tough = m.toughMax;
  m.av = Math.max(0, m.av - (c.params[0] * 10000) / m.spd);
  if (e.phase < 2 || l.every((x) => x.renfBras > 0)) e.px.fort = true;
  s.say(`${e.nom} : ${c.nom} (${m.nom} renforcé)`);
}
function polluxFinRenfort(m) {
  m.renfBras = 0;
  if (m.partageAvec && m.partageAvec.px) m.partageAvec.px.fort = false;
}
function polluxSoif(s, u, m) {
  const e = m.src;
  const df = dfEff(u);
  const brut = e.atq * m.v * (1 + (m.plus * u.hp) / u.max) * (1 - df / (df + 200 + 10 * (e.niv || 80)));
  s.lose(u, e.px && e.px.guide ? brut * s.reducSubie(u, "ennemi") : Math.min(brut * s.reducSubie(u, "ennemi"), (u.shield || 0) + u.hp - 1)); // IsNonlethal chez Pollux, absent chez le Guide
}

/* ------------------------------------------------------------------------------------------
 * « Le conducteur martyr » de l'Ombre apocalyptique (Monster_W5_Pam_00_Ability_IF, Monster_W5_Ranger_00_Ability_IF, Avatar_W5_PamPart) :
 *   - Pommy, allié inciblable (BattleEvent 20058, VIT 110, PV 90 × HPRatio du niveau) : ATQ normale = 400 % de ses PV en DGT quantiques,
 *     +5 Panaches, robustesse 30 ; 1 charge par Panache gagné ; 80 charges = action immédiate (TurnInsertAction) : DGT réels 1,5 % des PV max
 *     de la cible + 300 % de ses PV, robustesse 300 imposée (DamageStance), −1 Antibactérien ;
 *   - Escadron Aurora : 2 membres au début de la phase 1, 4 au début de la phase 2 ; le boss agit aussitôt (SetActionDelay 0) ;
 *   - Champ de force Aurora : DGT de son type nuls (pour le membre ET pour le boss), robustesse protégée (membre et boss), DGT subis −75 %
 *     (SkillEX04) ; se dissipe après 16 attaques reçues (SkillEX03 ; une attaque avec comidégâts compte double) : −30 % des PV max,
 *     DGT subis +30 %, RÉS de son type −60 %, 2 tours, action retardée ;
 *   - membre éliminé par l'équipe : +80 charges (MAvatar_W5_PamPart_ExtraAction_Mark).
 * ------------------------------------------------------------------------------------------ */
const POMMY_MAX = 999;
const AURORA_REDUC = 0.75;
const AURORA_IA = "Monster_W5_Ranger_00_AI_IF.json";
const auroraP = (enc, r, cle) => { const C = enc.cfg.capacites || {}; const c = (r.d.competences || []).map((i) => C[i]).find((k) => k && k.cle === cle); return (c && c.params) || []; };
const difficulteOmbre = (e) => Number(e.d.id) % 10; // HardLevel (MonsterConfig, DynamicValues) : dernier chiffre de l'identifiant
const auroraMembres = (enc, e) => enc.champ.filter((x) => x.alive && x.aurora && x.invocateur === e);
function pamEntree(enc, e) {
  const p = e.bossData.lavage.pommy;
  const pv = p.pv80;
  e.pam = { charges: 0, pv, enc };
  const j = { jeton: true, nom: "Pommy", spd: p.vit, av: ((1 + p.retard) * 10000) / p.vit, actif: () => e.alive, agir: () => pommyAttaque(enc.s, e) };
  (enc.jetons ||= []).push(j);
  auroraArrive(enc, e, p.delais["1"]);
}
/** Invocations (SummonMonster, DelayRatio), action immédiate du boss, puis Volonté Aurora insérée (Skill03_Insert_Phase01). */
function auroraArrive(enc, e, delais) {
  delais.forEach((q, i) => {
    const r = enc.invoquerCle((e.d.invocations || [])[i], e);
    if (!r) return;
    r.aurora = { elem: null, charge: 0, bouclier: false, faible: 0 };
    r.aurora.elem = (auroraP(enc, r, "Skill01") && ((enc.cfg.capacites[(r.d.competences || [])[0]] || {}).elem)) || null;
    r.av = (q * 10000) / r.spd;
    if (i % 2) { enc.champ.splice(enc.champ.indexOf(r), 1); enc.champ.unshift(r); } // KeepOnEdge : le boss reste au milieu (côté exact non vérifié)
    if (enc.s.t > 0) { r.frais = true; enc.aFrais = true; }
  });
  e.av = 0;
  auroraVolonte(enc, e, null);
}
/** Champ de force Aurora : sur tout l'Escadron (src nul ou Braziécarlate), sinon sur le lanceur. */
function auroraVolonte(enc, e, src) {
  const l = !src || src.aurora.elem === "fire" ? auroraMembres(enc, e) : [src];
  for (const r of l) {
    if (src && r !== src && (r.broken || r.gel > 0 || r.aurora.bouclier)) continue;
    if (!src && r.broken) { r.broken = false; r.tough = r.toughMax; }
    r.aurora.bouclier = true;
    r.aurora.charge = 0;
    auroraFinFaible(r);
    r.omRetire = true; // Skill03 retire OneMorePerTurn
    r.iaDepart = { AIFlag: 5 };
    if (r.iaEtat) r.iaEtat.vars.AIFlag = 5;
  }
  if (l.length) enc.s.say(`Escadron Aurora : Champ de force Aurora (${l.length})`);
}
function auroraFinFaible(r) {
  if (!(r.aurora.faible > 0)) return;
  r.aurora.faible = 0;
  r.res = { ...r.res, [r.aurora.elem]: (r.res[r.aurora.elem] || 0) + r.aurora.res };
}
/** Une attaque reçue sous Champ de force (OnAfterBeingAttackedEnd) ; la dissipation est insérée après l'attaque. */
function auroraFrappe(enc, r, x) {
  const s = enc.s, a = r.aurora;
  const cle = `${s.nActions || 0}|${s.t}|${x.owner ? x.owner.name : ""}|${x.kind || ""}`;
  if (a.pret && a.cle !== cle) auroraSortie(enc, r);
  if (!a.bouclier || a.pret || a.cle === cle) return;
  a.cle = cle;
  const [max0, un, deux, maxEx] = auroraP(enc, r, "Skill03");
  const max = difficulteOmbre(r.invocateur) >= 3 ? maxEx : max0; // SkillEX03 (HardLevel ≥ 3)
  a.charge += x.ela ? deux : un;
  if (a.charge >= max) a.pret = true;
}
function auroraSortie(enc, r) {
  const a = r.aurora;
  a.pret = false;
  if (!r.alive || !a.bouclier) return;
  const [vuln, res, tours, perte] = auroraP(enc, r, "Skill05");
  a.bouclier = false;
  a.vuln = vuln; a.res = res; a.faible = tours;
  r.res = { ...r.res, [a.elem]: (r.res[a.elem] || 0) - res };
  r.hp = Math.max(1, r.hp - perte * r.max); // LoseHPByRatio, plancher 1
  r.omRetire = false;
  r.av = 10000 / r.spd;
  if (r.iaEtat) r.iaEtat.vars.AIFlag = 1;
  r.iaDepart = { AIFlag: 1 };
  enc.s.say(`${r.nom} : Champ de force Aurora dissipé`);
}
/** Part des DGT de type `elem` laissée passer : nulle pour le type d'un membre sous Champ de force (membre et boss). */
function auroraElem(enc, e, elem) {
  if (e.aurora) return e.aurora.bouclier && e.aurora.elem === elem ? 0 : 1;
  if (e.pam) return auroraMembres(enc, e).some((r) => r.aurora.bouclier && r.aurora.elem === elem) ? 0 : 1;
  return 1;
}
const auroraRob = (e) => !!((e.aurora && e.aurora.bouclier) || (e.pam && (e.pam.charge || auroraMembres(e.pam.enc, e).some((r) => r.aurora.bouclier))));
/** DGT quantiques de Pommy (part de ses PV max) : DÉF, RÉS, réductions et vulnérabilités de la cible. */
function pommyDgt(enc, e, src, part) {
  const def = 100 / (e.niv + 20 + 100);
  const res = 1 - Math.max(-1, Math.min(0.9, e.res.quantum || 0));
  return src.pam.pv * part * def * res * (e.broken ? 1 : 0.9) * facteurEnnemi(enc, e) * auroraElem(enc, e, "quantum") * (1 + vulnRencontre(enc, e));
}
function pommyAttaque(s, e) {
  const enc = s.enc, p = e.bossData.lavage.pommy;
  const c = enc.slot("boss");
  if (!e.alive || !c) return;
  enc.blesser(c, pommyDgt(enc, c, e, p.normale.part));
  if (c.alive && !c.broken && c.faibles.has("quantum") && !robProtegee(c) && (c.tough -= p.normale.rob / 3) <= 0) enc.casser(c, null, null);
  s.say(`Pommy : ATQ normale sur ${c.nom}`);
  gainPanache(s, p.normale.panache);
}
/** Après chaque action : dissipations en attente, puis actions supplémentaires de Pommy tant qu'il a 80 charges. */
function pamApres(s) {
  const enc = s.enc;
  for (const r of enc.champ.slice()) if (r.aurora && r.aurora.pret) auroraSortie(enc, r);
  for (const e of enc.champ.slice()) {
    if (!e.pam) continue;
    const lv = e.bossData.lavage, p = lv.pommy;
    while (e.alive && e.pam.charges >= lv.charges) {
      e.pam.charges -= lv.charges;
      s.say(`Pommy : frappe renforcée sur ${e.nom}`);
      const phase = e.phase;
      enc.blesser(e, e.max * p.renforcee.reels + pommyDgt(enc, e, e, p.renforcee.part));
      if (!e.alive || e.phase !== phase) continue;
      if (e.lavage > 0 && (e.lavage -= 1) === 0) { s.say(`${e.nom} quitte le Lavage vapeur`); enc.blesser(e, e.max * lv.sortie); }
      if (!e.alive || e.phase !== phase) continue;
      if (!e.broken && (e.tough -= p.renforcee.rob / 3) <= 0) enc.casser(e, null, null); // DamageStance : ignore la Faiblesse protégée
    }
  }
}
/** Changement de phase : l'Escadron est retiré (ForceKill, sans charge), Lavage vapeur insérée, nouvel Escadron. */
function pamPhase(enc, e) {
  for (const r of auroraMembres(enc, e)) {
    r.alive = false; r.hp = 0;
    for (const [k, d] of Object.entries(enc.s.dots)) if (d.ennemi === r) delete enc.s.dots[k];
  }
  enc.champ = enc.champ.filter((x) => x.alive);
  enc.cible = null;
  e.pam.charge = false;
  const lv = e.bossData.lavage;
  e.lavage = lv.cumuls[e.phase] || lv.cumuls["1"];
  auroraArrive(enc, e, lv.pommy.delais[e.phase] || lv.pommy.delais["1"]);
}
/** Puissance du savon (MCommon_Pam_ElationControl) : la prochaine ATQ normale inflige 2 % des PV max et donne 5 Panaches, la prochaine compétence +1 PC. */
function savonApres(s, u) {
  const [, , part, pan, , pc] = u.savon;
  u.savon = null;
  if (!u.alive) return;
  if (u.lastSkill) { s.sp = Math.min(s.spMax || 5, s.sp + pc); return; }
  const c = s.enc.slot("boss");
  if (c) s.enc.blesser(c, c.max * part);
  gainPanache(s, pan);
}

function facteurEnnemi(enc, e) {
  let f = (enc.cfg.facteur || 1) * (1 + 0.5 * (enc.mayhem || 0)); // Chaos en milieu de partie (Arbitrage)
  if (enc.glut && enc.glut.phase === 3) f *= 1 + glutP(enc, enc.glut, "PassiveSkill03")[1] * (enc.s.panache || 0); // Assistance : DGT finaux par Panache
  if (enc.cfg.inebranlable && estBoss(e) && !e.broken) f *= 0.5; // MCommon_SuperArmor_IF : AllDamageReduce 0,5 ; en Rupture, voir vulnRencontre
  { const px = e.px || (e.partageAvec && e.partageAvec.px); if (px && px.reduc && !(px.guide && e !== px.boss)) f *= 1 - px.reduc;
    if (px && px.guide && e !== px.boss && enc.cfg.inebranlable && !px.boss.broken) f *= 0.5; } // MinionsSuperArmor (SkillEX01[0])
  if (enc.exOmbre && enc.exOmbre.faiblesses) f *= 1 - Math.max(0, faiblessesOmbre(enc, e));
  if (e.reducHorsRupture && !e.broken) f *= 1 - e.reducHorsRupture;
  { const b = e.mde ? e : e.invocateur; if (b && b.mde && b.mde.reduc) f *= 1 - b.mde.reduc * Math.min(5, maitresseInvocs(enc, b).length); }
  if (e.reducCumuls > 0 && e.bossData && e.bossData.reducCumuls) f *= 1 - e.bossData.reducCumuls.v * e.reducCumuls;
  const rat = ratDe(enc, e);
  if (rat) {
    if ((enc.s.panache || 0) >= rat.seuil) for (const k of enc.champ) { const q = ratDe(enc, k); if (q) k.rat = null; } // OnElationPointChange : pour toutes
    else f *= 1 - rat.reduc;
  }
  const ga = armureGuerreDe(enc, e);
  if (ga && ga.n > 0) f *= 1 - ga.reduc;
  { const b = e.nik ? e : e.invocateur; if (b && b.nik && b.nik.parEnnemi) f *= 1 - b.nik.parEnnemi[0] * nikConquis(enc, b).length; } // SkillEX04
  { const b = xuanDe(e); if (b) f *= xuanFacteur(enc, b, e); }
  { const b = enc.idole && idoleDe(e); if (b) f *= idoleFacteur(enc, b, e); }
  if (e.frenesieOn) f *= 1 - e.bossData.frenesie.reduc; // Frénésie de reproduction : DGT subis réduits
  if (e.aurora && e.aurora.bouclier) f *= e.invocateur && difficulteOmbre(e.invocateur) >= 4 ? 1 - AURORA_REDUC : 1; // SkillEX04 (HardLevel ≥ 4) : AllDamageReduce 0,75 sous Champ de force
  if (e.lavage > 0) f *= Math.max(0, 1 - (e.bossData.lavage.reduc[e.phase] || e.bossData.lavage.reduc["1"]) * e.lavage); // Antibactérien durable
  if (e.chev || (e.invocateur && e.invocateur.chev)) f *= chevFacteur(enc, e);
  return f;
}

/** DGT de rupture sur un ennemi de la rencontre. */
function encRupture(s, u, elem, robMax, tgt, facteur) {
  const e = s.enc.slot(tgt);
  if (!e) return;
  const mult = (x, el) => {
    const ign = Math.min(1, (x.defIgn || 0) + ((x.defIgnKind && x.defIgnKind.rupture) || 0) + (x.cavalerie > 0 && x.brk >= 1.5 ? 0.1 : 0));
    const defm = 100 / ((e.niv + 20) * (1 - ign) + 100);
    const resm = 1 - Math.max(-1, Math.min(0.9, (e.res[el] || 0) - (s.g.numi > 0 ? PJ(s.get("tribbie"), "comp.valeur", nv(s.get("tribbie"), 0.24, "BPSkill")) : 0) - (s.g.rmult > 0 ? PJ(s.get("ruanmei"), "ult.valeur", nv(s.get("ruanmei"), 0.25, "Ultra")) : 0)));
    const vuln = 1 + 0.05 * (s.enc.enchev || 0) + (s.g.zone > 0 ? PJ(s.get("tribbie"), "ult.valeur", 0.3) : 0) + s.vulnJiaoqiu() + (s.g.besot > 0 ? PJ(s.get("gallagher"), "talent.valeur", nv(s.get("gallagher"), 0.12, "Talent")) : 0) + (s.g.embrume > 0 ? 0.25 : 0) + (s.g.vulnGen || 0) + vulnRencontre(s.enc, e) + techSomme(s, "vuln", el);
    const kindB = (x.dmgKind && x.dmgKind.rupture) || 0;
    return NIV80 * MULT_ELEM[el] * (0.5 + robMax / 40) * (1 + x.brk + kindB) * defm * resm * vuln * (x.over > 0 ? 0.1 : 1);
  };
  let total = facteur * avecMalusDe(s, e, () => mult(u, elem));
  const rm = s.get("ruanmei");
  if (rm) total += (PJ(rm, "talent.mult", nv(rm, 1.2, "Talent")) + (E(rm, 6) ? 2 : 0)) * avecMalusDe(s, e, () => mult(rm, "ice"));
  if (u && u.sommeil) total *= polluxSommeil({ owner: u });
  if (e.aurora || e.pam) total *= auroraElem(s.enc, e, elem);
  total *= facteurEnnemi(s.enc, e) * (s.enc.cfg.inebranlable && estBoss(e) ? 1.15 : 1) * (s.enc.pa && s.enc.pa.inebranlable ? 0.5 : 1);
  s.enc.blesser(e, total);
  s.say(`DGT de rupture (${elem}) sur ${e.nom} : ${Math.round(total)}`);
}

/**
 * OneMorePerTurn (GlobalModifier_Common_Specific.json) : une action de plus à chaque tour. ennemis.json « actions » dit qui le reçoit au début
 * du combat (tools/extraire_actions.py) ; ACTIONS_JEU décrit les retraits lus dans Monster_*_Ability.json (clé : préfixe du fichier d'IA) :
 *   retire / rend : compétences qui l'enlèvent / le reposent (la Rupture le repose toujours) ;
 *   seul : valeurs du compteur d'IA au début du tour pour lesquelles il est absent (…_RemoveOneMore, OnPhase2 / OnActionEnd) ;
 *   etat : posé seulement tant que l'état est actif.
 */
const ACTIONS_JEU = {
  Monster_W1_CocoliaP1_00_AI: { seul: { AIFlag: [3, 5, 6] } },
  Monster_W1_Gepard_00_AI: { seul: { Gepard_AICounter: [5] } },
  Monster_W1_Mecha03_00_AI: { seul: { AIFlag: [4, 5] } },
  Monster_W1_Mecha04_00_AI: { seul: { WMonster_W1_Mecha_02_AIFlag_P2: [3], Monster_W1_Mecha04_00_InsertFlag: [1] } },
  Monster_W2_LycanMecha_00_AI: { seul: { Phase_Flag: [2] } },
  Monster_W3_Death_00_AI: { seul: { AIFlag: [1] }, phase: 2 },
  Monster_W4_Pollux_00_IF_AI: { seul: { AIFlag: [3] }, phase: 2 },
  Monster_W5_Painter_00_AI: { seul: { AIFlag: [4] }, phase: 2 },
  Monster_W5_Vtuber_00_AI: { seul: { AIFlag: [3] } },
  Monster_W3_Sam_00_AI: { etat: "Monster_W3_Sam_00_Enhance" },
  Monster_W4_Griffin_00_AI: { retire: ["Skill03"], rend: ["Skill04"] },
  Monster_W4_Griffin_01_AI: { retire: ["Skill03"], rend: ["Skill04"] },
  Monster_W4_Unicorn_00_AI: { retire: ["Skill03"], rend: ["Skill04"] },
  Monster_W5_Ranger_00_AI: { retire: ["Skill03"], rend: ["Skill05"] },
  Monster_W5_Ripper_00_AI: { retire: ["Skill05"], rend: ["Skill06"] },
  Monster_XP_Elite01_02_AI: { retire: ["Skill04"], rend: ["Skill05"] },
};
const regleActions = (e) => ACTIONS_JEU[String(e.d.ia || "").replace(/(_AI).*$/, "$1")] || null;
function unDePlus(s, e) {
  if (globalThis.UNE_ACTION) return false;
  if (e.nik || e.xuan) return false; // nikIA et xuanIA comptent leurs actions
  if (e.idole) return !e.idole.boost; // OneMorePerTurn retiré pendant le Battle Boost
  if (e.iaMods && e.iaMods.has(MANDAT)) return false;
  const r = regleActions(e);
  if (r && r.etat) return !!(e.iaMods && e.iaMods.has(r.etat));
  if (!((e.actions || 1) > 1 || (e.d.actions > 1 && (e.phase || 1) >= (e.d.actionsPhase || 1)))) return false;
  if (e.px && e.px.guide) return !((e.phase || 1) >= 2 && polluxVar(e, "AIFlag") === 3); // RemoveOneMore : Morts sans fin occupe seule le tour
  if (e.omRetire || (e.px && e.px.seule)) return false;
  const bd = e.bossData || {};
  if (bd.ia) {
    // Charges des boss décrits dans boss.json : l'attaque chargée occupe seule le tour suivant.
    if ((bd.tourbillon && e.chargeVortex) || (bd.four && e.fourCharge)) return false;
    if (bd.frenesie && (e.incub || s.enc.champ.some((x) => x.alive && x.invocateur === e))) return false; // Unicorn_01 : Skill03 le retire, UltraReady détruit le rend
    if ((bd.seules || []).includes(capSuivante(e))) return false;
  }
  if (r && r.seul && (e.phase || 1) >= (r.phase || 1) && e.iaEtat) for (const [k, l] of Object.entries(r.seul)) if (l.includes(e.iaEtat.vars[k])) return false;
  return true;
}
/** Suite des capacités d'un boss de boss.json : « ia » par phase, reprise à « iaBoucle » après le premier passage. */
function capSuivante(e) {
  const bd = e.bossData;
  const l = bd.ia[e.phase] || bd.ia["1"];
  const d = (bd.iaBoucle && bd.iaBoucle[bd.ia[e.phase] ? e.phase : 1]) || 0;
  return e.iSeq < l.length ? l[e.iSeq] : l[d + ((e.iSeq - d) % (l.length - d))];
}

/** Tour d'un ennemi : sortie de Rupture, DoT, gel, puis la capacité suivante de sa séquence d'IA. */
function tourEnnemi(s, e, CAP) {
  if (e.idole) { idoleRaz(e.idole); if (e.idole.boost) e.gel = 0; } // OnListenTurnPhase1Begin ; contrôles sans effet pendant le Battle Boost
  if (e.invocateur && e.invocateur.nik) return; // Le Conquis ne peut pas agir (MonsterSkill 401206101, SetEntityActionState false)
  s.enc.arrivees();
  const gele = e.gel > 0;
  s.tourDe = e;
  const r = tourEnnemi0(s, e, CAP);
  s.tourDe = null;
  if (e.idole && e.idole.vuln > 0) e.idole.vuln -= 1;
  if (e.viewers > 0) e.viewers -= 1;
  malusTour(s, e);
  const g = armureGuerreDe(s.enc, e);
  if (e.nik && e.alive && !gele) nikFinTour(s, e);
  else if (g && !g.gloire && e.alive && !gele && !e.broken) g.n = g.max; // OnPhase2 : rétablie à la fin de son tour, sauf contrôle ou Rupture
  return r;
}
function tourEnnemi0(s, e, CAP) {
  const enc = s.enc;
  e.retardAction = 1;
  if (e.px && !e.px.guide) { e.px.protege = false; e.px.etourdi = false; } // OnPhase1 : fin de Strengthen_Property, Strengthen_Break et BreakMark
  // DoT au début du tour de l'ennemi (pendant son tour : Épiphanie du Cygne noir).
  s.hysRaz(e);
  s.tourEnnemiEnCours = e;
  for (const [k, d] of Object.entries(s.dots)) {
    if (d.ennemi !== e) continue;
    const slot = enc.cleDe(e);
    d.cible = slot;
    s.dotFrappe(d, 1);
    if (d.tick) d.tick(s, d);
    d.tours -= 1;
    if (d.tours <= 0) delete s.dots[k];
    if (!e.alive) { s.tourEnnemiEnCours = null; return; }
  }
  s.tourEnnemiEnCours = null;
  malusTour(s, e, true);
  if (e.faim > 0 && --e.faim <= 0) changerVit(e, -e.faimV); // Faim primale
  if (e.epi > 0) e.epi -= 1;
  if (e.implants) for (const k of Object.keys(e.implants)) if (e.implants[k] > 0) e.implants[k] -= 1; // Faiblesses implantées : tours de l'ennemi
  for (const k of ["defBas", "vulnMort", "vulnRock"]) if (e[k] && (e[k].t -= 1) <= 0) e[k] = null; // malus des explosions : durée en tours de la cible
  if (e.kafkaE1 > 0) e.kafkaE1 -= 1; // Kafka E1 : 2 tours de la cible
  if (e.intrication) {
    const it = e.intrication;
    enc.blesser(e, it.v * Math.min(5, it.n));
    e.intrication = 0;
    if (!e.alive) return;
  }
  e.apesRetards = 0;
  if (e.prison) { e.prison = 0; changerVit(e, 0.1 * e.vitBase); }
  if (e.broken) {
    if (e.fxAtqRupture) e.fxAtqPerm = 0; // bonus d'ATQ « dissipé en cas de Rupture »
    e.broken = false;
    e.essaimVuln = 0;
    e.tough = e.toughMax; // sortie de Rupture : robustesse rétablie, puis l'ennemi agit
    if (e.nik) nikSortie(s, e);
    if (e.xuan) xuanSortie(s.enc, e);
    if (e.idole) { e.idole.verrou = true; for (const x of e.idole.ports) { x.broken = false; x.tough = x.toughMax; } } // OnEndBreak
    if (e.px && e.px.guide) guideSortie(s.enc, e);
    else if (e.partageAvec && e.partageAvec.px && e.partageAvec.px.guide) { e.broken = false; guideFaibles(s.enc, e.partageAvec); }
  }
  if (e.mde) maitresseTour(enc, e);
  if (e.glut) glutTour(enc, e);
  if (e.invocateur && e.invocateur.xuan && xuanBranche(e) !== 3 && xuanAura(enc, e.invocateur, 3)) e.hp = Math.min(e.max, e.hp + e.invocateur.xuan.p3[2] * e.max); // aura des Fleurs glorieuses
  if (e.xuan && e.gel > 0 && e.xuan.flag % 2 === 0) e.xuan.flag -= 1;
  if (e.gel > 0) {
    e.gel = 0;
    if (e.gelDgt) enc.blesser(e, e.gelDgt.v);
    e.degel = true; // fin du Gel : tour perdu, puis action suivante AVANCÉE de 50 % (règle du jeu)
    s.say(`${e.nom} gelé : tour perdu`);
    return;
  }
  for (const k of Object.keys(e.buffs)) if (--e.buffs[k] <= 0) { delete e.buffs[k]; if (k === "sucre") changerVit(e, -(e.sucreV || 0)); }
  if (enc.pa) {
    if (e.enrage) { e.spd = e.vitBase * (e.folieMult || 1); e.enrage = 0; } // Enrager : cumuls dissipés au début du tour
    e.perfection = 0;
    e.attaquesSubies = 0;
  }
  // Actions du tour : « OneMore » (durée 1, expire à la fin de l'action) est présent pendant la 1re action et absent de la dernière ; une IA
  // qui l'ajoute elle-même pendant la dernière action obtient une action de plus.
  let folie = s.enc.folie && e.folieOn && e !== s.enc.folie.chef && s.enc.folie.chef.folieOn; // Majesté du seigneur lupin
  e.oneMore = unDePlus(s, e);
  e.regardPlus = false;
  if (e.regard && e.iaEtat) e.iaEtat.vars.AttackFlag = e.regard.n <= 1 ? 2 : 1;
  for (let i = 0; i < 8 && e.alive && (!i || s.allies.some((a) => a.alive)); i++) {
    e.actionSupp = i > 0;
    e.oneMoreAjout = false;
    e.enAction = true;
    iaEnnemi(s, e, CAP);
    e.enAction = false;
    // MAvatar_Phainon_00_Guard : +1 cumul à chaque attaque subie (OnAfterBeingAttacked), ou à chaque action ennemie sans attaque (OnListenAfterAction).
    if (s.g.calcin > 0 && s.g.tombeau) s.g.calcin += 1;
    if (s.enc.folie) folieApresAttaque(s, e, CAP);
    if (e.regardPlus) { e.regardPlus = false; continue; } // Regard : OneMore porté à 2 (ou ajouté)
    if (e.oneMore || e.oneMoreAjout) { e.oneMore = false; continue; }
    if (folie) { folie = false; continue; }
    break;
  }
  e.oneMore = false;
  e.actionSupp = false;
  envoyeeVerrou(s, e);
  // Zone de Jiaoqiu, texte du jeu : chaque ennemi qui agit a 60 % de chances de base de recevoir 1 cumul de Charbons ardents, 1 fois par tour, 6 fois par zone.
  const jq = s.g.jqZone > 0 && s.get("jiaoqiu");
  if (jq && jq.alive && e.alive && (s.g.jqZoneN || 0) < 6 && appliqueSi(s, jq, PJ(jq, "ult.chance", nv(jq, 0.6, "Ultra")), enc.cleDe(e))) {
    s.g.jqZoneN = (s.g.jqZoneN || 0) + 1;
    jqCumul(s, jq, 1, false, [e]);
    charbons(s, jq, [e]);
    reveAcheron(s, true);
  }
  if (e.invocTour && e.alive) e.invocTour(); // unité d'invocation dans l'ordre d'action (approchée au tour du boss)
}

/**
 * IA d'un ennemi : il enchaîne les capacités de sa séquence (AISkillSequence du jeu) en boucle,
 * en sautant celles qui ne frappent pas. Cible unique : tirage au prorata de l'aggro (Voie) ;
 * diffusion : la cible et ses voisins ; « tous » : toute l'équipe.
 */
const VERROU = /verrouill/i;
function iaEnnemi(s, e, CAP) {
  if (e.membre) return membreBanane(s, e, CAP);
  if (e.chev) return chevIA(s, e, CAP);
  if (e.nik) return nikIA(s, e, CAP);
  if (e.xuan) return xuanIA(s, e, CAP);
  if (e.idole) return idoleIA(s, e, CAP);
  if (e.port) { idolePort(e); return; } // Ports de sortie : aucune attaque
  if (e.invocateur && e.invocateur.xuan && xuanBrancheIA(s, e, CAP)) return;
  if (e.bossData && e.bossData.ia) return iaNommee(s, e, CAP);
  if (iaDuJeu(s, e, CAP)) return;
  const sansDgt = (c) => e.canal && /(Bascule de l'état Canal de récréation à l'état Canal de cours|Fait passer [^.]*en état de Canal de cours)/i.test(c.texte || "");
  const caps = (e.d.sequence && e.d.sequence.length ? e.d.sequence : e.d.competences || []).map((id) => CAP[id])
    .filter((c) => c && (!c.phases || !c.phases.length || c.phases.includes(e.phase)) && canalOK(e, c) && ((c.elem && c.params && c.params[0] > 0) || VERROU.test(c.texte || "") || sansDgt(c) || /Accorde une Barrière à une autre unité/i.test(c.texte || "")));
  const capsOk = e.bossData && e.bossData.folie ? caps.filter((c) => c.id !== e.bossData.folie.coupColere && c.id !== e.bossData.folie.ravage) : caps;
  if (!capsOk.length) return;
  const c = capsOk[e.iSeq % capsOk.length];
  e.iSeq += 1;
  jouerCapacite(s, e, c);
}

/**
 * IA du jeu (data/modes/ia.json, interpréteur ia-ennemi.js) : renvoie vrai si elle a joué une capacité.
 * Seulement pour les ennemis dont l'IA n'est pas modélisée à la main (boss.json sans « ia ») ; si
 * l'interpréteur ne renvoie rien ou que la capacité n'existe pas, l'appelant garde l'ancienne boucle.
 */
/**
 * Modificateurs testés par l'IA du jeu sur le lanceur, ramenés à l'état du simulateur (recherche des fichiers
 * ConfigAbility, 2026-12-15). Absent ici : le prédicat garde sa valeur par défaut (faux).
 */
const MODS_IA = {};
MODS_IA.MMonster_W4_Pollux_00_IF_Strengthen = (s, e) => !!(e.px && e.px.parfum);
MODS_IA.MMonster_W4_PolluxPart_00_IF_Shield = (s, e) => !!(e.partageAvec && e.partageAvec.px && e.partageAvec.px.parfum);
MODS_IA.Monster_W4_PolluxPart_00_Shield = (s, e) => e.renfBras > 0;
MODS_IA.Monster_W4_Pollux_00_PartStrong = (s, e) => !!(e.px && e.px.fort);
/**
 * Modificateurs d'état posés / retirés par les compétences elles-mêmes (ConfigAbility), suivis dans e.iaMods :
 *   ajout : clés de compétence qui le posent ; phase : posé à l'entrée dans cette phase ; retrait : clés qui le
 *   retirent ; rupture : retiré par la Rupture ; puisCD : modificateur posé quand il disparaît par Rupture ;
 *   unCoup : retiré à la compétence suivante du lanceur (temps de recharge d'une attaque).
 */
const ETATS_IA = {
  // Sam : « Combustion secondaire » (Skill04) jusqu'à la Rupture (l'épuisement de l'énergie de fusion n'est pas suivi).
  Monster_W3_Sam_00_Enhance: { ajout: ["Skill04"], rupture: true },
  // Murata Graphia : Skill06 chargé à l'entrée en phase 2, consommé par Skill06, annulé par la Rupture.
  MMonster_W5_Painter_00_Skill06Ready: { phase: 2, retrait: ["Skill06"], rupture: true },
  // Rôdeur brûlant : Opération à haute température (Skill01) jusqu'à la Rupture, puis recharge d'une attaque.
  Monster_W1_Mecha_Fire_Burning: { ajout: ["Skill01"], rupture: true, puisCD: "Monster_W1_Mecha_Fire_Burning_CD" },
  Monster_W1_Mecha_Fire_Burning_CD: { unCoup: true },
  // Rockeur rebelle : Répétitions (Skill03, charge) marque le niveau jusqu'à Tout casser ! (Skill04) ou la Rupture.
  MModifier_Monster_W4_Claymore_02_Skill03_Mark: { ajout: ["Skill03"], retrait: ["Skill04"], rupture: true, niveau: true },
  // Phasianus : Résonance (Skill02) posée sur tous les Phasianus présents (phasianusApres), retirée par la Rupture.
  MMonster_W4_Turkey_00_Skill02_Power: { ajout: ["Skill02"], rupture: true },
  // Démon corrodé de la Marée noire : 3 Absorptions (Skill03) → charge complète, consommée par Déferlement (Skill05).
  MMonster_XP_Elite01_02_Charge_Complete: { compte: "Skill03", seuil: 3, retrait: ["Skill05"] },
  // Projection de la mort : Crépuscule (Skill04) jusqu'au coup fatal (Skill05) ou la Rupture.
  Modifier_W3_Death_00_HuntingMode: { ajout: ["Skill04"], retrait: ["Skill05"], rupture: true },
};
// Lus dans l'état du simulateur.
MODS_IA.MMonster_W5_Eater_00_Skill02_Eater = (s, e) => !!e.devore; // Rejeton : Dévoration en cours
/**
 * Sam, Énergie de fusion (Cœur en fusion, wiki HSR et guides 2.0) : en Combustion secondaire, chaque attaque qui
 * consomme des PC et touche Sam retire de l'énergie ; 5 PC épuisent la jauge → fin de la Combustion secondaire.
 * Approximation : 1 par action (une action à 3 PC, comme Dan Heng • IL, ne compte qu'une fois).
 * Bonus de DGT subis +50 % à la sortie : non simulé (durée non trouvée).
 */
const SAM_FUSION = 5;
function samFusion(s, e) {
  const cle = s.enc.cleAction();
  if (e.fusionCle === cle) return;
  e.fusionCle = cle;
  e.fusion = (e.fusion ?? SAM_FUSION) - 1;
  if (e.fusion <= 0) {
    e.iaMods.delete("Monster_W3_Sam_00_Enhance");
    e.fusion = undefined;
    s.say(`${e.nom} : Énergie de fusion épuisée, fin de la Combustion secondaire`);
  }
}

/**
 * Juge de l'Oubli / du gouffre des égarés, « Regard de sang impur » (Monster_W4_Serpent_01_Ability : Skill03_Phase02,
 * MMonster_W4_Serpent_01_Charge01) : P3 = 3 charges, VIT +P1 (50 %), une action de plus dans le tour. AttackFlag = 1 tant
 * qu'il reste plus d'une charge au début du tour (Broyage, Skill01, −1 charge), 2 à la dernière (Scie, Skill04, fin de
 * l'état). La Rupture retire l'état.
 */
const REGARD = "MMonster_W4_Serpent_01_Charge01";
function regardFin(e) {
  if (!e.regard) return;
  e.spd /= e.regard.vit;
  e.regard = null;
  e.verrou = null;
  if (e.iaMods) e.iaMods.delete(REGARD);
  if (e.iaEtat) e.iaEtat.vars.AttackFlag = 0;
}
function regardApres(s, e, cle, CAP) {
  if (!/^Monster_W4_Serpent_01_AI/.test(e.d.ia || "")) return;
  if (cle === "Skill03") {
    regardFin(e);
    const c = (e.d.competences || []).map((id) => CAP[id]).find((x) => x && x.cle === "Skill03");
    const p = (c && c.params) || [0.5, 0, 3];
    e.regard = { n: p[2] || 3, vit: 1 + (p[0] || 0) };
    e.spd *= e.regard.vit;
    e.iaMods.add(REGARD);
    e.iaEtat.vars.AttackFlag = 1;
    e.regardPlus = true;
  } else if (e.regard && cle === "Skill01") e.regard.n -= 1;
  else if (cle === "Skill04") regardFin(e);
}
/**
 * Phasianus (Monster_W4_Turkey_00_Ability) : « Résonance de sang impur » met tous les Phasianus présents en Résonance ;
 * « Éraflure » (Skill01) est ensuite suivie d'une assistance de chaque autre Phasianus en Résonance et hors Rupture (P2).
 */
/**
 * Mécanoïde épéiste : Entaille du néant (BattleEvent 60061), assistant allié créé à l'entrée d'Asat Pramad en phase 3 si l'ennemi
 * porte l'étiquette « PeakBattle » (801503006, Arbitrage). Valeurs : BattleEventConfig 60061 ParamList [0,08 ; 0,3 ; 8 ; 0 ; 0,3] et
 * Avatar_MissionBattleEvent60044_Ability : 30 % d'énergie au départ ; +8 par unité de délai écoulée, soit 10 AV affichés (même
 * évènement OnListenGlobalActionDelayChanged que le décompte de l'Ombre, affiché × 10) ; à 100, lancé tout de suite (IA
 * Ultra_Common_ImmediateRelease) : 8 % des PV max en DGT de base non mortels, invocations tuées, Rupture forcée, DGT subis +30 %,
 * toute l'équipe agit, boss sans action jusqu'au compte à rebours (BattleEvent 20065, VIT 140), pendant lequel ses trois visages à
 * PV partagés sont ciblables et l'assistant ne peut pas relancer (PeakBattleDisableUltra).
 */
const MECANOIDE = { degats: 0.08, vuln: 0.3, parAV: 0.8, depart: 30, max: 100, vitRappel: 140 };
function mecanoideCree(enc, e) {
  const s = enc.s;
  const plein = () => MECANOIDE.max / MECANOIDE.parAV;
  const m = { jeton: true, spd: 100, av: (MECANOIDE.max - MECANOIDE.depart) / MECANOIDE.parAV, pret: false, actif: () => e.alive };
  m.energie = (n) => { m.av = Math.max(0, m.av - n / MECANOIDE.parAV); };
  const relever = { jeton: true, spd: MECANOIDE.vitRappel, av: Infinity, actif: () => e.alive && e.aTerre };
  relever.agir = () => {
    relever.av = Infinity;
    e.aTerre = false;
    e.broken = false;
    e.tough = e.toughMax;
    e.av = 0;
    s.say(`${e.nom} se relève et agit immédiatement`);
    if (m.pret) { m.pret = false; m.av = 0; }
  };
  m.agir = () => {
    if (e.aTerre) { m.pret = true; m.av = Infinity; return; }
    m.av = plein();
    for (const x of enc.champ) {
      if (!x.alive || x.invocateur !== e) continue;
      x.alive = false; x.hp = 0;
      for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) delete s.dots[k];
    }
    enc.champ = enc.champ.filter((x) => x.alive);
    enc.cible = null;
    e.hp = Math.max(1, e.hp - MECANOIDE.degats * e.max);
    if (!e.broken) { e.broken = true; e.tough = 0; etatsIARupture(e); }
    e.aTerre = true;
    e.av = Infinity;
    relever.av = 10000 / MECANOIDE.vitRappel;
    for (const a of s.allies) if (a.alive && !a.parti) a.av = 0;
    for (const x of s.extra) if (x.alive && x.mem) x.av = 0;
    s.say(`Mécanoïde épéiste : Entaille du néant (${e.nom} à terre, l'équipe agit)`);
  };
  enc.mecanoide = m;
  (enc.jetons ||= []).push(m, relever);
}
/** Un état d'ETATS_IA ne concerne que les ennemis de sa famille : les clés Skill01, Skill02… sont communes à tous. */
const FAMILLE_ETAT = {
  Modifier_W3_Death_00_HuntingMode: "Monster_W3_Death_00",
  Monster_W1_Mecha_Fire_Burning: "Monster_W1_Mecha04_01", Monster_W1_Mecha_Fire_Burning_CD: "Monster_W1_Mecha04_01",
};
function etatDe(e, nom) {
  const f = FAMILLE_ETAT[nom] || (/Monster_[A-Z0-9]+_[A-Za-z0-9]+_\d+/.exec(nom) || [""])[0];
  return !!f && String(e.d.ia || "").startsWith(f);
}
const RESONANCE = "MMonster_W4_Turkey_00_Skill02_Power";
function phasianusApres(s, e, cle, c) {
  if (!/^Monster_W4_Turkey_00_AI/.test(e.d.ia || "")) return;
  const autres = s.enc.champ.filter((x) => x !== e && x.alive && x.nom === e.nom);
  if (cle === "Skill02") for (const x of autres) if (!x.broken) (x.iaMods ||= new Set()).add(RESONANCE);
  if (cle === "Skill01" && c && c.params && c.params[1] > 0) {
    for (const x of autres) {
      if (!x.alive || x.broken || x.gel > 0 || !(x.iaMods && x.iaMods.has(RESONANCE))) continue;
      attaqueEnnemie(s, x, { ...c, nom: `${c.nom} (assistance)`, params: [c.params[1]] });
      if (s.g.calcin > 0 && s.g.tombeau) s.g.calcin += 1; // Calcinâme : +1 à chaque attaque subie
    }
  }
}
function etatsIAApresCompetence(e, cle) {
  const m = (e.iaMods ||= new Set());
  for (const nom of [...m]) if (ETATS_IA[nom] && ((ETATS_IA[nom].retrait || []).includes(cle) || ETATS_IA[nom].unCoup)) {
    m.delete(nom);
    if (ETATS_IA[nom].compte && e.iaCompte) e.iaCompte[nom] = 0;
  }
  for (const [nom, r] of Object.entries(ETATS_IA)) {
    if (!etatDe(e, nom)) continue;
    if ((r.ajout || []).includes(cle)) { m.add(nom); if (nom === "Monster_W3_Sam_00_Enhance") e.fusion = undefined; }
    if (r.compte === cle) {
      const c = (e.iaCompte ||= {});
      c[nom] = (c[nom] || 0) + 1;
      if (c[nom] >= r.seuil) m.add(nom);
    }
  }
}
function etatsIAPhase(e) {
  const m = (e.iaMods ||= new Set());
  if ((e.iaPhaseVue || 1) === (e.phase || 1)) return;
  e.iaPhaseVue = e.phase || 1;
  for (const [nom, r] of Object.entries(ETATS_IA)) if (r.phase === e.iaPhaseVue && etatDe(e, nom)) m.add(nom);
}
function etatsIARupture(e) {
  if (e.vengeArme) { e.vengeArme = false; if (e.iaEtat) e.iaEtat.vars.AIFlag = 1; } // Hache corrodée : AbortRevenge
  e.omRetire = false;
  regardFin(e);
  if (e.d.ia === ENVOYEE_IA && e.iaEtat) { const v = e.iaEtat.vars, k = "W2_Valkyrie02_00_AICounter"; if (v[k] === 2 || v[k] === 4) v[k] -= 1; }
  if (!e.iaMods) return;
  if (e.iaMods.delete(MANDAT)) e.verrou = null;
  for (const nom of [...e.iaMods]) if (ETATS_IA[nom] && ETATS_IA[nom].rupture) {
    e.iaMods.delete(nom);
    if (ETATS_IA[nom].puisCD) e.iaMods.add(ETATS_IA[nom].puisCD);
  }
}

/**
 * Zandar (Premier génie, Entéléchie), d'après Config/ConfigAbility/Monster/Monster_W4_Theoroi_00_Ability.json :
 *   - Forme évolutive (Phase1) : le Système d'évolution (BattleEvent 20024, VIT 170, entré à 70 % de son action) invoque DEUX créatures
 *     titaniques par action, s'il reste moins de 6 unités. Chaque unité créée, mnémesprits de l'équipe compris, compte : à 4 (PassiveSkill01[0]),
 *     Skill05 est inséré tout de suite.
 *   - Skill05 : contrôles et Rupture levés, créatures éliminées, 4 unités de la Marée noire (délais 0 / 0,5 / 1 / 1,5 : PassiveSkill03[1..4]),
 *     Zandar rejoue, DGT subis +50 % (DamageTakenUp, Skill16[1], cumulable et permanent), le Théorème de la Destruction (20028, VIT 210) entre.
 *   - Forme argumentative (Phase2) : toute unité qui arrive perd 40 % de ses PV max (PassiveSkill02[0]) et chaque mort est remplacée (Phase2Summon).
 *     À 10 morts, les deux camps confondus (PassiveSkill02[2]), Skill16 est inséré : DGT +40 % par renforcement, puis retour à la Forme évolutive et
 *     DGT subis +50 % de plus.
 *   - Antinomie (Reversion, Skill03 et Skill13) : l'allié agit tout de suite avec son ultime prêt, 1 tour. L'ultime lancé coûte 50 % de ses PV max
 *     (bouclier compris) ; non lancé, l'énergie d'avant revient.
 * Approche : la réduction de robustesse à l'arrivée (DamageStance 10, cible non précisée dans le fichier) n'est pas appliquée.
 */
const ZANDAR_VIT_EVOLUTION = 170, ZANDAR_VIT_THEOREME = 210;
function zandarEntree(enc, e) {
  const z = e.zandar;
  const compte = { jeton: true, nom: "Système d'évolution", spd: ZANDAR_VIT_EVOLUTION, av: (z.delai * 10000) / ZANDAR_VIT_EVOLUTION, actif: () => e.alive && z.compte === compte,
    agir: () => {
      if (enc.champ.filter((x) => x.alive).length >= 6) return;
      for (let i = 0; i < 2; i++) if (enc.invoquerCle((e.d.invocations || [])[0], e)) z.gen += 1;
    } };
  z.compte = compte;
  enc.jetons = (enc.jetons || []).filter((j) => !j.zandar);
  compte.zandar = true;
  enc.jetons.push(compte);
}
function zandarTempete(e, x) {
  if (x.tempeteZ || x.invocateur !== e) return;
  x.tempeteZ = e.zandar.chatiment;
  x.d = { ...x.d, actions: 2 }; // Chevauche-tempête (MCommon_FastAction_Permanent) : une action de plus par tour
}
function zandarMaree(s, e, i, delai) {
  const x = s.enc.invoquerCle((e.d.invocations || [])[i], e);
  if (!x) return;
  x.av = (delai * 10000) / x.spd;
  x.hp = Math.max(1, x.hp - e.zandar.pvPerdus * x.max);
  if (e.zandar.tempete) zandarTempete(e, x);
}
function zandarVider(s, e) {
  for (const x of s.enc.champ) if (x.alive && x.invocateur === e) { x.alive = false; x.hp = 0; for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === x) delete s.dots[k]; }
  s.enc.champ = s.enc.champ.filter((x) => x.alive);
  if (s.enc.cible && !s.enc.cible.alive) s.enc.cible = null;
}
function zandarChange(s, e, phase) {
  const z = e.zandar;
  if (e.broken) { e.broken = false; e.tough = e.toughMax; }
  e.phase = phase;
  z.formes += 1;
  z.gen = z.elim = z.morts = z.recharge = 0;
  z.tempete = false;
  if (e.iaEtat) e.iaEtat.vars.AIFlag = 1; else e.iaDepart = { ...(e.iaDepart || {}), AIFlag: 1 };
}
/** Insertions de Zandar, entre deux capacités : changement de forme, remplaçants de la Marée noire, Solution. */
function zandarSuite(s) {
  const enc = s.enc;
  for (const e of enc.champ || []) {
    const z = e.zandar;
    if (!z || !e.alive || e.frais || z.enCours) continue;
    z.enCours = true;
    for (const m of s.extra || []) if (m && m.mem && m.alive && !z.memVus.has(m)) { z.memVus.add(m); if (e.phase === 1) z.gen += 1; }
    if (e.phase === 1 && z.gen >= z.seuil) {
      zandarVider(s, e);
      zandarChange(s, e, 2);
      for (const [i, d] of [[1, z.delais[0]], [1, z.delais[1]], [2, z.delais[2]], [1, z.delais[3]]]) zandarMaree(s, e, i, d);
      e.av = 0;
      const compte = { jeton: true, zandar: true, nom: "Théorème de la Destruction", spd: ZANDAR_VIT_THEOREME, av: 10000 / ZANDAR_VIT_THEOREME, actif: () => e.alive && z.compte === compte, agir: () => { z.recharge += 1; } };
      z.compte = compte;
      enc.jetons = (enc.jetons || []).filter((j) => !j.zandar);
      enc.jetons.push(compte);
      s.say(`${e.nom} : Forme argumentative (DGT subis +${Math.round(z.vuln * z.formes * 100)} %)`);
    } else if (e.phase === 2 && z.elim >= z.seuilElim) {
      const sol = (e.d.competences || []).map((id) => enc.cfg.capacites[id]).find((c) => c && c.cle === "Skill16");
      if (sol) attaqueEnnemie(s, e, { ...sol, mult: (sol.mult ?? sol.params[0]) * (1 + z.parRecharge * z.recharge) });
      zandarVider(s, e);
      zandarChange(s, e, 1);
      zandarEntree(enc, e);
      s.say(`${e.nom} : Solution, Forme évolutive (DGT subis +${Math.round(z.vuln * z.formes * 100)} %)`);
    } else if (e.phase === 2 && z.morts > 0) {
      const n = Math.min(4, z.morts);
      z.morts = 0;
      for (let i = 0; i < n; i++) {
        const hache = (e.d.invocations || [])[2];
        const pris = enc.champ.some((x) => x.alive && x.cle === hache);
        zandarMaree(s, e, s.rand() < 0.7 && !pris ? 2 : 1, z.delais[i % 2 ? 3 : 1]);
      }
    }
    z.enCours = false;
  }
}
function zandarElimination(s, ennemi = false) {
  const enc = s.enc;
  if (!enc || !enc.champ) return;
  for (const x of enc.champ) if (x.alive && x.zandar && x.phase === 2) { x.zandar.elim += 1; if (ennemi) x.zandar.morts += 1; }
}
/** Jauge d'ultime remplie par Antinomie : énergie, ou jauge spéciale (ModifySpecialSP au maximum). Rend un test « ultime lancé », ou null. */
function jaugePleine(s, a) {
  if (a.name === "acheron") { a.stacks = 9; return () => a.stacks < 9; }
  if (a.name === "feixiao") { a.stacks = 12; return () => a.stacks < 12; }
  if (a.name === "phainon") { a.flammes = Math.max(a.flammes || 0, 12); return () => !!a.khaslana; }
  if (a.name === "castorice") { if (s.nw) return null; s.g.newbud = Math.max(s.g.newbud, NW_MAX); return () => !!s.nw; }
  if (!Number.isFinite(a.energy) || !Number.isFinite(a.ecost)) return null;
  const avant = a.energy, n = a.ecost;
  a.energy = Math.max(avant, n);
  const f = () => a.energy < n;
  f.avant = avant;
  return f;
}
function zandarAntinomie(s, e, c) {
  const live = s.cibles().filter((a) => !a.mem && a.alive);
  if (!live.length) { noterRetard(e, c); return; }
  const l = [s.cibleBoss(live)];
  if (c.cle === "Skill13") { const autres = live.filter((a) => a !== l[0]); if (autres.length) l.push(autres[Math.floor(s.rand() * autres.length)]); }
  for (const a of l) {
    e.verrou = a;
    attaqueEnnemie(s, e, { ...c, cible: "unique", texte: "Inflige des DGT quantiques mineurs à une cible désignée." });
    if (!a.alive || a.parti) continue;
    const lance = jaugePleine(s, a);
    if (a.malus) a.malus = a.malus.filter((m) => !BLOQUANTS.has(m.type)); // STAT_CTRL
    a.av = 0;
    if (lance) a.antinomie = { lance };
    s.say(`Antinomie : ${a.name} agit, ultime prêt`);
  }
  e.verrou = null;
}
/** Ultime lancé sous Antinomie : −50 % des PV max, bouclier compris, sans tomber sous 1. */
function antinomieCout(s, a) {
  if (!a.antinomie || !a.antinomie.lance()) return;
  a.antinomie = null;
  if (!a.alive) return;
  let d = 0.5 * a.max;
  const sh = Math.min(a.shield || 0, d);
  a.shield = (a.shield || 0) - sh;
  d = Math.min(d - sh, a.hp - 1);
  if (d > 0) s.lose(a, d, true);
}
function antinomieFin(s, a) {
  antinomieCout(s, a);
  if (!a.antinomie) return;
  if (a.antinomie.lance.avant !== undefined) a.energy = a.antinomie.lance.avant; // non utilisé : ModifySPNew remet l'énergie d'avant
  a.antinomie = null;
}

function iaDuJeu(s, e, CAP) {
  e.vengeArme = false; // la Hache corrodée agit : une autre pourra être armée
  const base = s.enc.cfg.ia && e.d.ia && s.enc.cfg.ia[e.d.ia];
  if (!base || e.canal || (e.bossData && e.bossData.folie)) return false;
  if (!e.iaEtat) { e.iaEtat = creerEtatIA(preparerIA(base)); if (e.iaDepart) Object.assign(e.iaEtat.vars, e.iaDepart); }
  const enc = s.enc;
  const vivants = enc.champ.filter((x) => x.alive);
  const ctx = {
    phase: e.phase,
    rand: () => s.rand(),
    pc: s.sp,
    nombre: (a) => {
      if (/^(AllLightTeam|AllEnemy)/.test(a)) return s.cibles().length;
      if (a === "AllDarkTeam" || a === "AllTeamMember") return vivants.length;
      if (a === "AllTeammate") return vivants.filter((x) => x !== e).length;
      if (a === "CasterSummonedMinions") return vivants.filter((x) => x.invocateur === e).length;
      return undefined;
    },
    modificateur: (cible, nom) => {
      const moi = cible === "Caster" || cible === "ModifierOwnerEntity";
      if (moi && nom === "OneMore") return !!e.oneMore; // il reste une action après celle-ci
      if (nom === "MCommon_Shake") return !!(e.verrou && aType(e.verrou, "forteReverb"));
      if (moi && e.iaMods && e.iaMods.has(nom)) return true; // posés par le simulateur (MODS_IA)
      const ph = moi && /_Phase(\d+)$/.exec(nom || "");
      if (ph) return (e.phase || 1) === Number(ph[1]); // Monster_…_Phase1 / _Phase2 : marqueur de phase
      if (moi && MODS_IA[nom]) return !!MODS_IA[nom](s, e);
      if (cible === "LevelEntity" && ETATS_IA[nom] && ETATS_IA[nom].niveau) return enc.champ.some((x) => x.alive && x.iaMods && x.iaMods.has(nom));
      return undefined;
    },
    vivant: (alias, place, inverse) => {
      if (!/^AllLightTeam/.test(alias)) return undefined;
      const f = s.allies.filter((a) => !a.mem && !a.parti); // ordre de la formation
      const l = inverse ? f.slice().reverse() : f;
      return !!(l[place] && l[place].alive);
    },
    couches: (cible, nom) => (cible === "Caster" || !cible ? (e.couchesIA && e.couchesIA[nom]) : undefined),
    listeMod: (alias, nom, sans) => {
      if (!/^(AllLightTeam|TauntOrAggroEnemy)/.test(alias)) return undefined;
      const l = s.cibles().filter((a) => !a.mem);
      const a_ = (a) => (/_Ate$/.test(nom || "") ? !!a.devorePar : undefined);
      if (l.some((a) => a_(a) === undefined)) return undefined;
      return sans ? l.some((a) => !a_(a)) : l.some((a) => a_(a));
    },
    drapeau: (cible, d) => {
      if (d !== "Break") return undefined;
      if (cible === "Caster") return !!e.broken;
      if (cible === "CasterSummoner") return e.invocateur ? !!e.invocateur.broken : undefined;
      return undefined;
    },
  };
  // « Utilise X lors de l'action suivante » (charge) : la capacité nommée est jouée à l'action d'après.
  if (e.apres && !e.actionSupp) { const c = e.apres; e.apres = null; if (e.alive) { jouerCapacite(s, e, c); return true; } }
  etatsIAPhase(e);
  const r = prochaineIA(base, e.iaEtat, ctx);
  if (e.iaEtat.mods.delete("OneMore")) e.oneMoreAjout = true;
  if (r && r.cle && e.glut && glutJoue(s, e, r.cle)) return true;
  if (r && r.cle) {
    etatsIAApresCompetence(e, r.cle);
    regardApres(s, e, r.cle, CAP);
    const ra = regleActions(e);
    if (ra && (ra.retire || []).includes(r.cle)) e.omRetire = true;
    if (ra && (ra.rend || []).includes(r.cle)) e.omRetire = false;
  }
  if (!r) return false;
  if (r.seq) {
    // UseSequencedSkill (Monster_Common_SequenceThree) : les capacités de « sequence », en boucle, y compris
    // celles sans DGT (soin, ATQ +, charge) ; hors phase de l'ennemi = sautées.
    const liste = (e.d.sequence || []).map((id) => CAP[id]).filter((c) => c && (!c.phases || !c.phases.length || c.phases.includes(e.phase)));
    if (!liste.length) return false;
    const c = liste[(e.iSeqIA = e.iSeqIA || 0) % liste.length];
    e.iSeqIA += 1;
    const suiv = /Utilise (?:le |la |l')?(?:« ?)?([^».]+?)(?: »)? lors (?:de l'action suivante|de la prochaine action)/i.exec(c.texte || "");
    jouerCapacite(s, e, c);
    if (suiv) { const n = (e.d.competences || []).map((id) => CAP[id]).find((x) => x && x !== c && x.nom && suiv[1].trim().toLowerCase() === x.nom.toLowerCase()); if (n) e.apres = n; }
    return true;
  }
  const caps = (e.d.competences || []).map((id) => CAP[id]).filter((c) => c && c.cle === r.cle);
  const c = caps.find((x) => !x.phases || !x.phases.length || x.phases.includes(e.phase)) || caps[0];
  if (!c) return false;
  jouerCapacite(s, e, c);
  phasianusApres(s, e, r.cle, c);
  return true;
}

/** Lance la capacité c : sans DGT (charge, buff…) elle consomme quand même le tour (journal). */
/**
 * Rockeur rebelle au Moment d'Aha (Monster_W4_Claymore_02_Ability, OnListenElationTimeStart) : état Fanfare ; s'il chargeait
 * (Répétitions), la charge tombe (Skill042) : Panache +params[1], DGT subis +params[2] pendant params[3] tours, sauf s'il est contrôlé.
 */
function rockeurMomentAha(s) {
  if (!s.enc) return;
  const CAP = s.enc.cfg.capacites || {};
  for (const e of s.enc.champ || []) {
    if (!e.alive || !(e.d.competences || []).some((id) => CAP[id] && CAP[id].nom === "Hyper hype")) continue;
    e.fanfare = true;
    const marque = "MModifier_Monster_W4_Claymore_02_Skill03_Mark";
    if (!e.iaMods || !e.iaMods.has(marque) || e.broken || e.gel > 0) continue;
    const c = (e.d.competences || []).map((id) => CAP[id]).find((k) => k && k.nom === "Répétitions");
    e.iaMods.delete(marque);
    if (!c) continue;
    gainPanache(s, c.params[1]);
    e.vulnRock = { v: c.params[2], t: c.params[3] };
    s.say(`${e.nom} : charge annulée par le Moment d'Aha`);
  }
}
/** Hyper hype ! en Fanfare (Skill052) : [.., chance d'Extase, cibles, tours, .., part des PV max, robustesse, Panache] sur @AllTeammate. */
function hyperHype(s, e, c) {
  const [, chance, nMax, , , part, rob, pan] = c.params;
  e.fanfare = false;
  for (const x of s.enc.champ.filter((y) => y.alive && y !== e && !y.intouchable && !!y.terrain === !!e.terrain)) explosionFrappe(s.enc, e, x, { part, elem: "imag", robV: rob, p: [] });
  let n = 0;
  for (const x of s.enc.champ.filter((y) => y.alive && y !== e && !y.intouchable && !!y.terrain === !!e.terrain && !estBoss(y)).sort(() => s.rand() - 0.5)) {
    if (n >= nMax) break;
    if (s.rand() < chance * (1 - (x.resEff || 0))) { n += 1; x.gel = 1; x.gelDgt = null; } // Extase : DisableAction 1 tour, assimilé au Gel sans DGT (approche)
  }
  gainPanache(s, pan);
  s.say(`${e.nom} : Hyper hype ! en Fanfare`);
}
/**
 * Messager de la mort : Cauchemar de l'Essaim (Monster_W3_Sam_01_Ability, 3024030) :
 *   - Skill04 : VIT +P0 (Réplication), 4 Aiguillons (délais PassiveSkill03[2] + n × [3]), un allié DamageCarry (AutoLockType HighWEDO_DamageCarry du
 *     BattleEvent 20029) agit aussitôt avec Némésis : effet de Rupture +P3, mnémesprit compris. Aucun DGT ;
 *   - Skill01 / 02 / 03 / 05 : une frappe de plus par Aiguillon en vie (dernier paramètre) ;
 *   - une attaque d'Aiguillon = 1 Instinct de mort (départ PassiveSkill03[0]) ; au maximum [1] : action immédiate, Skill05 seule, puis 0 ;
 *   - Skill06 : VIT des Aiguillons +P0 (valeur fixe), P1 tours ;
 *   - Corrosion (RallyHP) : la part de DGT ≤ PassiveSkill01[0] des PV max par attaque, plafond [2] ; Skill05 rend au plus [1] ;
 *   - plus d'Aiguillon (Skill07) : fin de la Réplication, Rupture forcée, DGT subis +Skill04[1] jusqu'à la sortie de Rupture, action retardée de Skill04[2] ;
 *   - les alliés sans Némésis ne font pas de CRIT sur les Aiguillons.
 * Non suivi : Division méiotique des Aiguillons quand une place se libère.
 */
const ESSAIM_IA = "Monster_W3_Sam_01_AI.json";
const essaimP = (s, e, cle) => { const c = (e.d.competences || []).map((id) => (s.enc.cfg.capacites || {})[id]).find((x) => x && x.cle === cle); return (c && c.params) || []; };
const essaimPetits = (enc, e) => enc.champ.filter((x) => x.alive && x.invocateur === e);
function essaimNemesis(s, e, on) {
  const z = e.essaim;
  if (on) {
    const l = s.allies.filter((a) => a.alive && !a.mem && !a.parti);
    const a = tirePorteur(s, l);
    if (!a) return;
    z.cible = a;
    z.brk = [a, ...s.allies.filter((x) => x.mem && x.owner === a)];
    for (const x of z.brk) x.brk = (x.brk || 0) + z.nem;
    if (Number.isFinite(a.av)) a.av = 0;
    s.say(`${a.name} : Némésis (action immédiate)`);
  } else if (z.brk) { for (const x of z.brk) x.brk -= z.nem; z.brk = null; z.cible = null; }
}
function essaimReplique(s, e, c) {
  const p = c.params, q = essaimP(s, e, "PassiveSkill03");
  if (e.essaim) return;
  const cle = (e.d.invocations || [])[0];
  e.essaim = { vit: e.spd * p[0], nem: p[3], charge: q[0], max: q[1] };
  changerVit(e, e.essaim.vit);
  const enc = s.enc, l = [];
  for (let i = 0; i < 4 && cle; i++) {
    const x = enc.invoquerCle(cle, e);
    if (!x) break;
    x.av = ((q[2] + i * q[3]) * 10000) / x.spd;
    l.push(x);
  }
  // BeforeCaster, AfterCaster, First, Last
  const reste = enc.champ.filter((x) => !l.includes(x)), i = reste.indexOf(e);
  if (l[0]) reste.splice(i, 0, l[0]);
  if (l[1]) reste.splice(reste.indexOf(e) + 1, 0, l[1]);
  if (l[2]) reste.unshift(l[2]);
  if (l[3]) reste.push(l[3]);
  enc.champ = reste;
  s.say(`${e.nom} : Réplication`);
  essaimNemesis(s, e, true);
}
/** Mort d'un Aiguillon : le dernier déclenche Skill07 (après son explosion). */
function essaimFin(s, e) {
  const z = e.essaim;
  if (!z || !e.alive || essaimPetits(s.enc, e).length) return;
  essaimNemesis(s, e, false);
  e.essaim = null;
  e.corrosion = 0;
  changerVit(e, -z.vit);
  e.omRetire = false;
  if (e.iaEtat) e.iaEtat.vars.AIFlag = 1;
  const p = essaimP(s, e, "Skill04");
  if (!e.broken) s.enc.casser(e, null, null);
  e.essaimVuln = p[1];
  e.av += (p[2] * 10000) / e.spd;
  s.say(`${e.nom} : fin de la Réplication, DGT subis +${Math.round(p[1] * 100)} %`);
}
/** Attaque d'un Aiguillon : Instinct de mort. */
function essaimCharge(s, e) {
  const z = e.essaim;
  if (!z || !e.alive) return;
  z.charge = Math.min(z.max, z.charge + 1);
  if (z.charge < z.max || z.pret) return;
  z.pret = true;
  e.av = 0;
  e.omRetire = true;
  if (e.iaEtat) e.iaEtat.vars.AIFlag = 7;
}
/** Corrosion : première part (≤ seuil) des DGT de chaque attaque. */
function essaimCorrosion(s, e, x, avant) {
  const perte = (avant - e.hp) / e.max;
  if (!(perte > 0) || !e.alive) return;
  const [seuil, , plafond] = essaimP(s, e, "PassiveSkill01");
  const cle = `${s.nActions || 0}|${s.t}|${x.owner ? x.owner.name : ""}|${x.kind || ""}`;
  if (e.corrCle !== cle) { e.corrCle = cle; e.corrAtt = 0; }
  const pris = Math.max(0, Math.min(perte, seuil - e.corrAtt));
  e.corrAtt += perte;
  e.corrosion = Math.min(plafond, (e.corrosion || 0) + pris);
}
function jouerCapacite(s, e, c) {
  if (e.aurora && c.cle === "Skill03") { noterRetard(e, c); auroraVolonte(s.enc, e.invocateur, e); return; }
  if (e.d.ia === ESSAIM_IA) {
    if (c.cle === "Skill04") { noterRetard(e, c); essaimReplique(s, e, c); return; }
    if (c.cle === "Skill01Pre") c = { ...((e.d.competences || []).map((id) => s.enc.cfg.capacites[id]).find((x) => x && x.cle === "Skill01") || c) };
    if (c.cle === "Skill06") { // Faim primale : VIT des Aiguillons +20 pendant 2 tours, aucun DGT
      for (const x of essaimPetits(s.enc, e)) { if (!x.faim) changerVit(x, c.params[0]); x.faim = c.params[1]; x.faimV = c.params[0]; }
      noterRetard(e, c);
      s.say(`${e.nom} : ${c.nom}`);
      return;
    }
    if (c.cle === "Skill05" && e.essaim) {
      const g = Math.min(essaimP(s, e, "PassiveSkill01")[1], e.corrosion || 0);
      if (g > 0) { e.hp = Math.min(e.max, e.hp + g * e.max); e.corrosion -= g; }
      e.essaim.charge = 0; e.essaim.pret = false; e.omRetire = false;
    }
  }
  if (e.zandar) {
    if (c.cle === "Skill03" || c.cle === "Skill13") { zandarAntinomie(s, e, c); return; }
    if (c.cle === "Skill12") { noterRetard(e, c); e.zandar.tempete = true; for (const x of s.enc.champ) if (x.alive && x !== e) zandarTempete(e, x); s.say(`${e.nom} : ${c.nom}`); return; }
    if (c.cle === "Skill02") { // Illumination potentielle : une autre unité agit tout de suite
      noterRetard(e, c);
      const l = s.enc.champ.filter((x) => x.alive && x !== e && !x.illumine);
      if (l.length) { const x = l[Math.floor(s.rand() * l.length)]; x.illumine = true; x.av = 0; }
      s.say(`${e.nom} : ${c.nom}`);
      return;
    }
  }
  if (c.nom === "Hyper hype" && e.fanfare && c.params.length >= 8) { noterRetard(e, c); hyperHype(s, e, c); return; }
  noterRetard(e, c);
  if (e.invocateur && e.invocateur.chev && e.nom === e.invocateur.chev.cfg.statues.honneur && /Couronne de lauriers/.test(c.texte || "")) {
    e.invocateur.chev.couronnes += 1; // Honneurs de la Reine rouge : 1 cumul de Couronne de lauriers au Chevalier
    s.say(`${e.nom} : Couronne de lauriers (${e.invocateur.chev.couronnes})`);
    // ArgentiTotem_01_IF_Skill01_Phase02 : la statue se tue après avoir donné sa Couronne (ForceKill @Caster, sans récompense de mise à mort).
    e.alive = false; e.hp = 0;
    for (const [k, d] of Object.entries(s.dots)) if (d.ennemi === e) delete s.dots[k];
    s.enc.champ = s.enc.champ.filter((x) => x.alive);
    chevStatueMorte(s.enc, e);
    return;
  }
  if (e.invocateur && e.invocateur.chev && e.nom === e.invocateur.chev.cfg.statues.bouclier) {
    chevBouclier(e, e.invocateur.chev.cfg); // Skill01_IF : Diadème de protection reposé
    s.say(`${e.nom} : ${c.nom}`);
    return;
  }
  const sansDgt = (c) => e.canal && /(Bascule de l'état Canal de récréation à l'état Canal de cours|Fait passer [^.]*en état de Canal de cours)/i.test(c.texte || "");
  if (e.px && e.px.guide && c.cle === "Skill04") { guideReveil(s, e, c); return; }
  if (e.px && c.cle === "Skill04") { polluxRenforce(s, e, c); return; }
  { const px = (e.px || (e.partageAvec && e.partageAvec.px)); if (px && px.guide && !c.guideLu) c = guideCapacite(c, px, !!e.px); }
  if (/Accorde une Barrière à une autre unité de son équipe/i.test(c.texte || "")) {
    const autres = s.enc.champ.filter((x) => x.alive && x !== e && !x.intouchable && !x.barrierePleine);
    if (autres.length) { const b = autres[Math.floor(s.rand() * autres.length)]; b.barrierePleine = true; s.say(`${e.nom} : Barrière sur ${b.nom}`); }
    return;
  }
  if (sansDgt(c)) {
    // Retour au Canal de cours (le Ôdiapason y entraîne aussi un autre représentant).
    e.canal = "cours";
    if (/une unité de son équipe aléatoire/i.test(c.texte)) {
      const autres = s.enc.champ.filter((x) => x.alive && x !== e && x.canal === "recreation");
      if (autres.length) autres[Math.floor(s.rand() * autres.length)].canal = "cours";
    }
    s.say(`${e.nom} : ${c.nom} (Canal de cours)`);
    return;
  }
  const texte = c.texte || "";
  if (!(c.elem && (c.mult > 0 || (c.params && c.params[0] > 0))) && !/Invoque (?:un |une |des |le |la )?[^.,;]+/i.test(texte) && !VERROU.test(texte)) {
    effetsLancerEnnemi(s, e, c);
    s.say(`${e.nom} : ${c.nom || c.cle} (sans DGT)`); // charge, buff, soin… : le tour est consommé
    return;
  }
  attaqueEnnemie(s, e, c);
}

/** Une capacité offensive ennemie (ciblage, DGT, malus, vol d'énergie / de PC). */
/**
 * MonsterSkillConfig.DelayRatio (« retard ») : l'action suivante est à DelayRatio × la jauge ; la dernière capacité du tour décide.
 * Contrôle : vidéo du Chevalier d'argent, Balayage de la lance (1,6) à 14,4 AV → Boucliers à 273,6 AV (vidéo : ~275).
 */
function noterRetard(e, c) {
  if (e && e.enAction && c && c.id) e.retardAction = c.retard || 1;
}
/** Capacités sans aucun DGT direct (aucun DamageByAttackProperty dans leurs aptitudes, Config/ConfigAbility/Monster) : leur 1er paramètre est une chance,
 *  une durée ou un taux, pas un multiplicateur d'ATQ. Leurs malus restent posés. Relevé : audit des 345 capacités du 2026-12-23. */
const SANS_DGT = new Set(["Allumage du four|Skill06", "Commandement de la Nihilité|Skill01", "Coupe remplie|Skill04", "Festin destiné|Skill02", "Fléau des vaincus|Skill01", "Mâchoire du loup|Skill02", "Piège de prana noir|Skill05", "Préparation des marionnettes|SkillIF01", "Préparation du Scud|Skill03", "Purification des péchés|Skill05", "Sang versé|Skill01"]);
function attaqueEnnemie(s, e, c) {
  noterRetard(e, c);
  let live = s.cibles();
  if (!live.length) return;
  // Aventurine, OnBeforeBeingAttacked : le Pari est acquis si la Mise renforcée est là AVANT l'attaque, même si le coup la brise.
  s.misesAvant = s.has("aventurine") ? new Set(s.allies.filter(sousMise)) : null;
  if (s.g.verrouTous && s.g.verrouTous.src === e) s.g.verrouTous = null; // fin du verrouillage commun
  // Verrouillage (« Lock On ») : la prochaine action vise la cible verrouillée, quelle que soit l'aggro.
  const verrouillee = (e.verrou && live.includes(e.verrou) && e.verrou) || (s.g.verrouTous && live.includes(s.g.verrouTous.u) && s.g.verrouTous.u) || null;
  const inv = /Invoque (?:un |une |des |le |la )?([^.,;]+)/i.exec(c.texte || "");
  if (inv && !(c.elem && c.params && c.params[0] > 0)) {
    s.enc.invoquer(inv[1].trim(), e);
    return;
  }
  if (VERROU.test(c.texte || "")) {
    const u = /aléatoire/i.test(c.texte) ? live[Math.floor(s.rand() * live.length)] : s.cibleBoss(live);
    if (/tous les ennemis/i.test(c.texte)) s.g.verrouTous = { u, src: e };
    else e.verrou = u;
    s.say(`${e.nom} verrouille ${u.name}`);
    if (!(c.elem && c.params && c.params[0] > 0)) return;
  } else e.verrou = null;
  const fA = avecMalusDe(s, e, () => s.reducBoss(true));
  const fP = avecMalusDe(s, e, () => s.reducBoss(false));
  const m0 = SANS_DGT.has(`${c.nom}|${c.cle}`) ? 0 : c.mult ?? c.params[0]; // mult / adj / coups : lus dans les capacités du jeu (tools/extraire_degats.py)
  const texte = c.texte || "";
  // « DGT d'atrophie » : un % des PV max de la cible (ni ATQ ni DÉF) ; « répartis de manière
  // équitable » : le multiplicateur total est partagé entre les cibles touchées.
  const atrophie = /atrophie/i.test(texte);
  // « convertis en DGT d'atrophie contre les cibles au-dessus d'un seuil de PV » (Pollux et ses bras) : params = [ATQ sous le seuil,
  // part des PV max, seuil, ATQ au-dessus du seuil] ; FinalFormulaType ByBaseDamage : ni DÉF ni RÉS au-dessus du seuil.
  const convertie = /convertis en DGT d'atrophie/i.test(texte) && c.params.length >= 4;
  const pollux = !!e.px && !e.px.guide;
  const nonMortel = pollux && (c.cle === "Skill03" || c.cle === "Skill05"); // IsNonlethal
  const reparti = /répartis/i.test(texte);
  const malus = pollux ? null : malusDeCapacite(c);
  // « réduit leur énergie » : le paramètre entier (ex. 15) est un montant fixe ; sinon, hypothèse
  // 10 % de l'énergie d'ultime. « points de compétence » : −1 PC (le texte ne chiffre pas).
  const vol = /réduit (leur|son|l')énergie|Réduit les points d'énergie/i.test(texte)
    ? { fixe: (c.params || []).slice(1).find((v) => Number.isInteger(v) && v >= 5 && v <= 60) || 0, part: 0.1, pc: /points de compétence|points d'énergie et de compétence/i.test(texte) ? 1 : 0 }
    : null;
  // ATQ de l'ennemi : Rapport bananacadémique (+20 %, 1 tour), Royaume supra-humain (DGT +10 % par cumul).
  const pe = e.invocateur && e.invocateur.bossData && e.invocateur.bossData.peinture;
  const atqE = e.atq * (e.terrain ? idoleDgtEnnemi(s, e) : 1) * (1 + (ratDe(s.enc, e) ? ratDe(s.enc, e).atq : 0)) * (1 + ((e.buffs.rapportAtq || 0) > 0 ? e.rapportAtqV || 0 : 0)) * (1 + (pe ? pe.dgt * (e.royaume || 0) : 0)) * (e.lavage > 0 ? 1 + e.bossData.lavage.dgt : 1) * (1 + (e.fxAtqPerm || 0) + ((e.buffs.fxAtq || 0) > 0 ? e.fxAtqV || 0 : 0)) * (e.nik ? nikDgt(s.enc, e) : 1) * (xuanDe(e) && xuanEx4(s.enc, xuanDe(e), e) ? 1 + xuanDe(e).xuan.ex4[1] : 1);
  const robBouclier = /Si la cible possède un bouclier, réduit (?:à la place )?sa propre robustesse/i.test(texte) ? (c.params || []).find((x) => x >= 30) / 3 : 0;
  const coup = (a, mult, nb = 1) => {
    if (!c.corr) return coup0(a, mult, nb);
    const avant = a.hp / a.max;
    coup0(a, mult, nb);
    if (a.alive) s.corroder(a, avant, c.corr);
  };
  const coup0 = (a, mult, nb = 1) => {
    const m = reparti ? mult / Math.max(1, nb) : mult;
    if (robBouclier && (a.shield || 0) > 0 && !e.broken) {
      // Juge de l'Oubli : sur une cible avec bouclier, il réduit sa propre robustesse (pas sous 1).
      e.tough = Math.max(Math.min(1, e.tough), e.tough - robBouclier);
    }
    if (malus && a.alive && !a.mem) poserMalusEnnemi(s, e, a, malus);
    if (a.alive && !a.mem) effetsParCoupEnnemi(s, e, a, c);
    if (pollux && c.cle === "Skill05") s.lose(a, Math.max(0, a.hp - 1)); // PV actuels − 1, non mortel
    else if (convertie && a.hp >= c.params[2] * a.max) s.lose(a, c.params[1] * a.max + (c.params[3] * atqE) / (reparti ? Math.max(1, nb) : 1));
    else if (pollux && c.cle === "Skill06") {
      const dort = polluxDort(a);
      s.lose(a, (c.params[0] + (dort ? c.params[1] : 0)) * a.max);
      if (dort && a.alive && !a.mem) { const mk = malusDeCapacite(c); if (mk) poserMalusEnnemi(s, e, a, mk); }
    } else if (atrophie && !convertie) s.lose(a, nonMortel ? Math.min((a.shield || 0) + a.hp - 1, a.max * m) : a.max * Math.min(1.5, m) * fP * s.reducSubie(a, "ennemi"));
    else {
      const df = dfEff(a);
      const defm = 1 - df / (df + 200 + 10 * e.niv);
      const resm = 1 - ((a.resElem && a.resElem[c.elem]) || 0);
      const perfo = s.enc.pa && s.enc.pa.perforation && (a.shield || 0) > 0 ? 1 + s.enc.pa.perforation : 1;
      s.lose(a, atqE * m * defm * resm * fA * perfo * s.reducSubie(a, "ennemi") * (s.enc.pa && s.enc.pa.stabiliteSubis ? 1 - s.enc.pa.stabiliteSubis : 1));
    }
    if (c.plusPv && a.alive) s.lose(a, (mult === c.adj ? c.plusAdj : c.plusPv) * a.max * fP * s.reducSubie(a, "ennemi")); // Guide : DGT d'atrophie en plus
    s.gain(a, c.energie ?? 5); // MonsterSkillConfig.SPHitBase ; absent des tables = 0 (19 attaques), 5 seulement pour une capacité sans fiche
    if (vol && a.energy !== null && a.energy !== undefined && !a.mem) a.energy = Math.max(0, a.energy - (vol.fixe || (a.ecost || 100) * vol.part));
    if (s.enc.pa) paAllieTouche(s, e, a);
  };
  if (vol && vol.pc) s.sp = Math.max(0, s.sp - vol.pc);
  let cibles = [];
  const pvAvant = new Map(live.map((a) => [a, a.hp / a.max]));
  if (e.px && e.px.guide && c.cle === "Skill05") live = live.filter((a) => !a.mem); // AllEnemy.RemoveServant : les mnémesprits ne sont pas visés
  if (e.px && e.px.guide) for (const a of live) a.raleAvant = a.over > 0;
  if (c.cible === "tous") {
    cibles = live;
    for (const a of live) coup(a, m0, live.length);
  } else if (c.cible === "diffusion") {
    const a = verrouillee || s.cibleBoss(live);
    const i = live.indexOf(a);
    cibles = [a, live[i - 1], live[i + 1]].filter(Boolean);
    coup(a, m0);
    for (const b of cibles.slice(1)) coup(b, convertie ? m0 : c.adj ?? (c.params[1] > 0 && c.params[1] < m0 ? c.params[1] : m0 * 0.5));
  } else if (c.cible === "balayage") {
    // « touche 3 cibles consécutives » en partant de la gauche ou de la droite de l'équipe
    const ordre = /à droite|par la droite/i.test(texte) ? [...live].reverse() : live;
    cibles = ordre.slice(0, 3);
    for (const a of cibles) coup(a, m0);
  } else if (c.cible === "aleatoire") {
    const n = c.coups || Math.max(1, Math.round(c.params[1] || 3));
    if (c.tournant) { let l = []; for (let i = 0; i < n; i++) { l = l.filter((x) => x.alive); if (!l.length) l = live.filter((x) => x.alive); if (!l.length) break; const a = l.splice(Math.floor(s.rand() * l.length), 1)[0]; cibles.push(a); coup(a, m0); } } else
    if (c.distinctes) { const l = [...live]; for (let i = 0; i < n && l.length; i++) { const a = l.splice(Math.floor(s.rand() * l.length), 1)[0]; cibles.push(a); coup(a, m0); } } else
    for (let i = 0; i < n; i++) { const a = live[Math.floor(s.rand() * live.length)]; cibles.push(a); coup(a, m0); }
  } else if (/à 2 personnages cibles/i.test(texte) && live.length > 1) {
    // « 2 personnages cibles désignés » (Estampe sanglante infernale : encre sublime).
    const a = verrouillee || s.cibleBoss(live);
    const autres = live.filter((x) => x !== a);
    cibles = [a, s.cibleBoss(autres)];
    for (const x of cibles) coup(x, m0);
  } else {
    const a = verrouillee || s.cibleBoss(live);
    cibles = [a];
    coup(a, m0);
  }
  s.say(`${e.nom} : ${c.nom || "attaque"} (${c.cible})`);
  if (c.retardCible) for (const a of new Set(cibles)) if (a && a.alive) a.av += (c.retardCible * 10000) / a.spd; // ModifyActionDelay sur les alliés
  if (e.essaim) for (let i = essaimPetits(s.enc, e).length; i > 0; i--) for (const a of cibles) if (a && a.alive) coup(a, c.params[c.params.length - 1]);
  if (e.invocateur && e.invocateur.essaim) essaimCharge(s, e.invocateur);
  // Interférence (ChallengePeakBattle_BaseAbility_0009, OnAfterAttack sur AttackTargetList) : une seule fois par attaque et par cible
  // touchée, 50 % de chance de 5 % de délai d'action, sinon 10 % (+ : 5 % ou 20 %).
  if (s.enc.pa && s.enc.pa.interference) for (const a of new Set(cibles)) if (a && a.alive && a.spd > 0) a.av += (s.enc.pa.interference[s.rand() < 0.5 ? 0 : 1] * 10000) / a.spd;
  effetsLancerEnnemi(s, e, c);
  const guide = (e.px && e.px.guide) || (e.partageAvec && e.partageAvec.px && e.partageAvec.px.guide);
  if (guide && e.px && c.cle === "Skill06") for (const a of s.equipe()) if (a.alive && a.over > 0 && a.raleAvant) guideFatal(s, a); // dégâts fatals aux cibles déjà en Râle d'agonie
  if (guide) guideSoif(e.px ? e : e.partageAvec, cibles);
  else if (pollux || (e.partageAvec && e.partageAvec.px)) polluxApres(s, e, c, cibles);
  siphonApres(s, e, c, cibles, pvAvant);
  s.apresAttaqueEnnemie("boss", cibles);
  reverbApresAttaque(s, e, c, cibles);
  const ia = e.bossData && e.bossData.invocAttaque;
  if (ia && ia.capacites.includes(c.nom) && !s.enc.champ.some((x) => x.alive && x.invocateur === e && x.nom === ia.nom)) {
    s.enc.invoquer(ia.nom, e); // Voleur de flammes : Douleur de la séparation
  }
  return cibles;
}

/**
 * Gala de fin d'année (Personnel bananacadémique, phase 2) : dissipe contrôles et Ruptures des
 * représentants, les repasse en Canal de cours, puis « Rapport bananacadémique à l'attention du
 * Docteur » (wiki) : ATQ des singes +20 % (1 tour), énergie −20 % et −1 PC pour l'équipe, DGT
 * quantiques 200 % ATQ et DGT de feu 200 % ATQ à toute l'équipe, Ralenti (VIT −20 %, 2 tours) et Brûlure.
 */
function galaFinAnnee(s, e, CAP) {
  if (!e.alive) return;
  const R = e.bossData.rapport || {};
  const membres = s.enc.champ.filter((m) => m.partageAvec === e && m.alive);
  for (const m of membres) {
    m.canal = "cours";
    m.tutorat = false;
    if (m.broken) { m.broken = false; m.tough = m.toughMax; }
    m.gel = 0; m.prison = 0;
    if (R.atq) { m.buffs.rapportAtq = (R.toursAtq || 1) + 1; m.rapportAtqV = R.atq; }
  }
  if (R.atq) { e.buffs.rapportAtq = 2; e.rapportAtqV = R.atq; }
  s.say(`${e.nom} : Gala de fin d'année`);
  const live = s.cibles();
  if (!live.length) return;
  s.sp = Math.max(0, s.sp - (R.pc || 0));
  for (const a of live) if (a.energy !== null && a.energy !== undefined && !a.mem) a.energy = Math.max(0, a.energy - (R.energie || 0) * (a.ecost || 100));
  const nom = "Rapport bananacadémique à l'attention du Docteur";
  attaqueEnnemie(s, e, { nom: `${nom} (quantique)`, cible: "tous", elem: "quantum", params: [R.quantique || 2], texte: "", energie: 5 });
  const cibles = attaqueEnnemie(s, e, { nom: `${nom} (feu)`, cible: "tous", elem: "fire", params: [R.feu || 2], texte: R.brulure ? "avec de fortes chances d'appliquer Brûlure" : "", energie: 5 }) || [];
  if (R.ralenti) for (const a of cibles) poserRalenti(s, e, a, R.ralenti, R.toursRalenti || 2, R.chanceRalenti ?? 0.5);
}

/** Ralenti infligé à un allié (VIT −v, `tours` tours, chance de base). */
function poserRalenti(s, e, a, v, tours, chance) {
  if (!a || !a.alive || a.mem || !a.vitBase) return;
  if (!s.malusAllie(a, { nom: "ralenti", chance, controle: false, dot: false, dissipable: true })) return;
  const l = a.malus[a.malus.length - 1];
  Object.assign(l, { type: "ralenti", tours, src: e, vit: v * a.vitBase });
  changerVit(a, -v * a.vitBase);
  s.say(`${a.name} : Ralenti (${e.nom})`);
}

/**
 * Effets non-DGT lus dans le texte du jeu (effets-ennemi.js, prudent : valeurs ambiguës = rien).
 * Par coup : retard d'action de la cible (sans jet de RÉS : effet direct) et passif « lorsqu'elle attaque,
 * chance de ralentir » (chance de base réduite par la RÉS aux effets de la cible, durée en tours de la cible).
 */
function effetsParCoupEnnemi(s, e, a, c) {
  for (const x of effetsEnnemi(c).cible) {
    if (x.t === "retard" && a.spd) { a.av += (x.v * 10000) / a.spd; s.say(`${a.name} : action retardée de ${Math.round(x.v * 100)} % (${e.nom})`); }
  }
  for (const x of e.fxAttaque || []) {
    if (x.t !== "ralenti") continue;
    const deja = (a.malus || []).find((m) => m.type === "ralenti");
    if (deja) deja.tours = Math.max(deja.tours, x.tours); // pas de cumul : la durée est rafraîchie
    else poserRalenti(s, e, a, x.v, x.tours, x.chance);
  }
  for (const x of effetsEnnemi(c).cible) {
    if (x.t !== "defMoins" || !a.df) continue;
    const deja = (a.malus || []).find((m) => m.type === "defmoins");
    if (deja) { deja.tours = Math.max(deja.tours, x.tours); continue; } // pas de cumul : la durée est rafraîchie
    if (!s.malusAllie(a, { nom: "defmoins", chance: x.chance, controle: false, dot: false, dissipable: true })) continue;
    const l = a.malus[a.malus.length - 1];
    const d = Math.min(a.df * 0.9, x.v * (a.bdef || a.df));
    Object.assign(l, { type: "defmoins", tours: x.tours, src: e, df: d });
    a.df -= d;
    s.say(`${a.name} : DÉF −${Math.round(x.v * 100)} % (${e.nom})`);
  }
}
/** Effets joués une fois par utilisation : soin d'équipe, ATQ +, etc. */
function effetsLancerEnnemi(s, e, c) {
  for (const x of effetsEnnemi(c).lancer) {
    if (x.t === "soinEquipe") {
      for (const u of s.enc.champ) if (u.alive && !u.intouchable) u.hp = Math.min(u.max, u.hp + x.v * u.max);
      s.say(`${e.nom} : soigne son équipe (${Math.round(x.v * 100)} % des PV max)`);
    } else if (x.t === "atqSoi") {
      e.fxAtqPerm = Math.min(3, x.cumul ? (e.fxAtqPerm || 0) + x.v : Math.max(e.fxAtqPerm || 0, x.v));
      e.fxAtqRupture = x.rupture;
      s.say(`${e.nom} : ATQ +${Math.round(x.v * 100)} %`);
    } else if (x.t === "atqAllie") {
      const autres = s.enc.champ.filter((u) => u.alive && u !== e && !u.intouchable);
      if (!autres.length) continue;
      const b = autres[Math.floor(s.rand() * autres.length)];
      b.fxAtqV = x.v; b.buffs.fxAtq = x.tours + 1;
      if (x.agir) b.av = 0;
      s.say(`${e.nom} : ATQ +${Math.round(x.v * 100)} % sur ${b.nom}`);
    }
  }
}

/** Capacité d'un ennemi par son nom (texte du jeu). */
function capNommee(e, CAP, nom) {
  return (e.d.competences || []).map((id) => CAP[id]).find((c) => c && c.nom === nom) || null;
}

/**
 * IA à ordre fixe (boss.json « ia ») et capacités propres aux boss d'Arbitrage d'anomalie 4.7 :
 * Murata Graphia (Peinture d'horreurs oniriques), Rejeton du théophage (Festin sacrificiel),
 * Matriarche de la tempête (Gestation de la tempête, La pluie est née pour tomber),
 * Serpentes volans (Avertissement menaçant → Vortex de sang impur).
 */
function iaNommee(s, e, CAP) {
  const bd = e.bossData;
  const tb = bd.tourbillon;
  if (tb && e.chargeVortex) {
    // Charge du Serpentes volans : s'il a encore du Tourbillon, Vortex de sang impur (plus de cumuls, plus de DGT).
    e.chargeVortex = false;
    const c = capNommee(e, CAP, "Vortex de sang impur");
    if (c && e.tourbillon > 0) {
      const m = tb.vortex + tb.parCumul * e.tourbillon;
      e.tourbillon = 0;
      attaqueEnnemie(s, e, { ...c, params: [m, ...(c.params || []).slice(1)] });
      return;
    }
    e.tourbillon = 0;
  }
  if (bd.frenesie && s.enc.champ.some((x) => x.alive && x.invocateur === e)) {
    // Tant qu'un Enfant du vide est en vie, la Matriarche lance La pluie est née pour tomber.
    const c = capNommee(e, CAP, "La pluie est née pour tomber");
    if (c) { attaqueEnnemie(s, e, c); return; }
  }
  if (bd.four && e.fourCharge) {
    // Fin de la charge : Grillade sur nous, ou Accident de cuisine sur sa propre équipe.
    e.fourCharge = false;
    const accident = (e.chauffage || 0) >= bd.four.seuil;
    e.chauffage = 0;
    if (accident) {
      s.say(`${e.nom} : Accident de cuisine`);
      for (const x of s.enc.champ.filter((y) => y.alive && !y.intouchable)) s.enc.blesser(x, e.atq * bd.four.accident * (1 - x.def / (x.def + 200 + 10 * e.niv)), true);
    } else {
      const c = capNommee(e, CAP, "Grillade");
      if (c) attaqueEnnemie(s, e, c);
    }
    return;
  }
  if (bd.iaBoucle && e.iSeqPhase !== e.phase) { if (e.iSeqPhase) e.iSeq = 0; e.iSeqPhase = e.phase; } // ordre exact : chaque phase repart au début de sa suite
  let nom = capSuivante(e);
  e.iSeq += 1;
  // Rejeton : pas de nouveau Festin sacrificiel tant qu'une Dévoration est en cours → Banquet des bêtes (Monster_W5_Eater_00_AI, Skill02/Skill04).
  if (nom === "Festin sacrificiel" && bd.devoration && e.devore) nom = "Banquet des bêtes";
  const c = capNommee(e, CAP, nom);
  if (!c) return;
  if (nom === "Mode stérilisation haute température" && bd.lavage) { e.lavage = bd.lavage.cumuls[e.phase] || bd.lavage.cumuls["1"]; s.say(`${e.nom} : Lavage vapeur (${e.lavage} Antibactérien)`); return; }
  if (e.pam && c.cle === "Skill05") { noterRetard(e, c); e.pam.charge = true; s.say(`${e.nom} : ${nom} (Faiblesse protégée)`); return; }
  if (e.pam && c.cle === "Skill06") e.pam.charge = false;
  if (bd.lavage && bd.lavage.panache[nom]) {
    const vises = attaqueEnnemie(s, e, c) || [];
    if (e.pam && c.cle === "Skill04") for (const a of vises) if (a && a.alive && !a.mem) a.savon = c.params;
    gainPanache(s, bd.lavage.panache[nom]);
    return;
  }
  if (nom === "Ravage de la terre" && bd.ravage) {
    // Hoolay phase 2 : retarde l'action de tous les persos (mnémesprits compris), puis DGT de foudre à tous.
    for (const u of s.allies) if (u.alive && Number.isFinite(u.av)) u.av += (bd.ravage.retard * 10000) / u.spd;
    attaqueEnnemie(s, e, { ...c, elem: c.elem || "light", cible: "tous", params: [bd.ravage.dgt, ...(c.params || []).slice(1)] });
    // AllTeammate : ses propres loups sont retardés (Skill04[1]) et frappés (Skill04[3] × ATQ), selon Monster_W2_LycanKing_00_Skill04_Phase02.
    for (const x of s.enc.champ.slice()) {
      if (!x.alive || x === e || x.intouchable || !(c.params[3] > 0)) continue;
      x.av += (c.params[1] * 10000) / x.spd;
      s.enc.blesser(x, dgtCamp(s.enc, { d: e.d, max: e.atq }, x, c.params[3], c.elem || "light"), false, true);
    }
    return;
  }
  if (nom === "Allumage du four" && bd.four) { e.fourCharge = true; s.say(`${e.nom} : Allumage du four`); return; }
  if (nom === "Peinture d'horreurs oniriques" && bd.peinture) return peinture(s, e, CAP);
  if (nom === "Festin sacrificiel" && bd.devoration) return festin(s, e);
  if (nom === "Gestation de la tempête" && bd.frenesie) return gestation(s, e);
  if (nom === "Avertissement menaçant" && tb) {
    e.tourbillon = tb.n;
    e.chargeVortex = true;
    e.contreVus = new Set();
    s.say(`${e.nom} : Avertissement menaçant (Tourbillon ${tb.n})`);
    return;
  }
  attaqueEnnemie(s, e, c);
}

/** Murata : invoque des Rejetons, +1 Royaume supra-humain à toutes ses invocations ; à 2 cumuls ou plus, elles agissent tout de suite. */
function peinture(s, e, CAP) {
  const pe = e.bossData.peinture;
  const cle = (e.d.invocations || [])[0];
  // Monster_W5_Painter_00_Skill05_Phase02 : invoque seulement s'il reste au plus 1 invocation (CasterSummonedMinions ≤ 1), une de chaque côté : 2 au plus.
  const deja = s.enc.champ.filter((x) => x.alive && x.invocateur === e).length;
  if (cle && deja <= 1) for (let i = deja; i < pe.n; i++) s.enc.invoquerCle(cle, e);
  const inv = s.enc.champ.filter((x) => x.alive && x.invocateur === e);
  for (const x of inv) {
    x.royaume = (x.royaume || 0) + 1;
    x.maxRoy0 = x.maxRoy0 || x.max;
    const d = x.maxRoy0 * pe.pv;
    x.max += d;
    x.hp += d;
  }
  s.say(`${e.nom} : Peinture d'horreurs oniriques (${inv.length} invocation(s), Royaume supra-humain)`);
  for (const x of inv) if (x.alive && x.royaume >= 2 && s.allies.some((a) => a.alive)) iaEnnemi(s, x, CAP);
}

/** Rejeton : Festin sacrificiel — vole 50 % de l'ATQ (plafond 1000) du perso le plus fort. */
function festin(s, e) {
  const dv = e.bossData.devoration;
  if (e.devore) return;
  const live = s.cibles().filter((a) => !a.mem && !a.devorePar && a.atk > 0);
  if (!live.length) return;
  const a = live.reduce((m, x) => (x.atk > m.atk ? x : m));
  const vol = Math.min(dv.plafond, a.atk * dv.vol);
  a.atk -= vol;
  a.devorePar = e;
  e.atq += vol;
  e.devore = { a, vol, rendu: 0, n: 0, cles: new Set() };
  s.say(`${e.nom} : Festin sacrificiel, Dévoration sur ${a.name} (ATQ −${Math.round(vol)})`);
}

/** Fin de la Dévoration : l'ATQ restante revient au perso ; celui qui l'a dissipée gagne 50 % de l'ATQ volée (3 tours). */
function finDevoration(s, e, par) {
  const d = e.devore;
  if (!d) return;
  const dv = e.bossData.devoration;
  const reste = d.vol - d.rendu;
  d.a.atk += reste;
  e.atq -= reste;
  d.a.devorePar = null;
  e.devore = null;
  const q = par && (par.mem || par.owner && !s.allies.includes(par) ? par.owner : par);
  if (q && q.alive && q.batk) techTempo(s, q, "atkPct", (dv.bonus * d.vol) / q.batk, dv.tours);
  s.say(`${e.nom} : Dévoration dissipée${q ? ` (${q.name} ATQ +${Math.round(dv.bonus * d.vol)})` : ""}`);
}

/** Matriarche : Gestation de la tempête — Incubation dans l'ordre d'action, Frénésie de reproduction. */
function gestation(s, e) {
  const fr = e.bossData.frenesie;
  e.frenesieOn = true;
  e.coupsRecus = 0;
  e.incub = { spd: e.spd, av: (fr.incubation * 10000) / e.spd, incubDe: e, nom: "Incubation" };
  e.av = e.incub.av + 0.01; // son action suivante est placée juste après Incubation
  e.placeApresIncub = true;
  s.say(`${e.nom} : Gestation de la tempête (Frénésie de reproduction)`);
}

/**
 * Enfant du vide invoqué par la Matriarche : PV initiaux 50 % (MMonster_W4_Unicorn_01_SummonMonsterWeak : LoseHPByRatio
 * 1 − Skill03_P2_InitHP) et entrée à 25 % du délai (SummonMonster.DelayRatio = Skill03_P1_DelayRatio), Monster_W4_Unicorn_01_Ability.
 * DÉF −30 % (Skill03_P7) non modélisée : la DÉF des ennemis n'entre pas dans la formule de DGT du simulateur.
 */
function enfantDuVide(k, fr) {
  if (fr.pvInit != null) k.hp = Math.max(1, k.max * fr.pvInit);
  if (fr.delaiInvoc != null) k.av = (fr.delaiInvoc * 10000) / k.spd;
}

/** Incubation agit : Parturition des marées, jusqu'à 4 Enfants du vide avec Œil du Maelström. */
function parturition(s, e) {
  const fr = e.bossData.frenesie;
  e.incub = null;
  e.frenesieOn = false;
  e.placeApresIncub = false;
  const cle = (e.d.invocations || [])[0];
  let n = s.enc.champ.filter((x) => x.alive && x.invocateur === e).length;
  while (cle && n < fr.max) {
    const k = s.enc.invoquerCle(cle, e);
    if (!k) break;
    k.barrierePleine = true; // Œil du Maelström : immunité à tous les DGT sauf DoT, dissipé après une attaque
    n += 1;
  }
  s.say(`${e.nom} : Parturition des marées (${n} Enfant(s) du vide)`);
}

/**
 * Réactions d'un ennemi à une attaque d'un perso (une fois par action) : Régurgitation sacrée (Rejeton),
 * Repos au bord des eaux (Matriarche), Charge en spirale (Serpentes volans : Contre de couple).
 */
function reactionsAttaque(s, e, x) {
  const enc = s.enc;
  const o = x.owner ? (x.owner.mem ? x.owner.owner || x.owner : x.owner) : null;
  const cle = `${s.t}|${x.owner ? x.owner.name : ""}|${x.kind || ""}`;
  if (e.derniereAttaque === cle) return;
  e.derniereAttaque = cle;
  xuanTouche(s, e, x);
  if (e.port) idoleTouche(s, e);
  const d = e.devore;
  if (d) {
    const dv = e.bossData.devoration;
    d.n += 1;
    const r = d.vol / dv.attaques;
    d.a.atk += r; d.rendu += r; e.atq -= r;
    if (d.n >= dv.attaques) finDevoration(s, e, o);
  }
  const fr = e.bossData && e.bossData.frenesie;
  if (fr && ["basic", "skill", "ult"].includes(x.kind)) {
    e.coupsRecus = (e.coupsRecus || 0) + 1;
    if (e.coupsRecus >= fr.attaques) {
      e.coupsRecus = 0;
      if (e.frenesieOn && e.incub) {
        // En Frénésie : l'avance consomme des PV, invoque un Enfant du vide et retarde Incubation.
        const cleK = (e.d.invocations || [])[0];
        if (cleK && enc.champ.filter((k) => k.alive && k.invocateur === e).length < fr.max) {
          const k = enc.invoquerCle(cleK, e);
          if (k) { k.barrierePleine = true; enfantDuVide(k, fr); }
        }
        enc.blesser(e, e.max * fr.pv, true, true);
        e.incub.av += (fr.retard * 10000) / e.incub.spd;
      } else {
        e.av = Math.max(0, e.av - (0.25 * 10000) / e.spd); // Repos au bord des eaux : action avancée
      }
    }
  }
  if (e.tourbillon > 0 && o) {
    const k = `${o.name}|${o.toursJoues || 0}`;
    e.contreVus = e.contreVus || new Set();
    if (!e.contreVus.has(k)) {
      e.contreVus.add(k);
      e.tourbillon -= 1;
      (enc.contres ||= []).push(e);
      if (e.tourbillon <= 0) e.chargeVortex = false; // Chargement dissipé
    }
  }
}

/**
 * Représentants bananacadémiques (Canal de cours / de récréation, textes du jeu et wiki) :
 * Bananassistant — cours : Semestre cauchebananardesque (DGT quantiques, énergie −15) ;
 *   récréation : énergie +50 % à un perso, puis retour en cours.
 * Fortune — cours : −1 PC ; récréation : +2 PC, puis retour en cours.
 * Tisserêve — cours : avance de 50 % de l'action des singes ; récréation : avance de 50 % de toute l'équipe.
 * Ôdiapason — cours : Bananapunition (diffusion puis AoE, Brûlure), Ralenti possible ;
 *   récréation : « Oui aux singeries » (ATQ de l'équipe +20 %, 2 tours) puis « Pas de singeries »
 *   (lui et un autre représentant repassent en cours avec Soutien scolaire).
 */
function membreBanane(s, e, CAP) {
  const R = (e.partageAvec && e.partageAvec.bossData && e.partageAvec.bossData.recreation) || {};
  const rec = e.canal === "recreation";
  const n = e.nom;
  const cap = (re) => (e.d.competences || []).map((id) => CAP[id]).find((c) => c && re.test(c.nom || ""));
  const enCours = () => { e.canal = "cours"; s.say(`${n} : retour en Canal de cours`); };
  if (/Bananassistant/.test(n)) {
    if (rec) {
      const l = s.cibles().filter((a) => !a.mem && a.energy !== null && a.energy !== undefined && a.ecost);
      if (l.length) {
        const a = l.reduce((m, x) => (x.energy / x.ecost < m.energy / m.ecost ? x : m));
        a.energy = Math.min(a.ecost, a.energy + (R.energie || 0.5) * a.ecost);
        s.say(`${n} : Passez de bananes vacances (${a.name} énergie +${Math.round((R.energie || 0.5) * 100)} %)`);
      }
      return enCours();
    }
    const c = cap(/^Semestre/);
    if (c) attaqueEnnemie(s, e, c);
    return;
  }
  if (/Fortune/.test(n)) {
    if (rec) { s.sp = Math.min(s.spMax || 5, s.sp + (R.pc || 2)); s.say(`${n} : Les bons singes ont 20/20 (+${R.pc || 2} PC)`); return enCours(); }
    s.sp = Math.max(0, s.sp - 1);
    s.say(`${n} : Les méchants singes ont 0/20 (−1 PC)`);
    return;
  }
  if (/Tisserêve/.test(n)) {
    const v = R.avance || 0.5;
    if (rec) {
      for (const a of s.allies) if (a.alive && !a.parti) fwd(s, a, v);
      s.say(`${n} : C'est la récré ! Chargez ! (équipe avancée de ${Math.round(v * 100)} %)`);
      return enCours();
    }
    for (const x of s.enc.champ) if (x.alive && x.membre && x !== e) x.av = Math.max(0, x.av - (v * 10000) / x.spd);
    s.say(`${n} : La cloche retentit ! (singes avancés de ${Math.round(v * 100)} %)`);
    return;
  }
  if (/Ôdiapason/.test(n)) {
    e.iRec = (e.iRec || 0) + 1;
    if (rec) {
      if (e.iRec % 2 === 1) {
        for (const a of s.allies) if (a.alive && !a.parti && a.batk) techTempo(s, a, "atkPct", R.atq || 0.2, R.toursAtq || 2);
        s.say(`${n} : Oui aux singeries ! (ATQ de l'équipe +${Math.round((R.atq || 0.2) * 100)} %)`);
        return;
      }
      const autres = s.enc.champ.filter((x) => x.alive && x.membre && x !== e && x.canal === "recreation");
      const b = autres.length ? autres[Math.floor(s.rand() * autres.length)] : null;
      e.canal = "cours";
      if (b) { b.canal = "cours"; b.tutorat = true; }
      s.say(`${n} : Pas de singeries ! (Canal de cours${b ? `, Soutien scolaire sur ${b.nom}` : ""})`);
      return;
    }
    const c = cap(e.iRec % 2 === 1 ? /^Bananapunition physique/ : /^Bananapunition collective/) || cap(/^Bananapunition/);
    if (!c) return;
    const cibles = attaqueEnnemie(s, e, c) || [];
    const lecon = cap(/^Bananaleçon/);
    const p = (lecon && lecon.params) || [0, 0.5, 0.2, 2];
    for (const a of cibles) poserRalenti(s, e, a, p[2], p[3], p[1]);
  }
}

/** Canal de cours / de récréation (représentants bananacadémiques) : capacité utilisable dans l'état actuel ? */
function canalOK(e, c) {
  if (!e.canal) return true;
  const t = c.texte || "";
  if (/que dans l'état Canal de cours/i.test(t)) return e.canal === "cours";
  if (/(que dans l'état|uniquement en état de) Canal de récréation/i.test(t)) return e.canal === "recreation";
  return true;
}

/** Déroule une rencontre (une moitié). Renvoie { av, cycles, vaincu, points, morts, ko }. */
/**
 * Abandon pendant la recherche : [{ t, p }] — à l'AV t, un combat dont l'avancée (part des PV ennemis retirés) est
 * sous p s'arrête (il ne peut plus finir avant la meilleure équipe). null hors recherche.
 */
let ABANDON = null;
export function poserAbandon(a) { ABANDON = a && a.length ? a : null; }
/** Trajectoire du dernier combat : [t0, p0, t1, p1…], l'avancée à chaque changement (référence de l'abandon). */
export function avanceeA(traj, t) {
  let p = 0;
  for (let i = 0; i < traj.length && traj[i] <= t; i += 2) p = traj[i + 1]; // dernier relevé AVANT t : sous-estime, donc prudent
  return p;
}
let DERNIERE_TRAJ = null;
export function derniereTrajectoire() { return DERNIERE_TRAJ; }

function runRencontre(s, CAP, limiteAV) {
  const enc = s.enc;
  let it = 0;
  let ci = 0;
  const traj = (DERNIERE_TRAJ = []);
  const avancee = () => (enc.finie ? 1 : Math.min(1, (enc.iVague + 1 - enc.pvTotal() / Math.max(1, enc.pvMaxTotal())) / Math.max(1, enc.vagues.length)));
  // limiteAV peut être plus courte que la limite du mode (coupure de la recherche, modes.js poserCoupure).
  const lim = () => (enc.mode === "ombre" || !enc.cfg.cycles ? limiteAV : Math.min(limiteAV, enc.limite(enc.cfg.cycles)));
  if (enc.pa) paDepart(s); // OnEnterBattle (vague 1) : Restes corrompus, Diminution, Confinement… avant tout tour
  while (!enc.finie && s.t < lim() && it < 40000) {
    it += 1;
    { const p = avancee(); if (traj.length === 0 || traj[traj.length - 1] !== p) traj.push(s.t, p); }
    if (ABANDON && ci < ABANDON.length && s.t >= ABANDON[ci].t) {
      if (avancee() < ABANDON[ci].p) break;
      ci += 1;
    }
    const units = [];
    for (const a of s.allies) if (a.alive && !a.parti) units.push(a);
    for (const x of s.extra) if (x.alive) units.push(x); // le Draco spiritus de Dan Heng • PT agit aussi pendant Khaslana (confirmé en jeu)
    if (enc.idole) idoleSuite(s);
    const ennemis = enc.champ.filter((e) => e.alive && !e.intouchable && !e.frais);
    units.push(...ennemis);
    for (const x of enc.champ) if (x.alive && x.gala && x.gala.av < Infinity) units.push(x.gala);
    for (const x of enc.champ) if (x.alive && x.incub) units.push(x.incub);
    for (const j of enc.jetons || []) if (j.actif()) units.push(j);
    if (!s.allies.some((a) => a.alive)) break;
    let u = units[0];
    for (const x of units) if (x.av < u.av) u = x;
    const dt = Math.max(0, u.av);
    if (s.t + dt > lim()) { s.t = lim(); break; }
    // Début de cycle : bénédiction « Aha obtient 1 tour supplémentaire » (avant les actions du cycle).
    const cyc = enc.cycle(Math.max(0.001, s.t + dt));
    if (cyc > enc.cycleVu) {
      enc.cycleVu = cyc;
      if (enc.ahaCycle && s.aha) { s.acteur = s.aha; ahaInstant(s, enc.ahaCycle); s.acteur = null; }
      else if (enc.ahaCycle) rireSansAllegresse(s, enc.ahaCycle);
      if (enc.turb || enc.tempete) benedictionCycle(s);
      if (enc.mode === "arbitrage" && cyc >= 3) {
        // Chaos en milieu de partie (événement de combat 30502 / 30503, wiki « Middlegame Mayhem ») : à partir
        // du cycle 3, au début de chaque cycle, DGT finaux de l'équipe +50 % (cumulable).
        enc.mayhem = (enc.mayhem || 0) + 1;
        s.say(`Chaos en milieu de partie (${enc.mayhem} cumul(s), DGT finaux +${enc.mayhem * 50} %)`);
      }
    }
    s.t += dt;
    enc.avancerCycles(s.t);
    for (const x of units) x.av -= dt;
    finPostOp(s);
    if (u.galaDe) {
      s.acteur = null;
      galaFinAnnee(s, u.galaDe, CAP);
      u.av = 10000 / u.spd;
    } else if (u.jeton) {
      s.acteur = null;
      u.av = 10000 / u.spd;
      u.agir();
      s.ultsPrets();
    } else if (u.incubDe) {
      s.acteur = null;
      parturition(s, u.incubDe);
    } else if (u instanceof Ennemi) {
      s.acteur = null;
      tourEnnemi(s, u, CAP);
      if (u.px && u.px.parfum && u.alive) { const dv = u.px.s5[0] * u.vitBase; u.px.vit += dv; changerVit(u, dv); }
      if (u.alive) u.av = ((u.retardAction || 1) * 10000) / u.spd + Math.max(0, u.av);
      if (u.alive && u.tempeteZ) u.hp = Math.max(1, u.hp - u.tempeteZ * u.max * (u.d.actions || 1)); // Châtiment de la Loi : 20 % des PV max après chaque capacité
      if (u.renfBras > 0 && u.alive && !u.renfNeuf && --u.renfBras <= 0) polluxFinRenfort(u);
      u.renfNeuf = false;
      if (u.alive && u.degel) { u.degel = false; u.av = Math.max(0, u.av - (0.5 * 10000) / u.spd); }
      s.ultsPrets();
    } else if (u === s.aha) {
      s.acteur = u;
      ahaInstant(s);
      glutAha(s);
      s.acteur = null;
      if (u.av <= 0) u.av = 10000 / u.spd;
      s.ultsPrets(); // comme après toute action
    } else { s.tourAllie(u); glutCompetence(s, u); s.ultsPrets(); if (u.antinomie) antinomieFin(s, u); }
    for (const a of s.allies) if (a.antinomie) antinomieCout(s, a);
    for (const x of enc.champ) if (x.px && x.alive && x.px.brise) guideBrise(s, x);
    if (enc.glut && enc.glut.alive) glutInsere(s, enc.glut);
    if (u.savon) savonApres(s, u);
    pamApres(s);
    if (enc.idole) idoleSuite(s);
    for (const x of enc.champ) if (x.px && x.alive && x.px.pret && !x.broken) polluxCharge(s, x);
    // Contre-attaques différées (Contre de couple du Serpentes volans) et placement après Incubation.
    while (enc.contres && enc.contres.length && s.allies.some((a) => a.alive)) {
      const e = enc.contres.shift();
      if (e.contreSur) { xuanContre(s, e, CAP); continue; }
      if (e.fourImmediat) {
        e.fourImmediat = false;
        if (e.alive && !e.fourCharge) { e.fourCharge = true; s.say(`${e.nom} : Allumage du four (agit immédiatement)`); }
        continue;
      }
      const c = e.alive && e.bossData && e.bossData.tourbillon && capNommee(e, CAP, e.bossData.tourbillon.contre);
      if (c) attaqueEnnemie(s, e, c);
    }
    for (const x of enc.champ) if (x.alive && x.placeApresIncub && x.incub) x.av = x.incub.av + 0.01;
    if (enc.cfg.fever && enc.feverPret && !enc.surge) feverDebut(s); // 2210_Insert : la Ferveur démarre à la fin de l'action qui a rempli la jauge
  }
  const ko = s.allies.filter((a) => !a.alive).length;
  const nv = enc.vagues.length;
  const progres = enc.finie ? 1 : Math.min(1, (enc.iVague + 1 - enc.pvTotal() / enc.pvMaxTotal()) / Math.max(1, nv));
  return { av: s.t, cycles: enc.cycle(Math.max(0.001, s.t)), vaincu: enc.finie, morts: enc.morts, ko, progres, points: enc.pointsVague.reduce((t, v) => t + (v || 0), 0) };
}

export { reservePC, Ennemi, Rencontre, runRencontre, definirGlobaux, dotPersoDe, PRIO_ULT, ultSoinRetenu };


/* ------------------------------------------------------------------------------------------
 * Malus infligés aux alliés par les capacités ennemies (texte du jeu + paramètres) :
 * Gel (tour perdu), Emprisonnement (action retardée de 30 %, VIT −10 %), Entrave (retard de 20 %),
 * Faille du vent / Saignement / Brûlure / Stupéfaction (DGT au début du tour de l'allié).
 * Chances de base réduites par la RÉS aux effets (et au contrôle) via malusAllie ; dissipables.
 * Paramètres du jeu : [multiplicateur, chance, durée, multiplicateur du DoT] (ordre le plus fréquent).
 * ------------------------------------------------------------------------------------------ */
const MALUS_ENNEMIS = [
  ["gel", /(geler|appliquer gel|infliger gel|de les geler|de la geler|de le geler)/i, "ice", true],
  ["empris", /(appliquer|infliger|avec)[^.]*emprisonnement/i, "imag", true],
  ["entrave", /(appliquer|infliger|avec|provoquer)[^.]*(entrave|enchevêtrement)/i, "quantum", true],
  ["faille", /(appliquer|infliger|avec)[^.]*faille du vent/i, "wind", false],
  ["saign", /(appliquer|infliger|avec)[^.]*saignement/i, "phys", false],
  ["brulure", /(appliquer|infliger|avec)[^.]*brûlure/i, "fire", false],
  ["choc", /(appliquer|infliger|avec)[^.]*stupéfaction/i, "light", false],
  // Murata Graphia : Rancune enflammée (contrôle du jeu, liste des contrôles) — voir malusDebutTour.
  ["rancune", /(appliquer|infliger|avec)[^.]*rancune enflammée/i, "fire", true],
];
function malusDeCapacite(c) {
  const t = c.texte || "";
  const m = MALUS_ENNEMIS.find(([, r]) => r.test(t));
  if (!m) return null;
  const [type, , elem, controle] = m;
  const p = c.params || [];
  const reste = p.slice(1);
  const chance = reste.find((v) => v > 0 && v <= 1.5) ?? (/fortes chances/i.test(t) ? 1 : 0.5);
  const iC = reste.indexOf(chance);
  const tours = reste.slice(iC + 1).find((v) => Number.isInteger(v) && v >= 1 && v <= 5) || (controle ? 1 : 2);
  const iT = reste.indexOf(tours);
  const v = reste.slice(Math.max(iC, iT) + 1).find((x) => x > 0 && x < 5) || 0;
  if (type === "rancune") return { type, elem, controle, chance: 2, tours: 1, v: 2, extinction: 0.33, pitie: 2, perte: 0.3, soin: 0.3, resilience: 0.7 };
  return { type, elem, controle, chance, tours, v };
}
function poserMalusEnnemi(s, e, a, m) {
  if (m.controle && (a.buffs.pareFeu || 0) > 0) { s.say(`${a.name} : Pare-feu (contrôle bloqué)`); return; }
  const chance = m.type === "rancune" && e.bossData && e.bossData.rancune ? e.bossData.rancune.chance : m.chance;
  const pose = s.malusAllie(a, { nom: m.type, chance, controle: m.controle, dot: !m.controle, dissipable: true });
  if (!pose) return;
  const l = a.malus[a.malus.length - 1];
  Object.assign(l, { type: m.type, tours: m.tours, retard: m.retard, src: e, v: m.v, elem: m.elem, extinction: m.extinction, pitie: m.pitie, perte: m.perte, soin: m.soin, resilience: m.resilience });
  const rc = m.type === "rancune" && e.bossData && e.bossData.rancune;
  if (rc) Object.assign(l, { tours: rc.tours, v: rc.v, extinction: rc.extinction, pitie: rc.pitie, perte: rc.perte, soin: rc.soin, resilience: rc.resilience });
  if (m.type === "empris") { a.av += (0.3 * 10000) / a.spd; changerVit(a, -0.1 * a.vitBase); l.vit = 0.1 * a.vitBase; }
  if (m.type === "entrave") a.av += ((m.retard || 0.2) * 10000) / a.spd;
  if (m.type === "forteReverb") a.av += (m.retard * 10000) / a.spd;
  s.say(`${a.name} subit ${m.type} (${e.nom})`);
  // Effet exclusif de Louve d'argent Niv. 999 (compte ou équipe) : après un contrôle ennemi sur un
  // allié, tous les alliés obtiennent Pare-feu (immunité aux contrôles ennemis, 1 tour) ; 1 fois par vague.
  const sw = (s.globaux && s.globaux.sw999) || s.has("sw999");
  if (m.controle && sw && s.enc && s.enc.pareFeuVague !== s.enc.iVague) {
    s.enc.pareFeuVague = s.enc.iVague;
    for (const x of s.allies) if (x.alive) x.buffs.pareFeu = Math.max(x.buffs.pareFeu || 0, 1);
    // Vidéo du joueur : « Malus dissipé : Emprisonnement » en même temps que Pare-feu → le contrôle qui
    // vient d'être posé est retiré (VIT rendue ; le recul d'action déjà subi reste).
    const i = (a.malus || []).indexOf(l);
    if (i >= 0) { a.malus.splice(i, 1); if (l.vit) changerVit(a, l.vit); }
    s.say("Pare-feu (effet exclusif de Louve d'argent Niv. 999)");
  }
}
/** Début du tour d'un allié : DoT et contrôles ennemis. Renvoie vrai si le tour est perdu (Gel). */
const BLOQUANTS = new Set(["gel", "empris", "entrave", "forteReverb", "indignation"]);
/** Gel, Emprisonnement, Entrave et Forte réverbération portent DisableAction (GlobalModifier_Common_Specific.json) : pas d'ultime tant qu'ils durent. */
export const allieBloque = (u) => !!u.malus && u.malus.some((m) => BLOQUANTS.has(m.type));

/* Réverbération (MCommon_Unstable) : attaqué, l'allié passe en Forte réverbération (MCommon_Shake) : action retardée de 70 % (40 % ou 20 % selon
 * l'ennemi) puis tour perdu (DisableAction, une durée, sans LifeStepMoment, comme l'Étourdissement). L'Envoyée spectrale verrouille alors une cible
 * et lui réserve Mandat divin, seule action de son tour suivant (MMonster_W2_Valkyrie02_00_RemoveOneMore). */
const ENVOYEE_IA = "Monster_W2_Valkyrie02_00_AI.json", MANDAT = "MMonster_W2_Valkyrie02_00_DynamicAI_ToastAndEffect";
const aType = (a, type) => (a.malus || []).some((m) => m.type === type);
function poserReverb(s, e, a, type, chance, tours, retard) {
  if (!a || !a.alive || a.mem || aType(a, "reverb") || aType(a, "forteReverb")) return;
  poserMalusEnnemi(s, e, a, { type, elem: "phys", controle: type === "forteReverb", chance, tours, v: 0, retard });
}
export function reverbApresAttaque(s, e, c, cibles) {
  for (const a of new Set(cibles)) {
    const m = a && a.alive && (a.malus || []).find((x) => x.type === "reverb");
    if (!m) continue;
    a.malus.splice(a.malus.indexOf(m), 1);
    poserReverb(s, e, a, "forteReverb", Infinity, 1, m.retard);
  }
  if (e.d.ia === ENVOYEE_IA && (c.cle === "Skill04" || c.cle === "Skill06")) {
    if (e.iaMods) e.iaMods.delete(MANDAT);
    const a = cibles[0];
    if (c.cle === "Skill04" && a && a.malus) a.malus = a.malus.filter((m) => m.type !== "forteReverb");
  }
  const p = c.params || [];
  if (/^(Conjuration|Trancheuse du mal)$/.test(c.nom)) poserReverb(s, e, cibles[0], "reverb", p[1], p[2], 0.7);
  else if (c.nom === "Yin Yang inversés") {
    const l = s.cibles().filter((a) => !a.mem && !aType(a, "reverb") && !aType(a, "forteReverb"));
    for (let n = s.cibles().length >= 3 ? 2 : 1; n > 0 && l.length; n--) poserReverb(s, e, l.splice(Math.floor(s.rand() * l.length), 1)[0], "reverb", p[1], p[2], 0.7);
  } else if (c.nom === "Collision de la troisième orbite") {
    const g = armureGuerreDe(s.enc, e);
    if (g && g.n > 0) poserReverb(s, e, cibles[0], "reverb", p[1], p[2], p[3]);
  } else if (c.nom === "Mouline-visage") poserReverb(s, e, cibles[0], "forteReverb", p[1], 1, p[3]);
  for (const x of s.enc.champ) if (x !== e) envoyeeVerrou(s, x);
}
/** Hors de son tour ou à la fin de celui-ci : une cible en Forte réverbération est verrouillée. */
function envoyeeVerrou(s, e) {
  if (!e.alive || !e.d || e.d.ia !== ENVOYEE_IA || e.broken || e.gel > 0 || (e.iaMods && e.iaMods.has(MANDAT))) return;
  const l = s.cibles().filter((a) => aType(a, "forteReverb"));
  if (!l.length) return;
  (e.iaMods ||= new Set()).add(MANDAT);
  e.verrou = l[Math.floor(s.rand() * l.length)];
  s.say(`${e.nom} verrouille ${e.verrou.name} (Mandat spirituel)`);
}
function malusDebutTour(s, u) {
  let perdu = false;
  for (const m of u.malus.slice()) {
    if (!m.type) continue;
    const e = m.src;
    if (m.type === "soif") { polluxSoif(s, u, m); continue; }
    if (m.type === "indignation") continue; // retirée après l'attaque forcée (indigneTour)
    if (!m.controle && m.type !== "ralenti" && m.type !== "defmoins" && m.type !== "reverb" && m.type !== "siphon" && m.type !== "armee") {
      // DoT ennemi : Saignement en % des PV max, les autres en ATQ de l'ennemi (DÉF de l'allié).
      const df = dfEff(u);
      const brut = m.type === "saign" && m.v > 0 && m.v <= 0.3 ? u.max * m.v : (e ? e.atq : 0) * (m.v || 0.5) * (1 - df / (df + 200 + 10 * ((e && e.niv) || 80)));
      s.lose(u, brut * s.reducSubie(u, "ennemi"));
    }
    if (m.type === "gel") perdu = true;
    if (m.type === "forteReverb") perdu = "reverb";
    if (m.type === "rancune") {
      // Rancune enflammée (statut du jeu + wiki) : DGT de feu au début du tour (200 % ATQ de Murata), puis :
      //  - Extinction des feux (1 PC) : chance de dissiper 33 % + (1 − 33 %) × échecs / 2 (garantie au 3e essai ;
      //    Config/ConfigAbility/Monster/Monster_W5_Painter_00_Ability, Skill21_Phase02, ByRandomChance), réussite : le
      //    perso récupère 30 % de ses PV max (Bonus_HPRatio) ; échec : il perd 30 % de ses PV max (DOT « ByBaseDamage ») ;
      //    le tour continue quel que soit le résultat ;
      //  - Résilience des flammes (sans PC) : le tour est passé, DGT subis −70 % (Résilience, AllDamageTypeResistance) 1 tour.
      const df = dfEff(u);
      const coup = () => s.lose(u, (e ? e.atq : 0) * (m.v || 2) * (1 - df / (df + 200 + 10 * ((e && e.niv) || 80))) * s.reducSubie(u, "ennemi"));
      coup();
      if (!u.alive) break;
      if (s.sp >= 1) {
        s.sp -= 1;
        const c0 = m.extinction || 0.33;
        const ch = c0 + ((1 - c0) * (m.echecs || 0)) / (m.pitie || 2);
        if (s.rand() < ch) { u.malus.splice(u.malus.indexOf(m), 1); s.heal(u, (m.soin ?? 0.3) * u.max); s.say(`${u.name} : Extinction des feux, Rancune enflammée dissipée`); continue; }
        m.echecs = (m.echecs || 0) + 1;
        s.lose(u, (m.perte ?? 0.3) * u.max);
        s.say(`${u.name} : Extinction des feux ratée`);
      } else {
        perdu = "rancune";
        u.buffs.resilience = 1;
        u.resilienceV = m.resilience || 0.7;
      }
    }
    if (--m.tours <= 0) {
      u.malus.splice(u.malus.indexOf(m), 1);
      if (m.vit) changerVit(u, m.vit);
      if (m.df) u.df += m.df;
      if (m.atk) u.atk += m.atk;
      if (m.dmg) u.dmg += m.dmg;
    }
  }
  if (perdu === "rancune") { u.av = 10000 / u.spd; s.say(`${u.name} : Résilience des flammes, tour passé`); }
  else if (perdu === "reverb") { u.av = 10000 / u.spd; s.say(`${u.name} : Forte réverbération, tour perdu`); }
  else if (perdu) {
    u.av = (0.5 * 10000) / u.spd; // dégel : action avancée de 50 % ensuite
    s.say(`${u.name} gelé : tour perdu`);
  }
  return perdu || !u.alive;
}


function indexerNoms(ENNEMIS) {
  const m = new Map();
  for (const [cle, d] of Object.entries(ENNEMIS)) {
    const k = d.nom.toLowerCase();
    if (!m.has(k)) m.set(k, []);
    m.get(k).push([d.niveau, cle]);
  }
  return m;
}

/**
 * Passifs d'ennemis lisibles dans les textes du jeu (le reste, propre à chaque boss, n'a pas de
 * valeur chiffrée dans le texte) :
 *  - « action supplémentaire à chaque tour » : 2 actions par tour ;
 *  - « Lorsqu'une autre unité de son équipe est vaincue, cette unité agit immédiatement » ;
 *  - « Réduit les DGT subis lorsque l'unité n'est pas en état de Rupture » : 1er paramètre ;
 *  - « Ajoute X à l'ordre d'action … invoque un A ou un B » : une invocation à chaque tour du boss.
 */
function passifsEnnemi(enc, e, caps) {
  for (const c of caps) {
    const fxa = effetsEnnemi(c).attaque;
    if (fxa.length) (e.fxAttaque || (e.fxAttaque = [])).push(...fxa);
    const t = c.texte || "";
    if (/action supplémentaire à chaque tour/i.test(t) && !/désigne/i.test(t)) e.actions = 2;
    if (/autre unité de son équipe est vaincue, cette unité agit immédiatement/i.test(t)) e.vengeance = true;
    if (/Réduit les DGT subis lorsque l'unité n'est pas en état de Rupture/i.test(t)) {
      const v = (c.params || []).find((x) => x > 0 && x < 1);
      if (v) e.reducHorsRupture = v;
      // « Jugement accéléré » (Juge de l'Oubli) : paramètres [réduc. hors Rupture, retard, vuln. en
      // Rupture, DGT à soi en % des PV max] = [0,5, 2, 0,5, 0,2] — mêmes valeurs que le wiki (DGT −50 %
      // hors Rupture ; en Rupture : action retardée de 200 %, DGT subis +50 %, 20 % de ses PV max).
      const p = c.params || [];
      if (/s'inflige des DGT/i.test(t) && /subit plus de DGT/i.test(t) && p.length >= 4) {
        e.ruptureSpeciale = { retard: p[1], vuln: p[2], pvMax: p[3] };
      }
    }
    // Sauvegarde des créatures mémorielles (Crève-cœur, Carapace de colère réprimée) : MCommon_SuperArmor (AllDamageReduce = SkillP01[0]) hors
    // Rupture ; en Rupture, action retardée de SkillP01[1] en plus et MCommon_SuperArmorBreak (AllDamageTypeTakenRatio = SkillP01[2]).
    if (/Réduit les DGT subis lorsque cette unité ne souffre pas de Rupture/i.test(t) && (c.params || []).length === 3 && c.cle === "SkillP01") {
      e.reducHorsRupture = c.params[0];
      e.ruptureSpeciale = { retard: c.params[1], vuln: c.params[2], pvMax: 0 };
    }
    // Voile éphémère (Ombre en décomposition) : Monster_XP_Elite02_01_DamageReduce, Defender_AllDamageReduce sur ATQ normale, compétence,
    // ultime, suivi et capacités insérées ; les DoT et les comidégâts n'y sont pas.
    if (c.nom === "Voile éphémère" && c.params && c.params[0] > 0) e.voile = c.params[0];
    // « Pour chaque invocation vaincue, réduit la robustesse de cette unité » (paramètre en tiers).
    if (/Pour chaque invocation vaincue, réduit la robustesse de cette unité/i.test(t)) {
      const v = (c.params || []).find((x) => x >= 30);
      if (v) e.robParInvocation = v / 3;
    }
    const ordre = /Ajoute [^.]+ à l'ordre d'action\.[^.]*invoque (?:un |une )?([^.]+?)(?: ou (?:un |une )?([^.]+?))?\./i.exec(t);
    if (ordre) {
      const noms = [ordre[1], ordre[2]].filter(Boolean).map((x) => x.trim());
      const meute = e.bossData && e.bossData.meute;
      if (meute) {
        // Unité à part dans l'ordre d'action, VIT fixe (wiki : « Summon the Pack acts at a fixed 105 SPD,
        // and it immediately takes action when Hoolay spawns »).
        enc.jetons = enc.jetons || [];
        const j = { jeton: true, nom: "Invocation de la meute", spd: meute.vit, av: meute.immediat ? 0 : 10000 / meute.vit, de: e,
          actif: () => e.alive, agir: () => {
            // Wiki fandom (Hoolay) : à chaque action de la meute, un loup avance de 85 % (phases 1 et 2),
            // un 2e loup est invoqué en phase 2 et avance de 77 %.
            const av = meute.avance || [0.85];
            const n = e.phase >= 2 && av.length > 1 ? 2 : 1;
            for (let i = 0; i < n; i++) {
              const l = enc.invoquer(noms[Math.floor(enc.s.rand() * noms.length)], e);
              if (l) l.av = (10000 / l.spd) * (1 - av[Math.min(i, av.length - 1)]);
            }
            if (enc.folie) hoolayVit(enc.s);
          } };
        enc.jetons.push(j);
        e.jetonMeute = j;
      } else e.invocTour = () => enc.invoquer(noms[Math.floor(enc.s.rand() * noms.length)], e);
    }
  }
}


/* Fiction pure de type « Fever » (4.7 « Fiction devenue réalité »). Tout est lu dans Config/ConfigAbility/BattleEvent/FantasticStoryHard_Ability_6.json
 * (FantasticStory_BaseAbility_2200 / 2210 et ses sous-capacités) et MazeBuff 3031221-3031224 (ParamList) :
 *  - jauge « valeur de combat » (DV_FantasticStory_BaseAbility_CountSum) de 100 (3031221[0]) ;
 *  - avant la Ferveur : +2 à chaque changement du Panache (3031222 : OnElationPointChange, 100 × 2/100, sans test du sens),
 *    +5 par ennemi éliminé (100 × 3031221[3] = 0,05 ; sauf ennemis sans score), +3 par cible touchée avec Délire / Fan (3031354 / 3031366[2]) ;
 *  - à 100 : insertion de 2210_Insert (événement de combat 30501 de VIT 3031221[5] = 100, aura), Aha obtient un tour supplémentaire à
 *    3031224[0] = 20 Panache fixes (aucun Panache consommé), comidégâts × 3031224[1] pendant ce tour, DGT subis +3031224[2],
 *    VIT d'Aha +3031224[3] tant que l'aura dure ;
 *  - pendant la Ferveur : la jauge ne monte plus ; chaque ennemi éliminé en ajoute 100 × 3031221[4] = 5 à CountSumTemp (plafond
 *    100 × 3031221[1] = 30) ;
 *  - fin : l'événement 30501 agit (OnPhase1 → ForceKill) après 10000 / 100 = 100 VA, ListenBEDelay retire l'aura, et la jauge reprend
 *    CountSumTemp (« FeverBack »). */
const FEVER_SEUIL = 100; // MazeBuff 3031221[0]
const FEVER_PANACHE = 2; // MazeBuff 3031222[0] (valeur de combat par changement de Panache)
const FEVER_MORT = 100 * 0.05; // MazeBuff 3031221[0] × [3] (par ennemi éliminé, avant la Ferveur)
const FEVER_MORT_RETOUR = 100 * 0.05; // MazeBuff 3031221[0] × [4] (par ennemi éliminé, pendant la Ferveur)
const FEVER_RETOUR_MAX = 100 * 0.3; // MazeBuff 3031221[0] × [1]
const FEVER_VIT_BE = 100; // MazeBuff 3031221[5] : VIT de l'événement de combat 30501 (durée = 10000 / VIT)
function feverJauge(s, n) {
  const enc = s.enc;
  if (enc.surge > 0 || enc.feverPret || !(n > 0)) return;
  enc.valeur = (enc.valeur || 0) + n;
  // À 100 : OnDynamicValueChange pose DV_..._TriggerFlag et insère 2210_Insert à la fin de l'action en cours (voir feverDebut).
  if (enc.valeur >= FEVER_SEUIL) enc.feverPret = true;
}
/** Ennemi éliminé (hors ennemis sans score, retirés avec leur cible liée) : +5 avant la Ferveur ; pendant, +5 au retour (30 max). */
function feverMort(s) {
  const enc = s.enc;
  if (enc.surge > 0) enc.surgeRetour = Math.min(FEVER_RETOUR_MAX, (enc.surgeRetour || 0) + FEVER_MORT_RETOUR);
  else feverJauge(s, FEVER_MORT);
}
function feverDebut(s) {
  const enc = s.enc;
  // Le déclencheur attend un ennemi vivant (2210 : ByHaveEnemyAlive / OnWaveMonster) : sans ennemi, la Ferveur démarre à la vague suivante.
  if (!enc.vivants().length) return;
  enc.feverPret = false;
  enc.valeur = 0; // Insert : CountSum = 0
  enc.surge = 1;
  enc.surgeRetour = 0;
  enc.feverVit = 40 + (enc.cfg.fever.buff === "euphorie" ? 20 : 0); // 3031224[3] ; Euphorie 3031353[1]
  s.say("Ferveur combative");
  enc.feverBE = { jeton: true, nom: "Ferveur combative (événement 30501)", spd: FEVER_VIT_BE, av: 10000 / FEVER_VIT_BE, actif: () => enc.surge > 0, agir: () => feverFin(s) };
  enc.jetons = enc.jetons || [];
  enc.jetons.push(enc.feverBE);
  if (s.aha) {
    s.ahaVitBonus = (s.ahaVitBonus || 0) + enc.feverVit;
    ahaVit(s);
    const ac = s.acteur;
    s.acteur = s.aha;
    s.feverTourSup = true;
    ahaInstant(s, 20);
    s.feverTourSup = false;
    s.acteur = ac;
  }
}
function feverFin(s) {
  const enc = s.enc;
  enc.surge = 0;
  enc.jetons = (enc.jetons || []).filter((j) => j !== enc.feverBE);
  enc.feverBE = null;
  enc.valeur = enc.surgeRetour || 0; // aura détruite : CountSum = CountSumTemp
  enc.surgeRetour = 0;
  if (s.aha) { s.ahaVitBonus = 0; ahaVit(s); }
  s.say("Fin de la Ferveur combative");
}
function feverAttaque(s, a, kind, targets, touches = null) {
  const bf = s.enc.cfg.fever.buff;
  const fan = bf === "fan" && a.mem;
  const delire = bf === "delire" && !a.mem && (kind === "basic" || kind === "skill");
  if (fan) gainPanache(s, 2);
  else if (delire) { gainPanache(s, 1); a.feverComp = true; }
  // Texte court des bénédictions du jeu (MazeBuff 3031354 / 3031366, ParamList[2] = 3) : « pour chaque cible
  // ennemie touchée, l'escouade accumule 3 points de valeur de combat supplémentaires » (une fois par ennemi et par attaque).
  if ((fan || delire) && touches) feverJauge(s, 3 * touches.size); // série de Souffles : ennemis touchés dans toute l'attaque
  else if ((fan || delire) && targets) {
    const cle = s.enc.cleAction() + "|" + a.name;
    if (s.feverCle !== cle) { s.feverCle = cle; s.feverVus = new Set(); }
    for (const [t] of targets) {
      const e = s.enc.slot(t);
      if (e && !s.feverVus.has(e)) { s.feverVus.add(e); feverJauge(s, 3); }
    }
  }
}


/* ------------------------------------------------------------------------------------------
 * Particularités d'Arbitrage d'anomalie (et autres modes), lues dans le texte du jeu avec leurs
 * chiffres : Bain de sang, Restes corrompus, Écailles, Inébranlable, Anéantissement,
 * Interférence, Confinement, Enrager, Blocage, Perforation, Ténacité, Stabilité, Inversion,
 * Absorption d'énergie, Armure tenace, L'union fait la force, Provocation, Équilibre, Diminution,
 * Fracture, Perfectionnement éternel, Brise-élan, Tempérament, Affûtage.
 * ------------------------------------------------------------------------------------------ */
function lireParticularites(liste) {
  if (!liste.length) return null;
  const pa = {};
  const num = (t, r, i = 1) => { const m = r.exec(t); return m ? Number(String(m[i]).replace(",", ".")) : null; };
  for (const p of liste) {
    const n = p.nom || "", t = p.texte || "";
    if (/^Bain de sang/.test(n)) pa.bainDeSang = num(t, /perd (\d+) PV/);
    else if (/^Restes corrompus/.test(n)) pa.restes = num(t, /(\d+)% de leurs PV max/) / 100;
    else if (/^Écailles/.test(n)) pa.ecailles = { n: num(t, /avec (\d+) cumuls/), v: num(t, /de (\d+)%/) / 100 };
    else if (/^Inébranlable/.test(n)) pa.inebranlable = true;
    else if (/^Anéantissement/.test(n)) pa.soins = num(t, /de (\d+)%/) / 100;
    else if (/^Interférence/.test(n)) { const m = /(\d+)% ou (\d+)%/.exec(t); pa.interference = m ? [Number(m[1]) / 100, Number(m[2]) / 100] : [0.05, 0.1]; }
    else if (/^Confinement/.test(n)) pa.confinement = { n: num(t, /initialement (\d+) cumuls/), v: num(t, /DGT de (\d+)%/) / 100 };
    else if (/^Enrage/.test(n)) pa.enrager = { v: num(t, /VIT de la cible ennemie de (\d+)%/) / 100, max: num(t, /maximum de (\d+) cumuls/) || 4 };
    else if (/^Blocage/.test(n)) pa.blocage = { n: num(t, /(\d+) cumuls sont atteints/) || 6, energie: (num(t, /fixe de (\d+)%/) || 30) / 100 };
    else if (/^Perforation/.test(n)) pa.perforation = num(t, /augmentent de (\d+)%/) / 100;
    else if (/^Ténacité/.test(n)) pa.tenacite = num(t, /(\d+(?:,\d+)?)% de ses PV max/) / 100;
    else if (/^Stabilité/.test(n)) { pa.stabilite = num(t, /infligés par toutes les cibles alliées de (\d+)%/) / 100; pa.stabiliteSubis = num(t, /DGT subis de (\d+)%/) / 100; }
    else if (/^Inversion/.test(n)) pa.inversion = num(t, /(\d+)% de ses propres PV max/) / 100;
    else if (/^Absorption d'énergie/.test(n)) pa.absorption = num(t, /perd (\d+) points d'énergie/);
    else if (/^Armure tenace/.test(n)) pa.armure = num(t, /de (\d+) cumuls/);
    else if (/^L'union fait la force/.test(n)) pa.union = num(t, /réduits de (\d+)%/) / 100;
    else if (/^Provocation/.test(n)) pa.provocation = num(t, /attaquée (\d+) fois/);
    else if (/^Équilibre/.test(n)) pa.equilibre = { haut: num(t, /, (\d+) personnage/) || 1 };
    else if (/^Diminution/.test(n)) pa.diminution = num(t, /de (\d+)%/) / 100;
    else if (/^Fracture/.test(n)) pa.fracture = num(t, /(\d+(?:,\d+)?)% de ses PV max/) / 100;
    else if (/^Perfectionnement/.test(n)) pa.perfection = { v: num(t, /de (\d+)%/) / 100, cd: num(t, /critiques subis de (\d+)%/) / 100 };
    else if (/^Brise-élan/.test(n)) pa.briseElan = { v: num(t, /de (\d+)%/) / 100, cd: num(t, /critiques qu'elle subit de (\d+)%/) / 100 };
    else if (/^Tempérament/.test(n)) pa.temperament = num(t, /de (\d+)%/) / 100;
    else if (/^Affûtage/.test(n)) pa.affutage = { n: num(t, /initialement (\d+) cumuls/), v: num(t, /de (\d+)%/) / 100 };
  }
  return pa;
}

/** Début du combat (appelé une fois au premier tour allié) : PV, énergie, VIT, cumuls d'allié. */
function paDepart(s) {
  const pa = s.enc.pa;
  if (pa.departFait) return;
  pa.departFait = true;
  const persos = s.allies.filter((a) => !a.mem);
  for (const a of persos) {
    if (pa.restes) a.hp = Math.max(1, a.hp - a.max * pa.restes);
    if (pa.diminution) { a.energy = (a.energy || 0) * (1 - pa.diminution); a.buffs.diminution = 2; }
    if (pa.confinement) a.confinement = pa.confinement.n;
    if (pa.affutage) a.affutage = pa.affutage.n;
  }
  if (pa.equilibre) {
    const tri = persos.slice().sort((a, b) => b.spd - a.spd);
    for (const a of tri.slice(0, pa.equilibre.haut)) changerVit(a, -0.2 * a.vitBase);
    const bas = tri[tri.length - 1];
    if (bas) changerVit(bas, 0.15 * bas.vitBase);
  }
}
function paDebutTourAllie(s, u) {
  const pa = s.enc.pa;
  paDepart(s);
  // Bain de sang (ChallengePeakBattle_BaseAbility_0018) : OnPhase1 de toute cible alliée créée, sauf CastoriceServant ; LoseHP
  // « ConsumeShield » (le bouclier absorbe d'abord), sans plancher (coup fatal possible).
  // Dragon de Dan Heng • PT, comptes à rebours, Fuyuan… : unités de l'ordre d'action sans PV (BattleEvent), jamais touchées.
  if (pa.bainDeSang && (u.mem || s.allies.includes(u)) && !(u.mem && u.owner && u.owner.name === "castorice")) {
    const ab = Math.min(u.shield || 0, pa.bainDeSang);
    u.shield = (u.shield || 0) - ab;
    u.hp -= pa.bainDeSang - ab;
    if (u.hp <= 0 && !u.mem) s.coupFatal(u);
    else if (u.hp <= 0) (u.disparition ? u.disparition(s) : memDisparait(s));
  }
  if (u.mem) return;
  u.blocage = 0;
}
function paAttaqueAllie(s, a) {
  const pa = s.enc.pa;
  const u = a.mem ? a.owner : a;
  if (!u) return;
  if (pa.inversion) u.hp = Math.max(1, u.hp - u.max * pa.inversion);
  if (pa.absorption && u.energy != null && u.energy < u.ecost) u.energy = Math.max(0, u.energy - pa.absorption);
  if (pa.blocage && !a.mem) {
    u.blocage = (u.blocage || 0) + 1;
    if (u.blocage >= pa.blocage.n) {
      u.blocage = 0;
      u.av += (0.3 * 10000) / u.spd; // Emprisonnement 1 tour (retard)
      u.energy = Math.max(0, (u.energy || 0) - pa.blocage.energie * (u.ecost || 0));
    }
  }
}
function paUltAllie(s, a) {
  const pa = s.enc.pa;
  if (a.confinement > 0) a.confinement -= 1;
  if (pa.enrager) for (const e of s.enc.vivants()) {
    if ((e.enrage || 0) >= pa.enrager.max) continue;
    e.enrage = (e.enrage || 0) + 1;
    e.spd = e.vitBase * (1 + pa.enrager.v * e.enrage);
  }
}
/** Multiplicateurs de DGT subis par l'ennemi (et de critique) selon les particularités. */
function paDegatsSubis(s, e, x, d) {
  const pa = s.enc.pa;
  const u = x.owner;
  let cd = x.crit > 1 ? x.crit - 1 : 0;
  let cdRed = 0;
  if (pa.ecailles && e.ecailles > 0) d *= 1 - pa.ecailles.v * e.ecailles;
  if (e.armure > 0) d *= 1 - 0.15 * e.armure;
  if (pa.union) { const n = s.allies.filter((a) => a.alive).length + s.extra.filter((y) => y.alive && y.mem).length; d *= 1 - Math.max(0, pa.union - 0.2 * Math.max(0, n - 4)); }
  if (pa.stabilite) d *= 1 - pa.stabilite;
  if (u && u.confinement > 0 && pa.confinement) d *= 1 - pa.confinement.v * u.confinement;
  if (pa.perfection && e.perfection > 0) { d *= 1 - pa.perfection.v * e.perfection; cdRed += pa.perfection.cd * e.perfection; }
  if (pa.briseElan && e.briseElan > 0) { d *= 1 - pa.briseElan.v * e.briseElan; cdRed += pa.briseElan.cd * e.briseElan; }
  if (pa.temperament) cdRed += pa.temperament * 100 * (1 - e.hp / e.max);
  if (pa.affutage && u && u.affutage > 0) cdRed += pa.affutage.v * u.affutage;
  if (cd > 0 && cdRed > 0) d *= (1 + Math.max(0, cd - cdRed)) / (1 + cd);
  const cleAttaque = `${s.t}|${(u && u.name) || ""}|${x.kind || ""}`;
  if (x.attack && e.derniereAttaque !== cleAttaque) {
    // Cumuls posés par l'attaque (après le calcul de ce coup) : une fois par attaque, pas par coup
    // (« chaque fois qu'elles sont attaquées »).
    e.derniereAttaque = cleAttaque;
    if (pa.ecailles && e.ecailles > 0) e.ecailles -= 1;
    if (pa.perfection && !e.broken) e.perfection = Math.min(10, (e.perfection || 0) + 1);
    if (pa.briseElan) e.briseElan = x.kind === "fua" ? Math.max(0, (e.briseElan || 0) - 5) : Math.min(10, (e.briseElan || 0) + 1);
    if (pa.tenacite) e.bouclierPa = (e.bouclierPa || 0) + e.max * pa.tenacite;
    if (pa.provocation) {
      e.attaquesSubies = (e.attaquesSubies || 0) + 1;
      if (e.attaquesSubies >= pa.provocation && e.alive) { e.attaquesSubies = 0; iaEnnemi(s, e, s.enc.cfg.capacites || {}); }
    }
  }
  if (e.bouclierPa > 0) { const a = Math.min(e.bouclierPa, d); e.bouclierPa -= a; d -= a; } // Ténacité
  return d;
}
function paAllieTouche(s, e, a) {
  const pa = s.enc.pa;
  if (pa.fracture && a.alive) {
    a.fracture = (a.fracture || 0) + 1;
    a.hp = Math.max(1, a.hp - a.max * pa.fracture * a.fracture);
  }
}
