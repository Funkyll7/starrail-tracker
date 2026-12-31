/**
 * limites.mjs — écrit dans data/reference/styles.json la `limite` de chaque équipe de soigneur : la force d'ennemi qu'elle tient avec le guide. Elle centre l'épreuve de survie (domain/epreuve.js).
 *   node tools/tierlist/limites.mjs [kit,kit…]   après un changement d'équipe ou de guide, avant temps-note.mjs.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { donnees, jouer } from "./temps-note.mjs";
import { preparerNote, mesuresDe } from "../../assets/js/domain/note.js";
import { forceTenue } from "../../assets/js/domain/epreuve.js";
import { compteReference } from "./reference.mjs";

const url = new URL("../../data/reference/styles.json", import.meta.url), O = donnees(), R = compteReference(), sel = process.argv[2] && process.argv[2].split(",");
let texte = readFileSync(url, "utf8");
for (const kit of Object.keys(O.styles)) {
  if ((sel && !sel.includes(kit)) || (preparerNote(R[kit], O) || {}).role !== "survie") continue;
  for (const [i, s] of O.styles[kit].entries()) {
    const avant = JSON.stringify(s);
    let l = s.limite || 1;
    for (let k = 0; k < 4; k++) {
      s.limite = l;
      const x = preparerNote(R[kit], { ...O, cats: {}, style: i }), m = x.l[i].ref, taches = x.taches.filter((y) => y.m === m), v = mesuresDe({ taches, mesures: x.mesures }, await jouer(taches))[x.mesures[m].cle];
      const n = Number(forceTenue(v, l).toPrecision(2));
      if (Math.abs(n / l - 1) < 0.1) break;
      l = n;
    }
    s.limite = l;
    texte = texte.replace(avant, JSON.stringify(s));
    console.log(kit, s.equipe.join("+"), l);
  }
  writeFileSync(url, texte);
}
