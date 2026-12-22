import { readFileSync } from "node:fs";
import { definirGlobaux } from "/home/claude/srt/assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "/home/claude/srt/assets/js/domain/sim/profils.js";
definirGlobaux(globauxDuCompte(JSON.parse(readFileSync("/home/claude/srt/data/compte.json")).personnages));
import { simulerMoitie, moitiesDe } from "/home/claude/srt/assets/js/domain/sim/modes.js";
import { equipePourSim } from "/home/claude/srt/assets/js/domain/sim/profils.js";
const D = (f) => JSON.parse(readFileSync("/home/claude/srt/data/modes/" + f + ".json"));
const c = JSON.parse(readFileSync("/home/claude/srt/data/compte.json"));
const S = D("chaos"); const saison = S.find((x) => x.id === 1036); const niv = saison.etages.find((e) => e.etage === 12);
const parts = moitiesDe("chaos", saison, niv, "stellaire");
const teams = [[["kafka", "hysilens", "blackswan", "gallagher"], 2], [["silverwolflv999", "aha", "yaoguang", "aventurine"], 3], [["phainon", "robin", "sunday", "danhengpermansorterrae"], 7]];
for (const F of process.argv[2].split(",").map(Number)) {
  const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: F, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  let tot = 0; const out = [];
  teams.forEach(([m, reel], i) => {
    const { team, manquants } = equipePourSim(m, c.personnages);
    const p = parts[i];
    const r = simulerMoitie(team, "chaos", p.niv, p.moitie, DATA, 12, 1);
    tot += r.cycles.med; out.push(`${m[0]} réel ${reel} sim ${r.cycles.med} (${r.cycles.p10}-${r.cycles.p90}) v${r.victoire.toFixed(2)}${manquants && manquants.length ? " manque " + manquants : ""}`);
  });
  console.log("F", F, "total", tot, "réel 12 |", out.join(" | "));
}
