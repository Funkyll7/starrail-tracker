/**
 * combats.mjs — terrain de la tier list : les combats des dernières saisons de chaque mode, et la note d'une équipe.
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

/** Saisons jouées : la saison en cours au calcul et les précédentes ; difficulté normale, dernier étage. */
export const TERRAIN = {
  chaos: { saisons: [1035, 1036, 1037], etage: 12 },
  fiction: { saisons: [2026, 2027, 2028], etage: 4 },
  ombre: { saisons: [3021, 3022, 3023], etage: 4 },
  arbitrage: { saisons: [11, 12] }, // 3 Cavaliers et le Roi de chaque saison
};
const M = (f) => D("modes/" + f);
export const DATA = { ennemis: M("ennemis"), capacites: M("capacites"), calage: M("calage"), corruption: M("corruption"), boss: M("boss"), ia: M("ia") };
export const POINTS_MAX = 40000;

export function terrain(mode) {
  const T = TERRAIN[mode], L = M(mode);
  return T.saisons.flatMap((id) => {
    const s = L.find((x) => x.id === id);
    if (mode === "arbitrage") return s.niveaux.flatMap((n) => moitiesDe(mode, s, n).map((p) => ({ ...p, nom: `${s.nom || id} · ${n.nom}` })));
    const e = s.etages.find((x) => x.etage === T.etage);
    return moitiesDe(mode, s, e).map((p, i) => ({ ...p, nom: `${s.nom || id} · ${i + 1}` }));
  });
}

export function temps(mode, x, limite) {
  const fin = x.coupe ? x.av : limite;
  if (mode === "fiction") return x.p >= POINTS_MAX ? x.av : (fin * POINTS_MAX) / Math.max(800, x.p);
  return x.v ? x.av : Math.min(8 * limite, fin / Math.max(0.03, Math.min(0.99, x.pr)));
}
export const moy = (l) => l.reduce((a, b) => a + b, 0) / l.length;
export const geo = (l) => Math.exp(moy(l.map(Math.log)));

export class Banc {
  constructor(mode, options) {
    this.mode = mode;
    this.P = compteReference(options);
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
