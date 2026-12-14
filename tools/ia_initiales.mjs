/**
 * ia_initiales.mjs — écrit les valeurs initiales des variables d'IA dans data/modes/ia.json
 * (appelé par tools/extraire_ia.py ; devinées par ia-ennemi.js, cf. deviner()).
 * Champ ajouté à chaque IA : vars (valeurs initiales), essai { ok, sur } = tours joués sur 40
 * sans blocage avec ces valeurs dans un contexte neutre.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { deviner, preparer } from "../assets/js/domain/sim/ia-ennemi.js";
const R = new URL("..", import.meta.url).pathname;
const chemin = `${R}data/modes/ia.json`;
const tout = JSON.parse(readFileSync(chemin, "utf-8"));
let jouables = 0;
for (const ia of Object.values(tout)) {
  preparer(ia);
  const d = deviner(ia);
  ia.vars = d.vars;
  ia.essai = { ok: d.ok, sur: 40 };
  if (d.ok === 40) jouables += 1;
  delete ia.externes;
  delete ia.phaseSimple;
}
writeFileSync(chemin, JSON.stringify(tout), "utf-8");
console.log(`valeurs initiales écrites : ${jouables}/${Object.keys(tout).length} IA jouent 40 tours sans blocage`);
