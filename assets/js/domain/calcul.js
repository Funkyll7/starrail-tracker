/**
 * calcul.js — interface promesse vers le Web Worker du simulateur.
 *
 * Si le navigateur refuse les workers « module » (très vieux Safari), on
 * calcule sur le fil principal : plus lent à l'écran, même résultat.
 */

import { simulateEnsemble, combatDetaille } from "./sim/battle.js";
import { equipePourSim } from "./sim/profils.js";
import { optimiser } from "./sim/palier.js";
import { optimiserTout } from "./sim/optimiseur.js";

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
  if (type === "simuler") {
    const { team, manquants } = equipePourSim(data.membres, data.personnages);
    return { ...simulateEnsemble(team, data.buff, data.ensemble, data.n || 60, data.seed0 || 1000), manquants, simules: team.length };
  }
  if (type === "combat") {
    const { team } = equipePourSim(data.membres, data.personnages);
    return combatDetaille(team, data.buff, data.ensemble[0], data.seed || 1);
  }
  if (type === "tout") return optimiserTout({ ...data, onProgress: progres || (() => {}) });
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
