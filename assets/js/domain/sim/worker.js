/**
 * worker.js — les calculs lourds hors du fil principal, pour que la page reste
 * fluide pendant l'optimisation (quelques milliers de combats).
 *
 * Messages : { id, type: "simuler" | "optimiser" | "combat" | "mode" | "mode-partie" | "mode-membre" | "mode-finir", data }.
 * Réponses : { id, type: "progres" | "fin" | "erreur", … }.
 */

import { simulateEnsemble, combatDetaille, definirGlobaux } from "./battle.js";
import { equipePourSim, globauxDuCompte } from "./profils.js";
import { optimiser } from "./palier.js";
import { optimiserTout } from "./optimiseur.js";
import { criblerMorceau, finir, rechercheLocale, completerBuffs } from "./recherche.js";
import { meilleuresEquipes, chercherPartieMode, optimiserMembreMode, finirMode, ameliorerEtage, rejouerNoeud, evaluerEquipe } from "./modes.js";

let donnees = null, combat = null;

self.onmessage = (e) => {
  const { id, type, data } = e.data;
  if (type === "data") { // fichiers de combat gardés pour toutes les tâches de ce worker (calcul.js, confier)
    combat = { ...e.data.objets };
    for (const [k, x] of Object.entries(e.data.textes)) combat[k] = JSON.parse(new FileReaderSync().readAsText(x));
    return;
  }
  try {
    if (e.data.garde) data.DATA = combat;
    if (data && data.personnages) definirGlobaux(globauxDuCompte(data.personnages)); // effets exclusifs du compte
    let res;
    if (type === "simuler") {
      const { team, manquants } = equipePourSim(data.membres, data.personnages);
      const r = simulateEnsemble(team, data.buff, data.ensemble, data.n || 60, data.seed0 || 1000);
      res = { ...r, manquants, simules: team.length };
    } else if (type === "combat") {
      const { team } = equipePourSim(data.membres, data.personnages);
      res = combatDetaille(team, data.buff, data.ensemble[0], data.seed || 1);
    } else if (type === "locale") {
      res = data.departs.flatMap((m) => rechercheLocale({ ...data, membres: m }).visites);
    } else if (type === "buffs") {
      res = completerBuffs(data);
    } else if (type === "crible") {
      res = criblerMorceau(data);
    } else if (type === "finir") {
      res = finir({ ...data, onProgress: (p) => self.postMessage({ id, type: "progres", p }) });
    } else if (type === "mode-partie") {
      res = chercherPartieMode({ ...data, surMieux: (m) => self.postMessage({ id, type: "progres", p: { mieux: m } }) }, data.k);
    } else if (type === "mode-membre") {
      res = optimiserMembreMode(data, data.tache);
    } else if (type === "mode-finir") {
      res = finirMode({ ...data, onProgress: () => {} }, data.trouvees, data.choix || []);
      // Étoiles manquantes : chemin d'améliorations avec les persos du compte (niveaux, traces, compétences, reliques).
      if (!data.sansConseils && res.etoiles && res.etoiles.some((x) => !x)) {
        try { res.ameliorations = ameliorerEtage(data, res, data.profondeur === "approfondie" ? { n: 8, pasMax: 10, duree: 90000 } : { n: 4, pasMax: 6, duree: 12000 }); } catch (err) { res.ameliorations = { erreur: String(err && err.message) }; }
      }
      if (!data.sansConseils) delete res.hypos;
    } else if (type === "mode-conseils") { // le même chemin d'améliorations, pendant que les autres cœurs rejouent les 100 combats
      res = ameliorerEtage(data, data.res, data.profondeur === "approfondie" ? { n: 8, pasMax: 10, duree: 90000 } : { n: 4, pasMax: 6, duree: 9000 });
    } else if (type === "mode-donnees") {
      donnees = data.DATA ? data : { ...data, DATA: donnees.DATA }; // changer de saison n'envoie pas de nouveau les ennemis ; compte et ennemis gardés : les tâches « mode-rejouer » n'envoient que l'équipe
      res = true;
    } else if (type === "mode-eval") {
      const ici = data.rang === undefined ? donnees : (donnees.parRang ||= [])[data.rang] ||= { ...donnees, ...donnees.saisons[data.rang] }; // page Pulls : plusieurs saisons à la fois
      if (data.avec) { // page Pulls : un personnage que le joueur n'a pas, avec ses effets de compte
        const x = ((ici.essai ||= {})[data.avec] ||= { ...ici, personnages: { ...ici.personnages, [data.avec]: ici.nouveaux[data.avec] } });
        definirGlobaux(globauxDuCompte(x.personnages));
        try { res = evaluerEquipe(x, data); } finally { definirGlobaux(globauxDuCompte(ici.personnages)); }
      } else res = evaluerEquipe(ici, data);
    } else if (type === "note") { // note d'un build (domain/note.js) : la tâche porte ses quatre personnages
      res = evaluerEquipe(data, data);
    } else if (type === "mode-rejouer") {
      res = rejouerNoeud(donnees, data.tache);
    } else if (type === "mode") {
      res = meilleuresEquipes({ ...data, onProgress: (p) => self.postMessage({ id, type: "progres", p }) });
    } else if (type === "tout") {
      res = optimiserTout({ ...data, onProgress: (p) => self.postMessage({ id, type: "progres", p }) });
    } else if (type === "optimiser") {
      res = optimiser({ ...data, onProgress: (p) => self.postMessage({ id, type: "progres", p }) });
    } else throw new Error(`type inconnu : ${type}`);
    self.postMessage({ id, type: "fin", res });
  } catch (err) {
    self.postMessage({ id, type: "erreur", message: err && err.message ? err.message : String(err) });
  }
};
