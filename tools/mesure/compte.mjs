// Compte utilisé par les scripts de mesure : data/compte.json, ou un export du site avec COMPTE=/chemin/compte.json.
import { readFileSync } from "node:fs";
export const R = new URL("../../", import.meta.url).pathname;
export function lireCompte() {
  const c = JSON.parse(readFileSync(process.env.COMPTE || `${R}data/compte.json`));
  const p = c.personnages;
  if (!p.silverwolflv999 && p.sw999) p.silverwolflv999 = p.sw999; // même perso, deux identifiants selon la source
  return c;
}
