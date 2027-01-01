/**
 * echelle.mjs — ce que vaut un personnage dans ses équipes, de la plus chère à la plus F2P (paliers et règles : equipes.mjs).
 *   node tools/tierlist/echelle.mjs <mode> <perso[@ex]> <sortie.json>
 *   AVANT=<dossier d'un premier calcul> : repart aussi des meilleures équipes trouvées par tous les autres calculs (seconde passe).
 *
 * Attaquant : à chaque palier, l'équipe sensée où il fait lui-même le plus de DGT ; son temps est celui qu'il faudrait avec ses seuls DGT
 *   et ceux de l'allié de son style. Sans cela, Tribbie, Hyacine ou Robin • Estivaria portent n'importe qui (Arlan : 12 % des DGT de son équipe).
 * Allié : à chaque palier, avec chacun des attaquants pour lesquels il est fait, la meilleure équipe avec lui et la meilleure sans lui.
 * Recherche : montée de colline depuis les équipes du guide ; à chaque place tous les alliés permis jouent quelques combats,
 * les meilleurs jouent tous les combats, et les finalistes rejouent sur des graines neuves.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { Banc, geo, roster } from "./combats.mjs";
import { PALIERS, limite, voisins, sensee, attaquantsDe, duStyle } from "./equipes.mjs";
import { role } from "./roles.mjs";

const [mode, brut, sortie] = process.argv.slice(2), X = brut.replace("@ex", ""), t0 = Date.now(), ex = brut !== X && X;
const B = new Banc(mode, { ex }), COMPTES = { guide: B.P, accessible: roster({ ex, cone: "accessible" }) };
const N = B.noeuds.length, TOUS = B.noeuds.map((_, k) => k), CRIBLE = N > 6 ? [0, 3, 6] : [0, 1, 3];
const { v: V, eq: GUIDE } = voisins(B.P), R = role(B.P[X]), ALLIES = Object.keys(B.P);
const cle = (m) => m.slice().sort().join();
/** Équipes déjà trouvées, tous calculs confondus : { "palier attaquant": [équipes, ce mode d'abord, puis de la plus rapide à la plus lente] }. */
const VIVIER = {};
if (process.env.AVANT) {
  for (const f of readdirSync(process.env.AVANT).filter((f) => f.startsWith("e-"))) {
    const u = JSON.parse(readFileSync(`${process.env.AVANT}/${f}`));
    for (const [pal, l] of Object.entries(u.lignes)) for (const e of u.role === "attaquant" ? [l] : Object.values(l).flatMap((z) => [z.avec, z.sans])) if (e.m.every((x) => B.P[x])) for (const a of e.m) if (role(B.P[a]) === "attaquant") (VIVIER[`${pal} ${a}`] ||= []).push({ m: e.m, t: e.brut + (u.mode === mode ? 0 : 1e6) });
  }
  for (const [k, l] of Object.entries(VIVIER)) VIVIER[k] = [...new Map(l.sort((x, y) => x.t - y.t).map((e) => [cle(e.m), e.m]).reverse()).values()].reverse();
}

/** Ils font rejouer l'attaquant aussitôt : plus rapides que lui, ils passeraient juste avant et l'avance serait perdue. On les règle donc un peu plus lents
 *  que lui, comme le font les joueurs (Sunday et Jingliu : 7,9 tours de Jingliu pour 100 AV au lieu de 4,4). */
