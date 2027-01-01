/**
 * generer_guides.mjs — data/reference/guides.json → assets/js/domain/sim/guides.js
 *
 *   node tools/generer_guides.mjs
 *
 * Pour chaque perso du guide : panneau final attendu AVEC le set de reliques, le planaire et le cône
 * recommandés. Calcul :
 *   base     = perso niveau 80 + cône niveau 80 (PV / ATQ / DÉF), VIT du perso (+ VIT de base du cône) ;
 *   %        = traces mineures (toutes) + stats principales 5★ +15 + bonus de panneau des sets + stats du cône ;
 *   plats    = tête PV 705,6 ; mains ATQ 352,8 ; pieds VIT 25,03 si VIT principale ;
 *   cibles   = « Recommended Endgame Stats » du guide : une stat ciblée vaut max(calcul, cible)
 *              (les sous-stats comblent l'écart, comme le guide le suppose).
 * Guides officiels de HoYoLAB (data/reference/guides-hoyolab.json, tools/recolter_guides_hoyolab.py), clé : id du jeu : ils passent avant
 * ceux d'Icy Veins, avec les objectifs du palier « Avancé » (demande du joueur, 2026-12-26). Icy Veins ne sert plus qu'aux absents.
 * Pionniers (8001-8010) : absents de HoYoLAB. Pièces du guide du jeu (guides-jeu.js, à générer avant), objectifs de guides-objectifs.json, et
 * premier cône conseillé par le jeu que tout le monde peut avoir (4 étoiles, ou boutique d'Herta : ids 24…), superposition 1.
 * Ces panneaux (PANNEAUX_JEU) ne servent qu'à une Voie dont on n'a aucune statistique.
 * builds.js retire ensuite les bonus de sets pour essayer les autres sets sur cette base.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { compteExemple } from "./compte-exemple.mjs";
import { TRACES_JEU } from "../assets/js/domain/sim/traces-jeu.js";
import { GUIDES_JEU } from "../assets/js/domain/sim/guides-jeu.js";
import { CAVERNES, PLANAIRES, trouverCaverne, trouverPlanaire, statsConfig, configVersSets, TYPES_2P } from "../assets/js/domain/sim/sets.js";

const R = new URL("../", import.meta.url);
const lire = (f) => JSON.parse(readFileSync(new URL(f, R), "utf8"));
const guides = lire("data/reference/guides.json");
const HOYOLAB = lire("data/reference/guides-hoyolab.json");
const PALIER = "3"; // « Avancé »
const PERSOS = Object.values(lire("data/reference/persos.json").persos);
const CONES = Object.values(lire("data/reference/cones.json").cones);
const compte = compteExemple().personnages; // clés du site → persos du jeu

const ELEM = { Ice: "ice", Wind: "wind", Fire: "fire", Imaginary: "imag", Thunder: "lightning", Quantum: "quantum", Physical: "phys" };
// Stats principales 5★ niveau +15.
const MAIN = { hp_pct: 43.2, atk_pct: 43.2, def_pct: 54, cr: 32.4, cd: 64.8, ehr: 43.2, heal: 34.56, spd: 25.032, dmg: 38.88, brk: 64.8, err: 19.44 };
function cleMain(t) {
  const s = String(t || "").toLowerCase();
  if (/crit rate/.test(s)) return "cr";
  if (/crit dmg/.test(s)) return "cd";
  if (/^spd/.test(s)) return "spd";
  if (/dmg boost/.test(s)) return "dmg";
  if (/effect hit/.test(s)) return "ehr";
  if (/healing/.test(s)) return "heal";
  if (/energy/.test(s)) return "err";
  if (/break/.test(s)) return "brk";
  if (/^hp/.test(s)) return "hp_pct";
  if (/^def/.test(s)) return "def_pct";
  if (/^atk/.test(s)) return "atk_pct";
  throw new Error(`stat principale inconnue : ${t}`);
}
const CIBLE = { HP: "hp", DEF: "def", ATK: "atk", SPD: "spd", "CRIT Rate": "cr", "CRIT DMG": "cd", "Effect Hit Rate": "ehr", "Break Effect": "brk", "Energy Regeneration Rate": "err" };

/** Texte du guide → nombre visé, ou null (cf. règles de guides.json). */
export function lireCible(t) {
  const s = String(t || "");
  if (/in combat|in battle/i.test(s)) return null;
  const n = s.match(/\d+(?:\.\d+)?/g);
  if (!n) return null;
  if (/^\s*base spd\b/i.test(s) && !/or\s+\d/i.test(s)) return null;
  const tete = s.split(/\s+or\s+|\/|,/i)[0];
  const m = tete.match(/(\d+(?:\.\d+)?)\s*%?\s*[-–]\s*(\d+(?:\.\d+)?)/);
  if (m) return (Number(m[1]) + Number(m[2])) / 2;
  const u = tete.match(/\d+(?:\.\d+)?/);
  if (u) return Number(u[0]);
  // « Base SPD or 137 » : la seule valeur chiffrée.
  return Number(n[n.length - 1]);
}

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
function persoJeu(id) {
  const p = compte[id];
  const g = p && p.gameId;
  const r = (g && PERSOS.find((x) => String(x.id) === String(g))) || (p && PERSOS.find((x) => norm(x.nom) === norm(p.nom) || norm(x.nomEn) === norm(p.nom)));
  if (!r) throw new Error(`perso du jeu introuvable : ${id}`);
  return r;
}
function coneJeu(nomEn) {
  const c = CONES.filter((x) => norm(x.nomEn) === norm(nomEn));
  if (c.length !== 1) throw new Error(`cône introuvable : ${nomEn}`);
  return c[0];
}

