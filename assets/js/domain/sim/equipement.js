/**
 * equipement.js — sets de reliques, ornements planaires et cônes essayés sur chaque perso d'une équipe.
 *
 * Pour UN perso (coéquipiers fixés), en rejouant toujours les mêmes combats (graines communes : un
 * écart vient de l'équipement, pas du hasard) :
 *   1. TRI      chaque configuration de reliques (4p du set et 2p+2p utiles au kit), chaque planaire,
 *               chaque cône possédé de sa Voie est essayé seul (le reste = l'équipement actuel), avec
 *               peu de combats ; on garde les 5 meilleurs de chaque catégorie ;
 *   2. SETS     les 3 meilleures reliques × les 3 meilleurs planaires → les 5 meilleurs « sets » ;
 *   3. CROISÉ   5 sets × 5 cônes = 25 équipements, avec plus de combats ; les 5 meilleurs sont rendus.
 * Puis, pour toute la sélection (resoudre) : un exemplaire de cône ne sert qu'une fois (les persos qui
 * gagnent le plus choisissent d'abord), et chaque perso revérifie ses 5 équipements avec ceux, finaux,
 * de ses coéquipiers.
 *
 * Les sets ne sont essayés que si les sets actuels du perso sont connus : sinon leurs bonus (inclus
 * dans le panneau) ne peuvent pas être retirés et le gain serait faux. Les cônes, eux, sont toujours essayés.
 */

import { kitPour, coneDe } from "./profils.js";
import { candidatsCaverne, PLANAIRES, lireConfig, configVersSets, libelleConfig, memeCaverne } from "./sets.js";
import { coneParId } from "./catalogue-cones.js";

export const TOP = 3; // croisement final : les 3 meilleurs sets × les 3 meilleurs cônes de chaque perso

/** Clé courte d'une hypothèse (cache des évaluations). */
export function cleHypo(h) {
  if (!h) return "=";
  const c = h.cone === undefined ? "=" : h.cone ? `${h.cone.id}${h.cone.s}` : "-";
  const s = h.sets === undefined ? "=" : h.sets.map((x) => `${x.nom}${x.n}`).join("+");
  return `${c}|${s}`;
}

const coneActuel = (p) => {
  const c = coneDe(p);
  return c && c.cat ? { id: c.cat.id, s: c.s || 1 } : null;
};

/** Ce qu'on peut essayer sur ce perso. */
/** `sansSets` : n'essaie que les cônes (les reliques en réserve ne sont pas importées : un autre ensemble n'est pas forcément possédé). */
export function candidatsMembre(p, inventaire, sansSets = false) {
  const cfg = lireConfig(p.sets || []);
  const kit = p.kit || kitPour(p);
  // Pièces relevées (captures) : on sait aussi quand AUCUN bonus de set n'est actif.
  const releve = Array.isArray(p.piecesRelevees);
  const caverneConnue = !sansSets && (Boolean(cfg.caverne) || releve) && !cfg.inconnus.length;
  const planaireConnu = !sansSets && (Boolean(cfg.planaire) || releve);
  const cavernes = caverneConnue ? candidatsCaverne(kit).filter((c) => !memeCaverne(c, cfg.caverne)) : [];
  const planaires = planaireConnu ? PLANAIRES.map((x) => x.id).filter((x) => x !== cfg.planaire) : [];
  const actuel = coneActuel(p);
  // Bêta : équipement prêté, et son cône n'est pas au catalogue ; en essayer un autre compterait les deux.
  const cones = (p.beta ? [] : inventaire || [])
    .filter((c) => c && c.id && (c.n || 1) > 0)
    .map((c) => ({ id: c.id, s: c.s || 1, cat: coneParId(c.id) }))
    .filter((c) => c.cat && (!p.voie || c.cat.voie === p.voie) && !(actuel && actuel.id === c.id && actuel.s === c.s))
    .map(({ id, s }) => ({ id, s }));
  return { cfg, cavernes, planaires, cones, actuel, caverneConnue, planaireConnu };
}

const setsDe = (cfg, caverne, planaire) => configVersSets({ caverne: caverne === undefined ? cfg.caverne : caverne, planaire: planaire === undefined ? cfg.planaire : planaire });
const meilleurs = (liste, n = TOP) => liste.slice().sort((a, b) => b.note - a.note).slice(0, n);