const AVANCEURS = ["sunday", "bronya"];
/** Joue l'équipe. Avec `seul`, seuls ses DGT et ceux de l'allié de son style comptent : `net` est le temps qu'il faudrait avec eux seuls, combat par combat. */
function note(m, noeuds, o, seul) {
  for (const x of AVANCEURS) if (m.includes(x)) {
    const p = COMPTES[B.P[x].cone.s > 1 ? "accessible" : "guide"][x];
    B.args.personnages = B.P = { ...B.P, [x]: { ...p, stats: { ...p.stats, spd: Math.min(p.stats.spd, B.P[m[0]].stats.spd - 4) } } };
  }
  const parts = [];
  if (seul) B.jouer = (...a) => {
    globalThis.SOURCES = {};
    const r = Banc.prototype.jouer.apply(B, a);
    let tot = 0, sien = 0;
    for (const [k, x] of Object.entries(globalThis.SOURCES)) { const q = k.split(" | ")[0]; tot += x.d; if (q === seul || (B.P[q] && duStyle(B.P, seul, q))) sien += x.d; }
    globalThis.SOURCES = null;
    parts.push(Math.max(0.03, tot ? sien / tot : 1));
    return r;
  };
  const e = B.note(m, noeuds, o);
  delete B.jouer;
  e.nets = e.parNoeud.map((t, i) => t / (seul ? parts[i] : 1));
  e.net = geo(e.nets);
  e.partNoeud = e.nets.map((t, i) => Math.round((e.parNoeud[i] / t) * 1000) / 1000);
  return e;
}
/** La meilleure équipe sensée de l'attaquant `a` au palier `pal`, avec `sujet` (ou sans lui : `banni`). */
function chercher(a, pal, sujet, banni) {
  const p = PALIERS[pal], fixes = [...new Set([a, ...(sujet ? [sujet] : [])])], seul = !sujet && !banni ? a : null;
  B.P = Object.fromEntries(ALLIES.map((x) => [x, COMPTES[x === a || x === sujet ? p.sien : p.autres][x]]));
  B.args.personnages = B.P;
  let baisse = false; // sans lui, l'attaquant n'a parfois plus aucun allié de son style : on prend alors sa meilleure équipe ordinaire
  const permis = (m) => m.length === 4 && new Set(m).size === 4 && B.valide(m) && !m.includes(banni) && m.filter((x) => !fixes.includes(x) && limite(B.P[x])).length <= p.limites && (baisse || sensee(B.P, V, a, m, sujet || banni)) && m.filter((x) => role(B.P[x]) === "survie").length === 1;
  const bassin = ALLIES.filter((x) => !fixes.includes(x) && x !== banni && (p.limites || !limite(B.P[x])));
  const deps = GUIDE.filter((m) => m.includes(a)).map((m) => (m.includes(sujet) || !sujet ? m : null)).filter(Boolean).map((m) => [...fixes, ...m.filter((x) => !fixes.includes(x))]);
  // Départ générique : les deux premières équipes permises, alliés les plus conseillés avec lui d'abord.
  const ordre = bassin.slice().sort((x, y) => ((V[a] || {})[y] || 0) - ((V[a] || {})[x] || 0) || Object.values(V[y] || {}).reduce((s, z) => s + z, 0) - Object.values(V[x] || {}).reduce((s, z) => s + z, 0));
  const manque = 4 - fixes.length;
  const generique = () => { for (let i = 0; i < ordre.length; i++) for (let j = 0; j < ordre.length; j++) for (let k = manque > 2 ? 0 : ordre.length - 1; k < ordre.length; k++) {
    const m = [...fixes, ordre[i], ordre[j], ...(manque > 2 ? [ordre[k]] : [])].slice(0, 4);
    if (permis(m)) return deps.push(m);
  } };
  generique();
  if (banni && !deps.some(permis)) { baisse = true; generique(); }
  const departs = [...new Map(deps.filter(permis).map((m) => [cle(m), m])).values()];
  if (!departs.length) return null;
  const cribles = new Map(), complets = new Map();
  const jouer = (m, cur) => { const k = cle(m); if (!complets.has(k)) complets.set(k, note(m, TOUS, cur ? { deb: 50, choix: mode === "chaos" ? cur.choix : null, cibles: cur.parNoeud.map((t) => 2.5 * t) } : { deb: 50 }, seul)); return complets.get(k); };
  const essais = departs.map((m) => jouer(m)).sort((x, y) => x.net - y.net);
  const tous = VIVIER[`${pal} ${a}`] || [], ranger = (m) => [...fixes, ...m.filter((x) => !fixes.includes(x))];
  const vivier = tous.filter((m) => fixes.every((x) => m.includes(x))).map(ranger).filter(permis).slice(0, 6);
  // Sans équipe connue avec lui : il remplace tour à tour chaque allié des meilleures équipes de l'attaquant.
  const greffes = sujet ? [...new Map(tous.filter((m) => !m.includes(sujet)).slice(0, 5).flatMap((m) => m.filter((x) => x !== a).map((y) => ranger(m.filter((x) => x !== y)))).filter(permis).map((m) => [cle(m), m])).values()] : [];
  const cur0 = essais[0], essai = (m) => note(m, CRIBLE, { choix: cur0.choix, cibles: cur0.parNoeud.map((t) => 2 * t) }, seul).net;
  for (const m of [...vivier, ...greffes.map((m) => [essai(m), m]).sort((x, y) => x[0] - y[0]).slice(0, 3).map((x) => x[1])]) if (!complets.has(cle(m))) essais.push(jouer(m, cur0));
  essais.sort((x, y) => x.net - y.net);
  let courte = null;
  for (let cur of essais.slice(0, 2)) for (let tour = 0; tour < 3; tour++) {
    let mieux = false; const vus = new Map();
    for (let s = fixes.length; s < 4; s++) {
      const l = (courte || bassin).filter((y) => !cur.m.includes(y)).map((y) => { const q = cur.m.slice(); q[s] = y; return q; }).filter(permis).map((q) => {
        const k = cle(q);
        if (!cribles.has(k)) cribles.set(k, note(q, CRIBLE, { choix: cur.choix, cibles: cur.parNoeud.map((t) => 2 * t) }, seul));
        const e = cribles.get(k); vus.set(q[s], Math.min(vus.get(q[s]) || Infinity, e.net));
        return e;
      }).sort((x, y) => x.net - y.net);
      const ref = geo(CRIBLE.map((k) => cur.nets[k]));
      for (const e of l.slice(0, 3)) {
        if (e.net > ref * 1.15) break;
        const q = jouer(e.m, cur);
        if (q.net < cur.net * 0.985) { cur = q; mieux = true; }
      }
    }
    if (!courte) courte = [...vus].sort((x, y) => x[1] - y[1]).slice(0, 16).map(([y]) => y);
    if (!mieux) break;
  }
  const duel = [...complets.values()].sort((x, y) => x.net - y.net).slice(0, 3).map((e) => note(e.m, TOUS, { n: 4, deb: 200, choix: e.choix }, seul)).sort((x, y) => x.net - y.net)[0];
  const c = duel.d.flatMap((x) => x.l);
  return { m: duel.m, t: Math.round(duel.net), brut: Math.round(duel.temps), n: duel.nets.map(Math.round), part: Math.round((duel.temps / duel.net) * 100) / 100, vic: c.reduce((s, x) => s + (x.v ? 1 : 0), 0) / c.length, p: Math.round(c.reduce((s, x) => s + (x.p || 0), 0) / c.length),
    // Combat par combat, sur chaque nœud : [gagné, points, valeur d'action, part des PV retirés]. De quoi refaire les notes sans rejouer.
    pn: duel.partNoeud, c: duel.d.map((x) => x.l.map((y) => [y.v, Math.round(y.p || 0), Math.round(y.av), Math.round((y.pr ?? 1) * 1e4) / 1e4])) };
}
const lignes = {};
for (const pal of Object.keys(PALIERS)) {
  if (R === "attaquant") { const e = chercher(X, pal); if (e) lignes[pal] = e; continue; }
  lignes[pal] = {};
  for (const a of attaquantsDe(B.P, V, X)) {
    const avec = chercher(a, pal, X), sans = avec && chercher(a, pal, null, X);
    if (sans) lignes[pal][a] = { avec, sans };
  }
}
writeFileSync(sortie, JSON.stringify({ mode, x: X, ex: !!ex, role: R, lignes, combats: B.combats, s: Math.round((Date.now() - t0) / 1000) }));
const dit = (e) => `${e.t} ${e.m.slice(1).join("+")}${e.part < 1 ? ` (${Math.round(e.part * 100)} % des DGT)` : ""}`;
console.log(mode, brut, Object.entries(lignes).map(([k, l]) => `\n  ${k} : ` + (R === "attaquant" ? dit(l) : Object.entries(l).map(([a, z]) => `${a} ${dit(z.avec)} | sans ${dit(z.sans)}`).join("\n      "))).join(""), `\n  ${B.combats} combats ${Math.round((Date.now() - t0) / 1000)} s`);
