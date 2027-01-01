/**
 * temoin.mjs — empreinte du calcul de la note : deux notes ne se comparent que si elles ont la même (`calcul` dans data/reference/banc-note.json).
 *   node tools/tierlist/temoin.mjs   après un changement du moteur : remet `calcul` à jour (moins d'une minute). Les notes déjà classées sont alors à refaire.
 * Chaque personnage du banc joue un combat avec le cône du guide et un avec un cône accessible, sur des combats répartis entre les quatre modes.
 *   --epreuve-pareille : le changement ne touche que les durées de combat. Les notes des soutiens et des soigneurs (epreuve.js) restent valables (`pareil`).
 * shortcut: une règle qui ne joue dans aucun de ces combats (cône ou ensemble rare) passe inaperçue. Changer alors GENERATION à la main.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { D, compteReference } from "./reference.mjs";
import { DATA, MODES } from "./combats.mjs";
import { partiesDuBanc, preparerNote, COMBATS } from "../../assets/js/domain/note.js";
import { evaluerEquipe } from "../../assets/js/domain/sim/modes.js";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
import { empreinte } from "../../assets/js/core/langue.js";

/** À augmenter pour écarter les anciennes notes quand un changement utile échappe aux combats témoins. */
const GENERATION = 4; // 3 : échelle commune, 50 % sans relique (1.254.0) ; 4 : une équipe qui tombe paie ses essais perdus (1.257.0)
export function temoin(banc) {
  const persos = D("reference/persos").persos, cones = Object.values(D("reference/cones").cones), parties = partiesDuBanc(banc, Object.fromEntries(MODES.map((m) => [m, D(`modes/${m}`)])));
  const res = [COMBATS, GENERATION];
  for (const [c, cone] of ["guide", "accessible"].entries()) {
    const P = compteReference({ cone });
    Object.keys(banc.equipes).sort().forEach((kit, i) => {
      const x = preparerNote(P[kit], { banc, persos, cones, parties, styles: D("reference/styles").styles }), l = x.taches.filter((y) => y.m === 0), y = l[(i * 7 + c * 10) % l.length];
      definirGlobaux(globauxDuCompte(y.personnages));
      globalThis.SOURCES = {}; // DGT par source : un petit changement ne déplace pas toujours la fin du combat
      const r = evaluerEquipe({ ...y, DATA }, { ...y, n: 1 });
      res.push([kit, x.utiles, y.deb, r.limite, r.l, Object.entries(globalThis.SOURCES).map(([k, z]) => [k, Math.round(z.d)]).sort()]);
      globalThis.SOURCES = null;
    });
  }
  return `${banc.version}-${empreinte(JSON.stringify(res)).slice(0, 5)}`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = new URL("../../data/reference/banc-note.json", import.meta.url), banc = JSON.parse(readFileSync(url)), calcul = temoin(banc);
  console.log(banc.calcul === calcul ? "inchangé" : "nouveau calcul", calcul);
  const pareil = banc.calcul === calcul ? banc.pareil || [] : process.argv.includes("--epreuve-pareille") ? [...(banc.pareil || []), banc.calcul] : [];
  writeFileSync(url, JSON.stringify({ ...banc, calcul, pareil }) + "\n");
}
