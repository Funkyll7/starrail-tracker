/**
 * test_sim.mjs — le simulateur JS retombe-t-il sur les runs mesurées en jeu ?
 *
 * Lancer : node tools/test_sim.mjs
 * Échoue (code 1) si une médiane s'écarte de plus de TOLERANCE AV de la run réelle.
 * Les runs réelles sont dans data/boss/as-4.7-noeud2.json.
 */
import { readFileSync } from "node:fs";
import { simulateEnsemble } from "../assets/js/domain/sim/battle.js";
import { equipePourSim } from "../assets/js/domain/sim/profils.js";

const boss = JSON.parse(readFileSync(new URL("../data/boss/as-4.7-noeud2.json", import.meta.url)));
// On simule COMME LE SITE : avec les stats et les sets enregistrés dans le compte.
const compte = JSON.parse(readFileSync(new URL("../data/compte.json", import.meta.url)));
const TOLERANCE = 160;
let ko = 0;
const t0 = Date.now();
for (const run of boss.runsReelles) {
  const { team } = equipePourSim(run.equipe, compte.personnages);
  const r = simulateEnsemble(team, run.buff, boss.calage.ensemble, 80, 1000);
  const ecart = r.med - run.av;
  // Une run réelle est UN tirage : on vérifie qu'elle tombe dans la plage p10–p90
  // simulée, et que la médiane n'est pas aberrante.
  const dansPlage = run.av >= r.p10 - (run.chanceuse ? 150 : 40) && run.av <= r.p90 + 40; // record = tirage chanceux, peut sortir sous le p10
  const ok = dansPlage && Math.abs(ecart) <= TOLERANCE + (run.chanceuse ? 120 : 0);
  // Écart connu et documenté (champ « ecartConnu » de la run) : affiché, sans faire échouer le test.
  const connu = !ok && run.ecartConnu;
  if (!ok && !connu) ko++;
  console.log(
    `${ok ? "OK " : connu ? "ÉCART CONNU" : "KO "} ${run.equipe.join("/").padEnd(36)} ${run.buff.padEnd(11)} réel ${run.av} | sim méd ${r.med.toFixed(0)} p10 ${r.p10.toFixed(0)} p90 ${r.p90.toFixed(0)} P1 ${r.p1.toFixed(0)} échec ${(r.fail * 100).toFixed(0)} %`
  );
  if (connu) console.log(`    → ${run.ecartConnu}`);
}
console.log(`${boss.runsReelles.length} runs, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(ko ? 1 : 0);
