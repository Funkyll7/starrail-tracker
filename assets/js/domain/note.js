/**
 * note.js — note du build d'un personnage : ce qu'il vaut avec ses statistiques, ses reliques, son cône et ses eidolons.
 *
 * Banc fixe (data/reference/banc-note.json, tools/tierlist/banc.mjs) : pour chaque personnage, sa meilleure équipe de la tier list dans chacun des 4 modes,
 * avec les mêmes alliés équipés comme la référence, les mêmes ennemis et les mêmes graines pour tous les joueurs. Seul SON équipement change d'un compte à l'autre.
 *   force     temps de la référence (E0, cône du guide) / son temps : tout compte, eidolons et cône compris. 1 = la référence.
 *   reliques  la même mesure contre une référence qui a SES eidolons et SON cône : il ne reste que le niveau, les traces et les reliques.
 *   utiles    améliorations de sous-stats utiles que son panneau montre, au-dessus d'un personnage sans aucune sous-stat (référence : ROLLS_REF).
 * Rang : `reliques` pour un attaquant. Pour un soutien ou un soigneur, `utiles` : au-delà de quelques seuils, ses statistiques changent à peine la durée d'un
 * combat (Ruan Mei : 96,6 % sans aucune sous-stat, 94,2 % avec dix), et l'ordre des tours l'emporterait sur la qualité des reliques.
 */
import { equiperReference, ROLLS_REF } from "./sim/reference.js";
import { ROLLS } from "./sim/palier.js";
import { kitPour, aDesStats, ajusterMineures, panneauCourant } from "./sim/profils.js";
import { coneParId, trouverCone } from "./sim/catalogue-cones.js";
import { moitiesDe } from "./sim/modes.js";
import { guideDe } from "./sim/builds.js";
import { tempsCombat } from "./avenir.js";
import { role } from "./roles.js";

export const COMBATS = 10; // par combat du banc et par version du personnage
const GRAINE = 50, ETAGE = { chaos: 12, fiction: 4, ombre: 4 };
/** Alliés qui font rejouer l'attaquant : réglés un peu plus lents que lui, comme dans la tier list (tools/tierlist/echelle.mjs). */
const AVANCEURS = ["sunday", "bronya"];
export const RANGS = ["S", "A", "B", "C", "D", "E"];
/** Améliorations utiles demandées par chaque lettre (soutien et survie). Attaquant : banc.seuils, la note obtenue avec autant d'améliorations. */
export const SEUILS_UTILES = [32, 26, 20, 13, 6];
const rangDe = (v, seuils) => RANGS[seuils.findIndex((s) => v >= s)] || "E";

export const kitDe = (p) => p.kit || kitPour(p);
/** Saisons du banc → parties à jouer, par mode. `modes` : { chaos, fiction, ombre, arbitrage } (data/modes/*.json). */
export const partiesDuBanc = (banc, modes) => Object.fromEntries(Object.entries(banc.saisons).map(([mode, ids]) => [mode, ids.flatMap((id) => {
  const s = modes[mode].find((x) => x.id === id);
  return mode === "arbitrage" ? s.niveaux.flatMap((n) => moitiesDe(mode, s, n)) : moitiesDe(mode, s, s.etages.find((x) => x.etage === ETAGE[mode]));
})]));

/** Le cône porté, sous la forme attendue par reference.js ; null : aucun, ou inconnu du catalogue. */
function porte(p) {
  const c = p.cone, k = c && (coneParId(c.id) || trouverCone(c.nom)), idJeu = c && (c.idJeu || (k && k.idJeu));
  return idJeu ? { idJeu, s: c.s || 1 } : null;
}

/** Améliorations de sous-stats utiles visibles sur le panneau : écart avec `nu`, le même personnage sans aucune sous-stat. */
export function ameliorationsUtiles(p, nu) {
  const g = guideDe(nu) || {}, moi = ajusterMineures(panneauCourant(p), panneauCourant(p).stats || {}, p.traces || null), champ = (k) => k.replace("_pct", "").replace(/^dmg_.*/, "dmg");
  const mains = Object.values(g.mains || {}).map((x) => champ(x.split("/")[0]));
  const K = new Set([...(g.subs || (g.jeu || {}).subs || []).map(champ), ...Object.keys(g.cibles || {}), ...mains]);
  // Valeur d'une amélioration ; stat qui n'existe qu'en principale : la sienne / 11,1, comme pour les autres (43,2 / 3,888 = 64,8 / 5,832).
  const pct = (k) => ((nu.base[k] || 0) * ROLLS[`${k}_pct`].v) / 100;
  const UN = { hp: pct("hp"), atk: pct("atk"), def: pct("def"), spd: ROLLS.spd.v, cr: ROLLS.cr.v, cd: ROLLS.cd.v, brk: ROLLS.brk.v, ehr: 3.888, res: 3.888, err: 1.75, heal: 3.11, dmg: 3.5 };
  let n = 0;
  for (const k of K) if (UN[k]) n += (Math.min(k === "cr" ? 100 : Infinity, moi[k] || 0) - (nu.stats[k] || 0)) / UN[k];
  return Math.max(0, Math.round(n * 10) / 10);
}

