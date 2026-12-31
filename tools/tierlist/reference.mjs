/**
 * reference.mjs — compte de référence de la tier list : tous les persos, équipés selon la même règle (assets/js/domain/sim/reference.js).
 * Aucun compte de joueur n'est lu.
 *   node tools/tierlist/reference.mjs   affiche les panneaux
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { equiperReference } from "../../assets/js/domain/sim/reference.js";

export { ROLLS_REF } from "../../assets/js/domain/sim/reference.js";
export const D = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}.json`, import.meta.url)));
const PERSOS = D("reference/persos").persos, CONES = Object.values(D("reference/cones").cones);
export const compteReference = (options) => equiperReference(PERSOS, CONES, options);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const p of Object.values(compteReference())) {
  const s = p.stats;
  console.log(p.id.padEnd(12), `E${p.eidolon}`, p.cone.nom.slice(0, 26).padEnd(26), `ATQ ${Math.round(s.atk)} PV ${Math.round(s.hp)} DÉF ${Math.round(s.def)} VIT ${s.spd} CRIT ${s.cr}/${s.cd}`, JSON.stringify(p.rolls));
}
