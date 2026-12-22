import { lireCompte } from "./compte.mjs";
import { readFileSync } from "node:fs";
import { moitiesDe, simulerMoitie } from "../../assets/js/domain/sim/modes.js";
import { equipePourSim } from "../../assets/js/domain/sim/profils.js";
const R = new URL("../../", import.meta.url).pathname; const D = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`));
const calage = D("calage"); const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage, ia: D("ia"), corruption: D("corruption"), boss: D("boss") };
const compte = lireCompte();
const s = D("arbitrage").find((x) => x.id === 11); const roi = s.niveaux.find((n) => n.boss);
const p = moitiesDe("arbitrage", s, roi, "normal")[0];
for (const f of (process.env.FS||"1,2.5").split(",").map(Number)) { calage.parMode.arbitrage = f; const { team } = equipePourSim(["silverwolflv999", "aha", "yaoguang", "danhengpermansorterrae"], compte.personnages);
  const r = simulerMoitie(team, "arbitrage", p.niv, p.moitie, DATA, 8, 7); console.log("roi F=" + f, Math.round(r.victoire * 100) + "%", r.cycles.med, "ko" + r.ko); }
