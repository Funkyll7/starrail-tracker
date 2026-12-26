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
import { meilleuresEquipes, moitiesDe, combinerEquipesMode, reequilibrages, fusionnerCandidats, complet, objectifsEtage, etoilesDe, meilleureParPerso, amorcesParCarry, amorcesReference, gagneNote, bilanEssais, meilleureFacon, reglerMain, seJoueALaMain, departsDivers, scoreEtage, candidatDe } from "./sim/modes.js";

import { guideUtile, appliquerBuild } from "./sim/builds.js";
import { explorer, valeurCombat } from "./sim/exploration.js";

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

/** Combats joués par nœud pour chercher les équipes : un nombre fixe, pour retrouver les mêmes équipes à chaque recherche (exploration.js). */
const ESSAIS_PAR_NOEUD = { chaos: 400, fiction: 385, ombre: 335, arbitrage: 500 };
/** Garde-fous de temps : la recherche d'équipes s'arrête là si la machine est trop lente pour finir ses combats. */
export const BUDGET_MODE_MS = 70000;
export const BUDGET_APPROFONDI_MS = 300000;
const PART_MAIN = 0.5; // recherche avec Phaénon et Robin à la main : combats et temps, en part de la recherche en auto
const EQUIPEMENT_MS = 8000; // essai des sets, planaires et cônes (recherche rapide)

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

/** Équipes de départ d'un nœud : celles du compte, les plus jouées, chaque DPS avec les meilleurs soutiens, puis des équipes variées. */
function departsMode(propre, ids) {
  const F = propre.forces || {};
  const refs = amorcesReference(propre.equipesRef, ids);
  const prior = ids.map((x) => ({ membres: [x], note: F[x] ?? 0.4 })).sort((a, b) => b.note - a.note);
  return [...refs, ...amorcesReference(propre.equipesRef, ids, prior), ...amorcesParCarry([prior], 0, ids), ...departsDivers(ids)];
}

/**
 * Recherche des équipes de tous les nœuds ensemble (exploration.js), combats répartis sur les workers. `auto` : résultat de la recherche en
 * auto-combat ; Phaénon et Robin sont alors joués à la main, et seules les équipes qui les contiennent sont à rejouer.
 */
export async function explorerMode(pool, propre, parties, { essais, fin, graine = 1, lot = 48, surMieux = () => {}, auto = null }) {
  const { mode, saison, niv, difficulte, personnages, DATA } = propre;
  const ids = [...new Set(vivier(personnages, propre.exclus || []))];
  if (!auto) await executerSur(pool, pool.map(() => ({ type: "mode-donnees", data: { mode, saison, niv, difficulte, personnages, DATA } }))); // une fois par cœur
  const objectifs = objectifsEtage(mode, parties), cyclesMax = parties[0].niv.cycles || 0;
  const deps = departsMode(propre, ids), acquis = DATA.synergies && DATA.synergies[mode];
  // Répertoire : les bonnes équipes déjà connues de cet étage, puis celles des autres étages du mode ; elles sont jouées avec les builds du compte.
  const ouv = (acquis && acquis.ouvertures) || {}, ici = `${mode}${saison.id}${niv.id}${difficulte}`;
  const autres = [...new Set(Object.keys(ouv).filter((x) => x !== ici).flatMap((x) => ouv[x].flatMap((l) => l.slice(0, 6))))];
  const departs = parties.map((_, k) => [...((ouv[ici] && ouv[ici][k]) || []), ...autres].map((x) => x.split(",")).filter((m) => m.every((x) => ids.includes(x))).concat(deps));
  const aMain = (m) => m.some((id) => seJoueALaMain(personnages[id], id));
  const tete = (k) => auto.vus.filter((e) => e.k === k && aMain(e.membres)).sort((a, b) => b.moy - a.moy).slice(0, 40).map((e) => e.membres);
  return explorer({
    acquis: DATA.synergies && DATA.synergies[mode], ids, nb: parties.length, mode, essais, fin, graine, lot, surMieux,
    departs: auto ? departs.map((l, k) => [...tete(k), ...l.filter(aMain)]) : departs,
    ...(auto ? { connus: auto.vus.filter((e) => !aMain(e.membres)), partDeparts: 0.3 } : {}),
    score: scoreEtage(mode, objectifs, cyclesMax),
    jouer: (taches) => executerSur(pool, taches.map((t) => ({ type: "mode-eval", data: { ...t, main: !!auto } }))),
  });
}

/**
 * Meilleure répartition en auto (`auto`) contre la meilleure avec Phaénon et Robin à la main (`main`) : mêmes combats neufs pour toutes.
 * L'équipe trouvée en auto est aussi essayée à la main. Rend { equipes, main }.
 */
