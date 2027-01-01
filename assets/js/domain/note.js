/**
 * note.js — note du build d'un personnage : ce qu'il vaut avec ses statistiques, ses reliques, son cône et ses eidolons.
 *
 * Banc fixe (data/reference/banc-note.json, tools/tierlist/banc.mjs) : pour chaque personnage, sa meilleure équipe de la tier list dans chacun des 4 modes,
 * avec les mêmes alliés équipés comme la référence, les mêmes ennemis et les mêmes graines pour tous les joueurs. Seul SON équipement change d'un compte à l'autre.
 *   force     temps de la référence (E0, cône du guide) / son temps : tout compte, eidolons et cône compris. 1 = la référence.
 *   reliques  la même mesure contre une référence qui a SES eidolons et SON cône : il ne reste que le niveau, les traces et les reliques.
 *   utiles    améliorations de sous-stats utiles que son panneau montre, au-dessus d'un personnage sans aucune sous-stat (`ref` : celles de la référence, 26 au plus).
 *   objectifs part atteinte des statistiques que le guide demande (objectifs), pour ceux dont l'équipement change à peine la durée d'un combat : soutiens,
 *             soigneurs (Ruan Mei : 96,6 % sans aucune sous-stat, 94,2 % avec dix) et `banc.appoint`, moins d'un quart des DGT de leur équipe (Sampo : 7 %).
 * Rang (demandes du joueur, 31/12/2026 : le % comparé au guide, égaler le guide donne S) : seuilsDe(rôle), sur `objectifs` s'il existe, sinon `reliques`.
 * Catégories du classement (demande du joueur, 31/12/2026), toutes rapportées à la même référence :
 *   e0s0   sans eidolon, le même cône facile à avoir pour tous ;   e0s1   sans eidolon, cône signature S1 ;   e2s1   E2 et cône signature S1 ;
 *   libre  le vrai build. e0s1 et e2s1 demandent d'avoir vraiment le cône, et au moins E2 (categories ; la base le revérifie).
 */
import { equiperReference } from "./sim/reference.js";
import { ROLLS } from "./sim/palier.js";
import { kitPour, aDesStats, ajusterMineures, panneauCourant, progression } from "./sim/profils.js";
import { coneParId, trouverCone } from "./sim/catalogue-cones.js";
import { moitiesDe } from "./sim/modes.js";
import { guideDe } from "./sim/builds.js";
import { GUIDES_JEU } from "./sim/guides-jeu.js";
import { tempsEquipe } from "./avenir.js";
import { role } from "./roles.js";
import { lieuxEpreuve, valeurEpreuve, partsEpreuve, LOT } from "./epreuve.js";
import { empreinte } from "../core/langue.js";

export const COMBATS = 10; // par combat du banc et par version du personnage
const GRAINE = 50, ETAGE = { chaos: 12, fiction: 4, ombre: 4 };
/** Alliés qui font rejouer l'attaquant : réglés un peu plus lents que lui, comme dans la tier list (tools/tierlist/echelle.mjs). */
const AVANCEURS = ["sunday", "bronya"];
export const RANGS = ["SSS", "SS", "S", "A", "B", "C", "D", "E"];
export const CATS = ["e0s0", "e0s1", "e2s1", "libre"];
/** Statistiques montrées au classement, dans l'ordre de l'écran : celles que le guide demande au personnage, cinq au plus. */
export const STATS = ["atk", "hp", "def", "spd", "cr", "cd", "brk", "elation", "ehr", "res", "err", "heal", "dmg"];
/** SSS, SS, S, A, B, C, D ; dessous, E. S : le guide, à un point près (la mesure bouge d'autant). SS et SSS : des reliques rares, mais que chacun peut avoir. */
export const SEUILS = [1.05, 1.02, 0.99, 0.9, 0.8, 0.7, 0.6];
/** Soutiens et soigneurs (choix du joueur, 01/01/2027) : leurs ensembles et leurs statistiques principales font presque tout, un build moyen y vaut 95 % au lieu de 89 %. De A à D, il en faut donc plus. */
export const SEUILS_AIDE = [1.05, 1.02, 0.99, 0.94, 0.85, 0.74, 0.62];
export const seuilsDe = (r) => (["soutien", "survie"].includes(r) ? SEUILS_AIDE : SEUILS);
export const valeurDe = ({ reliques, epreuve, objectifs: o }) => (o && !epreuve ? o.v : reliques);
/** Lettre d'une note. Arrondi au point, comme à l'écran : la mesure ne dit pas mieux. */
export const rangDe = (x) => RANGS[seuilsDe(x.role).findIndex((s) => Math.round(valeurDe(x) * 100) / 100 >= s)] || "E";
/** De la pire lettre à la meilleure, puis selon la note : les paliers changent avec le rôle, la note seule mélange les lettres. */
export const ordreCartes = (a, b) => RANGS.indexOf(b.rang) - RANGS.indexOf(a.rang) || valeurDe(a) - valeurDe(b);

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

