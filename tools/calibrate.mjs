/**
 * calibrate.mjs — recale l'ensemble du boss (H, K) sur les runs réelles,
 * en simulant COMME LE SITE (stats et sets du compte).
 *
 * Lancer : node tools/calibrate.mjs   (≈ 1 min)
 * Affiche les meilleurs facteurs ; reporter l'ensemble retenu dans
 * data/boss/as-4.7-noeud2.json (calage.ensemble), puis node tools/test_sim.mjs.
 *
 * Erreur = écarts au carré sur la médiane et la fin de phase 1 des runs
 * « typiques » (les runs marquées `chanceuse` ne servent qu'au contrôle :
 * un record est un tirage favorable, pas la médiane).
 */
import { readFileSync } from "node:fs";
import { simulateEnsemble } from "../assets/js/domain/sim/battle.js";
import { equipePourSim } from "../assets/js/domain/sim/profils.js";

const boss = JSON.parse(readFileSync(new URL("../data/boss/as-4.7-noeud2.json", import.meta.url)));
const compte = JSON.parse(readFileSync(new URL("../data/compte.json", import.meta.url)));
const base = boss.calage.ensembleOrigine || boss.calage.ensemble;
const runs = boss.runsReelles.filter((r) => !r.chanceuse);

const res = [];
for (const fh of [1.0, 1.1, 1.2, 1.25, 1.3, 1.35, 1.4, 1.5, 1.6]) {
  for (const fk of [0.75, 1.0, 1.25]) {
    const ens = base.map((P) => ({ ...P, H: P.H * fh, K: P.K * fk }));
    let err = 0;
    const detail = [];
    for (const r of runs) {
      const { team } = equipePourSim(r.equipe, compte.personnages);
      const s = simulateEnsemble(team, r.buff, ens, 80, 1000);
      err += (s.med - r.av) ** 2;
      if (r.p1) err += (s.p1 - r.p1) ** 2;
      detail.push(`${r.buff} méd ${s.med.toFixed(0)} (réel ${r.av}) P1 ${s.p1.toFixed(0)}${r.p1 ? ` (réel ${r.p1})` : ""}`);
    }
    res.push({ err: Math.sqrt(err), fh, fk, detail });
  }
}
res.sort((a, b) => a.err - b.err);
for (const r of res.slice(0, 6)) console.log(`err ${r.err.toFixed(0).padStart(4)}  H×${r.fh}  K×${r.fk}  | ${r.detail.join(" | ")}`);
