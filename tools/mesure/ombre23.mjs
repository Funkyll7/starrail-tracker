// Ombre apocalyptique 3023, étage 4 : node tools/mesure/ombre23.mjs <nœud 0|1|2|3> [N] ; LOG=équipe affiche un journal.
import { lireCompte } from "./compte.mjs";
import { readFileSync } from "node:fs";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte, equipePourSim } from "../../assets/js/domain/sim/profils.js";
import { simulerMoitie, moitiesDe, journaliser } from "../../assets/js/domain/sim/modes.js";
const R = new URL("../../", import.meta.url).pathname;
const D = (f) => JSON.parse(readFileSync(R + "data/modes/" + f + ".json"));
const c = lireCompte();
definirGlobaux(globauxDuCompte(c.personnages));
const o = D("ombre").find((x) => String(x.id) === "3023");
const nd = Number(process.argv[2] || 1); // 3 = nœud supplémentaire (Super idole)
const p = nd === 3 ? moitiesDe("ombre", o, o.etages.find((x) => x.etage === 99), "normal")[0] : moitiesDe("ombre", o, o.etages.find((x) => x.etage === 4), "normal")[nd];
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 1, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
const N = Number(process.argv[3] || 40);
const eq = process.env.LOG ? [process.env.LOG.split(",")] : [["aha", "silverwolflv999", "yaoguang", "danhengpermansorterrae"], ["hysilens", "kafka", "ruanmei", "danhengpermansorterrae"], ["castorice", "rmc", "tribbie", "luocha"], ["acheron", "jiaoqiu", "robin", "luocha"], ["phainon", "sunday", "cerydra", "danhengpermansorterrae"]];
const j = [];
if (process.env.LOG) journaliser(j);
for (const m of eq) {
  const { team } = equipePourSim(m, c.personnages);
  const r = simulerMoitie(team, "ombre", p.niv, p.moitie, DATA, process.env.LOG ? 1 : N, 1);
  const { log, ...x } = r;
  console.log(m[0], JSON.stringify(x).slice(0, 420));
}
if (process.env.LOG) console.log(j[0].join("\n"));