/** Ce personnage peut-il entrer dans chaque catégorie ? null : oui, sinon pourquoi. `signature` : son cône signature, `aCone` : le joueur l'a sur son compte. */
export function categories(p, { signature, aCone }) {
  const cone = !signature ? "Ce personnage n'a pas de cône signature." : aCone ? null : "Il faut avoir son cône signature.";
  return { e0s0: null, e0s1: cone, e2s1: cone && signature && (p.eidolon || 0) < 2 ? "Il faut avoir E2 et son cône signature." : cone || ((p.eidolon || 0) < 2 ? "Il faut avoir au moins E2." : null), libre: null };
}
/** Le même personnage ramené à des eidolons et un cône fixes, cône niveau 80 : ses reliques, son niveau et ses traces ne bougent pas. */
function ramener(p, eidolon, { idJeu, nom, s }) {
  const k = trouverCone(nom);
  return { ...p, panneau: p.panneau || progression(p), eidolon, exEidolon: false, cone: { ...(k ? { id: k.id } : {}), idJeu: String(idJeu), nom, s, niveau: 80, elevation: 6 } };
}
const champ = (k) => k.replace("_pct", "").replace(/^dmg_.*/, "dmg");
/** Statistiques que le guide demande : sous-stats, objectifs, stats principales. */
const demandees = (nu) => { const g = guideDe(nu) || {}; return [...new Set([...(g.subs || (g.jeu || {}).subs || []).map(champ), ...Object.keys(g.cibles || {}), ...Object.values(g.mains || {}).map((x) => champ(x.split("/")[0]))])]; };
const panneau = (p) => { const x = panneauCourant(p); return ajusterMineures(x, x.stats || {}, p.traces || null); };

/** Améliorations de sous-stats utiles visibles sur le panneau : écart avec `nu`, le même personnage sans aucune sous-stat. */
export function ameliorationsUtiles(p, nu) {
  const moi = panneau(p);
  // Valeur d'une amélioration ; stat qui n'existe qu'en principale : la sienne / 11,1, comme pour les autres (43,2 / 3,888 = 64,8 / 5,832).
  const pct = (k) => ((nu.base[k] || 0) * ROLLS[`${k}_pct`].v) / 100;
  const UN = { hp: pct("hp"), atk: pct("atk"), def: pct("def"), spd: ROLLS.spd.v, cr: ROLLS.cr.v, cd: ROLLS.cd.v, brk: ROLLS.brk.v, ehr: 3.888, res: 3.888, err: 1.75, heal: 3.11, dmg: 3.5 };
  // Au-delà, la statistique n'apporte plus rien : 100 % de Taux CRIT, chances d'application demandées par le guide.
  const PLAFOND = { cr: 100, ehr: Math.max(nu.stats.ehr || 0, ((guideDe(nu) || {}).cibles || {}).ehr || Infinity) };
  let n = 0;
  for (const k of demandees(nu)) if (UN[k]) n += (Math.min(PLAFOND[k] || Infinity, moi[k] || 0) - (nu.stats[k] || 0)) / UN[k];
  return Math.max(0, Math.round(n * 10) / 10);
}

