/**
 * equipes.mjs — quelles équipes ont du sens pour chaque personnage, sur trois paliers de plus en plus F2P.
 *
 * Source : les équipes du « Guide stratégique » officiel de HoYoLAB (data/reference/equipes-hoyolab.json, tools/recolter_guides_hoyolab.py).
 *   - Un attaquant de Rupture, d'Allégresse ou de DGT continus (DoT) garde toujours au moins un allié de son style ;
 *   - ces alliés spécialisés ne vont avec un autre attaquant que si le guide les met ensemble ;
 *   - un second attaquant n'est permis que si le guide le met avec lui (ou entre DoT). Ses DGT ne comptent pas dans le résultat, sauf s'il est du même style :
 *     un allié DoT, d'Allégresse ou de Rupture est indispensable à l'attaquant, ses DGT comptent dans les trois cas.
 */
import { D } from "./reference.mjs";
import { role } from "./roles.mjs";

/** `limites` : partenaires 5★ limités permis. Cônes : « guide » (celui du guide, S1) ou « accessible » (4★ ou boutique d'Herta, S5). */
export const PALIERS = {
  reve: { nom: "Équipe de rêve", limites: 3, sien: "guide", autres: "guide" },
  moyen: { nom: "Équipe moyenne", limites: 1, sien: "guide", autres: "accessible" },
  f2p: { nom: "Équipe F2P", limites: 0, sien: "accessible", autres: "accessible" },
};
/** 5★ qu'on a sans les choisir : bannière permanente, Pionniers, et Astra Yao, offerte à tous de la 4.8 à la fin de la 5.0 (hoyolab.com/article/47911800). */
const PERMANENTS = new Set(["himeko", "welt", "bronya", "gepard", "clara", "yanqing", "bailu", "astrayao"]);
export const limite = (p) => p.rarete === 5 && Number(p.gameId) < 8000 && !PERMANENTS.has(p.id);

const ALLIES = { rupture: ["fugue", "dahlia", "mcharmo"], allegresse: ["yaoguang", "aion", "mcelation"] };
const RUPTURE = new Set(["luciole", "rappa", "boothill"]), DOT = new Set(["kafka", "blackswan", "hysilens", "sampo", "guinaifen", "luka"]);
export const style = (p) => (RUPTURE.has(p.id) ? "rupture" : DOT.has(p.id) ? "dot" : p.voie === "Elation" ? "allegresse" : "");

const EQUIPES = D("reference/equipes-hoyolab").equipes;
/** Combien de fois le guide met x et y ensemble : { x: { y: n } }, avec les clés du site. */
export function voisins(P) {
  const cle = Object.fromEntries(Object.values(P).map((p) => [p.gameId, p.id])), v = {}, eq = [];
  for (const l of Object.values(EQUIPES)) for (const t of l) {
    const m = [...new Set(t.map((i) => cle[i] || cle[Number(i) + 1]))].filter(Boolean);
    if (t.length === 4 && m.length === 4) eq.push(m);
    for (const x of m) for (const y of m) if (x !== y) (v[x] ||= {})[y] = (v[x][y] || 0) + 1;
  }
  return { v, eq };
}
/** L'allié `x` est-il de ceux dont le style de `a` ne peut pas se passer ? */
export const duStyle = (P, a, x) => { const s = style(P[a]); return s === "dot" ? DOT.has(x) : !!s && ALLIES[s].includes(x); };
/** L'équipe (attaquant `a`, trois alliés) a-t-elle du sens ? `sujet` : le perso testé, permis avec `a` par principe. */
export function sensee(P, v, a, m, sujet) {
  const s = style(P[a]), avec = m.filter((x) => x !== a), ensemble = (x) => x === sujet || ((v[a] || {})[x] || 0) > 0;
  if (avec.filter((x) => role(P[x]) === "survie").length !== 1) return false;
  for (const x of avec) {
    if (role(P[x]) === "attaquant" && !(s === "dot" && DOT.has(x)) && !(s === "allegresse" && x === "mcelation") && !ensemble(x)) return false;
    for (const k of ["rupture", "allegresse"]) if (ALLIES[k].includes(x) && s !== k && !ensemble(x)) return false;
    if (x === "perle" && s !== "allegresse" && !ensemble(x)) return false;
  }
  return !s || m.some((x) => (s !== "dot" || x !== a) && duStyle(P, a, x)); // le Pionnier de l'Allégresse est lui-même un allié de son style
}
/** Les attaquants pour lesquels un allié est fait : ceux que le guide met le plus souvent avec lui (3 au plus ; à égalité, un 5★ puis le plus présent dans le guide). */
export function attaquantsDe(P, v, x) {
  const n = v[x] || {}, total = (y) => Object.values(v[y] || {}).reduce((s, z) => s + z, 0), l = Object.keys(n).filter((y) => role(P[y]) === "attaquant" && y !== "mcelation").sort((a, b) => n[b] - n[a] || P[b].rarete - P[a].rarete || total(b) - total(a) || (a < b ? -1 : 1));
  return l.slice(0, 3);
}
