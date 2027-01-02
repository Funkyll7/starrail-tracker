/**
 * calcul.js — interface promesse vers le Web Worker du simulateur.
 *
 * Si le navigateur refuse les workers « module » (très vieux Safari), on
 * calcule sur le fil principal : plus lent à l'écran, même résultat.
 */

import { simulateEnsemble, combatDetaille, definirGlobaux } from "./sim/battle.js";
import { equipePourSim, globauxDuCompte } from "./sim/profils.js";
import { personneDe, tousDifferents } from "./groupes.js";
import { empreinte } from "../core/langue.js";
import { optimiser } from "./sim/palier.js";
import { optimiserTout } from "./sim/optimiseur.js";
import { listeEssais, criblerMorceau, finir, vivier, departs, rechercheLocale, completerBuffs, SEUIL_COMPLET } from "./sim/recherche.js";
import { SURVIE, meilleuresEquipes, moitiesDe, combinerEquipesMode, reequilibrages, fusionnerCandidats, complet, objectifsEtage, etoilesDe, meilleureParPerso, amorcesParCarry, amorcesReference, gagneNote, bilanEssais, meilleureFacon, reglerMain, seJoueALaMain, departsDivers, scoreEtage, candidatDe } from "./sim/modes.js";

import { BancAvenir } from "./avenir.js";
import { guideUtile, appliquerBuild } from "./sim/builds.js";
import { explorer, valeurCombat } from "./sim/exploration.js";

let worker = null;
let compteur = 0;
const enCours = new Map();
const ouvriers = new Set();
/** Fichiers de combat lus par le site, sous leur forme d'origine (Blob) : ils partent vers un cœur sans recopie, c'est lui qui les lit. */
export const TEXTES = new WeakMap();
/** Confie une tâche à un cœur. Ses données de combat (DATA, plusieurs Mo) ne partent qu'une fois : le worker les garde pour les tâches suivantes. */
export function confier(w, { id, type, data }) {
  const { DATA, ...reste } = data;
  if (DATA && w.DATA !== DATA) {
    const objets = {}, textes = {};
    for (const [k, v] of Object.entries(DATA)) { const x = v && typeof v === "object" && TEXTES.get(v); if (x) textes[k] = x; else objets[k] = v; }
    w.postMessage({ type: "data", objets, textes });
    w.DATA = DATA;
  }
  w.postMessage({ id, type, data: reste, garde: !!DATA });
}
/** Worker d'une recherche, compté tant qu'il n'est pas arrêté. */
function ouvrier() {
  const w = new Worker(new URL("./sim/worker.js", import.meta.url), { type: "module" }), arreter = w.terminate.bind(w);
  ouvriers.add(w);
  w.terminate = () => { ouvriers.delete(w); arreter(); };
  return w;
}
/** Un calcul tourne-t-il ? (la mise à jour automatique du site attend sa fin) */
export const calculEnCours = () => enCours.size > 0 || ouvriers.size > 0;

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
    pool = Array.from({ length: nbW }, ouvrier);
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
    pool = Array.from({ length: nbW }, ouvrier);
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

/** Combats joués par nœud pour chercher les équipes : un nombre fixe, pour retrouver les mêmes équipes à chaque recherche (exploration.js). */
const ESSAIS_PAR_NOEUD = { chaos: 400, fiction: 385, ombre: 335, arbitrage: 500 };
/** Garde-fous de temps : la recherche d'équipes s'arrête là si la machine est trop lente pour finir ses combats. */
export const BUDGET_MODE_MS = 120000;
export const BUDGET_APPROFONDI_MS = 300000;
const PART_MAIN = 0.5; // recherche avec Phaénon et Robin à la main : combats et temps, en part de la recherche en auto
const EQUIPEMENT_MS = 8000; // essai des sets, planaires et cônes (recherche rapide)

/**
 * Partage les workers entre plusieurs saisons : quand l'une attend la fin de sa série de combats, les cœurs libres jouent celle des autres.
 * Rend `pour(rang)`, à donner à executerSur à la place du groupe ; la saison de plus petit rang passe d'abord.
 */
export function partager(pool) {
  const libres = pool.slice(), series = [];
  const servir = () => {
    while (libres.length) {
      const q = series.filter((x) => x.i < x.taches.length).sort((a, b) => a.rang - b.rang)[0];
      if (!q) return;
      const w = libres.pop(), i = q.i++;
      w.onmessage = ({ data }) => {
        if (data.type === "erreur") { q.ko(new Error(data.message)); return; }
        q.res[i] = data.res;
        libres.push(w);
        if (++q.finies === q.taches.length) { series.splice(series.indexOf(q), 1); q.ok(q.res); }
        queueMicrotask(servir); // après la suite donnée à une série finie : elle garde sa priorité
      };
      w.onerror = (err) => q.ko(err instanceof Error ? err : new Error("worker en erreur"));
      confier(w, { id: i, type: q.taches[i].type, data: { ...q.taches[i].data, rang: q.rang } });
    }
  };
  return (rang) => (taches) => (taches.length ? new Promise((ok, ko) => { series.push({ rang, taches, ok, ko, i: 0, finies: 0, res: [] }); servir(); }) : Promise.resolve([]));
}