/** Ces statistiques comptent toujours plus. Les autres sont des paliers : VIT, chances d'application, RÉS, recharge, Taux CRIT. */
const EFFET = new Set(["hp", "atk", "def", "cd", "brk", "elation", "heal"]);
/**
 * Objectifs du guide : pour chacun, le chemin fait entre la valeur nue du personnage et ce que l'équipement de référence `ref` (même cône) en atteint, 100 % au plus :
 * une statistique en trop n'en rachète pas une qui manque. v : la moyenne. CRIT d'un soigneur : moitié moins, il ne soigne ni ne protège mieux avec.
 * Tous atteints : ce qui dépasse sur les EFFET ajoute un cinquième (50 % au plus chacune). l : [stat, la sienne (null : jamais lue), visée].
 */
export function objectifs(p, ref, r, guide = null) {
  const g = guide || guideDe(ref) || {}, moi = panneau(p), lui = panneau(ref), nue = { ...ref.base, cr: 5, cd: 50 }, cib = { ...(g.cibles || {}) }, l = [];
  const cordes = ((GUIDES_JEU[ref.gameId] || {}).mains || {}).corde || [];
  // Corde de recharge : celle du guide de l'équipe ; sans lui, seulement si le guide du jeu ne conseille aucune autre corde.
  if (!cib.err && (guide ? guide.mains.corde === "err" : cordes.length === 1 && cordes[0] === "err")) cib.err = 19.44;
  let poids = 0, base = 0, plus = 0, effets = 0;
  for (const [k, c] of Object.entries(cib)) {
    const n = nue[k] || 0, vise = EFFET.has(k) ? lui[k] : Math.min(c, lui[k]);
    if (!(c && vise > n * 1.02)) continue; // déjà là sans relique
    if (moi[k] == null) { l.push([k, null, Math.round(vise * 10) / 10]); continue; } // jamais lue : ce n'est pas un objectif raté
    const x = (moi[k] - n) / (vise - n), q = r === "survie" && ["cr", "cd"].includes(k) ? 0.5 : 1;
    poids += q; base += q * Math.max(0, Math.min(1, x));
    if (EFFET.has(k)) { effets += q; plus += q * Math.max(0, Math.min(0.5, x - 1)); }
    l.push([k, moi[k], vise].map((v) => (typeof v === "number" ? Math.round(v * 10) / 10 : v)));
  }
  if (!poids) return null;
  const b = base / poids;
  return { v: Math.round((b >= 0.99 && effets ? b + (0.2 * plus) / effets : b) * 1000) / 1000, l };
}

/** Notés par l'épreuve ou, à défaut de combat qui juge bien leur équipement, sur les objectifs du guide : tous, sauf les attaquants qui font eux-mêmes les DGT. */
const surObjectifs = (kit, r, banc) => r !== "attaquant" || (banc.appoint || []).includes(kit);
/** Objectifs d'un personnage qui n'est pas un attaquant, sans combat : ce qu'il lui manque ; null pour les autres. `style` : rang de l'équipe retenue par sa note, dont le guide donne les objectifs. */
export function objectifsDe(p, { banc, persos, cones, styles = {} }, style = 0) {
  const kit = kitDe(p), gameId = Object.keys(persos).find((id) => !(id > 8000 && id % 2) && kitPour({ nom: persos[id].nom, gameId: id }) === kit), cone = porte(p);
  const r = gameId && role({ id: kit, voie: persos[gameId].voie }), guide = ((styles[kit] || [])[style] || {}).guide || null;
  return gameId && banc.equipes[kit] && surObjectifs(kit, r, banc) ? objectifs(p, equiperReference(persos, cones, { portes: cone ? { [gameId]: cone } : {}, seul: gameId, guide })[kit], r, guide) : null;
}

/** Façons de jouer notées. Attaquant : la meilleure équipe du banc, puis ses autres styles, sur un combat du banc sur deux (le temps de calcul ne triple pas). Les autres : l'épreuve de chaque style (epreuve.js). */
function scenes(kit, r, banc, styles) {
  const l = styles[kit] || [], bancs = banc.equipes[kit];
  // `banc` : pas une autre équipe, seulement le guide de sa meilleure équipe quand un build officiel y fait mieux que le guide général.
  if (!surObjectifs(kit, r, banc)) return [{ equipes: bancs, ...((g) => g && { guide: g.guide })(l.find((s) => s.banc)) }, ...l.filter((s) => !s.banc).map((s) => ({ ...s, demi: true, equipes: Object.fromEntries(Object.keys(bancs).map((m) => [m, s.equipe])) }))];
  return l.length ? l.map((s) => ({ ...s, danger: r === "survie" ? "survie" : "soutien" })) : [{ equipes: bancs }];
}
const mille = (x) => Math.round(x * 1000) / 1000;
/**
 * Note : 1 − (1 − part) × étirement. `part` : combats du joueur face à ceux du guide ; `nue` : la même chose sans aucune relique.
 * Quand l'équipe fait presque tout sans lui, un personnage sans relique garderait 80 ou 90 % : l'écart au guide est étiré pour qu'il vaille 50 %, comme
 * l'attaquant sans relique ordinaire (médiane de 33 attaquants : 55 %). Une part sans relique déjà sous 50 % n'est pas touchée.
 */
