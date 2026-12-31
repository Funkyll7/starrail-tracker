/**
 * combats.mjs — terrain de la tier list : les combats de chaque version du jeu, et la note d'une équipe.
 *
 * Note : le TEMPS (valeur d'action) qu'il faut à l'équipe pour finir le combat ; plus c'est court, mieux c'est. C'est la même échelle dans les quatre modes :
 *   combat gagné            → AV de la victoire (Fiction pure : AV à laquelle les 40 000 points sont atteints) ;
 *   combat pas fini         → temps prolongé au même rythme (limite / part des PV retirés, ou limite × 40 000 / points).
 * Une équipe se note par la moyenne géométrique sur tous les combats : un seul boss très défavorable ne décide pas de tout.
 */
import { compteReference, D } from "./reference.mjs";
import { definirGlobaux } from "../../assets/js/domain/sim/battle.js";
import { moitiesDe, evaluerEquipe } from "../../assets/js/domain/sim/modes.js";
import { globauxDuCompte } from "../../assets/js/domain/sim/profils.js";
import { personneDe } from "../../assets/js/domain/groupes.js";

/**
 * Versions du jeu classées : dans chaque mode, la saison en cours et la précédente (dernier étage, difficulté normale), avec les personnages sortis.
 * Deux saisons : dans la version en cours, les sept éléments sont chacun la faiblesse d'au moins un combat de Chaos, d'Ombre et d'Arbitrage.
 * Les versions passées sont prises au milieu de leur durée ; les personnages y ont leurs règles d'aujourd'hui.
 * Sorties et dates : notes de version officielles (hsr.hoyoverse.com) et `dates` des fichiers de saison.
 */
const SORTIES = { "4.8": ["ellen", "astrayao"], "4.7": ["aion"], "4.6": ["perle"] };
const apres = (...v) => v.flatMap((x) => SORTIES[x]);
export const VERSIONS = {
  "4.8-1": { nom: "4.8, première moitié", chaos: [1036, 1037], fiction: [2027, 2028], ombre: [3022, 3023], arbitrage: [11, 12], absents: [] },
  "4.7": { nom: "4.7", chaos: [1035, 1036], fiction: [2027, 2028], ombre: [3021, 3022], arbitrage: [10, 11], absents: apres("4.8") },
  "4.6": { nom: "4.6", chaos: [1034, 1035], fiction: [2026, 2027], ombre: [3020, 3021], arbitrage: [9, 10], absents: apres("4.8", "4.7") },
  "4.5": { nom: "4.5", chaos: [1033, 1034], fiction: [2024, 2025], ombre: [3019, 3020], arbitrage: [8, 9], absents: apres("4.8", "4.7", "4.6") },
};
/** Version calculée : variable d'environnement VERSION, sinon la plus récente. */
export const VERSION = process.env.VERSION || Object.keys(VERSIONS)[0];
const ETAGE = { chaos: 12, fiction: 4, ombre: 4 };
const M = (f) => D("modes/" + f);
export const DATA = { ennemis: M("ennemis"), capacites: M("capacites"), calage: M("calage"), corruption: M("corruption"), boss: M("boss"), ia: M("ia") };
export const POINTS_MAX = 40000;

export const MODES = ["chaos", "fiction", "ombre", "arbitrage"];
export function terrain(mode) {
  return VERSIONS[VERSION][mode].flatMap((id) => {
    const s = M(mode).find((x) => x.id === id);
    if (mode === "arbitrage") return s.niveaux.flatMap((n) => moitiesDe(mode, s, n).map((p) => ({ ...p, faible: n.faiblesses, nom: `${s.nom || id} · ${n.nom}` }))); // 3 Cavaliers et le Roi
    return moitiesDe(mode, s, s.etages.find((x) => x.etage === ETAGE[mode])).map((p, i) => ({ ...p, faible: p.moitie.faiblesses, nom: `${s.nom || id} · ${i + 1}` }));
  });
}

export function temps(mode, x, limite) {
  const fin = x.coupe ? x.av : limite;
  if (mode === "fiction") return x.p >= POINTS_MAX ? x.av : (fin * POINTS_MAX) / Math.max(800, x.p);
  return x.v ? x.av : Math.min(8 * limite, fin / Math.max(0.03, Math.min(0.99, x.pr)));
}
export const moy = (l) => l.reduce((a, b) => a + b, 0) / l.length;
export const geo = (l) => Math.exp(moy(l.map(Math.log)));

/** Compte de référence, sans les personnages pas encore sortis dans la version calculée. */
export const roster = (options) => Object.fromEntries(Object.entries(compteReference(options)).filter(([x]) => !VERSIONS[VERSION].absents.includes(x)));

export class Banc {
  constructor(mode, options) {
    this.mode = mode;
    this.P = roster(options);
    this.noeuds = terrain(mode);
    this.args = { mode, personnages: this.P, DATA, parties: this.noeuds };
    this.combats = 0;
  }
  personne(id) { return personneDe(this.P[id]); }
  valide(m) { return new Set(m.map((x) => this.personne(x))).size === m.length; }
  /** `n` combats sur le nœud k → { t: [temps], l, choix }. `cible` : temps au-delà duquel le combat peut s'arrêter. */
  jouer(m, k, { deb = 0, n = 1, choix = null, cible = Infinity } = {}) {
    definirGlobaux(globauxDuCompte(Object.fromEntries(m.map((x) => [x, this.P[x]])))); // effets de compte (Cocon lunaire…) : seulement avec leur perso dans l'équipe
    this.combats += n;
    const f = this.mode === "fiction", r = evaluerEquipe(this.args, { k, membres: m, deb, n, choix, coupe: !Number.isFinite(cible) || (f && !(this.lim && this.lim[k])) ? Infinity : f ? Math.min(POINTS_MAX, (this.lim[k] * POINTS_MAX) / cible) : cible });
    (this.lim ||= [])[k] = r.limite;
    return { t: r.l.map((x) => temps(this.mode, x, r.limite)), l: r.l, choix: r.choix };
  }
  /** Première équipe : apprend la limite et la meilleure bénédiction de chaque nœud. */
  note(m, noeuds = this.noeuds.map((_, k) => k), o = {}) {
    const d = noeuds.map((k) => this.jouer(m, k, { ...o, choix: o.choix ? o.choix[k] : null, cible: o.cibles ? o.cibles[k] : Infinity }));
    return { m: m.slice(), temps: geo(d.flatMap((x) => x.t)), parNoeud: d.map((x) => geo(x.t)), choix: Object.fromEntries(noeuds.map((k, i) => [k, d[i].choix])), d };
  }
  /** Part des DGT de chaque membre (mesure du moteur), sur les nœuds donnés. */
  parts(m, noeuds, choix) {
    globalThis.SOURCES = {};
    this.note(m, noeuds, { choix });
    const s = {};
    for (const [k, v] of Object.entries(globalThis.SOURCES)) { const q = k.split(" | ")[0]; s[q] = (s[q] || 0) + v.d; }
    globalThis.SOURCES = null;
    const tot = Object.values(s).reduce((a, b) => a + b, 0) || 1;
    return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v / tot]));
  }
}
