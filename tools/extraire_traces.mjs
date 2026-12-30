/**
 * extraire_traces.mjs — traces de chaque perso (majeures A2 / A4 / A6 et spéciale, et bonus des
 * traces mineures, au total et nœud par nœud) depuis data/reference/persos.json → assets/js/domain/sim/traces-jeu.js.
 *
 *   node tools/extraire_traces.mjs
 *
 * Numérotation des traces majeures : suffixe de l'ID du jeu 101 → 1 (A2), 102 → 2 (A4),
 * 103 → 3 (A6), autre (501, 601 : trace du Souvenir / de l'Allégresse) → 4. Pour les persos
 * à version renforcée (Novaflare), TRACES_JEU donne cette version et TRACES_ORIGINE celle d'avant (tools/versions_novaflare.py).
 */
import { readFileSync, writeFileSync } from "node:fs";
const R = JSON.parse(readFileSync(new URL("../data/reference/persos.json", import.meta.url))).persos;
const lireTraces = (p) => {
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
  return { majeures, mineures: p.statsTraces || {}, noeuds };
};
const out = {}, origine = {};
for (const [id, p] of Object.entries(R)) { out[id] = lireTraces(p); if (p.origine) origine[id] = lireTraces(p.origine); }
const js = `/** traces-jeu.js — GÉNÉRÉ par tools/extraire_traces.mjs : ne pas éditer. */\nexport const TRACES_JEU = ${JSON.stringify(out)};\n/** Personnages Novaflare : traces de la version d'origine. */\nexport const TRACES_ORIGINE = ${JSON.stringify(origine)};\n/** Traces du personnage dans la version que le compte utilise. */\nexport const tracesDe = (id, p) => (p && p.renforce === false && TRACES_ORIGINE[id]) || TRACES_JEU[id] || {};\n`;
writeFileSync(new URL("../assets/js/domain/sim/traces-jeu.js", import.meta.url), js);
console.log(`${Object.keys(out).length} persos → traces-jeu.js (${Math.round(js.length / 1024)} Ko)`);

// Croissance des stats de base (perso et cône) par élévation : assets/js/domain/sim/croissance-jeu.js.
{
  const C = JSON.parse(readFileSync(new URL("../data/reference/cones.json", import.meta.url))).cones;
  const persos = {};
  for (const [id, p] of Object.entries(R)) if (p.croissance) persos[id] = p.croissance;
  const cones = {};
  for (const [id, c] of Object.entries(C)) if (c.croissance) cones[id] = { nom: c.nom, nomEn: c.nomEn, r: c.rarete, c: c.croissance };
  const js2 = `/** croissance-jeu.js — GÉNÉRÉ par tools/extraire_traces.mjs : ne pas éditer.\n * Par élévation 0 à 6 : [PV base, PV pas, ATQ base, ATQ pas, DÉF base, DÉF pas] ; stat au niveau N = base + pas × (N − 1). */\nexport const CROISSANCE_PERSOS = ${JSON.stringify(persos)};\nexport const CROISSANCE_CONES = ${JSON.stringify(cones)};\n`;
  writeFileSync(new URL("../assets/js/domain/sim/croissance-jeu.js", import.meta.url), js2);
  console.log(`croissance-jeu.js (${Math.round(js2.length / 1024)} Ko)`);
}
