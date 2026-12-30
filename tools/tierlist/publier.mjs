/**
 * publier.mjs — range les calculs en rangs et écrit data/tierlist.json (lu par assets/js/ui/tierlist.js).
 *   node tools/tierlist/publier.mjs <dossier de travail> [sortie]
 *
 * Seuils fixés d'avance, jamais ajustés pour ressembler à un autre site :
 *   attaquants  vitesse par rapport à l'attaquant médian du mode (2 = combats finis deux fois plus vite) ;
 *   alliés      temps de la meilleure équipe avec lui ÷ sans lui, chez ses trois meilleurs attaquants.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { personneDe } from "../../assets/js/domain/groupes.js";
import { compteReference, D, ROLLS_REF } from "./reference.mjs";
import { TERRAIN, terrain, geo } from "./combats.mjs";
import { APP_VERSION } from "../../assets/js/config.js";

export const SEUILS = { attaquant: [2, 1.5, 1.15, 0.85, 0.6], allie: [0.9, 1, 1.1, 1.25, 1.5] };
export const RANGS = ["S", "A", "B", "C", "D", "E"];
const JEU = { attaquant: 0.14, allie: 0.045 }; // écart permis autour d'un seuil (logarithme) : les zones de deux seuils ne se touchent jamais
/** Rang d'un chiffre, d'après les limites du mode (`coupes`) : « plus grand est mieux » pour un attaquant, « plus petit » pour un allié. */
export const rang = (v, coupes, role) => { const i = coupes.findIndex((s) => (role === "allie" ? v <= s : v >= s)); return RANGS[i < 0 ? 5 : i]; };
/**
 * Limites réelles des rangs : deux persos trop proches pour être départagés restent ensemble. Près de chaque seuil, la limite passe dans le trou
 * le plus proche qui dépasse le hasard des combats ; s'il n'y en a pas, dans le plus grand trou (ses deux voisins sont alors marqués « limite »).
 * `l` : [[chiffre, erreur relative]].
 */
export function coupes(l, role) {
  const t = l.map(([v, e]) => [Math.log(v), e]).sort((a, b) => a[0] - b[0]);
  return SEUILS[role].map((s) => {
    const c = Math.log(s), trous = [];
    for (let i = 1; i < t.length; i++) {
      const [a, ea] = t[i - 1], [b, eb] = t[i], bas = Math.max(a, c - JEU[role]), haut = Math.min(b, c + JEU[role]);
      if (haut > bas) trous.push({ p: Math.min(Math.max(c, bas + (haut - bas) / 4), haut - (haut - bas) / 4), large: b - a, net: b - a > 2 * Math.hypot(ea, eb) });
    }
    const x = trous.filter((o) => o.net).sort((a, b) => Math.abs(a.p - c) - Math.abs(b.p - c))[0] || trous.sort((a, b) => b.large - a.large)[0];
    return ar(Math.exp(x ? x.p : c), 4);
  });
}
/** Vrai si un perso de l'autre côté d'une limite est à moins que le hasard des combats. */
const serre = (v, e, l, cs, role) => l.some(([w, f]) => rang(w, cs, role) !== rang(v, cs, role) && Math.abs(Math.log(v / w)) < 2 * Math.hypot(e, f));

