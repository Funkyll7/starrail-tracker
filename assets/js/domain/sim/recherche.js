/**
 * recherche.js — « les 3 meilleures possibilités de mon compte ».
 *
 * Toutes les équipes de 4 formables avec les persos simulés du compte, sous
 * les trois bonus, puis le meilleur équipement (cônes possédés + sets) pour
 * les plus prometteuses. Seul critère : l'AV (score moyen).
 *
 * En trois tours, pour que ça tienne en une minute :
 *   1. CRIBLE   : toutes les équipes × bonus, 8 combats par calage (24) ;
 *   2. AFFINAGE : les 15 meilleures, 40 combats par calage (120) ;
 *   3. ÉQUIPEMENT : les 6 meilleures passent par optimiseur.js (cônes + sets),
 *      et on classe sur le résultat final.
 * Le crible peut être découpé en morceaux (`criblerMorceau`) pour être réparti
 * sur plusieurs workers.
 */

import { simulateEnsemble } from "./battle.js";
import { equipePourSim, kitSimule } from "./profils.js";
import { optimiserTout } from "./optimiseur.js";
import { moyenne, resumeCourt } from "./palier.js";

export const BUFFS = ["force", "innervation", "momentum"];

/** Persos simulables du compte, hors exclus (ex. l'équipe du Nœud 1). */
export function vivier(personnages, exclus = []) {
  return Object.values(personnages)
    .filter((p) => !p.supprime && kitSimule(p.kit) && !exclus.includes(p.id))
    .map((p) => p.id)
    .sort();
}

export function combinaisons(ids, k = 4) {
  const out = [];
  const rec = (debut, acc) => {
    if (acc.length === k) {
      out.push(acc.slice());
      return;
    }
    for (let i = debut; i < ids.length; i++) {
      acc.push(ids[i]);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

/** Ordre de jeu : celui de l'équipe enregistrée si elle existe, sinon DPS d'abord. */
const PRIORITE = ["castorice", "feixiao", "acheron", "theherta", "himeko", "blackswan", "moze", "jiaoqiu"];
function ordonner(membres, personnages) {
  const rang = (id) => {
    const i = PRIORITE.indexOf(personnages[id].kit);
    return i < 0 ? 99 : i;
  };
  return membres.slice().sort((a, b) => rang(a) - rang(b));
}

export function evaluerEquipe(membres, personnages, buff, ensemble, n, seed0 = 1000) {
  const { team } = equipePourSim(membres, personnages);
  return simulateEnsemble(team, buff, ensemble, n, seed0);
}

/** Tour 1 sur un morceau de la liste (utilisable par un worker). */
export function criblerMorceau({ essais, personnages, ensemble, n = 8 }) {
  return essais.map(({ membres, buff }) => {
    const r = evaluerEquipe(membres, personnages, buff, ensemble, n);
    return { membres, buff, moy: moyenne(r), med: r.med };
  });
}

export function listeEssais(personnages, exclus = [], buffs = BUFFS) {
  const essais = [];
  for (const c of combinaisons(vivier(personnages, exclus))) {
    const membres = ordonner(c, personnages);
    for (const buff of buffs) essais.push({ membres, buff });
  }
  return essais;
}

/**
 * Tours 2 et 3. `crible` = résultat du tour 1 (toutes équipes confondues).
 */
export function finir({ crible, personnages, inventaire = [], ensemble, cible, confiance = 0.5, top = 3, onProgress = () => {} }) {
  const affines = crible
    .slice()
    .sort((a, b) => b.moy - a.moy)
    .slice(0, 15)
    .map((e, i) => {
      onProgress({ etape: "affinage", fait: i + 1, total: 15 });
      const r = evaluerEquipe(e.membres, personnages, e.buff, ensemble, 40);
      return { ...e, moy: moyenne(r), res: r };
    })
    .sort((a, b) => b.moy - a.moy);

  const candidats = affines.slice(0, 6);
  const finals = candidats.map((e, i) => {
    const o = optimiserTout({
      membres: e.membres, personnages, inventaire, buff: e.buff, ensemble, cible, confiance, n: 40,
      options: { cones: true, sets: true, stats: false },
      onProgress: (p) => onProgress({ etape: `équipement ${i + 1}/6`, fait: p.fait, total: p.total }),
    });
    return {
      membres: e.membres,
      buff: e.buff,
      telle: { moy: o.avant.moy, med: o.avant.med, av: o.avant.av, chance: o.avant.chance, resume: o.avant.resume },
      optimisee: o.apresSets,
      changements: o.changements,
      alternatives: o.alternatives,
      hypos: o.hypos,
      resumeFinal: o.apresEquipement.resume,
    };
  });
  finals.sort((a, b) => b.optimisee.moy - a.optimisee.moy);
  return {
    teste: crible.length,
    affines: affines.map((e) => ({ membres: e.membres, buff: e.buff, moy: e.moy, pts: e.res.scoreMed, ptsHaut: e.res.scoreP90, av: e.res.med })),
    meilleures: finals.slice(0, top),
    autres: finals.slice(top),
  };
}

/** Tout d'un coup (tests Node, ou repli sans workers). */
export function chercherMeilleures(o) {
  const essais = listeEssais(o.personnages, o.exclus || []);
  const crible = [];
  const pas = 200;
  for (let i = 0; i < essais.length; i += pas) {
    crible.push(...criblerMorceau({ essais: essais.slice(i, i + pas), personnages: o.personnages, ensemble: o.ensemble }));
    (o.onProgress || (() => {}))({ etape: "crible", fait: Math.min(essais.length, i + pas), total: essais.length });
  }
  return finir({ ...o, crible });
}

export { resumeCourt };
