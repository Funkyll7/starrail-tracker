/**
 * avenir.js — quel personnage améliore le plus le compte du joueur ? (page « Pulls »)
 *
 * On rejoue le compte sans puis avec chaque personnage qu'il n'a pas, sur les mêmes combats (dernier étage de chaque mode).
 *   1. `explorer` a déjà joué des centaines d'équipes du compte : ce sont ses équipes « sans ».
 *   2. `trier` : le personnage prend tour à tour chaque place des meilleures équipes, et joue dans les équipes de référence.
 *   3. `approfondir` : ses meilleures équipes changent encore un membre et rejouent.
 *   4. `gain` : la meilleure répartition (aucun personnage en double) avec et sans lui, sur des combats neufs.
 * Une équipe se juge au temps (valeur d'action) qu'il lui faut pour finir, comme dans la tier list : la même échelle dans tous les modes.
 */
import { equiperReference } from "./sim/reference.js";
import { persosBeta } from "./beta.js";

const POINTS_MAX = 40000;
/** Temps pour finir le combat ; pas fini : prolongé au même rythme ; équipe tombée : le temps perdu, plus un combat entier. */
export function tempsCombat(mode, x, limite) {
  const fin = x.coupe ? x.av : limite;
  if (mode === "fiction") return x.p >= POINTS_MAX ? x.av : (fin * POINTS_MAX) / Math.max(800, x.p);
  const pr = Math.max(0.03, Math.min(0.99, x.pr));
  if (!x.v && !x.coupe && x.av < limite - 1) return Math.min(8 * limite, x.av + x.av / pr); // équipe tombée : on recommence, au même rythme
  return x.v ? x.av : Math.min(8 * limite, fin / pr);
}
const moyenne = (l) => l.reduce((a, b) => a + b, 0) / l.length;
/** Note d'une équipe : logarithme du temps, moyen sur ses combats (moins = mieux). */
const noter = (mode, e) => moyenne(e.l.map((x) => Math.log(tempsCombat(mode, x, e.limite))));
const cleDe = (k, m) => `${k}|${m.slice().sort().join()}`;

/** Meilleure répartition : une équipe par nœud, personne en double, somme des notes la plus basse. */
export function repartir(eqs, nb, personne) {
  const L = Array.from({ length: nb }, (_, k) => eqs.filter((e) => e.k === k).map((e) => ({ e, p: e.membres.map(personne) })).sort((a, b) => a.e.t - b.e.t));
  if (L.some((l) => !l.length)) return null;
  const reste = new Array(nb + 1).fill(0);
  for (let k = nb - 1; k >= 0; k--) reste[k] = reste[k + 1] + L[k][0].e.t;
  let best = Infinity, choix = null;
  const pris = new Set(), acc = [];
  const rec = (k, s) => {
    if (k === nb) { if (s < best) { best = s; choix = acc.slice(); } return; }
    for (const x of L[k]) {
      if (s + x.e.t + reste[k + 1] >= best) break;
      if (x.p.some((y) => pris.has(y))) continue;
      x.p.forEach((y) => pris.add(y)); acc.push(x.e);
      rec(k + 1, s + x.e.t);
      acc.pop(); x.p.forEach((y) => pris.delete(y));
    }
  };
  rec(0, 0);
  return choix;
}

/** Équipes de tête d'un nœud, variées : au plus `max` par paire de personnages. */
function variees(l, combien, max = 2) {
  const n = new Map(), g = [];
  for (const e of l) {
    if (g.length >= combien) break;
    const m = e.membres.slice().sort(), p = m.flatMap((a, i) => m.slice(i + 1).map((b) => `${a},${b}`));
    if (p.some((x) => (n.get(x) || 0) >= max)) continue;
    for (const x of p) n.set(x, (n.get(x) || 0) + 1);
    g.push(e);
  }
  return g;
}

/**
 * Banc d'essai d'un mode. `vus` : équipes du compte jouées par `explorer`. `jouer(taches)` : comme pour `explorer`.
 * `personne(id)` : personnage du jeu (deux Voies du Pionnier : le même).
 */
