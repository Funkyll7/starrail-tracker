/**
 * test_langue.mjs — traduction anglaise : moteur, textes du jeu tous traduits, langue gardée dans le compte.
 * Lancer : node tools/test_langue.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fusionner } from "../assets/js/domain/compte.js";

// Le module choisit sa langue au chargement : on l'ouvre comme un navigateur jamais venu (anglais par défaut).
globalThis.document = { documentElement: {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.fetch = async () => ({ ok: false });
const L = await import("../assets/js/core/langue.js?en");
const lire = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
L.ajouterPhrases(lire("data/en/ui.json"));
for (const f of ["noms", "textes", "fiches"]) L.ajouterJeu(lire(`data/en/${f}.json`));

let n = 0;
const ok = (nom, f) => { f(); n++; console.log(`ok  ${nom}`); };

ok("anglais à la première visite", () => assert.equal(L.LANGUE, "en"));
ok("phrases, listes, titres et nombres", () => {
  assert.equal(L.t("A · DGT de compétence +20,0 % si CRIT ≥ 70 %"), "A · Skill DMG +20.0% if CRIT Rate ≥ 70%");
  assert.equal(L.t("Ultime — Nous aussi, nous poursuivons les étoiles"), "Ultimate — We, Too, Stride the Stars");
  assert.equal(L.t("2p CRIT +12,0 % si Allégresse ≥ 80 %"), "2p CRIT +12.0% if Elation ≥ 80%");
  assert.equal(L.t("3 802"), "3,802");
});
ok("un texte inconnu reste tel quel", () => assert.equal(L.t("Zorglub inconnu"), "Zorglub inconnu"));
ok("tous les kits, cônes et ensembles ont un texte anglais", () => {
  const manque = [];
  const voir = (s) => { if (s && !/\{[MF]#/.test(s) && !L.exactConnu(s)) manque.push(s.slice(0, 80)); };
  for (const p of Object.values(lire("data/reference/persos.json").persos)) for (const c of [...p.competences, ...p.eidolons]) { voir(c.nom); voir(c.texte); }
  for (const c of Object.values(lire("data/reference/cones.json").cones)) voir(c.nom);
  assert.deepEqual(manque, []);
});
ok("langue du compte : le dernier choix gagne, rien n'est inventé", () => {
  const base = { persos: {}, maj: "2026-01-01T00:00:00Z" };
  const fr = { valeur: "fr", maj: "2026-12-24T10:00:00Z" }, en = { valeur: "en", maj: "2026-12-24T11:00:00Z" };
  assert.equal(fusionner({ ...base, langue: fr }, { ...base, langue: en }).langue.valeur, "en");
  assert.equal(fusionner({ ...base, langue: en }, { ...base, langue: fr }).langue.valeur, "en");
  assert.equal(fusionner({ ...base, langue: fr }, base).langue.valeur, "fr");
  assert.equal("langue" in fusionner(base, base), false);
});
console.log(`${n} tests passés`);
