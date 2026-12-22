import { afficherSources } from "./sources.mjs";
import { lireCompte } from "./compte.mjs";
globalThis.KBUF=process.env.KBUF;
import { readFileSync } from "node:fs";
const R = new URL("../../", import.meta.url).pathname;
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
definirGlobaux(globauxDuCompte(lireCompte().personnages));
import { simulerMoitie, moitiesDe } from "../../assets/js/domain/sim/modes.js";
import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const D = (f) => JSON.parse(readFileSync(R + "data/modes/" + f + ".json"));
const c = lireCompte();
const S = D("fiction"); const saison = S.find((x) => x.id === 2028); const niv = saison.etages.find((e) => e.etage === 4);
globalThis.KPV = Number(process.env.KPV ?? 1);
const parts = moitiesDe("fiction", saison, niv, "stellaire");
if (process.env.SANSVI) for (const p of parts) delete p.moitie.vaguesInfo;
const teams = [[["castorice", "rmc", "tribbie", "luocha"], "fan", 21520], [["acheron", "hysilens", "kafka", "robin"], "delire", 30120], [["silverwolflv999", "aha", "yaoguang", "danhengpermansorterrae"], "delire", 40000]];
for (const F of process.argv[2].split(",").map(Number)) {
  const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: F, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  let tot = 0; const out = [];
  teams.forEach(([m, buff, reel], i) => {
    if (process.env.SOURCES) globalThis.SOURCES = {};
    const { team, manquants } = equipePourSim(m, c.personnages);
    const p = parts[i];
    const r = simulerMoitie(team, "fiction", { ...p.niv, fever: { buff } }, p.moitie, DATA, Number(process.env.N||12), 1);
    afficherSources(Number(process.env.N||12));
    tot += r.points.med; out.push(`${m[0]} réel ${reel} sim ${r.points.med} (${r.points.p10}-${r.points.p90}) cyc${r.cycles.med} vict${Math.round(r.victoire*100)}% prog${Math.round(r.progres.med*100)}%`);
  });
  console.log("F", F, "total", tot, "réel 91640 |", out.join(" | "));
}
