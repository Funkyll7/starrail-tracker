/**
 * reference.js — un personnage équipé sans compte de joueur : même règle pour tous. Sert à la tier list (tools/tierlist/reference.mjs) et à la page
 * Pulls, qui équipe un personnage que le joueur n'a pas.
 *   - niveau 80, aptitudes et traces au maximum ; 5★ en E0, 4★ et Pionnier en E6 (leurs copies sont gratuites ou presque) ;
 *   - cône : le premier du guide officiel (HoYoLAB), superposition 1. `cone: "accessible"` : son premier 4★ ou cône de la boutique d'Herta, superposition 5
 *     (à défaut, le plus conseillé de sa Voie) ;
 *   - sets, planaire et statistiques principales du guide, pièces 5★ +15 ;
 *   - le MÊME nombre d'améliorations de sous-stats pour tous (`rolls`), de valeur moyenne, posées selon les objectifs du guide.
 *     (Les panneaux de guides.js supposent tous les objectifs atteints : cela donnerait plus d'améliorations à certains persos qu'à d'autres.)
 *   - `portes` : { gameId: { idJeu, s } }, cône et superposition imposés (note d'un build à cône égal, domain/note.js) ;
 *   - `nbmax` : améliorations au plus sur une même sous-stat ;
 *   - `principales` : { corps, pieds, sphere, corde } imposées ; `objectifs` : { spd… } ajoutés à ceux du guide ; `nue` : aucune relique (avec `rolls: 0`) ;
 *   - `guide` : { sets, mains, subs, cibles }, build conseillé pour une équipe précise (styles.json), à la place du guide général ;
 *   - `seul` : gameId, n'équiper que lui ;
 *   - `ex` : le perso qui a son eidolon d'affinité (actif dès E0).
 */
import { TRACES_JEU } from "./traces-jeu.js";
import { GUIDES_JEU } from "./guides-jeu.js";
import { GUIDES } from "./guides.js";
import { kitPour } from "./profils.js";
import { ROLLS } from "./palier.js";
import { CAVERNES, PLANAIRES, statsConfig, lireConfig } from "./sets.js";