export class BancAvenir {
  constructor({ mode, nb, vus, jouer, personne }) {
    Object.assign(this, { mode, nb, jouer, personne, combats: 0 });
    this.sans = vus.filter((e) => e.l.length).map((e) => ({ k: e.k, membres: e.membres, l: e.l.slice(), choix: e.partiel ? null : e.choix, limite: e.limite }));
    this.sans.forEach((e) => { e.t = noter(mode, e); });
    this.tetes = Array.from({ length: nb }, (_, k) => this.sans.filter((e) => e.k === k).sort((a, b) => a.t - b.t));
    this.avec = new Map(); // personnage → équipes jouées avec lui
  }

  /** Joue `n` combats de plus à chaque équipe. */
  async completer(eqs, n, coupe) {
    const r = await this.jouer(eqs.map((e) => ({ k: e.k, membres: e.membres, deb: e.l.length, n, choix: e.choix, coupe: coupe ? coupe[e.k] : Infinity })));
    r.forEach((y, i) => { const e = eqs[i]; e.l.push(...y.l); e.choix = e.choix || y.choix; e.limite = y.limite; e.t = noter(this.mode, e); });
    this.combats += eqs.length * n;
  }

  /**
   * Les meilleures équipes d'un nœud : `n` de tête, et `n` qui n'emploient personne pris sur les autres nœuds. Sans ces dernières, un nœud gagné
   * par les mêmes personnages que son voisin (Fiction pure : Louve d'argent Niv. 999 partout) n'essaie rien de jouable à côté.
   */
  choisir(l, k, n, tri = (x, m) => x.slice(0, m)) {
    this.base ||= repartir(this.surs(this.sans, 4), this.nb, this.personne) || repartir(this.sans, this.nb, this.personne) || [];
    const pris = new Set(this.base.flatMap((e, j) => (j === k ? [] : e.membres.map(this.personne)))), t = l.filter((e) => e.k === k).sort((a, b) => a.t - b.t);
    return [...new Set([...tri(t, n), ...tri(t.filter((e) => !e.membres.some((x) => pris.has(this.personne(x)))), n)])];
  }

  valide(m) { return new Set(m.map(this.personne)).size === 4; }

  /** Ajoute et joue une fois les équipes nouvelles de X. */
  async essayer(X, liste) {
    const l = this.avec.get(X) || this.avec.set(X, []).get(X), vus = new Set(l.map((e) => cleDe(e.k, e.membres))), neuves = [];
    for (const { k, membres, choix } of liste) {
      const c = cleDe(k, membres);
      if (vus.has(c) || !membres.includes(X) || !this.valide(membres)) continue;
      vus.add(c);
      neuves.push({ k, membres: membres.slice().sort(), choix: choix || null, l: [] });
    }
    // Une équipe deux fois plus lente que la meilleure du nœud ne servira pas : elle s'arrête là.
    if (this.mode !== "fiction") this.coupe ||= this.tetes.map((t) => Math.exp(t[0].t) * 2);
    await this.completer(neuves, 1, this.coupe);
    l.push(...neuves);
    return l;
  }

  /** Premier tri : X à chaque place des meilleures équipes de chaque nœud, plus les équipes de référence `refs` ([[id × 4]…]). */
  async trier(X, { refs = [], equipes = 5 } = {}) {
    const liste = [];
    for (let k = 0; k < this.nb; k++) {
      const choix = this.tetes[k][0].choix;
      for (const e of this.choisir(this.tetes[k], k, equipes, variees)) for (let i = 0; i < 4; i++) { const m = e.membres.slice(); m[i] = X; liste.push({ k, membres: m, choix: e.choix }); }
      for (const m of refs) if (m.includes(X)) liste.push({ k, membres: m, choix });
    }
    await this.essayer(X, liste);
    await this.affiner(X, 4, 3);
    return this.rapide(X);
  }
  /** Rejoue les `combien` meilleures équipes de X de chaque nœud jusqu'à `n` combats. */
  async affiner(X, combien, n) {
    const l = this.avec.get(X), t = [];
    for (let k = 0; k < this.nb; k++) t.push(...this.choisir(l, k, combien).filter((e) => e.l.length < n));
    for (const m of new Set(t.map((e) => n - e.l.length))) await this.completer(t.filter((e) => n - e.l.length === m), m);
  }
  /** Équipes sûres : assez de combats pour ne pas garder un coup de chance. */
  surs(l, n) { return l.filter((e) => e.l.length >= n); }

