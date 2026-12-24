// Journal d'un combat : node tools/mesure/journal.mjs <mode> <saison> <niveau : id, étage ou rang -1> <moitié 0..2> '["perso",…]' [facteur] ; Arbitrage : donner l'id du niveau (le dernier, -1, est le Roi) ; GREP=motif MAX=lignes DIFF=stellaire
import { readFileSync } from "node:fs";
import { lireCompte, R } from "./compte.mjs";
if (process.env.SANS_NIKADOR) globalThis.SANS_NIKADOR = 1;
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { globauxDuCompte, equipePourSim } from "../../assets/js/domain/sim/profils.js";
import { moitiesDe, simulerMoitie, journaliser } from "../../assets/js/domain/sim/modes.js";
const [mode, sid, nid, mi, eq, f = "1"] = process.argv.slice(2);
const D = (x) => JSON.parse(readFileSync(`${R}data/modes/${x}.json`));
const c = lireCompte();
definirGlobaux(globauxDuCompte(c.personnages));
const DATA = { ennemis: D("ennemis"), capacites: D("capacites"), calage: { facteurDegats: Number(f), parMode: {} }, corruption: D("corruption"), boss: D("boss"), ia: D("ia") };
const s = D(mode).find((x) => String(x.id) === sid);
const l = s.etages || s.niveaux;
const niv = l.find((x) => String(x.id ?? x.etage) === nid) || l.find((x) => String(x.etage) === nid) || l.at(Number(nid));
const parts = moitiesDe(mode, s, niv, process.env.DIFF || "stellaire");
const p = parts[Number(mi)] || parts[0];
const { team } = equipePourSim(JSON.parse(eq), c.personnages);
const jouer = (niv, buffOmbre) => simulerMoitie(team, mode, niv, p.moitie, DATA, Number(process.env.N || 1), Number(process.env.GRAINE || 1), buffOmbre);
// 1er passage : quelle bénédiction est retenue ? 2e passage : la rejouer seule, sinon le journal montrerait la première essayée.
const niv0 = process.env.BUFF && mode === "fiction" ? { ...p.niv, fever: { buff: process.env.BUFF } } : p.niv;
const choix = jouer(niv0, mode === "ombre" ? process.env.BUFF : undefined);
const niv1 = { ...niv0, ...(choix.feverBuff ? { fever: { ...niv0.fever, buff: choix.feverBuff } } : {}), ...(choix.buffRoi ? { roiChoisi: choix.buffRoi } : {}) };
const j = []; journaliser(j);
const r = jouer(niv1, choix.buffOmbre || (mode === "ombre" ? process.env.BUFF : undefined));
console.log("bénédiction :", choix.buffOmbre || choix.feverBuff || choix.buffRoi || process.env.BUFF || "aucune au choix");
const g = process.env.GREP ? new RegExp(process.env.GREP) : null;
console.log(j[0].filter((x) => !g || g.test(x)).slice(0, Number(process.env.MAX || 150)).map((x) => x.replace(/ \| bulle.*?\| rob +\S+/, "")).join("\n"));
console.log("victoire", r.victoire, "cycles", r.cycles && r.cycles.med, "progrès", r.progres && r.progres.med);