/** Exécute des tâches { type, data } sur un groupe de workers (ou sa part, voir partager) ; rend les résultats dans l'ordre. */
function executerSur(pool, taches, surUne = () => {}) {
  if (typeof pool === "function") return pool(taches);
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
      confier(w, { id: i, type: taches[i].type, data: taches[i].data });
    };
    for (const w of pool) lancer(w);
  });
}

/** Équipes de départ d'un nœud : celles du compte, les plus jouées, chaque DPS avec les meilleurs soutiens, puis des équipes variées. */
function departsMode(propre, ids) {
  const F = propre.forces || {};
  const refs = amorcesReference(propre.equipesRef, ids);
  const prior = ids.map((x) => ({ membres: [x], note: F[x] ?? 0.4 })).sort((a, b) => b.note - a.note);
  return [...refs, ...amorcesReference(propre.equipesRef, ids, prior), ...amorcesParCarry([prior], 0, ids), ...departsDivers(ids)];
}

/** L'équipe du nœud k respecte-t-elle les persos imposés par le joueur ? `fixes` : [[id…]…], un par nœud, ou rien. */
const respecte = (fixes, k, membres) => !fixes || fixes.every((l, j) => l.every((x) => membres.includes(x) === (j === k)));
/** Équipes de départ remaniées autour des persos imposés : celles qui les contiennent déjà, puis les autres sans leurs derniers ou leurs premiers membres. */
function departsAutour(departs, fixes, k) {
  const tous = new Set(fixes.flat()), f = fixes[k], n = 4 - f.length, deja = (m) => f.filter((x) => m.includes(x)).length;
  return departs.slice().sort((a, b) => deja(b) - deja(a)).flatMap((m) => { const l = m.filter((x) => !tous.has(x)); return [[...f, ...l.slice(l.length - Math.min(n, l.length))], [...f, ...l.slice(0, n)]]; });
}

/**
 * Recherche des équipes de tous les nœuds ensemble (exploration.js), combats répartis sur les workers. `auto` : résultat de la recherche en
 * auto-combat ; Phaénon et Robin sont alors joués à la main, et seules les équipes qui les contiennent sont à rejouer.
 */
export async function explorerMode(pool, propre, parties, { essais, fin, graine = 1, lot = 48, surMieux = () => {}, auto = null }) {
  const { mode, saison, niv, difficulte, personnages, DATA, fixes } = propre;
  const ids = [...new Set(vivier(personnages, propre.exclus || [], { voies: true }))];
  if (!auto && typeof pool !== "function") await executerSur(pool, pool.map(() => ({ type: "mode-donnees", data: { mode, saison, niv, difficulte, personnages, nouveaux: propre.nouveaux, DATA } }))); // une fois par cœur
  const objectifs = objectifsEtage(mode, parties), cyclesMax = parties[0].niv.cycles || 0;
  const deps = departsMode(propre, ids), acquis = DATA.synergies && DATA.synergies[mode];
  // Répertoire : les bonnes équipes déjà connues de cet étage, puis celles des autres étages du mode ; elles sont jouées avec les builds du compte.
  const ouv = (acquis && acquis.ouvertures) || {}, ici = `${mode}${saison.id}${niv.id}${difficulte}`;
  const autres = [...new Set(Object.keys(ouv).filter((x) => x !== ici).flatMap((x) => ouv[x].flatMap((l) => l.slice(0, 6))))];
  const departs = parties.map((_, k) => [...((ouv[ici] && ouv[ici][k]) || []), ...autres].map((x) => x.split(",")).filter((m) => m.every((x) => ids.includes(x))).concat(deps)).map((l, k) => (fixes ? departsAutour(l, fixes, k) : l));
  const aMain = (m) => m.some((id) => seJoueALaMain(personnages[id], id));
  const tete = (k) => auto.vus.filter((e) => e.k === k && aMain(e.membres)).sort((a, b) => b.moy - a.moy).slice(0, 40).map((e) => e.membres);
  return explorer({
    acquis: DATA.synergies && DATA.synergies[mode], ids, nb: parties.length, fixes, mode, essais, fin, graine, lot, surMieux, personne: (id) => personneDe(personnages[id]),
    departs: auto ? departs.map((l, k) => [...tete(k), ...l.filter(aMain)]) : departs,
    ...(auto ? { connus: auto.vus.filter((e) => !aMain(e.membres)), partDeparts: 0.3 } : {}),
    score: scoreEtage(mode, objectifs, cyclesMax),
    jouer: (taches) => executerSur(pool, taches.map((t) => ({ type: "mode-eval", data: { ...t, main: !!auto } }))),
  });
}

/** Combats du duel final : tous les candidats, puis les `DUEL_TETES` meilleurs sur les combats suivants. */
const DUEL = [24, 72], DUEL_TETES = 4;
/**
 * Duel final : chaque répartition candidate joue les mêmes combats neufs, jamais vus par la recherche (qui surestime ses gagnantes).
 * `candidats` : [{ equipes: [{ k, membres, choix }], main, connue }]. `connue` : répartition déjà enregistrée par le joueur (record en jeu, meilleure
 * simulation) ; elle garde sa place tant qu'une autre n'est pas nettement devant (deux erreurs types), pour que deux recherches donnent la même
 * réponse quand deux équipes se valent. Rend la gagnante, avec `notes`.
 */