  /** Gain estimé (part du temps en moins) avec les combats déjà joués. */
  rapide(X) {
    const s = this.surs(this.sans, 2), a = repartir(s, this.nb, this.personne), b = repartir([...s, ...this.surs(this.avec.get(X), 2)], this.nb, this.personne);
    return a && b ? moyenne(a.map((e, k) => e.t - b[k].t)) : 0;
  }

  /** Un membre changé dans les meilleures équipes de X, avec les personnages les plus utiles du compte ; puis rejouées. */
  async approfondir(X, { noyaux = 2, remplacants = 14 } = {}) {
    const liste = [];
    for (let k = 0; k < this.nb; k++) {
      const note = new Map(); // meilleure équipe de chaque personnage sur ce nœud, avec ou sans X
      for (const e of [...this.avec.get(X), ...this.tetes[k]].filter((x) => x.k === k)) for (const x of e.membres) if (x !== X && !(note.get(x) <= e.t)) note.set(x, e.t);
      const bons = [...note].sort((a, b) => a[1] - b[1]).slice(0, remplacants).map((x) => x[0]);
      for (const e of this.choisir(this.avec.get(X), k, noyaux)) for (const y of e.membres) if (y !== X) for (const z of bons) if (!e.membres.includes(z)) liste.push({ k, membres: e.membres.map((w) => (w === y ? z : w)), choix: e.choix });
    }
    await this.essayer(X, liste);
    await this.affiner(X, 6, 4);
    await this.affiner(X, 3, 8);
  }

  /** Équipes `eqs` sur des combats neufs, les mêmes pour toutes : [temps logarithmique du combat i, tous nœuds confondus]. */
  async finale(eqs, n, deb = 5000) {
    this.neufs ||= new Map();
    const cle = (e) => cleDe(e.k, e.membres), PAS = 4, t = []; // par petits paquets : tous les cœurs travaillent
    for (const e of new Map(eqs.map((x) => [cle(x), x])).values()) for (let i = (this.neufs.get(cle(e)) || []).length; i < n; i += PAS) t.push({ e, i });
    const r = await this.jouer(t.map(({ e, i }) => ({ k: e.k, membres: e.membres, deb: deb + i, n: PAS, choix: e.choix, coupe: Infinity })));
    this.combats += t.length * PAS;
    t.forEach(({ e }, i) => this.neufs.set(cle(e), [...(this.neufs.get(cle(e)) || []), ...r[i].l.map((x) => Math.log(tempsCombat(this.mode, x, r[i].limite)))]));
    return eqs.map((e) => this.neufs.get(cle(e)).slice(0, n));
  }

  /** Gain mesuré, sur 16 combats, puis jusqu'à 64 tant que l'erreur type dépasse 2 % : { g, et, noeuds: [{ avant, apres, g, x }] } ; `g` : part du temps en moins (0,1 = 10 % plus rapide), `et` : erreur type. */
  async gain(X, { n = 16 } = {}) {
    const s = this.surs(this.sans, 4), a = repartir(s.length ? s : this.sans, this.nb, this.personne), b = repartir([...s, ...this.surs(this.avec.get(X), 4)], this.nb, this.personne);
    if (!a || !b) return null;
    const mesurer = async (n) => {
      const A = await this.finale(a, n), B = await this.finale(b, n);
      const d = Array.from({ length: n }, (_, i) => moyenne(A.map((x, k) => x[i] - B[k][i]))), m = moyenne(d);
      const et = Math.sqrt(d.reduce((q, y) => q + (y - m) ** 2, 0) / (n - 1) / n), part = (y) => 1 - Math.exp(-y);
      if (et > 0.02 && n < 64) return mesurer(n * 2);
      return { g: part(m), et, noeuds: a.map((e, k) => ({ avant: e.membres, apres: b[k].membres, tAvant: Math.exp(moyenne(A[k])), tApres: Math.exp(moyenne(B[k])) })) };
    };
    return mesurer(n);
  }

  /** Attaquants du compte que X aide : pour chacun, sa meilleure équipe avec X contre sa meilleure sans, sur le même nœud. */
  aide(X, attaquants) {
    const out = [];
    for (const a of attaquants) {
      const d = [];
      for (let k = 0; k < this.nb; k++) {
        const f = (l) => l.filter((e) => e.k === k && e.membres.includes(a)).reduce((q, e) => Math.min(q, e.t), Infinity), s = f(this.sans), v = f(this.surs(this.avec.get(X), 2));
        if (Number.isFinite(s)) d.push(Number.isFinite(v) ? Math.max(0, 1 - Math.exp(v - s)) : 0);
      }
      if (d.length) out.push([a, Math.max(...d)]);
    }
    return out.filter((x) => x[1] > 0.03).sort((x, y) => y[1] - x[1]);
  }
}

