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
import { prive } from "./compte-exemple.mjs";

const boss = JSON.parse(readFileSync(new URL("../data/boss/as-4.7-noeud2.json", import.meta.url)));
const compte = prive("compte.json"), records = prive("records-as-4.7-noeud2.json"); // vrais compte et runs, hors du dépôt
if (!compte || !records) process.exit(1);
const base = boss.calage.ensembleOrigine || boss.calage.ensemble;
const runs = records.filter((r) => !r.chanceuse);

const res = [];
const FH = (process.env.FH || "1.0,1.2,1.4,1.6,1.8,2.0,2.2,2.5").split(",").map(Number);
const FK = (process.env.FK || "0.5,0.75,1,1.5,2").split(",").map(Number);
for (const fh of FH) {
  for (const fk of FK) {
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
const chanceux = records.filter((r) => r.chanceuse);
for (const r of res.slice(0, 6)) {
  const ens = base.map((P) => ({ ...P, H: P.H * r.fh, K: P.K * r.fk }));
  const ctl = chanceux.map((c) => {
    const s = simulateEnsemble(equipePourSim(c.equipe, compte.personnages).team, c.buff, ens, 80, 1000);
    return `record ${c.av} dans [${s.p10.toFixed(0)}–${s.p90.toFixed(0)}]`;
  });
  r.detail.push(...ctl);
}
for (const r of res.slice(0, 6)) console.log(`err ${r.err.toFixed(0).padStart(4)}  H×${r.fh}  K×${r.fk}  | ${r.detail.join(" | ")}`);
