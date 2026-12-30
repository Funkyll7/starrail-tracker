/**
 * usage.mjs — ce que vaut un personnage dans des équipes variées (equipes.mjs), les mêmes pour tous ceux de son rôle.
 *   node tools/tierlist/usage.mjs <mode> <perso[@ex]> <attaquant|soutien|survie> <sortie.json>
 * Pour chaque type (ou chaque attaquant du panel) : toutes les équipes jouent une fois, les deux meilleures rejouent sur des combats neufs, la meilleure est gardée.
 */
import { writeFileSync } from "node:fs";
import { Banc } from "./combats.mjs";
import { TYPES, PANEL, SECONDS, SOINS, PAIRES } from "./equipes.mjs";

const [mode, brut, role, sortie] = process.argv.slice(2), X = brut.replace("@ex", ""), t0 = Date.now();
const B = new Banc(mode, { ex: brut !== X && X });
const groupes = role === "attaquant"
  ? Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, t.paires.flatMap((p) => t.survie.map((s) => [X, ...p, s]))]))
  : Object.fromEntries(PANEL.map((a) => [a, role === "soutien" ? SECONDS.flatMap((z) => SOINS.map((s) => [a, X, z, s])) : PAIRES.map((p) => [a, ...p, X])]));
const lignes = {};
for (const [k, equipes] of Object.entries(groupes)) {
  const l = equipes.filter((m) => m.every((x) => B.P[x]) && B.valide(m));
  if (!l.length) continue;
  const vus = [];
  let mieux = null;
  for (const m of l) {
    const e = B.note(m, undefined, { n: 1, deb: 50, cibles: mieux ? mieux.parNoeud.map((t) => 2 * t) : undefined, choix: mieux && mode === "chaos" ? mieux.choix : null });
    vus.push(e);
    if (!mieux || e.temps < mieux.temps) mieux = e;
  }
  const d = vus.sort((a, b) => a.temps - b.temps).slice(0, 2).map((e) => B.note(e.m, undefined, { n: 5, deb: 200, choix: e.choix })).sort((a, b) => a.temps - b.temps)[0];
  const c = d.d.flatMap((x) => x.l);
  lignes[k] = { m: d.m, t: Math.round(d.temps), n: d.parNoeud.map(Math.round), vic: c.reduce((a, x) => a + (x.v ? 1 : 0), 0) / c.length, p: Math.round(c.reduce((a, x) => a + (x.p || 0), 0) / c.length) };
}
writeFileSync(sortie, JSON.stringify({ mode, x: X, ex: brut !== X, role, lignes, noeuds: B.noeuds.map((x) => x.nom), combats: B.combats, s: Math.round((Date.now() - t0) / 1000) }));
console.log(mode, brut, role, Object.entries(lignes).map(([k, l]) => `${k} ${l.t}`).join(" "), `${B.combats} combats ${Math.round((Date.now() - t0) / 1000)} s`);
