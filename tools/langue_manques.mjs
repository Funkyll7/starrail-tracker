/** langue_manques.mjs — textes des fiches (data/reference/revue) et des notes de version sans traduction anglaise, du plus fréquent au plus rare. */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
globalThis.document = { documentElement: {} };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.fetch = async () => ({ ok: false });
const L = await import("../assets/js/core/langue.js");
const lire = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
L.ajouterPhrases(lire("data/en/ui.json"));
for (const f of ["noms", "textes", "fiches"]) try { L.ajouterJeu(lire(`data/en/${f}.json`)); } catch { /* pas encore produit */ }
const n = new Map(), total = new Map();
const voir = (s) => { if (typeof s === "string" && /[A-Za-zÀ-ÿ]{2}/.test(s)) total.set(s, (total.get(s) || 0) + 1); };
for (const g of ["persos", "ennemis", "modes"]) for (const f of readdirSync(new URL(`../data/reference/revue/${g}/`, import.meta.url))) {
  const d = lire(`data/reference/revue/${g}/${f}`);
  voir(d.nom); voir(d.resume); voir(d.sous); voir(d.groupe);
  for (const c of d.capacites || []) for (const k of ["titre", "groupe", "jeu", "sim", "note", "source"]) voir(c[k]);
}
const m = lire("data/reference/revue/mecaniques.json");
voir(m.resume); for (const c of m.capacites || []) for (const k of ["titre", "groupe", "jeu", "sim", "note", "source"]) voir(c[k]);
const phrases = (s) => s.split(/(?<=[.!?])\s+(?=[A-ZÀ-Þ«])|\n/);
let bons = 0;
for (const [s, c] of total) {
  if (L.exactConnu(s)) { bons++; continue; }
  for (const p of phrases(s)) if (p.trim() && !L.exactConnu(p.trim())) n.set(p.trim(), (n.get(p.trim()) || 0) + c);
}
const l = [...n].sort((a, b) => b[1] - a[1]);
console.log(`${total.size} textes, ${bons} entièrement traduits ; ${l.length} phrases manquantes, ${l.reduce((a, [s]) => a + s.length, 0)} caractères`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(l));
