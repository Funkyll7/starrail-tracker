// Compte utilisé par les scripts de mesure : COMPTE=/chemin/compte.json (export du site), sinon prive/compte.json (ignoré par git), sinon le compte d'exemple.
import { readFileSync } from "node:fs";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
import { compteExemple, prive } from "../compte-exemple.mjs";
export const R = new URL("../../", import.meta.url).pathname;
export function lireCompte() {
  const c = process.env.COMPTE ? JSON.parse(readFileSync(process.env.COMPTE)) : prive("compte.json") || compteExemple();
  const p = c.personnages;
  if (!p.silverwolflv999 && p.sw999) p.silverwolflv999 = p.sw999; // même perso, deux identifiants selon la source
  definirGlobaux(globauxDuCompte(p)); // effets exclusifs du compte (Cocon lunaire…), comme le site ; oubliés par la moitié des scripts avant la 1.141.1
  return c;
}