export const etirer = (part, nue) => Math.max(0, 1 - (1 - part) * Math.max(1, 0.5 / Math.max(0.02, 1 - nue)));

/**
 * Prépare les combats d'une note. `persos` : persos.json, `cones` : liste de cones.json, `parties` : partiesDuBanc, `styles` : styles.json.
 * `temps` : combats déjà joués { clé: mesures }, livrés avec le site (temps-note.json) ou gardés par le navigateur : ils ne sont pas rejoués.
 * `cats` : { e0s1: cône signature | null, e2s1: idem }, seulement pour un joueur du classement, avec `style`, le meilleur de sa note : ses builds ramenés jouent celui-là.
 * null : personnage sans banc (bêta, trop récent) ou jamais lu.
 */
export function preparerNote(p, { banc, persos, cones, parties, styles = {}, temps = {}, cats = null, style = null }) {
  const kit = kitDe(p);
  if (!banc.equipes[kit] || !aDesStats(p)) return null;
  const R = equiperReference(persos, cones), ref = R[kit], cone = porte(p), id = ref.gameId, portes = cone ? { [id]: cone } : {};
  const memes = { eidolon: p.eidolon || 0, exEidolon: p.exEidolon === true }, r = role({ id: kit, voie: persos[id].voie });
  const guide = (o) => equiperReference(persos, cones, { seul: id, ...o })[kit], egal = { ...guide({ portes }), ...memes }, nu = guide({ portes, rolls: 0 });
  const { builds: _b, buildChoisi: _c, notes: _n, maj: _m, exMaj: _e, ...lui } = p, moi = { ...lui, id: kit, kit, modeMain: false, surcharge: undefined }; // jamais les réglages de simulation du joueur : le banc est le même pour tous
  const taches = [], mesures = [], stats = {}, utiles = ameliorationsUtiles(p, nu);
  /** Une version du personnage dans un style : ses combats, ou rien s'ils sont déjà connus. Rend le numéro de la mesure. */
  const mesurer = (s, x) => {
    const cle = `${kit} ${empreinte(JSON.stringify([s, Object.entries(x).filter((e) => e[1]).sort((a, b) => (a[0] < b[0] ? -1 : 1))]))}`, deja = mesures.findIndex((m) => m.cle === cle);
    if (deja >= 0) return deja;
    const m = mesures.push({ cle, epreuve: !!s.danger, vu: temps[cle] || null, cases: [] }) - 1;
    if (s.danger) {
      const P = equipe(R, s, s.equipe, kit, x), { cases } = mesures[m];
      lieuxEpreuve(s, [...new Set(s.equipe.map((a) => R[a].element))]).forEach(({ c, lieu, n }, i) => { cases[c] ||= []; for (let d = 0; d < n; d += LOT) if (!mesures[m].vu) taches.push({ m, c, mode: "chaos", k: 0, membres: s.equipe, personnages: P, parties: [lieu], choix: null, deb: GRAINE + 100 * i + d, n: Math.min(LOT, n - d) }); });
    } else for (const [mode, membres] of Object.entries(s.equipes)) {
      const P = equipe(R, s, membres, kit, x);
      parties[mode].forEach((_, k) => { if (s.demi && (k % 4) % 3) return; mesures[m].cases.push([]); if (!mesures[m].vu) taches.push({ m, c: mesures[m].cases.length - 1, mode, k, membres, personnages: P, parties: parties[mode], choix: ((banc.choix[kit] || {})[mode] || [])[k] || null, deb: GRAINE, n: COMBATS }); });
    }
    return m;
  };
  const S = scenes(kit, r, banc, styles), l = S.map((s, i) => {
    if (cats && i !== style) return null;
    // Référence du classement (ref) : la même pour tous. Celle de la lettre (egal) : ses eidolons et son cône.
    const o = { principales: s.principales, objectifs: s.objectifs, guide: s.guide }, zero = { rolls: 0, nue: true };
    const sans = s.danger ? { ...s, n: Math.ceil(s.n / 40) * 10, moitie: true } : s; // sans relique : ne sert qu'à l'échelle, moins de combats suffisent
    return { moi: mesurer(s, moi), ref: mesurer(s, guide(o)), refNue: mesurer(sans, guide(zero)), ...(cats ? {} : { egal: mesurer(s, { ...guide({ portes, ...o }), ...memes }), egalNue: s.danger && mesurer(sans, { ...guide({ portes, ...zero }), ...memes }) }), cats: {} };
  });
  if (cats) {
    const sig = (i) => ({ idJeu: i, nom: cones.find((c) => String(c.id) === String(i)).nom, s: 1 }), K = STATS.filter((k) => demandees(nu).slice(0, 5).includes(k));
    const B = { e0s0: ramener(moi, 0, guide({ cone: "accessible" }).cone), ...(cats.e0s1 ? { e0s1: ramener(moi, 0, sig(cats.e0s1)) } : {}), ...(cats.e2s1 ? { e2s1: ramener(moi, 2, sig(cats.e2s1)) } : {}), libre: moi };
    // Chaque catégorie a son guide : mêmes eidolons, même cône. « libre » : celui de la note, sans eidolon pour un 5★.
    const o = { principales: S[style].principales, objectifs: S[style].objectifs, guide: S[style].guide }, G = { e0s0: [0, { cone: "accessible" }], e0s1: [0, { portes: { [id]: B.e0s1 && B.e0s1.cone } }], e2s1: [2, { portes: { [id]: B.e2s1 && B.e2s1.cone } }] };
    l[style].guides = Object.fromEntries(Object.keys(B).map((c) => [c, G[c] ? mesurer(S[style], { ...guide({ ...o, ...G[c][1] }), eidolon: G[c][0], exEidolon: false }) : l[style].ref]));
    for (const [c, x] of Object.entries(B)) {
      const s = panneau(x);
      stats[c] = { ...Object.fromEntries(K.filter((k) => Number.isFinite(s[k])).map((k) => [k, Math.round(s[k] * 10) / 10])), utiles };
      // Un build déjà joué ne l'est pas deux fois.
      const pareil = c === "libre" || (x.eidolon === memes.eidolon && !memes.exEidolon && cone && x.cone.idJeu === String(cone.idJeu) && x.cone.s === cone.s && progression(p).cone.niveau === 80);
      l[style].cats[c] = pareil ? l[style].moi : mesurer(S[style], x);
    }
  }
  return { kit, role: r, scenes: S, l, style, taches, mesures, stats, objectifs: objectifsDe(p, { banc, persos, cones, styles }), utiles, guide: ameliorationsUtiles(egal, nu) };
}
/** L'équipe d'un style, avec `x` à la place du personnage noté. Dimanche et Bronya sont réglés juste derrière l'attaquant qu'ils font rejouer ; `s.vit` : VIT voulues par le style. */
function equipe(R, s, membres, kit, x) {
  const P = Object.fromEntries(membres.map((m) => [m, m === kit ? x : R[m]])), chef = P[membres[0]].stats.spd, vit = s.vit || {}; // le meneur est toujours en premier
  const regle = (a, v) => { if (a !== kit && P[a]) P[a] = { ...P[a], stats: { ...P[a].stats, spd: v } }; };
  for (const a of s.danger ? [] : AVANCEURS) if (P[a] && !vit[a]) regle(a, Math.min(P[a].stats.spd, chef - 4));
  Object.keys(vit).forEach((a, i) => regle(a, Math.min(vit[a], chef - i - 1)));
  return P;
}

