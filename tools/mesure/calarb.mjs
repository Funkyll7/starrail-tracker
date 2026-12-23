import { lireCompte } from "./compte.mjs";
globalThis.CIBLE_BOSS = !!process.env.CIBLE_BOSS;
globalThis.SANS_DOT_SPLIT = !!process.env.SANS_DOT_SPLIT;
globalThis.ARM_SPLIT = !!process.env.ARM_SPLIT;
globalThis.SANS_EC = !!process.env.SANS_EC;
import { readFileSync } from "node:fs";
import { moitiesDe, simulerMoitie } from "../../assets/js/domain/sim/modes.js";
import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const R = new URL("../../", import.meta.url).pathname;
const D = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`));
const calage = D("calage");
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage, ia: D("ia"), corruption: D("corruption"), boss: D("boss") };
const compte = lireCompte();
const mode = process.argv[2] || "arbitrage";
const S = D(mode); const s = S.find((x) => x.id === Number(process.argv[3] || 11));
const equipes = JSON.parse(process.argv[4]);
const facteurs = (process.argv[5] || "3").split(",").map(Number);
const diff = process.argv[6] || "normal";
let parts;
if (mode === "arbitrage") parts = s.niveaux.filter((n) => !n.boss).flatMap((n) => moitiesDe(mode, s, n, "normal"));
else { const nivs = s.etages.filter((e) => e.etage !== 99); const niv = nivs[nivs.length - 1]; parts = moitiesDe(mode, s, niv, diff); }
for (const f of facteurs) {
  calage.parMode[mode] = f;
  const out = [];
  parts.forEach((p, k) => {
    if (!equipes[k]) return;
    const { team } = equipePourSim(equipes[k], compte.personnages);
    const r = simulerMoitie(team, mode, p.niv, p.moitie, DATA, Number(process.env.N || 200), 7 + k * 101);
    out.push(`${k + 1}: v${Math.round(r.victoire * 100)}% c${r.cycles.p10}-${r.cycles.med}-${r.cycles.p90} prog${r.progres ? Math.round(r.progres.med*100) : "?"}% p${Math.round(r.points.med)} ko${r.ko}`);
  });
  console.log(`F=${f}`, out.join(" | "));
}
