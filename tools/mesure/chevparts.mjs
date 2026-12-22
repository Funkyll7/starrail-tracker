import { lireCompte } from "./compte.mjs";
globalThis.SANS_DOT_SPLIT = !!process.env.SANS_DOT_SPLIT; globalThis.CIBLE_BOSS = !!process.env.CIBLE_BOSS;
globalThis.SANS_EC = false;
import { readFileSync } from "node:fs";
import { moitiesDe, simulerMoitie, journaliser } from "../../assets/js/domain/sim/modes.js";
import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const R = new URL("../../", import.meta.url).pathname;
const D = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`));
const calage = D("calage");
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage, ia: D("ia"), corruption: D("corruption"), boss: D("boss") };
const compte = lireCompte();
const S = D("ombre"); const s = S.find((x) => x.id === 3022);
const nivs = s.etages.filter((e) => e.etage !== 99); const niv = nivs[nivs.length - 1];
const parts = moitiesDe("ombre", s, niv, "stellaire");
const ids = JSON.parse(process.argv[2]);
const F = Number(process.argv[3] || 1);
calage.parMode.ombre = F;
const { team } = equipePourSim(ids, compte.personnages);
// Dégâts par source entre T0 et T1 : directs sur le Chevalier, partagés par les statues (80 %), subis par les statues.
// Bénédiction forcée (BUFF, défaut « genie ») : sinon simulerMoitie joue les trois et les relevés s'additionnent.
globalThis.SOURCES = {}; globalThis.SUIVI = [];
const N = Number(process.env.N || 1);
const r = simulerMoitie(team, "ombre", parts[2].niv, parts[2].moitie, DATA, N, 7 + 2 * 101, process.env.BUFF || "genie");
const T0 = Number(process.env.T0 || 0), T1 = Number(process.env.T1 || 160);
const A = {}, tot = [0, 0, 0];
for (const [t, qui, genre, , cible, d, , part] of SUIVI) {
  if (t < T0 || t >= T1) continue;
  const l = (A[`${qui} ${genre}`] ||= [0, 0, 0, 0]);
  const boss = cible.startsWith("Chevalier");
  l[3] += 1;
  const v = [boss ? d : 0, part, boss ? 0 : d - part];
  v.forEach((x, i) => { l[i] += x; tot[i] += x; });
}
const k = (x) => String(Math.round(x / N / 1000)).padStart(8);
console.log("source (milliers)".padEnd(24), "  direct  partagé  statues   coups");
for (const [n, l] of Object.entries(A).sort((a, b) => b[1][0] + b[1][1] - a[1][0] - a[1][1])) console.log(n.padEnd(24), k(l[0]), k(l[1]), k(l[2]), String(Math.round(l[3] / N)).padStart(7));
console.log("total".padEnd(24), ...tot.map(k), "| pts", r.points.med, "av", Math.round(r.av.moy));
