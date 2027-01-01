/**
 * compte-exemple.mjs — compte inventé pour les tests et les outils (le dépôt est public : aucun compte de joueur dedans).
 * Tous les persos, équipés par la règle de la tier list (tierlist/reference.mjs) ; aucun UID, pseudo, équipe ni combat.
 * Vrai compte et vrais records : dossier local `prive/`, ignoré par git, lu par `prive()` :
 *   prive/compte.json            export du site
 *   prive/records-as-4.7-noeud2.json, prive/records.json   combats réels
 */
import { existsSync, readFileSync } from "node:fs";
import { compteReference } from "./tierlist/reference.mjs";
import { equipementHypothetique } from "../assets/js/domain/sim/profils.js";

export function compteExemple() {
  const personnages = compteReference({ rolls: 22 });
  // Identifiants que l'import du site donne à ces persos (différents du nom de leur kit).
  for (const [kit, id] of Object.entries({ danhengpt: "danhengpermansorterrae", dhil: "danhengimbibitorlunae", ratio: "drratio", sw999: "silverwolflv999", march: "march7thimaginaire" })) {
    personnages[id] = { ...personnages[kit], id };
    delete personnages[kit];
  }
  for (const id of ["kafka", "robin"]) personnages[id].eidolon = 2; // entre E0 et E6, pour le test des eidolons
  // Sets que les tests vérifient par leur nom (demi-sets, planaires).
  const sets = {
    castorice: [["Poétesse du déclin funèbre", 4], ["Tranquille demeure des os", 2]],
    luocha: [["Mousquetaire du blé sauvage", 2], ["Supplice du prêtre", 2], ["Quille brisée", 2]],
    phainon: [["Capitaine des mers déchaînées", 4], ["Arène rutilante", 2]],
  };
  for (const [id, l] of Object.entries(sets)) {
    const p = personnages[id], s = l.map(([nom, n]) => ({ nom, n }));
    const e = equipementHypothetique(p, { sets: s });
    personnages[id] = { ...p, sets: s, stats: { ...p.stats, ...Object.fromEntries(Object.entries(e.stats).map(([k, v]) => [k, Math.round(v * 10) / 10])) } };
  }
  return { version: 1, source: "compte inventé", joueur: { uid: "", pseudo: "Exemple", niveau: 70 }, personnages, equipes: [], runs: [], palier: {}, cones: [] };
}

/** Fichier du dossier local `prive/` ; absent : le dit et rend null. */
export function prive(fichier) {
  const url = new URL(`../prive/${fichier}`, import.meta.url);
  if (existsSync(url)) return JSON.parse(readFileSync(url));
  console.warn(`NON VÉRIFIÉ : prive/${fichier} absent (données réelles gardées hors du dépôt).`);
  return null;
}
