// index_revue.mjs — liste les fiches de revue (data/reference/revue/) dans index.json, et vérifie leur forme.
//   node tools/index_revue.mjs
import { readdirSync, readFileSync, writeFileSync, existsSync } from "fs";
const R = new URL("../data/reference/revue/", import.meta.url);
const STATUTS = new Set(["exact", "approche", "absent", "faux", "info"]);
let erreurs = 0;
const verifier = (f, x) => {
  if (!Array.isArray(x.capacites)) { console.error(f, ": capacites manquant"); erreurs++; return; }
  const vues = new Set();
  for (const c of x.capacites) {
    if (!c.cle || !c.titre || !STATUTS.has(c.statut)) { console.error(f, ": capacité mal formée", JSON.stringify(c).slice(0, 120)); erreurs++; }
    if (vues.has(c.cle)) { console.error(f, ": clé en double", c.cle); erreurs++; }
    vues.add(c.cle);
  }
};
const lire = (dossier) => (existsSync(new URL(dossier + "/", R)) ? readdirSync(new URL(dossier + "/", R)) : []).filter((f) => f.endsWith(".json")).map((f) => {
  const x = JSON.parse(readFileSync(new URL(`${dossier}/${f}`, R)));
  verifier(`${dossier}/${f}`, x);
  return x;
});
const persos = lire("persos").map((x) => ({ id: String(x.id), nom: x.nom, cleSim: x.cleSim || null, n: x.capacites.length }));
const ennemis = lire("ennemis").map((x) => ({ id: String(x.id), nom: x.nom, groupe: x.groupe || null, sous: x.sous || null, n: x.capacites.length }));
const modes = lire("modes").map((x) => ({ id: String(x.id), nom: x.nom, n: x.capacites.length }));
const mecaniques = existsSync(new URL("mecaniques.json", R));
if (mecaniques) verifier("mecaniques.json", JSON.parse(readFileSync(new URL("mecaniques.json", R))));
persos.sort((a, b) => a.nom.localeCompare(b.nom));
writeFileSync(new URL("index.json", R), JSON.stringify({ persos, ennemis, modes, mecaniques }, null, 0));
console.log(`${persos.length} persos, ${ennemis.length} ennemis, ${modes.length} modes, mécaniques ${mecaniques ? "oui" : "non"}${erreurs ? `, ${erreurs} ERREUR(S)` : ""}`);
process.exit(erreurs ? 1 : 0);
