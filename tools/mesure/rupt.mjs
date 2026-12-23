import { lireCompte } from "./compte.mjs";
import { readFileSync } from "node:fs";
import { moitiesDe, simulerMoitie, journaliser } from "../../assets/js/domain/sim/modes.js";
import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const R = new URL("../../", import.meta.url).pathname, D = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`));
const calage = D("calage"); calage.parMode.ombre = 1;
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage, ia: D("ia"), corruption: D("corruption"), boss: D("boss") };
const s = D("ombre").find((x) => Number(x.id) === 3022), nivs = s.etages.filter((e) => e.etage !== 99);
const p = moitiesDe("ombre", s, nivs[nivs.length - 1], "stellaire")[2];
const { team } = equipePourSim(["hysilens","kafka","ruanmei","danhengpermansorterrae"], lireCompte().personnages);
const L = [];
for (let g = 1; g <= Number(process.env.N || 40); g++) {
  const j = []; journaliser(j); const r = simulerMoitie(team, "ombre", p.niv, p.moitie, DATA, 1, g * 97, process.env.BUFF || "genie"); journaliser(null);
  const l = j[0] || [], t = (re) => { const x = l.find((y) => re.test(y)); return x ? parseFloat(x) : null; };
  L.push([t(/Rupture : Chevalier/), t(/invoqu.*Le Bouclier/), Math.round(r.av.moy)]);
}
L.sort((a, b) => a[0] - b[0]); console.log(L.map((x) => x.join("/")).join("  "));
const m = (f) => { const v = L.filter(f).map((x) => x[2]); return v.length ? `${v.length} combats, AV moyenne ${Math.round(v.reduce((a, b) => a + b, 0) / v.length)}` : "0"; };
console.log("Rupture avant Bouclier :", m((x) => x[0] < x[1]), "| après :", m((x) => x[0] >= x[1]));
