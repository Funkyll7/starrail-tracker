/**
 * extraire_traces.mjs — traces de chaque perso (majeures A2 / A4 / A6 et spéciale, et bonus des
 * traces mineures, au total et nœud par nœud) depuis data/reference/persos.json → assets/js/domain/sim/traces-jeu.js.
 *
 *   node tools/extraire_traces.mjs
 *
 * Numérotation des traces majeures : suffixe de l'ID du jeu 101 → 1 (A2), 102 → 2 (A4),
 * 103 → 3 (A6), autre (501, 601 : trace du Souvenir / de l'Allégresse) → 4. Pour les persos
 * à version renforcée, on garde le texte de la version renforcée.
 */
import { readFileSync, writeFileSync } from "node:fs";
const R = JSON.parse(readFileSync(new URL("../data/reference/persos.json", import.meta.url))).persos;
const out = {};
for (const [id, p] of Object.entries(R)) {
  const majeures = {};
  for (const t of p.traces) {
    const suf = t.id.slice(-3);
    const n = { 101: 1, 102: 2, 103: 3 }[suf] || 4;
    majeures[n] = { id: t.id, nom: t.nom, texte: t.texte }; // la dernière (version renforcée) l'emporte
  }
  // Traces mineures nœud par nœud : clé = 3 derniers chiffres de l'ID du jeu (201 → 210), parent =
  // clé du nœud ou numéro de la trace majeure dont il dépend.
  const cle = (gid) => {
    if (!gid) return null;
    const suf = gid.slice(-3);
    return { 101: "1", 102: "2", 103: "3" }[suf] || (suf.startsWith("2") ? suf : "4");
  };
  const noeuds = (p.noeudsTraces || []).map((x) => ({ cle: x.id.slice(-3), stats: x.stats, parent: cle(x.parent), ascension: x.ascension, niveau: x.niveau }));
  out[id] = { majeures, mineures: p.statsTraces || {}, noeuds };
}
const js = `/** traces-jeu.js — GÉNÉRÉ par tools/extraire_traces.mjs : ne pas éditer. */\nexport const TRACES_JEU = ${JSON.stringify(out)};\n`;
writeFileSync(new URL("../assets/js/domain/sim/traces-jeu.js", import.meta.url), js);
console.log(`${Object.keys(out).length} persos → traces-jeu.js (${Math.round(js.length / 1024)} Ko)`);