/** `persos` : persos.json, `cones` : liste de cones.json, `parties` : partiesDuBanc. null : personnage sans banc (bêta, trop récent) ou jamais lu. */
export function preparerNote(p, { banc, persos, cones, parties }) {
  const kit = kitDe(p), equipes = banc.equipes[kit];
  if (!equipes || !aDesStats(p)) return null;
  const R = equiperReference(persos, cones), ref = R[kit], cone = porte(p), portes = cone ? { [ref.gameId]: cone } : {};
  const memes = { eidolon: p.eidolon || 0, exEidolon: p.exEidolon === true };
  const egal = { ...equiperReference(persos, cones, { portes })[kit], ...memes }, nu = equiperReference(persos, cones, { portes, rolls: 0 })[kit];
  const moi = { ...p, id: kit, kit, modeMain: false }, taches = [];
  // Mêmes eidolons et même cône que la référence : une seule comparaison suffit.
  const pareil = !memes.exEidolon && ref.eidolon === memes.eidolon && (!cone || (String(cone.idJeu) === ref.cone.idJeu && cone.s === ref.cone.s)), versions = pareil ? [ref, moi] : [ref, moi, egal];
  for (const [v, x] of versions.entries()) for (const [mode, membres] of Object.entries(equipes)) {
    const personnages = Object.fromEntries(membres.map((m) => [m, m === kit ? x : R[m]]));
    // Le meneur de l'équipe est toujours en premier dans le banc.
    for (const a of AVANCEURS) if (a !== kit && personnages[a]) personnages[a] = { ...personnages[a], stats: { ...personnages[a].stats, spd: Math.min(personnages[a].stats.spd, personnages[membres[0]].stats.spd - 4) } };
    parties[mode].forEach((_, k) => taches.push({ v, mode, k, membres, personnages, parties: parties[mode], choix: ((banc.choix[kit] || {})[mode] || [])[k] || null, deb: GRAINE, n: COMBATS }));
  }
  return { kit, role: role({ id: kit, voie: persos[ref.gameId].voie }), taches, versions: versions.length, seuils: (banc.seuils || {})[kit] || null, utiles: ameliorationsUtiles(p, nu) };
}

/** Résultats des tâches (evaluerEquipe, dans l'ordre) → note. */
export function finirNote({ role: r, taches, versions, seuils, utiles }, resultats) {
  const T = Array.from({ length: versions }, () => []);
  taches.forEach((x, i) => { for (const c of resultats[i].l) T[x.v].push(Math.log(tempsCombat(x.mode, c, resultats[i].limite))); });
  const contre = (a) => Math.exp(T[a].reduce((s, y, i) => s + y - T[1][i], 0) / T[1].length);
  const force = contre(0), reliques = contre(versions === 2 ? 0 : 2);
  return { role: r, force, reliques, utiles, rang: r === "attaquant" && seuils ? rangDe(Math.round(reliques * 1000) / 1000, seuils) : rangDe(utiles, SEUILS_UTILES), ref: ROLLS_REF };
}

/**
 * Ligne envoyée au classement. Un seul nombre, à eidolons et cône égaux : `reliques` pour un attaquant, sinon la part des améliorations de la référence.
 * null : statistiques remplies à la main, elles ne prouvent rien.
 */
export function ligneClassement(p, note, banc) {
  if (!["hoyolab", "uid"].includes(p.source)) return null;
  const v = note.role === "attaquant" ? note.reliques : note.utiles / note.ref, c = porte(p);
  return { perso: kitDe(p), banc, note: Math.min(3, Math.round(v * 1000) / 1000), eidolon: p.eidolon || 0, cone: c ? String(c.idJeu) : null, s: c ? c.s : null };
}