export async function departager(pool, propre, parties, candidats) {
  const { mode } = propre, score = scoreEtage(mode, objectifsEtage(mode, parties), parties[0].niv.cycles || 0), PAS = 6;
  const aLaMain = (e, m) => m && e.membres.some((id) => seJoueALaMain(propre.personnages[id], id));
  const jeux = new Map(); // un même combat (équipe, façon de jouer) n'est joué qu'une fois
  const cle = (e, m) => `${e.k}|${e.membres.slice().sort().join()}|${aLaMain(e, m)}`;
  const l = [], vues = new Map();
  for (const c of candidats) {
    const x = { ...c, equipes: c.equipes.map((e) => ({ ...e, membres: e.membres.slice() })) }, id = x.equipes.map((e) => cle(e, x.main)).join("/");
    if (vues.has(id)) { if (x.connue) vues.get(id).connue = true; continue; }
    vues.set(id, x);
    l.push(x);
    for (const e of x.equipes) if (!jeux.has(cle(e, x.main))) jeux.set(cle(e, x.main), { k: e.k, membres: e.membres, choix: e.choix || null, main: x.main, l: [] });
  }
  // Bénédiction encore inconnue (équipe enregistrée) : la première série les essaie toutes, la suite garde la meilleure.
  const jouer = async (js, jusque) => {
    const inconnues = js.filter((j) => !j.choix && !j.l.length);
    (await executerSur(pool, inconnues.map((j) => ({ type: "mode-eval", data: { k: j.k, membres: j.membres, main: j.main, deb: 500, n: 2 * PAS } })))).forEach((r, i) => { const j = inconnues[i]; j.choix = r.choix; j.limite = r.limite; j.l.push(...r.l); });
    const t = js.flatMap((j) => { const o = []; for (let d = j.l.length; d < jusque; d += PAS) o.push({ j, type: "mode-eval", data: { k: j.k, membres: j.membres, choix: j.choix, main: j.main, deb: 500 + d, n: PAS } }); return o; });
    (await executerSur(pool, t.map(({ type, data }) => ({ type, data })))).forEach((r, i) => { t[i].j.limite = r.limite; t[i].j.l.push(...r.l); });
  };
  const noter = (x) => {
    const eqs = x.equipes.map((e) => {
      const j = jeux.get(cle(e, x.main)), vals = j.l.map((y) => valeurCombat(mode, y, j.limite));
      return { ...e, membres: j.membres, choix: j.choix, l: j.l, limite: j.limite, moy: vals.reduce((s, y) => s + y, 0) / vals.length, vals };
    });
    const tot = eqs[0].vals.map((_, i) => eqs.reduce((s, e) => s + e.vals[i], 0)); // combat i de chaque nœud, mêmes tirages pour tous les candidats
    x.finales = eqs;
    x.tot = tot;
    x.etoiles = score(eqs);
    x.v = x.etoiles * 1e4 + tot.reduce((s, y) => s + y, 0) / tot.length;
  };
  const deLa = (xs) => [...new Set(xs.flatMap((x) => x.equipes.map((e) => jeux.get(cle(e, x.main)))))];
  await jouer(deLa(l), DUEL[0]);
  l.forEach(noter);
  let tetes = l.slice().sort((a, b) => b.v - a.v).slice(0, DUEL_TETES);
  for (const x of l) if (x.connue && !tetes.includes(x)) tetes.push(x);
  await jouer(deLa(tetes), DUEL[1]);
  tetes.forEach(noter);
  tetes = tetes.sort((a, b) => b.v - a.v);
  /** a nettement devant b ? Étoiles attendues, sinon écart moyen de plus de deux erreurs types sur les mêmes combats. */
  const devant = (a, b) => {
    if (Math.abs(a.etoiles - b.etoiles) > 0.1) return a.etoiles > b.etoiles;
    const d = a.tot.map((y, i) => y - b.tot[i]), n = d.length, m = d.reduce((s, y) => s + y, 0) / n, et = Math.sqrt(d.reduce((s, y) => s + (y - m) ** 2, 0) / (n - 1) / n);
    return m > 2 * et && m > 0;
  };
  const tenante = tetes.find((x) => x.connue), g = tenante ? tetes.find((x) => x !== tenante && devant(x, tenante)) || tenante : tetes[0];
  return { main: g.main, connue: !!g.connue, equipes: g.finales, notes: l.map((x) => ({ v: Math.round(x.v), n: x.tot.length, main: !!x.main, connue: !!x.connue, equipes: x.equipes.map((e) => e.membres.join()) })) };
}

/**
 * Simulation d'un niveau de mode, répartie sur plusieurs workers :
 *   1. les équipes de tous les nœuds ensemble, sans perso en double (explorerMode) ;
 *      puis la même chose avec Phaénon et Robin joués à la main, s'ils sont au compte (departager) ;
 *   2. sets de reliques, planaires et cônes de chaque perso (un perso par tâche, coéquipiers fixés) ;
 *   3. cônes par exemplaire, revérification croisée et simulation finale (un worker), puis 100 combats par nœud.
 * Sans workers : tout sur un seul fil (calculer("mode")).
 */
