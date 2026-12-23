import { lireCompte } from "./compte.mjs";
import { readFileSync } from "node:fs";
const R = new URL("../../", import.meta.url).pathname;
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
definirGlobaux(globauxDuCompte(lireCompte().personnages));
import { simulerMoitie, moitiesDe } from "../../assets/js/domain/sim/modes.js";
import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const D = (f) => JSON.parse(readFileSync(R + "data/modes/" + f + ".json"));
const c = lireCompte();
const S = D("ombre"); const saison = S.find((x) => x.id === 3022);
const runs = [[0, ["aha", "silverwolflv999", "yaoguang", "danhengpermansorterrae"], "3752"], [1, ["castorice", "rmc", "tribbie", "luocha"], "2849/2745"], [1, ["castorice", "sunday", "rmc", "luocha"], "2368"]];
for (const F of process.argv[2].split(",").map(Number)) {
  const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: F, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
  const out = runs.map(([i, m, reel]) => {
    const niv = saison.etages.find((e) => e.etage === 4); const p = moitiesDe("ombre", saison, niv, "normal")[i];
    const { team } = equipePourSim(m, c.personnages);
    const r = simulerMoitie(team, "ombre", p.niv, p.moitie, DATA, 200, 1);
    return `n${i + 1} ${m[0]} réel ${reel} sim ${JSON.stringify(r.points)} ${r.buffOmbre}`;
  });
  console.log("F", F, "|", out.join(" | "));
}
