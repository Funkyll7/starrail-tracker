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
import { meilleuresEquipes } from "./sim/modes.js";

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