/** Résultats des tâches (evaluerEquipe, dans l'ordre) → combats joués, à garder pour ne pas les refaire { clé: mesures }. */
export function mesuresDe({ taches, mesures }, resultats) {
  const lus = mesures.map((m) => m.cases.map(() => null)); // les combats d'une case restent ensemble : la part qui tombe se compte sur tous
  taches.forEach((x, i) => { const y = (lus[x.m][x.c] ||= { l: [], limite: resultats[i].limite, mode: x.mode }); y.l.push(...resultats[i].l); });
  lus.forEach((cases, m) => cases.forEach((y, c) => { if (y) mesures[m].cases[c].push(...(mesures[m].epreuve ? y.l.map((x) => valeurEpreuve(c, x)) : tempsEquipe(y.mode, y.l, y.limite).map(Math.log))); }));
  return Object.fromEntries(mesures.filter((m) => !m.vu && m.cases[0].length).map((m) => [m.cle, m.cases.map((c) => Number((c.reduce((a, b) => a + b, 0) / c.length).toPrecision(5)))]));
}
/**
 * Résultats des tâches → note. `neufs` : mesuresDe.
 *   reliques  la meilleure note de ses styles ; `styles` : chacun avec sa note ; `epreuve` : mesurée sur les DGT de l'équipe (epreuve.js), pas sur la durée des combats.
 */
