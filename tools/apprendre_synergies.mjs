#!/usr/bin/env node
/**
 * apprendre_synergies.mjs — écrit data/modes/synergies.json : ce que vaut chaque perso, et chaque paire de persos, dans chaque mode,
 * appris sur des combats du simulateur. La recherche d'équipes (exploration.js) part de là au lieu de partir de zéro ; elle corrige
 * ensuite avec les combats du compte : une synergie absente ou fausse ralentit la recherche, elle ne change aucun résultat de combat.
 *
 * node tools/apprendre_synergies.mjs <combats.jsonl>   une ligne par équipe et par nœud : { mode, noeud, m: [4 ids], v: valeur, n: combats }
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Modele } from "../assets/js/domain/sim/exploration.js";

const SEUIL = 12; // en dessous, l'effet se confond avec le hasard des combats

/**
 * Répertoire d'ouvertures : pour chaque étage connu, les équipes que la recherche joue en premier. Au plus 40 par nœud : celles des 12 meilleures
 * répartitions sans perso en double, puis les plus fortes du nœud, variées (3 au plus par paire de persos). `noeud` = « étage|numéro ».
 */
function ouvertures(E) {
  const etages = {};
  for (const e of E) { const [et, k] = e.noeud.split("|"); ((etages[et] ||= [])[k] ||= []).push(e); }
  const sortie = {};
  for (const et of Object.keys(etages).sort()) {
    const L = etages[et].map((l) => l.filter((e) => e.n >= 2).sort((a, b) => b.v - a.v || (a.m.join() < b.m.join() ? -1 : 1)));
    const reps = [], C = L.map((l) => l.slice(0, 400)), reste = new Array(L.length + 1).fill(0);
    for (let k = L.length - 1; k >= 0; k--) reste[k] = reste[k + 1] + (C[k][0] ? C[k][0].v : 0);
    const rec = (k, s, eq) => {
      if (k === L.length) { reps.push({ s, eq }); reps.sort((a, b) => b.s - a.s); if (reps.length > 12) reps.length = 12; return; }
      for (const e of C[k]) {
        if (reps.length === 12 && s + e.v + reste[k + 1] <= reps[11].s) break;
        if (!e.m.some((x) => eq.some((q) => q.m.includes(x)))) rec(k + 1, s + e.v, [...eq, e]);
      }
    };
    rec(0, 0, []);
    sortie[et] = L.map((l, k) => {
      const g = [...new Set(reps.map((r) => r.eq[k].m.join()))], paires = new Map();
      for (const e of l) {
        if (g.length >= 40) break;
        const p = e.m.flatMap((a, i) => e.m.slice(i + 1).map((b) => `${a},${b}`)), c = e.m.join();
        if (g.includes(c) || p.some((x) => (paires.get(x) || 0) >= 3)) continue;
        for (const x of p) paires.set(x, (paires.get(x) || 0) + 1);
        g.push(c);
      }
      return g;
    });
  }
  return sortie;
}
const parMode = {};
for (const l of readFileSync(process.argv[2], "utf8").split("\n")) if (l) { const e = JSON.parse(l); (parMode[e.mode] ||= []).push(e); }
const sortie = {};
for (const mode of Object.keys(parMode).sort()) {
  const E = parMode[mode], ids = [...new Set(E.flatMap((e) => e.m))].sort(), rang = new Map(ids.map((x, i) => [x, i])), N = ids.length;
  const moy = {};
  for (const e of E) { const o = (moy[e.noeud] ||= { s: 0, n: 0 }); o.s += e.v; o.n += 1; }
  const M = new Modele(N);
  M.ajuster(E.map((e) => ({ m: e.m.map((x) => rang.get(x)), n: e.n, moy: e.v - moy[e.noeud].s / moy[e.noeud].n })));
  const o = (sortie[mode] = { solo: {}, duo: {} });
  for (let i = 0; i < N; i++) {
    if (Math.abs(M.solo[i]) >= SEUIL) o.solo[ids[i]] = Math.round(M.solo[i]);
    for (let j = i + 1; j < N; j++) { const v = M.duo[i * N + j]; if (Math.abs(v) >= SEUIL) o.duo[`${ids[i]},${ids[j]}`] = Math.round(v); }
  }
  o.ouvertures = ouvertures(E);
  console.log(mode, E.length, "équipes,", N, "persos,", Object.keys(o.duo).length, "paires, écart", Math.round(M.ecart));
}
writeFileSync(new URL("../data/modes/synergies.json", import.meta.url), JSON.stringify(sortie));