/**
 * Améliorations de sous-stats utiles que le joueur a d'habitude sur un personnage équipé (médiane) : un personnage qu'il n'a pas reçoit des reliques
 * aussi bonnes que les siennes, pas des reliques parfaites. `subsDe(perso)` : sous-stats conseillées par son guide.
 */
export const ROLLS_DEFAUT = 20;
export function rollsDuCompte(personnages, subsDe) {
  const l = Object.values(personnages).filter((p) => (p.reliques || []).length === 6).map((p) => {
    const bonnes = new Set(subsDe(p));
    return p.reliques.flatMap((r) => r.subs || []).reduce((n, x) => n + (bonnes.has(x.k) ? x.n || 1 : 0), 0);
  }).sort((a, b) => a - b);
  return l.length < 4 ? ROLLS_DEFAUT : Math.max(8, Math.min(34, l[Math.floor(l.length / 2)]));
}

/** Personnages de la bêta à calculer, avec un guide tiré de leur fiche. Le Pionnier est donné à tout le monde : rien à choisir. */
const BETA = new Map(persosBeta().filter((p) => Number(p.gameId) < 8000).map((p) => [p.gameId, p]));
const GUIDES_BETA = Object.fromEntries([...BETA].map(([g, p]) => [g, { cones: [21063], mains: p.mains, subs: p.sous, sets: p.sets }]));
/** Gain provisoire : kit de la bêta. */
export const provisoire = (id) => [...BETA.values()].some((p) => p.id === id);
/** Tous les personnages, équipés selon la règle de la page (cône facile à avoir) ; `persos` et `cones` : données du jeu, bêta comprise. */
export function equiperAvenir(persos, cones, options) {
  return Object.fromEntries(Object.values(equiperReference(persos, cones, { cone: "accessible", guides: GUIDES_BETA, ...options })).map((p) => {
    const b = BETA.get(p.gameId);
    return b ? [b.id, { ...b, stats: p.stats, base: p.base, cone: p.cone, rolls: p.rolls }] : [p.id, p];
  }));
}

/**
 * Bilan des modes calculés pour chaque personnage : [{ id, g, et, modes: { mode: gain }, aide: [[attaquant, part]…], place }], le meilleur d'abord.
 * Calcul en cours : seuls les modes finis comptent ; aucun fini, les personnages déjà faits dans le premier.
 * Un personnage qui n'entre dans aucune meilleure équipe, ou dont le gain se perd dans l'incertitude, vaut 0. Même place : l'écart est plus petit que l'incertitude des combats.
 */
export function classer(parMode, ids) {
  const tous = Object.keys(parMode), finis = tous.filter((m) => ids.every((x) => parMode[m][x]));
  const modes = finis.length ? finis : tous.slice(0, 1), l = ids.filter((x) => finis.length || (modes[0] && parMode[modes[0]][x])).map((id) => {
    const d = modes.map((m) => parMode[m][id]).filter(Boolean), aide = new Map();
    for (const x of d) for (const [a, v] of x.aide) if (!(aide.get(a) >= v)) aide.set(a, v);
    return {
      id, g: d.length ? Math.max(0, moyenne(d.map((x) => Math.max(0, x.g)))) : 0, et: d.length ? Math.sqrt(d.reduce((s, x) => s + x.et ** 2, 0)) / d.length : 0,
      modes: Object.fromEntries(modes.filter((m) => parMode[m][id]).map((m) => [m, parMode[m][id]])), aide: [...aide].sort((a, b) => b[1] - a[1]),
    };
  }).map((x) => (x.g < Math.max(0.005, 1.5 * x.et) ? { ...x, g: 0 } : x)).sort((a, b) => b.g - a.g || b.aide.length - a.aide.length);
  let tete = null;
  l.forEach((x, i) => {
    if (!tete || (tete.g > 0) !== (x.g > 0) || tete.g - x.g > 1.5 * Math.hypot(tete.et, x.et)) { tete = x; x.place = i + 1; } else x.place = tete.place;
  });
  return l;
}