export const ROLLS_REF = 26;
const ELEM = { Ice: "ice", Wind: "wind", Fire: "fire", Imaginary: "imag", Thunder: "lightning", Quantum: "quantum", Physical: "phys" };
const MAIN = { hp_pct: 43.2, atk_pct: 43.2, def_pct: 54, cr: 32.4, cd: 64.8, ehr: 43.2, heal: 34.56, spd: 25.032, dmg: 38.88, brk: 64.8, err: 19.44 };
const ROLL = { ...Object.fromEntries(Object.entries(ROLLS).map(([k, x]) => [k, x.v])), ehr: 3.888, res: 3.888 }; // valeur moyenne d'une amélioration 5★
/** `persos` : persos.json, `cones` : liste de cones.json, `guides` : guides en plus par identifiant (bêta) ; un personnage sans guide est passé. */
export function equiperReference(persos, cones, { rolls = ROLLS_REF, cone = "guide", e4 = 6, ex = "", guides = {}, portes = {}, nbmax = 14, seul = null, principales = {}, objectifs = {}, nue = false, guide = null } = {}) {
  const out = {}, gratuit = (c) => c.rarete === 4 || /^24/.test(String(c.id));
  const liste = (id) => ((guides[id] || GUIDES[id] || GUIDES_JEU[id] || { cones: [] }).cones).map((x) => cones.find((c) => Number(c.id) === Number(x))).filter(Boolean);
  const defaut = (voie) => { const n = {}; for (const p of Object.values(persos)) if (p.voie === voie) { const c = liste(String(p.id)).find(gratuit); if (c) n[c.id] = (n[c.id] || 0) + 1; } return cones.find((c) => String(c.id) === Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]); };
  for (const p of Object.values(persos)) {
    const id = String(p.id), n = Number(id);
    if (seul && id !== seul) continue;
    if (n > 8000 && n % 2) continue; // un seul corps du Pionnier
    const g = guide || guides[id] || GUIDES[id], j = GUIDES_JEU[id];
    if (!g && !j) continue;
    const porte = portes[id], sien = porte && cones.find((c) => String(c.id) === String(porte.idJeu));
    const listeCones = liste(id), cj = sien || (n > 8000 || cone === "accessible" ? listeCones.find(gratuit) || defaut(p.voie) : listeCones[0]), sup = sien ? porte.s : gratuit(cj) ? 5 : 1;
    const mains = nue ? {} : { ...(g ? g.mains : Object.fromEntries(Object.entries(j.mains).map(([k, l]) => [k, l.join("/")]))), ...principales };
    const subs = [...new Set((g ? g.subs : j.subs) || [])], cib = { ...(g ? g.cibles : j.cibles), ...objectifs };
    const sets = nue ? [] : g ? g.sets : [{ nom: CAVERNES.find((x) => Number(x.idJeu) === j.s4[0]).nom, n: 4 }, { nom: PLANAIRES.find((x) => Number(x.idJeu) === j.s2[0]).nom, n: 2 }];
    const pct = {}, aj = (k, v) => { if (!v) return; if (k.startsWith("dmg_")) k = "dmg"; if (k === "ElationDamageAddedRatioBase") { k = "elation"; if (v < 1) v *= 100; } pct[k] = (pct[k] || 0) + v; };
    for (const [k, v] of Object.entries((TRACES_JEU[id] || {}).mineures || {})) aj(k === "spd" ? "plat" : k, v);
    for (const t of Object.values(mains)) { const k = t.split("/")[0]; aj(k === "spd" ? "plat" : k, MAIN[k]); }
    for (const [k, v] of Object.entries(statsConfig(lireConfig(sets), ELEM[p.element]))) aj(k, v);
    let vc = 0;
    for (const [k, v] of Object.entries((cj.stats || [])[sup - 1] || {})) k === "BaseSpeed" ? (vc += v) : k !== "HealTakenRatio" && aj(k, v);
    const b = { hp: p.base80.hp + cj.base80.hp, atk: p.base80.atk + cj.base80.atk, def: p.base80.def + cj.base80.def, spd: p.base80.spd + vc };
    const calc = (r) => { const q = (k) => (pct[k] || 0) + (k === "spd" ? 0 : (r[k] || 0) * ROLL[k] || 0); return {
      hp: b.hp * (1 + q("hp_pct") / 100) + (nue ? 0 : 705.6), atk: b.atk * (1 + q("atk_pct") / 100) + (nue ? 0 : 352.8), def: b.def * (1 + q("def_pct") / 100),
      spd: b.spd * (1 + (pct.spd_pct || 0) / 100) + (pct.plat || 0) + (r.spd || 0) * ROLL.spd, cr: 5 + q("cr"), cd: 50 + q("cd"), dmg: pct.dmg || 0, brk: q("brk"), err: pct.err || 0, ehr: q("ehr"), res: q("res"), heal: pct.heal || 0, elation: pct.elation || 0 }; };
    // Budget : d'abord les seuils du guide (VIT, chances d'application), puis la sous-stat la plus utile parmi celles du guide.
    const r = {}; let reste = rolls; const pose = (k) => { r[k] = (r[k] || 0) + 1; reste--; };
    for (const k of ["spd", "ehr"]) while (cib[k] && reste > 0 && (r[k] || 0) < nbmax && calc(r)[k] < cib[k] - 0.5) pose(k);
    const libres = subs.filter((k) => ROLL[k]), st = ["atk_pct", "hp_pct", "def_pct"].find((k) => libres.includes(k));
    const cle = st ? st.split("_")[0] : "atk", crit = libres.includes("cr") || libres.includes("cd");
    const force = (s) => s[cle] * (1 + Math.min(100, s.cr) / 100 * s.cd / 100) * (libres.includes("brk") ? 1 + s.brk / 100 : 1);
    const poete = sets.some((x) => /Poétesse/.test(x.nom));
    // Ensuite : la sous-stat la plus loin de son objectif du guide ; objectifs atteints (ou absents) : celle qui rapporte le plus.
    while (reste > 0) {
      const c = [...new Set([...libres, ...Object.keys(cib).map((k) => (["atk", "hp", "def"].includes(k) ? k + "_pct" : k))])].filter((k) => ROLL[k] && (r[k] || 0) < nbmax && !((k === "spd" || k === "ehr") && (poete || cib[k])) && !(k === "cr" && calc(r).cr >= 100));
      if (!c.length) break;
      const v = calc(r), part = (k) => { const q = k.replace("_pct", ""); return cib[q] ? v[q] / cib[q] : 1; };
      const loin = c.filter((k) => part(k) < 0.995).sort((x, y) => part(x) - part(y))[0];
      const f0 = force(v), gain = (k) => force(calc({ ...r, [k]: (r[k] || 0) + 1 })) - f0;
      pose(loin || (crit || libres.includes("brk") ? c.sort((x, y) => gain(y) - gain(x))[0] : c.sort((x, y) => (r[x] || 0) - (r[y] || 0))[0]));
    }
    const s = Object.fromEntries(Object.entries(calc(r)).map(([k, v]) => [k, Math.round(v * 10) / 10]));
    const kit = kitPour({ nom: p.nom, gameId: id });
    out[kit] = { id: kit, gameId: id, nom: n > 8000 ? "Pionnier " + p.voie : p.nom + (kit === "march" ? " (Chasse)" : ""), kit, rarete: p.rarete, voie: p.voie, element: ELEM[p.element], niveau: 80, eidolon: p.rarete === 4 || n > 8000 ? e4 : 0, exEidolon: !!ex && kit === ex, cone: { nom: cj.nom, idJeu: String(cj.id), rarete: cj.rarete, s: sup, niveau: 80 }, sets, stats: s, base: b, reliques: [], rolls: r };
  }
  return out;
}
