/**
 * optimiseur.js — « tout essayer » : cônes possédés, assortiments de
 * reliques, puis sous-stats, et sortir le plan le plus efficace.
 *
 * Ordre, du moins cher au plus cher pour le joueur :
 *   1. CÔNES : réattribuer les cônes que tu possèdes (gratuit, immédiat) ;
 *   2. SETS  : changer d'assortiment de reliques (il faut farmer les pièces,
 *              à sous-stats égales à celles d'aujourd'hui) ;
 *   3. STATS : les rolls de sous-stats qui manquent encore pour le palier.
 * Chaque étape part du résultat de la précédente.
 *
 * Toutes les évaluations rejouent les mêmes combats (mêmes graines) : un écart
 * entre deux options vient de l'équipement, pas du hasard. Un gain sous
 * SEUIL points de score moyen est considéré comme nul.
 *
 * CRITÈRE UNIQUE : le score moyen, c'est-à-dire l'AV (score = 4000 − AV quand
 * le boss tombe). Tout est testé, y compris ce qui ralentit un perso : si le
 * surplus de soins fait gagner plus d'AV que la vitesse perdue, c'est retenu.
 * Les drapeaux « fragile » et « timing » ne sont qu'une INFORMATION.
 */

import { simulateEnsemble } from "./battle.js";
import { equipePourSim, coneDe, equipementHypothetique, statsPourSim } from "./profils.js";
import { CONES, VOIE_KIT, coneParId, seulementS1 } from "./catalogue-cones.js";
import { lireConfig, configVersSets, libelleConfig, candidatsCaverne, PLANAIRES, memeCaverne } from "./sets.js";
import { optimiser as optimiserRolls, scoreA, moyenne, resumeCourt } from "./palier.js";

export const SEUIL = 8;

function mesurer(res, cible, confiance) {
  return {
    moy: moyenne(res),
    seuil: scoreA(res, confiance),
    med: res.scoreMed,
    chance: res.scores.filter((x) => x >= cible).length / res.n,
    av: res.med,
    parP: res.moyParP || [],
  };
}

/**
 * Un gain est ROBUSTE s'il est positif sous chacun des trois calages du boss.
 * Les gains qui n'apparaissent que sous un calage viennent souvent d'un effet
 * de seuil dans l'ordre des tours : réels dans le modèle, fragiles en jeu.
 */
function robuste(m, ref) {
  if (!m.parP.length || m.parP.length !== ref.parP.length) return true;
  return m.parP.every((v, i) => v - ref.parP[i] > 0);
}

/**
 * Le simulateur lance chaque ultime dès qu'il est prêt et joue une rotation
 * fixe. Un équipement qui donne MOINS d'énergie ou MOINS de vitesse peut donc
 * « gagner » simplement parce qu'il décale un tour ou un ultime — ce qu'en jeu
 * on obtient en retenant l'ultime, et qui ne tient pas d'une run à l'autre.
 * Ces gains-là sont signalés et jamais retenus automatiquement.
 */
function suspectTiming(perso, hypo) {
  const eq = equipementHypothetique(perso, hypo);
  if ((eq.stats.err || 0) < ((perso.stats || {}).err || 0) - 0.5) return true;
  const st = statsPourSim(perso, {}, hypo);
  if (st && st.effets.some((e) => /^energie/.test(e.t) && e.v < 0)) return true;
  // Gagner en RALENTISSANT un perso, c'est presque toujours un effet d'ordre
  // des tours propre au modèle — sauf quand ça garde un bonus de CRIT
  // (Poétesse sous 95 / 110 de VIT).
  const avant = statsPourSim(perso);
  return Boolean(st && avant && st.spd < avant.spd - 0.5 && st.crCond <= avant.crCond);
}

/**
 * @param {object} o
 * @param {string[]} o.membres
 * @param {object}   o.personnages
 * @param {{id: string, s: number, n?: number}[]} o.inventaire   cônes possédés
 * @param {string}   o.buff
 * @param {object[]} o.ensemble
 * @param {number}   o.cible
 * @param {number}   [o.confiance=0.5]
 * @param {number}   [o.n=40]
 * @param {{cones?: boolean, sets?: boolean, stats?: boolean}} [o.options]
 */