/**
 * Optimise UN perso, coéquipiers fixés. `evaluer(membres, k, n, hypos)` → { note } (cache conseillé).
 * `fin` : horodatage (ms) au-delà duquel le tri s'arrête (le croisement se fait sur ce qui a été trié).
 * Rend { id, k, base, combos: [{ hypo, note, libelle }], setsEssayes, essais }.
 */
export function optimiserMembre({ id, k, membres, personnages, inventaire, evaluer, nTri = 2, nCroise = 3, fin = Infinity, pas = () => {}, sansSets = false, reference = (r) => r.victoire >= 0.5 && !!r.av }) {
  const p = personnages[id];
  if (!p) return { id, k, base: null, combos: [], setsEssayes: false, essais: 0 };
  const c = candidatsMembre(p, inventaire, sansSets);
  let essais = 0;
  let ref = null; // trajectoire de l'équipement actuel (abandon des essais très en retard)
  let coupure = Infinity; // AV au-delà de laquelle un essai ne peut plus battre l'équipement actuel (+10 %)
  const eval_ = (hypo, n) => {
    essais += 1;
    pas();
    const r = evaluer(membres, k, n, hypo ? { [id]: hypo } : {}, coupure, ref);
    if (!hypo && r.r && reference(r.r)) { coupure = r.r.av.moy * 1.1 + 30; ref = { av: r.r.av.moy, traj: r.r.traj }; }
    return r.note;
  };
  const tempsOk = () => Date.now() < fin;
  const base = eval_(null, nTri);
  // 1. Tri.
  const cav = [{ caverne: c.cfg.caverne, note: base, actuel: true }];
  const pla = [{ planaire: c.cfg.planaire, note: base, actuel: true }];
  const con = [{ cone: c.actuel, note: base, actuel: true }];
  // Tri à tour de rôle (une relique, un planaire, un cône…) : si le temps manque, les trois listes ont été entamées.
  const n = Math.max(c.cavernes.length, c.planaires.length, c.cones.length);
  for (let i = 0; i < n && tempsOk(); i++) {
    if (i < c.cones.length && tempsOk()) con.push({ cone: c.cones[i], note: eval_({ cone: c.cones[i] }, nTri) });
    if (i < c.cavernes.length && tempsOk()) cav.push({ caverne: c.cavernes[i], note: eval_({ sets: setsDe(c.cfg, c.cavernes[i]) }, nTri) });
    if (i < c.planaires.length && tempsOk()) pla.push({ planaire: c.planaires[i], note: eval_({ sets: setsDe(c.cfg, undefined, c.planaires[i]) }, nTri) });
  }
  if (!tempsOk()) {
    // Temps écoulé : pas de croisement, on garde le meilleur de chaque liste (notes du tri).
    const bc = meilleurs(cav, 1)[0], bp = meilleurs(pla, 1)[0], bk = meilleurs(con, 1)[0];
    const hypo = {};
    if (!(bc.actuel && bp.actuel)) hypo.sets = setsDe(c.cfg, bc.caverne, bp.planaire);
    if (!bk.actuel) hypo.cone = bk.cone;
    const vide = !hypo.sets && hypo.cone === undefined;
    const note = base + Math.max(0, bc.note - base) + Math.max(0, bp.note - base) + Math.max(0, bk.note - base);
    return { id, k, base, combos: [{ hypo: vide ? null : hypo, note, libelle: libelleHypo(p, vide ? null : hypo) }], setsEssayes: c.caverneConnue || c.planaireConnu, essais, partiel: true };
  }
  // 2. Sets : 3 reliques × 3 planaires.
  const sets = [];
  for (const a of meilleurs(cav, 3)) for (const b of meilleurs(pla, 3)) {
    const actuel = a.actuel && b.actuel;
    const s = actuel ? undefined : setsDe(c.cfg, a.caverne, b.planaire);
    sets.push({ sets: s, note: actuel ? eval_(null, nCroise) : eval_({ sets: s }, nCroise) });
  }
  // 3. Croisement : 3 meilleurs sets × 3 meilleurs cônes.
  const combos = [];
  for (const s of meilleurs(sets)) for (const x of meilleurs(con)) {
    const hypo = {};
    if (s.sets) hypo.sets = s.sets;
    if (!x.actuel) hypo.cone = x.cone;
    const vide = !hypo.sets && hypo.cone === undefined;
    combos.push({ hypo: vide ? null : hypo, note: vide ? eval_(null, nCroise) : eval_(hypo, nCroise) });
  }
  const baseCroise = eval_(null, nCroise);
  return {
    id, k, base: baseCroise,
    combos: meilleurs(combos).map((x) => ({ ...x, libelle: libelleHypo(p, x.hypo) })),
    setsEssayes: c.caverneConnue || c.planaireConnu,
    essais,
  };
}

