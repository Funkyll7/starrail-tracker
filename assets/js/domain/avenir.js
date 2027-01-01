/**
 * avenir.js — quel personnage améliore le plus le compte du joueur ? (page « Pulls »)
 *
 * On rejoue le compte sans puis avec chaque personnage qu'il n'a pas, sur les mêmes combats (dernier étage de chaque mode).
 *   1. `explorer` a déjà joué des centaines d'équipes du compte : ce sont ses équipes « sans ».
 *      `preparer` règle ensuite la meilleure équipe de chacun de ses 12 meilleurs attaquants.
 *   2. `trier` : le personnage prend tour à tour chaque place des meilleures équipes et de l'équipe de chaque attaquant, et joue dans les équipes de référence.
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
/**
 * Temps d'une équipe, combat par combat. Une équipe qui tombe recommence jusqu'à réussir : son temps complet (au même rythme) est multiplié par les essais
 * que ses combats prédisent (jamais réussi : 2 essais perdus par combat joué, 8 au plus). Un essai perdu compte comme un combat plein : compté au temps écoulé avant
 * la chute, une équipe qui ne gagne jamais serait d'autant plus pénalisée qu'elle survit longtemps. À rythme égal, tomber n'est jamais mieux que survivre.
 */
export function tempsEquipe(mode, l, limite) {
  const tombe = (x) => mode !== "fiction" && !x.v && !x.coupe && x.av < limite - 1, chutes = l.filter(tombe).length;
  const essais = 1 + chutes / (l.length - chutes + Math.max(0.5, l.length / 8)); // entre 1 et 9, quel que soit le nombre de combats joués
  return l.map((x) => essais * (tombe(x) ? Math.min(8 * limite, x.av / Math.max(0.03, Math.min(0.99, x.pr))) : tempsCombat(mode, x, limite)));
}
/** Résultat d'une équipe tel que le joueur le lit, moyenne de ses combats : points (Fiction, Ombre) ou cycles, et part des victoires. */
export const resultat = (mode, l) => ({ r: moyenne(l.map((x) => (mode === "fiction" || mode === "ombre" ? x.p : x.c))), v: moyenne(l.map((x) => x.v)) });
/** Note d'une équipe : logarithme du temps, moyen sur ses combats (moins = mieux). */
const noter = (mode, e) => moyenne(tempsEquipe(mode, e.l, e.limite).map(Math.log));
/** Écart (logarithme du temps) au-delà duquel une équipe n'est plus réglée. */
const LOIN = Math.log(1.6);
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

  cle(k, m) { return cleDe(k, m); }
  valide(m) { return new Set(m.map(this.personne)).size === 4; }

  /** Ajoute et joue une fois les équipes nouvelles de X. */
  async essayer(X, liste) {
    const l = X === null ? this.sans : this.avec.get(X) || this.avec.set(X, []).get(X), vus = new Set(l.map((e) => cleDe(e.k, e.membres))), neuves = [];
    for (const { k, membres, choix } of liste) {
      const c = cleDe(k, membres);
      if (vus.has(c) || (X !== null && !membres.includes(X)) || !this.valide(membres)) continue;
      vus.add(c);
      neuves.push({ k, membres: membres.slice().sort(), choix: choix || null, l: [] });
    }
    // Une équipe deux fois plus lente que la meilleure du nœud ne servira pas : elle s'arrête là.
    if (this.mode !== "fiction") this.coupe ||= this.tetes.map((t) => Math.exp(t[0].t) * 2);
    await this.completer(neuves, 1, this.coupe);
    l.push(...neuves);
    return l;
  }

  /**
   * Avant tout essai : les `combien` meilleurs attaquants du compte, chacun avec sa meilleure équipe réglée membre par membre. Sans cela,
   * n'importe quel nouveau paraîtrait aider un attaquant que la recherche a laissé dans une équipe de fortune.
   */
  async preparer(attaquants, { combien = 12, remplacants = 7 } = {}) {
    const mieux = (a, k) => this.tetes[k].find((e) => e.membres.includes(a)), note = (a) => Math.min(...this.tetes.map((_, k) => (mieux(a, k) || { t: Infinity }).t - this.tetes[k][0].t));
    this.attaquants = attaquants.filter((a) => note(a) < Infinity).sort((a, b) => note(a) - note(b)).slice(0, combien);
    const liste = [];
    for (let k = 0; k < this.nb; k++) {
      const bons = [...new Set(this.tetes[k].flatMap((e) => e.membres))].slice(0, remplacants);
      for (const a of this.attaquants) { const e = mieux(a, k); if (e) for (const y of e.membres) if (y !== a) for (const z of bons) if (!e.membres.includes(z)) liste.push({ k, membres: e.membres.map((w) => (w === y ? z : w)), choix: e.choix }); }
    }
    await this.essayer(null, liste);
    const flou = new Set();
    for (let k = 0; k < this.nb; k++) for (const a of this.attaquants) for (const e of this.sans.filter((x) => x.k === k && x.membres.includes(a)).sort((x, y) => x.t - y.t).slice(0, 3)) if (e.l.length < 4) flou.add(e);
    for (const m of [1, 2, 3]) await this.completer([...flou].filter((e) => 4 - e.l.length === m), m);
    // La meilleure équipe de chaque attaquant sert de référence à `aide` : 8 combats au moins, sinon une équipe qui tombe souvent passait devant par chance et tout nouveau semblait l'aider.
    for (let i = 0; i < 20; i++) {
      const court = new Set(this.tetes.flatMap((_, k) => this.attaquants.map((a) => this.sans.filter((e) => e.k === k && e.membres.includes(a)).sort((x, y) => x.t - y.t)[0])).filter((e) => e && e.l.length < 8));
      if (!court.size) break;
      for (const m of new Set([...court].map((e) => 8 - e.l.length))) await this.completer([...court].filter((e) => 8 - e.l.length === m), m);
    }
    this.tetes = this.tetes.map((_, k) => this.sans.filter((e) => e.k === k).sort((a, b) => a.t - b.t));
  }

  /** Meilleure répartition, rejouée jusqu'à ce que ses équipes aient toutes `n` combats : une équipe chanceuse sur peu de combats ne reste pas en tête. */
  async sure(l, n = 16) {
    for (let i = 0; i < 20; i++) {
      const r = repartir(l, this.nb, this.personne), t = (r || []).filter((e) => e.l.length < n);
      if (!t.length) return r;
      for (const e of t) await this.completer([e], n - e.l.length);
    }
    return repartir(l.filter((e) => e.l.length >= n), this.nb, this.personne);
  }

  /** Premier tri : X à chaque place des meilleures équipes de chaque nœud, plus les équipes de référence `refs` ([[id × 4]…]). */
  async trier(X, { refs = [], equipes = 3, attaquants = this.attaquants || [] } = {}) {
    const liste = [];
    for (let k = 0; k < this.nb; k++) {
      const choix = this.tetes[k][0].choix;
      for (const e of this.choisir(this.tetes[k], k, equipes, variees)) for (let i = 0; i < 4; i++) { const m = e.membres.slice(); m[i] = X; liste.push({ k, membres: m, choix: e.choix }); }
      // Chaque attaquant du compte : X prend chaque autre place de sa meilleure équipe.
      for (const a of attaquants) { const e = this.tetes[k].find((y) => y.membres.includes(a)); if (e) for (const y of e.membres) if (y !== a) liste.push({ k, membres: e.membres.map((w) => (w === y ? X : w)), choix: e.choix }); }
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
  async approfondir(X, { noyaux = 2, remplacants = 7 } = {}) {
    const liste = [];
    for (let k = 0; k < this.nb; k++) {
      // Encore 60 % plus lent que la meilleure équipe après le tri : aucun changement d'un membre ne l'a rattrapé (99 cas mesurés : au mieux 15 % de temps gagné).
      if (Math.min(...this.avec.get(X).filter((e) => e.k === k).map((e) => e.t)) - this.tetes[k][0].t > LOIN) continue;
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
    const cle = (e) => this.cle(e.k, e.membres), PAS = 4, t = []; // par petits paquets : tous les cœurs travaillent
    for (const e of new Map(eqs.map((x) => [cle(x), x])).values()) for (let i = (this.neufs.get(cle(e)) || []).length; i < n; i += PAS) t.push({ e, i });
    const r = await this.jouer(t.map(({ e, i }) => ({ k: e.k, membres: e.membres, deb: deb + i, n: PAS, choix: e.choix, coupe: Infinity })));
    this.combats += t.length * PAS;
    t.forEach(({ e }, i) => this.neufs.set(cle(e), [...(this.neufs.get(cle(e)) || []), ...r[i].l]));
    const limites = this.limites ||= []; t.forEach(({ e }, i) => { limites[e.k] = r[i].limite; });
    return eqs.map((e) => tempsEquipe(this.mode, this.neufs.get(cle(e)).slice(0, n), limites[e.k]).map(Math.log));
  }

  /** Part des dégâts de son équipe que X fait lui-même, dans sa meilleure équipe de chaque nœud. */
  async part(X) {
    const t = this.tetes.map((_, k) => this.avec.get(X).filter((e) => e.k === k).sort((a, b) => a.t - b.t)[0]).filter(Boolean);
    const r = await this.jouer(t.map((e) => ({ k: e.k, membres: e.membres, deb: 5000, n: 1, choix: e.choix, coupe: Infinity, part: X })));
    this.combats += t.length;
    return r.length ? moyenne(r.map((x) => x.part || 0)) : 0;
  }

  /** Gain mesuré, sur 16 combats, puis jusqu'à 64 tant que l'erreur type dépasse 2 % : { g, et, noeuds: [{ avant, apres, g, x }] } ; `g` : part du temps en moins (0,1 = 10 % plus rapide), `et` : erreur type. */
  async gain(X, { n = 16 } = {}) {
    const s = this.surs(this.sans, 4), a = await this.sure(s.length ? s : this.sans), b = await this.sure([...s, ...this.surs(this.avec.get(X), 4)]);
    if (!a || !b) return null;
    const mesurer = async (n) => {
      const A = await this.finale(a, n), B = await this.finale(b, n);
      const d = Array.from({ length: n }, (_, i) => moyenne(A.map((x, k) => x[i] - B[k][i]))), m = moyenne(d);
      const et = Math.sqrt(d.reduce((q, y) => q + (y - m) ** 2, 0) / (n - 1) / n), part = (y) => 1 - Math.exp(-y), lu = (e) => resultat(this.mode, this.neufs.get(this.cle(e.k, e.membres)).slice(0, n));
      if (et > 0.02 && n < 64) return mesurer(n * 2);
      return { g: part(m), et, noeuds: a.map((e, k) => ({ avant: e.membres, apres: b[k].membres, tAvant: Math.exp(moyenne(A[k])), tApres: Math.exp(moyenne(B[k])), rAvant: lu(e), rApres: lu(b[k]) })) };
    };
    return mesurer(n);
  }

  /**
   * Attaquants du compte que X améliore : sa meilleure équipe avec X contre sa meilleure sans, sur le même nœud (celui où il jouerait avec X : là où il est le plus près de la meilleure équipe du compte),
   * rejouées sur les mêmes combats neufs. Rend [[attaquant, part du temps en moins, attaquants de cette équipe]…], les gains nets seulement.
   */
  async aide(X, attaquants = this.attaquants, n = 8) {
    const mieux = (l, k, a) => l.filter((e) => e.k === k && e.membres.includes(a)).sort((x, y) => x.t - y.t)[0], T = [], retard = ([s, x]) => x.t - this.tetes[s.k][0].t;
    const paires = (min) => attaquants.map((a) => [a, Array.from({ length: this.nb }, (_, k) => [mieux(this.sans, k, a), mieux(this.surs(this.avec.get(X), min), k, a)]).filter((x) => x[0] && x[1])]);
    const flou = new Set(paires(1).flatMap(([, l]) => l.flat()).filter((e) => e.l.length < 3));
    for (const m of [1, 2]) await this.completer([...flou].filter((e) => 3 - e.l.length === m), m);
    for (const [a, l] of paires(3)) {
      const x = l.sort((p, q) => retard(p) - retard(q))[0]; if (!x) continue;
      // Son équipe avec X compte d'autres attaquants du compte : X n'apporte que ce qu'elle gagne sur la meilleure équipe d'un d'entre eux.
      const s = x[1].membres.filter((y) => attaquants.includes(y)).map((y) => mieux(this.sans, x[0].k, y)).filter(Boolean).sort((p, q) => p.t - q.t)[0];
      if (x[1].t < s.t) T.push([a, [s, x[1]]]);
    }
    const r = await this.finale(T.flatMap((x) => x[1]), n);
    return T.map(([a], i) => { const d = r[2 * i].map((x, q) => x - r[2 * i + 1][q]), m = moyenne(d), et = Math.sqrt(d.reduce((s, y) => s + (y - m) ** 2, 0) / (n - 1) / n); return [a, m > 1.5 * et ? 1 - Math.exp(-m) : 0, T[i][1][1].membres.filter((y) => attaquants.includes(y))]; })
      .filter((x) => x[1] >= 0.03).sort((x, y) => y[1] - x[1]);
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

/** Équipes distinctes que ce personnage améliore, d'après `aide` (la plus aidée d'abord) : deux attaquants de la même équipe ne comptent qu'une fois. Rend [[part, attaquants de l'équipe]…]. */
export function equipesAidees(aide) {
  const pris = new Set(), l = [];
  for (const [a, v, eq = [a]] of aide) if (![a, ...eq].some((x) => pris.has(x))) { [a, ...eq].forEach((x) => pris.add(x)); l.push([v, eq]); }
  return l;
}

/** Clé d'un calcul : le mode pour la saison en cours, « mode+1 » pour la suivante, etc. */
export const cleSaison = (mode, apres) => (apres ? `${mode}+${apres}` : mode);
/** Valeur d'un personnage dans les saisons passées : sa part d'autres battus (0 à 1), moyenne des tier lists. La plus récente joue déjà la saison en cours : elle ne compte que s'il n'y en a pas d'autre. */
export function valeurPassee({ versions = [], rangs = {} } = {}, gameId) {
  const r = rangs[gameId] || {}, l = versions.filter((v) => r[v.id]).map((v) => r[v.id][1]);
  return l.length ? moyenne(l.length > 1 && r[versions[0].id] ? l.slice(1) : l) : null;
}
/**
 * La tier list compte comme les trois saisons passées qu'elle remplace. Sur 16 comptes passés (tools/mesure/pulls-tier.mjs), accord avec l'année suivante : 0,63 avec la saison
 * en cours, la suivante et la tier list, contre 0,58 pour quatre saisons rejouées (écart non prouvé) et 0,48 pour la saison en cours seule. Sous RIEN, un personnage n'y rapporte rien à un compte.
 */
const PASSEES = 3, RIEN = 0.35, FLOU = 0.03; // FLOU : écart moyen d'un personnage entre deux tier lists de suite
/**
 * Ce qu'un personnage apporte sur une saison : temps gagné par le compte (0 si l'incertitude des combats l'emporte), plus le gain de chaque équipe distincte améliorée.
 * Aider une équipe, c'est la renforcer, pas faire ses dégâts à sa place : ce gain compte pour la part des dégâts faite par les autres (1 − `part`). Aucun rôle n'est regardé.
 * Sur 8 comptes de contrôle, l'écart entre les rôles baisse d'un tiers et l'accord avec l'année suivante monte (tools/mesure/pulls-duree.mjs).
 */
const apport = (d) => (d.g < Math.max(0.005, 1.5 * d.et) ? 0 : d.g) + (1 - (d.part || 0)) * equipesAidees(d.aide).reduce((s, [v]) => s + v, 0);

/**
 * Bilan pour chaque personnage : [{ id, note, g, modes: { mode: gain }, saisons: { clé: apport }, aide, aidees: [[part, attaquants]…], place }], le meilleur d'abord.
 * `note` : c'est elle qui classe, sans regarder le rôle. Elle réunit l'apport moyen sur les saisons calculées (`mesure`) et `passe`, ce que `valeurs` ({ id: valeurPassee }) annonce pour les saisons passées.
 * Rien n'est compté deux fois : `passe` ne fait que répartir autrement les points mesurés, sa moyenne est la leur. Personnage sans valeur (bêta) : la moyenne. `g`, `modes`, `aide` et `aidees` : saisons en cours seulement.
 * Calcul en cours : les saisons finies pour tous les `priorites`, et les personnages joués à chacune.
 * Même place : d'une saison à l'autre, l'écart avec le premier de la place change trop pour les départager. Coupure au plus grand écart de points.
 */
export function classer(parMode, ids, priorites = ids, valeurs = {}) {
  const cles = Object.keys(parMode).filter((m) => priorites.every((x) => parMode[m][x]));
  const l = ids.filter((x) => cles.length && cles.every((m) => parMode[m][x])).map((id) => {
    const jour = cles.filter((m) => !/[+-]\d+$/.test(m)), d = jour.map((m) => parMode[m][id]), aide = new Map();
    for (const x of d) for (const y of x.aide) if (!((aide.get(y[0]) || [])[1] >= y[1])) aide.set(y[0], y);
    const aides = [...aide.values()].sort((a, b) => b[1] - a[1]), saisons = Object.fromEntries(cles.map((m) => [m, apport(parMode[m][id])]));
    const g = d.length ? moyenne(d.map((x) => Math.max(0, x.g))) : 0, et = d.length ? Math.sqrt(d.reduce((s, x) => s + x.et ** 2, 0)) / d.length : 0;
    return { id, mesure: moyenne(Object.values(saisons)), g: g < Math.max(0.005, 1.5 * et) ? 0 : g, et, modes: Object.fromEntries(jour.map((m, i) => [m, d[i]])), saisons, aide: aides, aidees: equipesAidees(aides) };
  });
  const connus = l.map((x) => valeurs[x.id]).filter((v) => v != null).map((v) => Math.max(0, v - RIEN)), neutre = connus.length ? moyenne(connus) : 1;
  const force = (x) => (valeurs[x.id] == null ? neutre : Math.max(0, valeurs[x.id] - RIEN)), base = l.filter((x) => priorites.includes(x.id)), de = base.length ? base : l;
  const echelle = l.length ? moyenne(de.map((x) => x.mesure)) / (moyenne(de.map(force)) || 1) : 0, n = cles.length, p = connus.length ? PASSEES * new Set(cles.map((m) => m.split("+")[0])).size : 0;
  for (const x of l) { x.passe = echelle * force(x); x.note = (n * x.mesure + p * x.passe) / (n + p); }
  l.sort((a, b) => b.note - a.note || b.g - a.g);
  const flou = (a, b) => {
    const e = cles.map((m) => a.saisons[m] - b.saisons[m]), m = moyenne(e); // l'incertitude vient des combats, qui ne font qu'une part de la note
    return (p * echelle * FLOU + 1.5 * n * Math.max(Math.hypot(a.et, b.et), n > 2 ? Math.sqrt(e.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1) / n) : 0)) / (n + p);
  };
  // Une place s'arrête au premier trop loin du meilleur de la place ; la coupure se fait au plus grand écart de points, sinon deux personnages à 11 points avaient des places différentes.
  for (let i = 0, j; i < l.length; i = j) {
    for (j = i + 1; j < l.length && (l[j].note > 0) === (l[i].note > 0) && l[i].note - l[j].note <= flou(l[i], l[j]);) j++;
    if (j < l.length && l[j].note > 0) { const trou = (k) => l[k - 1].note - l[k].note; for (let k = j - 1, m = j; k > i; k--) if (trou(k) > trou(m)) j = m = k; }
    for (let k = i; k < j; k++) l[k].place = i + 1;
  }
  return l;
}
