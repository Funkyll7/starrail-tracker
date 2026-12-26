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
  console.log(mode, E.length, "équipes,", N, "persos,", Object.keys(o.duo).length, "paires, écart", Math.round(M.ecart));
}
writeFileSync(new URL("../data/modes/synergies.json", import.meta.url), JSON.stringify(sortie));
