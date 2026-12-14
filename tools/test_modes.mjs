/**
 * test_modes.mjs — les modes de fin de jeu sur les vrais niveaux : chaque mode se simule,
 * la recherche rend des équipes sans perso en double, la difficulté Stellaire ajoute le nœud.
 */
import { readFileSync } from "node:fs";
import { meilleuresEquipes, moitiesDe, simulerMoitie } from "../assets/js/domain/sim/modes.js";
const R = new URL("..", import.meta.url).pathname;
const D = (f) => JSON.parse(readFileSync(`${R}data/modes/${f}.json`));
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: D("calage"), ia: D("ia") };
const compte = JSON.parse(readFileSync(`${R}data/compte.json`));
let ko = 0;
const verif = (ok, msg) => { console.log(`${ok ? "ok " : "KO "} ${msg}`); if (!ok) ko += 1; };
const team = [{ kit: "kafka", st: {} }, { kit: "blackswan", st: {} }, { kit: "ruanmei", st: {} }, { kit: "luocha", st: {} }];
for (const mode of ["chaos", "fiction", "ombre", "arbitrage"]) {
  const S = D(mode);
  const s = S[S.length - 1];
  const nivs = s.etages || s.niveaux;
  const niv = nivs.filter((x) => x.etage !== 99).slice(-1)[0];
  const parts = moitiesDe(mode, s, niv, "normal");
  const r = simulerMoitie(team, mode, parts[0].niv, parts[0].moitie, DATA, 2, 1);
  verif(Number.isFinite(r.cycles.med) && Number.isFinite(r.points.med), `${mode} : une moitié se simule (${r.cycles.med} cycles, ${r.points.med} points)`);
  const st = moitiesDe(mode, s, niv, "stellaire");
  verif(st.length >= parts.length, `${mode} : Stellaire ≥ Normale (${parts.length} → ${st.length})`);
  const m = meilleuresEquipes({ mode, saison: s, niv, personnages: compte.personnages, DATA, budget: 12, nFinal: 2 });
  const tous = m.equipes.flatMap((e) => e.membres);
  verif(m.equipes.length === parts.length && new Set(tous).size === tous.length, `${mode} : ${m.equipes.length} équipe(s) distincte(s)`);
}
const salle = D("chaos").find((x) => x.id === 100);
verif(salle && salle.etages.length === 15, "Salle de l'oubli : 15 niveaux de Belobog");
verif(D("chaos").find((x) => x.id === 900).etages.length >= 6, "Salle de l'oubli : niveaux du Xianzhou");
if (ko) process.exit(1);
