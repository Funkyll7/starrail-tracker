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
import { equipePourSim, niveauSim, aDesStats } from "./profils.js";
import { personneDe } from "../groupes.js";
import { optimiserTout } from "./optimiseur.js";
import { moyenne, resumeCourt } from "./palier.js";

export const BUFFS = ["force", "innervation", "momentum"];

/**
 * Persos simulables du compte, hors exclus : un modèle (codé ou générique) ET des
 * stats relevées. Sans stats, on ne simule pas : ce serait inventer le perso.
 */
export function vivier(personnages, exclus = [], { voies = false } = {}) {
  const l = Object.values(personnages)
    .filter((p) => !p.supprime && !p.beta && niveauSim(p) && aDesStats(p) && !exclus.includes(p.id))
    .map((p) => p.id)
    .sort();
  if (voies) return l;
  // Une seule fiche par personnage : la Voie réellement lue en jeu, avant celle équipée d'après un guide.
  const garde = new Map(), rang = (id) => (personnages[id].nonLu || personnages[id].buildUtilise ? 1 : 0);
  for (const id of l) { const g = personneDe(personnages[id]), x = garde.get(g); if (!x || rang(id) < rang(x)) garde.set(g, id); }
  return l.filter((id) => garde.get(personneDe(personnages[id])) === id);
}

/* --------------------------- recherche locale --------------------------- */

const SOUTIENS = ["tribbie", "rmc", "sunday", "robin", "ruanmei", "bronya"];
const SURVIE = ["luocha", "gallagher", "aventurine", "fuxuan", "bailu", "natasha", "gepard", "danhengpermansorterrae", "lynx"];

/**
 * Équipes de départ : les équipes du Nœud 2 enregistrées, plus une par DPS du
 * vivier (DPS + soin + deux soutiens), pour couvrir des styles différents.
 */
export function departs(personnages, ids, equipes = []) {
  const out = [];
  const vu = new Set();
  const ajouter = (m) => {
    const t = [...new Set(m.filter((x) => ids.includes(x)))];
    if (t.length !== 4) return;
    const k = t.slice().sort().join("|");
    if (!vu.has(k)) {
      vu.add(k);
      out.push(t);
    }
  };
  for (const e of equipes) if (e.noeud === 2 && !e.supprime) ajouter(e.membres);
  const survie = SURVIE.filter((x) => ids.includes(x));
  const soutiens = SOUTIENS.filter((x) => ids.includes(x));
  const dps = ids.filter((x) => !SURVIE.includes(x) && !SOUTIENS.includes(x));
  for (const d of dps) {
    const autres = soutiens.filter((x) => x !== d);
    ajouter([d, survie[0] || ids.find((x) => x !== d), autres[0], autres[1] || ids.find((x) => ![d, survie[0], autres[0]].includes(x))]);
  }
  return out;
}

/**
 * Montée de colline : on essaie de remplacer chaque membre par chaque autre perso
 * du vivier, on garde le meilleur échange, et on recommence tant que ça progresse.
 * Renvoie toutes les équipes évaluées (pour le classement final).
 */
export function rechercheLocale({ membres, personnages, ensemble, ids, buff = "momentum", n = 8, maxPas = 6 }) {
  const cache = new Map();
  const note = (m) => {
    const k = m.slice().sort().join("|");
    if (!cache.has(k)) {
      const r = evaluerEquipe(ordonner(m, personnages), personnages, buff, ensemble, n);
      cache.set(k, { membres: ordonner(m, personnages), buff, moy: moyenne(r), med: r.med });
    }
    return cache.get(k);
  };
  let courant = note(membres);
  for (let pas = 0; pas < maxPas; pas++) {
    let mieux = null;
    for (let i = 0; i < 4; i++) {
      for (const c of ids) {
        if (courant.membres.includes(c)) continue;
        const essai = courant.membres.slice();
        essai[i] = c;
        const r = note(essai);
        if (r.moy > (mieux ? mieux.moy : courant.moy) + 1) mieux = r;
      }
    }
    if (!mieux) break;
    courant = mieux;
  }
  return { meilleure: courant, visites: [...cache.values()] };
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
  // Une même équipe (dans n'importe quel ordre) et un même bonus ne comptent qu'une fois.
  const uniques = new Map();
  for (const e of crible) {
    const k = `${e.membres.slice().sort().join("|")}#${e.buff}`;
    if (!uniques.has(k) || uniques.get(k).moy < e.moy) uniques.set(k, e);
  }
  const affines = [...uniques.values()]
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

/** Au-delà de ce nombre de persos, la liste complète devient trop longue : recherche locale. */
export const SEUIL_COMPLET = 18;

/** Les équipes visitées, évaluées sous les trois bonus (pour l'affinage). */
export function completerBuffs({ visites, personnages, ensemble, n = 8 }) {
  const vus = new Set();
  const meilleures = visites
    .slice()
    .sort((a, b) => b.moy - a.moy)
    .filter((v) => {
      const k = v.membres.slice().sort().join("|");
      if (vus.has(k)) return false;
      vus.add(k);
      return true;
    })
    .slice(0, 40);
  const out = visites.slice();
  for (const v of meilleures) {
    for (const buff of BUFFS) {
      if (buff === v.buff) continue;
      const r = evaluerEquipe(v.membres, personnages, buff, ensemble, n);
      out.push({ membres: v.membres, buff, moy: moyenne(r), med: r.med });
    }
  }
  return out;
}

/** Tout d'un coup (tests Node, ou repli sans workers). */
export function chercherMeilleures(o) {
  const ids = vivier(o.personnages, o.exclus || []);
  if (ids.length > SEUIL_COMPLET) {
    const visites = [];
    for (const m of departs(o.personnages, ids, o.equipes || [])) {
      visites.push(...rechercheLocale({ membres: m, personnages: o.personnages, ensemble: o.ensemble, ids }).visites);
      (o.onProgress || (() => {}))({ etape: "recherche", fait: visites.length, total: 0 });
    }
    const crible = completerBuffs({ visites, personnages: o.personnages, ensemble: o.ensemble });
    return { ...finir({ ...o, crible }), mode: "locale", vivier: ids };
  }
  const essais = listeEssais(o.personnages, o.exclus || []);
  const crible = [];
  const pas = 200;
  for (let i = 0; i < essais.length; i += pas) {
    crible.push(...criblerMorceau({ essais: essais.slice(i, i + pas), personnages: o.personnages, ensemble: o.ensemble }));
    (o.onProgress || (() => {}))({ etape: "crible", fait: Math.min(essais.length, i + pas), total: essais.length });
  }
  return { ...finir({ ...o, crible }), mode: "complet", vivier: ids };
}

export { resumeCourt };
