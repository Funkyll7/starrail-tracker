/**
 * exploration.js — recherche des équipes d'un étage entier, tous nœuds ensemble (1.183.0).
 *
 * Avant, chaque nœud cherchait seul (montée de colline sur UN combat par voisin, arrêt au chronomètre), puis on répartissait : le résultat dépendait
 * de la machine et de la chance. Ici :
 *   1. des équipes de départ (celles du compte, les plus jouées, chaque DPS avec les meilleurs soutiens) sont jouées une fois ;
 *   2. un modèle apprend ce que vaut chaque perso et chaque paire de persos sur chaque nœud, à partir de TOUS les combats joués ;
 *   3. la répartition complète (un perso ne sert qu'une fois) est cherchée sur ce modèle, et seules les équipes prometteuses sont jouées ;
 *   4. les équipes des meilleures répartitions sont rejouées de plus en plus de fois, jusqu'à ce que la tête soit sûre.
 * Graines, tailles de lot et nombre de combats sont fixes : même compte, même étage → mêmes équipes, quelle que soit la machine (sauf si le temps
 * maximal est atteint avant la fin).
 */

const COUT_KO = 200; // comme KO_PENALITE_AV (modes.js)

/** Générateur pseudo-aléatoire à graine (mulberry32). */
export function alea(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Valeur d'UN combat, sur une même échelle pour tous les modes (0 à ~2 000) :
 *   points / 40 (Fiction) ou / 4 (Ombre) ; sinon 1 000 + AV épargnée quand c'est gagné, la part des PV retirés quand c'est perdu.
 * Un combat arrêté par la coupure est prolongé au même rythme (AV / avancée) : une équipe lente reste comparable.
 */
export function valeurCombat(mode, x, limite) {
  if (mode === "fiction") return Math.min(40000, x.coupe ? (x.p * limite) / Math.max(1, x.av) : x.p) / 40 + (x.p >= 40000 ? 8 * Math.max(0, 1 - x.av / limite) : 0);
  if (mode === "ombre") {
    const t = x.coupe ? x.av / Math.max(0.02, x.pr) : 0;
    return (x.coupe ? (t < limite ? 4000 - t : 2000 * (limite / t)) : x.p) / 4; // 1 000 points par phase, puis l'AV restante
  }
  if (x.v) return 1000 + (limite - x.av) * 0.5 - COUT_KO * 0.5 * (x.ko || 0);
  if (x.coupe) {
    const t = x.av / Math.max(0.02, x.pr);
    if (t < limite) return 1000 + (limite - t) * 0.35 - COUT_KO * 0.5 * (x.ko || 0); // une projection vaut moins qu'une victoire jouée jusqu'au bout
    return 1000 * Math.min(1, limite / t);
  }
  return 700 * x.pr;
}

/** Modèle d'un nœud : valeur = moyenne + persos + paires, ajusté par descente de coordonnées régularisée. */
export class Modele {
  constructor(n) {
    this.n = n;
    this.mu = 0;
    this.solo = new Float64Array(n);
    this.duo = new Float64Array(n * n);
    this.ecart = 200;
    this.base = null; // modèle commun aux nœuds : ce nœud n'apprend que son écart avec lui
  }

  predire(m) {
    const { n, solo, duo, base } = this;
    let v = this.mu + (base ? base.predire(m) : 0);
    for (let i = 0; i < 4; i++) {
      v += solo[m[i]];
      for (let j = i + 1; j < 4; j++) v += duo[m[i] < m[j] ? m[i] * n + m[j] : m[j] * n + m[i]];
    }
    return v;
  }

  /** Synergies apprises d'avance (data/modes/synergies.json) : { solo: { perso: valeur }, duo: { "a,b": valeur } }. */
  charger(acquis, rang) {
    for (const x in acquis.solo) if (rang.has(x)) this.solo[rang.get(x)] = acquis.solo[x];
    for (const c in acquis.duo) {
      const [a, b] = c.split(",").map((x) => rang.get(x));
      if (a !== undefined && b !== undefined) this.duo[Math.min(a, b) * this.n + Math.max(a, b)] = acquis.duo[c];
    }
    return this;
  }

  /** @param cible valeur à apprendre pour une équipe jouée ; @param dur force du rappel vers 0 (le nœud s'écarte peu du modèle commun). */
  ajuster(eqs, cible = (e) => e.moy, dur = 1) {
    if (!eqs.length) return;
    const { n } = this;
    const y = eqs.map(cible);
    const traits = eqs.map((e) => {
      const f = [];
      for (let i = 0; i < 4; i++) {
        f.push(e.m[i]);
        for (let j = i + 1; j < 4; j++) f.push(n + Math.min(e.m[i], e.m[j]) * n + Math.max(e.m[i], e.m[j]));
      }
      return f;
    });
    const poids = eqs.map((e) => Math.min(3, e.n));
    let sp = 0, sv = 0;
    eqs.forEach((e, i) => { sp += poids[i]; sv += poids[i] * y[i]; });
    this.mu = sv / sp;
    const th = new Float64Array(n + n * n);
    th.set(this.solo, 0);
    th.set(this.duo, n);
    const par = new Map();
    traits.forEach((f, i) => { for (const k of f) { let l = par.get(k); if (!l) par.set(k, l = []); l.push(i); } });
    const res = eqs.map((e, i) => y[i] - this.mu - traits[i].reduce((t, k) => t + th[k], 0));
    for (let tour = 0; tour < 12; tour++) for (const [k, l] of par) {
      let g = 0, h = (k < n ? 1 : 2.5) * dur;
      for (const i of l) { g += poids[i] * (res[i] + th[k]); h += poids[i]; }
      const v = g / h, d = v - th[k];
      if (d) { th[k] = v; for (const i of l) res[i] -= d; }
    }
    this.solo.set(th.subarray(0, n));
    this.duo.set(th.subarray(n));
    this.ecart = Math.max(20, Math.sqrt(res.reduce((t, r) => t + r * r, 0) / res.length));
  }
}

/**
 * @param o.ids      persos disponibles
 * @param o.personne id → personnage du jeu (deux Voies du Pionnier : le même) ; sans lui, tous différents
 * @param o.nb       nombre de nœuds
 * @param o.fixes    par nœud, persos imposés par le joueur [[id…]…] : toutes les équipes jouées du nœud les contiennent
 * @param o.departs  par nœud, équipes de départ [[id × 4]…] (dans l'ordre de priorité)
 * @param o.jouer    async (taches [{ k, membres, deb, n, choix, coupe }]) → [{ choix, limite, l: [{ v, p, c, ko, av, pr, coupe }] }]
 * @param o.connus   équipes déjà jouées par une autre recherche du même étage (son champ `vus`) : reprises telles quelles
 * @param o.score    ([{ l }…], une entrée par nœud) → nombre à maximiser pour l'étage (étoiles d'abord)
 */
export async function explorer(o) {
  const { ids, nb, departs, jouer, mode, essais = 1500, lot = 48, fin = Infinity, graine = 1, surMieux = () => {} } = o;
  const N = ids.length;
  const rang = new Map(ids.map((x, i) => [x, i]));
  // Voies d'un même personnage (Pionnier, March 7th) : `qui[i]` est le premier de son groupe. Jamais deux ensemble dans l'étage.
  const nomDe = ids.map((x) => (o.personne ? o.personne(x) : x)), qui = nomDe.map((x) => nomDe.indexOf(x));
  const fixes = o.fixes && o.fixes.some((l) => l.length) ? o.fixes.map((l) => l.map((x) => rang.get(x))) : null;
  const pour = new Map(fixes ? fixes.flatMap((l, k) => l.map((x) => [qui[x], k])) : []); // personnage imposé → son nœud
  const possible = (k, m) => {
    for (let i = 1; i < 4; i++) for (let j = 0; j < i; j++) if (qui[m[i]] === qui[m[j]]) return false;
    return !fixes || (fixes[k].every((x) => m.includes(x)) && m.every((x) => (pour.get(qui[x]) ?? k) === k));
  };
  const hasard = alea(graine * 7919 + 17);
  const vus = Array.from({ length: nb }, () => new Map()); // clé → équipe jouée
  const modeles = Array.from({ length: nb }, () => new Modele(N));
  const commun = new Modele(N);
  // Point de départ : les synergies apprises d'avance sur ce mode ; la recherche n'apprend que ce qui en diffère (builds du compte, ennemis du nœud).
  const acquis = o.acquis ? new Modele(N).charger(o.acquis, rang) : null;
  const socle = (m) => (acquis ? acquis.predire(m) : 0);
  if (nb > 1) { commun.base = acquis; for (const m of modeles) m.base = commun; } else modeles[0].base = acquis;
  const plafond = new Array(nb).fill(Infinity);
  const cleDe = (m) => { const t = m.slice().sort((a, b) => a - b); return ((t[0] * N + t[1]) * N + t[2]) * N + t[3]; };
  // Une équipe arrêtée par une limite devenue trop sévère depuis est à rejouer : elle compte comme jamais vue.
  const pasVue = (k, m) => {
    if (!possible(k, m)) return false; // jamais à jouer
    const e = vus[k].get(cleDe(m));
    return !e || (e.l.every((x) => x.coupe) && (mode === "fiction" ? e.borne > coupe[k] * 1.15 : e.borne * 1.15 < coupe[k]));
  };
  const ordre = (k) => [...vus[k].values()].sort((a, b) => b.moy - a.moy);
  /** Têtes variées d'un nœud : au plus `max` équipes par paire de persos, pour affiner plusieurs noyaux et pas seulement le premier. */
  const variees = (k, max, combien) => {
    const compte = new Map(), g = [];
    for (const e of ordre(k)) {
      if (g.length >= combien) break;
      const p = [];
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) p.push(Math.min(e.m[i], e.m[j]) * N + Math.max(e.m[i], e.m[j]));
      if (p.some((x) => (compte.get(x) || 0) >= max)) continue;
      for (const x of p) compte.set(x, (compte.get(x) || 0) + 1);
      g.push(e);
    }
    return g;
  };
  const temps = () => Date.now() < fin;
  let joues = 0, sel = 1, tetes = [];

  // Coupure par nœud : au-delà, une équipe est bien trop lente (ou marque bien trop peu) pour servir. Les plus fortes d'un nœud partagent souvent
  // les mêmes persos, qui ne jouent qu'une fois : la limite se règle donc sur la meilleure équipe du nœud SANS aucun perso de l'équipe de tête de
  // chaque nœud. Tant qu'il n'y en a pas, rien n'est coupé.
  const coupe = new Array(nb).fill(Infinity);
  const finie = (e) => e.l.some((x) => (mode === "fiction" ? !x.coupe : x.v));
  const duree = (e) => { const l = e.l.filter((x) => x.v); return l.reduce((s, x) => s + x.av, 0) / l.length; };
  const majCoupes = () => {
    const listes = vus.map((_, k) => ordre(k).filter(finie));
    for (let k = 0; k < nb; k++) {
      const refs = [listes[k][0]];
      for (const l of listes) refs.push(l[0] && listes[k].find((e) => !e.m.some((x) => l[0].m.some((y) => qui[x] === qui[y]))));
      if (refs.some((e) => !e)) coupe[k] = Infinity;
      else coupe[k] = mode === "fiction" ? Math.min(...refs.map((e) => e.moy)) * 40 : Math.max(...refs.map(duree)) * 1.3 + 120; // Fiction : score visé, voir evaluerEquipe
    }
  };

  // Bénédiction au choix : la première série les essaie toutes ; ensuite, une équipe nouvelle ne joue que celle que ses persos prennent
  // presque toujours. Les trois sont comparées de nouveau quand l'équipe entre dans les meilleures répartitions.
  const votes = Array.from({ length: nb }, () => new Map());
  const choixProbable = (k, m) => {
    const V = votes[k];
    if (!V.size) return null;
    let total = 0, best = null, bv = 0;
    const somme = new Map();
    for (const [c, l] of V) { let s = 0; for (const x of m) s += l[x]; somme.set(c, s); total += s; }
    for (const [c, s] of somme) if (s > bv) { bv = s; best = c; }
    return total >= 12 && bv >= 0.6 * total ? best : null;
  };

  const lancer = async (taches) => {
    const t = taches.map(({ k, m: m0, n = 1, pleine, borne }) => {
      const m = m0.slice().sort((a, b) => a - b); // toujours le même ordre : la place dans l'équipe change les cibles des ennemis, donc les combats
      const e = vus[k].get(cleDe(m));
      const neuf = !e || pasVue(k, m) || (pleine && (e.partiel || e.l.some((x) => x.coupe))); // un combat coupé (ou une seule bénédiction essayée) est rejoué en entier
      const seul = !e && !pleine ? choixProbable(k, m) : null;
      return { k, m, neuf, deb: neuf ? 0 : e.l.length, n: neuf && e ? Math.max(n, e.l.length) : n, seul, choix: seul || (!neuf && e.l.length >= 2 ? e.choix : null), coupe: pleine ? Infinity : borne || coupe[k] };
    });
    const r = await jouer(t.map((x) => ({ k: x.k, membres: x.m.map((i) => ids[i]), deb: x.deb, n: x.n, choix: x.choix, coupe: x.coupe })));
    r.forEach((y, i) => {
      if (!y) return;
      const { k, m, neuf, seul, choix } = t[i], c = cleDe(m);
      let e = vus[k].get(c);
      if (!e) vus[k].set(c, e = { k, m, l: [] });
      if (neuf) { e.l = []; e.partiel = !!seul; }
      if (!choix && y.choix) { // toutes les bénédictions ont été comparées
        let l = votes[k].get(y.choix);
        if (!l) votes[k].set(y.choix, l = new Float64Array(N));
        for (const x of m) l[x] += 1;
      }
      e.choix = y.choix;
      e.borne = t[i].coupe;
      e.limite = y.limite;
      e.l.push(...y.l);
      e.n = e.l.length;
      e.moy = e.l.reduce((s, x) => s + valeurCombat(mode, x, e.limite), 0) / e.n;
      joues += y.l.length;
    });
    // Les synergies valent surtout d'un nœud à l'autre : un modèle commun apprend sur tous les nœuds, chaque nœud corrige ensuite.
    if (nb > 1) {
      const moyennes = vus.map((v) => { let s = 0; for (const e of v.values()) s += e.moy; return s / Math.max(1, v.size); });
      commun.ajuster(vus.flatMap((v) => [...v.values()]), (e) => e.moy - moyennes[e.k] - socle(e.m));
    }
    for (let k = 0; k < nb; k++) modeles[k].ajuster([...vus[k].values()], nb > 1 ? (e) => e.moy - commun.predire(e.m) : (e) => e.moy - socle(e.m), nb > 1 ? 1.5 : 1);
    majCoupes();
  };

  /** Valeur attendue d'une équipe : ses combats, tirés vers la prédiction tant qu'il y en a peu ; sans combat, la prédiction seule. */
  const attendu = (k, m, bruit = 0) => {
    if (!possible(k, m)) return -1e6;
    const c = cleDe(m), e = vus[k].get(c), M = modeles[k], p = M.predire(m);
    if (e) return (e.n * e.moy + 0.6 * p) / (e.n + 0.6);
    return Math.min(p, plafond[k]) - 0.4 * M.ecart + (bruit ? bruit * M.ecart * (alea(c * 31 + k * 7 + sel)() * 2 - 1) : 0);
  };

  /** Bonne répartition de l'étage selon le modèle : recuit simulé sur les nb × 4 places, persos tous différents. */
  const repartir = (bruit, pas, separes = [], impose = null, autre = null) => {
    const juger = (k, m) => {
      let v = attendu(k, m, bruit);
      if (separes.length && separes.some(([a, b]) => m.includes(a) && m.includes(b))) v -= 5000;
      if (impose && m.includes(impose.x) !== (impose.k === k)) v -= 5000; // ce perso joue dans ce nœud, et dans aucun autre
      if (autre && autre.k === k) { let c = 0; for (const x of m) if (autre.m.includes(x)) c += 1; if (c > 1) v -= 2500 * (c - 1); } // un autre noyau dans ce nœud
      return v;
    };
    const pris = new Uint8Array(N), eq = Array.from({ length: nb }, () => []);
    const rangs = Array.from({ length: nb }, (_, k) => [hasard(), k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    for (const k of rangs) { // départ : une bonne équipe connue par nœud, sans doublon
      const l = tetes[k], d = Math.floor(hasard() * Math.min(12, l.length));
      const e = l.slice(d).concat(l.slice(0, d)).find((x) => !x.m.some((i) => pris[qui[i]]));
      if (e) eq[k] = e.m.slice();
      else for (eq[k] = fixes ? fixes[k].slice() : []; eq[k].length < 4;) { const x = Math.floor(hasard() * N); if (!pris[qui[x]] && !pour.has(qui[x]) && !eq[k].some((y) => qui[y] === qui[x])) eq[k].push(x); }
      for (const x of eq[k]) pris[qui[x]] = 1;
    }
    const v = eq.map((m, k) => juger(k, m));
    let cour = v.reduce((a, b) => a + b, 0), best = cour, meilleure = eq.map((m) => m.slice());
    for (let i = 0; i < pas; i++) {
      const temp = 60 * (1 - i / pas) + 1;
      const k = Math.floor(hasard() * nb), a = Math.floor(hasard() * 4);
      if (nb > 1 && hasard() < 0.35) { // échange entre deux nœuds : un perso, ou l'équipe entière
        let j = Math.floor(hasard() * (nb - 1));
        if (j >= k) j += 1;
        let m1 = eq[k].slice(), m2 = eq[j].slice();
        if (hasard() < 0.25) [m1, m2] = [m2, m1];
        else { const b = Math.floor(hasard() * 4), t = m1[a]; m1[a] = m2[b]; m2[b] = t; }
        const n1 = juger(k, m1), n2 = juger(j, m2), d = n1 + n2 - v[k] - v[j];
        if (d >= 0 || hasard() < Math.exp(d / temp)) { eq[k] = m1; eq[j] = m2; v[k] = n1; v[j] = n2; cour += d; }
      } else {
        const x = Math.floor(hasard() * N);
        const m = eq[k].slice(), sort = m[a];
        if (x === sort || (pris[qui[x]] && qui[x] !== qui[sort])) continue;
        m[a] = x;
        const nv = juger(k, m), d = nv - v[k];
        if (d >= 0 || hasard() < Math.exp(d / temp)) { eq[k] = m; v[k] = nv; pris[qui[sort]] = 0; pris[qui[x]] = 1; cour += d; }
      }
      if (cour > best + 1e-9) { best = cour; meilleure = eq.map((m) => m.slice()); }
    }
    return meilleure;
  };

  /**
   * Meilleures répartitions formées d'équipes DÉJÀ jouées : qui rejouer, et quoi rendre. Séparation et évaluation sur la somme des valeurs
   * (les 200 meilleures, exactes), puis classement par le score de l'étage. Garder peu d'équipes par nœud ou par perso faisait manquer
   * la bonne répartition quand elle utilise une équipe un peu moins bonne qui libère un perso.
   */
  const combiner = (combien = 1, nMin = 1, optimiste = false, PAR_NOEUD = 500, GARDEES = 200) => {
    const mots = Math.ceil(N / 31);
    const L = vus.map((_, k) => {
      const ecart = modeles[k].ecart, g = [];
      for (const e of vus[k].values()) if (e.n >= nMin && (optimiste || PAR_NOEUD > 1e5 || !e.l.every((x) => x.coupe))) g.push({ e, v: (e.partiel && !optimiste ? -20 : 0) + e.moy + (optimiste ? (0.7 * ecart) / Math.sqrt(e.n) : 0) });
      g.sort((x, y) => y.v - x.v);
      if (g.length > PAR_NOEUD) g.length = PAR_NOEUD;
      for (const x of g) { x.b = new Int32Array(mots); for (const y of x.e.m) { const i = qui[y]; x.b[(i / 31) | 0] |= 1 << (i % 31); } }
      return g;
    });
    if (L.some((g) => !g.length)) return PAR_NOEUD < 1e6 && nMin <= 1 ? combiner(combien, 1, optimiste, 1e6, 1) : [];
    const reste = new Array(nb + 1).fill(0); // au mieux, ce que valent les nœuds suivants
    for (let k = nb - 1; k >= 0; k--) reste[k] = reste[k + 1] + L[k][0].v;
    const gardees = [], pris = new Int32Array(mots), acc = [];
    let seuil = -Infinity;
    const rec = (k, s) => {
      if (k === nb) {
        gardees.push({ s, eq: acc.slice() });
        if (gardees.length >= 2 * GARDEES) { gardees.sort((x, y) => y.s - x.s); gardees.length = GARDEES; seuil = gardees[GARDEES - 1].s; }
        return;
      }
      suivante: for (const x of L[k]) {
        if (s + x.v + reste[k + 1] <= seuil) break;
        for (let w = 0; w < mots; w++) if (pris[w] & x.b[w]) continue suivante;
        for (let w = 0; w < mots; w++) pris[w] |= x.b[w];
        acc.push(x.e);
        rec(k + 1, s + x.v);
        acc.pop();
        for (let w = 0; w < mots; w++) pris[w] &= ~x.b[w];
      }
    };
    rec(0, 0);
    // Petit compte : les équipes de tête partagent toutes les mêmes persos, il faut descendre plus loin dans les listes.
    if (!gardees.length) return PAR_NOEUD < 1e6 && nMin <= 1 ? combiner(combien, 1, optimiste, 1e6, 1) : [];
    return gardees.map((g) => ({ v: o.score(g.eq, optimiste) * 1e4 + g.s, eq: g.eq })).sort((x, y) => y.v - x.v).slice(0, combien);
  };
  /**
   * Échanges en chaîne autour d'une répartition : un perso passe d'un nœud à un autre, et sa place est reprise par celui qu'il remplace ou par
   * un perso libre. Changer un seul nœud à la fois ne trouve jamais ces répartitions. Rend les plus prometteuses : [{ v, l: [{ k, m }] }].
   */
  const chaines = (eq, bruit = 0, large = false) => {
    const pris = new Set(eq.flatMap((e) => e.m.map((x) => qui[x]))), libres = [];
    for (let x = 0; x < N; x++) if (!pris.has(qui[x])) libres.push(x);
    const val = eq.map((e) => attendu(e.k, e.m)), sorties = [];
    for (const de of eq) for (let i = 0; i < 4; i++) {
      const parts = []; // meilleures reprises de la place laissée, avec un perso libre
      for (const y of libres) { const m = de.m.slice(); m[i] = y; parts.push({ m, v: attendu(de.k, m, bruit) }); }
      parts.sort((a, b) => b.v - a.v);
      for (const vers of eq) if (vers !== de) for (let a = 0; a < 4; a++) {
        const m1 = vers.m.slice(), z = m1[a], m2 = de.m.slice();
        m1[a] = de.m[i];
        m2[i] = z;
        const v1 = attendu(vers.k, m1, bruit) - val[vers.k] - val[de.k];
        for (const x of [{ m: m2, v: attendu(de.k, m2, bruit) }, ...parts.slice(0, large ? 8 : 3)]) {
          const l = [{ k: vers.k, m: m1 }, { k: de.k, m: x.m }].filter((y) => pasVue(y.k, y.m));
          if (l.length) sorties.push({ v: v1 + x.v, l });
        }
      }
    }
    return sorties.sort((a, b) => b.v - a.v);
  };
  const apercu = () => { const b = combiner(1)[0]; if (b) surMieux(b.eq.map((e) => ({ membres: e.m.map((i) => ids[i]), l: e.l, moy: e.moy })), Math.min(1, joues / essais)); };

  if (o.connus && o.connus.length) {
    for (const { membres, ...e } of o.connus) { const m = membres.map((x) => rang.get(x)); if (m.every((x) => x !== undefined)) vus[e.k].set(cleDe(m), { ...e, m, l: e.l.slice(), n: e.l.length }); }
    majCoupes();
  }
  // 1. Départs, entrelacés entre les nœuds
  const dep = [], deja = new Set();
  const plus = Math.max(0, ...departs.map((l) => l.length));
  for (let i = 0; i < plus; i++) for (let k = 0; k < nb; k++) {
    const d = departs[k][i];
    if (!d || new Set(d).size !== 4 || d.some((x) => !rang.has(x)) || !possible(k, d.map((x) => rang.get(x)))) continue;
    const m = d.map((x) => rang.get(x)), c = `${k}:${cleDe(m)}`;
    if (!deja.has(c)) { deja.add(c); dep.push({ k, m }); }
  }
  const nDep = Math.min(dep.length, Math.floor(essais * (o.partDeparts || (acquis ? 0.12 : 0.35))));
  for (let i = 0; i < nDep && temps(); i += lot) { await lancer(dep.slice(i, Math.min(nDep, i + lot))); apercu(); }

  // 2. et 3. Tours : modèle → répartitions → combats
  let tour = 0;
  const visites = new Map(); // « ce perso dans ce nœud » : nombre d'essais imposés
  while (joues < essais * 0.85 && temps()) {
    tour += 1;
    sel = tour * 1009 + graine;
    tetes = vus.map((_, k) => ordre(k).slice(0, 60));
    for (let k = 0; k < nb; k++) plafond[k] = tetes[k][0] ? tetes[k][0].moy + modeles[k].ecart : Infinity;
    const taches = [], dans = new Set();
    const ajouter = (k, m, plus = null) => { const c = `${k}:${cleDe(m)}`; if (dans.has(c)) return; dans.add(c); taches.push({ k, m, ...plus }); };
    // Meilleures répartitions connues : leurs équipes encore peu jouées le sont une fois de plus, jusqu'au bout (sans coupure).
    const tops = combiner(8, 1, true);
    for (const { eq } of tops) for (const e of eq) if ((e.n < 4 || e.partiel || e.l.some((x) => x.coupe)) && taches.length < lot * 0.25) ajouter(e.k, e.m, { pleine: true });
    // Répartitions selon le modèle, de plus en plus aventureuses.
    // Sinon la recherche garde toujours ensemble les persos les plus forts, alors que les partager rapporte parfois plus. Une répartition sur
    // quatre est libre ; une sépare une ou deux paires de la meilleure ; une impose un de ses persos dans un autre nœud (chacun à son tour) ; une change
    // le noyau d'un nœud.
    const piliers = [];
    if (nb > 1 && tops.length) for (const e of tops[0].eq) for (const x of e.m) for (let j = 0; j < nb; j++) if (j !== e.k) piliers.push({ x, k: j });
    piliers.sort((a, b) => (visites.get(`${a.x}:${a.k}`) || 0) - (visites.get(`${b.x}:${b.k}`) || 0) || modeles[b.k].solo[b.x] + commun.solo[b.x] - modeles[a.k].solo[a.x] - commun.solo[a.x]);
    for (let r = 0; r < 20 && taches.length < lot * 0.55; r++) {
      const separes = [];
      let impose = null, autre = null;
      if (tops.length && r % 4 === 3) autre = tops[0].eq[(tour + (r >> 2)) % nb];
      else if (tops.length && nb > 1 && r % 4 === 1) for (let q = 1 + Math.floor(hasard() * 2); q > 0; q--) {
        const m = tops[Math.floor(hasard() * Math.min(3, tops.length))].eq[Math.floor(hasard() * nb)].m, i = Math.floor(hasard() * 4);
        separes.push([m[i], m[(i + 1 + Math.floor(hasard() * 3)) % 4]]);
      } else if (r % 4 === 2 && piliers.length) {
        impose = piliers.shift();
        visites.set(`${impose.x}:${impose.k}`, (visites.get(`${impose.x}:${impose.k}`) || 0) + 1);
      }
      repartir(0.4 + 0.1 * r, 1500 * nb, separes, impose, autre).forEach((m, k) => { if (pasVue(k, m)) ajouter(k, m); });
    }
    // Échanges en chaîne autour d'une des répartitions de tête.
    if (nb > 1 && tops.length) for (const c of chaines(tops[(tour - 1) % Math.min(3, tops.length)].eq, 0.6)) {
      if (taches.length >= lot * 0.7) break;
      for (const { k, m } of c.l) ajouter(k, m);
    }
    // Variantes (un ou deux persos changés) des meilleures répartitions, avec les seuls persos que leurs autres nœuds n'utilisent pas.
    for (let g = 0; nb > 1 && tops.length && g < 200 && taches.length < lot * 0.78; g++) {
      const { eq } = tops[Math.floor(hasard() ** 2 * tops.length)], k = Math.floor(hasard() * nb);
      const pris = new Set(eq.flatMap((e) => (e.k === k ? [] : e.m.map((x) => qui[x]))));
      let mieux = null, mv = -Infinity;
      for (let i = 0; i < 40; i++) {
        const m = eq[k].m.slice();
        for (let q = hasard() < 0.5 ? 1 : 2; q > 0; q--) { const x = Math.floor(hasard() * N); if (!pris.has(qui[x]) && !m.includes(x)) m[Math.floor(hasard() * 4)] = x; }
        if (!pasVue(k, m) || dans.has(`${k}:${cleDe(m)}`)) continue;
        const v = attendu(k, m, 1);
        if (v > mv) { mv = v; mieux = m; }
      }
      if (mieux) ajouter(k, mieux);
    }
    const divers = vus.map((_, k) => variees(k, 3, 30));
    // Voisines (un perso changé) des équipes de tête de chaque nœud : la mieux notée par le modèle parmi 24.
    for (let g = 0; g < 400 && taches.length < lot * 0.95; g++) {
      const k = g % nb, l = divers[k];
      if (!l.length) continue;
      const e = l[Math.floor(hasard() ** 2 * Math.min(30, l.length))];
      let mieux = null, mv = -Infinity;
      for (let i = 0; i < 24; i++) {
        const m = e.m.slice(), x = Math.floor(hasard() * N);
        if (m.includes(x)) continue;
        m[Math.floor(hasard() * 4)] = x;
        if (!pasVue(k, m) || dans.has(`${k}:${cleDe(m)}`)) continue;
        const v = attendu(k, m, 0.8);
        if (v > mv) { mv = v; mieux = m; }
      }
      if (mieux) ajouter(k, mieux);
    }
    // Deux persos changés au hasard dans une équipe de tête : ce que le modèle ignore.
    for (let g = 0; g < 60 && taches.length < lot; g++) {
      const k = g % nb, l = tetes[k];
      if (!l.length) continue;
      const m = l[Math.floor(hasard() * Math.min(40, l.length))].m.slice();
      for (let q = 0; q < 2; q++) { const x = Math.floor(hasard() * N); if (!m.includes(x)) m[Math.floor(hasard() * 4)] = x; }
      if (pasVue(k, m)) ajouter(k, m);
    }
    if (!taches.length) break;
    await lancer(taches);
    apercu();
  }

  // 4. Finition : autour de la meilleure répartition, chaque place essaie TOUS les persos restés libres (le modèle en sous-estime certains), puis les
  // équipes de tête sont rejouées sans coupure. On recommence tant que la répartition s'améliore.
  const rejouer = async (cible, combien, tours) => {
    for (let q = 0; q < tours && Date.now() < fin + 10000; q++) {
      const taches = [], dans = new Set();
      // Une équipe peu jouée est jugée avec optimisme : une défaite malchanceuse au premier combat ne l'écarte pas.
      for (const { eq } of [...combiner(1), ...combiner(combien, 1, true)]) for (const e of eq) {
        const c = `${e.k}:${cleDe(e.m)}`;
        if (dans.has(c) || (e.n >= cible && !e.partiel && !e.l.some((x) => x.coupe))) continue;
        dans.add(c);
        taches.push({ k: e.k, m: e.m, n: Math.max(1, cible - e.n), pleine: true });
      }
      if (!taches.length) return;
      await lancer(taches);
      apercu();
    }
  };
  await rejouer(4, 12, 4);
  let avant = null;
  for (let tour4 = 0; tour4 < 6 && temps(); tour4++) {
    const tete = combiner(1)[0];
    if (!tete) break;
    const cle = tete.eq.map((e) => cleDe(e.m)).join("/");
    if (cle === avant) break;
    avant = cle;
    const taches = [];
    for (const e of tete.eq) {
      const pris = new Set(tete.eq.flatMap((x) => x.m.map((y) => qui[y]))), l = [];
      const borne = mode === "fiction" ? e.moy * 40 : (e.l.reduce((s, x) => s + x.av, 0) / e.n) * 1.2 + 50; // un remplaçant qui ne peut plus battre le titulaire s'arrête
      for (let i = 0; i < 4; i++) for (let x = 0; x < N; x++) {
        if (x === e.m[i] || (pris.has(qui[x]) && qui[x] !== qui[e.m[i]])) continue; // une autre Voie du même personnage peut prendre sa place
        const m = e.m.slice();
        m[i] = x;
        if (pasVue(e.k, m)) l.push({ k: e.k, m, v: attendu(e.k, m), borne });
      }
      l.sort((x, y) => y.v - x.v);
      taches.push(...l);
    }
    if (nb > 1) {
      const dans = new Set(taches.map((x) => `${x.k}:${cleDe(x.m)}`));
      let plus = 0;
      // Tous les échanges directs entre deux nœuds de la meilleure répartition, et de la suivante si elle est vraiment différente.
      const autre = combiner(40).find((x) => x.eq.filter((e, k) => cleDe(e.m) !== cleDe(tete.eq[k].m)).length === nb);
      for (const { eq } of autre ? [tete, autre] : [tete]) for (let a = 0; a < nb; a++) for (let b = a + 1; b < nb; b++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const m1 = eq[a].m.slice(), m2 = eq[b].m.slice(), x = m1[i];
        m1[i] = m2[j];
        m2[j] = x;
        for (const [e, m] of [[eq[a], m1], [eq[b], m2]]) {
          const y = `${e.k}:${cleDe(m)}`;
          if (!dans.has(y) && pasVue(e.k, m)) { dans.add(y); taches.push({ k: e.k, m }); }
        }
      }
      for (const c of chaines(tete.eq, 0, true)) for (const { k, m } of c.l) {
        const y = `${k}:${cleDe(m)}`;
        if (plus < lot * 2 && !dans.has(y)) { dans.add(y); plus += 1; taches.push({ k, m }); }
      }
    }
    if (taches.length) await lancer(taches);
    await rejouer(4, 12, 3);
    await rejouer(8, 6, 3);
  }
  await rejouer(16, 4, 6);

  const rendre = (e) => ({ k: e.k, membres: e.m.map((i) => ids[i]), l: e.l, choix: e.choix, limite: e.limite, moy: e.moy });
  let finales = [];
  for (const n of [16, 8, 4, 2, 1]) if (!finales.length) finales = combiner(5, n);
  return {
    meilleures: finales.map(({ eq, v }) => ({ v, equipes: eq.map(rendre) })),
    candidats: vus.map((_, k) => ordre(k).slice(0, 100).map(rendre)),
    vus: vus.flatMap((v) => [...v.values()].map(({ k, m, l, choix, borne, limite, moy, partiel }) => ({ k, membres: m.map((i) => ids[i]), l, choix, borne, limite, moy, partiel }))),
    joues, tours: tour, vues: vus.map((v) => v.size),
  };
}
