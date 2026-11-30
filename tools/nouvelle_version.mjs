/**
 * nouvelle_version.mjs — préparer une mise en ligne.
 *
 *   node tools/nouvelle_version.mjs 1.16.0 "Première nouveauté." "Deuxième nouveauté."
 *
 * Monte d'un coup APP_VERSION (config.js), VERSION (sw.js) et version.json
 * (version, date du jour, notes, entrée en tête de l'historique). Il reste à
 * commiter et pousser : les onglets ouverts verront le bandeau « Mettre à jour »
 * à leur prochaine vérification (retour sur l'onglet, ou toutes les 30 min).
 */
import { readFileSync, writeFileSync } from "node:fs";

const [version, ...notes] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version || "") || !notes.length) {
  console.error('Usage : node tools/nouvelle_version.mjs 1.16.0 "Nouveauté 1" ["Nouveauté 2" …]');
  process.exit(1);
}
const racine = new URL("../", import.meta.url);
const lire = (f) => readFileSync(new URL(f, racine), "utf8");
const ecrire = (f, t) => writeFileSync(new URL(f, racine), t);

const vj = JSON.parse(lire("version.json"));
const cmp = (a, b) => {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
};
if (cmp(version, vj.version) <= 0) {
  console.error(`La version doit dépasser ${vj.version}.`);
  process.exit(1);
}
const date = new Date().toISOString().slice(0, 10);
vj.version = version;
vj.date = date;
vj.notes = notes;
vj.historique = [{ version, date, notes }, ...(vj.historique || [])];
ecrire("version.json", `${JSON.stringify(vj, null, 2)}\n`);

ecrire("sw.js", lire("sw.js").replace(/const VERSION = "funkyllrail-[^"]+";/, `const VERSION = "funkyllrail-${version}";`));
ecrire("assets/js/config.js", lire("assets/js/config.js").replace(/export const APP_VERSION = "[^"]+";/, `export const APP_VERSION = "${version}";`));
console.log(`Version ${version} prête (${notes.length} note${notes.length > 1 ? "s" : ""}). Vérifier avec npm test, puis commiter et pousser.`);
