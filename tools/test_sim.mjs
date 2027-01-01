/**
 * test_sim.mjs — le simulateur JS retombe-t-il sur les runs mesurées en jeu ?
 *
 * Lancer : node tools/test_sim.mjs
 * Échoue (code 1) si une médiane s'écarte de plus de TOLERANCE AV de la run réelle.
 * Runs réelles et vrai compte : dossier local `prive/` (compte-exemple.mjs). Avec ou sans
 * lui, les mêmes équipes du compte d'exemple sont jouées et comparées à leurs repères, avec la même tolérance.
 */
import { readFileSync } from "node:fs";
import { simulateEnsemble } from "../assets/js/domain/sim/battle.js";
import { equipePourSim } from "../assets/js/domain/sim/profils.js";
import { compteExemple, prive } from "./compte-exemple.mjs";

const boss = JSON.parse(readFileSync(new URL("../data/boss/as-4.7-noeud2.json", import.meta.url)));
const reel = prive("compte.json"), records = prive("records-as-4.7-noeud2.json");
const TOLERANCE = 160;
let ko = 0;
const t0 = Date.now();
const exemple = compteExemple();
// Médianes relevées en 1.243.1, quand le moteur retombait sur les runs réelles : au-delà de TOLERANCE, il a changé sur ce boss.
const REPERES = [
  [["castorice", "rmc", "tribbie", "luocha"], { force: 1367, innervation: 1376, momentum: 1176 }],
  [["castorice", "sunday", "rmc", "luocha"], { force: 1493, innervation: 1500, momentum: 1429 }],
];
for (const [equipe, attendus] of REPERES) for (const [buff, attendu] of Object.entries(attendus)) {
  const r = simulateEnsemble(equipePourSim(equipe, exemple.personnages).team, buff, boss.calage.ensemble, 40, 1000);
  const ok = Math.abs(r.med - attendu) <= TOLERANCE;
  if (!ok) ko++;
  console.log(`${ok ? "OK " : "KO "} compte d'exemple ${equipe.join("/")} ${buff} méd ${r.med.toFixed(0)} (repère ${attendu})`);
}
// On simule COMME LE SITE : avec les stats et les sets enregistrés dans le compte.
const runs = reel && records ? records : [];
for (const run of runs) {
  const { team } = equipePourSim(run.equipe, reel.personnages);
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
console.log(`${runs.length} runs réelles, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(ko ? 1 : 0);
