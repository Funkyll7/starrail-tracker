/**
 * attaquant.mjs — la meilleure équipe d'un attaquant : lui et trois alliés choisis parmi TOUS les persos du compte de référence.
 *   node tools/tierlist/attaquant.mjs <mode> <perso> <sortie.json>
 *
 * Règle : il doit être le membre qui fait le plus de DGT (sinon n'importe qui serait premier à côté de l'attaquant le plus fort).
 * Montée de colline depuis les trois meilleures équipes de départ : à chaque place, tous les alliés sont essayés (1 combat sur 3 nœuds),
 * puis les meilleurs jouent tous les nœuds. La sortie garde aussi, pour chaque allié, sa meilleure équipe vue : c'est la base du rang des soutiens.
 */
import { writeFileSync } from "node:fs";
import { Banc, geo } from "./combats.mjs";

const [mode, brut, sortie] = process.argv.slice(2), t0 = Date.now(), X = brut.replace("@ex", ""); // « @ex » : avec son eidolon d'affinité
const DEPARTS = [["sunday", "tribbie", "danhengpt"], ["ruanmei", "fugue", "lingsha"], ["yaoguang", "aion", "hyacine"], ["cipher", "robin", "aventurine"], ["cerydra", "cyrene", "danhengpt"]];
const B = new Banc(mode, { ex: brut !== X && X }), N = B.noeuds.length, TOUS = B.noeuds.map((_, k) => k);
const CRIBLE = N > 6 ? [0, 3, 6] : [0, 1, 3], FINALISTES = 4, COURTE = 30, MARGE = 1.5;
const ids = Object.keys(B.P).filter((x) => B.personne(x) !== B.personne(X));
const cle = (m) => m.slice(1).sort().join();
const crible = new Map(), complet = new Map(), parts = new Map();

const mene = (m, choix) => {
  const k = cle(m);
  if (!parts.has(k)) parts.set(k, B.parts(m, [0, 3], choix));
  const s = parts.get(k);
  return (s[X] || 0) >= Math.max(...m.map((x) => s[x] || 0)) - 1e-9;
};
/** Crible : 1 combat sur 3 nœuds, arrêté dès qu'il dépasse nettement le temps de l'équipe actuelle. */
const cribler = (m, cur) => {
  const k = cle(m);
  if (!crible.has(k)) crible.set(k, B.note(m, CRIBLE, { choix: cur.choix, cibles: cur.parNoeud.map((t) => MARGE * t) }));
  return crible.get(k);
};
/** Équipe complète : bénédictions de l'équipe actuelle pour la comparer, puis les siennes (`apprendre`) si elle est gardée. */
const jouer = (m, cur) => { const k = cle(m); if (!complet.has(k)) complet.set(k, B.note(m, TOUS, cur ? { n: 1, deb: 50, choix: cur.choix, cibles: cur.parNoeud.map((t) => 2 * t) } : { deb: 50 })); return complet.get(k); };
const apprendre = (e) => { if (mode === "chaos") return e; const f = B.note(e.m, TOUS, { deb: 50 }); const g = f.temps < e.temps ? f : e; complet.set(cle(e.m), g); return g; };

const departs = DEPARTS.map((d) => [X, ...d.map((x) => (B.personne(x) === B.personne(X) ? "rmc" : x))]).filter((m) => B.valide(m))
  .map((m) => jouer(m)).sort((a, b) => a.temps - b.temps);
const allies = new Map(); // allié → { t: temps au crible, r: rapport au crible de l'équipe d'où il vient }
const noterAllies = (e, ref) => { for (const y of e.m.slice(1)) { const r = e.temps / ref, x = allies.get(y); if (!x || e.temps < x.t) allies.set(y, { t: e.temps, r, m: e.m }); } };
let best = null, courte = null;
for (const dep of departs.filter((e) => mene(e.m, e.choix)).concat(departs).slice(0, 3)) {
  let cur = dep;
  for (let tour = 0; tour < 3; tour++) {
    let mieux = false;
    for (const s of [1, 2, 3]) {
      const l0 = courte || ids; // tous les alliés au premier tour, puis les meilleurs vus
      const refc = geo(CRIBLE.map((k) => cur.parNoeud[k]));
      const l = l0.filter((y) => !cur.m.includes(y)).map((y) => { const q = cur.m.slice(); q[s] = y; return q; }).filter((q) => B.valide(q)).map((q) => cribler(q, cur)).sort((a, b) => a.temps - b.temps);
      l.forEach((e) => noterAllies(e, refc));
      let pris = 0;
      for (const e of l) {
        if (pris >= FINALISTES || e.temps > refc * 1.15) break;
        if (!mene(e.m, cur.choix)) continue;
        pris++;
        const f = jouer(e.m, cur);
        if (f.temps < cur.temps * 0.985 || (!mene(cur.m, cur.choix) && mene(f.m, f.choix))) { cur = apprendre(f); mieux = true; }
      }
    }
    courte = [...allies].sort((a, b) => a[1].t - b[1].t).slice(0, COURTE).map(([y]) => y);
    if (!mieux) break;
  }
  if (mene(cur.m, cur.choix) && (!best || cur.temps < best.temps)) best = cur;
}
const top = [...complet.values()].filter((e) => mene(e.m, e.choix)).sort((a, b) => a.temps - b.temps).slice(0, 6);
// Départage puis mesure : graines neuves à chaque fois, la recherche surestime ses gagnantes.
const duel = top.slice(0, 4).map((e) => B.note(e.m, TOUS, { n: 6, deb: 200, choix: e.choix })).sort((a, b) => a.temps - b.temps);
writeFileSync(sortie, JSON.stringify({
  mode, x: X, ex: brut !== X, equipe: duel[0] ? duel[0].m : null, temps: duel[0] ? duel[0].temps : null, choix: duel[0] ? duel[0].choix : null, parts: duel[0] ? parts.get(cle(duel[0].m)) : null,
  autres: duel.slice(1).map((e) => ({ m: e.m, temps: e.temps })), allies: Object.fromEntries([...allies].map(([y, a]) => [y, { m: a.m, t: Math.round(a.t) }])),
  combats: B.combats, s: Math.round((Date.now() - t0) / 1000),
}));
console.log(mode, X, duel[0] ? `${duel[0].m.join(",")} ${Math.round(duel[0].temps)}` : "aucune équipe où il mène", `${B.combats} combats ${Math.round((Date.now() - t0) / 1000)} s`);
