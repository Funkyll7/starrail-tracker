/**
 * calcul.js — interface promesse vers le Web Worker du simulateur.
 *
 * Si le navigateur refuse les workers « module » (très vieux Safari), on
 * calcule sur le fil principal : plus lent à l'écran, même résultat.
 */

import { simulateEnsemble, combatDetaille, definirGlobaux } from "./sim/battle.js";
import { equipePourSim, globauxDuCompte } from "./sim/profils.js";
import { optimiser } from "./sim/palier.js";
import { optimiserTout } from "./sim/optimiseur.js";
import { listeEssais, criblerMorceau, finir, vivier, departs, rechercheLocale, completerBuffs, SEUIL_COMPLET } from "./sim/recherche.js";
import { meilleuresEquipes, moitiesDe, combinerEquipesMode, reequilibrages, fusionnerCandidats, complet, objectifsEtage, etoilesDe, meilleureParPerso, amorcesParCarry, amorcesReference, gagneNote, bilanEssais, seJoueALaMain } from "./sim/modes.js";

let worker = null;
let compteur = 0;
const enCours = new Map();

function obtenirWorker() {
  if (worker !== null) return worker;
  try {
    worker = new Worker(new URL("./sim/worker.js", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      const { id, type } = e.data;
      const t = enCours.get(id);
      if (!t) return;
      if (type === "progres") t.progres?.(e.data.p);
      else {
        enCours.delete(id);
        if (type === "fin") t.ok(e.data.res);
        else t.ko(new Error(e.data.message));
      }
    };
    worker.onerror = () => {
      // Le worker n'a pas démarré : on bascule sur le fil principal.
      for (const [, t] of enCours) t.repli();
      enCours.clear();
      worker = false;
    };
  } catch {
    worker = false;
  }
  return worker;
}

function surPlace(type, data, progres) {
  if (data && data.personnages) definirGlobaux(globauxDuCompte(data.personnages)); // effets exclusifs du compte
  if (type === "simuler") {
    const { team, manquants } = equipePourSim(data.membres, data.personnages);
    return { ...simulateEnsemble(team, data.buff, data.ensemble, data.n || 60, data.seed0 || 1000), manquants, simules: team.length };
  }
  if (type === "combat") {
    const { team } = equipePourSim(data.membres, data.personnages);
    return combatDetaille(team, data.buff, data.ensemble[0], data.seed || 1);
  }
  if (type === "tout") return optimiserTout({ ...data, onProgress: progres || (() => {}) });
  if (type === "finir") return finir({ ...data, onProgress: progres || (() => {}) });
  if (type === "buffs") return completerBuffs(data);
  if (type === "mode") return meilleuresEquipes({ ...data, onProgress: progres || (() => {}) });
  return optimiser({ ...data, onProgress: progres || (() => {}) });
}

export function calculer(type, data, progres) {
  const w = obtenirWorker();
  // Les objets passés au worker sont copiés : on les détache du compte vivant.
  const propre = JSON.parse(JSON.stringify(data));
  if (!w) return new Promise((ok) => setTimeout(() => ok(surPlace(type, propre, progres)), 0));
  return new Promise((ok, ko) => {
    const id = ++compteur;
    enCours.set(id, { ok, ko, progres, repli: () => ok(surPlace(type, propre, progres)) });
    w.postMessage({ id, type, data: propre });
  });
}

/**
 * « Les 3 meilleures possibilités » : le crible (≈ 7000 équipes × bonus) est
 * réparti sur plusieurs workers, puis l'affinage et l'équipement tournent dans
 * le worker principal.
 */
export async function chercherTop3(data, progres = () => {}) {
  const propre = JSON.parse(JSON.stringify(data));
  const ids = vivier(propre.personnages, propre.exclus || []);
  if (ids.length > SEUIL_COMPLET) return rechercheLocaleParallele(propre, ids, progres);
  const essais = listeEssais(propre.personnages, propre.exclus || []);
  const morceaux = [];
  for (let i = 0; i < essais.length; i += 150) morceaux.push(essais.slice(i, i + 150));
  const crible = [];
  let faits = 0;
  const nbW = Math.max(1, Math.min(6, (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2) - 1);
  let pool = [];
  try {
    pool = Array.from({ length: nbW }, () => new Worker(new URL("./sim/worker.js", import.meta.url), { type: "module" }));
  } catch {
    pool = [];
  }
  if (pool.length) {
    let suivant = 0;
    await Promise.all(pool.map((w) => new Promise((ok, ko) => {
      const lancer = () => {
        if (suivant >= morceaux.length) {
          w.terminate();
          ok();
          return;
        }
        const k = suivant++;
        w.onmessage = (e) => {
          if (e.data.type === "erreur") {
            w.terminate();
            ko(new Error(e.data.message));
            return;
          }
          if (e.data.type !== "fin") return;
          crible.push(...e.data.res);
          faits += morceaux[k].length;
          progres({ etape: "crible", fait: faits, total: essais.length });
          lancer();
        };
        w.onerror = (err) => {
          w.terminate();
          ko(err);
        };
        w.postMessage({ id: k, type: "crible", data: { essais: morceaux[k], personnages: propre.personnages, ensemble: propre.ensemble } });
      };
      lancer();
    })));
  } else {
    for (const m of morceaux) {
      crible.push(...criblerMorceau({ essais: m, personnages: propre.personnages, ensemble: propre.ensemble }));
      faits += m.length;
      progres({ etape: "crible", fait: faits, total: essais.length });
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  return calculer("finir", { ...propre, crible }, progres);
}

/** Grand vivier : une montée de colline par équipe de départ, réparties sur les workers. */
async function rechercheLocaleParallele(propre, ids, progres) {
  const liste = departs(propre.personnages, ids, propre.equipes || []);
  const nbW = Math.max(1, Math.min(6, (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2) - 1);
  const visites = [];
  let faits = 0;
  let pool = [];
  try {
    pool = Array.from({ length: nbW }, () => new Worker(new URL("./sim/worker.js", import.meta.url), { type: "module" }));
  } catch {
    pool = [];
  }
  const commun = { personnages: propre.personnages, ensemble: propre.ensemble, ids };
  if (pool.length) {
    let suivant = 0;
    await Promise.all(pool.map((w) => new Promise((ok, ko) => {
      const lancer = () => {
        if (suivant >= liste.length) {
          w.terminate();
          ok();
          return;
        }
        const k = suivant++;
        w.onmessage = (e) => {
          if (e.data.type === "erreur") {
            w.terminate();
            ko(new Error(e.data.message));
            return;
          }
          if (e.data.type !== "fin") return;
          visites.push(...e.data.res);
          faits += 1;
          progres({ etape: "recherche", fait: faits, total: liste.length });
          lancer();
        };
        w.onerror = (err) => {
          w.terminate();
          ko(err);
        };
        w.postMessage({ id: k, type: "locale", data: { ...commun, departs: [liste[k]] } });
      };
      lancer();
    })));
  } else {
    for (const m of liste) {
      visites.push(...rechercheLocale({ ...commun, membres: m }).visites);
      faits += 1;
      progres({ etape: "recherche", fait: faits, total: liste.length });
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  progres({ etape: "bonus", fait: 0, total: 1 });
  const crible = await calculer("buffs", { visites, ...commun });
  const r = await calculer("finir", { ...propre, crible }, progres);
  return { ...r, mode: "locale", vivier: ids };
}

/* ------------------------- simulation d'un niveau de mode ------------------------- */

/** Temps maximal visé pour une simulation de mode (le tri des équipements s'arrête au-delà). */
export const BUDGET_MODE_MS = 17500; // recherche « rapide », tout compris
// Recherche « approfondie » : tous les persos essayés à chaque place, sans limite de temps (garde-fou à 3 min
// seulement contre un blocage). Elle tient en peu de temps grâce à la coupure en AV (modes.js poserCoupure).
export const BUDGET_APPROFONDI_MS = 180000;
const LARGEUR_APPROFONDIE = Infinity; // rapide : équipes (≈ 60 % du temps), équipement (≈ 30 %), simulation finale
const PART_EQUIPES = 0.45; // recherche de chaque nœud (rapide)
const PART_REEQUILIBRAGE = 0.6; // … puis répartition entre nœuds si l'un reste perdu
const PART_EQUIPEMENT = 0.9;

/** Exécute des tâches { type, data } sur un groupe de workers ; rend les résultats dans l'ordre. */
function executerSur(pool, taches, surUne = () => {}) {
  return new Promise((ok, ko) => {
    const res = new Array(taches.length);
    let suivant = 0;
    let finies = 0;
    let echec = false;
    if (!taches.length) {
      ok(res);
      return;
    }
    const lancer = (w) => {
      if (echec || suivant >= taches.length) return;
      const i = suivant++;
      w.onmessage = (e) => {
        if (e.data.type === "progres") { surUne(finies, taches.length, e.data.p, taches[i]); return; }
        if (e.data.type === "erreur") {
          echec = true;
          ko(new Error(e.data.message));
          return;
        }
        res[i] = e.data.res;
        finies += 1;
        surUne(finies, taches.length);
        if (finies === taches.length) ok(res);
        else lancer(w);
      };
      w.onerror = (err) => {
        echec = true;
        ko(err instanceof Error ? err : new Error("worker en erreur"));
      };
      w.postMessage({ id: i, type: taches[i].type, data: taches[i].data });
    };
    for (const w of pool) lancer(w);
  });
}

/**
 * Simulation d'un niveau de mode, répartie sur plusieurs workers :
 *   1. les équipes de chaque partie (une partie par worker), combinées sans perso en double ;
 *   2. sets de reliques, planaires et cônes de chaque perso (un perso par tâche, coéquipiers fixés) ;
 *   3. cônes par exemplaire, revérification croisée et simulation finale (un worker).
 * Sans workers : tout sur un seul fil (calculer("mode")).
 */
const VERIF_COMBATS = 8; // combats de vérification de chaque équipe retenue avant l'équipement
const CROISEMENT_PAR_NOEUD = 8; // équipes de tête de chaque nœud essayées sur les autres
const CROISEMENT_MS = 6000;
const CROISEMENT_APPROFONDI_MS = 20000;

export async function simulerMode(data, progres = () => {}) {
  const propre = JSON.parse(JSON.stringify(data));
  const t0 = Date.now();
  const profond = propre.profondeur === "approfondie";
  const BUDGET = profond ? BUDGET_APPROFONDI_MS : BUDGET_MODE_MS;
  const parties = moitiesDe(propre.mode, propre.saison, propre.niv, propre.difficulte);
  const coeurs = (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2;
  const nbW = Math.max(1, Math.min(12, coeurs)); // le fil principal attend : tous les cœurs calculent
  let pool = [];
  try {
    pool = Array.from({ length: nbW }, () => new Worker(new URL("./sim/worker.js", import.meta.url), { type: "module" }));
  } catch {
    pool = [];
  }
  if (!pool.length) return calculer("mode", { ...data, fin: t0 + BUDGET }, progres);
  try {
    // Équipes : chaque partie est répartie sur plusieurs workers (un départ sur n chacun), temps limité ;
    // les meilleures équipes trouvées s'affichent en direct (progres.mieux).
    const parW = Math.max(1, Math.floor(pool.length / parties.length));
    const finEq = profond ? t0 + BUDGET : t0 + BUDGET * PART_EQUIPES;
    // Équipes les plus jouées (Prydwen) entièrement possédées : premiers départs de la recherche de chaque nœud.
    const amorcesRef = amorcesReference(propre.equipesRef, Object.keys(propre.personnages));
    // Tâches entrelacées (nœud 1, 2, 3, puis 2e part de chaque nœud…) : tous les nœuds sont cherchés dès le début,
    // sinon en approfondie les derniers nœuds attendaient la fin des premiers et restaient vides dans l'aperçu.
    const tachesEq = Array.from({ length: parW }, (_, i) => parties.map((_, k) => ({ type: "mode-partie", data: { ...propre, k, parts: [i, parW], fin: finEq, amorces: amorcesRef, ...(profond ? { largeur: LARGEUR_APPROFONDIE } : {}) } }))).flat();
    // Moins de cœurs que de tâches (ex. 2 cœurs, 3 nœuds) : chaque vague de tâches reçoit sa part du temps,
    // sinon le dernier nœud attendait toute la durée de la recherche avant d'être cherché.
    if (tachesEq.length > pool.length && Number.isFinite(finEq)) {
      const vagues = Math.ceil(tachesEq.length / pool.length);
      const tranche = (finEq - Date.now()) / vagues;
      const debut = Date.now();
      tachesEq.forEach((t, j) => { t.data.fin = Math.min(finEq, debut + (Math.floor(j / pool.length) + 1) * tranche); });
    }
    progres({ etape: "équipes", fait: 0, total: tachesEq.length });
    const vus = parties.map(() => new Map()); // par nœud : équipes vues pendant la recherche (aperçu en direct)
    const objectifs = objectifsEtage(propre.mode, parties);
    const cyclesMax = parties[0].niv.cycles || 0; // même réserve que modes.js (finirMode)
    // Aperçu en direct pendant TOUTES les recherches d'équipes (pas seulement la 1re phase) : chaque meilleure
    // équipe signalée par un worker rejoint la liste de son nœud, et la combinaison sans doublon est republiée.
    const noter = (p) => {
      if (!p || !p.mieux || !vus[p.mieux.k]) return;
      const cle = p.mieux.membres.slice().sort().join(",");
      const v = vus[p.mieux.k];
      if (!v.has(cle) || v.get(cle).note < p.mieux.note) v.set(cle, p.mieux);
    };
    const suivi = (etape) => (f, t, p) => { noter(p); progres({ etape, fait: f, total: t, apercu: apercuSansDoublon(vus, objectifs, cyclesMax) }); };
    // Après une répartition (combinaison des nœuds) : c'est elle que l'aperçu montre, puisque c'est elle qui sera gardée.
    const publier = (tr, etape = "répartition entre nœuds") => { const a = apercuDe(tr, objectifs, cyclesMax); if (a) progres({ etape, fait: 0, total: 1, apercu: a }); };
    const morceaux = await executerSur(pool, tachesEq, (f, t, p) => {
      noter(p);
      progres({ etape: "équipes", fait: f, total: t, apercu: apercuSansDoublon(vus, objectifs, cyclesMax), restant: profond ? undefined : Math.max(0, finEq - Date.now()) });
    });
    const candidats = parties.map((_, k) => {
      const vus = new Map();
      for (const [j, t] of tachesEq.entries()) if (t.data.k === k) for (const c of morceaux[j] || []) {
        const cle = c.membres.slice().sort().join(",");
        if (!vus.has(cle) || vus.get(cle).note < c.note) vus.set(cle, c);
      }
      return [...vus.values()].sort((a, b) => b.note - a.note).slice(0, 100);
    });
    // Croisement : les meilleures équipes trouvées pour un nœud sont aussi essayées sur les autres nœuds.
    // Sans ça, une équipe n'était jugée que sur le nœud où elle était apparue (ex. Mémoire du chaos 1036
    // stellaire : Phaénon placé au nœud 2 en 22 cycles, alors qu'au nœud 3 il en fait 9).
    if (parties.length > 1) {
      const croise = parties.map((_, k) => {
        const deja = new Set((candidats[k] || []).map((c) => c.membres.slice().sort().join(",")));
        const amorces = [];
        const ajouter = (c) => {
          const cle = c.membres.slice().sort().join(",");
          if (!deja.has(cle)) { deja.add(cle); amorces.push(c.membres); }
        };
        candidats.forEach((liste, j) => { if (j !== k) liste.slice(0, CROISEMENT_PAR_NOEUD).forEach(ajouter); });
        // Et la meilleure équipe de chaque perso (tous nœuds) : un carry plus lent (ex. Phaénon) doit être jugé
        // en entier sur chaque nœud, c'est peut-être là qu'il servira.
        meilleureParPerso(candidats).forEach(ajouter);
        amorcesReference(propre.equipesRef, Object.keys(propre.personnages), candidats[k]).forEach((m) => ajouter({ membres: m }));
        amorcesParCarry(candidats, k, Object.keys(propre.personnages)).forEach((m) => ajouter({ membres: m }));
        return { k, amorces };
      }).filter((t) => t.amorces.length);
      // Coupure du croisement : cycles au-delà desquels l'étage n'a plus AUCUN objectif de cycles restants ; 1er cycle
      // 150 VA, puis 100. Avant la 1.183.0, l'objectif le plus exigeant (15 cycles en stellaire) : Phaénon, gagnant en 15 à
      // 17 cycles, était arrêté avant la fin et noté perdant.
      const restants = objectifs.filter((o) => o.type === "restants" && !o.special).map((o) => o.valeur);
      const nC = cyclesMax && restants.length ? cyclesMax - Math.min(...restants) : 0;
      const coupureFixe = nC > 0 ? 150 + 100 * (nC - 1) : Infinity;
      if (croise.length) {
        const finX = Date.now() + (profond ? CROISEMENT_APPROFONDI_MS : CROISEMENT_MS);
        progres({ etape: "répartition entre nœuds", fait: 0, total: croise.length });
        const resX = await executerSur(pool, croise.map((t) => ({ type: "mode-partie", data: { ...propre, k: t.k, amorces: t.amorces, parts: [0, 1], fin: finX, coupureFixe } })),
          suivi("répartition entre nœuds"));
        croise.forEach((t, i) => fusionnerCandidats(candidats, t.k, resX[i]));
      }
    }
    const tEq = Date.now();
    definirGlobaux(globauxDuCompte(propre.personnages)); // repli glouton éventuel sur ce fil
    let trouvees = combinerEquipesMode(propre, candidats, { absents: true });
    publier(trouvees);
    let reparti = false;
    if (!trouvees.equipes.length) return trouvees;
    // Gagner partout d'abord : si un nœud reste perdu faute de persos (pris par un autre nœud), recherches ciblées
    // avec exclusions (modes.js reequilibrages), puis nouvelle combinaison. Deux tours au plus.
    const finReeq = profond ? t0 + BUDGET : Math.max(t0 + BUDGET * PART_REEQUILIBRAGE, Date.now() + 2500);
    const tReeq = Date.now();
    for (let tour = 0; tour < 3 && Date.now() < finReeq; tour++) {
      const taches = reequilibrages(propre.mode, candidats, trouvees, tour);
      if (!taches.length) break;
      progres({ etape: "répartition entre nœuds", fait: 0, total: taches.length });
      // Chaque recherche ciblée répartie sur plusieurs workers s'il y a plus de cœurs que de recherches.
      const parT = Math.max(1, Math.floor(pool.length / taches.length));
      const sous = taches.flatMap((t) => Array.from({ length: parT }, (_, i) => ({ t, i })));
      const res = await executerSur(pool, sous.map(({ t, i }) => ({ type: "mode-partie", data: { ...propre, k: t.k, exclus: [...(propre.exclus || []), ...t.exclus], amorces: t.amorces, parts: [i, parT], fin: finReeq, ...(profond ? { largeur: LARGEUR_APPROFONDIE } : {}) } })),
        suivi("répartition entre nœuds"));
      sous.forEach(({ t }, i) => fusionnerCandidats(candidats, t.k, res[i]));
      const avant = trouvees.equipes.filter((e) => e.gagne).length;
      const etoilesAvant = trouvees.etoiles || 0;
      trouvees = combinerEquipesMode(propre, candidats, { absents: true });
      publier(trouvees);
      if (trouvees.equipes.filter((e) => e.gagne).length > avant || (trouvees.etoiles || 0) > etoilesAvant) reparti = true;
      if (complet(trouvees)) break;
    }
    if (trouvees.equipes.some((e) => e.absent)) trouvees = combinerEquipesMode(propre, candidats); // dernier recours : repli glouton
    // Vérification avant l'équipement : les notes viennent de 1 à 4 combats. Chaque équipe retenue est rejouée en
    // VERIF_COMBATS combats ; sa note est remplacée par celle-ci et la répartition refaite si elle baisse (ex. Kafka
    // sans soigneur, gagnante en 1 combat d'essai, perdante une fois sur trois).
    for (let tour = 0; tour < 2 && trouvees.equipes.length && !trouvees.equipes.some((e) => e.absent); tour++) {
      const taches = trouvees.equipes.map((e, k) => ({ type: "mode-partie", data: { ...propre, k, amorces: [e.membres], parts: [0, 1], nCrible: VERIF_COMBATS, nConfirme: VERIF_COMBATS, budget: 1, fin: Date.now() + 60000, coupureFixe: Infinity } }));
      progres({ etape: "répartition entre nœuds", fait: 0, total: taches.length });
      const res = await executerSur(pool, taches, (f, t) => progres({ etape: "répartition entre nœuds", fait: f, total: t }));
      let change = false;
      trouvees.equipes.forEach((e, k) => {
        const cle = e.membres.slice().sort().join(",");
        const v = (res[k] || []).find((x) => x.membres.slice().sort().join(",") === cle);
        const c = (candidats[k] || []).find((x) => x.membres.slice().sort().join(",") === cle);
        // Note ET estimation (persos à terre, cycles) prises sur les 8 combats : les étoiles de la répartition en dépendent.
        if (v && c) {
          if (v.note < c.note || (v.est && c.est && (v.est.ko !== c.est.ko || v.est.cycles !== c.est.cycles))) change = true;
          c.note = v.note; c.est = v.est;
        }
      });
      if (!change) break;
      candidats.forEach((l) => l.sort((a, b) => b.note - a.note));
      const refaite = combinerEquipesMode(propre, candidats, { absents: true });
      // Une nouvelle répartition qui laisse un nœud sans équipe ne remplace pas l'ancienne.
      if (!refaite.equipes.length || refaite.equipes.some((e) => e.absent)) break;
      trouvees = refaite;
      publier(trouvees, "vérification");
    }
    if (trouvees.equipes.some((e) => e.absent)) trouvees = combinerEquipesMode(propre, candidats); // repli glouton
    // Un nœud perdu après la vérification (ex. Arbitrage : Phaénon gagnant en 1 combat d'essai, perdant sur 8) :
    // nouvelles recherches ciblées avec les persos laissés libres, puis vérification de l'équipe trouvée.
    for (let tour = 0; tour < 3 && trouvees.equipes.length && trouvees.equipes.some((e) => !e.gagne) && !trouvees.equipes.some((e) => e.absent); tour++) {
      // Tour 0 : échanges. Le nœud perdu essaie les équipes gagnantes des autres nœuds, et les autres nœuds
      // essaient les équipes du nœud perdu (ex. Arbitrage : l'équipe DoT gagnait le Cavalier III mais c'est elle
      // qu'il fallait au Cavalier II, Phaénon allant au III). Puis recherches ciblées (reequilibrages).
      const perdus = trouvees.equipes.map((e, k) => (!e.gagne ? k : -1)).filter((k) => k >= 0);
      const gagnantes = (k) => (candidats[k] || []).filter((c) => c.note >= 1000 || gagneNote(propre.mode, c.note)).slice(0, 6).map((c) => c.membres);
      const echanges = tour === 0 ? parties.map((_, k) => {
        const am = perdus.includes(k)
          ? parties.flatMap((__, j) => (j === k ? [] : [trouvees.equipes[j].membres, ...gagnantes(j)]))
          : perdus.flatMap((p) => [trouvees.equipes[p].membres, ...(candidats[p] || []).slice(0, 6).map((c) => c.membres)]);
        const vus2 = new Set();
        return { k, amorces: am.filter((m) => { const c = m.slice().sort().join(","); if (vus2.has(c)) return false; vus2.add(c); return true; }), exclus: [] };
      }).filter((t) => t.amorces.length) : [];
      // …et si l'équipe du nœud j part au nœud perdu k, le nœud j doit en trouver une autre sans elle ni celles
      // des autres nœuds : recherche ciblée correspondante (ex. Cavalier III : Phaénon / Robin / Dan Heng • PT / Sunday).
      if (tour === 0) for (const k of perdus) for (let j = 0; j < parties.length; j++) {
        if (j === k || !trouvees.equipes[j].gagne) continue;
        const exclus = [...trouvees.equipes[j].membres, ...trouvees.equipes.flatMap((e, i) => (i === j || i === k ? [] : e.membres))];
        const ex = new Set(exclus);
        // Amorces : équipes de référence (Prydwen) possibles sans ces persos, puis ses meilleurs candidats compatibles.
        const libres = Object.keys(propre.personnages).filter((x) => !ex.has(x));
        const ref = amorcesReference(propre.equipesRef, libres, candidats[j]).filter((m) => !m.some((x) => ex.has(x))).slice(0, 8);
        echanges.push({ k: j, exclus, amorces: [...ref, ...(candidats[j] || []).filter((c) => !c.membres.some((x) => ex.has(x))).slice(0, 8).map((c) => c.membres)] });
      }
      const taches = echanges.length ? echanges : reequilibrages(propre.mode, candidats, trouvees, tour - 1 < 0 ? 0 : tour - 1);
      if (!taches.length) break;
      const finR = Date.now() + (profond ? 30000 : 6000);
      progres({ etape: "répartition entre nœuds", fait: 0, total: taches.length });
      const parT = Math.max(1, Math.floor(pool.length / taches.length));
      const sous = taches.flatMap((t) => Array.from({ length: parT }, (_, i) => ({ t, i })));
      const res = await executerSur(pool, sous.map(({ t, i }) => ({ type: "mode-partie", data: { ...propre, k: t.k, exclus: [...(propre.exclus || []), ...t.exclus], amorces: t.amorces, parts: [i, parT], fin: finR, ...(profond ? { largeur: LARGEUR_APPROFONDIE } : {}) } })),
        suivi("répartition entre nœuds"));
      sous.forEach(({ t }, i) => fusionnerCandidats(candidats, t.k, res[i]));
      const nouvelle = combinerEquipesMode(propre, candidats, { absents: true });
      if (!nouvelle.equipes.length || nouvelle.equipes.some((e) => e.absent)) break;
      // Vérifie (VERIF_COMBATS combats) les équipes qui ont changé.
      const avant = new Set(trouvees.equipes.map((e) => e.membres.slice().sort().join(",")));
      const aVerifier = nouvelle.equipes.map((e, k) => ({ e, k })).filter(({ e }) => !avant.has(e.membres.slice().sort().join(",")));
      if (aVerifier.length) {
        const rv = await executerSur(pool, aVerifier.map(({ e, k }) => ({ type: "mode-partie", data: { ...propre, k, amorces: [e.membres], parts: [0, 1], nCrible: VERIF_COMBATS, nConfirme: VERIF_COMBATS, budget: 1, fin: Date.now() + 60000, coupureFixe: Infinity } })));
        aVerifier.forEach(({ e, k }, i) => {
          const cle = e.membres.slice().sort().join(",");
          const v = (rv[i] || []).find((x) => x.membres.slice().sort().join(",") === cle);
          const c = (candidats[k] || []).find((x) => x.membres.slice().sort().join(",") === cle);
          if (v && c) { c.note = v.note; c.est = v.est; }
        });
        candidats.forEach((l) => l.sort((a, b) => b.note - a.note));
      }
      const refaite = combinerEquipesMode(propre, candidats, { absents: true });
      if (refaite.equipes.length && !refaite.equipes.some((e) => e.absent)
        && refaite.equipes.filter((e) => e.gagne).length >= trouvees.equipes.filter((e) => e.gagne).length) { trouvees = refaite; publier(trouvees); }
    }
    if (!trouvees.equipes.length) return trouvees;
    publier(trouvees, "équipement");
    const tEquipDebut = Date.now();
    let choix = [];
    if (propre.inventaire) {
      const fin = profond ? t0 + BUDGET : t0 + BUDGET * PART_EQUIPEMENT;
      const nb = trouvees.equipes.reduce((t, e) => t + e.membres.length, 0);
      // Rapide : temps juste pour chaque perso. Approfondie : chaque perso va au bout (tous les sets, cônes, croisements).
      const tranche = profond ? Infinity : Math.max(500, ((fin - Date.now()) * pool.length) / Math.max(1, nb));
      const taches = trouvees.equipes.flatMap((e, k) => e.membres.map((id) => ({ type: "mode-membre", data: { ...propre, tache: { k, id, membres: e.membres, fin, tranche } } })));
      choix = await executerSur(pool, taches, (f, t) => progres({ etape: "équipement", fait: f, total: t }));
    }
    const tEquip = Date.now();
    progres({ etape: "simulation finale", fait: 0, total: 1 });
    const [res] = await executerSur(pool.slice(0, 1), [{ type: "mode-finir", data: { ...propre, trouvees, choix } }]);
    const tCent = Date.now();
    const essais = await centEssais(pool, propre, res, parties, objectifs, cyclesMax, progres);
    return { ...res, essais, duree: Date.now() - t0, workers: pool.length, reparti, profondeur: profond ? "approfondie" : "rapide",
      phases: { equipes: tEq - t0, combinaison: tReeq - tEq, repartition: tEquipDebut - tReeq, equipement: tEquip - tEquipDebut, finale: tCent - tEquip, essais: Date.now() - tCent, autre: (tReeq - tEq) } };
  } finally {
    for (const w of pool) w.terminate();
  }
}

/**
 * Aperçu en direct : une équipe par nœud, SANS perso en double (comme le résultat final), choisie parmi les
 * meilleures vues jusqu'ici. Priorité : étoiles estimées, puis nœuds gagnés, puis note. Un nœud sans équipe
 * compatible reste vide (« en recherche »).
 */
/** L'équipe retenue rejouée 100 fois par nœud, sur tous les cœurs : minimum, médiane, maximum et chances d'avoir toutes les étoiles. */
export const NB_ESSAIS = 100;
async function centEssais(pool, propre, res, parties, objectifs, cyclesMax, progres) {
  if (!res || !res.equipes || !res.equipes.length || res.equipes.length < parties.length) return null;
  const PAS = 5;
  const { mode, saison, niv, difficulte, personnages, DATA } = propre;
  const taches = [];
  const aLaMain = res.equipes.map((e) => e.membres.some((id) => seJoueALaMain(personnages[id], id)));
  for (let deb = 0; deb < NB_ESSAIS; deb += PAS) {
    res.equipes.forEach((equipe, k) => taches.push({ type: "mode-rejouer", data: { tache: { k, equipe, deb, n: PAS } } }));
    // Essai séparé à la main : seuls les nœuds de Phaénon ou de Robin changent, les autres reprennent leurs combats en auto.
    res.equipes.forEach((equipe, k) => { if (aLaMain[k]) taches.push({ type: "mode-rejouer", data: { tache: { k, equipe, deb, n: PAS, main: true } } }); });
  }
  progres({ etape: "100 combats", fait: 0, total: taches.length });
  await executerSur(pool, pool.map(() => ({ type: "mode-donnees", data: { mode, saison, niv, difficulte, personnages, DATA } }))); // une fois par cœur
  const l = await executerSur(pool, taches, (f, t) => progres({ etape: "100 combats", fait: f, total: t }));
  const tirages = (k, main) => l.filter((x, i) => taches[i].data.tache.k === k && !!taches[i].data.tache.main === main).flat();
  const bilan = bilanEssais(mode, objectifs, res.equipes.map((_, k) => tirages(k, false)), cyclesMax);
  if (aLaMain.some(Boolean)) {
    bilan.main = bilanEssais(mode, objectifs, res.equipes.map((_, k) => tirages(k, aLaMain[k])), cyclesMax);
    bilan.main.persos = [...new Set(res.equipes.flatMap((e) => e.membres.filter((id) => seJoueALaMain(personnages[id], id))))];
  }
  return bilan;
}

/** Aperçu tiré d'une répartition déjà faite (combinerEquipesMode) : mêmes champs qu'apercuSansDoublon. */
function apercuDe(trouvees, objectifs, cyclesMax) {
  if (!trouvees || !trouvees.equipes || !trouvees.equipes.length) return null;
  const eqs = trouvees.equipes.map((e, k) => (e.absent || !e.membres || !e.membres.length ? { k, membres: null } : { k, membres: e.membres, est: e.est }));
  const ests = eqs.map((e) => e.est || null);
  const complets = ests.every(Boolean);
  const et = complets ? etoilesDe(objectifs, ests, cyclesMax) : objectifs.map(() => false);
  return { equipes: eqs, etoiles: et, nbEtoiles: et.filter(Boolean).length, max: objectifs.length,
    cycles: complets ? ests.reduce((t, x) => t + x.cycles, 0) : null, points: complets ? ests.reduce((t, x) => t + x.points, 0) : null };
}

function apercuSansDoublon(vus, objectifs, cyclesMax) {
  const gagnesAvant = objectifs.some((o) => o.noeud !== undefined);
  // 3 nœuds : listes plus courtes (combinaisons au cube), 2 nœuds : plus longues.
  const tous = vus.map((m) => [...m.values()].sort((a, b) => b.note - a.note));
  const listes = tous.map((l) => l.slice(0, vus.length > 2 ? 18 : 30));
  let best = null;
  const choix = [];
  const pris = new Set();
  const rec = (k) => {
    if (k === listes.length) {
      const ests = choix.map((c) => (c ? c.est : null));
      const complets = ests.every(Boolean);
      const et = complets ? etoilesDe(objectifs, ests, cyclesMax) : objectifs.map(() => false);
      const nbEt = et.filter(Boolean).length;
      const gagnes = ests.filter((x) => x && x.victoire >= 0.5).length;
      const note = choix.reduce((t, c) => t + (c ? c.note : 0), 0);
      const remplis = choix.filter(Boolean).length;
      // Étoiles, puis un nœud rempli (même perdu) plutôt que vide, puis nœuds gagnés, puis note.
      // Arbitrage (3 Cavaliers) : tous les nœuds gagnés d'abord, puis les étoiles.
      const score = (gagnesAvant ? gagnes * 1e17 : 0) + nbEt * 1e15 + remplis * 1e13 + gagnes * 1e11 + note;
      if (!best || score > best.score) best = { score, equipes: choix.slice(), etoiles: et, nb: nbEt };
      return;
    }
    for (const c of listes[k]) {
      if (c.membres.some((x) => pris.has(x))) continue;
      choix[k] = c; c.membres.forEach((x) => pris.add(x));
      rec(k + 1);
      c.membres.forEach((x) => pris.delete(x));
    }
    choix[k] = null; rec(k + 1); // nœud laissé vide (aucune équipe compatible pour l'instant)
  };
  rec(0);
  if (!best) return null;
  // Nœud resté vide alors qu'il a des équipes (toutes ses meilleures prennent des persos des autres nœuds) :
  // sa meilleure équipe compatible parmi TOUTES celles vues, pour ne pas montrer de places vides.
  best.equipes.forEach((c, k) => {
    if (c || !tous[k].length) return;
    const pris2 = new Set(best.equipes.flatMap((x) => (x ? x.membres : [])));
    const ok = tous[k].find((x) => !x.membres.some((m) => pris2.has(m)));
    if (ok) best.equipes[k] = ok;
  });
  const ests = best.equipes.map((c) => (c ? c.est : null));
  if (ests.every(Boolean)) { best.etoiles = etoilesDe(objectifs, ests, cyclesMax); best.nb = best.etoiles.filter(Boolean).length; }
  return {
    equipes: best.equipes.map((c, k) => (c ? { k, membres: c.membres, est: c.est } : { k, membres: null })),
    etoiles: best.etoiles, nbEtoiles: best.nb, max: objectifs.length,
    cycles: ests.every(Boolean) ? ests.reduce((t, x) => t + x.cycles, 0) : null,
    points: ests.every(Boolean) ? ests.reduce((t, x) => t + x.points, 0) : null,
  };
}

