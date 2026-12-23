// Place de chaque résultat réel du joueur dans la distribution simulée (facteur donné, 1 par défaut).
// Usage : COMPTE=… N=200 node tools/mesure/distribution.mjs [facteur]
import { readFileSync } from "node:fs";
import { lireCompte } from "./compte.mjs";
import { moitiesDe, simulerMoitie } from "../../assets/js/domain/sim/modes.js";
import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const R = new URL("../../", import.meta.url).pathname;
const D = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`));
const calage = D("calage"), F = Number(process.argv[2] || 1), N = Number(process.env.N || 200);
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage, ia: D("ia"), corruption: D("corruption"), boss: D("boss") };
for (const k of Object.keys(calage.parMode)) calage.parMode[k] = F;
const compte = lireCompte();
const dernier = (mode, id) => D(mode).find((x) => Number(x.id) === id).etages.filter((e) => e.etage !== 99).slice(-1)[0];
const saison = (mode, id) => D(mode).find((x) => Number(x.id) === id);
const fic = moitiesDe("fiction", saison("fiction", 2028), dernier("fiction", 2028), "stellaire");
const cha = moitiesDe("chaos", saison("chaos", 1036), dernier("chaos", 1036), "stellaire");
const arb = saison("arbitrage", 11).niveaux.filter((n) => !n.boss).flatMap((n) => moitiesDe("arbitrage", saison("arbitrage", 11), n, "normal"));
const CAS = [
  ["Fiction Castorice", "fiction", fic[0], ["castorice", "rmc", "tribbie", "luocha"], "points", 21520, 1, "fan"],
  ["Fiction Achéron", "fiction", fic[1], ["acheron", "hysilens", "kafka", "robin"], "points", 30120, 1, "delire"],
  ["Chaos Kafka", "chaos", cha[0], ["kafka", "hysilens", "blackswan", "gallagher"], "cycles", 2, -1],
  ["Chaos Phaénon", "chaos", cha[2], ["phainon", "robin", "danhengpermansorterrae", "sunday"], "cycles", 7, -1],
  ["Cavalier II", "arbitrage", arb[1], ["kafka", "hysilens", "blackswan", "gallagher"], "cycles", 5, -1],
  ["Cavalier III", "arbitrage", arb[2], ["phainon", "robin", "danhengpermansorterrae", "sunday"], "cycles", 6, -1],
];
for (const [nom, mode, p, eq, champ, reel, sens, buff] of CAS) {
  const { team } = equipePourSim(eq, compte.personnages);
  const r = simulerMoitie(team, mode, buff ? { ...p.niv, fever: { buff } } : p.niv, p.moitie, DATA, N, 1);
  const v = r.bruts.map((x) => x[champ]).sort((a, b) => a - b);
  const atteint = v.filter((x) => sens * (x - reel) >= 0).length / v.length;
  const q = (f) => v[Math.min(v.length - 1, Math.floor(f * v.length))];
  console.log(`${nom} | réel ${reel} | sim min ${v[0]} p10 ${q(0.1)} méd ${q(0.5)} p90 ${q(0.9)} max ${v[v.length - 1]} | au moins aussi bien : ${Math.round(atteint * 1000) / 10} % des combats`);
}