export function libelleHypo(p, hypo) {
  const morceaux = [];
  if (hypo && hypo.sets) morceaux.push(libelleConfig(lireConfig(hypo.sets)));
  if (hypo && hypo.cone !== undefined) {
    const cat = hypo.cone ? coneParId(hypo.cone.id) : null;
    morceaux.push(cat ? `${cat.nomFr || cat.fr || cat.nom} S${hypo.cone.s}` : "sans cône");
  }
  return morceaux.length ? morceaux.join(" · ") : "équipement actuel";
}

/**
 * Choix final pour toutes les équipes. `choix` : résultats de optimiserMembre. Les cônes sont
 * attribués par gain décroissant (un exemplaire par perso), puis chaque perso revérifie ses
 * équipements avec ceux de ses coéquipiers. Rend, par équipe, { idPerso: hypo }.
 */
export function resoudre({ equipes, choix, personnages, inventaire, evaluer, nCroise = 3 }) {
  const reserve = new Map();
  for (const c of inventaire || []) if (c && c.id) reserve.set(c.id, (reserve.get(c.id) || 0) + (c.n || 1));
  const coneDeHypo = (id, h) => (h && h.cone !== undefined ? h.cone : coneActuel(personnages[id]));
  const prend = (cone) => {
    if (!cone) return true;
    const n = reserve.get(cone.id) || 0;
    if (n <= 0) return false;
    reserve.set(cone.id, n - 1);
    return true;
  };
  const rend = (cone) => { if (cone) reserve.set(cone.id, (reserve.get(cone.id) || 0) + 1); };
  const hypos = equipes.map(() => ({}));
  const tri = choix.filter((x) => x && x.combos && x.combos.length)
    .sort((a, b) => (b.combos[0].note - b.base) - (a.combos[0].note - a.base));
  const pris = new Set();
  for (const x of tri) {
    for (const cb of x.combos) {
      if (cb.note < x.base) break; // jamais pire que l'équipement actuel
      if (!prend(coneDeHypo(x.id, cb.hypo))) continue;
      if (cb.hypo) hypos[x.k][x.id] = cb.hypo;
      pris.add(`${x.k}|${x.id}`);
      break;
    }
    if (!pris.has(`${x.k}|${x.id}`) && !prend(coneDeHypo(x.id, null))) hypos[x.k][x.id] = { cone: null };
  }
  // Revérification avec les équipements finaux des coéquipiers.
  for (const x of tri) {
    const eq = equipes[x.k];
    const actuel = hypos[x.k][x.id] || null;
    let mieux = { hypo: actuel, note: evaluer(eq.membres, x.k, nCroise, hypos[x.k]).note };
    for (const cb of [{ hypo: null }, ...x.combos]) {
      if (cleHypo(cb.hypo) === cleHypo(actuel)) continue;
      const cAvant = coneDeHypo(x.id, mieux.hypo);
      const cApres = coneDeHypo(x.id, cb.hypo);
      rend(cAvant);
      if (!prend(cApres)) {
        prend(cAvant);
        continue;
      }
      const essai = { ...hypos[x.k] };
      if (cb.hypo) essai[x.id] = cb.hypo;
      else delete essai[x.id];
      const note = evaluer(eq.membres, x.k, nCroise, essai).note;
      if (note > mieux.note) mieux = { hypo: cb.hypo, note };
      else {
        rend(cApres);
        prend(cAvant);
      }
    }
    if (mieux.hypo) hypos[x.k][x.id] = mieux.hypo;
    else delete hypos[x.k][x.id];
  }
  return hypos;
}
