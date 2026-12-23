// Compte utilisé par les scripts de mesure : data/compte.json, ou un export du site avec COMPTE=/chemin/compte.json.
import { readFileSync } from "node:fs";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
export const R = new URL("../../", import.meta.url).pathname;
export function lireCompte() {
  const c = JSON.parse(readFileSync(process.env.COMPTE || `${R}data/compte.json`));
  const p = c.personnages;
  if (!p.silverwolflv999 && p.sw999) p.silverwolflv999 = p.sw999; // même perso, deux identifiants selon la source
  definirGlobaux(globauxDuCompte(p)); // effets exclusifs du compte (Cocon lunaire…), comme le site ; oubliés par la moitié des scripts avant la 1.141.1
  return c;
}