export function optimiserTout(o) {
  const {
    membres, personnages, inventaire = [], buff, ensemble, cible, confiance = 0.5, n = 40,
    options = { cones: true, sets: true, stats: true }, onProgress = () => {},
  } = o;
  const seed0 = 1000;
  const evalue = (hypos) => {
    const { team } = equipePourSim(membres, personnages, {}, hypos);
    return simulateEnsemble(team, buff, ensemble, n, seed0);
  };
  const simules = membres.filter((id) => personnages[id] && personnages[id].kit);

  // Travail total (pour la barre de progression).
  const conesPour = (id) => {
    const voie = VOIE_KIT[personnages[id].kit];
    if (!voie) return [];
    const actuel = coneDe(personnages[id]);
    return inventaire
      .map((x) => ({ ...x, cat: coneParId(x.id) }))
      .filter((x) => x.cat && x.cat.voie === voie && !(actuel && actuel.cat && actuel.cat.id === x.id && (actuel.s || 1) === (x.s || 1)));
  };
  let total = 1;
  if (options.cones) for (const id of simules) total += conesPour(id).length;
  if (options.sets) for (const id of simules) total += candidatsCaverne(personnages[id].kit).length + PLANAIRES.length + 4;
  let fait = 0;
  const tick = (etape) => onProgress({ fait: ++fait, total, etape });

  const base = evalue({});
  const mBase = mesurer(base, cible, confiance);
  tick("départ");
  const hypos = {};
  const changements = [];
  const alternatives = {};
  let courant = mBase;
  let resCourant = base;

  /* ------------------------------ 1. cônes ------------------------------ */
  if (options.cones) {
    const essais = [];
    for (const id of simules) {
      const liste = [];
      for (const c of conesPour(id)) {
        const r = evalue({ [id]: { cone: { id: c.id, s: c.s || 1 } } });
        const m = mesurer(r, cible, confiance);
        const timing = suspectTiming(personnages[id], { cone: { id: c.id, s: c.s || 1 } });
        liste.push({ id: c.id, s: c.s || 1, nom: c.cat.nom, gain: m.moy - mBase.moy, chance: m.chance, av: m.av, pts: m.med, s1: seulementS1(c.cat), robuste: robuste(m, mBase), timing });
        tick("cônes");
      }
      liste.sort((a, b) => b.gain - a.gain);
      alternatives[id] = { ...(alternatives[id] || {}), cones: liste };
      for (const x of liste) if (x.gain >= SEUIL) essais.push({ perso: id, ...x });
    }
    // Attribution gloutonne en respectant le nombre d'exemplaires possédés.
    essais.sort((a, b) => b.gain - a.gain);
    const utilise = new Map();
    for (const id of simules) {
      const c = coneDe(personnages[id]);
      if (c && c.cat) utilise.set(c.cat.id, (utilise.get(c.cat.id) || 0) + 1);
    }
    const exemplaires = (cid) => inventaire.filter((x) => x.id === cid).reduce((t, x) => t + (x.n || 1), 0);
    const attribue = new Set();
    for (const e of essais) {
      if (attribue.has(e.perso)) continue;
      if ((utilise.get(e.id) || 0) >= exemplaires(e.id)) continue;
      const ancien = coneDe(personnages[e.perso]);
      if (ancien && ancien.cat) utilise.set(ancien.cat.id, utilise.get(ancien.cat.id) - 1);
      utilise.set(e.id, (utilise.get(e.id) || 0) + 1);
      attribue.add(e.perso);
      hypos[e.perso] = { cone: { id: e.id, s: e.s } };
    }
    if (attribue.size) {
      const r = evalue(hypos);
      const m = mesurer(r, cible, confiance);
      if (m.moy - courant.moy >= SEUIL) {
        for (const id of attribue) {
          const c = hypos[id].cone;
          changements.push({
            type: "cone", perso: id, quoi: `${coneParId(c.id).nom} S${c.s}`,
            avant: personnages[id].cone ? `${personnages[id].cone.nom} S${personnages[id].cone.s || 1}` : "aucun",
            gain: (alternatives[id].cones.find((x) => x.id === c.id) || {}).gain || 0,
          });
        }
        courant = m;
        resCourant = r;
      } else {
        for (const id of attribue) delete hypos[id];
      }
    }
  }
  const mApresCones = courant;

  /* ------------------------------ 2. sets ------------------------------ */
  if (options.sets) {
    const meilleurs = {};
    for (const id of simules) {
      const p = personnages[id];
      const cfg0 = lireConfig(p.sets);
      const avec = (cfg) => evalue({ ...hypos, [id]: { ...(hypos[id] || {}), sets: configVersSets(cfg) } });
      const liste = [];
      const essayer = (cfg) => {
        const m = mesurer(avec(cfg), cible, confiance);
        const actuel = memeCaverne(cfg.caverne, cfg0.caverne) && cfg.planaire === cfg0.planaire;
        const timing = !actuel && suspectTiming(p, { ...(hypos[id] || {}), sets: configVersSets(cfg) });
        liste.push({ cfg, libelle: libelleConfig(cfg), gain: m.moy - courant.moy, chance: m.chance, av: m.av, pts: m.med, actuel, robuste: actuel || robuste(m, courant), timing });
        tick("sets");
        return m;
      };
      // Cavernes avec le planaire actuel, puis planaires avec la caverne actuelle.
      const cavernes = candidatsCaverne(p.kit);
      if (cfg0.caverne && !cavernes.some((c) => memeCaverne(c, cfg0.caverne))) cavernes.push(cfg0.caverne);
      for (const c of cavernes) essayer({ caverne: c, planaire: cfg0.planaire });
      const parCav = liste.slice().sort((a, b) => b.gain - a.gain);
      const debutPl = liste.length;
      for (const pl of PLANAIRES) essayer({ caverne: cfg0.caverne || parCav[0].cfg.caverne, planaire: pl.id });
      const parPl = liste.slice(debutPl).sort((a, b) => b.gain - a.gain);
      // Les deux meilleures cavernes × les deux meilleurs planaires.
      for (const c of parCav.slice(0, 2)) {
        for (const pl of parPl.slice(0, 2)) {
          const cfg = { caverne: c.cfg.caverne, planaire: pl.cfg.planaire };
          if (!liste.some((x) => memeCaverne(x.cfg.caverne, cfg.caverne) && x.cfg.planaire === cfg.planaire)) essayer(cfg);
        }
      }
      // Dédoublonner et classer.
      const vus = new Set();
      const propre = [];
      for (const x of liste.sort((a, b) => b.gain - a.gain)) {
        if (vus.has(x.libelle)) continue;
        vus.add(x.libelle);
        propre.push(x);
      }
      alternatives[id] = {
        ...(alternatives[id] || {}),
        sets: propre,
        setsActuels: libelleConfig(cfg0),
        setsInconnus: cfg0.inconnus,
        setsIncomplets: !cfg0.caverne || !cfg0.planaire,
      };
      const top = propre[0];
      if (top && !top.actuel && top.gain >= SEUIL) meilleurs[id] = top;
    }
    // Ajout un par un, du plus gros gain au plus petit : deux bons changements
    // peuvent se gêner (ordre des tours), on ne garde que ce qui tient ENSEMBLE.
    const ids = Object.keys(meilleurs).sort((x, y) => meilleurs[y].gain - meilleurs[x].gain);
    for (const id of ids) {
      const essai = { ...hypos, [id]: { ...(hypos[id] || {}), sets: configVersSets(meilleurs[id].cfg) } };
      const r = evalue(essai);
      const m = mesurer(r, cible, confiance);
      if (m.moy - courant.moy >= SEUIL) {
        Object.assign(hypos, essai);
        changements.push({ type: "sets", perso: id, quoi: meilleurs[id].libelle, avant: alternatives[id].setsActuels, gain: m.moy - courant.moy });
        courant = m;
        resCourant = r;
      }
    }
  }
  const mApresSets = courant;

  /* ------------------------------ 3. stats ------------------------------ */
  let stats = null;
  if (options.stats && courant.seuil < cible) {
    stats = optimiserRolls({
      membres, personnages, buff, ensemble, cible, confiance, n, hypos,
      onProgress: (p) => onProgress({ fait: total, total, etape: `stats · étape ${p.etape}`, sous: p.fait / p.total }),
    });
  }

  const final = stats ? null : resumeCourt(resCourant);
  return {
    cible,
    confiance,
    avant: { ...mBase, resume: resumeCourt(base) },
    apresCones: mApresCones,
    apresSets: mApresSets,
    apresEquipement: { ...courant, resume: final || undefined },
    stats,
    changements,
    alternatives,
    hypos,
    atteint: stats ? stats.atteint : courant.seuil >= cible,
    chanceFinale: stats ? stats.chanceApres : courant.chance,
  };
}

/** Pour l'interface : cônes du catalogue utilisables par un kit. */
export function conesPourKit(kit) {
  const voie = VOIE_KIT[kit];
  return voie ? CONES.filter((c) => c.voie === voie) : [];
}