async function departager(pool, propre, parties, auto, main) {
  const N = 24, score = scoreEtage(propre.mode, objectifsEtage(propre.mode, parties), parties[0].niv.cycles || 0);
  const l = [{ equipes: auto, main: false }, { equipes: auto, main: true }, { equipes: main, main: true }];
  const jeux = new Map(); // un même combat (équipe, façon de jouer) n'est joué qu'une fois
  const cle = (e, m) => `${e.k}|${e.membres.join()}|${e.choix}|${m && e.membres.some((id) => seJoueALaMain(propre.personnages[id], id))}`;
  for (const x of l) for (const e of x.equipes) jeux.set(cle(e, x.main), { k: e.k, membres: e.membres, choix: e.choix, main: x.main });
  const PAS = 6, taches = [...jeux].flatMap(([c, t]) => Array.from({ length: N / PAS }, (_, i) => ({ c, type: "mode-eval", data: { ...t, deb: 500 + i * PAS, n: PAS } })));
  const r = await executerSur(pool, taches);
  const notes = l.map((x) => {
    const eqs = x.equipes.map((e) => {
      const f = r.filter((_, i) => taches[i].c === cle(e, x.main)), combats = f.flatMap((y) => y.l), limite = f[0].limite;
      return { ...e, l: combats, limite, moy: combats.reduce((s, y) => s + valeurCombat(propre.mode, y, limite), 0) / combats.length };
    });
    return { ...x, equipes: eqs, v: score(eqs) * 1e4 + eqs.reduce((s, e) => s + e.moy, 0) };
  });
  return { ...notes.reduce((a, b) => (b.v > a.v ? b : a)), notes: notes.map((x) => ({ v: Math.round(x.v), equipes: x.equipes.map((e) => e.membres.join()) })) }; // égalité : l'auto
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
  suivi.push(...pool);
  if (!pool.length) return calculer("mode", { ...data, fin: t0 + BUDGET }, progres);
  try {
    // Équipes de tous les nœuds ensemble (exploration.js). Trop peu de persos pour remplir l'étage : ancienne recherche, sur un worker.
    const objectifs = objectifsEtage(propre.mode, parties);
    const cyclesMax = parties[0].niv.cycles || 0; // même réserve que modes.js (finirMode)
    if (!propre.equipes && new Set(vivier(propre.personnages, propre.exclus || [])).size < 4 * parties.length) return (await executerSur(pool.slice(0, 1), [{ type: "mode", data: { ...propre, fin: t0 + BUDGET } }]))[0];
    const vers = (eqs) => ({ parties: parties.length, equipes: eqs.map((e) => candidatDe(propre.mode, e)) });
    const publier = (tr, etape, part = 0) => { const a = apercuDe(tr, objectifs, cyclesMax); if (a) progres({ etape, fait: Math.round(part * 100), total: 100, apercu: a }); };
    // Équipes choisies par le joueur : ni recherche ni essai d'équipement, seulement les 100 combats.
    let trouvees = propre.equipes ? { parties: parties.length, equipes: propre.equipes.map((membres) => ({ membres, note: 0, est: null })) } : null;
    let joues = 0, duel = null;
    if (!trouvees) {
      progres({ etape: "équipes", fait: 0, total: 100 });
      const aJouer = Math.max(900, ESSAIS_PAR_NOEUD[propre.mode] * parties.length) * (profond ? 4 : 1);
      const deux = vivier(propre.personnages, propre.exclus || []).some((id) => seJoueALaMain(propre.personnages[id], id));
      const trouve = await explorerMode(pool, propre, parties, { essais: aJouer, fin: t0 + BUDGET, surMieux: (eqs, part) => publier(vers(eqs), "équipes", part * (deux ? 0.6 : 1)) });
      if (!trouve.meilleures.length) return { parties: parties.length, equipes: [], message: "Aucune répartition possible." };
      let retenues = trouve.meilleures[0].equipes;
      joues = trouve.joues;
      if (deux) {
        const avecMain = await explorerMode(pool, propre, parties, { essais: aJouer * PART_MAIN, fin: Date.now() + BUDGET * PART_MAIN, auto: trouve, surMieux: (_, part) => progres({ etape: "équipes", fait: 60 + Math.round(part * 35), total: 100 }) });
        joues += avecMain.joues;
        if (avecMain.meilleures.length) {
          const g = await departager(pool, propre, parties, retenues, avecMain.meilleures[0].equipes);
          retenues = g.equipes;
          duel = { main: g.main, notes: g.notes }; // [auto, la même à la main, trouvée à la main]
          // L'équipement est ensuite choisi pour la façon de jouer retenue ; les 100 combats comparent de nouveau les deux.
          if (g.main) propre.personnages = reglerMain(propre.personnages, retenues.flatMap((e) => e.membres), true);
        }
      }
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
  await executerSur(pool, pool.map(() => ({ type: "mode-donnees", data: { mode, saison, niv, difficulte, personnages, DATA } }))); // une fois par cœur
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

