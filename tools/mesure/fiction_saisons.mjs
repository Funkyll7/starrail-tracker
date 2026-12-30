/** Fiction pure : chaque bénédiction de chaque saison « Ferveur », sur le dernier étage, avec quatre équipes. COMPTE=… N=8 node tools/mesure/fiction_saisons.mjs [saison] ; JOURNAL=motif affiche les lignes du premier combat. */
import { readFileSync } from "node:fs";
import { lireCompte } from "./compte.mjs";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte, equipePourSim } from "../../assets/js/domain/sim/profils.js";
import { simulerMoitie, moitiesDe, journaliser, FEVER_CLES } from "../../assets/js/domain/sim/modes.js";
const D = (f) => JSON.parse(readFileSync(new URL(`../../data/modes/${f}.json`, import.meta.url)));
const c = lireCompte();
definirGlobaux(globauxDuCompte(c.personnages));
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: 1, parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
const EQUIPES = [["castorice", "rmc", "tribbie", "luocha"], ["hysilens", "kafka", "blackswan", "gallagher"], ["acheron", "jiaoqiu", "robin", "aventurine"], ["silverwolflv999", "aha", "yaoguang", "danhengpermansorterrae"]];
for (const s of D("fiction").filter((x) => x.type === "Fever" && (!process.argv[2] || String(x.id) === process.argv[2]))) {
  const p = moitiesDe("fiction", s, s.etages.at(-1), "normal")[0];
  for (const b of [{ nom: "(aucune)" }, ...s.buffsAuChoix]) {
    const buff = FEVER_CLES[b.nom] || "rien";
    const l = EQUIPES.map((e) => {
      const { team } = equipePourSim(e, c.personnages), j = [];
      if (process.env.JOURNAL) journaliser(j);
      const r = simulerMoitie(team, "fiction", { ...p.niv, fever: { ...p.niv.fever, buff } }, p.moitie, DATA, Number(process.env.N || 8), 1);
      journaliser(null);
      if (process.env.JOURNAL) console.log(j[0].filter((x) => new RegExp(process.env.JOURNAL).test(x)).slice(0, 30).map((x) => x.slice(0, 160)).join("\n"));
      return `${e[0]} ${r.points.med} (${r.ko ?? 0} KO, ${r.cycles.med} c.)`;
    });
    console.log(s.id, p.niv.fever.regle, b.nom, "|", l.join(" | "));
  }
}