export function finirNote({ role: r, scenes: S, l, style, taches, mesures, stats, objectifs: o, utiles, guide }, resultats) {
  const neufs = mesuresDe({ taches, mesures }, resultats), V = mesures.map((m) => m.vu || neufs[m.cle]);
  const parts = (x, m, g) => (S[x].danger ? partsEpreuve(V[m], V[g]) : [Math.exp(V[g].reduce((s, y, i) => s + y - V[m][i], 0) / V[g].length)]);
  // `nue` et `sur` : la même référence sans et avec reliques. Un soigneur a deux parts, appui et survie : la note est leur moyenne. Le même étirement pour les deux :
  // quand l'une ne bouge presque pas (les DGT de l'équipe de Perle), son bruit n'est pas grossi.
  const moy = (y) => y.reduce((s, v) => s + v, 0) / y.length;
  const nues = (x, nue = l[x].refNue, sur = l[x].ref) => moy(parts(x, nue, sur));
  const contre = (x, m, g, ...n) => mille(etirer(moy(parts(x, m, g)), nues(x, ...n)));
  const axes = (x, m, g, ...n) => parts(x, m, g).map((p) => etirer(p, nues(x, ...n)));
  if (stats.libre) return { cats: Object.fromEntries(Object.entries(l[style].cats).map(([c, m]) => [c, { note: contre(style, m, l[style].guides[c]), stats: { ...stats[c], ...(S[style].equipe ? { style: S[style].equipe.join("+") } : {}) } }])), neufs };
  const face = (x, i) => [i, x.moi, x.egal, ...(x.egalNue !== false ? [x.egalNue, x.egal] : [])], notes = l.map((x, i) => contre(...face(x, i))), top = notes.indexOf(Math.max(...notes)), reliques = notes[top], epreuve = !!S[top].danger, deux = axes(...face(l[top], top));
  return {
    role: r, reliques, force: contre(top, l[top].moi, l[top].ref), style: top, styles: S.map((s, i) => ({ ...(s.nom ? { nom: s.nom } : {}), equipe: s.equipe || s.equipes.chaos, v: notes[i] })),
    utiles, ref: guide, ...(epreuve ? { epreuve } : {}), ...(deux[1] === undefined ? {} : { axes: deux.map(mille) }), ...(o ? { objectifs: o } : {}), rang: rangDe({ role: r, reliques, epreuve, objectifs: o }), neufs,
  };
}

/**
 * Lignes envoyées au classement, une par catégorie ouverte. La base lit elle-même les eidolons et le cône dans le compte enregistré, et refuse une catégorie sans droit.
 * [] : note calculée avant l'inscription, ou statistiques remplies à la main (elles ne prouvent rien).
 */
export function lignesClassement(p, note) {
  if (!["hoyolab", "uid"].includes(p.source)) return [];
  return Object.entries(note.cats || {}).map(([cat, x]) => ({ id: p.id, perso: kitDe(p), cat, note: Math.min(99, x.note), stats: x.stats }));
}