const ajouter = (o, k, v) => { if (v) o[k] = (o[k] || 0) + v; };
const arrondi = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

function generer() {
const sortie = {};
const journal = [];
const alias = {}; // clé du site → id du jeu, pour les persos enregistrés sans id du jeu
// Tous les persos du compte d'exemple reconnus sans doute possible (un seul perso du jeu à ce nom).
for (const [id, p] of Object.entries(compte)) {
  const l = PERSOS.filter((x) => (p.gameId ? String(x.id) === String(p.gameId) : norm(x.nom) === norm(p.nom) || norm(x.nomEn) === norm(p.nom)));
  if (l.length === 1 && HOYOLAB.persos[l[0].id]) alias[id] = String(l[0].id);
}
const pionniers = Object.fromEntries(Object.entries(GUIDES_JEU).filter(([id]) => Number(id) > 8000).map(([id, g]) => {
  const c = g.cones.map((n) => CONES.find((x) => Number(x.id) === n)).find((x) => x.rarete === 4 || /^24/.test(x.id));
  return [id, { nom: `Pionnier ${id}`, reliques: [g.s4[0]], ornements: [g.s2[0]], cones: [Number(c.id)], mains: g.mains, subs: g.subs, cibles: { [PALIER]: g.cibles } }];
}));
const icy = Object.entries(guides.persos).filter(([id]) => { const n = String(persoJeu(id).id); if (HOYOLAB.persos[n]) alias[id] = n; return !HOYOLAB.persos[n]; });
for (const [id, g] of [...icy, ...Object.entries(HOYOLAB.persos), ...Object.entries(pionniers)]) {
  const officiel = HOYOLAB.persos[id] === g || pionniers[id] === g;
  const pj = officiel ? PERSOS.find((x) => String(x.id) === id) : persoJeu(id);
  const elem = ELEM[pj.element];
  const cj = officiel ? CONES.find((x) => Number(x.id) === g.cones[0]) : coneJeu(g.cone[0]);
  const S = (g.cone && g.cone[1]) || 1;
  const pct = {};
  // Traces mineures (toutes débloquées).
  for (const [k, v] of Object.entries((TRACES_JEU[String(pj.id)] || {}).mineures || {})) {
    if (k.startsWith("dmg_")) ajouter(pct, "dmg", v); // seul l'élément du perso apparaît dans ses traces
    else if (k === "ElationDamageAddedRatioBase") ajouter(pct, "elation", v < 1 ? v * 100 : v);
    else if (k === "spd") ajouter(pct, "spdPlat", v);
    else ajouter(pct, k, v);
  }
  // Stats principales.
  // Guide officiel : le premier choix de chaque pièce compte, les autres restent affichés (« cr/cd »).
  const mains = Object.fromEntries(Object.entries(g.mains).map(([slot, t]) => [slot, officiel ? t.join("/") : cleMain(t)]));
  for (const k of Object.values(mains).map((x) => x.split("/")[0])) {
    if (k === "spd") ajouter(pct, "spdPlat", MAIN.spd);
    else ajouter(pct, k, MAIN[k]);
  }
  // Sets.
  const cfg = { caverne: null, planaire: null, inconnus: [] };
  if (officiel) {
    const l = g.reliques.map((n) => CAVERNES.find((x) => Number(x.idJeu) === n));
    cfg.caverne = l.length === 1 ? { quatre: l[0].id } : { deux: l.map((x) => x.deux) };
    cfg.planaire = PLANAIRES.find((x) => Number(x.idJeu) === g.ornements[0]).id;
  } else if (g.relique.length === 1 && g.relique[0][1] >= 4) cfg.caverne = { quatre: trouverCaverne(g.relique[0][0]).id };
  else cfg.caverne = { deux: g.relique.map(([n]) => trouverCaverne(n).deux) };
  if (!officiel) cfg.planaire = trouverPlanaire(g.planaire).id;
  for (const [k, v] of Object.entries(statsConfig(cfg, elem))) ajouter(pct, k, v);
  // Stats du cône à sa superposition.
  let vitCone = 0;
  for (const [k, v] of Object.entries((cj.stats || [])[S - 1] || {})) {
    if (k === "BaseSpeed") vitCone += v;
    else if (k === "ElationDamageAddedRatioBase") ajouter(pct, "elation", v < 1 ? v * 100 : v);
    else if (k === "HealTakenRatio") continue;
    else ajouter(pct, k, v);
  }
  const b = pj.base80;
  const base = { hp: arrondi(b.hp + cj.base80.hp, 1), atk: arrondi(b.atk + cj.base80.atk, 1), def: arrondi(b.def + cj.base80.def, 1), spd: b.spd + vitCone };
  const calc = {
    hp: base.hp * (1 + (pct.hp_pct || 0) / 100) + 705.6,
    atk: base.atk * (1 + (pct.atk_pct || 0) / 100) + 352.8,
    def: base.def * (1 + (pct.def_pct || 0) / 100),
    spd: base.spd * (1 + (pct.spd_pct || 0) / 100) + (pct.spdPlat || 0),
    cr: 5 + (pct.cr || 0), cd: 50 + (pct.cd || 0), dmg: pct.dmg || 0, brk: pct.brk || 0, err: pct.err || 0,
    ehr: pct.ehr || 0, res: pct.res || 0, heal: pct.heal || 0, elation: pct.elation || 0,
  };
  const cibles = {};
  if (officiel) Object.assign(cibles, g.cibles[PALIER]);
  else for (const [t, v] of Object.entries(g.cibles || {})) {
    const k = CIBLE[t];
    if (!k) continue;
    const n = lireCible(v);
    if (n !== null) cibles[k] = n;
  }
  const stats = {};
  for (const [k, v] of Object.entries(calc)) stats[k] = arrondi(Math.max(v, cibles[k] ?? -Infinity), k === "hp" || k === "atk" || k === "def" ? 0 : 1);
  const sets = configVersSets(cfg);
  if (officiel && g.reliques.length > 1) sets.splice(0, 2, ...g.reliques.map((n) => ({ nom: CAVERNES.find((x) => Number(x.idJeu) === n).nom, n: 2 })));
  const coneFr = cj.nom;
  sortie[id] = {
    source: officiel ? { nom: "Guide officiel (HoYoLAB), palier Avancé", url: "https://act.hoyolab.com/sr/event/cultivation-tool/index.html#/tools/suggestion", consulte: HOYOLAB.consulte } : { nom: "Icy Veins", url: `https://www.icy-veins.com/honkai-star-rail/${guides.slugs?.[id] || id}-guide-best-builds`, consulte: guides.consulte },
    sets, cone: { nom: coneFr, idJeu: String(cj.id), s: S }, mains, cibles, base, stats,
    ...(officiel ? { subs: g.subs, cones: g.cones } : {}),
    ...(g.aVerifier ? { aVerifier: g.aVerifier } : {}),
  };
  journal.push(`${(officiel ? g.nom : id).padEnd(24)} ATQ ${stats.atk} PV ${stats.hp} VIT ${stats.spd} CRIT ${stats.cr}/${stats.cd}${g.aVerifier ? "  (à vérifier)" : ""}`);
}

const panneaux = {}; // seul ce que guides-jeu.js ne donne pas
for (const id of Object.keys(pionniers)) { const { stats, base, cone } = sortie[id]; panneaux[id] = { stats, base, cone }; delete sortie[id]; }

const tete = `/**
 * guides.js — build recommandé par les guides, par perso. FICHIER GÉNÉRÉ par
 * tools/generer_guides.mjs depuis data/reference/guides-hoyolab.json et guides.json : ne pas modifier à la main.
 *
 * Chaque entrée : { source: { nom, url, consulte }, sets, cone, mains, cibles, base, stats }
 *   stats  panneau final attendu AVEC les sets et le cône recommandés (comme les guides
 *          l'annoncent) ; builds.js en retire les bonus de sets pour essayer les autres.
 */
`;
writeFileSync(new URL("assets/js/domain/sim/guides.js", R), `${tete}export const GUIDES = ${JSON.stringify(sortie, null, 1)};\n/** Clé du site → clé de GUIDES (id du jeu). */\nexport const GUIDES_ALIAS = ${JSON.stringify(alias)};\n/** Pionniers : panneau complet du guide du jeu, pour une Voie jamais lue. */\nexport const PANNEAUX_JEU = ${JSON.stringify(panneaux)};\n`);
console.log(journal.join("\n"));
console.log(`${Object.keys(sortie).length} guides écrits.`);
}
void TYPES_2P;
// Lancé directement (pas importé par les tests) : on génère.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) generer();