export async function simulerMode({ signal, ...data }, progres = () => {}) {
  if (!signal) return rechercherMode(data, progres);
  const pool = [];
  return new Promise((ok, ko) => {
    const arreter = () => { for (const w of pool) w.terminate(); ko(new DOMException("Recherche annulée", "AbortError")); };
    if (signal.aborted) return arreter();
    signal.addEventListener("abort", arreter, { once: true });
    rechercherMode(data, (p) => { if (!signal.aborted) progres(p); }, pool).then(ok, ko);
  });
}

/** `suivi` reçoit les workers créés : l'appelant peut les arrêter (recherche annulée). */
async function rechercherMode({ reels = null, sansGuides = false, ...data }, progres, suivi = []) {
  // DATA (fichiers de combat, jamais modifiés) n'est pas recopié : c'était la moitié du blocage au lancement.
  const { DATA, ...autres } = data, propre = { ...JSON.parse(JSON.stringify(autres)), DATA };
  const t0 = Date.now();
  const profond = propre.profondeur === "approfondie";
  const BUDGET = profond ? BUDGET_APPROFONDI_MS : BUDGET_MODE_MS;
  const parties = moitiesDe(propre.mode, propre.saison, propre.niv, propre.difficulte);
  const coeurs = (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2;
  const nbW = Math.max(1, Math.min(12, coeurs)); // le fil principal attend : tous les cœurs calculent
  let pool = [];
  try {
    pool = Array.from({ length: nbW }, ouvrier);
  } catch {
    pool = [];
  }
  suivi.push(...pool);
  const trop = propre.fixes && { parties: parties.length, equipes: [], message: "Impossible de chercher autour de tes personnages ici." }; // l'ancienne recherche ne sait pas les garder
  if (!pool.length) return trop || calculer("mode", { ...data, fin: t0 + BUDGET }, progres);
  try {
    // Équipes de tous les nœuds ensemble (exploration.js). Trop peu de persos pour remplir l'étage : ancienne recherche, sur un worker.
    const objectifs = objectifsEtage(propre.mode, parties);
    const cyclesMax = parties[0].niv.cycles || 0; // même réserve que modes.js (finirMode)
    if (!propre.equipes && new Set(vivier(propre.personnages, propre.exclus || [])).size < 4 * parties.length) return trop || (await executerSur(pool.slice(0, 1), [{ type: "mode", data: { ...propre, fin: t0 + BUDGET } }]))[0];
    const vers = (eqs) => ({ parties: parties.length, equipes: eqs.map((e) => candidatDe(propre.mode, e)) });
    const publier = (tr, etape, part = 0) => { const a = apercuDe(tr, objectifs, cyclesMax); if (a) progres({ etape, fait: Math.round(part * 100), total: 100, apercu: a }); };
    // Équipes choisies par le joueur : ni recherche ni essai d'équipement, seulement les 100 combats.
    let trouvees = propre.equipes ? { parties: parties.length, equipes: propre.equipes.map((membres) => ({ membres, note: 0, est: null })) } : null;
    let joues = 0, duel = null, vues = null;
    if (!trouvees) {
      progres({ etape: "équipes", fait: 0, total: 100 });
      const aJouer = Math.max(900, ESSAIS_PAR_NOEUD[propre.mode] * parties.length) * (profond ? 4 : 1);
      const deux = vivier(propre.personnages, propre.exclus || [], { voies: true }).some((id) => seJoueALaMain(propre.personnages[id], id));
      const trouve = await explorerMode(pool, propre, parties, { essais: aJouer, fin: t0 + BUDGET, surMieux: (eqs, part) => publier(vers(eqs), "équipes", part * (deux ? 0.6 : 1)) });
      if (!trouve.meilleures.length) return { parties: parties.length, equipes: [], message: "Aucune répartition possible." };
      joues = trouve.joues;
      vues = trouve;
      const TOP = 3, candidats = trouve.meilleures.slice(0, TOP).map((x) => ({ equipes: x.equipes, main: false }));
      // Répartitions déjà enregistrées par le joueur sur cet étage : la recherche ne doit jamais finir sur moins bien qu'elles.
      const permis = new Set(vivier(propre.personnages, propre.exclus || [], { voies: true }));
      for (const r of propre.repartitions || []) {
        const m = r.flat();
        if (r.length === parties.length && r.every((e, k) => e.length === 4 && respecte(propre.fixes, k, e)) && m.every((id) => permis.has(id)) && tousDifferents(m, propre.personnages)) candidats.push({ equipes: r.map((membres, k) => ({ k, membres })), main: false, connue: true });
      }
      if (deux) {
        const avecMain = await explorerMode(pool, propre, parties, { essais: aJouer * PART_MAIN, fin: Date.now() + BUDGET * PART_MAIN, auto: trouve, surMieux: (_, part) => progres({ etape: "équipes", fait: 60 + Math.round(part * 35), total: 100 }) });
        joues += avecMain.joues;
        // Phaénon et Robin à la main : la même équipe que chaque candidate, et celles trouvées pour cette façon de jouer.
        for (const c of candidats.slice()) if (c.equipes.some((e) => e.membres.some((id) => seJoueALaMain(propre.personnages[id], id)))) candidats.push({ ...c, main: true });
        for (const x of avecMain.meilleures.slice(0, TOP)) candidats.push({ equipes: x.equipes, main: true });
      }
      progres({ etape: "équipes", fait: 97, total: 100 });
      const g = await departager(pool, propre, parties, candidats), retenues = g.equipes;
      duel = { main: g.main, connue: g.connue, notes: g.notes };
      // L'équipement est ensuite choisi pour la façon de jouer retenue ; les 100 combats comparent de nouveau les deux.
      if (g.main) propre.personnages = reglerMain(propre.personnages, retenues.flatMap((e) => e.membres), true);
      trouvees = vers(retenues);
      publier(trouvees, "équipement");
    }
    const tEquipDebut = Date.now();
    let choix = [];
    if (propre.inventaire && !propre.equipes) {
      const fin = profond ? tEquipDebut + BUDGET : tEquipDebut + EQUIPEMENT_MS;
      const nb = trouvees.equipes.reduce((t, e) => t + e.membres.length, 0);
      // Rapide : temps juste pour chaque perso. Approfondie : chaque perso va au bout (tous les sets, cônes, croisements).
      const tranche = profond ? Infinity : Math.max(500, ((fin - Date.now()) * pool.length) / Math.max(1, nb));
      const taches = trouvees.equipes.flatMap((e, k) => e.membres.map((id) => ({ type: "mode-membre", data: { ...propre, tache: { k, id, membres: e.membres, fin, tranche } } })));
      choix = await executerSur(pool, taches, (f, t) => progres({ etape: "équipement", fait: f, total: t }));
    }
    const tEquip = Date.now();
    progres({ etape: "simulation finale", fait: 0, total: 1 });
    const [res] = await executerSur(pool.slice(0, 1), [{ type: "mode-finir", data: { ...propre, trouvees, choix, sansConseils: true } }]);
    const tCent = Date.now();
    // Étoiles manquantes : un cœur cherche les améliorations pendant que les autres rejouent les 100 combats.
    const conseils = res.etoiles && res.etoiles.some((x) => !x)
      ? executerSur(pool.slice(-1), [{ type: "mode-conseils", data: { ...propre, res } }]).then((l) => l[0]).catch(() => null) : null;
    const essais = await centEssais(conseils && pool.length > 1 ? pool.slice(0, -1) : pool, propre, res, parties, objectifs, cyclesMax, progres);
    if (conseils) res.ameliorations = await conseils;
    if (vues && essais) res.risque = await equipesARisque(pool, propre, vues, res.equipes, essais, progres).catch(() => null); // un plus : son échec ne coûte jamais le résultat
    if (essais && !sansGuides) res.guides = await essaisGuides(pool, propre, res, essais, reels, cyclesMax);
    delete res.hypos;
    return { ...res, essais, duree: Date.now() - t0, workers: pool.length, profondeur: profond ? "approfondie" : "rapide", combats: joues, duel,
      phases: { equipes: tEquipDebut - t0, equipement: tEquip - tEquipDebut, finale: tCent - tEquip, essais: Date.now() - tCent } };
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
  // Phaénon et Robin : chaque façon de jouer (auto, à la main) est essayée séparément. Les autres équipes reprennent leurs combats en auto.
  const mains = res.equipes.map((e) => e.membres.filter((id) => seJoueALaMain(personnages[id], id)).sort());
  const choix = (l) => l.reduce((t, id) => [...t, ...t.map((x) => [...x, id])], [[]]); // tous les sous-ensembles, l'auto en premier
  const fait = (k, l) => `${k}|${l.join()}`, noms = [];
  for (let deb = 0; deb < NB_ESSAIS; deb += PAS) {
    res.equipes.forEach((equipe, k) => choix(mains[k]).forEach((main) => { taches.push({ type: "mode-rejouer", data: { tache: { k, equipe, deb, n: PAS, main } } }); noms.push(fait(k, main)); }));
  }
  progres({ etape: "100 combats", fait: 0, total: taches.length });
  await executerSur(pool, pool.map(() => ({ type: "mode-donnees", data: { mode, saison, niv, difficulte, personnages, nouveaux: propre.nouveaux, DATA } }))); // une fois par cœur
  const l = await executerSur(pool, taches, (f, t) => progres({ etape: "100 combats", fait: f, total: t }));
  const bilanDe = (qui) => bilanEssais(mode, objectifs, res.equipes.map((_, k) => { const n = fait(k, mains[k].filter((id) => qui.includes(id))); return l.filter((x, i) => noms[i] === n).flat(); }), cyclesMax);
  const bilan = bilanDe([]), tous = [...new Set(mains.flat())].sort();
  if (tous.length) {
    bilan.combis = Object.fromEntries(choix(tous).map((qui) => [qui.join(), bilanDe(qui)]));
    bilan.mieux = meilleureFacon(bilan.combis, mode);
    bilan.main = { ...bilan.combis[tous.join()], persos: tous };
  }
  return bilan;
}

/**
 * Équipes plus risquées que celles retenues, mais au meilleur score plus haut (souvent sans soigneur ni bouclier : elles meurent souvent, et
 * la moyenne les écarte). Candidates d'un nœud : celles déjà vues avec les plus beaux combats, et l'équipe retenue sans son soigneur ou son bouclier.
 * Rend, par nœud, null ou { membres, choix, record, chance (battre le meilleur combat de l'équipe retenue), perdu }.
 */
const RISQUE = [8, 3, 100]; // combats du premier tri, équipes gardées par nœud, combats neufs
export async function equipesARisque(pool, propre, trouve, retenues, essais, progres) {
  const points = essais.cle === "points", { personnages } = propre, ids = [...new Set(vivier(personnages, propre.exclus || [], { voies: true }))];
  const val = (x) => (points ? x.p : x.v ? -x.c : -Infinity), haut = (l) => l.reduce((m, x) => Math.max(m, val(x)), -Infinity), cle = (m) => m.slice().sort().join();
  const rejouer = async (l, deb, n) => {
    const PAS = 4, t = l.flatMap((e) => Array.from({ length: Math.ceil(n / PAS) }, (_, i) => ({ e, deb: deb + i * PAS })));
    (await executerSur(pool, t.map(({ e, deb: d }) => ({ type: "mode-eval", data: { k: e.k, membres: e.membres, choix: e.choix, main: false, deb: d, n: PAS } })), (f, tt) => progres({ etape: "équipes plus risquées", fait: f, total: tt }))).forEach((r, i) => { t[i].e.choix ||= r.choix; t[i].e.l.push(...r.l); });
  };
  const listes = retenues.map((q, k) => {
    const ailleurs = retenues.flatMap((x, j) => (j === k ? [] : x.membres)), vues = new Set([cle(q.membres)]), l = [];
    const ajouter = (membres, choix) => { if (vues.has(cle(membres)) || !respecte(propre.fixes, k, membres) || !tousDifferents([...membres, ...ailleurs], personnages)) return; vues.add(cle(membres)); l.push({ k, membres, choix, l: [] }); };
    trouve.vus.filter((e) => e.k === k && e.l.length).sort((x, y) => haut(y.l) - haut(x.l)).slice(0, 40).forEach((e) => { if (l.length < 10) ajouter(e.membres, e.choix); });
    q.membres.forEach((x0, i) => { if (SURVIE.includes(x0)) for (const id of ids) if (!SURVIE.includes(id)) ajouter(q.membres.map((x, j) => (j === i ? id : x)), q.choix || null); });
    return l;
  });
  await rejouer(listes.flat(), 900, RISQUE[0]);
  const tetes = listes.map((l) => l.sort((x, y) => haut(y.l) - haut(x.l)).slice(0, RISQUE[1]));
  for (const e of tetes.flat()) e.l = []; // combats neufs : le premier tri a gardé les plus chanceuses
  await rejouer(tetes.flat(), 5000, RISQUE[2]); // graines jamais jouées par l'exploration
  const pris = [];
  return tetes.map((l, k) => {
    const n = essais.noeuds[k], ref = points ? n.max : n.victoire > 0 ? -n.min : -Infinity;
    const e = l.sort((x, y) => haut(y.l) - haut(x.l)).find((x) => haut(x.l) > ref && tousDifferents([...x.membres, ...pris], personnages)); // jouables ensemble
    if (!e) return null;
    pris.push(...e.membres);
    return { membres: e.membres, choix: e.choix, record: Math.abs(haut(e.l)), chance: e.l.filter((x) => val(x) > ref).length / e.l.length, perdu: e.l.filter((x) => !x.v).length / e.l.length };
  });
}

const NB_GUIDES = 50;
/**
 * La version « guide » de chaque personnage fait-elle mieux dans son équipe ? Mêmes combats, un seul équipement changé.
 * `reels` : personnages sans build, quand la recherche a déjà joué certains d'entre eux avec leur guide.
 * Rend { id: { k, mieux, avant, apres } } ; avant = équipement du joueur, apres = guide ; { v: part de victoires, m: médiane }.
 */
async function essaisGuides(pool, propre, res, essais, reels, cyclesMax) {
  const { mode, saison, niv, difficulte, personnages, DATA } = propre, PAS = 10, points = mode === "ombre" || mode === "fiction";
  const cas = res.equipes.flatMap((e, k) => e.membres.flatMap((id) => {
    const p = personnages[id];
    if (p.buildUtilise === "guide" && reels && reels[id] && !(reels[id].stats || {}).hp) return []; // jamais lu en jeu : rien à comparer
    if (p.buildUtilise === "guide" && reels && reels[id]) return [{ k, id, perso: reels[id], sens: -1 }];
    const b = p.buildUtilise ? null : guideUtile(p);
    return b ? [{ k, id, perso: appliquerBuild(p, b), sens: 1 }] : [];
  }));
  if (!cas.length) return {};
  const main = (k) => String(essais.mieux || "").split(",").filter((id) => res.equipes[k].membres.includes(id));
  const series = [...[...new Set(cas.map((c) => c.k))].map((k) => ({ k })), ...cas];
  const taches = [], de = [];
  for (const [i, s] of series.entries()) for (let deb = 0; deb < NB_GUIDES; deb += PAS) {
    taches.push({ type: "mode-rejouer", data: { tache: { k: s.k, equipe: res.equipes[s.k], deb, n: PAS, main: main(s.k), remplace: s.id ? { [s.id]: s.perso } : null } } });
    de.push(i);
  }
  await executerSur(pool, pool.map(() => ({ type: "mode-donnees", data: { mode, saison, niv, difficulte, personnages, DATA } })));
  const l = await executerSur(pool, taches);
  const bilan = series.map((_, i) => {
    const c = l.filter((__, j) => de[j] === i).flat(), v = c.map((x) => (points ? x.points : x.victoire ? x.cycles : cyclesMax + 1)).sort((a, b) => a - b);
    return { v: c.reduce((t, x) => t + x.victoire, 0) / c.length, m: v[Math.floor((v.length - 1) / 2)] };
  });
  const mieuxQue = (a, b) => b.v >= a.v + 0.1 || (b.v >= a.v - 0.02 && (points ? b.m >= a.m * 1.02 : b.m <= a.m - 1));
  return Object.fromEntries(cas.map((c) => {
    const la = bilan[series.findIndex((s) => !s.id && s.k === c.k)], autre = bilan[series.indexOf(c)];
    const [avant, apres] = c.sens > 0 ? [la, autre] : [autre, la];
    return [c.id, { k: c.k, mieux: mieuxQue(avant, apres), avant, apres }];
  }));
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

/** Empreinte des fichiers du moteur (ceux du worker) et des données de combat : un combat gardé ne vaut que si rien n'a changé. */
export async function empreinteMoteur(DATA) {
  const lus = new Map();
  const lire = async (u) => {
    if (lus.has(u)) return;
    lus.set(u, "");
    const t = await (await fetch(u)).text();
    lus.set(u, empreinte(t));
    await Promise.all([...t.matchAll(/(?:from|import\() ?"(\.{1,2}\/[^"]+)"/g)].map(([, f]) => lire(new URL(f, u).href)));
  };
  await lire(new URL("./sim/worker.js", import.meta.url).href);
  return empreinte([...lus].sort().join() + JSON.stringify(DATA));
}

/**
 * Combats de la page Pulls déjà joués avec les mêmes équipements : ils sont relus au lieu d'être rejoués. `connus` : Map clé → résultat (texte), complétée ici.
 * Seulement les équipes du compte : l'équipement supposé d'un personnage absent change dès que les reliques du compte changent.
 */
export function garderCombats(jouer, connus, personnages) {
  const fiches = new Map(), compte = JSON.stringify(globauxDuCompte(personnages)), utiles = new Set();
  const fiche = (id) => { if (!fiches.has(id)) fiches.set(id, empreinte(JSON.stringify(equipePourSim([id], personnages)))); return fiches.get(id); };
  const cle = (d) => (d.avec ? null : empreinte(JSON.stringify([d, d.membres.map(fiche), compte])));
  const coeur = async (taches) => {
    const cles = taches.map((t) => cle(t.data)), su = (c) => c !== null && connus.has(c);
    const r = await jouer(taches.filter((_, i) => !su(cles[i])));
    let j = 0;
    return cles.map((c) => {
      if (c !== null) utiles.add(c);
      if (su(c)) return JSON.parse(connus.get(c));
      return r[j++];
    }).map((x, i) => { if (cles[i] !== null && !connus.has(cles[i])) connus.set(cles[i], JSON.stringify(x)); return x; });
  };
  return { coeur, utiles };
}

/**
 * Page Pulls : chaque personnage que le joueur n'a pas, essayé dans son compte, mode par mode (avenir.js).
 * `modes` : [{ cle (cleSaison), mode, saison, niv, difficulte, forces }] ; `nouveaux` : { id: personnage équipé }.
 * `priorites` : ids joués en premier (personnages en bannière).
 * `memoire` : { lire(cle), garder(cle, valeur) }, combats des équipes du compte gardés d'un calcul à l'autre (garderCombats). `progres({ part, mode, saison, id, parMode })` : avancement (0 à 1) et personnages déjà faits. Rend { clé: { id: { g, et, noeuds, aide } } }.
 */
export async function chercherPulls({ modes, personnages, nouveaux, attaquants, DATA, equipesRef, synergies, signal, deja = {}, priorites = [], memoire = null, parts = {} }, progres = () => {}) {
  const coeurs = (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2, ids = Object.keys(nouveaux), parMode = { ...deja };
  const pool = Array.from({ length: Math.max(1, Math.min(12, coeurs)) }, ouvrier), persos = { ...personnages, ...nouveaux }, donnees = { ...DATA, synergies };
  let arreter;
  const arret = new Promise((_, ko) => { arreter = () => ko(new DOMException("Recherche annulée", "AbortError")); });
  arret.catch(() => {});
  if (signal) { if (signal.aborted) arreter(); signal.addEventListener("abort", arreter, { once: true }); }
  const attendre = (p) => Promise.race([p, arret]);
  try {
    const miens = vivier(personnages, [], { voies: true }), bancs = new Map(), COUT_BASE = 6; // équipes du compte à une saison : autant de combats que six personnages essayés (mesuré sur 16 saisons)
    const jouables = modes.map((m) => ({ ...m, parties: moitiesDe(m.mode, m.saison, m.niv, m.difficulte) })).filter((m) => new Set(vivier(personnages)).size >= 4 * m.parties.length); // trop peu de personnages : mode sauté
    for (const m of jouables) parMode[m.cle] ||= {};
    // Les prioritaires saison par saison : premier classement après les saisons en cours, puis il s'affine. Les autres un par un : chaque ligne arrive complète.
    const autres = ids.filter((X) => !priorites.includes(X));
    const plan = [...jouables.flatMap((m) => priorites.map((X) => ({ m, X }))), ...autres.flatMap((X) => jouables.map((m) => ({ m, X })))].filter(({ m, X }) => nouveaux[X] && !parMode[m.cle][X]);
    const total = plan.length + COUT_BASE * new Set(plan.map((x) => x.m)).size;
    await attendre(executerSur(pool, pool.map(() => ({ type: "mode-donnees", data: { personnages, nouveaux, DATA: donnees, saisons: jouables.map(({ mode, saison, niv, difficulte }) => ({ mode, saison, niv, difficulte })) } }))));
    const part = partager(pool), enCours = new Map(); // saison → part déjà faite de ses équipes du compte, ou personnage à l'essai
    let fait = 0;
    /** L'écran suit la saison en cours la plus proche du début de la liste. */
    const avancer = () => {
      const [m, x] = [...enCours].sort((a, b) => jouables.indexOf(a[0]) - jouables.indexOf(b[0]))[0];
      progres({ part: (fait + [...enCours.values()].reduce((t, y) => t + (typeof y === "number" ? y * COUT_BASE : 0), 0)) / total, mode: m.mode, saison: m.saison.id, id: typeof x === "number" ? null : x, parMode });
    };
    const preparer = async (m) => {
      const avance = (x) => { enCours.set(m, x); avancer(); }, fichier = `${m.mode}${m.saison.id}-${m.niv.id}-${m.difficulte}`, connus = new Map((memoire && (await memoire.lire(fichier))) || []);
      const { coeur, utiles } = garderCombats(part(jouables.indexOf(m)), connus, personnages);
      avance(0);
      const propre = { ...m, personnages, nouveaux, equipesRef: { compte: m.equipes || [], ...equipesRef }, DATA: donnees };
      const { vus } = await attendre(explorerMode(coeur, propre, m.parties, { essais: Math.max(900, ESSAIS_PAR_NOEUD[m.mode] * m.parties.length), fin: Infinity, surMieux: (_, p) => avance(p * 0.7) }));
      const jouer = (t) => attendre(coeur(t.map((x) => ({ type: "mode-eval", data: { ...x, avec: x.membres.find((y) => nouveaux[y]) || null } }))));
      const banc = new BancAvenir({ mode: m.mode, nb: m.parties.length, vus, jouer, personne: (id) => personneDe(persos[id]) });
      await banc.preparer(attaquants);
      if (memoire) await memoire.garder(fichier, [...connus].filter(([c]) => utiles.has(c)));
      enCours.set(m, 0);
      fait += COUT_BASE;
      return { banc, rang: miens.map((x) => ({ membres: [x], note: (m.forces || {})[x] ?? 0.4 })) };
    };
    // Toutes les saisons avancent ensemble, la première servie d'abord ; dans une même saison, les personnages restent l'un après l'autre.
    await Promise.all(jouables.map(async () => {
      for (;;) {
        const i = plan.findIndex((x) => !enCours.has(x.m));
        if (i < 0) return;
        const [{ m, X }] = plan.splice(i, 1);
        enCours.set(m, 0);
        if (!bancs.has(m)) bancs.set(m, await preparer(m));
        const { banc, rang } = bancs.get(m);
        enCours.set(m, X);
        avancer();
        await banc.trier(X, { refs: amorcesReference(equipesRef, [...miens, X], rang).filter((e) => e.includes(X)).slice(0, 16) });
        await banc.approfondir(X); // pour tous : à l'essai, Himeko • Nova passait de 0 après le tri à 10 % ensuite (Fantômes 3023)
        parMode[m.cle][X] = { ...((await banc.gain(X)) || { g: 0, et: 0, noeuds: [] }), aide: await banc.aide(X), part: parts[X] ?? (await banc.part(X)) };
        banc.avec.delete(X);
        fait += 1;
        enCours.delete(m);
        progres({ parMode, fini: true }); // gardé tout de suite : un arrêt ne perd que les personnages en cours
      }
    }));
    return parMode;
  } finally {
    for (const w of pool) w.terminate();
  }
}

/** Note d'un build (note.js) : joue les combats `taches` et rend leurs résultats dans l'ordre. `surUne(part)` : avancement, de 0 à 1. `arret` (AbortSignal) : coupe tout. */
export async function jouerNote(taches, DATA, surUne = () => {}, arret = null) {
  const coeurs = (typeof navigator !== "undefined" && navigator.hardwareConcurrency) || 2, pool = Array.from({ length: Math.max(1, Math.min(8, coeurs - 1)) }, ouvrier);
  try {
    const jeu = executerSur(pool, taches.map((data) => ({ type: "note", data: { ...data, DATA } })), (fait, total) => surUne(fait / total));
    return await (arret ? Promise.race([jeu, new Promise((_, ko) => { arret.addEventListener("abort", () => ko(new Error("arrêt")), { once: true }); })]) : jeu);
  } finally {
    for (const w of pool) w.terminate();
  }
}