/** Soins ou boucliers pour toute l'équipe : rangés à part, une équipe en prend un. Hyacine et Perle soignent ou protègent sans être d'une Voie de survie. */
const SURVIE = (p) => ["Knight", "Priest"].includes(p.voie) || ["hyacine", "perle"].includes(p.id);
const SANS_ATTAQUE = new Set(["Shaman", "Knight", "Priest"]);
/** Avec deux attaquants, l'auto-combat tire au hasard l'allié aidé (cibleSoutien, battle.js). Poids encore approchés : Tingyun, Sparkle, Netherwing avec Dimanche, Rin avec Archer (fiches de revue 1202, 1306, 1313, 1508). */
const CIBLE_UNIQUE = ["sunday", "bronya", "danhengpt", "hanya", "aion"], POIDS_APPROCHES = ["tingyun", "sparkle"];
export function doutes(equipe, P) {
  const l = [], n = equipe.filter((x) => !SANS_ATTAQUE.has(P[x].voie) && !SURVIE(P[x])).length;
  if (n > 1 && (equipe.some((x) => POIDS_APPROCHES.includes(x)) || ["castorice", "sunday"].every((x) => equipe.includes(x)) || (["rin", "archer"].every((x) => equipe.includes(x)) && equipe.some((x) => CIBLE_UNIQUE.includes(x))))) l.push("priorite");
  if (equipe.includes("phainon") || equipe.includes("robin")) l.push("main");
  if (equipe.includes("dhil") && equipe.some((x) => ["sunday", "bronya"].includes(x))) l.push("points");
  return l;
}
/** Combats où une règle du boss reste « approche » dans sa fiche de revue. */
function approches(mode) {
  const f = (id) => { try { return D(`reference/revue/ennemis/${id}`).capacites.some((c) => c.statut === "approche"); } catch { return false; } };
  return terrain(mode).map((x) => (x.moitie.vagues || []).flat().some((e) => f(String(e).split("@")[0])));
}
const med = (l) => { const s = l.slice().sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const ar = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * Équipes connues de chaque attaquant : celles de sa recherche et celles trouvées en cherchant pour ses alliés, toutes mesurées sur les mêmes combats.
 * → Map perso → [{ m, t }], de la plus rapide à la plus lente.
 */
export function bassin(dossier, mode, prefixe = "a") {
  const lire = (p) => readdirSync(dossier).filter((f) => f.startsWith(`${p}-${mode}-`)).map((f) => JSON.parse(readFileSync(`${dossier}/${f}`)));
  const B = new Map(), poser = (x, m, t) => { const l = B.get(x) || B.set(x, new Map()).get(x), k = m.slice(1).sort().join(); if (!l.has(k) || l.get(k).t > t) l.set(k, { m, t }); };
  for (const a of lire(prefixe)) if (a.equipe) { poser(a.x, a.equipe, a.temps); for (const e of a.autres) poser(a.x, e.m, e.temps); }
  if (prefixe === "a") for (const p of lire("p")) for (const l of p.lignes) for (const e of [l.avec, l.sans]) if (e) poser(l.x, e.m, e.t);
  return new Map([...B].map(([x, l]) => [x, [...l.values()].sort((a, b) => a.t - b.t)]));
}
/** Ce qu'un allié change chez ses trois meilleurs attaquants, parmi les `PANEL` plus rapides : { g, avec: [[x, rapport, équipe]] }. */
const PANEL = 12, GARDES = 3, ERREUR_ALLIE = 0.012; // hasard des combats sur ce rapport : deux équipes, 4 combats par nœud, trois attaquants
export function apport(B, y, P) {
  const p = [...B].filter(([x]) => personneDe(P[x]) !== personneDe(P[y])).sort((a, b) => a[1][0].t - b[1][0].t).slice(0, PANEL);
  const l = p.map(([x, eq]) => { const a = eq.find((e) => e.m.includes(y)), s = eq.find((e) => !e.m.includes(y)); return a && s ? [x, a.t / s.t, a.m] : null; }).filter(Boolean).sort((a, b) => a[1] - b[1]).slice(0, GARDES);
  return l.length ? { g: Math.exp(l.reduce((t, x) => t + Math.log(x[1]), 0) / l.length), avec: l } : null;
}

export function construire(dossier, date) {
  const P = compteReference(), J = (x) => P[x].gameId, modes = {};
  let combats = 0;
  for (const mode of Object.keys(TERRAIN)) {
    const lire = (p) => readdirSync(dossier).filter((f) => f.startsWith(`${p}-${mode}-`)).map((f) => JSON.parse(readFileSync(`${dossier}/${f}`)));
    const A = lire("m").filter((x) => x.equipe), Y = lire("p"), brut = lire("a");
    if (!A.length) continue;
    const bas = bassin(dossier, mode);
    combats += brut.reduce((t, x) => t + x.combats, 0) + Y.reduce((t, x) => t + x.combats, 0);
    const ap = approches(mode);
    const m = med(A.map((x) => x.temps)), mN = A[0].noeuds.map((_, k) => med(A.map((x) => x.parNoeud[k]))); // l'attaquant du milieu : sans les eidolons d'affinité
    const X = [...A, ...lire("y").filter((x) => x.equipe).map((x) => ({ ...x, ex: true }))], chiffres = X.map((x) => [m / x.temps, x.erreur]), cA = coupes(chiffres, "attaquant");
    const sansApproche = med(A.map((x) => geo(x.parNoeud.filter((_, k) => !ap[k]))));
    const allies = Object.keys(P).map((y) => ({ y, ...apport(bas, y, P) })).filter((x) => x.g), gains = allies.map((x) => [x.g, ERREUR_ALLIE]), cY = coupes(gains, "allie");
    const attaque = new Set(brut.map((x) => J(x.x)));
    modes[mode] = {
      combats: A[0].noeuds.map((nom, k) => ({ nom, t: Math.round(mN[k]), ...(ap[k] ? { approche: true } : {}) })), median: Math.round(m), coupes: { attaquant: cA, allie: cY },
      attaquants: X.map((x) => {
        const v = m / x.temps, d = doutes(x.equipe, P);
        if (serre(v, x.erreur, chiffres, cA, "attaquant")) d.push("limite");
        if (ap.some(Boolean) && rang(sansApproche / geo(x.parNoeud.filter((_, k) => !ap[k])), cA, "attaquant") !== rang(v, cA, "attaquant")) d.push("boss"); // rang différent sans ces combats
        return {
          id: J(x.x), ...(x.ex ? { ex: true } : {}), rang: rang(v, cA, "attaquant"), v: ar(v, 4), e: ar(x.erreur), eq: x.equipe.map(J), t: Math.round(x.temps), vic: ar(x.victoires, 2),
          ...(mode === "chaos" || mode === "arbitrage" ? { cy: ar(x.cycles, 1) } : { pts: x.points, ...(mode === "fiction" ? { plein: ar(x.pleins, 2) } : {}) }), part: ar(x.parts[x.x] || 0, 2), n: x.parNoeud.map((t, k) => ar(mN[k] / t, 2)),
          cone: x.cone.idJeu, ...(x.coneLibre ? { libre: [x.coneLibre.idJeu, ar(x.coneLibre.rapport, 2)] } : {}), ...(d.length ? { d } : {}),
        };
      }).sort((a, b) => b.v - a.v),
      ...(brut.some((x) => !A.some((a) => a.x === x.x)) ? { sansRang: brut.filter((x) => !A.some((a) => a.x === x.x)).map((x) => J(x.x)) } : {}), // aucune équipe où il fait le plus de DGT
      allies: allies.map((x) => {
        const d = [...new Set(x.avec.flatMap((l) => doutes(l[2], P)))], y = x.y;
        if (serre(x.g, ERREUR_ALLIE, gains, cY, "allie")) d.push("limite");
        return { id: J(y), role: SURVIE(P[y]) ? "survie" : "soutien", rang: rang(x.g, cY, "allie"), g: ar(x.g, 4), avec: x.avec.map(([c, r, m]) => [J(c), ar(r, 2), m.map(J)]), cone: P[y].cone.idJeu, ...(d.length ? { d } : {}) };
      }).filter((x) => !attaque.has(x.id) || "SAB".includes(x.rang)).sort((a, b) => a.g - b.g), // un attaquant n'est montré ici que s'il est aussi un bon second
    };
  }
  return { version: APP_VERSION, date, combats, reference: { sousStats: ROLLS_REF }, seuils: SEUILS, modes };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dossier, sortie = new URL("../../data/tierlist.json", import.meta.url)] = process.argv.slice(2);
  if (!dossier || !existsSync(dossier)) { console.error("dossier de travail introuvable"); process.exit(1); }
  const T = construire(dossier, new Date().toISOString().slice(0, 10));
  writeFileSync(sortie, JSON.stringify(T) + "\n");
  for (const [m, x] of Object.entries(T.modes)) for (const r of RANGS) console.log(m, r, x.attaquants.filter((a) => a.rang === r).length, x.allies.filter((a) => a.rang === r).length);
}
